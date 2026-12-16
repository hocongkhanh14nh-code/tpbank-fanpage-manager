import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {effectiveCompliance,ownerApprovalPolicy} from "./policy.js";
// Preview only. Authorization is verified against Auth and locked database membership.
const ALLOWED_ORIGINS = new Set(["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const database=Deno.env.get("SUPABASE_DB_URL")||"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let db:any;
function sql(){if(!database)throw Error("UNAVAILABLE");return db??=postgres(database,{ssl:"require",prepare:false,max:1,connect_timeout:10,idle_timeout:20});}
const messages:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner được sử dụng chức năng này."],NOT_PENDING:[409,"Bài không còn chờ duyệt."],NOT_FOUND:[404,"Không tìm thấy bản ghi."],STALE:[409,"Dữ liệu đã thay đổi. Tải lại trước khi xác nhận."],ACK_REQUIRED:[400,"Cảnh báo cần xác nhận và ghi lý do tối thiểu 10 ký tự."],COMPLIANCE_BLOCKED:[409,"Cần kết quả tuân thủ hợp lệ trước khi duyệt."],INVALID:[400,"Thông tin không hợp lệ."],AUTH_ACCOUNT_REQUIRED:[404,"Chưa tìm thấy tài khoản đăng nhập đã xác thực email. Hãy tạo tài khoản Auth trước."],ROLE_CONFLICT:[409,"Tài khoản đã có vai trò khác; không tự ghi đè quyền."],MEDIA_REQUIRED:[409,"Cần xác nhận ảnh gốc đã có trong kho riêng PWA."],ACTION_NOT_ALLOWED:[403,"Thao tác không được phép."]};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!ALLOWED_ORIGINS.has(origin))return reply(403,{error:"Tên miền không được phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization))return reply(401,{error:"Cần đăng nhập."});
 if(!url||!key)return reply(503,{error:"Auth chưa sẵn sàng."});
 try{
  const raw=await req.text();if(raw.length>12000)return reply(413,{error:"Yêu cầu quá lớn."});
  let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
  if(!b||typeof b!=="object"||Array.isArray(b))throw Error("INVALID");
  if(!["owner_permissions","owner_review","owner_manual_compliance","list_reviewers","grant_reviewer","revoke_reviewer"].includes(b.action))throw Error("ACTION_NOT_ALLOWED");
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(10000)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(typeof user.id!=="string"||!uuid.test(user.id))return reply(401,{error:"Phiên không hợp lệ."});
  const result=await sql().begin(async(tx:any)=>{
   const [owner]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR UPDATE`;
   if(owner?.role!=="owner"||owner.is_active!==true)throw Error("FORBIDDEN");
   if(b.action==="owner_permissions")return {owner_override:true,manage_reviewers:true,api_version:"owner-v36-preview"};
   if(b.action==="list_reviewers"){
    const items=await tx`SELECT m.user_id,m.display_name,m.is_active,m.created_at,m.updated_at,u.email FROM fanpage.members m JOIN auth.users u ON u.id=m.user_id WHERE m.role='approver' ORDER BY m.is_active DESC,m.created_at DESC LIMIT 200`;
    return {items};
   }
   if(b.action==="grant_reviewer"){
    const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
    const name=typeof b.display_name==="string"?b.display_name.trim():"";
    if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length>120)throw Error("INVALID");
    const users=await tx`SELECT id FROM auth.users WHERE lower(email)=${email} AND email_confirmed_at IS NOT NULL LIMIT 2`;
    if(users.length!==1)throw Error("AUTH_ACCOUNT_REQUIRED");
    const target=users[0].id;
    if(target===user.id)throw Error("ROLE_CONFLICT");
    const changed=await tx`INSERT INTO fanpage.members(user_id,role,is_active,display_name,created_by) VALUES(${target}::uuid,'approver',true,${name||null},${user.id}::uuid)
      ON CONFLICT(user_id) DO UPDATE SET is_active=true,display_name=coalesce(excluded.display_name,fanpage.members.display_name),updated_at=now()
      WHERE fanpage.members.role='approver' RETURNING user_id,role,is_active,display_name`;
    if(!changed.length)throw Error("ROLE_CONFLICT");
    await tx`INSERT INTO fanpage_preview_v36.reviewer_events(actor_id,target_id,action) VALUES(${user.id}::uuid,${target}::uuid,'grant_approver')`;
    return {member:changed[0]};
   }
   if(b.action==="revoke_reviewer"){
    if(typeof b.user_id!=="string"||!uuid.test(b.user_id)||b.user_id===user.id)throw Error("INVALID");
    const [target]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${b.user_id}::uuid FOR UPDATE`;
    if(!target)throw Error("NOT_FOUND");if(target.role!=="approver")throw Error("ROLE_CONFLICT");
    if(target.is_active){await tx`UPDATE fanpage.members SET is_active=false,updated_at=now() WHERE user_id=${b.user_id}::uuid AND role='approver'`;
     await tx`INSERT INTO fanpage_preview_v36.reviewer_events(actor_id,target_id,action) VALUES(${user.id}::uuid,${b.user_id}::uuid,'revoke_approver')`;}
    return {revoked:true};
   }
   if(typeof b.id!=="string"||!uuid.test(b.id)||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at))||typeof b.note!=="string"||b.note.length>1000)throw Error("INVALID");
   const [item]=await tx`SELECT status,metadata,platform,content_type,updated_at,updated_at=date_trunc('milliseconds',updated_at) AS exact_ms, date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',${b.expected_updated_at}::timestamptz) AS version_ok FROM fanpage.content_items WHERE id=${b.id}::uuid FOR UPDATE`;
   if(!item)throw Error("NOT_FOUND");if(item.status!=="pending_approval")throw Error("NOT_PENDING");if(!item.version_ok)throw Error("STALE");
   if(b.action==="owner_manual_compliance"){
    if(item.platform!=="facebook"||item.content_type!=="post")throw Error("INVALID");
    if(effectiveCompliance(item.metadata)!=="NONE")throw Error("COMPLIANCE_BLOCKED");
    let meta=item.metadata;
    for(let i=0;i<2&&typeof meta==="string";i++){try{meta=JSON.parse(meta)}catch{throw Error("INVALID")}}
    if(!meta||typeof meta!=="object"||Array.isArray(meta))throw Error("INVALID");
    if(String(meta.compliance?.overall||"").toUpperCase()==="FAIL")throw Error("COMPLIANCE_BLOCKED");
    const [image]=await tx`SELECT fanpage_preview_v39.media_present(id,media_assets) AS present FROM fanpage.content_items WHERE id=${b.id}::uuid`;
    if(image?.present!==true)throw Error("MEDIA_REQUIRED");
    if(b.acknowledge_manual!==true||b.note.trim().length<10)throw Error("ACK_REQUIRED");
    const recordedAt=new Date().toISOString();
    const record={overall:"WARNING",notes:"Owner xác nhận kiểm tra thủ công nội dung, nguồn và poster: "+b.note.trim(),review_method:"owner_manual",reviewer_id:user.id,reviewed_at:recordedAt};
    const history=Array.isArray(meta.manual_compliance_history)?meta.manual_compliance_history:[];
    const next={...meta,requires_compliance_check:false,compliance:record,manual_compliance_history:[...history,{...record,previous_compliance:meta.compliance??null}].slice(-20)};
    const [updated]=await tx`UPDATE fanpage.content_items SET metadata=${JSON.stringify(next)}::jsonb,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${b.id}::uuid RETURNING *`;
    return {item:updated,manual_review:true,compliance_level:"WARNING"};
   }
   // Existing callers omit decision and continue to approve; only an authenticated active Owner reaches this branch.
   const requested=b.decision??"approve";
   if(!["approve","reject"].includes(requested))throw Error("INVALID");
   if(requested==="reject"){
    if(b.note.trim().length<10)throw Error("INVALID");
    const [updated]=await tx`UPDATE fanpage.content_items SET status='rejected',approved_by=NULL,approved_at=NULL,updated_by=${user.id}::uuid,updated_at=now() WHERE id=${b.id}::uuid RETURNING *`;
    await tx`INSERT INTO fanpage.approval_events(content_id,action,reviewer_id,note) VALUES(${b.id}::uuid,'rejected',${user.id}::uuid,${"[OWNER_REJECT] "+b.note.trim()})`;
    return {item:updated,override:false,decision:"reject"};
   }
   const level=effectiveCompliance(item.metadata);
   const decision=ownerApprovalPolicy(level,b.acknowledge_override);
   if(level==="FAIL"||level==="NONE")throw Error("COMPLIANCE_BLOCKED");
   if(!decision.allowed||(decision.override&&b.note.trim().length<10))throw Error("ACK_REQUIRED");
   // Owner accepts recorded risk; never change compliance result or publish.
   const note=(decision.override?"[OWNER_OVERRIDE "+decision.level+"] ":"")+b.note.trim();
   const [updated]=await tx`UPDATE fanpage.content_items SET status='approved',approved_by=${user.id}::uuid,approved_at=now(),updated_by=${user.id}::uuid,updated_at=now() WHERE id=${b.id}::uuid RETURNING *`;
   await tx`INSERT INTO fanpage.approval_events(content_id,action,reviewer_id,note) VALUES(${b.id}::uuid,'approved',${user.id}::uuid,${note})`;
   return {item:updated,override:decision.override,compliance_level:decision.level};
  });return reply(200,result);
 }catch(e){const msg=e instanceof Error?e.message:"";const known=messages[msg];if(known)return reply(known[0],{error:known[1],code:msg});console.error("owner-v36 failed",e instanceof Error?e.name:"unknown");return reply(503,{error:"Backend Preview chưa xử lý được yêu cầu.",code:"UNAVAILABLE"});}
});