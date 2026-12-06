import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {MODEL,MAX_OUTPUT,publicPrompt,validateDraft} from "./provider-policy.mjs";
import {fingerprint,freeState,pauseUntil} from "./free-first.mjs";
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
  if(!body||!["readiness","draft","probe"].includes(body.action)||Object.keys(body).some(k=>!["action","id","hash","confirm"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  // Dedicated key only; do not reuse keys from other apps or print secrets.
  const apiKey=Deno.env.get("CARE_GROQ_API_KEY")||"", keyFp=await fingerprint(apiKey);
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin."});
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
    return reply(200,{probe:probe??null,connection,model_available:modelAvailable,model:MODEL,key_configured:!!apiKey,provider_approved:!!(p?.enabled&&p?.data_authorized),external_data_authorized:!!c?.external_data_authorized,billing_ready:false,free_only:true,free_ready:!!(p&&p.enabled&&p.data_authorized&&c?.external_data_authorized&&c?.live_enabled===false&&Date.parse(p.price_valid_until)>Date.now()&&freeState(p.price_bound,keyFp).ok&&remaining>=1000),free_reason:freeState(p?.price_bound,keyFp).reason??null,free_expires_at:freeState(p?.price_bound,keyFp).expiresAt??null,cap_vnd:c?.cap_vnd??null,live_send:false});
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
   const [b]=await tx`SELECT fanpage_care_v1.reserve_cost(${requestId}::uuid,'groq',${MODEL},${ceiling},false) AS ok`;
   if(!b?.ok)return null;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES ('provider_reserved',${user.id}::uuid,${requestId}::uuid,'public_approved_source_only')`;
   return {messages,ceiling,sourceId:k.id,sourceVersion:k.version,sourceUrl:k.source_url,sourceHash:k.source_hash};
  });
  if(!prepared)return reply(409,{error:"Chưa đủ điều kiện bảo mật, nguồn, phê duyệt hoặc ngân sách. Không gọi API."});
  // Real inference, fixed endpoint, no tools, no automatic retry. Conservative reservation
  // remains held until provider billing is independently reconciled, including uncertainty.
  try{
   const [guard]=await db`SELECT c.external_data_authorized,c.live_enabled,p.enabled,p.data_authorized,p.price_valid_until,p.price_bound FROM fanpage_care_v1.controls c JOIN fanpage_care_v1.providers p ON p.provider='groq' AND p.model=${MODEL} WHERE c.id`;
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
   if(!validateDraft(answer))return reply(422,{error:"Bản nháp không vượt qua kiểm tra nội dung an toàn. Khoản giữ chỗ vẫn chờ đối soát.",request_id:requestId});
   const [current]=await db`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${prepared.sourceId}::uuid AND source_hash=${prepared.sourceHash}`;
   if(!publicPrompt(current)||current.version!==prepared.sourceVersion)return reply(409,{error:"Nguồn đã hết hiệu lực hoặc thay đổi trong khi xử lý. Không sử dụng bản nháp.",request_id:requestId});
   return reply(200,{draft:answer,review_required:true,sent:false,source:{id:prepared.sourceId,version:prepared.sourceVersion,url:prepared.sourceUrl},request_id:requestId,reserved_vnd:prepared.ceiling,settlement:"pending_billing_reconciliation"});

  }catch{
   await db`SELECT fanpage_care_v1.settle_cost(${requestId}::uuid,NULL,false)`;
   return reply(502,{error:"Không xác nhận được phản hồi AI. Giữ nguyên khoản dự phòng chi phí; không tự thử lại.",request_id:requestId});
  }
 }catch{return reply(503,{error:"Backend chưa sẵn sàng. Không thực hiện gửi tin."});}
});
