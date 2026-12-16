import {routePublicQuery} from "./knowledge-router.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
const originAllowed=new Set(["https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-26--tpbank-ai-fanpage-manager.netlify.app"]);
const url=Deno.env.get("SUPABASE_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
let db:ReturnType<typeof postgres>|undefined;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"";
 const cors={"Access-Control-Allow-Origin":originAllowed.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!originAllowed.has(origin))return reply(403,{error:"Chỉ hỗ trợ Preview cô lập đã cấp phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập hoặc hệ thống chưa sẵn sàng."});
 try{
  const raw=await req.text();if(raw.length>500)return reply(413,{error:"Yêu cầu quá lớn."});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:"Dữ liệu không hợp lệ."});}
  const allowed:Record<string,string[]>={status:[],controls_save:["master","messenger","comment","fallback","revision","confirm"],simulate:["channel","scenario","confirm"],simulation_history:[]};
  if(!body||!Object.hasOwn(allowed,body.action)||Object.keys(body).some(k=>k!=="action"&&!allowed[body.action].includes(k)))return reply(400,{error:"Thao tác Preview không hợp lệ."});
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!auth.ok)return reply(401,{error:"Phiên đăng nhập không hợp lệ."});
  const user=await auth.json();if(!uuid.test(user?.id||""))return reply(401,{error:"Phiên không hợp lệ."});
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const result=await db.begin(async(tx)=>{
   const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${user.id}::uuid`;
   if(!m?.is_active||!["owner","admin"].includes(m.role))return null;
   const [c]=await tx`SELECT live_enabled,external_data_authorized,messenger,comment,cross_sell,verify_online,learning,allow_fallback,cap_vnd,revision,simulation_master FROM fanpage_care_v52_preview.controls WHERE id FOR UPDATE`;
   if(!c||c.live_enabled!==false||c.external_data_authorized!==false)throw Error("controlled release locked");
   if(body.action==="controls_save"){
    if(m.role!=="owner"||body.confirm!==true||!["master","messenger","comment","fallback"].every(k=>typeof body[k]==="boolean")||String(body.revision)!==String(c.revision))return {error:"Không đủ quyền hoặc trạng thái đã thay đổi.",conflict:true,sent:false};
    const [row]=await tx`update fanpage_care_v52_preview.controls set simulation_master=${body.master},messenger=${body.messenger},comment=${body.comment},allow_fallback=${body.fallback},revision=revision+1,updated_at=now() where id returning revision`;
    await tx`insert into fanpage_care_v52_preview.audit(action,actor,reason_code) values('simulation_controls',${user.id}::uuid,'preview_no_live_dispatch')`;
    return {ok:true,revision:row.revision,sent:false,external_calls:0};
   }
   if(body.action==="simulate"){
    const scenarios:Record<string,string>={faq:"QR Vạn năng TPBank là gì?",policy:"Lãi suất vay hiện nay?",urgent:"Tôi bị mất tiền",sensitive:"Mã OTP",lead:"Tôi muốn đăng ký",unknown:"Câu hỏi chưa có nguồn kiểm chứng"};
    if(m.role!=="owner"||body.confirm!==true||!["messenger","comment"].includes(body.channel)||!Object.hasOwn(scenarios,body.scenario))return {error:"Không đủ quyền hoặc kịch bản không hợp lệ.",conflict:true,sent:false};
    const rows=await tx`select id,version,category,visibility,question,answer,source_url,status,approved_by,scope,valid_from,valid_until from fanpage_care_v52_preview.knowledge where visibility='public' and status='approved' and valid_from<=now() and valid_until>now() and category in ('faq','product','service') order by id limit 201`;
    const result=c.simulation_master&&c[body.channel]?routePublicQuery(scenarios[body.scenario],rows):{route:"disabled",reason:"channel_disabled",sent:false,external_calls:0,review_required:true};
    const [n]=await tx`select count(*)::int n from fanpage_care_v52_preview.simulations where created_at>=now()-interval '1 day'`;
    if(n.n>=200)return {error:"Đạt giới hạn kiểm thử trong ngày.",conflict:true,sent:false};
    await tx`insert into fanpage_care_v52_preview.simulations(actor,channel,scenario,decision) values(${user.id}::uuid,${body.channel},${body.scenario},${result.route})`;
    return {...result,simulated:true,actual_send:false};
   }
   if(body.action==="simulation_history"){const rows=await tx`select channel,scenario,decision,created_at from fanpage_care_v52_preview.simulations order by created_at desc limit 50`;return {rows,sent:false};}
   const [b]=await tx`SELECT spent_vnd,reserved_vnd FROM fanpage_care_v52_preview.monthly_budget WHERE month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
   const [k]=await tx`SELECT count(*)::int total,count(*) FILTER(WHERE status='approved' AND visibility='public' AND valid_from<=now() AND valid_until>now())::int effective,count(*) FILTER(WHERE status='pending')::int pending FROM fanpage_care_v52_preview.knowledge`;
   const [p]=await tx`SELECT count(*)::int total,count(*) FILTER(WHERE enabled AND data_authorized AND price_valid_until>now())::int ready FROM fanpage_care_v52_preview.providers`;
   const [l]=await tx`SELECT count(*) FILTER(WHERE status='pending')::int pending FROM fanpage_care_v52_preview.learning_proposals`;
   return {mode:"isolated_read_only",controls:c,budget:{spent_vnd:b?.spent_vnd??"0",reserved_vnd:b?.reserved_vnd??"0"},knowledge:k,providers:p,learning:l,live_dispatch_integrated:false,owner:m.role==="owner",simulation_only:true,external_calls:0};
  });
  return result?reply((result as any).conflict?409:200,result):reply(403,{error:"Chỉ Owner hoặc Admin được xem."});
 }catch{return reply(503,{error:"Chưa đọc được trạng thái backend."});}
});
