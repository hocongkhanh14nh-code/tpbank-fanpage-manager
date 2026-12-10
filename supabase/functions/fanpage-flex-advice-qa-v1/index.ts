import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {MODEL,MAX_OUTPUT,publicPrompt,reviewRewrite,reviewStyledRewrite} from "./provider-policy.mjs";
import {fingerprint,freeState,pauseUntil} from "./free-first.mjs";
import {usageCode,reconciliationSnapshot,mayReconcile} from "./free-budget-policy.mjs";
const originAllowed="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let db:ReturnType<typeof postgres>|undefined;
// Only successful, metered calls made by this Preview route qualify for bulk zero-cost reconciliation.
// Historic, failed or unmetered calls remain held; no provider response or customer content is read.
async function eligibleHolds(tx:any,fp:string){
 return tx`select r.request_id,r.provider,r.model,r.state,r.ceiling_vnd,r.created_at,d.finished_at,d.state as draft_state,a.reason_code as usage_code
 from fanpage_care_v1.reservations r join fanpage_care_v1.public_drafts d on d.request_id=r.request_id
 join lateral (select reason_code from fanpage_care_v1.audit where entity=r.request_id and action='free_qa_usage_verified' order by id desc limit 1) a on true
 where r.provider='groq' and r.model=${MODEL} and r.state='uncertain' and d.state='complete' and r.ceiling_vnd=1000
 and exists(select 1 from fanpage_care_v1.audit where entity=r.request_id and action='free_qa_key_bound' and reason_code=${fp})
 order by r.request_id limit 100`;
}
const publicSnapshot=(s:any)=>s?{digest:s.digest,count:s.count,releaseVnd:s.releaseVnd,inputTokens:s.inputTokens,outputTokens:s.outputTokens,from:s.from,to:s.to}:null;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===originAllowed?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==originAllowed)return reply(403,{error:"Chỉ hỗ trợ Preview 22."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>400)return reply(413,{error:"Yêu cầu quá lớn."});
  const b=JSON.parse(raw);
  if(!b||typeof b!=="object"||Array.isArray(b)||!["list","draft","budget","reconcile_free"].includes(b.action)||Object.keys(b).sort().join(",")!==(["list","budget"].includes(b.action)?"action":b.action==="reconcile_free"?"action,confirm,digest,sameDedicatedAccount,zeroBillingConfirmed":"action,confirm,hash,id"))return reply(400,{error:"Yêu cầu không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [m]=await db`select role,is_active from fanpage.members where user_id=${user.id}::uuid`;
  if(!m?.is_active||m.role!=="owner")return reply(403,{error:"Chỉ Owner."});
  if(b.action==="budget"||b.action==="reconcile_free"){
   const fp=await fingerprint(Deno.env.get("CARE_GROQ_API_KEY")||"");if(!fp)return reply(409,{error:"Không xác minh được khóa dành riêng."});
   const result=await db.begin(async tx=>{
    const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
    if(actor?.role!=="owner"||!actor.is_active)return null;
    await tx`select id from fanpage_care_v1.controls where id for update`;
    const snap=await reconciliationSnapshot(await eligibleHolds(tx,fp),fp);
    if(!snap)return null;
    if(b.action==="budget")return {snapshot:publicSnapshot(snap),settledVnd:0,confirmation:"owner_billing_evidence_required"};
    if(!mayReconcile(snap,b))return null;
    // Owner explicitly confirms zero billed for this exact dedicated account + displayed time window.
    // This is a recorded human attestation, NOT independently fetched billing data.
    for(const id of snap.ids){
     const [settle]=await tx`select fanpage_care_v1.settle_cost(${id}::uuid,0,true) as ok`;
     if(settle?.ok!==true)throw Error("reconciliation_atomic_failure");
     await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('free_qa_zero_attested',${user.id}::uuid,${id}::uuid,'owner_confirmed_dedicated_account_zero_billing')`;
    }
    return {snapshot:publicSnapshot(await reconciliationSnapshot(await eligibleHolds(tx,fp),fp)),settledVnd:snap.releaseVnd,confirmation:"owner_attestation"};
   });
   return result?reply(200,{...result,sent:false}):reply(409,{error:"Chưa đủ bằng chứng đối soát hoặc danh sách đã thay đổi. Không giải phóng ngân sách."});
  }
  if(b.action==="list"){
   const rows=await db`select id,version,source_hash,source_url,question,answer,visibility,status,approved_by,scope,category,valid_from,valid_until from fanpage_care_v1.knowledge where visibility='public' and status='approved' and valid_from<=now() and valid_until>now() order by version desc limit 100`;
   return reply(200,{mode:"flexible_preview_only",rows:rows.filter(k=>publicPrompt(k)&&reviewRewrite(null,k)).map(k=>({id:k.id,version:k.version,hash:k.source_hash,question:k.question,source:k.answer,url:k.source_url})),sent:false});
  }
  if(b.confirm!==true||!uuid.test(b.id||"")||!/^[a-f0-9]{64}$/.test(b.hash||""))return reply(400,{error:"Thiếu xác nhận nguồn."});
  const apiKey=Deno.env.get("CARE_GROQ_API_KEY")||"", fp=await fingerprint(apiKey);
  if(!fp)return reply(409,{error:"Chưa có khóa riêng."});
  const requestId=crypto.randomUUID();
  const prepared=await db.begin(async tx=>{
   const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
   if(actor?.role!=="owner"||!actor.is_active)return null;
   const [c]=await tx`select external_data_authorized,live_enabled from fanpage_care_v1.controls where id for update`;
   if(!c?.external_data_authorized||c.live_enabled!==false)return null;
   const [p]=await tx`select enabled,data_authorized,price_valid_until,price_bound from fanpage_care_v1.providers where provider='groq' and model=${MODEL} for share`;
   const free=freeState(p?.price_bound,fp);
   if(!p?.enabled||!p.data_authorized||!(Date.parse(p.price_valid_until)>Date.now())||!free.ok)return null;
   const [k]=await tx`select * from fanpage_care_v1.knowledge where id=${b.id}::uuid and source_hash=${b.hash} for share`;
   const messages=publicPrompt(k);if(!messages||!reviewRewrite(null,k))return null;
   const [day]=await tx`select (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text as d`;
   const [existing]=await tx`select request_id from fanpage_care_v1.public_drafts where knowledge_id=${k.id}::uuid and source_hash=${k.source_hash} and model=${MODEL} and day_vn=${day.d}::date`;
   if(existing)return {duplicate:true};
   const [reserve]=await tx`select fanpage_care_v1.reserve_cost(${requestId}::uuid,'groq',${MODEL},${free.ceiling},false) as ok`;
   if(!reserve?.ok)return null;
   await tx`insert into fanpage_care_v1.public_drafts(request_id,knowledge_id,source_hash,model,day_vn,actor) values(${requestId}::uuid,${k.id}::uuid,${k.source_hash},${MODEL},${day.d}::date,${user.id}::uuid)`;
   await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('provider_reserved',${user.id}::uuid,${requestId}::uuid,'flexible_public_preview_only')`;
   return {messages,version:k.version,sourceHash:k.source_hash,sourceId:k.id,ceiling:free.ceiling};
  });
  if(!prepared)return reply(409,{error:"Chưa đủ điều kiện nguồn, Free hoặc ngân sách. Không gọi AI."});
  if("duplicate" in prepared)return reply(409,{error:"Nguồn đã được thử hôm nay. Không gọi lại hoặc dùng cache làm kết quả mới."});
  let dispatched=false;
  try{
   const [guard]=await db`select c.external_data_authorized,c.live_enabled,p.enabled,p.data_authorized,p.price_valid_until,p.price_bound from fanpage_care_v1.controls c join fanpage_care_v1.providers p on p.provider='groq' and p.model=${MODEL} where c.id`;
   const [k]=await db`select * from fanpage_care_v1.knowledge where id=${prepared.sourceId}::uuid and source_hash=${prepared.sourceHash}`;
   if(!guard?.external_data_authorized||guard.live_enabled!==false||!guard.enabled||!guard.data_authorized||!(Date.parse(guard.price_valid_until)>Date.now())||!freeState(guard.price_bound,fp).ok||k?.version!==prepared.version||JSON.stringify(publicPrompt(k))!==JSON.stringify(prepared.messages))throw Error("guard_changed");
   dispatched=true;
   const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model:MODEL,messages:prepared.messages,max_completion_tokens:MAX_OUTPUT,reasoning_effort:"low",temperature:0,stream:false}),signal:AbortSignal.timeout(15000)});
   if(!response.ok){
    const until=pauseUntil(response.status,response.headers.get("retry-after"));
    if(until)await db.begin(async tx=>{await tx`select id from fanpage_care_v1.controls where id for update`;await tx`update fanpage_care_v1.providers set price_bound=jsonb_set(price_bound,'{blockedUntil}',to_jsonb(greatest(coalesce((price_bound->>'blockedUntil')::timestamptz,'-infinity'::timestamptz),${until}::timestamptz)::text)) where provider='groq' and model=${MODEL} and price_bound->>'mode'='free_only'`});
    throw Error("provider_rejected");
   }
   const reader=response.body?.getReader();if(!reader)throw Error("empty_response");
   const chunks:Uint8Array[]=[];let size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)throw Error("response_limit");chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
   const out=JSON.parse(new TextDecoder().decode(bytes));
   if(out.model!==MODEL||out.choices?.length!==1||out.choices[0]?.finish_reason!=="stop"||out.choices[0]?.message?.tool_calls||out.choices[0]?.message?.function_call||!Number.isSafeInteger(out.usage?.prompt_tokens)||out.usage.prompt_tokens<0||out.usage.prompt_tokens>131072||!Number.isSafeInteger(out.usage?.completion_tokens)||out.usage.completion_tokens<0||out.usage.completion_tokens>MAX_OUTPUT||typeof out.choices[0]?.message?.content!=="string")throw Error("invalid_output");
   await db`select fanpage_care_v1.settle_cost(${requestId}::uuid,NULL,false)`;
   const result=await db.begin(async tx=>{
    await tx`select id from fanpage_care_v1.controls where id for update`;
    const [current]=await tx`select * from fanpage_care_v1.knowledge where id=${prepared.sourceId}::uuid and source_hash=${prepared.sourceHash} for share`;
    const safe=current?.version===prepared.version&&JSON.stringify(publicPrompt(current))===JSON.stringify(prepared.messages)?reviewStyledRewrite(out.choices[0].message.content,current):null;
    // Preserve only exact approved text in legacy shared draft history. The unapproved rewrite is never persisted or sent.
    await tx`update fanpage_care_v1.public_drafts set state=${safe?"complete":"blocked"},draft=${safe?safe.approved_source:null},finished_at=now() where request_id=${requestId}::uuid and state='reserved'`;
    await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('draft_quality_fallback',${user.id}::uuid,${requestId}::uuid,${safe?.quality??"flexible_source_changed"})`;
    if(safe){const usage=usageCode(out.usage);if(!usage)throw Error("usage_unverified");await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('free_qa_usage_verified',${user.id}::uuid,${requestId}::uuid,${usage})`;await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('free_qa_key_bound',${user.id}::uuid,${requestId}::uuid,${fp})`;}
    return safe;
   });
   if(!result)return reply(422,{error:"Nguồn thay đổi. Bản nháp bị chặn."});
   return reply(200,{...result,model:MODEL,provider_response_verified:true,cached:false,reserved_vnd:prepared.ceiling,source_version:prepared.version,settlement:"pending_billing_reconciliation",usage:{input_tokens:out.usage.prompt_tokens,output_tokens:out.usage.completion_tokens},request_id:requestId});
  }catch{
   if(!dispatched){
    try{
     await db.begin(async tx=>{
      const [settle]=await tx`select fanpage_care_v1.settle_cost(${requestId}::uuid,0,true) as ok`;
      if(settle?.ok!==true)throw Error("release_unverified");
      await tx`update fanpage_care_v1.public_drafts set state='blocked',finished_at=now() where request_id=${requestId}::uuid and state='reserved'`;
      await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('free_qa_undispatched_release',${user.id}::uuid,${requestId}::uuid,'no_provider_request_started')`;
     });
     return reply(409,{error:"Đã chặn trước khi gọi Groq. Đã hoàn khoản giữ chỗ."});
    }catch{/* keep conservative hold if release cannot be proven */}
   }
   await db`select fanpage_care_v1.settle_cost(${requestId}::uuid,NULL,false)`;
   await db`update fanpage_care_v1.public_drafts set state='uncertain',finished_at=now() where request_id=${requestId}::uuid and state='reserved'`;
   return reply(502,{error:"Kết quả chưa xác định; không tự gọi lại. Khoản giữ chỗ chờ đối soát."});
  }
 }catch{return reply(503,{error:"Backend chưa sẵn sàng. Không gửi tin."})}
});
