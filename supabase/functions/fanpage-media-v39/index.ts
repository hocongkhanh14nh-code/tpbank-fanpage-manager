import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {MAX_FILE,MAX_BATCH,UUID,HASH,ORIGINALS,normalizedAssets,metadataObject,requiresImage,formatOf,validAsset,attachAsset,detachExternalImage} from "./policy.js";
const ALLOWED_ORIGINS = new Set(["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const anon=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const READERS=["owner","admin","editor","approver","analyst","lead_manager"],EDITORS=["owner","admin","editor"],DRAFT=["idea","draft","rejected"];
const msgs:Record<string,[number,string]>={INVALID:[400,"Dữ liệu ảnh hoặc bản nháp không hợp lệ."],FORBIDDEN:[403,"Không có quyền thao tác."],NOT_FOUND:[404,"Không tìm thấy bài viết."],LOCKED:[409,"Chỉ đính kèm ảnh vào bài Nháp, Ý tưởng hoặc Bị từ chối."],STALE:[409,"Bài đã thay đổi. Tải lại trước khi gửi duyệt."],REQUIRED:[409,"Thiếu ảnh bắt buộc hoặc ảnh không tồn tại trong kho riêng tư."],STORAGE_LIMIT:[409,"Đã đạt giới hạn an toàn kho ảnh Preview."],BATCH_LIMIT:[409,"Tối đa 12 tài nguyên ảnh cho mỗi bài."],BAD_IMAGE:[400,"Tệp không phải PNG, JPEG hoặc WebP hợp lệ; tối đa 8 MiB."],UNAVAILABLE:[503,"Kho ảnh chưa sẵn sàng hoặc kết nối thất bại. Có thể thử lại."]};
let db:any,storage:any;
function sql(){if(!dbUrl)throw Error("UNAVAILABLE");return db??=postgres(dbUrl,{ssl:"require",max:2,prepare:false,connect_timeout:8,idle_timeout:20});}
function store(){if(!url||!service)throw Error("UNAVAILABLE");return storage??=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}}).storage;}
async function digest(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes))),x=>x.toString(16).padStart(2,"0")).join("");}
async function ensureBucket(){
 const s=store(),r=await s.getBucket(ORIGINALS);
 if(!r.error&&r.data){if(r.data.public)throw Error("UNAVAILABLE");return;}
 const created=await s.createBucket(ORIGINALS,{public:false,fileSizeLimit:MAX_FILE,allowedMimeTypes:["image/png","image/jpeg","image/webp"]});
 if(created.error){const again=await s.getBucket(ORIGINALS);if(again.error||!again.data||again.data.public)throw Error("UNAVAILABLE");}
}
function clean(v:any,max:number){return typeof v==="string"?v.trim().slice(0,max):"";}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!ALLOWED_ORIGINS.has(origin))return reply(403,{error:"Tên miền không được phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!anon)return reply(401,{error:"Cần đăng nhập."});
 try{
 const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,authorization},signal:AbortSignal.timeout(7500)});
 if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
 const user=await auth.json();if(!UUID.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
 const raw=await req.text();if(raw.length>Math.ceil(MAX_FILE/3)*4+20000)return reply(413,{error:"Ảnh vượt giới hạn 8 MiB."});
 let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
 if(!b||typeof b!=="object"||Array.isArray(b))throw Error("INVALID");
 const result=await sql().begin(async(tx:any)=>{
 const [member]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR UPDATE`;
 if(!member?.is_active||!READERS.includes(member.role))throw Error("FORBIDDEN");
 if(b.action==="create_draft"){
 if(!EDITORS.includes(member.role))throw Error("FORBIDDEN");
 const title=clean(b.title,200),body=clean(b.body,8000);
 if(!title||!body||b.title.length>200||b.body.length>8000)throw Error("INVALID");
 const normalized=(s:string)=>s.trim().replace(/\s+/g," ").toLowerCase();
 const lock=await digest(new TextEncoder().encode(normalized(title)+"\n"+normalized(body)));
 await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"fanpage-v39:"+lock},0))`;
 const [existing]=await tx`SELECT * FROM fanpage.content_items WHERE status NOT IN ('archived') AND lower(regexp_replace(btrim(title),'[[:space:]]+',' ','g'))=${normalized(title)} AND lower(regexp_replace(btrim(body),'[[:space:]]+',' ','g'))=${normalized(body)} ORDER BY created_at DESC LIMIT 1`;
 if(existing)return {item:existing,duplicate:true};
 const tags=Array.isArray(b.tags)?b.tags.filter((x:any)=>typeof x==="string").slice(0,12).map((x:string)=>x.trim().slice(0,40)):[];
 const required=b.image_required!==false;
 const meta={media_v39_required:required,requires_compliance_check:true,pillar:clean(b.pillar,100),format:clean(b.format,100)};
 const [item]=await tx`INSERT INTO fanpage.content_items(title,body,content_type,platform,status,source_type,source_notes,tags,metadata,created_by,updated_by) VALUES(${title},${body},'post','facebook','draft',${b.source_type==="ai_generated"?"ai_generated":"manual"},${clean(b.source_notes,1000)},${tags},${JSON.stringify(meta)}::jsonb,${user.id}::uuid,${user.id}::uuid) RETURNING *`;
 await tx`INSERT INTO fanpage_preview_v39.image_requirements(content_id,required) VALUES(${item.id}::uuid,${required})`;
 return {item,duplicate:false};
 }
 if(!UUID.test(b.id||""))throw Error("INVALID");
 const [item]=await tx`SELECT * FROM fanpage.content_items WHERE id=${b.id}::uuid FOR UPDATE`;
 if(!item)throw Error("NOT_FOUND");
 const assets=normalizedAssets(item.media_assets);
 const [rule]=await tx`SELECT required FROM fanpage_preview_v39.image_requirements WHERE content_id=${item.id}::uuid`;
 const required=requiresImage(item)||rule?.required===true;
 if(b.action==="sign"){
 const asset=assets.find((a:any)=>a?.bucket===b.bucket&&a?.path===b.path&&validAsset(item.id,a));
 if(!asset)throw Error("NOT_FOUND");
 const signed=await store().from(asset.bucket).createSignedUrl(asset.path,900);
 if(signed.error||!signed.data?.signedUrl)throw Error("UNAVAILABLE");
 return {url:signed.data.signedUrl};
 }
 if(b.action==="status"){
 const [ok]=await tx`SELECT fanpage_preview_v39.media_present(${item.id}::uuid,${JSON.stringify(assets)}::jsonb) AS present`;
 return {required,present:ok.present,assets:assets.filter((a:any)=>validAsset(item.id,a)).length};
 }
 if(!EDITORS.includes(member.role))throw Error("FORBIDDEN");
 // Detach only from safe states. Approved/scheduled require existing verified cancellation.
 if(b.action==="remove_image"){
 if(!["idea","draft","rejected","pending_approval","published","archived"].includes(item.status))throw Error("LOCKED");
 if(typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at))||((typeof b.image_url==="string")?(b.bucket!==undefined||b.path!==undefined):(typeof b.bucket!=="string"||typeof b.path!=="string")))throw Error("INVALID");
 const [fresh]=await tx`SELECT date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS fresh FROM fanpage.content_items WHERE id=${item.id}::uuid`;
 if(!fresh.fresh)throw Error("STALE");
 const external=typeof b.image_url==="string";
 const selected=external?null:assets.find((a:any)=>a?.bucket===b.bucket&&a?.path===b.path&&validAsset(item.id,a));
 const link=external?detachExternalImage(item,b.image_url,url):null;
 if(external?!link:!selected)throw Error("NOT_FOUND");
 const m=metadataObject(item.metadata);
 const key=link?{url:link.url}:{bucket:selected.bucket,path:selected.path};
 const event={...key,at:new Date().toISOString(),actor:user.id,previous_status:item.status};
 if(["published","archived"].includes(item.status)){
  if(member.role!=="owner"&&member.role!=="admin")throw Error("FORBIDDEN");
  const hidden=Array.isArray(m.hidden_internal_images)?m.hidden_internal_images:[];
  if(hidden.some((h:any)=>link?h?.url===link.url:h?.bucket===selected.bucket&&h?.path===selected.path))return {item,removed:true,presentation_only:true};
  if(hidden.length>=MAX_BATCH)throw Error("BATCH_LIMIT");
  m.hidden_internal_images=[...hidden,event];
  const [updated]=await tx`UPDATE fanpage.content_items SET metadata=${JSON.stringify(m)}::jsonb,updated_by=${user.id}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${item.id}::uuid RETURNING *`;
  return {item:updated,removed:true,presentation_only:true};
 }
 if(item.published_at)throw Error("LOCKED");
 const [activeJob]=await tx`SELECT id FROM fanpage_publish_v45.jobs WHERE content_id=${item.id}::uuid AND state<>'cancelled' LIMIT 1`;
 const [handoff]=await tx`SELECT id FROM fanpage_publish_v45.metricool_handoffs WHERE content_id=${item.id}::uuid AND released_at IS NULL LIMIT 1`;
 if(activeJob||handoff)throw Error("LOCKED");
 const remaining=link?link.assets:assets.filter((a:any)=>!(a?.bucket===selected.bucket&&a?.path===selected.path));
 const next=link?link.meta:m;
 next.requires_compliance_check=true;
 next.image_removal_history=[...(Array.isArray(next.image_removal_history)?next.image_removal_history:[]),event].slice(-50);
 next.image_status=remaining.some((a:any)=>validAsset(item.id,a))?"Đã gỡ ảnh; kiểm tra các ảnh còn lại":"Chưa có ảnh đính kèm riêng tư hợp lệ";
 const [updated]=await tx`UPDATE fanpage.content_items SET media_assets=${JSON.stringify(remaining)}::jsonb,metadata=${JSON.stringify(next)}::jsonb,status=CASE WHEN status='pending_approval' THEN 'draft' ELSE status END,approved_by=NULL,approved_at=NULL,updated_by=${user.id}::uuid,updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') WHERE id=${item.id}::uuid RETURNING *`;
 return {item:updated,removed:true,presentation_only:false};
 }
 if(!DRAFT.includes(item.status))throw Error("LOCKED");
 if(b.action==="require_image"){
 const m=metadataObject(item.metadata);m.media_v39_required=true;
 await tx`INSERT INTO fanpage_preview_v39.image_requirements(content_id,required) VALUES(${item.id}::uuid,true) ON CONFLICT(content_id) DO UPDATE SET required=true`;
 const [updated]=await tx`UPDATE fanpage.content_items SET metadata=${JSON.stringify(m)}::jsonb,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${item.id}::uuid RETURNING *`;
 return {item:updated};
 }
 if(b.action==="submit_content"){
 if(typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at)))throw Error("INVALID");
 const [ok]=await tx`SELECT date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS fresh,fanpage_preview_v39.media_present(id,media_assets) AS present FROM fanpage.content_items WHERE id=${item.id}::uuid`;
 if(!ok.fresh)throw Error("STALE");
 if(required&&!ok.present)throw Error("REQUIRED");
 if(required)await tx`INSERT INTO fanpage_preview_v39.image_requirements(content_id,required) VALUES(${item.id}::uuid,true) ON CONFLICT(content_id) DO UPDATE SET required=true`;
 const [updated]=await tx`UPDATE fanpage.content_items SET status='pending_approval',approved_by=NULL,approved_at=NULL,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${item.id}::uuid RETURNING *`;
 await tx`INSERT INTO fanpage.approval_events(content_id,action,reviewer_id,note) VALUES(${item.id}::uuid,'submitted',${user.id}::uuid,'Gửi duyệt qua kiểm tra ảnh V3.9')`;
 return {item:updated};
 }
 if(b.action!=="upload_original"||typeof b.base64!=="string"||b.base64.length>Math.ceil(MAX_FILE/3)*4||!HASH.test(b.sha256||""))throw Error("INVALID");
 let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));}catch{throw Error("BAD_IMAGE")}
 const fmt=formatOf(bytes);if(!fmt||await digest(bytes)!==b.sha256)throw Error("BAD_IMAGE");
 const candidate={type:"image",bucket:ORIGINALS,path:b.sha256+"."+fmt.ext,sha256:b.sha256,label:clean(b.name,160)||"Ảnh gốc",mime:fmt.mime,bytes:bytes.length};
 const merged=attachAsset(assets,candidate);
 const matched=assets.find((a:any)=>validAsset(item.id,a)&&(a.sha256===candidate.sha256||a.path===candidate.path));
 if(merged.duplicate&&matched){
 const [exists]=await tx`SELECT 1 FROM storage.objects WHERE bucket_id=${matched.bucket} AND name=${matched.path}`;
 if(exists){const original=await store().from(matched.bucket).download(matched.path);if(!original.error&&original.data&&await digest(new Uint8Array(await original.data.arrayBuffer()))===b.sha256)return {item,asset:matched,duplicate:true,verified:true};}
 if(matched.bucket!==ORIGINALS)throw Error("UNAVAILABLE");
 }
 if(!merged.duplicate&&assets.length>=MAX_BATCH)throw Error("BATCH_LIMIT");
 await tx`SELECT pg_advisory_xact_lock(hashtextextended('fanpage-originals-v39',0))`;
 await ensureBucket();
 const [usage]=await tx`SELECT coalesce(sum(CASE WHEN metadata->>'size'~'^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0) AS bytes FROM storage.objects WHERE bucket_id=${ORIGINALS}`;
 const [existing]=await tx`SELECT 1 FROM storage.objects WHERE bucket_id=${ORIGINALS} AND name=${candidate.path}`;
 if(!existing){
 if(Number(usage.bytes)+bytes.length>100*1024*1024)throw Error("STORAGE_LIMIT");
 const up=await store().from(ORIGINALS).upload(candidate.path,bytes,{contentType:fmt.mime,upsert:false,cacheControl:"3600"});
 if(up.error)throw Error("UNAVAILABLE");
 }
 const read=await store().from(ORIGINALS).download(candidate.path);
 if(read.error||!read.data||await digest(new Uint8Array(await read.data.arrayBuffer()))!==b.sha256)throw Error("UNAVAILABLE");
 const m=metadataObject(item.metadata);m.media_v39_required=true;m.image_status="Đã lưu file gốc; kiểm tra hiển thị khi mở bài";m.requires_compliance_check=true;
 await tx`INSERT INTO fanpage_preview_v39.image_requirements(content_id,required) VALUES(${item.id}::uuid,true) ON CONFLICT(content_id) DO UPDATE SET required=true`;
 const [updated]=await tx`UPDATE fanpage.content_items SET media_assets=${JSON.stringify(merged.assets)}::jsonb,metadata=${JSON.stringify(m)}::jsonb,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${item.id}::uuid RETURNING *`;
 return {item:updated,asset:candidate,duplicate:merged.duplicate,verified:true};
 });
 return reply(200,result);
 }catch(e){const msg=e instanceof Error?e.message:"";const known=msgs[msg];if(known)return reply(known[0],{error:known[1],code:msg});console.error("media-v39 failure",e instanceof Error?e.name:"unknown");return reply(503,{error:"Kho ảnh chưa xử lý được yêu cầu. Có thể thử lại."});}
});