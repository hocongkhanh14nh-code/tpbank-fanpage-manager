import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {parse} from "npm:parse5@7.3.0";
import {sources,sourceMatches} from "./source-catalog.mjs";
import {sourceFingerprint} from "./source-fingerprint-v4.mjs";
import {safeText} from "./operations-policy.mjs";
import {routeBranchQuery} from "./branch-router.mjs";
import {pageGeometry} from "./pdf-layout.mjs";
import {ORIGIN,PROJECT,uuid,validRequest,ownerAllowed,officialUrl,documentCategory,projectReferenceTree,referenceStatus,sameDocument} from "./policy.mjs";
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
let db:ReturnType<typeof postgres>|undefined;
const enc=new TextEncoder();
async function digest(bytes:Uint8Array){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");}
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
 const content=projectReferenceTree(parse(proof.text));
 if(new TextEncoder().encode(content).length>200000||!sourceMatches(source,content))throw new KnowledgeError("SOURCE_REFERENCE_UNVERIFIED");
 // Raw digest retained separately. Projection is only reference text; no product policy or dispatch permission.
 return {content,contentHash:await digest(new TextEncoder().encode(content)),rawHash:proof.rawHash,finalUrl:current,checkedAt:new Date().toISOString()};
}

async function pdfText(b64:string,withLayout=false){
 if(typeof b64!=="string"||b64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error("INVALID");
 let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{throw Error("INVALID");}
 if(bytes.byteLength>2097152||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("INVALID");
 const original=await digest(bytes);
 let pdf;try{
 const {getDocumentProxy,extractText}=await import("npm:unpdf@1.6.2");
 pdf=await getDocumentProxy(bytes,{isEvalSupported:false,disableFontFace:true,useSystemFonts:false,useWorkerFetch:false,stopAtErrors:true,maxImageSize:1000000});
 if(pdf.numPages<1||pdf.numPages>30)throw Error("LIMIT");
 const result=await extractText(pdf,{mergePages:false});
 if(!Array.isArray(result.text)||result.text.some(x=>typeof x!=="string"||!x.trim()))throw Error("EXTRACTION");
 const content=result.text.map((x,i)=>"[Trang "+(i+1)+"]\n"+x).join("\n\n");
 const pages=[];
 if(withLayout){
  if(pdf.numPages>10)throw Error("LIMIT");
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i);
   try{const text=await page.getTextContent();pages.push(pageGeometry(text.items,page.getViewport({scale:1}),i));}finally{page.cleanup();}
  }
  if(JSON.stringify(pages).length>900000)throw Error("LIMIT");
 }
 return {content,original,pages};
 }finally{if(pdf)await pdf.destroy().catch(()=>{});}
}

async function readBody(req:Request){const reader=req.body?.getReader();if(!reader)throw Error("INVALID");const parts:Uint8Array[]=[];let n=0;try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>3_000_000)throw Error("LIMIT");parts.push(value);}}finally{await reader.cancel().catch(()=>{});}const bytes=new Uint8Array(n);let pos=0;for(const c of parts){bytes.set(c,pos);pos+=c.length;}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"",headers={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
 const reply=(status:number,d:Record<string,unknown>)=>new Response(JSON.stringify({...d,scope:"branch_library_preview",sent:false,liveWrites:0,providerCalls:0}),{status,headers});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ Preview #22."});if(req.method==="OPTIONS")return new Response(null,{status:204,headers});if(req.method!=="POST")return reply(405,{error:"POST only"});
 if(url!==PROJECT||!dbUrl||!key)return reply(503,{error:"Môi trường khóa."});
 const auth=req.headers.get("authorization")||"";if(auth.length>8200||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return reply(401,{error:"Cần đăng nhập Owner."});
 try{
  const r=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},redirect:"error",signal:AbortSignal.timeout(7500)});if(!r.ok)return reply(401,{error:"Phiên hết hạn."});
  const u=await r.json();if(!uuid(u?.id)||!u.email_confirmed_at||u.is_anonymous===true||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return reply(401,{error:"Phiên hết hạn."});
  const b=await readBody(req);if(!validRequest(b))return reply(400,{error:"Yêu cầu hoặc tài liệu chưa hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});const sql=db;
  const authorized=async(tx:any,write=false)=>{
   const [m]=await tx`select role,is_active from fanpage.members where user_id=${u.id}::uuid for share`;
   const [c]=write?await tx`select * from fanpage_care_v52_preview.controls where id for update`:await tx`select * from fanpage_care_v52_preview.controls where id for share`;
   if(!ownerAllowed(m,c))throw Error("FORBIDDEN");return c;
  };
  await sql.begin(tx=>authorized(tx));
  if(b.action==="sync"){
   const claims=await sql.begin(async tx=>{const c=await authorized(tx,true);if(!c.learning||!c.verify_online)return [];return await tx`select topic,claim_day::text,claimed_at from fanpage_care_v52_preview.branch_claim_sources()`;});
   const results=await Promise.allSettled(claims.map(x=>{const s=sources.find(z=>z.id===x.topic);if(!s)throw Error("SOURCE");return snapshot(s.url);}));
   const count=await sql.begin(async tx=>{
    const c=await authorized(tx,true);if(!c.learning||!c.verify_online)throw Error("FORBIDDEN");let verified=0;
    for(let i=0;i<claims.length;i++){
     const a=claims[i],result=results[i],s=sources.find(z=>z.id===a.topic)!;
     const [attempt]=await tx`select started_at,state from fanpage_care_v52_preview.branch_source_attempts where day_vn=${a.claim_day}::date and topic=${a.topic} for update`;
     if(!attempt||attempt.state!=="requested"||new Date(attempt.started_at).getTime()!==new Date(a.claimed_at).getTime())continue;
     const [later]=await tx`select 1 from fanpage_care_v52_preview.branch_source_attempts where topic=${a.topic} and started_at>${a.claimed_at}::timestamptz limit 1`;
     if(later){await tx`update fanpage_care_v52_preview.branch_source_attempts set state='unavailable',finished_at=clock_timestamp(),reason='superseded' where day_vn=${a.claim_day}::date and topic=${a.topic}`;continue;}
     if(result.status!=="fulfilled"){await tx`update fanpage_care_v52_preview.branch_source_attempts set state='unavailable',finished_at=clock_timestamp(),reason='source_unavailable' where day_vn=${a.claim_day}::date and topic=${a.topic}`;await tx`update fanpage_care_v52_preview.branch_source_versions set held=true where topic=${a.topic} and current`;continue;}
     const x=result.value;if(!officialUrl(x.finalUrl))throw Error("SOURCE");
     const [prev]=await tx`select * from fanpage_care_v52_preview.branch_source_versions where topic=${a.topic} and current for update`;
     const until=new Date(Date.parse(x.checkedAt)+36*3600000).toISOString();
     if(prev&&prev.content_hash===x.contentHash&&prev.final_url===x.finalUrl&&prev.source_url===s.url){
      await tx`update fanpage_care_v52_preview.branch_source_versions set checked_at=${x.checkedAt}::timestamptz,fresh_until=${until}::timestamptz,transport_hash=${x.rawHash},held=false where id=${prev.id}::uuid`;
     }else{
      const [v]=await tx`select coalesce(max(version),0)::int as n from fanpage_care_v52_preview.branch_source_versions where topic=${a.topic}`;
      await tx`update fanpage_care_v52_preview.branch_source_versions set current=false where topic=${a.topic} and current`;
      await tx`insert into fanpage_care_v52_preview.branch_source_versions(topic,version,source_url,final_url,content,content_hash,transport_hash,checked_at,fresh_until) values(${a.topic},${Number(v.n)+1},${s.url},${x.finalUrl},${x.content},${x.contentHash},${x.rawHash},${x.checkedAt}::timestamptz,${until}::timestamptz)`;
     }
     await tx`update fanpage_care_v52_preview.branch_source_attempts set state='verified',finished_at=clock_timestamp(),transport_hash=${x.rawHash},content_hash=${x.contentHash},reason=null where day_vn=${a.claim_day}::date and topic=${a.topic}`;verified++;
    }return verified;
   });return reply(200,{attempted:claims.length,verified:count,approvalRequired:false});
  }
  if(b.action==="list")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);
   const sources=await tx`select id,topic,version,source_url,final_url,content_hash,transport_hash,checked_at,fresh_until,current,held from fanpage_care_v52_preview.branch_source_versions where current order by topic`;
   const docs=await tx`select id,family_id,version,title,format,category,visibility,source_note,content_hash,valid_from::text,valid_until::text,extraction_origin,state,created_at from fanpage_care_v52_preview.branch_documents where state='active' order by created_at desc limit 200`;
   return {sources:sources.map(x=>({...x,status:referenceStatus(x)})),docs};
  }));
  if(b.action==="source_get"||b.action==="doc_get")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);
   const [row]=b.action==="source_get"?await tx`select id,topic,version,source_url,final_url,content,checked_at,fresh_until,content_hash,transport_hash,current,held from fanpage_care_v52_preview.branch_source_versions where id=${b.id}::uuid and current`:await tx`select id,version,title,format,content,layout,visibility,category,source_note,valid_from::text,valid_until::text,content_hash from fanpage_care_v52_preview.branch_documents where id=${b.id}::uuid and state='active'`;
   if(!row)throw Error("MISSING");return {row};
  }));
  if(b.action==="route_test")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);const rows=await tx`select id,topic,version,source_url,final_url,content_hash,transport_hash,checked_at,fresh_until,current,held from fanpage_care_v52_preview.branch_source_versions where current order by topic limit 9`;return {result:routeBranchQuery(b.query,b.channel,rows),syntheticOnly:true};
  }));
  if(b.action==="search")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);const q=b.query.trim();
   const sources=await tx`select id,topic,version,source_url,final_url,checked_at,fresh_until,content_hash,transport_hash,current,held from fanpage_care_v52_preview.branch_source_versions where current and not held and fresh_until>now() and position(lower(${q}) in lower(content))>0 limit 9`;
   const docs=await tx`select id,title,category,visibility,version from fanpage_care_v52_preview.branch_documents where state='active' and valid_from<=(now() at time zone 'Asia/Ho_Chi_Minh')::date and valid_until>=(now() at time zone 'Asia/Ho_Chi_Minh')::date and (position(lower(${q}) in lower(title))>0 or position(lower(${q}) in lower(content))>0) limit 20`;
   return {sources:sources.filter(x=>referenceStatus(x)==="source_verified_reference"),docs,referenceOnly:true};
  }));
  if(b.action==="doc_revoke")return reply(200,await sql.begin(async tx=>{
   await authorized(tx,true);const [d]=await tx`update fanpage_care_v52_preview.branch_documents set state='revoked' where id=${b.id}::uuid and content_hash=${b.hash} and state='active' returning id`;if(!d)throw Error("LOCKED");await tx`insert into fanpage_care_v52_preview.audit(action,actor,entity,reason_code) values('branch_doc_revoke',${u.id}::uuid,${d.id}::uuid,'owner_revoked_reference')`;return {id:d.id,revoked:true};
  }));
  if(b.action==="doc_add"){
   let content=b.content,original=b.originalHash,layout:any=null,extraction="client_office";
   if(b.format==="pdf"){const x=await pdfText(b.pdfBase64,true);content=x.content;original=x.original;layout=x.pages;extraction="server_pdf";}
   if(!safeText(content)||enc.encode(content).length>200000||layout&&(!layout.length||!safeText(JSON.stringify(layout),900000)))throw Error("EXTRACTION");
   const category=documentCategory(b.category,b.title,content),contentHash=await digest(enc.encode(JSON.stringify({content,layout})));
   const meta={title:b.title,format:b.format,category,visibility:b.visibility,source_note:b.sourceNote||null,content_hash:contentHash,original_hash:original,extraction_origin:extraction,valid_from:b.from,valid_until:b.until};
   return reply(200,await sql.begin(async tx=>{
    await authorized(tx,true);let previous:any=null;
    if(b.replaceId){const [d]=await tx`select id,family_id,version,title,format,category,visibility,source_note,content_hash,original_hash,extraction_origin,valid_from::text,valid_until::text from fanpage_care_v52_preview.branch_documents where id=${b.replaceId}::uuid and state='active' and content_hash=${b.replaceHash} for update`;if(!d)throw Error("LOCKED");previous=d;if(sameDocument(d,meta))return {id:d.id,unchanged:true};}
    const [duplicate]=await tx`select id from fanpage_care_v52_preview.branch_documents where state='active' and content_hash=${contentHash} and visibility=${b.visibility} and category=${category} and id is distinct from ${previous?.id??null}::uuid`;
    if(duplicate)throw Error("DUPLICATE");
    const family=previous?.family_id??crypto.randomUUID(),version=previous?Number(previous.version)+1:1;
    if(previous)await tx`update fanpage_care_v52_preview.branch_documents set state='superseded' where id=${previous.id}::uuid`;
    const [d]=await tx`insert into fanpage_care_v52_preview.branch_documents(family_id,version,title,format,category,visibility,source_note,content,layout,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by) values(${family}::uuid,${version},${b.title},${b.format},${category},${b.visibility},${b.sourceNote||null},${content},${layout?JSON.stringify(layout):null}::text::jsonb,${contentHash},${original},${extraction},${b.from}::date,${b.until}::date,${u.id}::uuid) returning id`;
    await tx`insert into fanpage_care_v52_preview.audit(action,actor,entity,reason_code) values('branch_doc_import',${u.id}::uuid,${d.id}::uuid,'owner_reference_upload')`;return {id:d.id,version,unchanged:false,referenceOnly:true};
   }));
  }
  return reply(400,{error:"Yêu cầu chưa hỗ trợ."});
 }catch(e){const code=e instanceof Error?e.message:"UNKNOWN";const known:Record<string,[number,string]>={INVALID:[400,"Dữ liệu không hợp lệ."],FORBIDDEN:[403,"Không đủ quyền hoặc Preview đã khóa."],LIMIT:[413,"Tệp vượt giới hạn."],LOCKED:[409,"Phiên bản đã đổi; tải lại danh sách."],DUPLICATE:[409,"Nội dung đã có trong kho."],MISSING:[404,"Không tìm thấy tài liệu."],EXTRACTION:[422,"Không thể trích xuất đủ nội dung an toàn."],LAYOUT:[422,"Không thể bảo toàn bố cục PDF."]};const x=known[code]??[503,"Chưa hoàn tất thao tác."];return reply(x[0],{error:x[1]});}
});
