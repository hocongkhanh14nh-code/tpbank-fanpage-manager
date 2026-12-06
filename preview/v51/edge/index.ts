import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {MAX_FILE,MAX_BATCH,UUID,HASH,formatOf} from "./media-policy.js";
import {validDay,safeDocument,retrieve} from "./kb-policy.js";
import {canonicalQa,contentHash,gateReady,vnToday} from "./qa-policy.js";
import {handleSharedAi} from "./shared-ai.ts";
const ORIGIN="https://deploy-preview-4--tpbank-ai-fanpage-manager.netlify.app", BUCKET="fanpage-v51-preview-media";
const url=Deno.env.get("SUPABASE_URL")||"", dbUrl=Deno.env.get("SUPABASE_DB_URL")||"", service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const ROLES=["owner","admin","editor","approver","analyst","lead_manager"],EDITORS=["owner","admin","editor"],MANAGERS=["owner","admin"];
const statuses=["draft","pending_approval","approved","rejected","archived"];
const errors:Record<string,[number,string]>={INVALID:[400,"Dữ liệu thử nghiệm không hợp lệ."],FORBIDDEN:[403,"Không có quyền trong Preview."],NOT_FOUND:[404,"Không tìm thấy tài nguyên Preview của tài khoản."],STALE:[409,"Dữ liệu vừa thay đổi trên thiết bị khác. Tải lại để tránh ghi đè."],LOCKED:[409,"Trạng thái không cho phép thao tác."],LIMIT:[409,"Đã đạt giới hạn vùng thử nghiệm."],DUPLICATE:[409,"Tài liệu trùng SHA-256."],EXPIRED:[409,"Tài liệu hết hạn, chưa duyệt hoặc đã có phiên bản mới."],MEDIA:[409,"Thiếu ảnh gốc hợp lệ."],GATE:[409,"Chưa có bằng chứng QA V1.3 hoàn chỉnh; không thể gửi duyệt."],DISABLED:[403,"Preview cô lập: thao tác Meta, dữ liệu thật và quản trị tài khoản Production bị chặn."],UNAVAILABLE:[503,"Vùng Preview chưa sẵn sàng. Không có thay đổi Production."]};
let conn:any,storage:any;
const sql=()=>{if(!dbUrl)throw Error("UNAVAILABLE");return conn??=postgres(dbUrl,{ssl:"require",max:2,prepare:false,connect_timeout:8,idle_timeout:20});};
const store=()=>{if(!url||!service)throw Error("UNAVAILABLE");return storage??=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}).storage;};
const clean=(v:any,max:number,required=false)=>{if(typeof v!=="string"||v.length>max||(required&&!v.trim()))throw Error("INVALID");return v.trim();};
const uuid=(v:any)=>{if(typeof v!=="string"||!UUID.test(v))throw Error("INVALID");return v;};
const timestamp=(v:any)=>{if(v===null||v==="")return null;if(typeof v!=="string"||!Number.isFinite(Date.parse(v))||!/(?:Z|[+-]\d{2}:\d{2})$/.test(v))throw Error("INVALID");return new Date(v).toISOString();};
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const digest=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
const can=(role:string,roles:string[])=>{if(!roles.includes(role))throw Error("FORBIDDEN");};
const metaOf=(i:any)=>i.metadata&&typeof i.metadata==="object"?i.metadata:{};
const required=(i:any)=>metaOf(i).media_v39_required===true;
function stale(i:any,b:any){if(typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at))||new Date(i.updated_at).toISOString()!==new Date(b.expected_updated_at).toISOString())throw Error("STALE");}
async function bucket(){const s=store(),r=await s.getBucket(BUCKET);if(!r.error&&r.data){if(r.data.public)throw Error("UNAVAILABLE");return s;}const made=await s.createBucket(BUCKET,{public:false,fileSizeLimit:MAX_FILE,allowedMimeTypes:["image/png","image/jpeg","image/webp"]});if(made.error){const again=await s.getBucket(BUCKET);if(again.error||!again.data||again.data.public)throw Error("UNAVAILABLE");}return s;}
function sourceOf(value:any,classification:string){const s=clean(value,500,true);if(classification==="internal"){if(!safeDocument(s)||/https?:\/\//i.test(s))throw Error("INVALID");return s;}try{const u=new URL(s);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||!(u.hostname==="tpb.vn"||u.hostname.endsWith(".tpb.vn")||u.hostname.endsWith(".gov.vn")))throw Error();return u.href;}catch{throw Error("INVALID");}}
const hashes:Record<string,string>={"SKILL.md":"8366ef5c27189c89cc30877ec2444c9effb6621789ba9caf9f359cd56be92c18","references/meta-qa-checklist.md":"c35aa0a6f218e008c967a1c67dec88de664f3c1be61c794c247a13f0b2a26662","README.md":"2cf38e8f362860c04a5c0f840b9cb1b457e1a57b5929091fc364c332f3fcd871"};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===ORIGIN?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8"}});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ tên miền Preview V5.1 được phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!anon)return reply(401,{error:"Cần đăng nhập."});
 try{
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!UUID.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  const uid=user.id,max=Math.ceil(MAX_FILE/3)*4+20000;
  if(Number(req.headers.get("content-length")||0)>max)return reply(413,{error:"Tệp quá lớn."});
  const raw=await req.text();if(raw.length>max)return reply(413,{error:"Tệp quá lớn."});
  let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID");}
  if(!b||typeof b!=="object"||Array.isArray(b)||typeof b.action!=="string")throw Error("INVALID");
  const a=b.action,scope=b.scope;
  if(scope==="fanpage-ai"&&["ai_readiness","ai_marketing_review","ai_kb_answer","ai_free_activate","ai_free_pause"].includes(a)){return reply(200,await handleSharedAi(sql(),uid,b));}
  const result=await sql().begin(async(tx:any)=>{
   const [member]=await tx`SELECT role,is_active,display_name FROM fanpage.members WHERE user_id=${uid}::uuid`;
   if(!member?.is_active||!ROLES.includes(member.role))throw Error("FORBIDDEN");
   const role=member.role;
   const audit=(action:string,id:any=null)=>tx`INSERT INTO fanpage_v51_preview.audit_events(owner_id,action,object_id) VALUES(${uid}::uuid,${action},${id}::uuid)`;
   const lockOwner=()=>tx`SELECT pg_advisory_xact_lock(hashtextextended('v51-preview:'||${uid},0))`;
   const getItem=async(id:any)=>{const [i]=await tx`SELECT * FROM fanpage_v51_preview.items WHERE id=${uuid(id)}::uuid AND owner_id=${uid}::uuid FOR UPDATE`;if(!i)throw Error("NOT_FOUND");return i;};
   if(a==="me"&&scope==="fanpage-ai")return {user:{id:uid,email:user.email},member,permissions:{self_approve:role==="owner"},api_version:"V5.1 isolated Preview — no live Meta"};
   if(a==="owner_permissions"&&scope==="fanpage-owner-v36"){can(role,["owner"]);return {owner_override:false,manage_reviewers:false};}
   if(a==="skill_read"&&scope==="fanpage-ai"){
    const files=await tx`SELECT filename,version,content,sha256,approved_at FROM fanpage_v51_preview.skill_files ORDER BY filename`;
    if(files.length!==3||files.some((f:any)=>hashes[f.filename]!==f.sha256))throw Error("UNAVAILABLE");
    for(const f of files)if(await digest(new TextEncoder().encode(f.content))!==f.sha256)throw Error("UNAVAILABLE");
    return {version:"1.3",release:"2026-12-06 ICON",files};
   }
   if(scope==="fanpage-ai"&&a==="dashboard"){const [counts]=await tx`SELECT count(*) FILTER(WHERE status='pending_approval')::int pending_approval,count(*) FILTER(WHERE status='draft')::int drafts,count(*) FILTER(WHERE status='approved')::int approved,0::int published FROM fanpage_v51_preview.items WHERE owner_id=${uid}::uuid`;return {counts,lead_count:0,role,mode:"isolated_preview"};}
   if(scope==="fanpage-ai"&&a==="list_content"){if(b.status&&!statuses.includes(b.status))return {items:[]};const items=b.status?await tx`SELECT * FROM fanpage_v51_preview.items WHERE owner_id=${uid}::uuid AND status=${b.status} ORDER BY coalesce(scheduled_at,created_at) DESC,id`:await tx`SELECT * FROM fanpage_v51_preview.items WHERE owner_id=${uid}::uuid ORDER BY coalesce(scheduled_at,created_at) DESC,id`;return {items,mode:"isolated_preview"};}
   if(scope==="fanpage-media-v39"&&a==="create_draft"){
    can(role,EDITORS);await lockOwner();const title=clean(b.title,200,true),body=clean(b.body,8000,true),notes=clean(b.source_notes??"",1000),tags=b.tags??[];
    if(!Array.isArray(tags)||tags.length>12||tags.some((t:any)=>typeof t!=="string"||!t.trim()||t.length>40))throw Error("INVALID");
    const [dup]=await tx`SELECT * FROM fanpage_v51_preview.items WHERE owner_id=${uid}::uuid AND status='draft' AND lower(title)=lower(${title}) AND lower(body)=lower(${body}) LIMIT 1`;
    if(dup)return {item:dup,duplicate:true};
    const [n]=await tx`SELECT count(*)::int n FROM fanpage_v51_preview.items WHERE owner_id=${uid}::uuid`;if(n.n>=150)throw Error("LIMIT");
    const meta={requires_compliance_check:true,media_v39_required:b.image_required!==false,pillar:clean(b.pillar??"",100),format:clean(b.format??"",100),preview_only:true};
    const [item]=await tx`INSERT INTO fanpage_v51_preview.items(owner_id,title,body,source_notes,tags,metadata,source_type,created_by,updated_by) VALUES(${uid}::uuid,${title},${body},${notes},${tags},${JSON.stringify(meta)}::text::jsonb,${b.source_type==="ai_generated"?"ai_generated":"manual"},${uid}::uuid,${uid}::uuid) RETURNING *`;
    await audit(a,item.id);return {item,duplicate:false};
   }
   if(scope==="fanpage-ai"&&a==="qa_record"){
    can(role,MANAGERS);const i=await getItem(b.id);stale(i,b);
    if(!["draft","rejected","pending_approval"].includes(i.status))throw Error("LOCKED");
    const q=canonicalQa(b.evidence,i),record={...q,day:vnToday(),content_hash:await contentHash(i),reviewer:uid};
    const m={...metaOf(i),preview_qa:record,requires_compliance_check:false,compliance:{overall:q.overall,notes:"Biên bản thủ công V1.3 — không phải kết luận Meta hoặc AI.",checked_at:record.day,method:"human_attested"}};
    const [item]=await tx`UPDATE fanpage_v51_preview.items SET metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-ai"&&a==="review_content"){
    can(role,["owner","admin","approver"]);const i=await getItem(b.id);stale(i,b);
    if(i.status!=="pending_approval"||!["approve","reject"].includes(b.decision))throw Error("LOCKED");
    if(role!=="owner"&&i.created_by===uid)throw Error("FORBIDDEN");
    if(b.decision==="approve"&&!(await gateReady(i)))throw Error("GATE");
    const note=clean(b.note??"",1000);
    if(b.decision==="reject"&&note.length<10)throw Error("INVALID");
    const approved=b.decision==="approve",m={...metaOf(i),preview_review:{decision:b.decision,reviewer:uid,at:new Date().toISOString(),note}};
    const [item]=await tx`UPDATE fanpage_v51_preview.items SET status=${approved?"approved":"rejected"},approved_by=${approved?uid:null}::uuid,approved_at=CASE WHEN ${approved} THEN clock_timestamp() ELSE NULL END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-ai"&&["save_content","reschedule_content","archive_content"].includes(a)){
    can(role,EDITORS);const i=await getItem(b.id);stale(i,b);let item;
    if(!["draft","pending_approval","rejected"].includes(i.status))throw Error("LOCKED");
    if(a==="save_content"){
     const title=clean(b.title,200,true),body=clean(b.body,8000,true),date=timestamp(b.scheduled_at===undefined?(i.scheduled_at?new Date(i.scheduled_at).toISOString():null):b.scheduled_at);
     const m={...metaOf(i),requires_compliance_check:true};delete m.compliance;delete m.preview_qa;
     [item]=await tx`UPDATE fanpage_v51_preview.items SET title=${title},body=${body},scheduled_at=${date}::timestamptz,status='draft',metadata=${JSON.stringify(m)}::text::jsonb,approved_by=NULL,approved_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;
    }else if(a==="reschedule_content"){
     const m={...metaOf(i),requires_compliance_check:true};delete m.preview_qa;delete m.compliance;
     const date=timestamp(b.scheduled_at??null);
     if(date&&Date.parse(date)<Date.now()-86400000)throw Error("INVALID");
     [item]=await tx`UPDATE fanpage_v51_preview.items SET scheduled_at=${date}::timestamptz,status=CASE WHEN status='pending_approval' THEN 'draft' ELSE status END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;
    }else{
     if(clean(b.note??"",300,true).length<3)throw Error("INVALID");
     [item]=await tx`UPDATE fanpage_v51_preview.items SET status='archived',scheduled_at=NULL,approved_by=NULL,approved_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;
    }
    await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-care-v37"&&a==="lifecycle_history"){can(role,MANAGERS);const i=await getItem(b.id);return {items:await tx`SELECT action,created_at,'Preview' AS reason FROM fanpage_v51_preview.audit_events WHERE owner_id=${uid}::uuid AND object_id=${i.id}::uuid ORDER BY created_at DESC LIMIT 100`};}
   if(scope==="fanpage-care-v37"&&["cancel_approval","cancel_schedule","archive_post"].includes(a)){
    can(role,["owner"]);const i=await getItem(b.id);stale(i,b);if(i.status!=="approved"||b.confirm!==true||clean(b.reason??"",1000,true).length<3)throw Error("LOCKED");
    const status=a==="archive_post"?"archived":a==="cancel_schedule"?"approved":"draft";
    const m={...metaOf(i),requires_compliance_check:true};delete m.preview_qa;delete m.compliance;
    const [item]=await tx`UPDATE fanpage_v51_preview.items SET status=${status},scheduled_at=NULL,approved_by=CASE WHEN ${a==="cancel_schedule"} THEN approved_by ELSE NULL END,approved_at=CASE WHEN ${a==="cancel_schedule"} THEN approved_at ELSE NULL END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-care-v37"&&a==="restore_post"){can(role,["owner"]);const i=await getItem(b.id);stale(i,b);if(i.status!=="archived"||b.confirm!==true||clean(b.reason??"",300,true).length<3)throw Error("LOCKED");const [item]=await tx`UPDATE fanpage_v51_preview.items SET status='draft',scheduled_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item};}
   if(scope==="fanpage-media-v39"&&["upload_original","sign","status","submit_content"].includes(a)){
    const i=await getItem(b.id),assets=Array.isArray(i.media_assets)?i.media_assets:[];
    if(a==="status"){const paths=assets.filter((x:any)=>x.bucket===BUCKET&&x.path.startsWith(i.id+"/")).map((x:any)=>x.path);if(!paths.length)return {required:required(i),present:false};const [n]=await tx`SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id=${BUCKET} AND name=ANY(${paths}::text[])`;return {required:required(i),present:n.n===paths.length};}
    if(a==="sign"){const asset=assets.find((x:any)=>x.bucket===BUCKET&&x.path===b.path&&b.bucket===BUCKET&&x.path.startsWith(i.id+"/"));if(!asset)throw Error("NOT_FOUND");const signed=await (await bucket()).from(BUCKET).createSignedUrl(asset.path,60);if(signed.error||!signed.data?.signedUrl)throw Error("MEDIA");return {url:signed.data.signedUrl};}
    can(role,EDITORS);if(!["draft","rejected"].includes(i.status))throw Error("LOCKED");
    if(a==="submit_content"){
     stale(i,b);if(required(i)&&!assets.length)throw Error("MEDIA");
     if(assets.length){const paths=assets.filter((x:any)=>x.bucket===BUCKET&&x.path.startsWith(i.id+"/")).map((x:any)=>x.path);if(paths.length!==assets.length)throw Error("MEDIA");const [n]=await tx`SELECT count(*)::int n FROM storage.objects WHERE bucket_id=${BUCKET} AND name=ANY(${paths}::text[])`;if(n.n!==paths.length)throw Error("MEDIA");}
     if(!(await gateReady(i)))throw Error("GATE");
     const [item]=await tx`UPDATE fanpage_v51_preview.items SET status='pending_approval',updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item};
    }
    if(!HASH.test(b.sha256??"")||typeof b.base64!=="string"||b.base64.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))throw Error("INVALID");
    let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));}catch{throw Error("INVALID");}
    const f=formatOf(bytes);if(!f||await digest(bytes)!==b.sha256)throw Error("INVALID");
    const prior=assets.find((x:any)=>x.sha256===b.sha256&&x.bucket===BUCKET);if(prior){const read=await (await bucket()).from(BUCKET).download(prior.path);if(read.error||!read.data||await digest(new Uint8Array(await read.data.arrayBuffer()))!==b.sha256)throw Error("MEDIA");return {item:i,asset:prior,verified:true,duplicate:true};}
    if(assets.length>=MAX_BATCH)throw Error("LIMIT");
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('v51-preview:storage',0))`;
    const [usage]=await tx`SELECT coalesce(sum((metadata->>'size')::bigint),0)::bigint AS bytes FROM storage.objects WHERE bucket_id=${BUCKET} AND metadata->>'size' ~ '^[0-9]+$'`;
    if(Number(usage.bytes)+bytes.length>64*1024*1024)throw Error("LIMIT");
    const name=clean(b.name,240,true),path=i.id+"/"+b.sha256+"."+f.ext,s=await bucket();
    const stored=await s.from(BUCKET).upload(path,bytes,{contentType:f.mime,upsert:false,cacheControl:"0"});
    const verified=await s.from(BUCKET).download(path);if(verified.error||!verified.data||await digest(new Uint8Array(await verified.data.arrayBuffer()))!==b.sha256)throw Error("UNAVAILABLE");
    const asset={type:"image",bucket:BUCKET,path,sha256:b.sha256,label:name,bytes:bytes.length,mime:f.mime};
    const [item]=await tx`UPDATE fanpage_v51_preview.items SET media_assets=${JSON.stringify([...assets,asset])}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond'),metadata=(${JSON.stringify({...metaOf(i),requires_compliance_check:true})}::text::jsonb - 'preview_qa' - 'compliance') WHERE id=${i.id}::uuid AND owner_id=${uid}::uuid RETURNING *`;await audit(a,i.id);return {item,asset,verified:true,duplicate:false};
   }
   if(scope==="fanpage-ai"&&a.startsWith("kb_")){
    can(role,MANAGERS);
    if(a==="kb_list")return {items:await tx`SELECT id,original_name,name,description,product_group,source,classification,sha256,version,valid_from::text,valid_until::text,approved,active,archived,created_at,updated_at FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid ORDER BY created_at DESC,id`};
    const getDoc=async(id:any)=>{const [d]=await tx`SELECT *,valid_from::text AS from_day,valid_until::text AS until_day FROM fanpage_v51_preview.documents WHERE id=${uuid(id)}::uuid AND owner_id=${uid}::uuid FOR UPDATE`;if(!d)throw Error("NOT_FOUND");return d;};
    if(a==="kb_get"){const d=await getDoc(b.id);return {document:{id:d.id,content:d.content,version:d.version,classification:d.classification,sha256:d.sha256}};}
    if(a==="kb_upload"){
     if(b.confirm_authorized!==true||!["public","internal"].includes(b.classification))throw Error("FORBIDDEN");
     const name=clean(b.name,160,true),group=clean(b.product_group,80,true),source=sourceOf(b.source,b.classification),content=b.content;
     if(!/\.(txt|csv|docx|xlsx|pdf|png|jpe?g)$/i.test(name)||!safeDocument(content)||!content.trim()||new TextEncoder().encode(content).length>200000||!HASH.test(b.sha256??"")||await digest(new TextEncoder().encode(content))!==b.sha256||!validDay(b.valid_from)||!validDay(b.valid_until)||b.valid_from>b.valid_until)throw Error("INVALID");
     await lockOwner();const [n]=await tx`SELECT count(*)::int n FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid`;if(n.n>=30)throw Error("LIMIT");
     const [dup]=await tx`SELECT id FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND sha256=${b.sha256}`;if(dup)throw Error("DUPLICATE");
     const [last]=await tx`SELECT coalesce(max(version),0)::int version FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND original_name=${name} AND source=${source}`;
     await tx`UPDATE fanpage_v51_preview.documents SET active=false,approved=false,approved_at=NULL,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE owner_id=${uid}::uuid AND original_name=${name} AND source=${source}`;
     const [item]=await tx`INSERT INTO fanpage_v51_preview.documents(owner_id,original_name,name,product_group,source,classification,content,sha256,version,valid_from,valid_until) VALUES(${uid}::uuid,${name},${name},${group},${source},${b.classification},${content},${b.sha256},${last.version+1},${b.valid_from}::date,${b.valid_until}::date) RETURNING id,name,version,approved,active`;await audit(a,item.id);return {item};
    }
    if(a==="kb_query"){
     const audience=b.audience;if(!["public","staff"].includes(audience)||!safeDocument(b.query)||b.query.length>300)throw Error("INVALID");
     const day=today(),docs=await tx`SELECT id,name,version,source,classification,content AS text,approved,active,archived,valid_from::text,valid_until::text FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date AND (classification='public' OR (${audience}='staff' AND classification='internal'))`;
     const mapped=docs.map((d:any)=>({...d,validFrom:d.valid_from,validUntil:d.valid_until,classification:d.classification==="internal"&&audience==="staff"?"public":d.classification}));
     const out=retrieve(mapped,b.query,day);return {...out,audience,method:"lexical_evidence_only",hits:out.hits.map((h:any)=>({...h,classification:docs.find((d:any)=>d.id===h.id)?.classification}))};
    }
    if(a==="kb_change"){
     await lockOwner();const d=await getDoc(b.id);stale(d,b);if(b.confirm!==true)throw Error("INVALID");
     const op=b.op;let item;
     if(op==="rename"){const name=clean(b.name,160,true),desc=clean(b.description??"",300);if(!safeDocument(name)||(desc&&!safeDocument(desc)))throw Error("INVALID");[item]=await tx`UPDATE fanpage_v51_preview.documents SET name=${name},description=${desc},updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;}
     else if(op==="dates"){if(!validDay(b.valid_from)||!validDay(b.valid_until)||b.valid_from>b.valid_until)throw Error("INVALID");[item]=await tx`UPDATE fanpage_v51_preview.documents SET valid_from=${b.valid_from}::date,valid_until=${b.valid_until}::date,approved=false,active=false,approved_at=NULL,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;}
     else if(op==="approve"||op==="activate"){
      const [newer]=await tx`SELECT 1 FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND original_name=${d.original_name} AND source=${d.source} AND version>${d.version} LIMIT 1`;
      if(d.archived||d.until_day<today()||newer||!safeDocument(d.content)||(op==="activate"&&!d.approved))throw Error("EXPIRED");
      if(op==="approve")[item]=await tx`UPDATE fanpage_v51_preview.documents SET approved=true,active=false,approved_at=clock_timestamp(),updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;
      else [item]=await tx`UPDATE fanpage_v51_preview.documents SET active=true,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;
     }else if(["revoke","deactivate","archive","restore"].includes(op)){const archived=op==="archive"?true:op==="restore"?false:d.archived,approved=op==="deactivate"?d.approved:false;[item]=await tx`UPDATE fanpage_v51_preview.documents SET approved=${approved},active=false,archived=${archived},approved_at=CASE WHEN ${approved} THEN approved_at ELSE NULL END,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;}
     else if(op==="delete"){if(d.active)throw Error("LOCKED");[item]=await tx`DELETE FROM fanpage_v51_preview.documents WHERE id=${d.id}::uuid AND owner_id=${uid}::uuid RETURNING id`;}
     else throw Error("INVALID");
     await audit("kb_"+op,d.id);return {item};
    }
    throw Error("INVALID");
   }
   throw Error("DISABLED");
  });
  return reply(200,result);
 }catch(e){const msg=e instanceof Error?e.message:"UNAVAILABLE";const [status,message]=errors[msg]??errors.UNAVAILABLE;return reply(status,{error:message,code:errors[msg]?msg:"UNAVAILABLE"});}
});
