import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
const originAllowed="https://tpbank-ai-fanpage-manager.netlify.app";
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":origin===originAllowed?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(origin!==originAllowed)return reply(403,{error:"Chỉ hỗ trợ Production có kiểm soát."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập hoặc hệ thống chưa sẵn sàng."});
 try{
  const raw=await req.text();if(raw.length>500)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  if(!body||!["status","faq_pause"].includes(body.action)||(body.action==="status"?Object.keys(body).length!==1:body.confirm!==true||Object.keys(body).some(k=>!["action","confirm"].includes(k))))return reply(400,{error:"Hành động không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const result=await db.begin(async(tx)=>{
   const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid FOR SHARE`;
   if(!m?.is_active||!["owner","admin"].includes(m.role))return null;
   if(body.action==="faq_pause"){
    await tx`UPDATE fanpage_care_v1.faq_live_controls SET enabled=false,generation=generation+1,updated_at=now(),stop_reason='operator_pause' WHERE id AND enabled`;
    await tx`INSERT INTO fanpage_care_v1.audit(action,actor,reason_code) VALUES ('faq_live_pause',${user.id}::uuid,'operator_pause')`;
    return {paused:true,sent:false};
   }
   const [c]=await tx`SELECT live_enabled,external_data_authorized,messenger,comment,cross_sell,verify_online,learning,allow_fallback,cap_vnd,revision FROM fanpage_care_v1.controls WHERE id`;
   if(!c||c.live_enabled!==false)throw Error("controlled release locked");
   const [b]=await tx`SELECT spent_vnd,reserved_vnd FROM fanpage_care_v1.monthly_budget WHERE month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
   const [k]=await tx`SELECT count(*)::int total,count(*) FILTER(WHERE status='approved' AND visibility='public' AND valid_from<=now() AND valid_until>now())::int effective,count(*) FILTER(WHERE status='pending')::int pending FROM fanpage_care_v1.knowledge`;
   const [p]=await tx`SELECT count(*)::int total,count(*) FILTER(WHERE enabled AND data_authorized AND price_valid_until>now())::int ready FROM fanpage_care_v1.providers`;
   const [l]=await tx`SELECT count(*) FILTER(WHERE status='pending')::int pending FROM fanpage_care_v1.learning_proposals`;
   const [faq]=await tx`SELECT enabled,messenger,comment,generation,enabled_at,stop_reason,contextual_followup,public_query_variants FROM fanpage_care_v1.faq_live_controls WHERE id`;
   const [legacy]=await tx`SELECT master_enabled,messenger_enabled,comment_enabled FROM fanpage_preview_v40.controls WHERE id`;
   const stats=await tx`SELECT channel,state,reason,count(*)::int n FROM fanpage_care_v1.faq_live_dispatches WHERE created_at>=now()-interval '7 days' GROUP BY channel,state,reason ORDER BY channel,state,reason`;
   return {mode:"isolated_read_only",faq_live:{...faq,master_switch:legacy?.master_enabled===true,messenger_effective:faq?.enabled===true&&faq.messenger===true&&legacy?.master_enabled===true&&legacy.messenger_enabled===true&&c.messenger===true&&c.verify_online===true,comment_effective:faq?.enabled===true&&faq.comment===true&&legacy?.master_enabled===true&&legacy.comment_enabled===true&&c.comment===true&&c.verify_online===true,stats},controls:c,budget:{spent_vnd:b?.spent_vnd??"0",reserved_vnd:b?.reserved_vnd??"0"},knowledge:k,providers:p,learning:l,live_dispatch_integrated:faq?.enabled===true};
  });
  return result?reply(200,result):reply(403,{error:"Chỉ Owner hoặc Admin được xem."});
 }catch{return reply(503,{error:"Chưa đọc được trạng thái backend."});}
});
