import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {MODEL,MAX_OUTPUT,costCeiling,publicPrompt,validateDraft} from "./provider-policy.mjs";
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
  const apiKey=Deno.env.get("CARE_GROQ_API_KEY")||"";
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin."});
  if(body.action==="readiness"){
    const [c]=await db`SELECT external_data_authorized,cap_vnd FROM fanpage_care_v1.controls WHERE id`;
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
    return reply(200,{probe:probe??null,connection,model_available:modelAvailable,model:MODEL,key_configured:!!apiKey,provider_approved:!!(p?.enabled&&p?.data_authorized),external_data_authorized:!!c?.external_data_authorized,billing_ready:!!(p&&Date.parse(p.price_valid_until)>Date.now()&&costCeiling(p.price_bound)),cap_vnd:c?.cap_vnd??null,live_send:false});
  }

  if(body.action==="probe"){
   if(!apiKey||body.confirm!==true||Object.keys(body).some(k=>!["action","confirm"].includes(k)))return reply(400,{error:"Cần xác nhận kiểm thử bằng dữ liệu công khai."});
   // One lifetime attempt, reserved in the same monthly ledger. This is QA only,
   // not an approval of a provider, a pricing contract or customer-data egress.
   const prep=await db.begin(async(tx)=>{
    const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role))return {status:"forbidden"};
    const [c]=await tx`SELECT cap_vnd,live_enabled,external_data_authorized FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
    if(!c||c.live_enabled||c.external_data_authorized)return {status:"disabled"};
    const [old]=await tx`SELECT state,http_status FROM fanpage_care_v1.provider_probe WHERE id`;
    if(old)return {status:"already_attempted",probe:old};
    const [month]=await tx`SELECT date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text AS m`;
    await tx`INSERT INTO fanpage_care_v1.monthly_budget(month_start,cap_vnd) VALUES (${month.m}::date,${c.cap_vnd}) ON CONFLICT DO NOTHING`;
    const [b]=await tx`SELECT cap_vnd,spent_vnd,reserved_vnd FROM fanpage_care_v1.monthly_budget WHERE month_start=${month.m}::date FOR UPDATE`;
    if(!b||Math.min(Number(b.cap_vnd),Number(c.cap_vnd))-Number(b.spent_vnd)-Number(b.reserved_vnd)<5000)return {status:"budget_blocked"};
    await tx`INSERT INTO fanpage_care_v1.provider_probe(id,month_start,reserved_vnd,actor) VALUES (true,${month.m}::date,5000,${user.id}::uuid)`;
    await tx`UPDATE fanpage_care_v1.monthly_budget SET reserved_vnd=reserved_vnd+5000 WHERE month_start=${month.m}::date`;
    return {status:"reserved"};
   });
   if(prep.status!=="reserved")return reply(prep.status==="already_attempted"?200:409,{...prep,sent:false});
   let state="uncertain",httpStatus:null|number=null;
   try{
    const check=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model:MODEL,messages:[{role:"user",content:"Trả lời đúng một từ OK. Đây chỉ là kiểm tra kỹ thuật."}],max_completion_tokens:256,reasoning_effort:"low",temperature:0,stream:false}),signal:AbortSignal.timeout(15000)});
    httpStatus=check.status;
    if(!check.ok)state="failed";else{
      const out=await check.json();
      const answer=out?.choices?.[0]?.message?.content;
      state=typeof answer==="string"&&answer.trim().toUpperCase()==="OK"?"passed":"failed";
    }
   }catch{state="uncertain";}
   // Keep full reserve until actual billing evidence is reconciled. No automatic retry.
   await db`UPDATE fanpage_care_v1.provider_probe SET state=${state},http_status=${httpStatus},finished_at=now() WHERE id AND state='reserved'`;
   return reply(200,{status:state,http_status:httpStatus,reserved_vnd:5000,sent:false,review_required:true});
  }
  if(!apiKey||body.confirm!==true||!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(409,{error:"Thiếu khóa riêng hoặc xác nhận nguồn."});
  const requestId=crypto.randomUUID();
  const prepared=await db.begin(async(tx)=>{
   const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!actor?.is_active||!["owner","admin"].includes(actor.role))return null;
   const [c]=await tx`SELECT external_data_authorized FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c?.external_data_authorized)return null;
   const [p]=await tx`SELECT enabled,data_authorized,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR SHARE`;
   if(!p?.enabled||!p?.data_authorized||Date.parse(p.price_valid_until)<=Date.now())return null;
   const ceiling=costCeiling(p.price_bound);if(!ceiling)return null;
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
   const r=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({model:MODEL,messages:prepared.messages,max_completion_tokens:MAX_OUTPUT,reasoning_effort:"low",temperature:0,stream:false}),signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error("provider_rejected");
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
