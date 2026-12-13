import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {TEST_TEXT,QUESTION,ID,TARGET,testEvents,scopesReady,metaRequest,fresh,channelEnabled} from "./meta-test-policy.mjs";
import {publicPrompt,validateDraft} from "./provider-policy.mjs";
const ORIGIN="https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app";
const env=(n:string)=>Deno.env.get(n)||"";
const url=env("SUPABASE_URL"),dbUrl=env("SUPABASE_DB_URL"),key=env("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const secret=env("CARE_META_TEST_APP_SECRET"),verifyToken=env("CARE_META_TEST_VERIFY_TOKEN"),page=env("CARE_META_TEST_PAGE_ID"),app=env("CARE_META_TEST_APP_ID"),token=env("CARE_META_TEST_PAGE_TOKEN"),version=env("CARE_META_TEST_GRAPH_VERSION");
const actors={messenger:env("CARE_META_TEST_MESSENGER_ACTOR"),comment:env("CARE_META_TEST_COMMENT_ACTOR")};
const configured=()=>secret.length>=24&&secret!==env("META_APP_SECRET")&&verifyToken.length>=32&&ID.test(page)&&ID.test(app)&&token.length>30&&/^v\d{1,2}\.\d$/.test(version)&&Object.values(actors).some(a=>ID.test(a)&&a!==page);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const hmac=async(s:Uint8Array|string)=>{const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(await crypto.subtle.sign("HMAC",k,typeof s==="string"?enc.encode(s):new Uint8Array(s)));};
const equal=(a:string,b:string)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;};
let conn:ReturnType<typeof postgres>|undefined;
const sql=()=>{if(!dbUrl)throw Error("db");return conn??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});};
const isolated=async(tx:any)=>{const [r]=await tx`select exists(select 1 from fanpage.publishing_accounts where external_page_id=${page}) as linked`;return r?.linked===false;};
const current=async(tx:any,id?:string)=>{const rows=id?await tx`select * from fanpage_care_v1.knowledge where id=${id}::uuid`:await tx`select * from fanpage_care_v1.knowledge where question=${QUESTION} and visibility='public' and status='approved' and valid_from<=now() and valid_until>now() limit 2`;return rows.length===1&&publicPrompt(rows[0])&&validateDraft(rows[0].answer)?rows[0]:null;};
async function read(req:Request,max:number){const reader=req.body?.getReader();if(!reader)throw Error("body");let n=0;const parts:Uint8Array[]=[];try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error("size");parts.push(value);}}finally{await reader.cancel().catch(()=>{});}const raw=new Uint8Array(n);let i=0;for(const p of parts){raw.set(p,i);i+=p.length;}return raw;}
const graph=async(path:string,params:Record<string,string>,access:string)=>{const u=new URL("https://graph.facebook.com/"+version+"/"+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);const r=await fetch(u,{headers:{Authorization:"Bearer "+access,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(5000)});if(!r.ok)return null;const j=await r.json();return j?.error?null:j;};
async function graphReadiness(ch:string){
 const result=await graph("debug_token",{input_token:token},app+"|"+secret);
 const data=result?.data, now=Math.floor(Date.now()/1000);
 if(!data?.is_valid)return "token_invalid_or_debug_unavailable";
 if(String(data.app_id)!==app)return "app_mismatch";
 if(data.type!=="PAGE")return "not_page_token";
 if(!scopesReady(ch,data.scopes))return "missing_scopes";
 if(data.expires_at&&data.expires_at<=now||data.data_access_expires_at&&data.data_access_expires_at<=now)return "expired";
 if(data.profile_id&&String(data.profile_id)!==page)return "profile_mismatch";
 const me=await graph("me",{fields:"id"},token);
 return String(me?.id)===page?"ready":"page_me_unverified";
}
async function confirmGraph(ch:string,event:any){
 if(await graphReadiness(ch)!=="ready")return false;
 if(ch==="comment"){
  const c=await graph(event.target,{fields:"id,from{id},message,can_comment"},token);
  if(String(c?.id)!==event.target||String(c?.from?.id)!==event.actor||c?.message!==TEST_TEXT||c?.can_comment!==true)return false;
 }
 return true;
}
async function queueTestEvents(db:any,events:ReturnType<typeof testEvents>){
 return await db.begin(async(tx:any)=>{
   const [c]=await tx`select live_enabled,messenger,comment from fanpage_care_v1.controls where id for update`;
   if(c?.live_enabled!==false||!await isolated(tx))return 0;
   const k=await current(tx);if(!k)return 0;
   const [n]=await tx`select count(*)::int n from fanpage_care_v1.meta_test_outbox where created_at>=now()-interval '1 day'`;
   if(n.n>=20)return 0;
   let queued=0;
   for(const e of events.filter(e=>channelEnabled(c,e.channel)).slice(0,20-n.n)){
     const rows=await tx`insert into fanpage_care_v1.meta_test_outbox(event_hash,page_hash,actor_hash,channel,target,event_at,knowledge_id,source_hash,answer_hash) values(${await hmac("event:"+page+":"+e.key)},${await hmac("page:"+page)},${await hmac("actor:"+e.actor)},${e.channel},${e.target},${new Date(e.time).toISOString()}::timestamptz,${k.id}::uuid,${k.source_hash},${await digest(k.answer)}) on conflict(event_hash) do nothing returning id`;
     queued+=rows.length;
   }
   return queued;
 });
}

async function reconcileTestComments(db:any){
 const post=env("CARE_META_TEST_COMMENT_POST_ID");
 if(!TARGET.test(post)||!post.startsWith(page+"_")||!ID.test(actors.comment)||actors.comment===page)return;
 const data=await graph(post,{fields:"id,from{id},comments.limit(5){id,from{id},message,created_time,can_comment}"},token);
 if(String(data?.id)!==post||String(data?.from?.id)!==page||!Array.isArray(data?.comments?.data))return;
 const changes=data.comments.data.slice(0,5).filter((row:any)=>row?.can_comment===true).map((row:any)=>({
  field:"feed",value:{item:"comment",verb:"add",from:row.from,comment_id:row.id,message:row.message,created_time:Date.parse(row.created_time)}
 }));
 const events=testEvents({object:"page",entry:[{id:page,changes}]},page,actors);
 if(!events.length)return;
 const queued=await queueTestEvents(db,events);
 if(queued)console.info("meta_test_comment_graph_reconciled count="+queued);
}

Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":origin===ORIGIN?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const json=(status:number,value:unknown)=>new Response(JSON.stringify(value),{status,headers:{...cors,"Content-Type":"application/json"}});
 const plain=(status:number,value:string)=>new Response(value,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"}});
 try{
  if(req.method==="OPTIONS")return origin===ORIGIN?new Response(null,{status:204,headers:cors}):plain(403,"FORBIDDEN");
  if(req.method==="GET"){
   const q=new URL(req.url).searchParams,challenge=q.get("hub.challenge")||"";
   if(!configured()||q.get("hub.mode")!=="subscribe"||!equal(q.get("hub.verify_token")||"",verifyToken)||!challenge||challenge.length>128||!await isolated(sql()))return plain(403,"FORBIDDEN");
   return plain(200,challenge);
  }
  if(req.method!=="POST")return plain(405,"POST only");
  const auth=req.headers.get("authorization")||"";
  // Admin path manually authenticates; this endpoint has no gateway JWT requirement because Meta cannot send a Supabase token.
  if(origin===ORIGIN){
   if(!/^Bearer\s+\S+$/i.test(auth)||!url||!key)return json(401,{error:"Cần đăng nhập."});
   const ar=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization:auth},signal:AbortSignal.timeout(7500)});
   if(!ar.ok)return json(401,{error:"Phiên không hợp lệ."});const user=await ar.json();if(!uuid.test(user?.id||""))return json(401,{error:"Phiên không hợp lệ."});const uid=user.id;
   const db=sql(),[member]=await db`select role,is_active from fanpage.members where user_id=${uid}::uuid`;
   if(!member?.is_active||member.role!=="owner")return json(403,{error:"Chỉ Owner."});
   const b=JSON.parse(dec.decode(await read(req,1000)));
   if(!b||!["status","send"].includes(b.action)||Object.keys(b).some(k=>!["action","id","hash","confirm"].includes(k)))return json(400,{error:"Yêu cầu không hợp lệ."});
   if(b.action==="status"){
    await db`select fanpage_care_v1.expire_meta_tests()`;
    const [controls]=await db`select live_enabled,messenger,comment from fanpage_care_v1.controls where id`;
    const source=await current(db);
    if(configured()&&controls?.live_enabled===false&&await isolated(db)){
     const statuses=await Promise.all(["messenger","comment"].map(async channel=>{
      try{return await graphReadiness(channel);}catch{return "graph_unavailable";}
     }));
     console.info("meta_test_readiness messenger="+statuses[0]+" comment="+statuses[1]);
     if(statuses[1]==="ready"&&channelEnabled(controls,"comment")){
      try{await reconcileTestComments(db);}catch{console.info("meta_test_comment_graph_reconcile_unavailable");}
     }
    }
    const rows=await db`select id,channel,state,event_at,answer_hash,created_at,finished_at,meta_http_status,reason,knowledge_id,source_hash from fanpage_care_v1.meta_test_outbox order by created_at desc limit 20`;
    const candidates=await Promise.all(rows.map(async r=>{const k=r.state==="pending"?await current(db,r.knowledge_id):null;const valid=!!k&&k.source_hash===r.source_hash&&await digest(k.answer)===r.answer_hash;return {id:r.id,channel:r.channel,state:r.state,event_at:r.event_at,hash:r.answer_hash,meta_http_status:r.meta_http_status,reason:r.reason,answer:valid?k.answer:null};}));
    return json(200,{channels:Object.fromEntries(['messenger','comment'].map(ch=>[ch,{enabled:channelEnabled(controls,ch),actor_configured:ID.test(actors[ch as 'messenger'|'comment'])&&actors[ch as 'messenger'|'comment']!==page}])),configured:configured(),isolated:configured()&&await isolated(db),knowledge_ready:!!source,live_send:controls?.live_enabled===true,test_only:true,test_text:TEST_TEXT,rows:candidates});
   }
   if(!configured()||b.confirm!==true||!uuid.test(b.id||"")||!/^[a-f0-9]{64}$/.test(b.hash||""))return json(409,{error:"Thiếu cấu hình Meta thử nghiệm hoặc xác nhận."});
   const prepared=await db.begin(async(tx)=>{
    const [m]=await tx`select role,is_active from fanpage.members where user_id=${uid}::uuid for share`;
    const [c]=await tx`select live_enabled,messenger,comment from fanpage_care_v1.controls where id for update`;
    if(!m?.is_active||m.role!=="owner"||c?.live_enabled!==false||!await isolated(tx))return null;
    const [r]=await tx`select * from fanpage_care_v1.meta_test_outbox where id=${b.id}::uuid for update`;
    if(!r||!channelEnabled(c,r.channel)||r.state!=="pending"||!fresh(new Date(r.event_at).getTime())||r.answer_hash!==b.hash||r.page_hash!==await hmac("page:"+page))return null;
    const actor=actors[r.channel as "messenger"|"comment"];
    if(!ID.test(actor)||r.actor_hash!==await hmac("actor:"+actor))return null;
    const k=await current(tx,r.knowledge_id);
    if(!k||k.source_hash!==r.source_hash||await digest(k.answer)!==r.answer_hash)return null;
    // An in-flight reservation can cross midnight. Keep it counted until its final outcome.
    const [count]=await tx`select count(*)::int n from fanpage_care_v1.meta_test_outbox
      where channel=${r.channel} and owner_approved_at is not null
      and (state='reserved' or greatest(owner_approved_at,finished_at)>=date_trunc('day',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')
      and (state='blocked' and reason='meta_readiness_failed'
        and meta_http_status is null and finished_at is not null) is not true`;
    if(count.n>=1)return null;
    const event={channel:r.channel,actor,target:r.target},request=metaRequest(version,page,event,k.answer,actors);
    if(!request)return null;
    await tx`update fanpage_care_v1.meta_test_outbox set state='reserved',owner_approved_by=${uid}::uuid,owner_approved_at=now() where id=${r.id}::uuid and state='pending'`;
    return {r,event,request};
   });
   if(!prepared)return json(409,{error:"Sự kiện hết hạn, trùng, sai nguồn hoặc không đủ điều kiện thử nghiệm."});
   let state="blocked",reason="meta_readiness_failed",http:number|null=null;
   try{
    if(await confirmGraph(prepared.event.channel,prepared.event)){
     const [c]=await db`select live_enabled,messenger,comment from fanpage_care_v1.controls where id`;
     const k=await current(db,prepared.r.knowledge_id);
     if(channelEnabled(c,prepared.event.channel)&&await isolated(db)&&fresh(new Date(prepared.r.event_at).getTime())&&k&&k.source_hash===prepared.r.source_hash&&await digest(k.answer)===prepared.r.answer_hash){
      state="uncertain";reason="network_or_unconfirmed_no_retry";
      const r=await fetch(prepared.request.url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(prepared.request.body),redirect:"error",signal:AbortSignal.timeout(5000)});
      http=r.status;let d;try{d=await r.json();}catch{d=null;}
      if(r.ok&&!d?.error&&((prepared.event.channel==="messenger"&&typeof d?.message_id==="string")||(prepared.event.channel==="comment"&&typeof d?.id==="string"))){state="sent";reason="meta_confirmed_test_only";}
      else if(r.status>=400&&r.status<500&&r.status!==429){state="failed";reason="meta_rejected_no_retry";}
     }else reason="source_or_guard_changed";
    }
   }catch{}
   await db.begin(async(tx)=>{await tx`select id from fanpage_care_v1.controls where id for update`;await tx`update fanpage_care_v1.meta_test_outbox set state=${state},reason=${reason},meta_http_status=${http},target=null,finished_at=now() where id=${prepared.r.id}::uuid and state='reserved'`;await tx`insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('meta_test_result',${uid}::uuid,${prepared.r.id}::uuid,${reason})`;});
   return json(200,{state,test_only:true,http_status:http,reason});
  }
  // Meta path: signed raw body only. Reject unconfigured / non-isolated page.
  if(!configured())return plain(503,"TEST_DISABLED");
  const raw=await read(req,262144),sig=req.headers.get("x-hub-signature-256")||"";
  if(!/^sha256=[a-f0-9]{64}$/.test(sig)||!equal(sig,"sha256="+await hmac(raw)))return plain(403,"FORBIDDEN");
  const payload=JSON.parse(dec.decode(raw));
  const traceId=crypto.randomUUID();
  const testPost=env("CARE_META_TEST_COMMENT_POST_ID");
  const diagnostics=[];
  if(payload?.object==="page"&&Array.isArray(payload.entry)&&TARGET.test(testPost)&&testPost.startsWith(page+"_")){
   for(const entry of payload.entry.slice(0,50)){
    if(String(entry?.id)!==page||!Array.isArray(entry?.changes))continue;
    for(const change of entry.changes.slice(0,50)){
     const value=change?.value, comment=String(value?.comment_id||""), post=String(value?.post_id||"");
     if(change?.field!=="feed"||value?.item!=="comment"||value.verb!=="add"
        ||diagnostics.length>=20)continue;
     diagnostics.push({
      comment_hash:TARGET.test(comment)?await digest(comment):null,
      post_hash:TARGET.test(post)?await digest(post):null,
      post_match:post===testPost,
      actor_match:ID.test(actors.comment)&&String(value.from?.id||"")===actors.comment,
      sample_match:value.message===TEST_TEXT,
      fresh:!!fresh(value.created_time)
     });
    }
   }
  }
  for(const evidence of diagnostics)console.info("meta_test_signed_comment "+JSON.stringify({traceId,...evidence}));
  const events=testEvents(payload,page,actors);
  if(diagnostics.length)console.info("meta_test_signed_comment_filtered "+JSON.stringify({traceId,count:events.filter(event=>event.channel==="comment").length}));
  if(!events.length)return plain(200,"OK");
  const queued=await queueTestEvents(sql(),events);
  if(diagnostics.length)console.info("meta_test_signed_comment_queued "+JSON.stringify({traceId,queued}));
  return plain(200,"OK");
 }catch{return origin===ORIGIN?json(503,{error:"Chưa xác nhận được trạng thái kiểm thử Meta. Không tự thử lại."}):plain(503,"UNAVAILABLE");}
});
