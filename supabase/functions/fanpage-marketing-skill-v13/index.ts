import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {canRead,verifiedFiles} from "./policy.mjs";
const ORIGIN="https://tpbank-ai-fanpage-manager.netlify.app",base=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"",key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
let db:any;
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":origin===ORIGIN?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==ORIGIN)return reply(403,{error:"Tên miền không được phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!base||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>200)return reply(413,{error:"Yêu cầu quá lớn."});const b=JSON.parse(raw);
  if(!b||b.action!=="skill_read"||Object.keys(b).length!==1)return reply(400,{error:"Yêu cầu không hợp lệ."});
  const auth=await fetch(base+"/auth/v1/user",{headers:{authorization,apikey:key},signal:AbortSignal.timeout(7500)});if(!auth.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const u=await auth.json();if(typeof u?.id!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(u.id))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",prepare:false,max:1,connect_timeout:8,idle_timeout:20});
  const result=await db.begin(async(tx:any)=>{
   const [m]=await tx`select role,is_active from fanpage.members where user_id=${u.id}::uuid for share`;
   if(!canRead(m))return {forbidden:true};
   const rows=await tx`select filename,version,content,sha256,approved_at from fanpage_v51_preview.skill_files order by filename limit 4`;
   const files=await verifiedFiles(rows);return files?{verified:true,version:"1.3",files}:null;
  });
  if(result?.forbidden)return reply(403,{error:"Không có quyền truy cập Skill."});
  if(!result)return reply(409,{error:"Không xác minh đủ ba tệp Skill V1.3 nguyên bản."});
  return reply(200,result);
 }catch{return reply(503,{error:"Không đọc được Skill V1.3. Không dùng prompt thay thế."});}
});
