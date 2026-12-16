import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {MAX_FILE,MAX_BATCH,UUID,HASH,formatOf} from "./media-policy.js";
const ORIGIN=new Set(["https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-16--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-26--tpbank-ai-fanpage-manager.netlify.app"]), BUCKET="fanpage-v52-preview-media";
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
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":ORIGIN.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8"}});
 if(!ORIGIN.has(origin))return reply(403,{error:"Chỉ tên miền Preview đã cấp phép."});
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
  const result=await sql().begin(async(tx:any)=>{
   const [member]=await tx`SELECT role,is_active,display_name FROM fanpage.members WHERE user_id=${uid}::uuid`;
   if(!member?.is_active||!ROLES.includes(member.role))throw Error("FORBIDDEN");
   const role=member.role;
   const owners=await tx`SELECT user_id FROM fanpage.members WHERE role='owner' AND is_active`;if(owners.length!==1)throw Error("UNAVAILABLE");const workspace=owners[0].user_id;
   const audit=(action:string,id:any=null)=>tx`INSERT INTO fanpage_v52_preview.audit_events(owner_id,action,object_id) VALUES(${uid}::uuid,${action},${id}::uuid)`;
   const lockOwner=()=>tx`SELECT pg_advisory_xact_lock(hashtextextended('v52-preview:'||${workspace},0))`;
   const getItem=async(id:any)=>{const [i]=await tx`SELECT * FROM fanpage_v52_preview.items WHERE id=${uuid(id)}::uuid AND owner_id=${workspace}::uuid FOR UPDATE`;if(!i)throw Error("NOT_FOUND");return i;};
   if(a==="me"&&scope==="fanpage-ai")return {user:{id:uid,email:user.email},member,permissions:{self_approve:role==="owner"},api_version:"V5.2 isolated Preview — no live Meta"};
   if(a==="owner_permissions"&&scope==="fanpage-owner-v36"){can(role,["owner"]);return {owner_override:true,manage_reviewers:false,api_version:"v52 isolated"};}
   if(scope==="fanpage-ai"&&a==="skill_read"){
    can(role,EDITORS);
    const expected:Record<string,string>={"SKILL.md":"8366ef5c27189c89cc30877ec2444c9effb6621789ba9caf9f359cd56be92c18","references/meta-qa-checklist.md":"c35aa0a6f218e008c967a1c67dec88de664f3c1be61c794c247a13f0b2a26662","README.md":"2cf38e8f362860c04a5c0f840b9cb1b457e1a57b5929091fc364c332f3fcd871"};
    const files=await tx`SELECT filename,version,content,sha256 FROM fanpage_v51_preview.skill_files ORDER BY filename`;
    if(files.length!==3||new Set(files.map((f:any)=>f.filename)).size!==3)throw Error("UNAVAILABLE");
    for(const f of files)if(f.version!=="1.3"||expected[f.filename]!==f.sha256||await digest(new TextEncoder().encode(f.content))!==f.sha256)throw Error("UNAVAILABLE");
    return {version:"1.3",files,verified:true};
   }
   if(scope==="fanpage-ai"&&a==="dashboard"){const [counts]=await tx`SELECT count(*) FILTER(WHERE status='pending_approval')::int pending_approval,count(*) FILTER(WHERE status='draft')::int drafts,count(*) FILTER(WHERE status='approved')::int approved,0::int published FROM fanpage_v52_preview.items WHERE owner_id=${workspace}::uuid`;return {counts,lead_count:0,role,mode:"isolated_preview"};}
   if(scope==="fanpage-ai"&&a==="list_content"){if(b.status&&!statuses.includes(b.status))return {items:[]};const items=b.status?await tx`SELECT * FROM fanpage_v52_preview.items WHERE owner_id=${workspace}::uuid AND status=${b.status} ORDER BY coalesce(scheduled_at,created_at) DESC,id`:await tx`SELECT * FROM fanpage_v52_preview.items WHERE owner_id=${workspace}::uuid ORDER BY coalesce(scheduled_at,created_at) DESC,id`;return {items,mode:"isolated_preview"};}
   if(scope==="fanpage-media-v39"&&a==="create_draft"){
    can(role,EDITORS);await lockOwner();const title=clean(b.title,200,true),body=clean(b.body,8000,true),notes=clean(b.source_notes??"",1000),tags=b.tags??[];
    if(!Array.isArray(tags)||tags.length>12||tags.some((t:any)=>typeof t!=="string"||!t.trim()||t.length>40))throw Error("INVALID");
    const [dup]=await tx`SELECT * FROM fanpage_v52_preview.items WHERE owner_id=${workspace}::uuid AND status='draft' AND lower(title)=lower(${title}) AND lower(body)=lower(${body}) LIMIT 1`;
    if(dup)return {item:dup,duplicate:true};
    const [n]=await tx`SELECT count(*)::int n FROM fanpage_v52_preview.items WHERE owner_id=${workspace}::uuid`;if(n.n>=150)throw Error("LIMIT");
    const meta={requires_compliance_check:true,media_v39_required:b.image_required!==false,pillar:clean(b.pillar??"",100),format:clean(b.format??"",100),preview_only:true};
    const [item]=await tx`INSERT INTO fanpage_v52_preview.items(owner_id,title,body,source_notes,tags,metadata,source_type,created_by,updated_by) VALUES(${workspace}::uuid,${title},${body},${notes},${tags},${JSON.stringify(meta)}::text::jsonb,${b.source_type==="ai_generated"?"ai_generated":"manual"},${uid}::uuid,${uid}::uuid) RETURNING *`;
    await audit(a,item.id);return {item,duplicate:false};
   }
   const level=(i:any)=>{const m=metaOf(i);return m.requires_compliance_check===true||m.requires_compliance_check==="true"||m.compliance?.stale_since?"NONE":(["PASS","WARNING","FAIL"].includes(m.compliance?.overall)?m.compliance.overall:"NONE");};
   const mediaPresent=async(i:any)=>{const assets=Array.isArray(i.media_assets)?i.media_assets:[];if(!assets.length)return !required(i);const paths=assets.filter((x:any)=>x.bucket===BUCKET&&typeof x.path==="string"&&x.path.startsWith(i.id+"/")).map((x:any)=>x.path);if(paths.length!==assets.length)return false;const [n]=await tx`SELECT count(*)::int n FROM storage.objects WHERE bucket_id=${BUCKET} AND name=ANY(${paths}::text[])`;return n.n===paths.length;};
   if(scope==="fanpage-ai"&&a==="qa_preview_pass"){
    can(role,["owner"]);const i=await getItem(b.id);stale(i,b);if(b.confirm!==true||i.status!=="draft"||metaOf(i).preview_only!==true)throw Error("LOCKED");
    const m={...metaOf(i),requires_compliance_check:false,compliance:{overall:"PASS",notes:"PASS GIẢ LẬP — chỉ kiểm thử Preview, không phải kết quả Meta.",method:"synthetic_fixture"}};
    const [item]=await tx`UPDATE fanpage_v52_preview.items SET metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item};
   }
   if((scope==="fanpage-ai"&&a==="review_content")||(scope==="fanpage-owner-v36"&&["owner_review","owner_approve_draft"].includes(a))){
    const ownerAction=scope==="fanpage-owner-v36",direct=a==="owner_approve_draft";can(role,ownerAction?["owner"]:["owner","admin","approver"]);const i=await getItem(b.id);stale(i,b);
    const decision=direct?"approve":ownerAction?(b.decision??"approve"):b.decision;
    if(i.status!==(direct?"draft":"pending_approval")||!["approve","reject"].includes(decision))throw Error("LOCKED");
    if(role!=="owner"&&i.created_by===uid)throw Error("FORBIDDEN");
    const note=clean(b.note??"",1000),l=level(i),approved=decision==="approve";
    if(approved){
     if(!(await mediaPresent(i)))throw Error("MEDIA");
     if(direct&&l!=="PASS")throw Error("GATE");
     if(!direct&&l!=="PASS"&&!(l==="WARNING"&&note.length>=10&&(ownerAction?b.acknowledge_override===true:b.acknowledge_warning===true)))throw Error("GATE");
    }else if(note.length<10)throw Error("INVALID");
    if(direct)await audit("submitted",i.id);
    const m={...metaOf(i),preview_review:{decision,reviewer:uid,at:new Date().toISOString(),note}};
    const [item]=await tx`UPDATE fanpage_v52_preview.items SET status=${approved?"approved":"rejected"},approved_by=${approved?uid:null}::uuid,approved_at=CASE WHEN ${approved} THEN clock_timestamp() ELSE NULL END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(approved?"approved":"rejected",i.id);return {item};
   }
   if(scope==="fanpage-ai"&&["save_content","reschedule_content","archive_content"].includes(a)){
    can(role,EDITORS);const i=await getItem(b.id);stale(i,b);let item;
    if(!["draft","pending_approval","rejected"].includes(i.status))throw Error("LOCKED");
    if(a==="save_content"){
     const title=clean(b.title,200,true),body=clean(b.body,8000,true),date=timestamp(b.scheduled_at===undefined?(i.scheduled_at?new Date(i.scheduled_at).toISOString():null):b.scheduled_at);
     const m={...metaOf(i),requires_compliance_check:true};delete m.compliance;delete m.preview_qa;
     [item]=await tx`UPDATE fanpage_v52_preview.items SET title=${title},body=${body},scheduled_at=${date}::timestamptz,status='draft',metadata=${JSON.stringify(m)}::text::jsonb,approved_by=NULL,approved_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;
    }else if(a==="reschedule_content"){
     const m={...metaOf(i),requires_compliance_check:true};delete m.preview_qa;delete m.compliance;
     const date=timestamp(b.scheduled_at??null);
     if(date&&Date.parse(date)<Date.now()-86400000)throw Error("INVALID");
     [item]=await tx`UPDATE fanpage_v52_preview.items SET scheduled_at=${date}::timestamptz,status=CASE WHEN status='pending_approval' THEN 'draft' ELSE status END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;
    }else{
     if(clean(b.note??"",300,true).length<3)throw Error("INVALID");
     [item]=await tx`UPDATE fanpage_v52_preview.items SET status='archived',scheduled_at=NULL,approved_by=NULL,approved_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;
    }
    await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-care-v37"&&a==="lifecycle_history"){can(role,MANAGERS);const i=await getItem(b.id);return {items:await tx`SELECT action,created_at,'Preview' AS reason FROM fanpage_v52_preview.audit_events WHERE object_id=${i.id}::uuid ORDER BY created_at DESC LIMIT 100`};}
   if(scope==="fanpage-care-v37"&&["cancel_approval","cancel_schedule","archive_post"].includes(a)){
    can(role,["owner"]);const i=await getItem(b.id);stale(i,b);if(i.status!=="approved"||b.confirm!==true||clean(b.reason??"",1000,true).length<3)throw Error("LOCKED");
    const status=a==="archive_post"?"archived":a==="cancel_schedule"?"approved":"draft";
    const m={...metaOf(i),requires_compliance_check:true};delete m.preview_qa;delete m.compliance;
    const [item]=await tx`UPDATE fanpage_v52_preview.items SET status=${status},scheduled_at=NULL,approved_by=CASE WHEN ${a==="cancel_schedule"} THEN approved_by ELSE NULL END,approved_at=CASE WHEN ${a==="cancel_schedule"} THEN approved_at ELSE NULL END,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item};
   }
   if(scope==="fanpage-care-v37"&&a==="restore_post"){can(role,["owner"]);const i=await getItem(b.id);stale(i,b);if(i.status!=="archived"||b.confirm!==true||clean(b.reason??"",300,true).length<3)throw Error("LOCKED");const [item]=await tx`UPDATE fanpage_v52_preview.items SET status='draft',scheduled_at=NULL,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item};}
   if(scope==="fanpage-media-v39"&&["upload_original","sign","status","submit_content","remove_image","require_image"].includes(a)){
    const i=await getItem(b.id),assets=Array.isArray(i.media_assets)?i.media_assets:[];
    if(a==="status"){const paths=assets.filter((x:any)=>x.bucket===BUCKET&&x.path.startsWith(i.id+"/")).map((x:any)=>x.path);if(!paths.length)return {required:required(i),present:false};const [n]=await tx`SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id=${BUCKET} AND name=ANY(${paths}::text[])`;return {required:required(i),present:n.n===paths.length};}
    if(a==="sign"){const asset=assets.find((x:any)=>x.bucket===BUCKET&&x.path===b.path&&b.bucket===BUCKET&&x.path.startsWith(i.id+"/"));if(!asset)throw Error("NOT_FOUND");const signed=await (await bucket()).from(BUCKET).createSignedUrl(asset.path,60);if(signed.error||!signed.data?.signedUrl)throw Error("MEDIA");return {url:signed.data.signedUrl};}
    can(role,EDITORS);if(!["draft","rejected"].includes(i.status))throw Error("LOCKED");
    if(a==="remove_image"){
     stale(i,b);if(i.status!=="draft"||b.bucket!==BUCKET||typeof b.path!=="string")throw Error("INVALID");
     const next=assets.filter((x:any)=>!(x.bucket===b.bucket&&x.path===b.path));
     if(next.length===assets.length)throw Error("NOT_FOUND");
     const m={...metaOf(i),requires_compliance_check:true};delete m.compliance;
     const [item]=await tx`UPDATE fanpage_v52_preview.items SET media_assets=${JSON.stringify(next)}::text::jsonb,metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item,removed:true};
    }
    if(a==="require_image"){
     const m={...metaOf(i),media_v39_required:true,requires_compliance_check:true};delete m.compliance;
     const [item]=await tx`UPDATE fanpage_v52_preview.items SET metadata=${JSON.stringify(m)}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;return {item};
    }
    if(a==="submit_content"){
     stale(i,b);if(required(i)&&!assets.length)throw Error("MEDIA");
     if(assets.length){const paths=assets.filter((x:any)=>x.bucket===BUCKET&&x.path.startsWith(i.id+"/")).map((x:any)=>x.path);if(paths.length!==assets.length)throw Error("MEDIA");const [n]=await tx`SELECT count(*)::int n FROM storage.objects WHERE bucket_id=${BUCKET} AND name=ANY(${paths}::text[])`;if(n.n!==paths.length)throw Error("MEDIA");}
     // Preview follows the existing manual review flow; real publishing is disabled.
     const [item]=await tx`UPDATE fanpage_v52_preview.items SET status='pending_approval',updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item};
    }
    if(!HASH.test(b.sha256??"")||typeof b.base64!=="string"||b.base64.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))throw Error("INVALID");
    let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));}catch{throw Error("INVALID");}
    const f=formatOf(bytes);if(!f||await digest(bytes)!==b.sha256)throw Error("INVALID");
    const prior=assets.find((x:any)=>x.sha256===b.sha256&&x.bucket===BUCKET);if(prior){const read=await (await bucket()).from(BUCKET).download(prior.path);if(read.error||!read.data||await digest(new Uint8Array(await read.data.arrayBuffer()))!==b.sha256)throw Error("MEDIA");return {item:i,asset:prior,verified:true,duplicate:true};}
    if(assets.length>=MAX_BATCH)throw Error("LIMIT");
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('v52-preview:storage',0))`;
    const [usage]=await tx`SELECT coalesce(sum((metadata->>'size')::bigint),0)::bigint AS bytes FROM storage.objects WHERE bucket_id=${BUCKET} AND metadata->>'size' ~ '^[0-9]+$'`;
    if(Number(usage.bytes)+bytes.length>64*1024*1024)throw Error("LIMIT");
    const name=clean(b.name,240,true),path=i.id+"/"+b.sha256+"."+f.ext,s=await bucket();
    const stored=await s.from(BUCKET).upload(path,bytes,{contentType:f.mime,upsert:false,cacheControl:"0"});
    const verified=await s.from(BUCKET).download(path);if(verified.error||!verified.data||await digest(new Uint8Array(await verified.data.arrayBuffer()))!==b.sha256)throw Error("UNAVAILABLE");
    const asset={type:"image",bucket:BUCKET,path,sha256:b.sha256,label:name,bytes:bytes.length,mime:f.mime};
    const [item]=await tx`UPDATE fanpage_v52_preview.items SET media_assets=${JSON.stringify([...assets,asset])}::text::jsonb,updated_by=${uid}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond'),metadata=(${JSON.stringify({...metaOf(i),requires_compliance_check:true})}::text::jsonb - 'preview_qa' - 'compliance') WHERE id=${i.id}::uuid AND owner_id=${workspace}::uuid RETURNING *`;await audit(a,i.id);return {item,asset,verified:true,duplicate:false};
   }
   throw Error("DISABLED");
  });return reply(200,result);
 }catch(e){const message=e instanceof Error?e.message:"";const known=errors[message];if(known)return reply(known[0],{error:known[1],code:message});console.error("v52 preview",e instanceof Error?e.name:"unknown",typeof (e as {code?:unknown})?.code==="string"?(e as {code:string}).code:"UNKNOWN");return reply(503,{error:"Preview chưa xử lý được yêu cầu.",code:"UNAVAILABLE"});}
});