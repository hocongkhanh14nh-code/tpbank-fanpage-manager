import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {testDraft} from "./draft-test.mjs";
const db=Deno.env.get("SUPABASE_DB_URL")||"";
let sql:any;
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return reply(405,{error:"METHOD_NOT_ALLOWED"});
 try{
 const nonce=req.headers.get("x-buffer-probe")||"";
 if(!/^[a-f0-9]{64}$/.test(nonce)||!db)return reply(403,{error:"PROBE_AUTH_REQUIRED"});
 sql??=postgres(db,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
 const rows=await sql`delete from fanpage_buffer_probe_v1.challenge where digest=encode(extensions.digest(${nonce},'sha256'),'hex') and expires_at>now() returning digest`;
 if(rows.length!==1)return reply(403,{error:"PROBE_AUTH_REQUIRED"});
 const r=await testDraft(Deno.env.get("FANPAGE_BUFFER_API_KEY"),nonce.slice(0,16));
 return reply(r.ok?200:409,r);
 }catch(e){const code=e instanceof Error?e.message:"";return reply(400,{ok:false,error:/^[A-Z][A-Z0-9_]{0,80}$/.test(code)?code:"PROBE_FAILED",schedulerEnabled:false})}
});