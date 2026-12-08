import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {operationalReport} from "./operational-policy.mjs";
const originAllowed="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||""}catch{return ""}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===originAllowed?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==originAllowed)return reply(403,{error:"Chỉ hỗ trợ Preview 22."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(auth)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const raw=await req.text();if(raw.length>64)return reply(413,{error:"Yêu cầu quá lớn."});
  const b=JSON.parse(raw);if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==1||b.action!=="inspect")return reply(400,{error:"Chỉ hỗ trợ kiểm tra."});
  const response=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization:auth},redirect:"error",signal:AbortSignal.timeout(7500)});
  if(!response.ok)return reply(401,{error:"Phiên không hợp lệ."});
  const user=await response.json();if(typeof user?.id!=="string"||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(user.id))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const result=await db.begin(async tx=>{
   await tx`set transaction isolation level repeatable read, read only`;
   await tx`set local statement_timeout='5s'`;
   const [actor]=await tx`select role,is_active from fanpage.members where user_id=${user.id}::uuid`;
   if(actor?.role!=="owner"||actor.is_active!==true)return {forbidden:true};
   const [row]=await tx`WITH m AS (SELECT date_trunc('month',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS d)
SELECT
 (SELECT auto_enabled FROM fanpage_publish_v45.settings WHERE singleton) AS publishing_enabled,
 (SELECT last_tick IS NOT NULL AND last_tick>=now()-interval '5 minutes' FROM fanpage_publish_v45.settings WHERE singleton) AS worker_recent,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='queued' AND next_check_at<now()-interval '15 minutes') AS overdue_queued,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state IN ('reserved','sending','canceling') AND updated_at<now()-interval '5 minutes') AS stuck_jobs,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='uncertain') AS uncertain_jobs,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='scheduled') AS legacy_remote_scheduled,
 (SELECT count(*) FROM fanpage_publish_v45.metricool_handoffs WHERE released_at IS NULL) AS active_metricool_handoffs,
 (SELECT count(*) FROM (SELECT content_id FROM fanpage_publish_v45.jobs WHERE state NOT IN ('cancelled','blocked') GROUP BY content_id HAVING count(*)>1) d) AS duplicate_open_groups,
 (SELECT live_enabled FROM fanpage_care_v1.controls WHERE id) AS full_ai_enabled,
 (SELECT enabled FROM fanpage_care_v1.faq_live_controls WHERE id) AS faq_enabled,
 (SELECT cap_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS cap_vnd,
 (SELECT spent_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS spent_vnd,
 (SELECT reserved_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS reserved_vnd,
 (SELECT count(*) FROM fanpage_care_v1.providers WHERE enabled AND data_authorized AND price_valid_until>now() AND approved_by IS NOT NULL AND approved_at IS NOT NULL) AS eligible_providers,
 (SELECT count(*) FROM fanpage_care_v1.reservations,m WHERE month_start=m.d AND settled_at IS NULL) AS unsettled_reservations`;
   // Same consistent read-only snapshot. Never return post IDs, content or provider credentials.
   const [legacy]=await tx`select count(*) as total,
    count(*) filter(where (snapshot->>'scheduled_at')::timestamptz>=now() and reason='META_VERIFIED' and remote_id is not null) as verified_future,
    count(*) filter(where (snapshot->>'scheduled_at')::timestamptz<now()) as overdue
    from fanpage_publish_v45.jobs where state='scheduled'`;
   return {report:operationalReport(row,new Date().toISOString(),legacy)};
  });
  if(result.forbidden)return reply(403,{error:"Chỉ Owner."});
  return result.report?reply(200,result.report):reply(409,{error:"Thiếu dữ liệu xác minh. Không suy ra trạng thái an toàn."});
 }catch{return reply(503,{error:"Chưa đọc được báo cáo. Không thay đổi dữ liệu."})}
});
