import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {routePublicQuery} from "./knowledge-router.mjs";
const originAllowed="https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Curated public source only. No customer text, no arbitrary URL, no model call.
const sources=[{id:"qr-product",url:"https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang",question:"QR Vạn năng TPBank là gì?",answer:"QR Vạn năng là giải pháp giúp nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia qua một mã QR. Điều kiện và phạm vi sử dụng cần được đối chiếu với chính sách hiện hành.",category:"product"}];
class KnowledgeError extends Error {
 constructor(public code:string){super(code);}
}
function safeOfficialUrl(value:string,base?:string){
 let u:URL;try{u=new URL(value,base);}catch{throw new KnowledgeError("SOURCE_REDIRECT_INVALID");}
 if(u.protocol!=="https:"||!["tpb.vn","www.tpb.vn"].includes(u.hostname)||u.username||u.password||u.port)throw new KnowledgeError("SOURCE_REDIRECT_BLOCKED");
 return u.href;
}
async function snapshot(source:string){
 if(!sources.some(s=>s.url===source))throw new KnowledgeError("SOURCE_NOT_ALLOWED");
 let current=safeOfficialUrl(source),r:Response|undefined;
 const signal=AbortSignal.timeout(12000);
 try{
  for(let hop=0;hop<=4;hop++){
   r=await fetch(current,{redirect:"manual",signal,headers:{Accept:"text/html","Accept-Language":"vi-VN,vi;q=0.9"}});
   if(![301,302,303,307,308].includes(r.status))break;
   const target=r.headers.get("location");await r.body?.cancel().catch(()=>{});
   if(!target||hop===4)throw new KnowledgeError("SOURCE_REDIRECT_LIMIT");
   current=safeOfficialUrl(target,current);
  }
 }catch(e){if(e instanceof KnowledgeError)throw e;throw new KnowledgeError(signal.aborted?"SOURCE_TIMEOUT":"SOURCE_NETWORK");}
 if(!r?.ok)throw new KnowledgeError("SOURCE_HTTP_"+(r?.status??0));
 if(!r.body||!(r.headers.get("content-type")||"").toLowerCase().includes("text/html"))throw new KnowledgeError("SOURCE_CONTENT_TYPE");
 const reader=r.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2_000_000)throw new KnowledgeError("SOURCE_TOO_LARGE");chunks.push(value);}}catch(e){if(e instanceof KnowledgeError)throw e;throw new KnowledgeError(signal.aborted?"SOURCE_TIMEOUT":"SOURCE_READ_FAILED");}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
 if(n===0)throw new KnowledgeError("SOURCE_EMPTY");
 // Validate expected product evidence; do not hash a generic home, CAPTCHA, or error page.
 const html=new TextDecoder().decode(bytes).normalize("NFC");
 if(!/QR\s*Vạn\s*năng/i.test(html)&&!/QR\s*V&#(?:7841|x1ea1);n\s*n&#(?:259|x103);ng/i.test(html))throw new KnowledgeError("SOURCE_PRODUCT_NOT_FOUND");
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
  const raw=await req.text();if(raw.length>3000)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!body||!["list","propose","approve","reject","revoke","retrieve","route"].includes(body.action)||Object.keys(body).some(k=>!["action","source","id","hash","validUntil","confirm","query"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin được sử dụng."});
  if(body.action==="list"){
   const rows=await db`SELECT id,version,category,question,answer,source_url,source_hash,status,valid_from,valid_until,created_at, (status='approved' AND approved_by IS NOT NULL AND valid_from<=now() AND valid_until>now() AND scope->>'conditions_verified'='true' AND scope->>'general'='true' AND category IN ('faq','product','service')) IS TRUE AS draft_eligible FROM fanpage_care_v1.knowledge WHERE visibility='public' ORDER BY created_at DESC LIMIT 50`;
   return reply(200,{sources:sources.map(s=>({id:s.id,url:s.url,question:s.question})),rows});
  }

  if(body.action==="route"){
   if(typeof body.query!=="string"||!body.query.trim()||body.query.length>200)return reply(400,{error:"Câu hỏi thử nghiệm không hợp lệ."});
   // Public records only; no query persistence, provider call, or send.
   const rows=await db`SELECT id,version,category,visibility,question,answer,source_url,status,approved_by,scope,valid_from,valid_until FROM fanpage_care_v1.knowledge WHERE visibility='public' AND status='approved' AND valid_from<=now() AND valid_until>now() AND category IN ('faq','product','service') ORDER BY id LIMIT 201`;
   return reply(200,routePublicQuery(body.query,rows));
  }
  if(body.action==="retrieve"){
   if(typeof body.query!=="string"||body.query.length>200||!body.query.trim())return reply(400,{error:"Câu hỏi không hợp lệ."});
   // Only public, reviewed, current knowledge; no model call or persistence of query.
   const rows=await db`SELECT id,version,category,question,answer,source_url,valid_until,ts_rank(to_tsvector('simple',question||' '||answer),plainto_tsquery('simple',${body.query})) AS score FROM fanpage_care_v1.knowledge WHERE visibility='public' AND status='approved' AND valid_from<=now() AND valid_until>now() AND scope->>'conditions_verified'='true' AND scope->>'general'='true' AND category IN ('faq','product','service') AND to_tsvector('simple',question||' '||answer) @@ plainto_tsquery('simple',${body.query}) ORDER BY score DESC LIMIT 5`;
   return reply(200,{rows,mode:"lexical_only",sent:false});
  }
  if(["approve","reject","revoke"].includes(body.action)){
   if(!uuid.test(body.id||"")||!(/^[a-f0-9]{64}$/).test(body.hash||"")||body.confirm!==true)return reply(400,{error:"Cần xác nhận đúng phiên bản."});
   const [candidate]=await db`SELECT id,source_url,source_hash,status,category FROM fanpage_care_v1.knowledge WHERE id=${body.id}::uuid AND visibility='public'`;
   if(!candidate||candidate.source_hash!==body.hash)return reply(409,{error:"Phiên bản đã thay đổi."});
   let until="";
   if(body.action==="approve"){
    if(!["faq","product","service"].includes(candidate.category))return reply(409,{error:"Chính sách nhạy cảm cần quy trình kiểm duyệt chuyên biệt."});
    if(typeof body.validUntil!=="string"||!Number.isFinite(Date.parse(body.validUntil))||Date.parse(body.validUntil)<=Date.now()||Date.parse(body.validUntil)>Date.now()+30*86400000)return reply(400,{error:"Chọn thời hạn hiệu lực trong 30 ngày tới."});
    until=new Date(body.validUntil).toISOString();
    if(await snapshot(candidate.source_url)!==body.hash)return reply(409,{error:"Nguồn đã thay đổi. Tạo đề xuất mới."});
   }
   const out=await db.begin(async(tx)=>{
    const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role))return "forbidden";
    await tx`SELECT id FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
    const [k]=await tx`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${body.id}::uuid FOR UPDATE`;
    if(!k||k.source_hash!==body.hash||k.visibility!=="public")return "stale";
    if(body.action==="revoke"){
      if(k.status!=="approved")return "stale";
      await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE id=${k.id}::uuid`;
    }else{
      if(k.status!=="pending")return "stale";
      if(body.action==="approve"){
       const [newer]=await tx`SELECT id FROM fanpage_care_v1.knowledge WHERE family_id=${k.family_id}::uuid AND version>${k.version} LIMIT 1`;
       if(newer||!["faq","product","service"].includes(k.category))return "stale";
       await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE family_id=${k.family_id}::uuid AND status='approved'`;
       await tx`UPDATE fanpage_care_v1.knowledge SET status='approved',approved_by=${user.id}::uuid,approved_at=now(),valid_from=now(),valid_until=${until}::timestamptz,scope=scope||'{"conditions_verified":true,"general":true,"provisional_dates":false,"review_required":false}'::jsonb WHERE id=${k.id}::uuid`;
      }else await tx`UPDATE fanpage_care_v1.knowledge SET status='rejected' WHERE id=${k.id}::uuid`;
      await tx`UPDATE fanpage_care_v1.learning_proposals SET status=${body.action==="approve"?"approved":"rejected"},reviewed_by=${user.id}::uuid,reviewed_at=now() WHERE source_id=${k.id}::uuid AND status='pending'`;
    }
    await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES (${"knowledge_"+body.action},${user.id}::uuid,${k.id}::uuid,'human_review')`;
    return "ok";
   });
   if(out==="forbidden")return reply(403,{error:"Quyền đã thay đổi."});
   if(out!=="ok")return reply(409,{error:"Trạng thái hoặc phiên bản đã thay đổi."});
   return reply(200,{success:true,sent:false});
  }
  const source=sources.find(s=>s.id===body.source);
  if(!source)return reply(400,{error:"Nguồn chưa nằm trong danh mục."});
  const hash=await snapshot(source.url);
  const result=await db.begin(async(tx)=>{
   const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!actor?.is_active||!["owner","admin"].includes(actor.role))return {forbidden:true};
   const [c]=await tx`SELECT learning,verify_online FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c?.learning||!c?.verify_online)return {disabled:true};
   const [previous]=await tx`SELECT id,family_id,version,source_hash,status,valid_until FROM fanpage_care_v1.knowledge WHERE source_url=${source.url} AND question=${source.question} ORDER BY version DESC LIMIT 1`;
   if(previous?.source_hash===hash&&(previous.status==="pending"||(previous.status==="approved"&&Date.parse(previous.valid_until)>Date.now())))return {id:previous.id,unchanged:true};
   // No approval: source reachability/hash does not establish factual support or policy validity.
   // Dates are provisional review bounds only; approved validity must be set by authorized reviewer.
   const scope=JSON.stringify({source_kind:"public_web",review_required:true,conditions_verified:false,provisional_dates:true});
   const [row]=await tx`INSERT INTO fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,created_by) VALUES (${previous?.family_id??crypto.randomUUID()}::uuid,${previous?Number(previous.version)+1:1},${source.category},'public',${source.question},${source.answer},${source.url},${hash},${scope}::text::jsonb,now(),now()+interval '7 days',${user.id}::uuid) RETURNING id`;
   await tx`INSERT INTO fanpage_care_v1.learning_proposals(category,source_id,reason_code) VALUES (${source.category},${row.id}::uuid,'public_source_review_required')`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES ('knowledge_proposed',${user.id}::uuid,${row.id}::uuid,'public_source_review_required')`;
   // Changed public source invalidates prior approved answer for same family; never auto-promote new version.
   if(previous&&previous.source_hash!==hash)await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE family_id=${previous.family_id}::uuid AND status='approved'`;
   return {id:row.id,unchanged:false};
  });
  if("forbidden" in result)return reply(403,{error:"Quyền đã thay đổi."});
  if("disabled" in result)return reply(409,{error:"Chức năng nghiên cứu chưa bật."});
  return reply(200,{...result,status:"pending_review",sent:false});
 }catch(e){
  const code=e instanceof KnowledgeError?e.code:typeof (e as {code?:unknown})?.code==="string"&&/^[0-9A-Z]{5}$/.test((e as {code:string}).code)?"DB_"+(e as {code:string}).code:"KNOWLEDGE_BACKEND_ERROR";
  console.warn("care_knowledge_failure",code);
  return reply(503,{code,error:"Không xác minh hoặc lưu được nguồn. Mã lỗi: "+code+". Không có nội dung nào được tự động duyệt."});
 }
});
