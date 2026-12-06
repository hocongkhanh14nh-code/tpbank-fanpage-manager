import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {MODEL,MAX_OUTPUT,publicPrompt,validateDraft,preserveApprovedDraft} from "./provider-policy.mjs";
import {fingerprint,freeState,pauseUntil,makeFreeConfig} from "./free-first.mjs";
const originAllowed="https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===originAllowed?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==originAllowed)return reply(403,{error:"Chỉ hỗ trợ Preview 5."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>500)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!body||!["readiness","draft","probe","free_activate","free_pause","draft_history","local_draft"].includes(body.action)||Object.keys(body).some(k=>!["action","id","hash","confirm","confirm_free","confirm_retention","confirm_key","confirm_no_upgrade"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  // Dedicated key only; do not reuse keys from other apps or print secrets.
  const apiKey=Deno.env.get("CARE_GROQ_API_KEY")||"", keyFp=await fingerprint(apiKey);
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin."});

  if(body.action==="free_activate"||body.action==="free_pause"){
   if(m.role!=="owner")return reply(403,{error:"Chỉ Owner được xác nhận nhà cung cấp."});
   const activating=body.action==="free_activate";
   if(activating&&(!apiKey||!["confirm_free","confirm_retention","confirm_key","confirm_no_upgrade"].every(k=>body[k]===true)))return reply(400,{error:"Cần đủ xác nhận Groq Free."});
   if(activating){
    const meta=await fetch("https://api.groq.com/openai/v1/models",{method:"GET",redirect:"error",headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"},signal:AbortSignal.timeout(6500)});
    if(!meta.ok)return reply(409,{error:"Không xác minh được kết nối Groq."});
    const models=await meta.json();
    if(!Array.isArray(models?.data)||!models.data.some((x:{id?:string})=>x?.id===MODEL))return reply(409,{error:"Mô hình chưa khả dụng."});
   }
   const result=await db.begin(async(tx)=>{
    const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
    if(!actor?.is_active||actor.role!=="owner")return "forbidden";
    const [c]=await tx`SELECT cap_vnd,live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
    if(!c||c.live_enabled!==false)return "preview_only";
    const [old]=await tx`SELECT price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR UPDATE`;
    if(old&&old.price_bound?.mode!=="free_only")return "existing_provider_review";
    if(!activating){
     await tx`UPDATE fanpage_care_v1.providers SET enabled=false WHERE provider='groq' AND model=${MODEL} AND price_bound->>'mode'='free_only'`;
     await tx`INSERT INTO fanpage_care_v1.audit(action,actor,reason_code) VALUES('free_first_paused',${user.id}::uuid,'owner_public_preview')`;
     return "paused";
    }
    const [probe]=await tx`SELECT state FROM fanpage_care_v1.provider_probe WHERE id`;
    if(probe?.state!=="passed")return "probe_required";
    if(old?.price_bound?.blockedUntil&&Date.parse(old.price_bound.blockedUntil)>Date.now())return "provider_cooldown";
    const cfg=makeFreeConfig(keyFp);
    await tx`INSERT INTO fanpage_care_v1.providers(provider,model,enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound) VALUES('groq',${MODEL},true,true,${user.id}::uuid,now(),${cfg.verifiedUntil}::timestamptz,${JSON.stringify(cfg)}::text::jsonb) ON CONFLICT(provider,model) DO UPDATE SET enabled=true,data_authorized=true,approved_by=excluded.approved_by,approved_at=excluded.approved_at,price_valid_until=excluded.price_valid_until,price_bound=excluded.price_bound`;
    await tx`UPDATE fanpage_care_v1.controls SET external_data_authorized=true,revision=revision+1,updated_at=now() WHERE id AND NOT live_enabled`;
    await tx`INSERT INTO fanpage_care_v1.audit(action,actor,reason_code) VALUES('free_first_attested',${user.id}::uuid,'owner_free_only_12h_public_preview')`;
    return "activated";
   });
   return reply(["activated","paused"].includes(result)?200:409,{status:result,sent:false,live_send:false});
  }
  if(body.action==="readiness"){
    const [c]=await db`SELECT external_data_authorized,cap_vnd,live_enabled FROM fanpage_care_v1.controls WHERE id`;
    const [p]=await db`SELECT enabled,data_authorized,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL}`;
    let connection="missing_key",modelAvailable=false;
    if(apiKey){
      try{
        // Metadata-only: no inference, prompts, customer data or database records sent.
        const check=await fetch("https://api.groq.com/openai/v1/models",{method:"GET",redirect:"error",headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"},signal:AbortSignal.timeout(6500)});
        if(check.ok){const models=await check.json();if(!Array.isArray(models?.data)){connection="invalid_response";}else{connection="connected";modelAvailable=models.data.some((x:{id?:string})=>x?.id===MODEL);}}
        else connection=check.status===401||check.status===403?"key_rejected":check.status===429?"rate_limited":"provider_error";
      }catch{connection="network_error";}
    }
    const [probe]=await db`SELECT state,http_status,started_at,finished_at FROM fanpage_care_v1.provider_probe WHERE id`;
    const [budget]=await db`SELECT cap_vnd,spent_vnd,reserved_vnd FROM fanpage_care_v1.monthly_budget WHERE month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
    const remaining=Math.min(Number(c?.cap_vnd??0),Number(budget?.cap_vnd??c?.cap_vnd??0))-Number(budget?.spent_vnd??0)-Number(budget?.reserved_vnd??0);
    return reply(200,{probe:probe??null,connection,model_available:modelAvailable,model:MODEL,key_configured:!!apiKey,provider_approved:!!(p?.enabled&&p?.data_authorized),external_data_authorized:!!c?.external_data_authorized,billing_ready:false,free_only:true,can_attest:m.role==='owner',free_ready:!!(p&&p.enabled&&p.data_authorized&&c?.external_data_authorized&&c?.live_enabled===false&&Date.parse(p.price_valid_until)>Date.now()&&freeState(p.price_bound,keyFp).ok&&remaining>=1000),free_reason:freeState(p?.price_bound,keyFp).reason??null,free_expires_at:freeState(p?.price_bound,keyFp).expiresAt??null,cap_vnd:c?.cap_vnd??null,live_send:false});
  }


  if(body.action==="local_draft"){
   if(!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(400,{error:"Cần đúng phiên bản nguồn."});
   const result=await db.begin(async(tx)=>{
    const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role))return null;
    const [c]=await tx`select live_enabled,allow_fallback from fanpage_care_v1.controls where id for share`;
    if(c?.live_enabled!==false||c.allow_fallback!==true)return null;
    const [k]=await tx`select * from fanpage_care_v1.knowledge where id=${body.id}::uuid and source_hash=${body.hash} for share`;
    const safe=preserveApprovedDraft(null,k);
    if(!safe)return null;
    return {...safe,source:{id:k.id,version:k.version,url:k.source_url},review_required:true,sent:false,cached:true,local_only:true,external_calls:0,reserved_vnd:0};
   });
   return result?reply(200,result):reply(409,{error:"Chưa đủ nguồn hoặc quyền dự phòng nội bộ.",sent:false});
  }
  if(body.action==="draft_history"){
   if(!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(400,{error:"Cần phiên bản nguồn."});
   const [row]=await db`SELECT k.*, d.draft AS candidate,d.request_id,d.finished_at FROM fanpage_care_v1.knowledge k JOIN fanpage_care_v1.public_drafts d ON d.knowledge_id=k.id AND d.source_hash=k.source_hash WHERE k.id=${body.id}::uuid AND k.source_hash=${body.hash} AND d.state='complete' ORDER BY d.created_at DESC LIMIT 1`;
   if(!row||!validateDraft(row.candidate))return reply(200,{found:false,sent:false});
   const safe=preserveApprovedDraft(row.candidate,row);
   if(!safe)return reply(200,{found:false,sent:false});
   return reply(200,{found:true,...safe,review_required:true,sent:false,cached:true,source:{id:row.id,version:row.version,url:row.source_url},request_id:row.request_id,reserved_vnd:0,settlement:"existing_reservation"});
  }
  if(body.action==="probe"){
   // Existing successful probe is retained. No second inference bypassing Free-first.
   const [old]=await db`SELECT state,http_status,finished_at FROM fanpage_care_v1.provider_probe WHERE id`;
   return reply(old?200:409,{status:old?"already_attempted":"free_attestation_required",probe:old??null,sent:false});
  }
  if(!apiKey||body.confirm!==true||!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(409,{error:"Thiếu khóa riêng hoặc xác nhận nguồn."});
  const requestId=crypto.randomUUID();
  const prepared=await db.begin(async(tx)=>{
   const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!actor?.is_active||!["owner","admin"].includes(actor.role))return null;
   const [c]=await tx`SELECT external_data_authorized,live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c?.external_data_authorized||c.live_enabled!==false)return null;
   const [p]=await tx`SELECT enabled,data_authorized,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR SHARE`;
   if(!p?.enabled||!p?.data_authorized||Date.parse(p.price_valid_until)<=Date.now())return null;
   const free=freeState(p.price_bound,keyFp);if(!free.ok)return null;const ceiling=free.ceiling;
   const [k]=await tx`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${body.id}::uuid AND source_hash=${body.hash} FOR SHARE`;
   const messages=publicPrompt(k);if(!messages)return null;
   const [day]=await tx`SELECT (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text AS d`;
   const [existing]=await tx`SELECT request_id,state,draft FROM fanpage_care_v1.public_drafts WHERE knowledge_id=${k.id}::uuid AND source_hash=${k.source_hash} AND model=${MODEL} AND day_vn=${day.d}::date`;
   if(existing)return {cached:true,existing,record:k,sourceId:k.id,sourceVersion:k.version,sourceUrl:k.source_url};
   const [b]=await tx`SELECT fanpage_care_v1.reserve_cost(${requestId}::uuid,'groq',${MODEL},${ceiling},false) AS ok`;
   if(!b?.ok)return null;
   await tx`INSERT INTO fanpage_care_v1.public_drafts(request_id,knowledge_id,source_hash,model,day_vn,actor) VALUES(${requestId}::uuid,${k.id}::uuid,${k.source_hash},${MODEL},${day.d}::date,${user.id}::uuid)`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES ('provider_reserved',${user.id}::uuid,${requestId}::uuid,'public_approved_source_only')`;
   return {messages,ceiling,sourceId:k.id,sourceVersion:k.version,sourceUrl:k.source_url,sourceHash:k.source_hash};
  });
  if(!prepared)return reply(409,{error:"Chưa đủ điều kiện bảo mật, nguồn, phê duyệt hoặc ngân sách. Không gọi API."});
  if("cached" in prepared){
   const e=prepared.existing;
   if(e.state!=="complete"||!validateDraft(e.draft))return reply(409,{error:"Lần xử lý trước chưa có kết quả an toàn. Không gọi lặp trong ngày.",sent:false});
   const safe=preserveApprovedDraft(e.draft,prepared.record);if(!safe)return reply(409,{error:"Nguồn không còn đáp ứng kiểm duyệt.",sent:false});
   return reply(200,{...safe,review_required:true,sent:false,cached:true,source:{id:prepared.sourceId,version:prepared.sourceVersion,url:prepared.sourceUrl},request_id:e.request_id,reserved_vnd:0,settlement:"existing_reservation"});
  }
  // Real inference, fixed endpoint, no tools, no automatic retry. Conservative reservation
  // remains held until provider billing is independently reconciled, including uncertainty.
  try{
   const [guard]=await db`SELECT c.external_data_authorized,c.live_enabled,p.enabled,p.data_authorized,p.price_valid_until,p.price_bound FROM fanpage_care_v1.controls c JOIN fanpage_care_v1.providers p ON p.provider='groq' AND p.model=${MODEL} WHERE c.id`;
   const [sourceBeforeCall]=await db`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${prepared.sourceId}::uuid AND source_hash=${prepared.sourceHash}`;
   if(!publicPrompt(sourceBeforeCall)||sourceBeforeCall.version!==prepared.sourceVersion)throw Error("source_guard_changed");
   if(!guard?.external_data_authorized||guard.live_enabled!==false||!guard.enabled||!guard.data_authorized||Date.parse(guard.price_valid_until)<=Date.now()||!freeState(guard.price_bound,keyFp).ok)throw Error("free_guard_changed");
   const r=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model:MODEL,messages:prepared.messages,max_completion_tokens:MAX_OUTPUT,reasoning_effort:"low",temperature:0,stream:false}),signal:AbortSignal.timeout(15000)});
   if(!r.ok){
    const until=pauseUntil(r.status,r.headers.get("retry-after"));
    if(until)await db.begin(async(tx)=>{
     await tx`SELECT id FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
     await tx`UPDATE fanpage_care_v1.providers SET price_bound=jsonb_set(price_bound,'{blockedUntil}',to_jsonb(greatest(coalesce((price_bound->>'blockedUntil')::timestamptz,'-infinity'::timestamptz),${until}::timestamptz)::text)) WHERE provider='groq' AND model=${MODEL} AND price_bound->>'mode'='free_only'`;
    });
    throw Error("provider_rejected");
   }
   const d=await r.json();const answer=d?.choices?.[0]?.message?.content;
   if(typeof answer!=="string"||!answer.trim()||answer.length>4000)throw Error("invalid_output");
   await db`SELECT fanpage_care_v1.settle_cost(${requestId}::uuid,NULL,false)`;
   const result=await db.begin(async(tx)=>{
    await tx`SELECT id FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
    const [current]=await tx`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${prepared.sourceId}::uuid AND source_hash=${prepared.sourceHash} FOR SHARE`;
    const safe=current?.version===prepared.sourceVersion?preserveApprovedDraft(answer,current):null;
    await tx`UPDATE fanpage_care_v1.public_drafts SET state=${safe?"complete":"blocked"},draft=${safe?safe.draft:null},finished_at=now() WHERE request_id=${requestId}::uuid AND state='reserved'`;
    if(safe?.quality==="approved_source_fallback"){
     await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES('draft_quality_fallback',${user.id}::uuid,${requestId}::uuid,'approved_text_not_preserved')`;
     if(!await tx`SELECT id FROM fanpage_care_v1.learning_proposals WHERE source_id=${current.id}::uuid AND reason_code='approved_text_not_preserved' AND status='pending'`.then(rows=>rows.length))await tx`INSERT INTO fanpage_care_v1.learning_proposals(category,source_id,reason_code) VALUES(${current.category},${current.id}::uuid,'approved_text_not_preserved')`;
    }
    return safe;
   });
   if(!result)return reply(422,{error:"Nội dung hoặc nguồn không vượt qua kiểm tra an toàn. Khoản giữ chỗ vẫn chờ đối soát.",request_id:requestId});

   return reply(200,{...result,review_required:true,sent:false,source:{id:prepared.sourceId,version:prepared.sourceVersion,url:prepared.sourceUrl},request_id:requestId,reserved_vnd:prepared.ceiling,settlement:"pending_billing_reconciliation"});

  }catch{
   await db`SELECT fanpage_care_v1.settle_cost(${requestId}::uuid,NULL,false)`;
   await db`UPDATE fanpage_care_v1.public_drafts SET state='uncertain',finished_at=now() WHERE request_id=${requestId}::uuid AND state='reserved'`;
   return reply(502,{error:"Không xác nhận được phản hồi AI. Giữ nguyên khoản dự phòng chi phí; không tự thử lại.",request_id:requestId});
  }
 }catch{return reply(503,{error:"Backend chưa sẵn sàng. Không thực hiện gửi tin."});}
});
