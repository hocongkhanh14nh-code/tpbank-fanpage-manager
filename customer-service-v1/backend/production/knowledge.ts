import {sourceProof, matchesProof} from "./qr-source-proof.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {routePublicQuery} from "./knowledge-router.mjs";
import {sources,sourceMatches} from "./source-catalog.mjs";
import {publicPrompt,validateDraft} from "./provider-policy.mjs";
const originAllowed="https://tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Curated public source only. No customer text, no arbitrary URL, no model call.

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
 if(!sourceMatches(source,html))throw new KnowledgeError("SOURCE_PRODUCT_NOT_FOUND");
 return await sourceProof(bytes,source,current);
}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===originAllowed?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==originAllowed)return reply(403,{error:"Chỉ hỗ trợ Production có kiểm soát."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>5000)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!body||!["list","propose","approve","reject","revoke","retrieve","route","batch_approve","feedback"].includes(body.action)||Object.keys(body).some(k=>!["action","source","id","hash","validUntil","confirm","query","items","reason"].includes(k)))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [m]=await db`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
  if(!m?.is_active||!["owner","admin"].includes(m.role))return reply(403,{error:"Chỉ Owner/Admin được sử dụng."});
  const [releaseControl]=await db`SELECT live_enabled FROM fanpage_care_v1.controls WHERE id`;if(releaseControl?.live_enabled!==false)return reply(409,{error:"Trung tâm quản trị đang khóa."});
  if(body.action==="list"){
   const records=await db`SELECT k.id,k.version,k.category,k.visibility,k.question,k.answer,k.source_url,k.source_hash,k.status,k.valid_from,k.valid_until,k.created_at,k.creation_origin,k.approved_by,k.scope,not exists(select 1 from fanpage_care_v1.knowledge n where n.family_id=k.family_id and n.version>k.version) as is_latest FROM fanpage_care_v1.knowledge k WHERE k.visibility='public' ORDER BY k.created_at DESC LIMIT 50`;
   const rows=records.map(({approved_by,scope,visibility,...r})=>({...r,draft_eligible:!!publicPrompt({...r,approved_by,scope,visibility})&&validateDraft(r.answer)}));
   return reply(200,{sources:sources.map(s=>({id:s.id,url:s.url,question:s.question})),rows});
  }

  if(body.action==="feedback"){
   const reasons=["correct","missing_condition","wrong_product","outdated_source","unclear","needs_human_review"];
   if(body.confirm!==true||!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||"")||!reasons.includes(body.reason))return reply(400,{error:"Chọn mã đánh giá hợp lệ, không gửi nội dung khách hàng."});
   const result=await db.begin(async(tx)=>{
    const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
    const [control]=await tx`select learning,live_enabled from fanpage_care_v1.controls where id for update`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role)||!control?.learning||control.live_enabled!==false)return null;
    const [k]=await tx`select id,category,status,source_hash from fanpage_care_v1.knowledge where id=${body.id}::uuid and visibility='public' for share`;
    if(!k||k.status!=="approved"||k.source_hash!==body.hash)return null;
    const [old]=await tx`select id,reason from fanpage_care_v1.quality_feedback where knowledge_id=${k.id}::uuid and source_hash=${body.hash} and reviewed_by=${user.id}::uuid and day_vn=(now() at time zone 'Asia/Ho_Chi_Minh')::date`;
    if(old)return old.reason===body.reason?{reused:true}:null;
    const [row]=await tx`insert into fanpage_care_v1.quality_feedback(knowledge_id,source_hash,reason,reviewed_by,day_vn) values(${k.id}::uuid,${body.hash},${body.reason},${user.id}::uuid,(now() at time zone 'Asia/Ho_Chi_Minh')::date) returning id`;
    if(body.reason!=="correct"){
     const code="reviewer_"+body.reason;
     const [existing]=await tx`select id from fanpage_care_v1.learning_proposals where source_id=${k.id}::uuid and reason_code=${code} and status='pending'`;
     if(!existing)await tx`insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code) values(${k.category},${k.id}::uuid,${code})`;
    }
    await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('knowledge_feedback',${user.id}::uuid,${row.id}::uuid,${"reviewer_"+body.reason})`;
    return {reused:false};
   });
   return result?reply(200,{...result,saved:true,sent:false,external_calls:0}):reply(409,{error:"Phiên bản không đủ điều kiện hoặc đã đánh giá khác trong ngày.",sent:false});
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
   return reply(200,{rows:rows.filter(r=>validateDraft(r.answer)),mode:"lexical_only",sent:false});
  }
  if(body.action==="batch_approve"){
   if(m.role!=="owner"||body.confirm!==true||!Array.isArray(body.items)||body.items.length<1||body.items.length>8)return reply(403,{error:"Cần Owner xác nhận danh sách đã đọc."});
   const until=typeof body.validUntil==="string"?Date.parse(body.validUntil):NaN;
   if(!Number.isFinite(until)||until<=Date.now()||until>Date.now()+30*86400000)return reply(400,{error:"Chọn ngày rà soát trong 30 ngày tới."});
   const ids=new Set();
   for(const item of body.items){if(!item||Object.keys(item).some(k=>!["id","hash"].includes(k))||!uuid.test(item.id||"")||!(/^[a-f0-9]{64}$/).test(item.hash||"")||ids.has(item.id))return reply(400,{error:"Danh sách phiên bản không hợp lệ."});ids.add(item.id);}
   const candidates: Array<{id:string;source_url:string;source_hash:string;scope:unknown}> = [];
   for(const item of body.items){
    const [row]=await db<Array<{id:string;source_url:string;source_hash:string;scope:unknown;status:string;category:string;visibility:string}>>`select id,source_url,source_hash,status,category,visibility,scope from fanpage_care_v1.knowledge where id=${item.id}::uuid`;
    if(!row||row.status!=="pending"||row.visibility!=="public"||row.source_hash!==item.hash||!["faq","product","service"].includes(row.category))return reply(409,{error:"Có phiên bản không còn đủ điều kiện. Không duyệt mục nào."});
    candidates.push(row);
   }
   const snapshots=await Promise.allSettled(candidates.map(r=>snapshot(r.source_url)));
   const issues=candidates.flatMap((r,i)=>{const s=snapshots[i];return s.status!=="fulfilled"||!matchesProof(r,s.value)?[{id:r.id,code:s.status!=="fulfilled"?"SOURCE_UNAVAILABLE":"SOURCE_CHANGED"}]:[];});
   if(issues.length)return reply(409,{code:"REVIEW_SOURCE_CHECK",issues,error:"Có nguồn đã thay đổi hoặc chưa xác minh được. Chưa duyệt mục nào; làm mới các nguồn chờ duyệt rồi kiểm tra lại.",sent:false});
   const outcome=await db.begin(async(tx)=>{
    const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
    const [control]=await tx`select live_enabled from fanpage_care_v1.controls where id for update`;
    if(actor?.is_active!==true||actor.role!=="owner"||control?.live_enabled!==false)return {ok:false};
    const rows=[];const families=new Set();
    for(const candidate of candidates){
     const [k]=await tx`select * from fanpage_care_v1.knowledge where id=${candidate.id}::uuid for update`;
     if(!k||k.status!=="pending"||k.source_hash!==candidate.source_hash||k.visibility!=="public"||!["faq","product","service"].includes(k.category)||families.has(k.family_id))return {ok:false};
     const [newer]=await tx`select id from fanpage_care_v1.knowledge where family_id=${k.family_id}::uuid and version>${k.version} limit 1`;
     if(newer||!validateDraft(k.answer)||!publicPrompt({...k,status:"approved",approved_by:user.id,scope:{conditions_verified:true,general:true},valid_from:new Date().toISOString(),valid_until:new Date(until).toISOString()},Date.now()+1000))return {ok:false};
     families.add(k.family_id);rows.push(k);
    }
    for(const k of rows){
     await tx`update fanpage_care_v1.knowledge set status='revoked' where family_id=${k.family_id}::uuid and status='approved'`;
     await tx`update fanpage_care_v1.knowledge set status='approved',approved_by=${user.id}::uuid,approved_at=now(),valid_from=now(),valid_until=${new Date(until).toISOString()}::timestamptz,scope=scope||'{"conditions_verified":true,"general":true,"provisional_dates":false,"review_required":false,"source_monitor_hold":false}'::jsonb where id=${k.id}::uuid`;
     await tx`update fanpage_care_v1.learning_proposals set status='approved',reviewed_by=${user.id}::uuid,reviewed_at=now() where source_id=${k.id}::uuid and status='pending'`;
     await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('knowledge_approve',${user.id}::uuid,${k.id}::uuid,'owner_batch_human_review')`;
    }
    return {ok:true,count:rows.length};
   });
   return outcome.ok?reply(200,{success:true,count:outcome.count,sent:false}):reply(409,{error:"Danh sách đã thay đổi hoặc có nội dung chưa đủ điều kiện. Không duyệt mục nào.",sent:false});
  }
  if(["approve","reject","revoke"].includes(body.action)){
   if(!uuid.test(body.id||"")||!(/^[a-f0-9]{64}$/).test(body.hash||"")||body.confirm!==true)return reply(400,{error:"Cần xác nhận đúng phiên bản."});
   const [candidate]=await db`SELECT id,source_url,source_hash,status,category,scope FROM fanpage_care_v1.knowledge WHERE id=${body.id}::uuid AND visibility='public'`;
   if(!candidate||candidate.source_hash!==body.hash)return reply(409,{error:"Phiên bản đã thay đổi."});
   let until="";
   if(body.action==="approve"){
    if(!["faq","product","service"].includes(candidate.category))return reply(409,{error:"Chính sách nhạy cảm cần quy trình kiểm duyệt chuyên biệt."});
    if(typeof body.validUntil!=="string"||!Number.isFinite(Date.parse(body.validUntil))||Date.parse(body.validUntil)<=Date.now()||Date.parse(body.validUntil)>Date.now()+30*86400000)return reply(400,{error:"Chọn thời hạn hiệu lực trong 30 ngày tới."});
    until=new Date(body.validUntil).toISOString();
    if(!matchesProof(candidate,await snapshot(candidate.source_url)))return reply(409,{code:"SOURCE_CHANGED",error:"Nguồn đã thay đổi. Chọn Làm mới nguồn các mục chờ duyệt, sau đó đối chiếu phiên bản mới.",sent:false});
   }
   const out=await db.begin(async(tx)=>{
    const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
    if(!actor?.is_active||!["owner","admin"].includes(actor.role))return "forbidden";
    const [control]=await tx`SELECT live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;if(control?.live_enabled!==false)return "forbidden";
    const [k]=await tx`SELECT * FROM fanpage_care_v1.knowledge WHERE id=${body.id}::uuid FOR UPDATE`;
    if(!k||k.source_hash!==body.hash||k.visibility!=="public")return "stale";
    if(body.action==="revoke"){
      if(k.status!=="approved")return "stale";
      await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE id=${k.id}::uuid`;
    }else{
      if(k.status!=="pending")return "stale";
      if(body.action==="approve"){
       const [newer]=await tx`SELECT id FROM fanpage_care_v1.knowledge WHERE family_id=${k.family_id}::uuid AND version>${k.version} LIMIT 1`;
       if(newer||!["faq","product","service"].includes(k.category)||!validateDraft(k.answer)||!publicPrompt({...k,status:"approved",approved_by:user.id,scope:{conditions_verified:true,general:true},valid_from:new Date().toISOString(),valid_until:until},Date.now()+1000))return "stale";
       await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE family_id=${k.family_id}::uuid AND status='approved'`;
       await tx`UPDATE fanpage_care_v1.knowledge SET status='approved',approved_by=${user.id}::uuid,approved_at=now(),valid_from=now(),valid_until=${until}::timestamptz,scope=scope||'{"conditions_verified":true,"general":true,"provisional_dates":false,"review_required":false,"source_monitor_hold":false}'::jsonb WHERE id=${k.id}::uuid`;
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
  const refresh=body.id!==undefined||body.hash!==undefined;
  if(refresh&&(m.role!=="owner"||!uuid.test(body.id||"")||!/^[a-f0-9]{64}$/.test(body.hash||"")))return reply(403,{error:"Chỉ Owner được làm mới đúng phiên bản chờ duyệt."});
  const proof=await snapshot(source.url);
  const hash=proof.raw;
  const result=await db.begin(async(tx)=>{
   const [actor]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!actor?.is_active||!["owner","admin"].includes(actor.role))return {forbidden:true};
   const [c]=await tx`SELECT learning,verify_online,live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c?.learning||!c?.verify_online||c.live_enabled!==false)return {disabled:true};
   if(refresh&&actor.role!=="owner")return {forbidden:true};
   const [previous]=await tx`SELECT id,family_id,version,source_hash,status,scope,valid_until FROM fanpage_care_v1.knowledge WHERE source_url=${source.url} AND question=${source.question} ORDER BY version DESC LIMIT 1`;
   if(refresh&&(!previous||previous.id!==body.id||previous.source_hash!==body.hash||previous.status!=="pending"))return {stale:true};
   if(previous&&matchesProof(previous,proof)&&(previous.status==="pending"||(previous.status==="approved"&&previous.scope?.conditions_verified===true&&previous.scope?.source_monitor_hold!==true&&Date.parse(previous.valid_until)>Date.now()))){
    if(previous.status==="pending" && previous.source_hash===hash && proof.canonical && !previous.scope?.qr_portal_digest_v1){
     await tx`UPDATE fanpage_care_v1.knowledge SET scope=scope||jsonb_build_object('qr_portal_digest_v1',${proof.canonical}::text) WHERE id=${previous.id}::uuid`;
    }
    return {id:previous.id,unchanged:true};
   }
   // No approval: source reachability/hash does not establish factual support or policy validity.
   // Dates are provisional review bounds only; approved validity must be set by authorized reviewer.
   const scope=JSON.stringify({source_kind:"public_web",review_required:true,conditions_verified:false,provisional_dates:true,...(proof.canonical?{qr_portal_digest_v1:proof.canonical}:{})});
   const [row]=await tx`INSERT INTO fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,created_by) VALUES (${previous?.family_id??crypto.randomUUID()}::uuid,${previous?Number(previous.version)+1:1},${source.category},'public',${source.question},${source.answer},${source.url},${hash},${scope}::text::jsonb,now(),now()+interval '7 days',${user.id}::uuid) RETURNING id`;
   await tx`INSERT INTO fanpage_care_v1.learning_proposals(category,source_id,reason_code) VALUES (${source.category},${row.id}::uuid,'public_source_review_required')`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES ('knowledge_proposed',${user.id}::uuid,${row.id}::uuid,'public_source_review_required')`;
   // Changed public source invalidates prior approved answer for same family; never auto-promote new version.
   if(previous&&previous.source_hash!==hash)await tx`UPDATE fanpage_care_v1.knowledge SET status='revoked' WHERE family_id=${previous.family_id}::uuid AND status='approved'`;
   return {id:row.id,unchanged:false};
  });
  if("forbidden" in result)return reply(403,{error:"Quyền đã thay đổi."});
  if("disabled" in result)return reply(409,{error:"Chức năng nghiên cứu chưa bật."});
  if("stale" in result)return reply(409,{code:"VERSION_CHANGED",error:"Phiên bản đã thay đổi. Tải lại kho tri thức.",sent:false});
  return reply(200,{...result,status:"pending_review",sent:false});
 }catch(e){
  const code=e instanceof KnowledgeError?e.code:typeof (e as {code?:unknown})?.code==="string"&&/^[0-9A-Z]{5}$/.test((e as {code:string}).code)?"DB_"+(e as {code:string}).code:"KNOWLEDGE_BACKEND_ERROR";
  console.warn("care_knowledge_failure",code);
  return reply(503,{code,error:"Không xác minh hoặc lưu được nguồn. Mã lỗi: "+code+". Không có nội dung nào được tự động duyệt."});
 }
});
