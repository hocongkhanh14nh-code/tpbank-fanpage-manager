import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {CHANNELS,enabled,scopeReady,ID} from "./automation.js";
const ALLOWED_ORIGINS = new Set(["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"",secret=Deno.env.get("META_APP_SECRET")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const appId=Deno.env.get("META_APP_ID")||"1563133192319503",version=Deno.env.get("META_GRAPH_VERSION")||"v26.0";
let db:any;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sql(){if(!dbUrl)throw Error("UNAVAILABLE");return db??=postgres(dbUrl,{ssl:"require",max:2,prepare:false,connect_timeout:8,idle_timeout:20});}
async function hash(value:string){if(!secret)throw Error("UNAVAILABLE");const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,"0")).join("");}
function snapshot(c:any){return {master_enabled:c.master_enabled===true,messenger_enabled:c.messenger_enabled===true,comment_enabled:c.comment_enabled===true,revision:c.revision,updated_at:c.updated_at};}
async function account(tx:any){const a=await tx`SELECT external_page_id,granted_scopes,token_vault_id FROM fanpage.publishing_accounts WHERE platform='facebook' AND connection_status='connected' AND token_vault_id IS NOT NULL`;return a.length===1&&ID.test(String(a[0].external_page_id))?a[0]:null;}
async function verified(tx:any){return (await tx`SELECT 1 FROM fanpage_preview_v37.webhook_checks WHERE id=true`).length===1;}
const errors:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner hoặc Admin được điều hành AI."],INVALID:[400,"Thông tin không hợp lệ."],STALE:[409,"Cài đặt vừa thay đổi. Hãy tải lại."],NOT_READY:[409,"Chưa đủ quyền Meta hoặc chưa xác minh Webhook."],DISABLED:[409,"Hãy bật AI và kênh thử nghiệm trước."],UNAVAILABLE:[503,"Backend điều hành chưa sẵn sàng."]};
Deno.serve(async(req:Request)=>{
const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":ALLOWED_ORIGINS.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
if(!ALLOWED_ORIGINS.has(origin))return reply(403,{error:"Tên miền không được phép."});
if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
if(req.method!=="POST")return reply(405,{error:"POST only"});
const authorization=req.headers.get("authorization")||"";
if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key)return reply(401,{error:"Cần đăng nhập."});
try{
 const raw=await req.text();if(raw.length>10000)return reply(413,{error:"Yêu cầu quá lớn."});
 let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
 if(!b||typeof b!=="object"||Array.isArray(b))throw Error("INVALID");
 const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
 if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
 const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
 const result=await sql().begin(async(tx:any)=>{
 const write=["set","create_test"].includes(b.action);
 const [member]=write?await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR UPDATE`:await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
 if(!member?.is_active||!["owner","admin"].includes(member.role))throw Error("FORBIDDEN");
 const [c]=write?await tx`SELECT * FROM fanpage_preview_v40.controls WHERE id=true FOR UPDATE`:await tx`SELECT * FROM fanpage_preview_v40.controls WHERE id=true`;
 if(!c)throw Error("UNAVAILABLE");
 const a=await account(tx),check=await verified(tx),ready={messenger:!!secret&&check&&scopeReady(a?.granted_scopes,"messenger"),comment:!!secret&&check&&scopeReady(a?.granted_scopes,"comment")};
 if(b.action==="status"){
 const [faq]=await tx`SELECT count(*)::int AS total FROM fanpage_preview_v37.knowledge WHERE active AND valid_from<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND valid_until>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
 const stats=await tx`SELECT channel,state,count(*)::int AS total FROM fanpage_preview_v40.dispatches WHERE created_at>=now()-interval '7 days' GROUP BY channel,state`;
 return {settings:snapshot(c),ready,mode:"controlled_test_only",live_enabled:false,faq:faq.total,stats};
 }
 if(b.action==="set"){
 if(!["master_enabled","messenger_enabled","comment_enabled"].includes(b.field)||typeof b.value!=="boolean"||b.confirm!==true||!Number.isInteger(b.expected_revision))throw Error("INVALID");
 if(c.revision!==b.expected_revision&&b.value!==false)throw Error("STALE");
 const next={...snapshot(c),[b.field]:b.value};
 if(b.value&&(!a||!secret||!check||(next.master_enabled&&next.messenger_enabled&&!ready.messenger)||(next.master_enabled&&next.comment_enabled&&!ready.comment)))throw Error("NOT_READY");
 if(c[b.field]===b.value)return {settings:snapshot(c),unchanged:true};
 const [updated]=await tx`UPDATE fanpage_preview_v40.controls SET master_enabled=${next.master_enabled},messenger_enabled=${next.messenger_enabled},comment_enabled=${next.comment_enabled},revision=revision+1,updated_at=now(),updated_by=${user.id}::uuid WHERE id=true RETURNING *`;
 await tx`INSERT INTO fanpage_preview_v40.setting_events(actor_id,previous,next) VALUES(${user.id}::uuid,${JSON.stringify(snapshot(c))}::jsonb,${JSON.stringify(snapshot(updated))}::jsonb)`;
 await tx`DELETE FROM fanpage_preview_v40.challenges`;
 await tx`DELETE FROM fanpage_preview_v40.testers`;
 await tx`UPDATE fanpage_preview_v40.dispatches SET state='uncertain',reason='settings_changed_no_retry',updated_at=now() WHERE state='reserved'`;
 return {settings:snapshot(updated)};
 }
 if(b.action==="create_test"){
 if(!CHANNELS.includes(b.channel)||b.confirm!==true)throw Error("INVALID");
 if(!enabled(c,b.channel))throw Error("DISABLED");
 if(!ready[b.channel as "messenger"|"comment"]||!a)throw Error("NOT_READY");
 const random=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
 const code="TPB-QA-"+random;
 const [row]=await tx`INSERT INTO fanpage_preview_v40.challenges(channel,code_hash,page_hash,revision,expires_at,used_at) VALUES(${b.channel},${await hash("test:"+code)},${await hash("page:"+a.external_page_id)},${c.revision},now()+interval '10 minutes',NULL) ON CONFLICT(channel) DO UPDATE SET code_hash=excluded.code_hash,page_hash=excluded.page_hash,revision=excluded.revision,expires_at=excluded.expires_at,used_at=NULL RETURNING expires_at`;
 return {code,expires_at:row.expires_at,channel:b.channel,one_time:true};
 }
 if(b.action==="history"){
 const settings=await tx`SELECT previous,next,created_at,actor_id FROM fanpage_preview_v40.setting_events ORDER BY created_at DESC LIMIT 30`;
 const replies=await tx`SELECT channel,category,state,reason,meta_code,created_at,updated_at FROM fanpage_preview_v40.dispatches WHERE created_at>=now()-interval '7 days' ORDER BY created_at DESC LIMIT 100`;
 return {settings,replies};
 }
 if(b.action==="diagnostics"){
 const items=await tx`SELECT kind,sum(count)::int AS total FROM fanpage_preview_v40.diagnostics WHERE hour_at>=now()-interval '7 days' GROUP BY kind ORDER BY kind`;return {items};
 }
 if(b.action==="meta_diagnostics"){
 if(!a||!ID.test(appId)||!/^v\d+\.\d+$/.test(version))throw Error("NOT_READY");
 const [t]=await tx`SELECT fanpage.vault_get(${a.token_vault_id}::uuid) AS token`;if(!t?.token)throw Error("NOT_READY");
 try{
 const u=new URL("https://graph.facebook.com/"+version+"/"+a.external_page_id+"/subscribed_apps");u.searchParams.set("fields","id,subscribed_fields");u.searchParams.set("limit","100");
 const r=await fetch(u,{headers:{Authorization:"Bearer "+t.token},signal:AbortSignal.timeout(6000)});const d=await r.json();
 if(!r.ok||d.error||!Array.isArray(d.data))return {verified:false,meta_code:Number.isInteger(d?.error?.code)?d.error.code:null};
 const found=d.data.find((x:any)=>String(x.id)===appId);
 let app:any={verified:false};
 if(secret){
 try{
 const q=await fetch("https://graph.facebook.com/"+version+"/"+appId+"/subscriptions",{headers:{Authorization:"Bearer "+appId+"|"+secret},signal:AbortSignal.timeout(4500)});const z=await q.json();
 if(q.ok&&!z.error&&Array.isArray(z.data)){
 const pageSub=z.data.find((x:any)=>x.object==="page"),userSub=z.data.find((x:any)=>x.object==="user");
 const fieldsOf=(x:any)=>Array.isArray(x?.fields)?x.fields.map((v:any)=>typeof v==="string"?v:v?.name).filter((v:any)=>["feed","messages"].includes(v)):[];
 app={verified:true,page_configured:!!pageSub,page_active:pageSub?.active===true,page_fields:fieldsOf(pageSub),user_fields:fieldsOf(userSub),callback_matches:pageSub?.callback_url===url+"/functions/v1/fanpage-webhook-v38"};
 }else app={verified:false,meta_code:Number.isInteger(z?.error?.code)?z.error.code:null};
 }catch{app={verified:false};}
 }
 return {verified:true,app_subscribed:!!found,fields:Array.isArray(found?.subscribed_fields)?found.subscribed_fields.filter((x:any)=>["feed","messages"].includes(x)):[],partial:!!d.paging?.next,app};
 }catch{return {verified:false};}
 }
 throw Error("INVALID");
 });return reply(200,result);
}catch(e){const m=e instanceof Error?e.message:"";const known=errors[m];if(known)return reply(known[0],{error:known[1],code:m});console.error("care-control-v40 failure",e instanceof Error?e.name:"unknown");return reply(503,{error:"Chưa xử lý được cài đặt AI."});}
});