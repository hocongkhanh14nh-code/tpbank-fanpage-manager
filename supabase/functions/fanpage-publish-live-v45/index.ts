import {runServerTick} from "./worker.mjs";
async function bufferEnabled(tx:any){
 const [cfg]=await tx`SELECT enabled FROM fanpage_buffer_v1.control WHERE singleton`;
 if(!cfg)throw Error("DISABLED");
 return cfg.enabled===true;
}
async function bufferTick(){
 const db=sql();
 if(!await bufferEnabled(db))return;
 const key=Deno.env.get("FANPAGE_BUFFER_API_KEY");
 if(!key||!SERVICE||!URL_BASE)throw Error("DISABLED");
 const storage=createClient(URL_BASE,SERVICE,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(u,opts)=>fetch(u,{...opts,signal:AbortSignal.timeout(10000)})}}).storage;
 return await runServerTick({sql:db,key,storage,enabled:true});
}
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {PAGE,preflight} from "./policy.js";
import {effectiveCompliance,ownerApprovalPolicy,validWarningApprovalNote} from "./approval.js";
import {createProvider} from "./meta.js";
import {INTERNAL_REASON,scheduleWindow,queueChange} from "./internal-publish-policy.mjs";
const internalJob=(j:any)=>String(j?.reason||"").startsWith("INTERNAL_");
const ORIGIN="https://tpbank-ai-fanpage-manager.netlify.app";
const URL_BASE=Deno.env.get("SUPABASE_URL")||"",DB=Deno.env.get("SUPABASE_DB_URL")||"",SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const KEY=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const VERSION=Deno.env.get("META_GRAPH_VERSION")||"v26.0";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let db:any;
function sql(){if(!DB)throw Error("UNAVAILABLE");return db??=postgres(DB,{ssl:"require",prepare:false,max:3,connect_timeout:8,idle_timeout:20});}
const iso=(v:any)=>v?new Date(v).toISOString():null;
function publicJob(j:any){return {id:j.id,provider:j.provider,content_id:j.content_id,title:j.snapshot?.title,state:j.state,scheduled_at:j.snapshot?.scheduled_at,remote_id:j.remote_id,reason:j.reason,attempts:j.attempts,revision:Number(j.revision),permalink:j.permalink,verified_published_at:j.verified_published_at,updated_at:j.updated_at};}
async function audit(tx:any,id:string,state:string,reason:string){await tx`INSERT INTO fanpage_publish_v45.events(job_id,state,reason) VALUES(${id}::uuid,${state},${reason})`;}
async function owner(tx:any,uid:string){const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${uid}::uuid`;if(m?.role!=="owner"||m.is_active!==true)throw Error("FORBIDDEN");}
async function config(tx:any){const [s]=await tx`SELECT * FROM fanpage_publish_v45.settings WHERE singleton FOR UPDATE`;if(!s)throw Error("UNAVAILABLE");return s;}
async function account(tx:any){const a=await tx`SELECT external_page_id,connection_status,granted_scopes,page_tasks,token_vault_id,updated_at FROM fanpage.publishing_accounts WHERE platform='facebook' AND external_page_id=${PAGE} AND connection_status='connected' AND token_vault_id IS NOT NULL`;return a.length===1?a[0]:null;}
async function secretAccount(){return sql().begin(async(tx:any)=>{const a=await account(tx);if(!a||!a.granted_scopes?.includes("pages_manage_posts")||!a.granted_scopes?.includes("pages_read_engagement")||!a.page_tasks?.some((x:string)=>["CREATE_CONTENT","MANAGE"].includes(x)))throw Error("META_PERMISSION");const [v]=await tx`SELECT fanpage.vault_get(${a.token_vault_id}::uuid) AS token`;if(!v?.token)throw Error("META_PERMISSION");return {a,token:v.token};});}
async function digest(b:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");}
function mime(b:Uint8Array){if(b.length<16)return "";const s=(i:number,n:number)=>String.fromCharCode(...b.slice(i,i+n));if(b[0]===137&&s(1,3)==="PNG"&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10)return "image/png";if(b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217)return "image/jpeg";if(s(0,4)==="RIFF"&&s(8,4)==="WEBP")return "image/webp";return "";}
async function prepare(job:any){
 const data=await sql().begin(async(tx:any)=>{
  const [row]=await tx`SELECT i.*,fanpage_publish_v45.snapshot(i)=j.snapshot AS unchanged FROM fanpage.content_items i JOIN fanpage_publish_v45.jobs j ON j.content_id=i.id WHERE j.id=${job.id}::uuid AND j.provider='meta' AND NOT EXISTS (SELECT 1 FROM fanpage_publish_v45.metricool_handoffs h WHERE h.content_id=i.id AND h.released_at IS NULL)`;
  if(!row?.unchanged||row.status!=="approved")throw Error("STALE");
  const [ap]=await tx`SELECT action,reviewer_id,note FROM fanpage.approval_events WHERE content_id=${row.id}::uuid ORDER BY created_at DESC,id DESC LIMIT 1`;
  if(ap?.action!=="approved"||ap.reviewer_id!==row.approved_by)throw Error("NOT_APPROVED");
  await owner(tx,row.approved_by);
  const a=await account(tx);const item={...row,updated_at:iso(row.updated_at),scheduled_at:iso(row.scheduled_at)};
  const check=preflight({item,account:a,now:Date.now(),expectedVersion:item.updated_at,approvalEvent:ap,confirm:true,live:true,internal:internalJob(job),phase:"dispatch"});
  if(!check.ok||check.assets.length>4)throw Error(check.errors[0]||"INVALID_IMAGES");

   if(effectiveCompliance(row.metadata)==="WARNING"&&!validWarningApprovalNote(ap.note))throw Error("ACK_REQUIRED");
  const sizes=[];for(const asset of check.assets){const [o]=await tx`SELECT metadata->>'size' AS bytes FROM storage.objects WHERE bucket_id=${asset.bucket} AND name=${asset.path}`;sizes.push({asset,size:Number(o?.bytes||0)});}
  return {row,check,sizes,account:a};
 });
 if(!SERVICE||!URL_BASE)throw Error("STORAGE_UNVERIFIED");
 const store=createClient(URL_BASE,SERVICE,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(u,opts)=>fetch(u,{...opts,signal:AbortSignal.timeout(10000)})}}).storage;
 const photos=[];for(const {asset,size} of data.sizes){if(!Number.isSafeInteger(size)||size<16||size>8388608)throw Error("INVALID_IMAGES");const r=await store.from(asset.bucket).download(asset.path);if(r.error||!r.data||r.data.size!==size)throw Error("IMAGE_UNVERIFIED");const bytes=new Uint8Array(await r.data.arrayBuffer()),type=mime(bytes);if(!type||await digest(bytes)!==asset.sha256)throw Error("IMAGE_HASH_MISMATCH");photos.push({blob:new Blob([bytes],{type})});}
 return {message:data.row.body,at:data.check.at,photos,account:data.account,uid:data.row.approved_by,internal:internalJob(job)};
}
// Do not advertise an internal queue or reserve a new publication without the DB guard.
async function cutoverReady(tx:any){
 const [r]=await tx`SELECT EXISTS(SELECT 1 FROM pg_catalog.pg_trigger t WHERE t.tgrelid=to_regclass('fanpage.content_items') AND t.tgname='require_internal_reschedule' AND t.tgfoid=to_regprocedure('fanpage_publish_v45.require_internal_reschedule()') AND t.tgenabled IN ('O','A') AND t.tgdeferrable AND t.tginitdeferred AND NOT t.tgisinternal) AS ready`;
 return r?.ready===true;
}
async function reserve(){
 return sql().begin(async(tx:any)=>{
  const cfg=await config(tx);const ready=await cutoverReady(tx);
  await tx`UPDATE fanpage_publish_v45.settings SET last_tick=now(),last_tick_result='running' WHERE singleton`;
  // An interrupted reserve has made no provider write. Sending/cancelling is ambiguous.
  const expired=await tx`UPDATE fanpage_publish_v45.jobs SET state=CASE WHEN state='reserved' THEN 'blocked' ELSE 'uncertain' END,reason=CASE WHEN reason LIKE 'INTERNAL_%' THEN 'INTERNAL_WORKER_INTERRUPTED' ELSE 'WORKER_INTERRUPTED' END,revision=revision+1,updated_at=now(),next_check_at=now() WHERE provider='meta' AND state IN ('reserved','sending','canceling') AND updated_at<now()-interval '5 minutes' RETURNING id,state`;
  for(const r of expired)await audit(tx,r.id,r.state,"WORKER_INTERRUPTED");
  if((await tx`SELECT id FROM fanpage_publish_v45.jobs WHERE provider='meta' AND state IN ('reserved','sending','canceling') LIMIT 1`).length)return null;
  const rows=await tx`SELECT * FROM fanpage_publish_v45.jobs WHERE provider='meta' AND ((state='queued' AND ${cfg.auto_enabled&&ready}::boolean AND (reason IS DISTINCT FROM 'INTERNAL_QUEUE' OR next_check_at<=now())) OR (state IN ('scheduled','uncertain','cancel_requested') AND next_check_at<=now())) ORDER BY CASE state WHEN 'cancel_requested' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END,next_check_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED`;
  const j=rows[0];if(!j)return null;
  if(j.state==="queued"||j.state==="cancel_requested"){const state=j.state==="queued"?"reserved":"canceling";const [r]=await tx`UPDATE fanpage_publish_v45.jobs SET state=${state},revision=revision+1,updated_at=now() WHERE id=${j.id}::uuid AND provider='meta' RETURNING *`;await audit(tx,j.id,state,"WORKER_RESERVED");return r;}
  // Only one reader per time interval; reads are safe to repeat.
  const [r]=await tx`UPDATE fanpage_publish_v45.jobs SET next_check_at=now()+interval '5 minutes',revision=revision+1 WHERE id=${j.id}::uuid AND provider='meta' RETURNING *`;return r;
 });
}
async function transition(j:any,state:string,reason:string,remote:any=null){
 return sql().begin(async(tx:any)=>{
  // consistent lock order: content then job; no mutation to an unrelated post.
  const [content]=await tx`SELECT * FROM fanpage.content_items WHERE id=${j.content_id}::uuid FOR UPDATE`;
  const [cur]=await tx`SELECT * FROM fanpage_publish_v45.jobs WHERE id=${j.id}::uuid AND provider='meta' FOR UPDATE`;
  if(!content||!cur||Number(cur.revision)!==Number(j.revision)||cur.state!==j.state)return false;
  if(["scheduled","published"].includes(state)&&!remote?.id)throw Error("REMOTE_UNVERIFIED");
  const id=remote?.id||cur.remote_id;
  if(internalJob(cur)&&!reason.startsWith("INTERNAL_"))reason="INTERNAL_"+reason;
  await tx`UPDATE fanpage_publish_v45.jobs SET state=${state},reason=${reason},remote_id=${id},permalink=coalesce(${remote?.permalink||null},permalink),verified_published_at=coalesce(${remote?.published_at||null}::timestamptz,verified_published_at),revision=revision+1,updated_at=now(),next_check_at=now()+interval '5 minutes' WHERE id=${j.id}::uuid AND provider='meta'`;
  if(state==="scheduled"&&content.status==="approved")await tx`UPDATE fanpage.content_items SET status='scheduled',updated_at=now() WHERE id=${content.id}::uuid`;
  if(state==="published"&&["approved","scheduled"].includes(content.status))await tx`UPDATE fanpage.content_items SET status='published',published_at=${remote.published_at}::timestamptz,updated_at=now() WHERE id=${content.id}::uuid`;
  if(state==="cancelled"&&content.status==="scheduled"){await tx`UPDATE fanpage.content_items SET status='approved',updated_at=now() WHERE id=${content.id}::uuid`;}
  await audit(tx,j.id,state,reason);return true;
 });
}
async function send(j:any){
 // Never create a new remote schedule from an old queued job. Preserve IDs and audit; unknown results are reconciled, never replayed.
 if(j.reason!==INTERNAL_REASON){const state=j.remote_id||Number(j.attempts)>0||j.photo_ids?.length?"uncertain":"blocked";await transition(j,state,"LEGACY_QUEUE_REVIEW_ONLY");return state;}
 let context:any,sa:any,provider:any;
 try{context=await prepare(j);sa=await secretAccount();if(iso(sa.a.updated_at)!==iso(context.account.updated_at))throw Error("STALE_ACCOUNT");provider=createProvider({page:PAGE,token:sa.token,version:VERSION,environment:"production",writeEnabled:true});const check=await provider.preflight(context);if(check.state!=="clear")throw Error("META_COLLISION_OR_UNVERIFIED");}
 catch(e){await transition(j,"blocked",e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:"PRECHECK_FAILED");return "blocked";}
 const ready=await sql().begin(async(tx:any)=>{
  const cfg=await config(tx);if(!cfg.auto_enabled)return false;
  const [c]=await tx`SELECT i.id,i.status,fanpage_publish_v45.snapshot(i)=j.snapshot AS unchanged FROM fanpage.content_items i JOIN fanpage_publish_v45.jobs j ON j.content_id=i.id WHERE j.id=${j.id}::uuid AND j.provider='meta' AND NOT EXISTS (SELECT 1 FROM fanpage_publish_v45.metricool_handoffs h WHERE h.content_id=i.id AND h.released_at IS NULL) FOR UPDATE OF i`;
  if(!c?.unchanged||c.status!=="approved")return false;
  const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${context.uid}::uuid`;if(m?.role!=="owner"||!m.is_active)return false;
  const a=await account(tx);if(!a||iso(a.updated_at)!==iso(sa.a.updated_at)||(context.internal?!scheduleWindow(context.at,Date.now(),"dispatch"):context.at-Math.floor(Date.now()/1000)<720))return false;
  const [r]=await tx`UPDATE fanpage_publish_v45.jobs SET state='sending',attempts=1,revision=revision+1,updated_at=now() WHERE id=${j.id}::uuid AND provider='meta' AND state='reserved' AND revision=${j.revision} AND attempts=0 RETURNING *`;if(!r)return false;await audit(tx,j.id,"sending","WRITE_RESERVED");return r;
 });
 if(!ready){await transition(j,"blocked","STOPPED_OR_STALE");return "blocked";}
 const stage=async(s:any)=>{
  // Persist provider IDs immediately; never overwrite known IDs with null.
  const result=await sql().begin(async(tx:any)=>{
   const [r]=await tx`UPDATE fanpage_publish_v45.jobs SET remote_id=coalesce(${s.remote_id||null},remote_id),photo_ids=CASE WHEN ${Array.isArray(s.photo_ids)}::boolean THEN ${tx.json(s.photo_ids||[])} ELSE photo_ids END,updated_at=now() WHERE id=${ready.id}::uuid AND provider='meta' AND state='sending' AND revision=${ready.revision} RETURNING id`;if(!r)throw Error("STALE");return r;
  });
 };
 try{const r=await provider.schedule(context,stage);if((r.state===(context.internal?"published":"scheduled"))&&r.id&&await transition(ready,r.state,"META_VERIFIED",r))return r.state;await transition(ready,"uncertain","META_WRITE_UNCERTAIN",r.id?{id:r.id}:null);return "uncertain";}
 catch{await transition(ready,"uncertain","WRITE_OR_COMMIT_UNCERTAIN");return "uncertain";}
}
async function reconcile(j:any){
 try{const sa=await secretAccount(),provider=createProvider({page:PAGE,token:sa.token,version:VERSION,environment:"production",writeEnabled:j.state==="canceling"});const job={remote_id:j.remote_id,message:j.snapshot.body,at:Math.floor(Date.parse(j.snapshot.scheduled_at)/1000),photo_ids:j.photo_ids,internal:internalJob(j)};
 let r=j.remote_id?await provider.lookup(job):await provider.recover(job);
 if(j.state==="canceling"&&r.state==="scheduled"&&r.id===j.remote_id)r=await provider.cancel(job);
 if(["scheduled","published","cancelled"].includes(r.state)&&r.id){await transition(j,r.state,"META_VERIFIED",r);return r.state;}
 await transition(j,"uncertain","META_UNVERIFIED");return "uncertain";
 }catch{await transition(j,"uncertain","META_READ_OR_CANCEL_UNCERTAIN");return "uncertain";}
}
async function tick(){
 const started=Date.now(), results=[];
 try{const b=await bufferTick();if(b&&b.state!=='idle')results.push(b.state)}catch{results.push('buffer_error')}
 for(let i=0;i<4&&Date.now()-started<20000;i++){
  const j=await reserve();
  if(!j)break;
  results.push(j.state==="reserved"?await send(j):await reconcile(j));
 }
 const result=results.find(state=>state==="uncertain")??results.find(state=>state==="blocked")??results.at(-1)??"idle";
 await sql()`UPDATE fanpage_publish_v45.settings SET last_tick=now(),last_tick_result=${result} WHERE singleton`;
 return result;
}
const errs:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner được thực hiện."],INVALID:[400,"Yêu cầu không hợp lệ."],STALE:[409,"Bài đã thay đổi, hãy tải lại."],NOT_PENDING:[409,"Bài không còn chờ duyệt."],ACK_REQUIRED:[400,"Cảnh báo cần xác nhận và ghi lý do tối thiểu 10 ký tự."],COMPLIANCE_BLOCKED:[409,"Cần kết quả tuân thủ hợp lệ trước khi đặt lịch."],DISABLED:[409,"Chưa bật tự động xuất bản."],NOT_FOUND:[404,"Không tìm thấy giao dịch."],LOCKED:[409,"Giao dịch đang được bảo vệ."],SCHEDULE_WINDOW:[409,"Giờ đăng phải từ hiện tại đến tối đa 75 ngày; tác vụ quá giờ cần kiểm tra lại."],INVALID_IMAGES:[409,"Cần 1–4 ảnh hợp lệ."],META_PERMISSION:[409,"Cần kiểm tra quyền Meta."]};
errs.BUFFER_WINDOW=[409,"Vui lòng chọn giờ đăng Buffer cách hiện tại ít nhất 21 phút."];
errs.METRICOOL_HANDOFF_ACTIVE=[409,"Bài đã được giữ cho Metricool. Hãy đối soát trước khi thu hồi duyệt hoặc đổi kênh."];
errs.META_JOB_ACTIVE=[409,"Bài còn giao dịch Meta chưa được xác nhận hủy."];
errs.METRICOOL_SCHEDULE_EXPIRED=[409,"Giờ đăng đã qua hoặc chưa hợp lệ. Hãy kiểm tra lịch trước khi chuyển."];
errs.LEGACY_HANDOFF_CLOSED=[409,"Không tạo lượt chuyển lịch cũ mới. Hãy đối soát lịch hiện hữu."];
errs.CUTOVER_BLOCKED=[409,"Chưa có chốt chặn cơ sở dữ liệu cho Scheduler nội bộ. Không tạo tác vụ đăng mới."];
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(req.method==="OPTIONS")return origin===ORIGIN?new Response(null,{status:204,headers:cors}):reply(403,{error:"Tên miền không được phép"});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 try{
 const raw=await req.text();if(raw.length>12000)return reply(413,{error:"Yêu cầu quá lớn"});let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
 if(["tick","probe"].includes(b?.action)){
  const sig=req.headers.get("x-publish-signature")||"";
  if(origin||!UUID.test(b.nonce||"")||!Number.isSafeInteger(b.ts)||Math.abs(Math.floor(Date.now()/1000)-b.ts)>120||!(/^[0-9a-f]{64}$/.test(sig)))return reply(403,{error:"Forbidden"});
  const valid=await sql().begin(async(tx:any)=>{
   const msg=b.action+":"+b.ts+":"+b.nonce;
   const [v]=await tx`SELECT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='fanpage_publish_v45_worker' AND encode(extensions.hmac(${msg},decrypted_secret,'sha256'),'hex')=${sig}) AS valid`;
   if(v?.valid!==true)return false;
   await tx`DELETE FROM fanpage_publish_v45.worker_nonces WHERE expires_at<now()`;
   const [n]=await tx`INSERT INTO fanpage_publish_v45.worker_nonces(nonce,expires_at) VALUES(${b.nonce}::uuid,now()+interval '5 minutes') ON CONFLICT DO NOTHING RETURNING nonce`;return !!n;
  });
  if(!valid)return reply(403,{error:"Forbidden"});
  if(b.action==="probe"){const sa=await secretAccount(),provider=createProvider({page:PAGE,token:sa.token,version:VERSION,environment:"production",writeEnabled:false});const result=await provider.preflight({message:"QA-read-only-"+crypto.randomUUID(),at:Math.floor(Date.now()/1000)+86400});return reply(200,{result:result.state,read_only:true});}
  return reply(200,{result:await tick()});
 }
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ dành cho Production"});
 const az=req.headers.get("authorization")||"";if(!/^Bearer\s+\S+$/i.test(az)||!URL_BASE||!KEY)return reply(401,{error:"Cần đăng nhập"});
 const auth=await fetch(URL_BASE+"/auth/v1/user",{headers:{apikey:KEY,authorization:az},signal:AbortSignal.timeout(7500)});if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ"});const u=await auth.json();if(!UUID.test(u?.id||""))return reply(401,{error:"Phiên không hợp lệ"});
 const uid=u.id;
 const result=await sql().begin(async(tx:any)=>{
  await owner(tx,uid);
  if(b.action==="status"){
   const [cfg]=await tx`SELECT auto_enabled,last_tick,last_tick_result FROM fanpage_publish_v45.settings WHERE singleton`;
   if(b.content_id!==undefined&&!UUID.test(b.content_id||""))throw Error("INVALID");
   const rows=b.content_id?await tx`SELECT * FROM fanpage_publish_v45.jobs WHERE content_id=${b.content_id}::uuid ORDER BY created_at DESC LIMIT 50`:await tx`SELECT * FROM fanpage_publish_v45.jobs ORDER BY created_at DESC LIMIT 50`;
   const unqueued=await tx`SELECT i.id,i.title,i.scheduled_at,i.updated_at,i.status FROM fanpage.content_items i WHERE i.status='approved' AND i.platform='facebook' AND i.content_type='post' AND i.scheduled_at IS NOT NULL AND (${b.content_id??null}::uuid IS NULL OR i.id=${b.content_id??null}::uuid) AND NOT EXISTS(SELECT 1 FROM fanpage_publish_v45.jobs j WHERE j.content_id=i.id) AND NOT EXISTS(SELECT 1 FROM fanpage_publish_v45.metricool_handoffs h WHERE h.content_id=i.id AND h.released_at IS NULL) ORDER BY i.scheduled_at ASC LIMIT 200`;
   const [handoff]=b.content_id?await tx`SELECT id,claimed_at FROM fanpage_publish_v45.metricool_handoffs WHERE content_id=${b.content_id}::uuid AND released_at IS NULL`:[];
   return {scheduler_mode:(await cutoverReady(tx))?"internal_v1":"internal_blocked",active_provider:(await bufferEnabled(tx))?"buffer":"meta",settings:cfg,items:rows.map(publicJob),unqueued,metricool_handoff:handoff??null};
  }
  // Existing handoff metadata remains readable via status. No new legacy claims.
  if(b.action==="claim_metricool_handoff")throw Error("LEGACY_HANDOFF_CLOSED");
  if(b.action==="set_enabled"){
   if(b.confirm!==true||typeof b.enabled!=="boolean")throw Error("INVALID");await config(tx);
   if(b.enabled&&!(await cutoverReady(tx)))throw Error("CUTOVER_BLOCKED");
   await tx`UPDATE fanpage_publish_v45.settings SET auto_enabled=${b.enabled},enabled_at=CASE WHEN ${b.enabled} THEN now() ELSE enabled_at END,enabled_by=${uid}::uuid WHERE singleton`;
   if(!b.enabled){const rows=await tx`UPDATE fanpage_publish_v45.jobs SET state='blocked',reason='OWNER_STOP',revision=revision+1,updated_at=now() WHERE provider IN ('meta','buffer') AND state='queued' RETURNING id`;for(const r of rows)await audit(tx,r.id,"blocked","OWNER_STOP");}return {enabled:b.enabled};
  }
  if(["reschedule_queue","approve_queue","queue_approved"].includes(b.action)){
   if(b.expected_scheduler_mode!=="internal_v1")throw Error("INVALID");
   if(!(await cutoverReady(tx)))throw Error("CUTOVER_BLOCKED");
  }
  if(b.action==="reschedule_queue"){
   if(b.confirm!==true||!UUID.test(b.id||"")||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at))||typeof b.scheduled_at!=="string")throw Error("INVALID");
   const cfg=await config(tx);if(!cfg.auto_enabled)throw Error("DISABLED");
   const route=await bufferEnabled(tx)?"buffer":"meta";
   const [i]=await tx`SELECT *,date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS version_ok FROM fanpage.content_items WHERE id=${b.id}::uuid FOR UPDATE`;
   if(!i||i.status!=="approved")throw Error("NOT_PENDING");if(!i.version_ok)throw Error("STALE");
   const [h]=await tx`SELECT id FROM fanpage_publish_v45.metricool_handoffs WHERE content_id=${i.id}::uuid AND released_at IS NULL`;if(h)throw Error("METRICOOL_HANDOFF_ACTIVE");
   const [ap]=await tx`SELECT id,action,reviewer_id,note FROM fanpage.approval_events WHERE content_id=${i.id}::uuid ORDER BY created_at DESC,id DESC LIMIT 1`;if(ap?.action!=="approved"||ap.reviewer_id!==i.approved_by)throw Error("NOT_APPROVED");await owner(tx,i.approved_by);
   const jobs=await tx`SELECT * FROM fanpage_publish_v45.jobs WHERE content_id=${i.id}::uuid ORDER BY created_at DESC FOR UPDATE`;if(jobs.length>1||jobs.some((row:any)=>row.provider!==route))throw Error("LOCKED");const j=jobs[0],change=queueChange(j);if(change==="blocked"||(j&&j.approval_id!==ap.id))throw Error("LOCKED");
   const at=Date.parse(b.scheduled_at);if(!scheduleWindow(Math.floor(at/1000),Date.now()))throw Error("SCHEDULE_WINDOW");
   const a=await account(tx),proposed={...i,scheduled_at:new Date(at).toISOString(),updated_at:iso(i.updated_at)};
   const check=preflight({route,item:proposed,account:a,now:Date.now(),expectedVersion:proposed.updated_at,approvalEvent:ap,confirm:true,live:true,internal:true});if(route==="buffer"&&Date.parse(proposed.scheduled_at)<Date.now()+21*60000)throw Error("BUFFER_WINDOW");if(!check.ok||check.assets.length>4)throw Error(check.errors[0]||"INVALID_IMAGES");
    if(effectiveCompliance(i.metadata)==="WARNING"&&!validWarningApprovalNote(ap.note))throw Error("ACK_REQUIRED");
   // Update the job snapshot first within the same locked transaction, preserving the content guard.
   let saved:any;
   if(change==="update"){[saved]=await tx`UPDATE fanpage_publish_v45.jobs j SET snapshot=fanpage_publish_v45.snapshot(i)||jsonb_build_object('scheduled_at',${proposed.scheduled_at}::timestamptz),next_check_at=${proposed.scheduled_at}::timestamptz,revision=j.revision+1,updated_at=now() FROM fanpage.content_items i WHERE i.id=j.content_id AND j.id=${j.id}::uuid AND j.provider=${route} AND j.state='queued' AND j.attempts=0 AND j.snapshot=fanpage_publish_v45.snapshot(i) RETURNING j.*`;if(!saved)throw Error("STALE");}
   const [updated]=await tx`UPDATE fanpage.content_items SET scheduled_at=${proposed.scheduled_at}::timestamptz,updated_at=now(),updated_by=${uid}::uuid WHERE id=${i.id}::uuid RETURNING *`;
   if(change==="create"){[saved]=await tx`INSERT INTO fanpage_publish_v45.jobs(provider,content_id,approval_id,snapshot,reason,next_check_at) SELECT ${route},id,${ap.id}::uuid,fanpage_publish_v45.snapshot(i),${INTERNAL_REASON},scheduled_at FROM fanpage.content_items i WHERE id=${i.id}::uuid RETURNING *`;}
   const [proof]=await tx`SELECT j.snapshot=fanpage_publish_v45.snapshot(i) AND j.next_check_at=i.scheduled_at AS valid FROM fanpage_publish_v45.jobs j JOIN fanpage.content_items i ON i.id=j.content_id WHERE j.id=${saved.id}::uuid`;if(proof?.valid!==true)throw Error("STALE");
   await audit(tx,saved.id,"queued","INTERNAL_RESCHEDULED");return {item:updated,job:publicJob(saved)};
  }
  if(b.action==="approve_queue"||b.action==="queue_approved"){
   const recovery=b.action==="queue_approved";
   if(b.confirm!==true||!UUID.test(b.id||"")||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at))||typeof b.note!=="string"||b.note.length>1000)throw Error("INVALID");
   const cfg=await config(tx);if(!cfg.auto_enabled)throw Error("DISABLED");
   const route=await bufferEnabled(tx)?"buffer":"meta";
   const [i]=await tx`SELECT *,date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS version_ok FROM fanpage.content_items WHERE id=${b.id}::uuid FOR UPDATE`;if(!i)throw Error("NOT_FOUND");if(i.status!==(recovery?"approved":"pending_approval"))throw Error("NOT_PENDING");if(!i.version_ok)throw Error("STALE");
   const [handoff]=await tx`SELECT id FROM fanpage_publish_v45.metricool_handoffs WHERE content_id=${i.id}::uuid AND released_at IS NULL`;
   if(handoff)throw Error("METRICOOL_HANDOFF_ACTIVE");
   if(recovery){const [previous]=await tx`SELECT id FROM fanpage_publish_v45.jobs WHERE content_id=${i.id}::uuid LIMIT 1`;if(previous)throw Error("LOCKED");const [ap]=await tx`SELECT action,reviewer_id FROM fanpage.approval_events WHERE content_id=${i.id}::uuid ORDER BY created_at DESC,id DESC LIMIT 1`;if(ap?.action!=="approved"||ap.reviewer_id!==i.approved_by)throw Error("NOT_PENDING");}
   const level=effectiveCompliance(i.metadata),decision=ownerApprovalPolicy(level,b.acknowledge_override);if(level==="FAIL"||level==="NONE")throw Error("COMPLIANCE_BLOCKED");
   if(!decision.allowed||(decision.override&&b.note.trim().length<10))throw Error("ACK_REQUIRED");
   const requestedAt=b.publish_now===true?new Date(Date.now()+1000).toISOString():b.scheduled_at??iso(i.scheduled_at);if(typeof requestedAt!=="string"||!scheduleWindow(Math.floor(Date.parse(requestedAt)/1000),Date.now()))throw Error("SCHEDULE_WINDOW");
   const a=await account(tx);
   const proposed={...i,status:"approved",approved_at:new Date().toISOString(),approved_by:uid,updated_at:iso(i.updated_at),scheduled_at:requestedAt};
   const check=preflight({route,item:proposed,account:a,now:Date.now(),expectedVersion:proposed.updated_at,approvalEvent:{action:"approved"},confirm:true,live:true,internal:true});if(route==="buffer"&&Date.parse(proposed.scheduled_at)<Date.now()+21*60000)throw Error("BUFFER_WINDOW");if(!check.ok||check.assets.length>4)throw Error(check.errors[0]||"INVALID_IMAGES");
   const note=(decision.override?"[OWNER_OVERRIDE "+decision.level+"] ":"")+(recovery?"[OWNER_RECONFIRMED_QUEUE] ":"")+b.note.trim();
   const [updated]=await tx`UPDATE fanpage.content_items SET status='approved',approved_by=${uid}::uuid,approved_at=now(),scheduled_at=${requestedAt}::timestamptz,updated_by=${uid}::uuid,updated_at=now() WHERE id=${i.id}::uuid RETURNING *`;
   const [ap]=await tx`INSERT INTO fanpage.approval_events(content_id,action,reviewer_id,note) VALUES(${i.id}::uuid,'approved',${uid}::uuid,${note}) RETURNING id`;
   const [j]=await tx`INSERT INTO fanpage_publish_v45.jobs(provider,content_id,approval_id,snapshot,reason,next_check_at) SELECT ${route},id,${ap.id}::uuid,fanpage_publish_v45.snapshot(i),${INTERNAL_REASON},scheduled_at FROM fanpage.content_items i WHERE id=${i.id}::uuid RETURNING *`;await audit(tx,j.id,"queued","INTERNAL_APPROVED_AND_QUEUED");return {item:updated,job:publicJob(j)};
  }
  if(!UUID.test(b.id||""))throw Error("INVALID");
  if(b.action==="history"){const rows=await tx`SELECT state,reason,created_at FROM fanpage_publish_v45.events WHERE job_id=${b.id}::uuid ORDER BY id DESC LIMIT 30`;return {items:rows};}
  if(b.confirm!==true||!Number.isSafeInteger(b.revision))throw Error("INVALID");
  const [j]=await tx`SELECT * FROM fanpage_publish_v45.jobs WHERE id=${b.id}::uuid FOR UPDATE`;if(!j)throw Error("NOT_FOUND");if(Number(j.revision)!==b.revision)throw Error("STALE");
  if(b.action==="cancel"&&["queued","scheduled"].includes(j.state)){
   const state=j.state==="queued"?"cancelled":"cancel_requested";if(state==="cancel_requested"&&(!j.remote_id||Date.parse(j.snapshot.scheduled_at)-Date.now()<900000))throw Error("LOCKED");
   const [r]=await tx`UPDATE fanpage_publish_v45.jobs SET state=${state},reason='OWNER_CANCEL',revision=revision+1,updated_at=now(),next_check_at=now() WHERE id=${j.id}::uuid AND provider=${j.provider} RETURNING *`;await audit(tx,j.id,state,"OWNER_CANCEL");return {job:publicJob(r)};
  }
  if(b.action==="sync"&&["scheduled","uncertain"].includes(j.state)){await tx`UPDATE fanpage_publish_v45.jobs SET next_check_at=now() WHERE id=${j.id}::uuid AND provider=${j.provider}`;return {queued:true};}
  throw Error("LOCKED");
 });return reply(200,result);
 }catch(e){const k=e instanceof Error?e.message:"";const x=errs[k];if(x)return reply(x[0],{error:x[1],code:k});console.error("publish-v45",e instanceof Error?e.name:"unknown");return reply(503,{error:"Chưa xử lý được. Không tự gửi lại yêu cầu xuất bản."});}
});
