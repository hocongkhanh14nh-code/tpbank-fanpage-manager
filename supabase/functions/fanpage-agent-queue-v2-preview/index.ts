import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
const ORIGIN="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
let db:ReturnType<typeof postgres>|undefined;
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"";
 const headers={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin!==ORIGIN)return reply(403,{error:"Chỉ Preview #22."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần xác thực."});
 try{
  const reader=req.body?.getReader();if(!reader)return reply(400,{error:"Thiếu yêu cầu."});
  const chunks:Uint8Array[]=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>512){await reader.cancel();return reply(413,{error:"Yêu cầu quá lớn."});}chunks.push(value);}}finally{reader.releaseLock();}
  const buf=new Uint8Array(total);let off=0;for(const chunk of chunks){buf.set(chunk,off);off+=chunk.length;}
  let b;try{b=JSON.parse(new TextDecoder().decode(buf));}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!b||typeof b!=="object"||Array.isArray(b))return reply(400,{error:"Yêu cầu không hợp lệ."});
  const list=b.action==="list"&&Object.keys(b).length===1;
  const mutate=["enqueue","tick","cancel"].includes(b.action)&&Object.keys(b).length===3&&typeof b.runId==="string"&&uuid.test(b.runId)&&b.confirm===true;
  if(!list&&!mutate)return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},redirect:"error",signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await auth.json();if(typeof user?.id!=="string"||!uuid.test(user.id))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const result=await db.begin(async tx=>{
   await tx`set local statement_timeout='8s'`;
   const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid for share`;
   if(actor?.role!=="owner"||actor.is_active!==true)return null;
   const [ctl]=await tx`select live_enabled,simulation_master from fanpage_care_v52_preview.controls where id for share`;
   if(ctl?.live_enabled!==false||ctl.simulation_master!==true)return null;
   let selected:string|null=null;
   if(b.action==="enqueue"){const [r]=await tx`select fanpage_agent_queue_v2_preview.enqueue(${b.runId}::uuid,'owner_preview') as id`;selected=r.id;}
   else if(b.action==="tick"){await tx`select fanpage_agent_queue_v2_preview.tick(${b.runId}::uuid)`;selected=b.runId;}
   else if(b.action==="cancel"){await tx`select fanpage_agent_queue_v2_preview.cancel(${b.runId}::uuid)`;selected=b.runId;}
   const [run]=selected?await tx`select id,created_at,origin from fanpage_agent_queue_v2_preview.runs where id=${selected}::uuid`:await tx`select id,created_at,origin from fanpage_agent_queue_v2_preview.runs order by created_at desc,id desc limit 1`;
   const rows=run?await tx`select agent,state,result_code,metric::integer as metric,executed_at from fanpage_agent_queue_v2_preview.tasks where run_id=${run.id}::uuid order by seq`:[];
   return {scope:"isolated_preview_queue",run:run??null,tasks:rows,liveWrites:0,externalCalls:0,sent:false,releaseAllowed:false};
  });
  return result?reply(200,result):reply(403,{error:"Chỉ Owner khi Preview cô lập."});
 }catch{return reply(409,{error:"Hàng đợi chưa sẵn sàng, đã đạt giới hạn hoặc trạng thái đổi. Không gửi tin."});}
});
