import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {MODEL,MAX_OUTPUT,publicPrompt,validateDraft,preserveApprovedDraft} from "./provider-policy.mjs";
const originAllowed=new Set(["https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":originAllowed.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!originAllowed.has(origin))return reply(403,{error:"Chỉ hỗ trợ Preview cô lập đã cấp phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>500)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!body||!["readiness","draft_history","local_draft","save_local_draft"].includes(body.action)||Object.keys(body).some(k=>!["action","id","hash","confirm"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin."});

  const [releaseControl]=await db`SELECT live_enabled FROM fanpage_care_v52_preview.controls WHERE id`;if(releaseControl?.live_enabled!==false)return reply(409,{error:"Trung tâm quản trị đang khóa."});
  if(body.action==="readiness")return reply(200,{provider_approved:false,external_data_authorized:false,free_ready:false,connection:"preview_disabled",model_available:false,key_configured:false,can_attest:false,local_only:true,external_calls:0,sent:false});
  if(body.action==="local_draft"||body.action==="save_local_draft"){
   if(body.action==="save_local_draft"&&body.confirm!==true)return reply(400,{error:"Cần xác nhận lưu bản nháp Preview."});
   if(!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(400,{error:"Cần đúng phiên bản nguồn."});
   const result=await db.begin(async(tx)=>{
    const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role))return null;
    const [c]=await tx`select live_enabled,allow_fallback from fanpage_care_v52_preview.controls where id for share`;
    if(c?.live_enabled!==false||c.allow_fallback!==true)return null;
    const [k]=await tx`select * from fanpage_care_v52_preview.knowledge where id=${body.id}::uuid and source_hash=${body.hash} for share`;
    const safe=k?.scope?.source_monitor_hold===true?null:preserveApprovedDraft(null,k);
    if(!safe)return null;
    if(actor.role!=="owner"||body.action!=="save_local_draft")return {...safe,source:{id:k.id,version:k.version,url:k.source_url},saved:false,review_required:true,sent:false,cached:true,local_only:true,external_calls:0,reserved_vnd:0};
    const [saved]=await tx`insert into fanpage_care_v52_preview.public_drafts(request_id,knowledge_id,source_hash,model,day_vn,actor,state,draft,finished_at) values(gen_random_uuid(),${k.id}::uuid,${k.source_hash},'local_exact_text',(now() at time zone 'Asia/Ho_Chi_Minh')::date,${user.id}::uuid,'complete',${safe.draft},now()) on conflict(knowledge_id,source_hash,model,day_vn) do update set draft=excluded.draft,state='complete',finished_at=now() returning request_id`;
    return {...safe,source:{id:k.id,version:k.version,url:k.source_url},request_id:saved.request_id,saved:true,review_required:true,sent:false,cached:true,local_only:true,external_calls:0,reserved_vnd:0};
   });
   return result?reply(200,result):reply(409,{error:"Chưa đủ nguồn hoặc quyền dự phòng nội bộ.",sent:false});
  }
  if(body.action==="draft_history"){
   if(!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||""))return reply(400,{error:"Cần phiên bản nguồn."});
   const [row]=await db`SELECT k.*, d.draft AS candidate,d.request_id,d.finished_at,d.model FROM fanpage_care_v52_preview.knowledge k JOIN fanpage_care_v52_preview.public_drafts d ON d.knowledge_id=k.id AND d.source_hash=k.source_hash WHERE k.id=${body.id}::uuid AND k.source_hash=${body.hash} AND d.state='complete' ORDER BY d.created_at DESC LIMIT 1`;
   if(!row||!validateDraft(row.candidate))return reply(200,{found:false,sent:false});
   const safe=row.scope?.source_monitor_hold===true?null:preserveApprovedDraft(row.candidate,row);
   if(!safe)return reply(200,{found:false,sent:false});
   return reply(200,{found:true,...safe,review_required:true,sent:false,cached:true,source:{id:row.id,version:row.version,url:row.source_url},request_id:row.request_id,reserved_vnd:0,local_only:row.model==="local_exact_text",external_calls:0,settlement:row.model==="local_exact_text"?"no_reservation":"existing_reservation"});
  }
  return reply(400,{error:"Hành động không được hỗ trợ."});
 }catch{return reply(503,{error:"Chưa xác nhận được bản nháp nội bộ."});}
});
