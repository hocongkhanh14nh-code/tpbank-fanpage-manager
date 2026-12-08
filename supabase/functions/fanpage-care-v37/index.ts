import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {classify,scanPost,validSource,transition} from "./policy.js";
import {verificationToken} from "./signature.js";
import {approvalRevokeGuard,remoteMatch} from "./owner-revoke-policy.js";
const ALLOWED_ORIGINS = new Set(["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const database=Deno.env.get("SUPABASE_DB_URL")||"";
const graphVersion=Deno.env.get("META_GRAPH_VERSION")||"v26.0";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
let db:any;
function sql(){if(!database)throw Error("UNAVAILABLE");return db??=postgres(database,{ssl:"require",prepare:false,max:2,connect_timeout:10,idle_timeout:20});}
const errors:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner được sử dụng chức năng này."],INVALID:[400,"Thông tin không hợp lệ."],NOT_FOUND:[404,"Không tìm thấy bản ghi."],STALE:[409,"Dữ liệu đã thay đổi. Tải lại trước khi thao tác."],LOCKED:[409,"Trạng thái bài không cho phép thao tác."],META_UNVERIFIED:[409,"Chưa xác minh được lịch đăng trên Facebook. Không thay đổi trạng thái bài."],META_SCHEDULED:[409,"Facebook đang có bài hẹn giờ hoặc chưa xác định được liên kết bài. Hãy hủy lịch đúng bài trên Meta Business Suite và kiểm tra lại. PWA chưa thay đổi bài."],META_LINKED:[409,"Bài có dấu hiệu đã được hẹn giờ bên ngoài. Cần đối soát mã bài Meta trước khi hủy."],METRICOOL_CHECK_REQUIRED:[409,"Owner cần xác nhận đã đối soát Metricool và các gói chuyển bài chưa sử dụng."],ACTIVE_JOB:[409,"Bài còn giao dịch Meta đang hoạt động hoặc chưa xác minh hủy. Hủy đúng lịch của bài này trước."],ACTION_NOT_ALLOWED:[403,"Thao tác không được phép."],UNAVAILABLE:[503,"Backend chưa sẵn sàng."]};
function object(v:any){for(let i=0;i<2&&typeof v==="string";i++){try{v=JSON.parse(v)}catch{return {}}}return v&&typeof v==="object"&&!Array.isArray(v)?v:{}}
const careScopes=["pages_messaging","pages_manage_metadata","pages_manage_engagement","pages_read_engagement","pages_read_user_content"];
async function account(tx:any){
 const rows=await tx`SELECT external_page_id,token_vault_id,connection_status,granted_scopes,page_tasks FROM fanpage.publishing_accounts WHERE platform='facebook' AND connection_status='connected' AND token_vault_id IS NOT NULL`;
 return rows.length===1?rows[0]:null;
}
async function checkSchedule(tx:any){
 const acc=await account(tx);
 if(!acc||!/^[0-9]+$/.test(acc.external_page_id)||!/^v\d+\.\d+$/.test(graphVersion))throw Error("META_UNVERIFIED");
 const [v]=await tx`SELECT fanpage.vault_get(${acc.token_vault_id}::uuid) AS token`;
 if(!v?.token)throw Error("META_UNVERIFIED");
 // No deletion or publishing from this Preview. Require an empty, fully read scheduled_posts edge.
 // Never assume local scheduled_at means that a remote post does or does not exist.
 const u=new URL("https://graph.facebook.com/"+graphVersion+"/"+acc.external_page_id+"/scheduled_posts");
 u.searchParams.set("fields","id,is_published,scheduled_publish_time");u.searchParams.set("limit","1");
 try{
 const r=await fetch(u,{headers:{Authorization:"Bearer "+v.token},signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error("META_UNVERIFIED");
 const d=await r.json();
 if(!Array.isArray(d?.data)||d.error)throw Error("META_UNVERIFIED");
 if(d.data.length||d.paging?.next)throw Error("META_SCHEDULED");
 return "meta_scheduled_posts_empty";
 }catch(e){if(e instanceof Error&&e.message==="META_SCHEDULED")throw e;throw Error("META_UNVERIFIED")}
}
// Revoke only the selected approval; unrelated scheduled posts do not block it.
async function checkApprovalRevocation(tx:any,item:any,externalChecked:boolean){
 const jobs=await tx`SELECT state,remote_id FROM fanpage_publish_v45.jobs WHERE content_id=${item.id}::uuid FOR UPDATE`;
 const gate=approvalRevokeGuard(item,jobs,externalChecked);if(gate)throw Error(gate);
 const acc=await account(tx);
 if(!acc||!/^[0-9]+$/.test(acc.external_page_id)||!/^v\d+\.\d+$/.test(graphVersion))throw Error("META_UNVERIFIED");
 const [v]=await tx`SELECT fanpage.vault_get(${acc.token_vault_id}::uuid) AS token`;if(!v?.token)throw Error("META_UNVERIFIED");
 // Only fixed Graph host and edge names. Cursor pagination is bounded and fails closed.
 for(const edge of ["scheduled_posts","published_posts"]){
  let after="";
  for(let page=0;page<5;page++){
   const u=new URL("https://graph.facebook.com/"+graphVersion+"/"+acc.external_page_id+"/"+edge);
   u.searchParams.set("fields","id,message,is_published,scheduled_publish_time,created_time");u.searchParams.set("limit","100");
   if(edge==="published_posts")u.searchParams.set("since",String(Math.floor(Date.parse(item.approved_at)/1000)));
   if(after)u.searchParams.set("after",after);
   let d:any;try{const r=await fetch(u,{headers:{Authorization:"Bearer "+v.token},signal:AbortSignal.timeout(6500)});if(!r.ok)throw Error("META_UNVERIFIED");d=await r.json();}catch{throw Error("META_UNVERIFIED")}
   if(!Array.isArray(d?.data)||d.error)throw Error("META_UNVERIFIED");
   for(const row of d.data){const hit=remoteMatch(item,row,jobs,edge);if(hit==="match")throw Error("META_SCHEDULED");if(hit==="unknown")throw Error("META_UNVERIFIED");}
   if(!d.paging?.next)break;
   const cursor=d.paging?.cursors?.after;if(typeof cursor!=="string"||!cursor||cursor===after||page===4)throw Error("META_UNVERIFIED");after=cursor;
  }
 }
 return "meta_item_no_match_metricool_owner_attested";
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!ALLOWED_ORIGINS.has(origin))return reply(403,{error:"Tên miền không được phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key)return reply(401,{error:"Cần đăng nhập."});
 try{
 const raw=await req.text();if(raw.length>20000)return reply(413,{error:"Yêu cầu quá lớn."});
 let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
 if(!b||typeof b!=="object"||Array.isArray(b))throw Error("INVALID");
 if(!["care_status","start_care_oauth","webhook_setup","webhook_history","schedule_diagnostics","knowledge_list","knowledge_save","knowledge_revoke","care_test","care_history","lifecycle_history","cancel_approval","cancel_schedule","archive_post","restore_post"].includes(b.action))throw Error("ACTION_NOT_ALLOWED");
 const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
 if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
 const user=await auth.json();if(typeof user.id!=="string"||!uuid.test(user.id))return reply(401,{error:"Phiên không hợp lệ."});
 const result=await sql().begin(async(tx:any)=>{
 const [owner]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR UPDATE`;
 if(owner?.role!=="owner"||owner.is_active!==true)throw Error("FORBIDDEN");
 if(b.action==="start_care_oauth"){
 if(!Deno.env.get("META_APP_SECRET")||Deno.env.get("META_LOGIN_CONFIG_ID"))throw Error("UNAVAILABLE");
 const appId=Deno.env.get("META_APP_ID")||"1563133192319503";
 if(!/^\d+$/.test(appId)||!/^v\d+\.\d+$/.test(graphVersion))throw Error("UNAVAILABLE");
 const scopes=["pages_show_list","pages_read_engagement","pages_manage_posts","pages_messaging","pages_manage_metadata","pages_manage_engagement","pages_read_user_content"];
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const state=Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 const stateHash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(state))),x=>x.toString(16).padStart(2,"0")).join("");
 await tx`INSERT INTO fanpage.meta_oauth_states(state_hash,user_id,return_origin) VALUES(${stateHash},${user.id}::uuid,${origin})`;
 const params=new URLSearchParams({client_id:appId,redirect_uri:url+"/functions/v1/meta-connect/callback",state,response_type:"code",scope:scopes.join(","),auth_type:"rerequest"});
 return {auth_url:"https://www.facebook.com/"+graphVersion+"/dialog/oauth?"+params,requested_scopes:scopes};
 }
 if(b.action==="webhook_setup"){
 const token=await verificationToken(Deno.env.get("META_APP_SECRET")||"");
 if(!token)throw Error("UNAVAILABLE");
 return {callback_url:url+"/functions/v1/fanpage-webhook-v38",verify_token:token,fields:["messages","feed"],outgoing_enabled:false};
 }
 if(b.action==="webhook_history"){
 return {items:await tx`SELECT channel,category,outcome,received_at FROM fanpage_preview_v37.webhook_receipts WHERE received_at>=now()-interval '7 days' ORDER BY received_at DESC LIMIT 100`};
 }
 if(b.action==="schedule_diagnostics"){
 const acc=await account(tx);
 if(!acc||!/^[0-9]+$/.test(acc.external_page_id)||!/^v\d+\.\d+$/.test(graphVersion))throw Error("META_UNVERIFIED");
 const [v]=await tx`SELECT fanpage.vault_get(${acc.token_vault_id}::uuid) AS token`;
 if(!v?.token)throw Error("META_UNVERIFIED");
 const u=new URL("https://graph.facebook.com/"+graphVersion+"/"+acc.external_page_id+"/scheduled_posts");
 u.searchParams.set("fields","id,is_published,scheduled_publish_time,message");u.searchParams.set("limit","50");
 const r=await fetch(u,{headers:{Authorization:"Bearer "+v.token},signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error("META_UNVERIFIED");
 const d=await r.json();if(!Array.isArray(d?.data)||d.error)throw Error("META_UNVERIFIED");
 return {verified:true,has_more:!!d.paging?.next,items:d.data.slice(0,50).map((x:any)=>({id:String(x.id||""),is_published:x.is_published===true?true:x.is_published===false?false:null,scheduled_publish_time:x.scheduled_publish_time??null,message:typeof x.message==="string"?x.message.slice(0,160):""})),read_only:true};
 }
 if(b.action==="care_status"){
 const acc=await account(tx);const granted=Array.isArray(acc?.granted_scopes)?acc.granted_scopes:[];
 const [stats]=await tx`SELECT count(*)::int AS total,count(*) FILTER(WHERE outcome='template_draft')::int AS template,count(*) FILTER(WHERE outcome='handoff')::int AS handoff FROM fanpage_preview_v37.care_test_events`;
 const [knowledge]=await tx`SELECT count(*)::int AS total,count(*) FILTER(WHERE active AND valid_from<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND valid_until>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::int AS effective FROM fanpage_preview_v37.knowledge`;
 const [verified]=await tx`SELECT verified_at FROM fanpage_preview_v37.webhook_checks WHERE id=true`;
 const [receipts]=await tx`SELECT count(*)::int AS total,count(*) FILTER(WHERE channel='messenger')::int AS messenger,count(*) FILTER(WHERE channel='comment')::int AS comments FROM fanpage_preview_v37.webhook_receipts WHERE received_at>=now()-interval '7 days'`;
 return {connected:!!acc,missing_scopes:careScopes.filter(s=>!granted.includes(s)),webhook_verified:!!verified,webhook_verified_at:verified?.verified_at||null,webhook_receipts:receipts,webhook_configured:!!Deno.env.get("META_APP_SECRET"),groq_key_configured:!!Deno.env.get("GROQ_API_KEY"),auto_reply:false,groq_enabled:false,mode:"preview_receive_only",stats,knowledge};
 }
 if(b.action==="knowledge_list")return {items:await tx`SELECT id,question,answer,source_url,valid_from::text,valid_until::text,active,created_at FROM fanpage_preview_v37.knowledge ORDER BY created_at DESC LIMIT 200`};
 if(b.action==="knowledge_save"){
 const question=typeof b.question==="string"?b.question.trim():"",answer=typeof b.answer==="string"?b.answer.trim():"";
 if(!question||question.length>300||!answer||answer.length>2000||!validSource(b.source_url)||!datePattern.test(b.valid_from)||!datePattern.test(b.valid_until)||b.valid_from>b.valid_until||b.confirm_public!==true)throw Error("INVALID");
 const [item]=await tx`INSERT INTO fanpage_preview_v37.knowledge(question,answer,source_url,valid_from,valid_until,approved_by) VALUES(${question},${answer},${b.source_url},${b.valid_from}::date,${b.valid_until}::date,${user.id}::uuid) RETURNING id`;
 return {item};
 }
 if(b.action==="knowledge_revoke"){
 if(!uuid.test(b.id||"")||b.confirm!==true)throw Error("INVALID");
 const rows=await tx`UPDATE fanpage_preview_v37.knowledge SET active=false WHERE id=${b.id}::uuid RETURNING id`;
 if(!rows.length)throw Error("NOT_FOUND");return {revoked:true};
 }
 if(b.action==="care_test"){
 if(typeof b.text!=="string"||!b.text.trim()||b.text.length>500||!["messenger","comment"].includes(b.channel)||b.synthetic!==true)throw Error("INVALID");
 const entries=await tx`SELECT id,question,answer,source_url,active FROM fanpage_preview_v37.knowledge WHERE active AND valid_from<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND valid_until>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ORDER BY created_at DESC LIMIT 200`;
 const result=classify(b.text,b.channel,entries);
 await tx`INSERT INTO fanpage_preview_v37.care_test_events(category,outcome,channel,knowledge_id,actor_id) VALUES(${result.category},${result.outcome},${b.channel},${result.knowledge_id||null}::uuid,${user.id}::uuid)`;
 return {...result,synthetic:true,sent:false};
 }
 if(b.action==="care_history")return {items:await tx`SELECT category,outcome,channel,created_at FROM fanpage_preview_v37.care_test_events ORDER BY created_at DESC LIMIT 100`};
 if(typeof b.id!=="string"||!uuid.test(b.id))throw Error("INVALID");
 if(b.action==="lifecycle_history")return {items:await tx`SELECT action,reason,previous_status,previous_scheduled_at,meta_check,created_at FROM fanpage_preview_v37.lifecycle_events WHERE content_id=${b.id}::uuid ORDER BY created_at DESC LIMIT 30`};
 if(typeof b.reason!=="string"||b.reason.trim().length<3||b.reason.length>1000||b.confirm!==true||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at)))throw Error("INVALID");
 const [item]=await tx`SELECT *,date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS version_ok FROM fanpage.content_items WHERE id=${b.id}::uuid FOR UPDATE`;
 if(!item)throw Error("NOT_FOUND");if(!item.version_ok)throw Error("STALE");
 const target=transition(item.status,b.action);if(!target)throw Error("LOCKED");
 if(item.published_at)throw Error("LOCKED");
 const m=object(item.metadata);
 if(b.action!=="restore_post"&&/facebook_post_id|external_post_id|meta_post_id|scheduled_post_id|metricool|publication_id|published_post_id/i.test(JSON.stringify(m)))throw Error("META_LINKED");
 if(b.action!=="cancel_approval"){
  const [handoff]=await tx`SELECT id FROM fanpage_publish_v45.metricool_handoffs WHERE content_id=${item.id}::uuid AND released_at IS NULL`;
  if(handoff)throw Error("METRICOOL_CHECK_REQUIRED");
 }
 if(b.action==="cancel_schedule"&&!item.scheduled_at)throw Error("LOCKED");
 const check=b.action==="restore_post"?"restored_to_draft_no_schedule":b.action==="cancel_approval"?await checkApprovalRevocation(tx,item,b.metricool_checked===true):await checkSchedule(tx);
 if(b.action==="cancel_approval"){
  await tx`UPDATE fanpage_publish_v45.metricool_handoffs SET released_at=now(),released_by=${user.id}::uuid WHERE content_id=${item.id}::uuid AND released_at IS NULL`;
 }
 const [updated]=await tx`UPDATE fanpage.content_items SET status=${target.status},scheduled_at=NULL,approved_by=CASE WHEN ${target.clearApproval} THEN NULL ELSE approved_by END,approved_at=CASE WHEN ${target.clearApproval} THEN NULL ELSE approved_at END,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${b.id}::uuid RETURNING *`;
 await tx`INSERT INTO fanpage_preview_v37.lifecycle_events(content_id,actor_id,action,reason,previous_status,previous_scheduled_at,meta_check) VALUES(${b.id}::uuid,${user.id}::uuid,${b.action},${b.reason.trim()},${item.status},${item.scheduled_at},${check})`;
 return {item:updated,meta_check:check};
 });return reply(200,result);
 }catch(e){const msg=e instanceof Error?e.message:"";const known=errors[msg];if(known)return reply(known[0],{error:known[1],code:msg});console.error("care-v37 failed",e instanceof Error?e.name:"unknown");return reply(503,{error:"Backend Preview chưa xử lý được yêu cầu."});}
});
