import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {sources,sourceMatches} from "./source-catalog.mjs";
import {sourceFingerprint,FINGERPRINT_SCHEME,matchingEvidence} from "./source-fingerprint-v4.mjs";
import {publicPrompt,validateDraft} from "./provider-policy.mjs";
import {ORIGIN,PROJECT,validReviewRequest,ownerAllowed,exactCandidate} from "./policy.mjs";
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
let db:ReturnType<typeof postgres>|undefined;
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
 if(r?.status!==200)throw new KnowledgeError("SOURCE_HTTP_"+(r?.status??0));
 if(!r.body||!(r.headers.get("content-type")||"").toLowerCase().includes("text/html"))throw new KnowledgeError("SOURCE_CONTENT_TYPE");
 const reader=r.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2_000_000)throw new KnowledgeError("SOURCE_TOO_LARGE");chunks.push(value);}}catch(e){if(e instanceof KnowledgeError)throw e;throw new KnowledgeError(signal.aborted?"SOURCE_TIMEOUT":"SOURCE_READ_FAILED");}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
 if(n===0)throw new KnowledgeError("SOURCE_EMPTY");
 // Validate expected product evidence; do not hash a generic home, CAPTCHA, or error page.
 let proof;try{proof=await sourceFingerprint(bytes);}catch{throw new KnowledgeError("SOURCE_INVALID_UTF8");}
 if(!sourceMatches(source,proof.text.normalize("NFC")))throw new KnowledgeError("SOURCE_PRODUCT_NOT_FOUND");
 return {scheme:proof.scheme,hash:proof.hash,rawHash:proof.rawHash,finalUrl:current,checkedAt:new Date().toISOString()};
}

Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const headers={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
 const reply=(status:number,d:Record<string,unknown>)=>new Response(JSON.stringify({...d,scope:"integrated_knowledge_preview",sent:false,liveWrites:0}),{status,headers});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ Preview #22."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 if(url!==PROJECT||!dbUrl||!key)return reply(503,{error:"Môi trường khóa."});
 const auth=req.headers.get("authorization")||"";
 if(auth.length>8200||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return reply(401,{error:"Cần đăng nhập Owner."});
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Thiếu yêu cầu."});let n=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>5000){await reader.cancel();return reply(413,{error:"Yêu cầu quá lớn."});}chunks.push(value);}}finally{reader.releaseLock();}
  const raw=new Uint8Array(n);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
  let b;try{b=JSON.parse(new TextDecoder().decode(raw));}catch{return reply(400,{error:"JSON không hợp lệ."});}
  if(!validReviewRequest(b))return reply(400,{error:"Yêu cầu duyệt không hợp lệ."});
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},redirect:"error",signal:AbortSignal.timeout(7500)});
  if(!response.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await response.json();if(!uuid.test(user?.id||"")||!user.email_confirmed_at||user.is_anonymous===true||(user.banned_until&&Date.parse(user.banned_until)>Date.now()))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});const sql=db;
  const initial=await sql.begin(async tx=>{
   await tx`set transaction isolation level repeatable read, read only`;
   const [member]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid`;
   const [control]=await tx`select live_enabled,simulation_master from fanpage_care_v52_preview.controls where id`;
   if(!ownerAllowed(member,control))return null;
   const rows=await tx`select k.id,k.family_id,k.version,k.category,k.visibility,k.question,k.answer,k.source_url,k.source_hash,k.status,k.valid_until,k.valid_from,k.scope,k.approved_by,not exists(select 1 from fanpage_care_v52_preview.knowledge n where n.family_id=k.family_id and n.version>k.version) as is_latest from fanpage_care_v52_preview.knowledge k where k.visibility='public' and not exists(select 1 from fanpage_care_v52_preview.knowledge n where n.family_id=k.family_id and n.version>k.version) order by k.created_at desc limit 50`;
   return rows.filter(k=>sources.some(s=>s.url===k.source_url));
  });
  if(!initial)return reply(403,{error:"Chỉ Owner khi Preview cô lập."});
  if(b.action==="list")return reply(200,{rows:initial.map(k=>({id:k.id,version:k.version,question:k.question,answer:k.answer,url:k.source_url,hash:k.source_hash,sourceId:sources.find(s=>s.url===k.source_url)?.id,status:k.status,isLatest:k.is_latest,validUntil:k.valid_until,eligible:!!publicPrompt(k)&&validateDraft(k.answer)}))});
  const isRefresh=b.action==="refresh"||b.action==="refresh_batch";
  const items=b.action==="refresh"?[{id:b.id,hash:b.hash}]:b.items;
  const selected:Array<{item:{id:string;hash:string};row:(typeof initial)[number];source:(typeof sources)[number]}>=[];
  for(const item of items){const row=initial.find(k=>k.id===item.id),source=sources.find(s=>s.url===row?.source_url);if(!exactCandidate(row,item,source)||!row?.is_latest||!source||!validateDraft(row.answer)||(b.action==="refresh"&&source.id!==b.source))return reply(409,{error:"Bản tri thức không còn đúng phiên bản danh mục."});selected.push({item,row,source});}
  if(new Set(selected.map(x=>x.row!.family_id)).size!==selected.length||new Set(selected.map(x=>x.source.id)).size!==selected.length)return reply(409,{error:"Mỗi nhóm chỉ duyệt một phiên bản."});
  if(!isRefresh){const legacy=selected.filter(x=>x.row?.scope?.source_fingerprint_scheme!==FINGERPRINT_SCHEME);if(legacy.length)return reply(409,{error:"Cần làm mới dấu vân tay theo V4 trước khi duyệt.",issues:legacy.map(x=>({sourceId:x.source.id,code:"SOURCE_REBASE_REQUIRED"}))});}
  const snapshots=await Promise.allSettled(selected.map(x=>snapshot(x.source.url)));
  const failures=selected.flatMap((x,i)=>{const s=snapshots[i];const code=s.status!=="fulfilled"?"SOURCE_UNAVAILABLE":(!isRefresh&&x.row?.scope?.source_fingerprint_scheme!==FINGERPRINT_SCHEME)?"SOURCE_REBASE_REQUIRED":(!isRefresh&&!matchingEvidence(x.row?.scope,x.item.hash,s.value))?"SOURCE_CHANGED":null;return code?[{sourceId:x.source.id,code}]:[];});
  if(failures.length)return reply(409,{error:"Nguồn chưa khớp. Không duyệt mục nào; làm mới phiên bản rồi kiểm tra lại.",issues:failures});
  const proofs=snapshots.map(s=>{if(s.status!=="fulfilled")throw new KnowledgeError("SOURCE_UNAVAILABLE");return s.value;});
  const outcome=await sql.begin(async tx=>{
   const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
   const [control]=await tx`select live_enabled,simulation_master,learning,verify_online from fanpage_care_v52_preview.controls where id for update`;
   if(!ownerAllowed(actor,control)||!control.learning||!control.verify_online||!validReviewRequest(b))return null;
   const locked=[];
   for(const x of selected){const [k]=await tx`select * from fanpage_care_v52_preview.knowledge where id=${x.item.id}::uuid for update`;if(!exactCandidate(k,x.item,x.source)||(!isRefresh&&!matchingEvidence(k.scope,k.source_hash,proofs[locked.length])))return null;const [newer]=await tx`select id from fanpage_care_v52_preview.knowledge where family_id=${k.family_id}::uuid and version>${k.version} limit 1`;if(newer)return null;locked.push(k);}
   // Never overwrite a newer source observation.
   for(let i=0;i<locked.length;i++){
    const s=selected[i].source,p=proofs[i];
    const [q]=await tx`select fingerprint_scheme,snapshot_hash,checked_at from fanpage_care_v52_preview.research_queue where source_id=${s.id} for update`;
    if(q&&q.fingerprint_scheme===FINGERPRINT_SCHEME&&q.checked_at&&new Date(q.checked_at).getTime()>Date.parse(p.checkedAt))return null;
    const [m]=await tx`select content_hash,checked_at from fanpage_care_v52_preview.source_checks where source_id=${s.id} and source_url=${s.url} and fingerprint_scheme=${FINGERPRINT_SCHEME} and state<>'requested' and checked_at>=${p.checkedAt}::timestamptz order by checked_at desc,case when content_hash is null then 0 else 1 end,request_id desc limit 1`;
    if(m&&m.content_hash!==p.hash)return null;
   }
   if(isRefresh){
    if(!control.learning||!control.verify_online)return null;
    let count=0;
    for(let i=0;i<locked.length;i++){
     const k=locked[i],s=selected[i].source,p=proofs[i];
     if(!matchingEvidence(k.scope,k.source_hash,p)){
      const scope={source_kind:"public_web",general:false,conditions_verified:false,review_required:true,provisional_dates:true,sync_topic:s.id,sync_origin:"owner_source_refresh_v4",source_fingerprint_scheme:FINGERPRINT_SCHEME,source_transport_sha256:p.rawHash,source_final_url:p.finalUrl,source_checked_at:p.checkedAt};
      const [r]=await tx`insert into fanpage_care_v52_preview.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,status,created_by) values(${k.family_id}::uuid,${Number(k.version)+1},'product','public',${s.question},${s.answer},${s.url},${p.hash},${JSON.stringify(scope)}::text::jsonb,now(),now()+interval '7 days','pending',${user.id}::uuid) returning id`;
      await tx`update fanpage_care_v52_preview.knowledge set scope=scope||'{"conditions_verified":false,"source_monitor_hold":true,"review_required":true}'::jsonb where family_id=${k.family_id}::uuid and status='approved' and (source_hash<>${p.hash} or scope->>'source_fingerprint_scheme' is distinct from ${FINGERPRINT_SCHEME} or scope->>'source_final_url' is distinct from ${p.finalUrl})`;
      await tx`insert into fanpage_care_v52_preview.audit(action,actor,entity,reason_code) values('knowledge_proposed',${user.id}::uuid,${r.id}::uuid,'integrated_owner_source_refresh_v4')`;
      count++;
     }
     await tx`insert into fanpage_care_v52_preview.research_queue(source_id,source_url,reason,snapshot_hash,checked_at,refreshed_at,fingerprint_scheme,transport_hash,transport_kind,final_url) values(${s.id},${s.url},'awaiting_review',${p.hash},${p.checkedAt}::timestamptz,now(),${FINGERPRINT_SCHEME},${p.rawHash},'http_bytes',${p.finalUrl}) on conflict(source_id) do update set source_url=excluded.source_url,reason=excluded.reason,snapshot_hash=excluded.snapshot_hash,checked_at=excluded.checked_at,refreshed_at=now(),fingerprint_scheme=excluded.fingerprint_scheme,transport_hash=excluded.transport_hash,transport_kind=excluded.transport_kind,final_url=excluded.final_url`;
    }
    return {count,unchanged:count===0};
   }
   const until=new Date(b.validUntil).toISOString(),from=new Date().toISOString();
   for(const k of locked){if(!publicPrompt({...k,status:"approved",approved_by:user.id,scope:{general:true,conditions_verified:true},valid_from:from,valid_until:until},Date.now()+1000)||!validateDraft(k.answer))return null;}
   for(let i=0;i<locked.length;i++){const k=locked[i],s=selected[i].source,p=proofs[i];
    await tx`update fanpage_care_v52_preview.knowledge set status='revoked' where family_id=${k.family_id}::uuid and status='approved'`;
    await tx`update fanpage_care_v52_preview.knowledge set status='approved',approved_by=${user.id}::uuid,approved_at=now(),valid_from=now(),valid_until=${until}::timestamptz,scope=scope||'{"conditions_verified":true,"general":true,"provisional_dates":false,"review_required":false,"source_monitor_hold":false}'::jsonb||jsonb_build_object('approval_source_transport_sha256',${p.rawHash}::text,'approval_source_checked_at',${p.checkedAt}::text) where id=${k.id}::uuid`;
    await tx`update fanpage_care_v52_preview.learning_proposals set status='approved',reviewed_by=${user.id}::uuid,reviewed_at=now() where source_id=${k.id}::uuid and status='pending'`;
    await tx`insert into fanpage_care_v52_preview.audit(action,actor,entity,reason_code) values('knowledge_approve',${user.id}::uuid,${k.id}::uuid,'integrated_owner_human_review')`;
    await tx`insert into fanpage_care_v52_preview.research_queue(source_id,source_url,reason,snapshot_hash,checked_at,refreshed_at,fingerprint_scheme,transport_hash,transport_kind,final_url) values(${s.id},${s.url},'covered',${p.hash},${p.checkedAt}::timestamptz,now(),${FINGERPRINT_SCHEME},${p.rawHash},'http_bytes',${p.finalUrl}) on conflict(source_id) do update set source_url=excluded.source_url,reason=excluded.reason,snapshot_hash=excluded.snapshot_hash,checked_at=excluded.checked_at,refreshed_at=now(),fingerprint_scheme=excluded.fingerprint_scheme,transport_hash=excluded.transport_hash,transport_kind=excluded.transport_kind,final_url=excluded.final_url`;
   }
   return {count:locked.length,unchanged:false};
  });
  return outcome?reply(200,{ok:true,...outcome}):reply(409,{error:"Quyền hoặc phiên bản đã đổi. Không duyệt."});
 }catch(e){const code=e instanceof KnowledgeError?e.code:"REVIEW_BACKEND_ERROR";return reply(503,{error:"Không hoàn tất thao tác Preview.",code});}
});
