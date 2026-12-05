import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.49.4";
import {PAGE,preflight,compareScheduled,normalize} from "./policy.js";
import {createMetaTransport} from "./transport.js";
const ORIGIN="https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app";
const URL_BASE=Deno.env.get("SUPABASE_URL")||"";
const KEY=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const DB=Deno.env.get("SUPABASE_DB_URL")||"";
const VERSION=Deno.env.get("META_GRAPH_VERSION")||"v26.0";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX=8*1024*1024;
let db:any;
function sql(){if(!DB)throw Error("UNAVAILABLE");return db??=postgres(DB,{ssl:"require",prepare:false,max:2,connect_timeout:8,idle_timeout:20});}
function digest(bytes:Uint8Array){return crypto.subtle.digest("SHA-256",bytes).then(x=>Array.from(new Uint8Array(x),n=>n.toString(16).padStart(2,"0")).join(""));}
function iso(v:any){return v?new Date(v).toISOString():null}
function mimeOf(b:Uint8Array){if(b.length<16)return "";const s=(a:number,n:number)=>String.fromCharCode(...b.slice(a,a+n));if(b[0]===137&&s(1,3)==="PNG"&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10)return "image/png";if(b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217)return "image/jpeg";if(s(0,4)==="RIFF"&&s(8,4)==="WEBP")return "image/webp";return "";}
const readOnlyFetch=(u:URL,opts:RequestInit)=>{if(opts.method!=="GET"||u.origin!=="https://graph.facebook.com")throw Error("PREVIEW_WRITE_BLOCKED");return fetch(u,opts);};
const failures:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner đang hoạt động được kiểm tra."],NOT_FOUND:[404,"Không tìm thấy bài."],INVALID:[400,"Yêu cầu không hợp lệ."],UNAVAILABLE:[503,"Chưa xác minh được điều kiện xuất bản. Không gửi bài."]};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ dành cho Preview 3."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authz=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authz)||!URL_BASE||!KEY)return reply(401,{error:"Cần đăng nhập."});
 try{
  const auth=await fetch(URL_BASE+"/auth/v1/user",{headers:{apikey:KEY,authorization:authz},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await auth.json();if(!UUID.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  const raw=await req.text();if(raw.length>4000)return reply(413,{error:"Yêu cầu quá lớn."});
  let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
  if(!b||b.action!=="preflight"||!UUID.test(b.id||"")||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at)))throw Error("INVALID");
  // This deployed Preview endpoint has no scheduling action, no DB writes, and no Meta writes.
  const snapshot=await sql().begin(async(tx:any)=>{
   await tx`SET TRANSACTION READ ONLY`;
   const [member]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
   if(member?.role!=="owner"||member.is_active!==true)throw Error("FORBIDDEN");
   const [item]=await tx`SELECT id,title,body,status,platform,content_type,approved_at,approved_by,updated_at,scheduled_at,published_at,metadata,media_assets FROM fanpage.content_items WHERE id=${b.id}::uuid`;
   if(!item)throw Error("NOT_FOUND");
   const [approvalEvent]=await tx`SELECT action,created_at FROM fanpage.approval_events WHERE content_id=${b.id}::uuid ORDER BY created_at DESC LIMIT 1`;
   const accounts=await tx`SELECT external_page_id,connection_status,granted_scopes,page_tasks,token_vault_id FROM fanpage.publishing_accounts WHERE platform='facebook' AND connection_status='connected' AND external_page_id=${PAGE} AND token_vault_id IS NOT NULL`;
   const account=accounts.length===1?accounts[0]:null;
   const check=preflight({item:{...item,approved_at:iso(item.approved_at),updated_at:iso(item.updated_at),scheduled_at:iso(item.scheduled_at),published_at:iso(item.published_at)},account,now:Date.now(),expectedVersion:b.expected_updated_at,approvalEvent,confirm:false,live:false});
   const errors=check.errors.filter((x:string)=>!["CONFIRM_REQUIRED","LIVE_DISABLED","REVIEW_EXCEPTION_NOT_CONFIRMED"].includes(x));
   if(errors.length)return {item,check,errors,objects:[],token:null};
   const objects=[];
   for(const asset of check.assets){const [obj]=await tx`SELECT metadata->>'size' AS bytes FROM storage.objects WHERE bucket_id=${asset.bucket} AND name=${asset.path}`;objects.push({asset,bytes:Number(obj?.bytes||0)});}
   const [v]=await tx`SELECT fanpage.vault_get(${account.token_vault_id}::uuid) AS token`;
   return {item,check,errors,objects,token:v?.token||null};
  });
  const checks:string[]=[...snapshot.errors];let verifiedImages=0,remote="not_checked";
  if(!checks.length){
   if(!SERVICE)checks.push("STORAGE_UNVERIFIED");
   else{
    const store=createClient(URL_BASE,SERVICE,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(u,opts)=>fetch(u,{...opts,signal:AbortSignal.timeout(10000)})}}).storage;
    for(const {asset,bytes} of snapshot.objects){
     if(!Number.isSafeInteger(bytes)||bytes<16||bytes>MAX){checks.push("IMAGE_MISSING_OR_TOO_LARGE");continue;}
     try{const r=await store.from(asset.bucket).download(asset.path);if(r.error||!r.data||r.data.size!==bytes||r.data.size>MAX){checks.push("IMAGE_UNVERIFIED");continue;}const data=new Uint8Array(await r.data.arrayBuffer());if(!mimeOf(data)||await digest(data)!==asset.sha256){checks.push("IMAGE_HASH_MISMATCH");continue;}verifiedImages++;}
     catch{checks.push("IMAGE_UNVERIFIED");}
    }
   }
   if(!snapshot.token)checks.push("META_UNVERIFIED");
   else try{const t=createMetaTransport({version:VERSION,token:snapshot.token,fetcher:readOnlyFetch});const r=await t.readScheduled();const c=compareScheduled({...r,message:snapshot.item.body,at:snapshot.check.at});remote=c.state;if(c.state!=="clear")checks.push(c.state==="collision"?"META_COLLISION":"META_UNVERIFIED");}catch{checks.push("META_UNVERIFIED");remote="unverified";}
  }
  // Read again after external I/O. A stale snapshot is not eligible.
  const [current]=await sql()`SELECT updated_at,status FROM fanpage.content_items WHERE id=${b.id}::uuid`;
  if(!current||current.status!=="approved"||iso(current.updated_at)!==iso(snapshot.item.updated_at))checks.push("STALE");
  return reply(200,{mode:"preview_read_only",ready:checks.length===0,errors:[...new Set(checks)],review_exception:snapshot.check.errors.includes("REVIEW_EXCEPTION_NOT_CONFIRMED"),confirmed:false,live_enabled:false,remote,images_verified:verifiedImages,images_expected:snapshot.check.assets.length,scheduled_at:iso(snapshot.item.scheduled_at),checked_at:new Date().toISOString(),sent:false});
 }catch(e){const msg=e instanceof Error?e.message:"";const known=failures[msg];if(known)return reply(known[0],{error:known[1]});console.error("publish-preview failed",e instanceof Error?e.name:"unknown");return reply(503,{error:"Chưa xác minh được điều kiện xuất bản. Không gửi bài."});}
});
