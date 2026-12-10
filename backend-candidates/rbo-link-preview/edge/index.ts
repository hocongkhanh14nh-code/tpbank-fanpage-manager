import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {createSourceHttp} from "../source-http.mjs";
import {createRboPreviewService} from "../preview-service.mjs";
import {createRboPreviewStore} from "../preview-store.mjs";
import {ORIGIN} from "../source-proof.mjs";
import {RUNTIME} from "./runtime-config.ts";
const target=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const targetKey=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sourceURL="https://viexnmacvbxfczdkswlj.supabase.co",targetURL="https://dxoxpgudpuespexthacv.supabase.co";
const enabled=false&&RUNTIME.enabled===true&&RUNTIME.sourceUrl===sourceURL&&RUNTIME.targetUrl===targetURL&&target===targetURL&&!!dbUrl&&!!targetKey&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(RUNTIME.sourceKey)&&!!RUNTIME.approvedDecision;
const flags={previewOnly:true,syntheticQueue:true,liveAssign:false,send:false};
let db:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===ORIGIN?ORIGIN:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
 const fail=(status:number,reason:string)=>reply(status,{ok:false,reason,...flags});
 if(origin!==ORIGIN)return fail(403,"scope");
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return fail(405,"method");
 if(!enabled)return fail(503,"preview_disabled");
 try{
  if(Number(req.headers.get("content-length")||0)>1024)return fail(413,"size");
  const raw=await req.text();if(raw.length>1024)return fail(413,"size");
  let b;try{b=JSON.parse(raw)}catch{return fail(400,"json")}
  if(!b||typeof b!=="object"||Array.isArray(b))return fail(400,"json");
  // Only public client configuration; no employee data, tokens or credentials.
  if(b.action==="staff_config"&&Object.keys(b).length===1)return reply(200,{ok:true,...flags,sourceUrl:RUNTIME.sourceUrl,publishableKey:RUNTIME.sourceKey});
  const auth=req.headers.get("authorization")||"";
  if(auth.length>8200||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return fail(401,"auth");
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const sql=db;
  const source=createSourceHttp({sourceUrl:RUNTIME.sourceUrl,publishableKey:RUNTIME.sourceKey});
  const service=createRboPreviewService({...source,approvedDecision:RUNTIME.approvedDecision,calendar:RUNTIME.calendar,now:()=>Date.now(),
   previewLocked:async()=>enabled,
   readCandidate:async(source_ref:string,team_ref:string)=>{
    const [row]=await sql`select staff_code,source_ref,team_ref,decision_ref,state,available,capacity from fanpage_rbo_link_preview_v1.candidate where source_ref=${source_ref} and team_ref=${team_ref} and decision_ref=${RUNTIME.approvedDecision}`;
    return row??null;
   },
   verifyOwner:async(authorization:string)=>{
    const response=await fetch(target+"/auth/v1/user",{headers:{apikey:targetKey,Authorization:authorization},redirect:"error",signal:AbortSignal.timeout(5000)});
    if(!response.ok)return false;
    const u=await response.json();if(!UUID.test(u?.id||"")||u.is_anonymous===true||!u.email_confirmed_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return false;
    const [m]=await sql`select role,is_active from fanpage.members where user_id=${u.id}::uuid`;
    return m?.role==="owner"&&m.is_active===true;
   },
   store:createRboPreviewStore(sql)
  });
  const result=await service({origin,method:req.method,authorization:auth,body:b});
  return reply(result.status,result.body);
 }catch{return fail(503,"verification_unavailable")}
});
