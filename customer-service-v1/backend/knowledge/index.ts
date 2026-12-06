import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
const originAllowed="https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Curated public source only. No customer text, no arbitrary URL, no model call.
const sources=[{id:"qr-product",url:"https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang",question:"QR Vạn năng TPBank là gì?",answer:"QR Vạn năng là giải pháp giúp nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia qua một mã QR. Điều kiện và phạm vi sử dụng cần được đối chiếu với chính sách hiện hành.",category:"product"}];
async function snapshot(source:string){
 if(!sources.some(s=>s.url===source))throw Error("source not allowed");
 const r=await fetch(source,{redirect:"error",signal:AbortSignal.timeout(8000),headers:{Accept:"text/html"}});
 if(!r.ok||!r.body||!(r.headers.get("content-type")||"").toLowerCase().includes("text/html"))throw Error("source unavailable");
 const reader=r.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2_000_000)throw Error("source too large");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
 if(n===0)throw Error("empty source");
 return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
}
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
  if(!body||!["list","propose"].includes(body.action)||Object.keys(body).some(k=>!["action","source"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin được sử dụng."});
  if(body.action==="list"){
   const rows=await db`SELECT id,version,category,question,answer,source_url,source_hash,status,valid_from,valid_until,created_at FROM fanpage_care_v1.knowledge WHERE visibility='public' ORDER BY created_at DESC LIMIT 50`;
   return reply(200,{sources:sources.map(s=>({id:s.id,url:s.url,question:s.question})),rows});
  }
  const source=sources.find(s=>s.id===body.source);
  if(!source)return reply(400,{error:"Nguồn chưa nằm trong danh mục."});
  const hash=await snapshot(source.url);
  const result=await db.begin(async(tx)=>{
   const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!actor?.is_active||!["owner","admin"].includes(actor.role))return {forbidden:true};
   const [c]=await tx`SELECT learning,verify_online FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c?.learning||!c?.verify_online)return {disabled:true};
   const [previous]=await tx`SELECT id,family_id,version,source_hash,status FROM fanpage_care_v1.knowledge WHERE source_url=${source.url} AND question=${source.question} ORDER BY version DESC LIMIT 1`;
   if(previous?.source_hash===hash&&["pending","approved"].includes(previous.status))return {id:previous.id,unchanged:true};
   // No approval: source reachability/hash does not establish factual support or policy validity.
   // Dates are provisional review bounds only; approved validity must be set by authorized reviewer.
   const scope=JSON.stringify({source_kind:"public_web",review_required:true,conditions_verified:false,provisional_dates:true});
   const [row]=await tx`INSERT INTO fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,created_by) VALUES (${previous?.family_id??crypto.randomUUID()}::uuid,${previous?Number(previous.version)+1:1},${source.category},'public',${source.question},${source.answer},${source.url},${hash},${scope}::jsonb,now(),now()+interval '7 days',${user.id}::uuid) RETURNING id`;
   await tx`INSERT INTO fanpage_care_v1.learning_proposals(category,source_id,reason_code) VALUES (${source.category},${row.id}::uuid,'public_source_review_required')`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES ('knowledge_proposed',${user.id}::uuid,${row.id}::uuid,'public_source_review_required')`;
   // Changed public source invalidates prior approved answer for same family; never auto-promote new version.
   if(previous&&previous.source_hash!==hash)await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE family_id=${previous.family_id}::uuid AND status='approved'`;
   return {id:row.id,unchanged:false};
  });
  if("forbidden" in result)return reply(403,{error:"Quyền đã thay đổi."});
  if("disabled" in result)return reply(409,{error:"Chức năng nghiên cứu chưa bật."});
  return reply(200,{...result,status:"pending_review",sent:false});
 }catch{return reply(503,{error:"Không xác minh hoặc lưu được nguồn. Không có nội dung nào được tự động duyệt."});}
});
