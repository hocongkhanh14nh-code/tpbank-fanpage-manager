import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {verifySignature,verificationToken,safeEqual,hmacHex} from "./signature.js";
import {classify} from "./policy.js";
import {eligibleFaq,switches,sourceEvidenceDetails,contextProof} from "./live-faq.mjs";
import {fallbackAllowed,chooseReply} from "./safe-fallback.mjs";
import {priorBot,handoffReason} from "./followup.mjs";
import {routeBranchExplanation,branchInputAllowed} from "../_shared/branch-library/branch-router.mjs";
import {CHANNELS,TEST_REPLY,TEST_RE,ID,COMMENT_ID,enabled,scopeReady,fresh,extractEvents,exactFAQ,sensitive,sendOnce} from "./automation.js";
const secret=Deno.env.get("META_APP_SECRET")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"",version=Deno.env.get("META_GRAPH_VERSION")||"v26.0";
let db:any;
function sql(){if(!dbUrl)throw Error("UNAVAILABLE");return db??=postgres(dbUrl,{ssl:"require",max:2,prepare:false,connect_timeout:8,idle_timeout:20});}
function response(body:string,status=200){return new Response(body,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
async function account(tx:any){
 const rows=await tx`SELECT external_page_id,granted_scopes,token_vault_id FROM fanpage.publishing_accounts WHERE platform='facebook' AND connection_status='connected' AND token_vault_id IS NOT NULL`;
 return rows.length===1&&ID.test(String(rows[0].external_page_id))?rows[0]:null;
}
async function diag(tx:any,kind:string,count=1){await tx`INSERT INTO fanpage_preview_v40.diagnostics(hour_at,kind,count) VALUES(date_trunc('hour',now()),${kind},${count}) ON CONFLICT(hour_at,kind) DO UPDATE SET count=fanpage_preview_v40.diagnostics.count+excluded.count`;}
async function entries(tx:any){return tx`SELECT id,question,answer,source_url,active FROM fanpage_preview_v37.knowledge WHERE active AND valid_from<=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND valid_until>=(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ORDER BY created_at DESC LIMIT 200`;}
async function token(tx:any,a:any){const [v]=await tx`SELECT fanpage.vault_get(${a.token_vault_id}::uuid) AS token`;return typeof v?.token==="string"?v.token:null;}
async function actorHash(page:string,e:any){return hmacHex(secret,"tester-v40:"+page+":"+e.channel+":"+e.sender);}
async function resolveMissingSender(a:any,e:any){
 // Never guess an author's ID; read only for a deliberate QA challenge.
 if(e.channel!=="comment"||e.sender||!TEST_RE.test(e.text)||!fresh(e.timestamp)||!COMMENT_ID.test(e.target)||!scopeReady(a.granted_scopes,"comment")||!/^v\d+\.\d+$/.test(version))return;
 try{
 const tok=await token(sql(),a);if(!tok)return;
 const u=new URL("https://graph.facebook.com/"+version+"/"+e.target);u.searchParams.set("fields","id,from{id},message");
 const r=await fetch(u,{headers:{Authorization:"Bearer "+tok},signal:AbortSignal.timeout(4000)});const d=await r.json();
 if(r.ok&&!d.error&&String(d.id)===e.target&&d.message===e.text&&ID.test(String(d.from?.id||""))&&String(d.from.id)!==String(a.external_page_id))e.sender=String(d.from.id);
 }catch{/* fail closed */}
}
async function reserve(a:any,e:any,permit:boolean){
 const page=String(a.external_page_id),eventKey=await hmacHex(secret,"receipt-v38:"+page+":"+e.key);
 return sql().begin(async(tx:any)=>{
 const [c]=await tx`SELECT * FROM fanpage_preview_v40.controls WHERE id=true FOR UPDATE`;
 if(!c)throw Error("NO_CONTROL");
 const current=await account(tx);
 if(!current||String(current.external_page_id)!==page)return null;
 const inboundScopes=Array.isArray(current.granted_scopes)?current.granted_scopes:[];
 if(!inboundScopes.includes("pages_manage_metadata")||(e.channel==="messenger"?!inboundScopes.includes("pages_messaging"):!inboundScopes.includes("pages_read_engagement")||!inboundScopes.includes("pages_read_user_content"))){await diag(tx,"missing_inbound_scope");return null;}
 const list=await entries(tx),test=TEST_RE.test(e.text),result=test?{category:"qa_test",outcome:"handoff"}:classify(e.text,e.channel,list);
 const inserted=await tx`INSERT INTO fanpage_preview_v37.webhook_receipts(event_key,channel,category,outcome) VALUES(${eventKey},${e.channel},${result.category},${result.outcome}) ON CONFLICT(event_key) DO NOTHING RETURNING event_key`;
 if(!inserted.length){await diag(tx,"duplicate_event");return null;}
 let state="handoff",reason="no_verified_answer",knowledgeId:any=null,answer="",actor:any=null;
 if(!enabled(c,e.channel)){state="disabled";reason="switch_off";}
 else if(!scopeReady(current.granted_scopes,e.channel)){state="handoff";reason="missing_send_scope";}
 else if(!fresh(e.timestamp)){state="handoff";reason="stale_or_missing_timestamp";}
 else if(!e.sender||!ID.test(e.sender)||e.sender===page){state="handoff";reason="missing_verified_sender";}
 else if(!test&&sensitive(e.text)){state="handoff";reason="sensitive_or_uncertain";}
 else{
 actor=await actorHash(page,e);
 const [count]=await tx`SELECT count(*)::int AS n FROM fanpage_preview_v40.dispatches WHERE state IN ('reserved','sent','failed','uncertain') AND created_at>=now()-interval '1 hour'`;
 if(!permit||count.n>=20){state="rate_limited";reason="preview_rate_limit";}
 else if(test){
 const h=await hmacHex(secret,"test:"+e.text),ph=await hmacHex(secret,"page:"+page);
 const used=await tx`UPDATE fanpage_preview_v40.challenges SET used_at=now() WHERE channel=${e.channel} AND code_hash=${h} AND page_hash=${ph} AND revision=${c.revision} AND used_at IS NULL AND expires_at>now() RETURNING channel`;
 if(used.length){state="reserved";reason="explicit_test";answer=TEST_REPLY;}
 else{state="test_required";reason="invalid_or_expired_test";}
 }else{
 const [tester]=await tx`SELECT 1 FROM fanpage_preview_v40.testers WHERE channel=${e.channel} AND actor_hash=${actor} AND revision=${c.revision} AND expires_at>now()`;
 const faq=exactFAQ(e.text,e.channel,list);
 if(!tester){state="test_required";reason="not_enrolled_preview";}
 else if(faq){state="reserved";reason="approved_exact_faq";knowledgeId=faq.id;answer=faq.answer;}
 }
 }
 await tx`INSERT INTO fanpage_preview_v40.dispatches(event_key,channel,category,state,reason,knowledge_id,revision) VALUES(${eventKey},${e.channel},${result.category},${state},${reason},${knowledgeId}::uuid,${c.revision}) ON CONFLICT(event_key) DO NOTHING`;
 return state==="reserved"?{eventKey,revision:c.revision,knowledgeId,answer,actor,test,reason}:null;
 });
}
async function dispatch(a:any,e:any,r:any){
 const page=String(a.external_page_id);
 // The reservation is already committed. If delivery is ambiguous, never resend automatically.
 await sql().begin(async(tx:any)=>{
 const [c]=await tx`SELECT * FROM fanpage_preview_v40.controls WHERE id=true FOR UPDATE`;
 const [job]=await tx`SELECT state FROM fanpage_preview_v40.dispatches WHERE event_key=${r.eventKey} FOR UPDATE`;
 if(job?.state!=="reserved")return;
 const finish=async(state:string,reason:string,code:number|null=null)=>tx`UPDATE fanpage_preview_v40.dispatches SET state=${state},reason=${reason},meta_code=${code},updated_at=now() WHERE event_key=${r.eventKey}`;
 if(!c||c.revision!==r.revision||!enabled(c,e.channel)||!fresh(e.timestamp)){await finish("cancelled","switch_changed_or_stale");return;}
 const current=await account(tx);
 if(!current||String(current.external_page_id)!==page||!scopeReady(current.granted_scopes,e.channel)){await finish("cancelled","connection_changed");return;}
 let answer=r.answer;
 if(!r.test){
 const [tester]=await tx`SELECT 1 FROM fanpage_preview_v40.testers WHERE channel=${e.channel} AND actor_hash=${r.actor} AND revision=${r.revision} AND expires_at>now()`;
 const faq=exactFAQ(e.text,e.channel,await entries(tx));
 if(!tester||!faq||faq.id!==r.knowledgeId){await finish("cancelled","approval_or_test_expired");return;}answer=faq.answer;
 }
 const tok=await token(tx,current);if(!tok){await finish("failed","missing_page_token");return;}
 const sent=await sendOnce({version,page,event:e,answer,token:tok});
 await finish(sent.state,sent.reason,sent.code??null);
 if(sent.state==="sent"&&r.test){
 await tx`INSERT INTO fanpage_preview_v40.testers(channel,actor_hash,revision,expires_at) VALUES(${e.channel},${r.actor},${r.revision},now()+interval '30 minutes') ON CONFLICT(channel,actor_hash) DO UPDATE SET revision=excluded.revision,expires_at=excluded.expires_at`;
 }
 });
}

// Live FAQ is a separate, explicitly restricted mode; no customer text is stored or sent to a model.
async function liveRows(tx:any){return tx`SELECT id,version,question,answer,source_url,source_hash,status,category,visibility,approved_by,scope,valid_from,valid_until FROM fanpage_care_v1.knowledge WHERE visibility='public' AND status='approved' AND valid_from<=now() AND valid_until>now() AND scope->>'conditions_verified'='true' AND scope->>'general'='true' ORDER BY id LIMIT 201`;}
async function branchChannelEnabled(tx:any, controls:any, channel:string) {
 if(controls.branch_reference_enabled!==true)return false;
 const [config]=await tx`select library_enabled,verify_online,messenger,comment from fanpage_branch_care.controls where id for share`;
 return config?.library_enabled===true&&config.verify_online===true&&config[channel]===true;
}
async function liveReserve(a:any,e:any,permit:boolean){
 const page=String(a.external_page_id),key=await hmacHex(secret,"receipt-v38:"+page+":"+e.key),actor=await hmacHex(secret,"faq-live-actor:"+page+":"+e.channel+":"+e.sender);
 return sql().begin(async(tx:any)=>{
  const [legacy]=await tx`select * from fanpage_preview_v40.controls where id=true for update`;
  const [v1]=await tx`select * from fanpage_care_v1.controls where id for share`;
  const [c]=await tx`select * from fanpage_care_v1.faq_live_controls where id for update`;
  // Before initial activation, preserve the existing QA workflow. Once managed, never fall through to other customer replies.
  if(!c?.enabled_at)return {managed:false};
  if(!switches(c,legacy,v1,e.channel))return {managed:true};
  const current=await account(tx);
  if(!current||String(current.external_page_id)!==page||!scopeReady(current.granted_scopes,e.channel))return {managed:true};
  if(!e.sender||!ID.test(e.sender)||e.sender===page||!fresh(e.timestamp)||e.timestamp<Date.parse(c.enabled_at))return {managed:true};
  const inserted=await tx`INSERT INTO fanpage_preview_v37.webhook_receipts(event_key,channel,category,outcome) VALUES(${key},${e.channel},'faq','handoff') ON CONFLICT(event_key) DO NOTHING RETURNING event_key`;
  if(!inserted.length)return {managed:true};
  const k=eligibleFaq(e,await liveRows(tx),Date.now(),c.public_query_variants===true);
  const branch=!k&&branchInputAllowed(e.text,e.channel)&&await branchChannelEnabled(tx,c,e.channel);
  const fallback=v1.allow_fallback===true&&fallbackAllowed(e);
  const [previous]=await tx`select state,generation,outbound_hash,updated_at from fanpage_care_v1.faq_live_dispatches where actor_hash=${actor} order by created_at desc,event_key limit 1`;
  const priorHash=e.channel==="messenger"&&c.contextual_followup===true?priorBot(previous,c.generation):null;
  let state="handoff",reason=handoffReason(e.text);
  if(k||branch||fallback){
   const [n]=await tx`select count(*) filter(where created_at>=now()-interval '1 hour')::int hourly,count(*)::int daily,count(*) filter(where actor_hash=${actor})::int per_actor from fanpage_care_v1.faq_live_dispatches where state in ('reserved','sent','failed','uncertain') and created_at>=now()-interval '24 hours'`;
   if(!permit||n.hourly>=20||n.daily>=100||n.per_actor>=(priorHash?3:1)){state="rate_limited";reason="bounded_live_faq_rate";}
   else{state="reserved";reason=k?"awaiting_live_proof":branch?"awaiting_branch_reference":"awaiting_fallback_proof";}
  }
  await tx`insert into fanpage_care_v1.faq_live_dispatches(event_key,actor_hash,channel,knowledge_id,state,reason,generation,legacy_revision) values(${key},${actor},${e.channel},${k?.id??null}::uuid,${state},${reason},${c.generation},${legacy.revision})`;
  return {managed:true,job:state==="reserved"?{key,knowledge:k,branch,generation:c.generation,revision:legacy.revision,priorHash,actor}:null};
 });
}
function sameApprovedFaq(current:any, expected:any){
 return current&&current.id===expected.id&&current.version===expected.version&&
  current.source_hash===expected.source_hash&&current.answer===expected.answer&&
  current.source_url===expected.source_url&&
  (current.scope?.source_proof_mode??'raw_v1')===(expected.scope?.source_proof_mode??'raw_v1');
}
async function liveDispatch(a:any,e:any,job:any){
 const page=String(a.external_page_id);
 // Prove the exact public source before obtaining a Page token; no external inference.
 const proofSource=job.knowledge?await sourceEvidenceDetails(job.knowledge):null;
 await sql().begin(async(tx:any)=>{
  const [legacy]=await tx`select * from fanpage_preview_v40.controls where id=true for update`;
  const [v1]=await tx`select * from fanpage_care_v1.controls where id for share`;
  const [c]=await tx`select * from fanpage_care_v1.faq_live_controls where id for update`;
  const [row]=await tx`select state from fanpage_care_v1.faq_live_dispatches where event_key=${job.key} for update`;
  if(row?.state!=="reserved")return;
  const finish=async(state:string,reason:string,code:number|null=null)=>tx`update fanpage_care_v1.faq_live_dispatches set state=${state},reason=${reason},meta_code=${code},updated_at=now() where event_key=${job.key}`;
  if(!switches(c,legacy,v1,e.channel)||c.generation!==job.generation||legacy.revision!==job.revision||!fresh(e.timestamp)){await finish("cancelled","switch_or_event_changed");return;}
  const current=await account(tx);
  if(!current||String(current.external_page_id)!==page||!scopeReady(current.granted_scopes,e.channel)){await finish("handoff","meta_scope_unverified");return;}
  const k=eligibleFaq(e,await liveRows(tx),Date.now(),c.public_query_variants===true);
  if(job.knowledge?!sameApprovedFaq(k,job.knowledge):!!k){await finish("handoff","approval_changed");return;}
  let reply:{mode:string;answer:string;reason?:string}|null=job.branch?null:chooseReply({event:e,knowledge:k,verifiedSource:proofSource?.exact===true,verifiedExistence:proofSource?.existence===true,allowFallback:v1.allow_fallback===true});
  if(job.branch&&!await branchChannelEnabled(tx,c,e.channel)){await finish("handoff","branch_reference_disabled");return;}
  if(!job.branch&&!reply){await finish("handoff",k?(proofSource?.reason??"source_unverified_or_changed"):handoffReason(e.text));return;}
  if(reply?.mode==="fallback"){
   const [priorFallback]=await tx`select 1 from fanpage_care_v1.faq_live_dispatches where actor_hash=${job.actor} and event_key<>${job.key} and created_at>now()-interval '24 hours' and (reason in ('fallback_source_unverified','fallback_no_approved_answer','awaiting_fallback_proof') or state='uncertain') limit 1`;
   if(priorFallback){await finish("handoff","fallback_already_attempted");return;}
  }
  const tok=await token(tx,current);
  if(!tok){await finish("handoff","page_token_unavailable");return;}
  const appId=Deno.env.get("META_APP_ID")||"1563133192319503";
  const [newer]=await tx`select 1 from fanpage_care_v1.faq_live_dispatches n join fanpage_care_v1.faq_live_dispatches j on j.event_key=${job.key} where n.actor_hash=${job.actor} and n.created_at>j.created_at limit 1`;if(newer){await finish("handoff","newer_event_received");return;}
  if(job.priorHash){const [previous]=await tx`select state,generation,outbound_hash,updated_at from fanpage_care_v1.faq_live_dispatches where actor_hash=${job.actor} and event_key<>${job.key} order by created_at desc,event_key limit 1`;if(c.contextual_followup!==true||priorBot(previous,c.generation)!==job.priorHash){await finish("handoff","conversation_changed");return;}}
  const proof=await contextProof({version,page,appId,e,token:tok,priorHash:job.priorHash,includePostText:job.branch===true,hashOutbound:(id:string)=>hmacHex(secret,"faq-live-outbound:"+page+":"+id)});
  if(!proof.ok){await finish("handoff",proof.reason);return;}
  if(job.branch){
   const rows=await tx`select id,topic,version,source_url,final_url,content_hash,transport_hash,checked_at,fresh_until,current,held,
    case when content_hash=encode(sha256(convert_to(content,'UTF8')),'hex') then content else null end as content
    from fanpage_branch_care.branch_source_versions where current order by topic limit 10 for share`;
   const decision=routeBranchExplanation(e.text,e.channel,rows,Date.now(),proof.postText??"");
   if(decision.route==="official_reference"&&decision.answer)reply={mode:"reference",reason:"branch_verified_public_reference",answer:"Trợ lý TPBank Phú Quốc: "+decision.answer};
  }
  if(!reply){await finish("handoff","branch_staff_support");return;}
  // Re-check source approval under shared row lock and strict event freshness immediately before send.
  if(k){const [locked]=await tx`select * from fanpage_care_v1.knowledge where id=${k.id}::uuid for share`;
   const final=eligibleFaq(e,[locked].filter(Boolean),Date.now(),c.public_query_variants===true);
   if(!sameApprovedFaq(final,k)){await finish("handoff","approval_changed");return;}}
  if(!fresh(e.timestamp)||e.timestamp>Date.now()||reply.mode==="fallback"&&(v1.allow_fallback!==true||!fallbackAllowed(e))){await finish("handoff","approval_changed");return;}
  const sent=await sendOnce({version,page,event:e,answer:reply.answer,token:tok});
  await finish(sent.state,sent.state==="sent"&&reply.mode!=="faq"?(reply.reason??sent.reason):sent.reason,sent.code??null);
  if(sent.state==="sent"&&e.channel==="messenger"&&"messageId" in sent&&typeof sent.messageId==="string"){await tx`update fanpage_care_v1.faq_live_dispatches set outbound_hash=${await hmacHex(secret,"faq-live-outbound:"+page+":"+sent.messageId)} where event_key=${job.key} and state='sent'`;}
  if(sent.state!=="sent"){
   await tx`update fanpage_care_v1.faq_live_controls set enabled=false,generation=generation+1,updated_at=now(),stop_reason='meta_send_failed_or_uncertain' where id`;
   await tx`insert into fanpage_care_v1.audit(action,actor,reason_code) values('faq_live_circuit_breaker',null,'meta_send_failed_or_uncertain')`;
  }
 });
}

Deno.serve(async(req:Request)=>{
 try{
 if(!secret||!dbUrl)return response("NOT_CONFIGURED",503);
 if(req.method==="GET"){
 const u=new URL(req.url),challenge=u.searchParams.get("hub.challenge")||"";
 if(u.searchParams.get("hub.mode")!=="subscribe"||!challenge||challenge.length>128||!safeEqual(u.searchParams.get("hub.verify_token"),await verificationToken(secret)))return response("FORBIDDEN",403);
 await sql()`INSERT INTO fanpage_preview_v37.webhook_checks(id,verified_at) VALUES(true,now()) ON CONFLICT(id) DO UPDATE SET verified_at=now()`;return response(challenge);
 }
 if(req.method!=="POST")return response("METHOD_NOT_ALLOWED",405);
 if(Number(req.headers.get("content-length")||0)>262144)return response("TOO_LARGE",413);
 const reader=req.body?.getReader();if(!reader)return response("INVALID",400);
 const chunks:Uint8Array[]=[];let total=0;
 for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>262144){await reader.cancel();return response("TOO_LARGE",413);}chunks.push(value);}
 const raw=new Uint8Array(total);let offset=0;for(const ch of chunks){raw.set(ch,offset);offset+=ch.length;}
 if(!await verifySignature(secret,raw,req.headers.get("x-hub-signature-256")))return response("FORBIDDEN",403);
 let payload:any;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch{return response("INVALID",400);}
 const checked=await sql()`SELECT verified_at FROM fanpage_preview_v37.webhook_checks WHERE id=true`;
 const a=await account(sql());if(!a||!checked.length){await diag(sql(),"not_connected_or_verified");return response("EVENT_RECEIVED");}
 const page=String(a.external_page_id),parsed=extractEvents(payload,page);
 for(const [kind,count] of Object.entries(parsed.counts))await diag(sql(),kind,Number(count));
 let attempted=0;
 for(const e of parsed.events){
 if(!TEST_RE.test(e.text)){const live=await liveReserve(a,e,attempted<1);if(live.managed){if(live.job){attempted++;await liveDispatch(a,e,live.job);}continue;}}
 if(!e.sender&&TEST_RE.test(e.text))await resolveMissingSender(a,e);
 const r=await reserve(a,e,attempted<2);
 if(r){attempted++;await dispatch(a,e,r);}
 }
 await sql()`UPDATE fanpage_care_v1.faq_live_dispatches SET state='uncertain',reason='interrupted_no_retry',updated_at=now() WHERE state='reserved' AND created_at<now()-interval '2 minutes'`;
 await sql()`UPDATE fanpage_preview_v40.dispatches SET state='uncertain',reason='interrupted_no_retry',updated_at=now() WHERE state='reserved' AND created_at<now()-interval '2 minutes'`;
 await sql()`DELETE FROM fanpage_preview_v40.dispatches WHERE created_at<now()-interval '7 days'`;
 await sql()`DELETE FROM fanpage_preview_v40.diagnostics WHERE hour_at<now()-interval '7 days'`;
 await sql()`DELETE FROM fanpage_preview_v40.testers WHERE expires_at<=now()`;
 await sql()`DELETE FROM fanpage_preview_v40.challenges WHERE expires_at<=now()`;
 await sql()`DELETE FROM fanpage_preview_v37.webhook_receipts WHERE received_at<now()-interval '7 days'`;
 return response("EVENT_RECEIVED");
 }catch(e){console.error("fanpage-webhook-v40 failure",e instanceof Error?e.name:"unknown");return response("TEMPORARILY_UNAVAILABLE",503);}
});
