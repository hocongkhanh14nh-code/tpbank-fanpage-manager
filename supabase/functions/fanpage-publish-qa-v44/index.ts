import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {next,canReserve,verifiedRemote,isTerminal} from "./workflow.js";
const ORIGIN="https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app";
const URL_BASE=Deno.env.get("SUPABASE_URL")||"";
const KEY=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const DB=Deno.env.get("SUPABASE_DB_URL")||"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let db:any;
function sql(){if(!DB)throw Error("UNAVAILABLE");return db??=postgres(DB,{ssl:"require",prepare:false,max:2,connect_timeout:8,idle_timeout:20});}
const errors:Record<string,[number,string]>={FORBIDDEN:[403,"Chỉ Owner đang hoạt động."],INVALID:[400,"Yêu cầu thử nghiệm không hợp lệ."],NOT_FOUND:[404,"Không tìm thấy bài QA."],STALE:[409,"Trạng thái vừa đổi; tải lại."],LOCKED:[409,"Không được gửi lặp lại hoặc chuyển trạng thái này."],LIMIT:[429,"Đã đạt giới hạn 20 bài QA/ngày."],INVALID_TRANSITION:[409,"Chuyển trạng thái không hợp lệ."]};
async function owner(tx:any,uid:string){const [r]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${uid}::uuid`;if(r?.role!=="owner"||r.is_active!==true)throw Error("FORBIDDEN");}
async function job(tx:any,uid:string,id:string){const [r]=await tx`SELECT * FROM fanpage_preview_v44.jobs WHERE id=${id}::uuid AND owner_id=${uid}::uuid FOR UPDATE`;if(!r)throw Error("NOT_FOUND");return r;}
function publicJob(r:any){return {id:r.id,state:r.state,revision:r.revision,scheduled_at:r.scheduled_at,scenario:r.scenario,attempts:r.attempts,remote_id:r.remote_id,reason:r.reason,updated_at:r.updated_at};}
async function change(tx:any,r:any,state:string,detail:string,remoteId:string|null=r.remote_id,attempts:number=r.attempts){
 const [updated]=await tx`UPDATE fanpage_preview_v44.jobs SET state=${state},revision=revision+1,attempts=${attempts},remote_id=${remoteId},reason=${detail},updated_at=now() WHERE id=${r.id}::uuid RETURNING *`;
 await tx`INSERT INTO fanpage_preview_v44.events(job_id,state,detail) VALUES(${r.id}::uuid,${state},${detail})`;return publicJob(updated);
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ dành cho Preview 3."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!URL_BASE||!KEY)return reply(401,{error:"Cần đăng nhập."});
 try{
 const auth=await fetch(URL_BASE+"/auth/v1/user",{headers:{apikey:KEY,authorization},signal:AbortSignal.timeout(7500)});
 if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});const user=await auth.json();const uid=user?.id;
 if(!UUID.test(uid||""))return reply(401,{error:"Phiên không hợp lệ."});
 const raw=await req.text();if(raw.length>3000)return reply(413,{error:"Yêu cầu quá lớn."});let b:any;try{b=JSON.parse(raw)}catch{throw Error("INVALID")}
 if(!b||!["list","create","approve","sync","advance","cancel","history"].includes(b.action))throw Error("INVALID");
 if(!["list","create"].includes(b.action)&&!UUID.test(b.id||""))throw Error("INVALID");
 const mode={mode:"synthetic_qa_only",live_enabled:false,real_meta_writes:0};
 if(b.action==="list"){
 const items=await sql().begin(async(tx:any)=>{await owner(tx,uid);return (await tx`SELECT * FROM fanpage_preview_v44.jobs WHERE owner_id=${uid}::uuid ORDER BY created_at DESC LIMIT 20`).map(publicJob);});return reply(200,{...mode,items});
 }
 if(b.action==="create"){
 if(!["normal","lost_response","rejected"].includes(b.scenario)||b.confirm!==true)throw Error("INVALID");
 const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);
 // serialize creation limit per owner; never locks a production content row.
 await tx`SELECT pg_advisory_xact_lock(hashtextextended(${"v44-qa:"+uid},0))`;
 const [n]=await tx`SELECT count(*)::int AS count FROM fanpage_preview_v44.jobs WHERE owner_id=${uid}::uuid AND created_at>now()-interval '24 hours'`;
 if(n.count>=20)throw Error("LIMIT");
 const [r]=await tx`INSERT INTO fanpage_preview_v44.jobs(owner_id,scenario,scheduled_at) VALUES(${uid}::uuid,${b.scenario},now()+interval '30 minutes') RETURNING *`;
 await tx`INSERT INTO fanpage_preview_v44.events(job_id,state,detail) VALUES(${r.id}::uuid,'draft','Bản nháp giả lập; không phải bài Fanpage')`;return publicJob(r);
 });return reply(200,{...mode,item});
 }
 if(b.action==="history"){
 const items=await sql().begin(async(tx:any)=>{await owner(tx,uid);await job(tx,uid,b.id);return await tx`SELECT state,detail,created_at FROM fanpage_preview_v44.events WHERE job_id=${b.id}::uuid ORDER BY id DESC LIMIT 30`;});return reply(200,{...mode,items});
 }
 if(!Number.isInteger(b.revision)||b.confirm!==true)throw Error("INVALID");
 // Persist the reservation and commit before the provider can receive the simulated write.
 if(b.action==="approve"){
 const reserved=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.revision!==b.revision)throw Error("STALE");if(!canReserve(r,b.revision,Date.now()))throw Error("LOCKED");return await change(tx,r,next(r.state,"approve"),"Đã duyệt QA; giữ chỗ giao dịch trước khi gửi",null,1);});
 try{
 // Independent provider transaction emulates successful acceptance even if response is lost.
 await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.state!=="sending"||r.revision!==reserved.revision)throw Error("LOCKED");if(r.scenario!=="rejected"){await tx`INSERT INTO fanpage_preview_v44.mock_meta(job_id,remote_id,status,scheduled_at) VALUES(${r.id}::uuid,${"QA-"+r.id},'scheduled',${r.scheduled_at})`;}});
 }catch{
 const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);return r.state==="sending"?await change(tx,r,"uncertain","Mất kết quả giao dịch; không gửi lại"):publicJob(r);});return reply(200,{...mode,item});
 }
 const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.state!=="sending"||r.revision!==reserved.revision)return publicJob(r);
 if(r.scenario==="rejected")return await change(tx,r,next(r.state,"rejected"),"Meta mô phỏng từ chối; không gửi lại");
 if(r.scenario==="lost_response")return await change(tx,r,next(r.state,"ambiguous"),"Mô phỏng mất phản hồi sau khi Meta đã nhận; cần đối soát");
 const [remote]=await tx`SELECT * FROM fanpage_preview_v44.mock_meta WHERE job_id=${r.id}::uuid`;
 const status=verifiedRemote(r,remote);if(status!=="scheduled")return await change(tx,r,"uncertain","Không xác minh được lịch");
 return await change(tx,r,next(r.state,"accepted",status),"Meta mô phỏng xác nhận đúng lịch và mã bài",remote.remote_id);
 });return reply(200,{...mode,item});
 }
 if(b.action==="cancel"){
 const reserved=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.revision!==b.revision)throw Error("STALE");if(r.state!=="scheduled")throw Error("LOCKED");return await change(tx,r,next(r.state,"cancel"),"Đã giữ chỗ hủy lịch; chưa xác nhận");});
 try{
 await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.state!=="canceling"||r.revision!==reserved.revision)throw Error("LOCKED");const [remote]=await tx`SELECT * FROM fanpage_preview_v44.mock_meta WHERE job_id=${r.id}::uuid FOR UPDATE`;if(verifiedRemote(r,remote)!=="scheduled"||remote.remote_id!==r.remote_id)throw Error("LOCKED");await tx`UPDATE fanpage_preview_v44.mock_meta SET status='cancelled' WHERE job_id=${r.id}::uuid`;});
 }catch{const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);return r.state==="canceling"?await change(tx,r,"uncertain","Hủy chưa xác nhận; không lặp lệnh"):publicJob(r);});return reply(200,{...mode,item});}
 const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.state!=="canceling"||r.revision!==reserved.revision)return publicJob(r);const [remote]=await tx`SELECT * FROM fanpage_preview_v44.mock_meta WHERE job_id=${r.id}::uuid`;return verifiedRemote(r,remote)==="cancelled"?await change(tx,r,next(r.state,"cancelled","cancelled"),"Meta mô phỏng xác nhận hủy lịch"):await change(tx,r,"uncertain","Hủy chưa xác nhận");});return reply(200,{...mode,item});
 }
 const item=await sql().begin(async(tx:any)=>{await owner(tx,uid);const r=await job(tx,uid,b.id);if(r.revision!==b.revision)throw Error("STALE");if(isTerminal(r.state))return publicJob(r);
 // Avoid racing a worker which is currently sending. Stale reservations can only reconcile.
 if(["sending","canceling"].includes(r.state)&&Date.now()-Date.parse(r.updated_at)<60000)throw Error("LOCKED");
 const [remote]=await tx`SELECT * FROM fanpage_preview_v44.mock_meta WHERE job_id=${r.id}::uuid FOR UPDATE`;
 if(b.action==="advance"){if(r.state!=="scheduled"||verifiedRemote(r,remote)!=="scheduled")throw Error("LOCKED");await tx`UPDATE fanpage_preview_v44.mock_meta SET status='published' WHERE job_id=${r.id}::uuid`;return publicJob(r);}
 if(b.action!=="sync"||!["scheduled","sending","uncertain","canceling"].includes(r.state))throw Error("LOCKED");
 const status=verifiedRemote(r,remote),target=next(r.state,"reconcile",status);
 if(target===r.state&&(!remote||r.remote_id===remote.remote_id))return publicJob(r);
 return await change(tx,r,target,status?"Đã đối soát trạng thái từ Meta mô phỏng":"Không xác định được kết quả; không gửi lại",status?remote.remote_id:r.remote_id);
 });return reply(200,{...mode,item});
 }catch(e){const k=e instanceof Error?e.message:"",known=errors[k];if(known)return reply(known[0],{error:known[1],code:k});console.error("qa-v44",e instanceof Error?e.name:"unknown");return reply(503,{error:"Chưa xử lý được QA; không tự gửi lại."});}
});
