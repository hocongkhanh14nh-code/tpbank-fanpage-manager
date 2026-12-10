// Candidate ONLY: not deployed, not connected to the production frontend.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {canReadHub,validHubRequest,publicAudit,publicResearch,AUDIT_ACTIONS} from "./policy.mjs";
const ORIGIN="https://deploy-preview-24--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
let db:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const headers={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin!==ORIGIN)return reply(403,{error:"Môi trường không được hỗ trợ."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần xác thực."});
 try{
  // Read at most 1 KiB, even without Content-Length.
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Thiếu nội dung."});
  let total=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>1024){await reader.cancel();return reply(413,{error:"Yêu cầu quá lớn."});}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let off=0;for(const chunk of chunks){bytes.set(chunk,off);off+=chunk.length;}
  let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!validHubRequest(body))return reply(400,{error:"Hành động không được phép."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await auth.json();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const result=await db.begin("isolation level repeatable read read only",async tx=>{
   const [member]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid`;
   const [control]=await tx`select live_enabled from fanpage_care_v52_preview.controls where id`;
   if(!canReadHub(member,control))return null;
   if(body.action==="audit"){
    const rows=await tx`select action,created_at from fanpage_care_v52_preview.audit where action in ('knowledge_proposed','knowledge_approve','knowledge_reject','knowledge_revoke','knowledge_feedback') order by created_at desc,id desc limit 100`;
    return {events:publicAudit(rows),scope:"preview",sent:false,external_calls:0};
   }
   const [state]=await tx`select md5(coalesce(jsonb_agg(jsonb_build_array(id,version,status,source_hash,valid_from,valid_until,approved_at,scope) order by id)::text,'[]')) as revision from fanpage_care_v52_preview.knowledge where visibility='public'`;
   const research=await tx`select source_id,reason,checked_at from fanpage_care_v52_preview.research_queue order by source_id limit 50`;
   return {revision:state.revision,research:publicResearch(research),scope:"preview",sent:false,external_calls:0};
  });
  return result?reply(200,result):reply(403,{error:"Chỉ Owner/Admin đang hoạt động trong Preview cô lập."});
 }catch{return reply(503,{error:"Không đọc được trạng thái Preview."});}
});
