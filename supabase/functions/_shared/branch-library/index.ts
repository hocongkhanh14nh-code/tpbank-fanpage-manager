import postgres from "npm:postgres@3.4.7";
import {sources} from "./source-catalog.mjs";
import {snapshot,sourceFailureReason} from "./source-snapshot.ts";
import {safeText} from "./operations-policy.mjs";
import {routeBranchExplanation} from "./branch-router.mjs";
import {pdfText} from "./pdf-text.ts";
import {ORIGIN,PROJECT,uuid,validRequest,ownerAllowed,officialUrl,documentCategory,referenceStatus,sameDocument} from "./policy.mjs";
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
let db:ReturnType<typeof postgres>|undefined;
const enc=new TextEncoder();
async function digest(bytes:Uint8Array){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes)))].map(x=>x.toString(16).padStart(2,"0")).join("");}
type SourceClaim = {topic:string; claim_day:string; claimed_at:string};
async function readBody(req:Request){const reader=req.body?.getReader();if(!reader)throw Error("INVALID");const parts:Uint8Array[]=[];let n=0;try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>3_000_000)throw Error("LIMIT");parts.push(value);}}finally{await reader.cancel().catch(()=>{});}const bytes=new Uint8Array(n);let pos=0;for(const c of parts){bytes.set(c,pos);pos+=c.length;}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
function getDatabase(){
 if(!dbUrl)throw Error("FORBIDDEN");
 return db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
}
async function authorizeScheduledSync(tx:postgres.TransactionSql,schema:string,production:boolean){
 const [c]=await tx`select * from ${tx(schema)}.controls where id for update`;
 if(production?c?.library_enabled!==true:c?.simulation_master!==true||c.live_enabled!==false)throw Error("FORBIDDEN");
 return c;
}

async function schedulerAuthenticated(header:string|null,schedulerSecret:string,production:boolean){
 if(!header||!/^[a-f0-9]{64}$/.test(header))return false;
 const actual=await digest(enc.encode(header));
 if(!schedulerSecret){
  const sql=getDatabase();
  const name=production?"fanpage_branch_prod_sync_secret":"fanpage_branch_sync_secret";
  const [row]=await sql`select count(*)=1 and bool_and(encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex')=${actual}) as valid
   from vault.decrypted_secrets where name=${name}`;
  return row?.valid===true;
 }
 if(!/^[a-f0-9]{64}$/.test(schedulerSecret))return false;
 const expected=await digest(enc.encode(schedulerSecret));
 let mismatch=0;
 for(let i=0;i<expected.length;i++)mismatch|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return mismatch===0;
}
async function syncSources(sql:postgres.Sql,schema:string,authorized:(tx:postgres.TransactionSql)=>Promise<postgres.Row>){
   const claims=await sql.begin(async (tx):Promise<SourceClaim[]>=>{const c=await authorized(tx);if(!c.learning||!c.verify_online)return [];return await tx<SourceClaim[]>`select topic,claim_day::text,claimed_at::text from ${tx(schema)}.branch_claim_sources()`;});
   const results=await Promise.allSettled(claims.map(x=>{const s=sources.find(z=>z.id===x.topic);if(!s)throw Error("SOURCE");return snapshot(s.url);}));
   const count=await sql.begin(async tx=>{
    const c=await authorized(tx);if(!c.learning||!c.verify_online)throw Error("FORBIDDEN");let verified=0;
    for(let i=0;i<claims.length;i++){
     const a=claims[i],result=results[i],s=sources.find(z=>z.id===a.topic)!;
     const [attempt]=await tx`select started_at::text,state from ${tx(schema)}.branch_source_attempts where day_vn=${a.claim_day}::date and topic=${a.topic} for update`;
     if(!attempt||attempt.state!=="requested"||attempt.started_at!==a.claimed_at)continue;
     // Compare PostgreSQL timestamps in PostgreSQL. The driver serializes
     // timestamptz parameters through Date, which can round away microseconds.
     const [later]=await tx`select 1 from ${tx(schema)}.branch_source_attempts newer
      join ${tx(schema)}.branch_source_attempts claimed on claimed.topic=newer.topic
      where claimed.day_vn=${a.claim_day}::date and claimed.topic=${a.topic}
        and newer.started_at>claimed.started_at limit 1`;
     if(later){await tx`update ${tx(schema)}.branch_source_attempts set state='unavailable',finished_at=clock_timestamp(),reason='superseded' where day_vn=${a.claim_day}::date and topic=${a.topic}`;continue;}
     if(result.status!=="fulfilled"){await tx`update ${tx(schema)}.branch_source_attempts set state='unavailable',finished_at=clock_timestamp(),reason=${sourceFailureReason(result.reason)} where day_vn=${a.claim_day}::date and topic=${a.topic}`;await tx`update ${tx(schema)}.branch_source_versions set held=true where topic=${a.topic} and current`;continue;}
     const x=result.value;if(!officialUrl(x.finalUrl))throw Error("SOURCE");
     const [prev]=await tx`select * from ${tx(schema)}.branch_source_versions where topic=${a.topic} and current for update`;
     const until=new Date(Date.parse(x.checkedAt)+36*3600000).toISOString();
     if(prev&&prev.content_hash===x.contentHash&&prev.final_url===x.finalUrl&&prev.source_url===s.url){
      await tx`update ${tx(schema)}.branch_source_versions set checked_at=${x.checkedAt}::timestamptz,fresh_until=${until}::timestamptz,transport_hash=${x.rawHash},held=false where id=${prev.id}::uuid`;
     }else{
      const [v]=await tx`select coalesce(max(version),0)::int as n from ${tx(schema)}.branch_source_versions where topic=${a.topic}`;
      await tx`update ${tx(schema)}.branch_source_versions set current=false where topic=${a.topic} and current`;
      await tx`insert into ${tx(schema)}.branch_source_versions(topic,version,source_url,final_url,content,content_hash,transport_hash,checked_at,fresh_until) values(${a.topic},${Number(v.n)+1},${s.url},${x.finalUrl},${x.content},${x.contentHash},${x.rawHash},${x.checkedAt}::timestamptz,${until}::timestamptz)`;
     }
     await tx`update ${tx(schema)}.branch_source_attempts set state='verified',finished_at=clock_timestamp(),transport_hash=${x.rawHash},content_hash=${x.contentHash},reason=null where day_vn=${a.claim_day}::date and topic=${a.topic}`;verified++;
    }return verified;
   });return {attempted:claims.length,verified:count,approvalRequired:false};
}
export function branchLibraryHandler(production = false) {
 const allowedOrigin=production?"https://tpbank-ai-fanpage-manager.netlify.app":ORIGIN;
 const schema=production?"fanpage_branch_care":"fanpage_care_v52_preview";
 const schedulerSecret=Deno.env.get(production?"FANPAGE_BRANCH_PROD_SYNC_SECRET":"FANPAGE_BRANCH_SYNC_SECRET")||"";
 return async(req:Request)=>{
 const origin=req.headers.get("origin")||"",headers={"Access-Control-Allow-Origin":origin===allowedOrigin?allowedOrigin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
 const reply=(status:number,d:Record<string,unknown>)=>new Response(JSON.stringify({...d,scope:production?"branch_library_production":"branch_library_preview",sent:false,providerCalls:0,...production?{}:{liveWrites:0}}),{status,headers});
 if(new URL(req.url).pathname.endsWith("/scheduled-sync")){
  if(req.method!=="POST")return reply(405,{error:"POST only"});
  if(origin||url!==PROJECT||!dbUrl)return reply(403,{error:"Không đủ quyền."});
  try{
   if(!await schedulerAuthenticated(req.headers.get("x-branch-sync-secret"),schedulerSecret,production))return reply(403,{error:"Không đủ quyền."});
   return reply(200,await syncSources(getDatabase(),schema,tx=>authorizeScheduledSync(tx,schema,production)));
  }
  catch{return reply(503,{error:"Chưa hoàn tất đồng bộ."});}
 }
 if(origin!==allowedOrigin)return reply(403,{error:"Nguồn yêu cầu không hợp lệ."});if(req.method==="OPTIONS")return new Response(null,{status:204,headers});if(req.method!=="POST")return reply(405,{error:"POST only"});
 if(url!==PROJECT||!dbUrl||!key)return reply(503,{error:"Môi trường khóa."});
 const auth=req.headers.get("authorization")||"";if(auth.length>8200||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return reply(401,{error:"Cần đăng nhập Owner."});
 try{
  const r=await fetch(url+"/auth/v1/user",{headers:{apikey:key,Authorization:auth},redirect:"error",signal:AbortSignal.timeout(7500)});if(!r.ok)return reply(401,{error:"Phiên hết hạn."});
  const u=await r.json();if(!uuid(u?.id)||!u.email_confirmed_at||u.is_anonymous===true||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return reply(401,{error:"Phiên hết hạn."});
  const b=await readBody(req);if(!validRequest(b))return reply(400,{error:"Yêu cầu hoặc tài liệu chưa hợp lệ."});
  const sql=getDatabase();
  const authorized=async(tx:postgres.TransactionSql,write=false)=>{
   const [m]=await tx`select role,is_active from fanpage.members where user_id=${u.id}::uuid for share`;
   const [c]=write?await tx`select * from ${tx(schema)}.controls where id for update`:await tx`select * from ${tx(schema)}.controls where id for share`;
   if(!(production?m?.role==="owner"&&m.is_active===true&&c?.library_enabled===true:ownerAllowed(m,c)))throw Error("FORBIDDEN");return c;
  };
  await sql.begin(tx=>authorized(tx));
  if(b.action==="sync"){
   return reply(200,await syncSources(sql,schema,tx=>authorized(tx,true)));
  }
  if(b.action==="list")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);
   const sources=await tx`select id,topic,version,source_url,final_url,content_hash,transport_hash,checked_at,fresh_until,current,held from ${tx(schema)}.branch_source_versions where current order by topic`;
   const docs=await tx`select id,family_id,version,title,format,category,visibility,source_note,content_hash,valid_from::text,valid_until::text,extraction_origin,state,created_at from ${tx(schema)}.branch_documents where state='active' order by created_at desc limit 200`;
   return {sources:sources.map(x=>({...x,status:referenceStatus(x)})),docs};
  }));
  if(b.action==="source_get"||b.action==="doc_get")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);
   const [row]=b.action==="source_get"?await tx`select id,topic,version,source_url,final_url,content,checked_at,fresh_until,content_hash,transport_hash,current,held from ${tx(schema)}.branch_source_versions where id=${b.id}::uuid and current`:await tx`select id,version,title,format,content,layout,visibility,category,source_note,valid_from::text,valid_until::text,content_hash from ${tx(schema)}.branch_documents where id=${b.id}::uuid and state='active'`;
   if(!row)throw Error("MISSING");return {row};
  }));
  if(b.action==="route_test")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);const rows=await tx`select id,topic,version,source_url,final_url,content_hash,transport_hash,checked_at,fresh_until,current,held,content from ${tx(schema)}.branch_source_versions where current and content_hash=encode(sha256(convert_to(content,'UTF8')),'hex') order by topic limit 9`;return {result:routeBranchExplanation(b.query,b.channel,rows),syntheticOnly:true};
  }));
  if(b.action==="search")return reply(200,await sql.begin(async tx=>{
   await authorized(tx);const q=b.query.trim();
   const sources=await tx`select id,topic,version,source_url,final_url,checked_at,fresh_until,content_hash,transport_hash,current,held from ${tx(schema)}.branch_source_versions where current and not held and fresh_until>now() and position(lower(${q}) in lower(content))>0 limit 9`;
   const docs=await tx`select id,title,category,visibility,version from ${tx(schema)}.branch_documents where state='active' and valid_from<=(now() at time zone 'Asia/Ho_Chi_Minh')::date and valid_until>=(now() at time zone 'Asia/Ho_Chi_Minh')::date and (position(lower(${q}) in lower(title))>0 or position(lower(${q}) in lower(content))>0) limit 20`;
   return {sources:sources.filter(x=>referenceStatus(x)==="source_verified_reference"),docs,referenceOnly:true};
  }));
  if(b.action==="doc_revoke")return reply(200,await sql.begin(async tx=>{
   await authorized(tx,true);const [d]=await tx`update ${tx(schema)}.branch_documents set state='revoked' where id=${b.id}::uuid and content_hash=${b.hash} and state='active' returning id`;if(!d)throw Error("LOCKED");await tx`insert into ${tx(production?"fanpage_care_v1":schema)}.audit(action,actor,entity,reason_code) values('branch_doc_revoke',${u.id}::uuid,${d.id}::uuid,'owner_revoked_reference')`;return {id:d.id,revoked:true};
  }));
  if(b.action==="doc_add"){
   let content=b.content,original=b.originalHash,layout:any=null,extraction="client_office";
   if(b.format==="pdf"){const x=await pdfText(b.pdfBase64,true);content=x.content;original=x.original;layout=x.pages;extraction="server_pdf";}
   if(!safeText(content)||enc.encode(content).length>200000||layout&&(!layout.length||!safeText(JSON.stringify(layout),900000)))throw Error("EXTRACTION");
   const category=documentCategory(b.category,b.title,content),contentHash=await digest(enc.encode(JSON.stringify({content,layout})));
   const meta={title:b.title,format:b.format,category,visibility:b.visibility,source_note:b.sourceNote||null,content_hash:contentHash,original_hash:original,extraction_origin:extraction,valid_from:b.from,valid_until:b.until};
   return reply(200,await sql.begin(async tx=>{
    await authorized(tx,true);let previous:any=null;
    if(b.replaceId){const [d]=await tx`select id,family_id,version,title,format,category,visibility,source_note,content_hash,original_hash,extraction_origin,valid_from::text,valid_until::text from ${tx(schema)}.branch_documents where id=${b.replaceId}::uuid and state='active' and content_hash=${b.replaceHash} for update`;if(!d)throw Error("LOCKED");previous=d;if(sameDocument(d,meta))return {id:d.id,unchanged:true};}
    const [duplicate]=await tx`select id from ${tx(schema)}.branch_documents where state='active' and content_hash=${contentHash} and visibility=${b.visibility} and category=${category} and id is distinct from ${previous?.id??null}::uuid`;
    if(duplicate)throw Error("DUPLICATE");
    const family=previous?.family_id??crypto.randomUUID(),version=previous?Number(previous.version)+1:1;
    if(previous)await tx`update ${tx(schema)}.branch_documents set state='superseded' where id=${previous.id}::uuid`;
    const [d]=await tx`insert into ${tx(schema)}.branch_documents(family_id,version,title,format,category,visibility,source_note,content,layout,content_hash,original_hash,extraction_origin,valid_from,valid_until,created_by) values(${family}::uuid,${version},${b.title},${b.format},${category},${b.visibility},${b.sourceNote||null},${content},${layout?JSON.stringify(layout):null}::text::jsonb,${contentHash},${original},${extraction},${b.from}::date,${b.until}::date,${u.id}::uuid) returning id`;
    await tx`insert into ${tx(production?"fanpage_care_v1":schema)}.audit(action,actor,entity,reason_code) values('branch_doc_import',${u.id}::uuid,${d.id}::uuid,'owner_reference_upload')`;return {id:d.id,version,unchanged:false,referenceOnly:true};
   }));
  }
  return reply(400,{error:"Yêu cầu chưa hỗ trợ."});
 }catch(e){const code=e instanceof Error?e.message:"UNKNOWN";const known:Record<string,[number,string]>={INVALID:[400,"Dữ liệu không hợp lệ."],FORBIDDEN:[403,"Không đủ quyền hoặc Preview đã khóa."],LIMIT:[413,"Tệp vượt giới hạn."],LOCKED:[409,"Phiên bản đã đổi; tải lại danh sách."],DUPLICATE:[409,"Nội dung đã có trong kho."],MISSING:[404,"Không tìm thấy tài liệu."],EXTRACTION:[422,"Không thể trích xuất đủ nội dung an toàn."],LAYOUT:[422,"Không thể bảo toàn bố cục PDF."]};const x=known[code]??[503,"Chưa hoàn tất thao tác."];return reply(x[0],{error:x[1]});}
 };
}
