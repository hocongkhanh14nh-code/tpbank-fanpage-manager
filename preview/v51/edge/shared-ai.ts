import {MODEL,readiness,marketingInput,reviewRequest,answerRequest,parseAdvisory,localizeReview,semanticCandidates,semanticRequest,parseSemantic} from "./shared-ai-policy.mjs";
import {retrieve} from "./kb-policy.js";
import {vnToday} from "./qa-policy.js";
import {fingerprint,makeFreeConfig,freeState,pauseUntil} from "./free-first.mjs";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
async function sharedState(tx:any,apiKey:string,lock=false){
 const [c]=lock?await tx`SELECT cap_vnd,external_data_authorized,allow_fallback,live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`:await tx`SELECT cap_vnd,external_data_authorized,allow_fallback,live_enabled FROM fanpage_care_v1.controls WHERE id`;
 const [p]=lock?await tx`SELECT enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR SHARE`:await tx`SELECT enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL}`;
 const [budget]=await tx`SELECT cap_vnd,spent_vnd,reserved_vnd FROM fanpage_care_v1.monthly_budget WHERE month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
 return readiness(c,p,budget,!!apiKey,Date.now(),await fingerprint(apiKey));
}
async function semanticCurrent(tx:any,uid:string,snapshot:any){
 if(!Array.isArray(snapshot)||snapshot.length<1||snapshot.length>5)return false;
 const day=vnToday();
 const rows=await tx`SELECT id,version,sha256,updated_at FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND classification='public' AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date ORDER BY id FOR SHARE`;
 return rows.length===snapshot.length&&snapshot.every((s:any)=>rows.some((r:any)=>r.id===s.id&&r.version===s.version&&r.sha256===s.sha256&&new Date(r.updated_at).toISOString()===s.updated_at));
}
export async function handleSharedAi(db:any,uid:string,b:any){
 const key=Deno.env.get("CARE_GROQ_API_KEY")||"";
 const action=b.action;
 if(!["ai_readiness","ai_marketing_review","ai_kb_answer","ai_free_activate","ai_free_pause"].includes(action))throw Error("INVALID");
 const allowed=action==="ai_readiness"||action==="ai_free_pause"?["action","scope"]:action==="ai_free_activate"?["action","scope","confirm_free","confirm_retention","confirm_key","confirm_no_upgrade"]:action==="ai_marketing_review"?["action","scope","id","expected_updated_at","mode","confirm_public"]:["action","scope","query","confirm_public","semantic"];
 if(Object.keys(b).some(k=>!allowed.includes(k)))throw Error("INVALID");
 const actor=async(tx:any)=>{const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${uid}::uuid FOR SHARE`;if(!m?.is_active||!["owner","admin"].includes(m.role))throw Error("FORBIDDEN");};
 if(action==="ai_readiness")return await db.begin(async(tx:any)=>{await actor(tx);return {shared:true,...await sharedState(tx,key)};});
 if(action==="ai_free_activate"||action==="ai_free_pause"){
  // Record the actual authenticated owner, never impersonate a prior probe actor.
  const owner=async(tx:any)=>{const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${uid}::uuid FOR SHARE`;if(!m?.is_active||m.role!=="owner")throw Error("FORBIDDEN");};
  if(action==="ai_free_pause")return await db.begin(async(tx:any)=>{
   await owner(tx);
   const [c]=await tx`SELECT live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;if(!c||c.live_enabled)throw Error("DISABLED");
   await tx`UPDATE fanpage_care_v1.providers SET enabled=false WHERE provider='groq' AND model=${MODEL} AND price_bound->>'mode'='free_only'`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,reason_code) VALUES('free_first_paused',${uid}::uuid,'owner_preview_pause')`;
   return {status:"PAUSED",called:false};
  });
  if(!key||!["confirm_free","confirm_retention","confirm_key","confirm_no_upgrade"].every(k=>b[k]===true))throw Error("INVALID");
  await db.begin(owner);
  // Metadata only. It confirms key/model, not subscription or zero retention.
  let models:any;try{const r=await fetch("https://api.groq.com/openai/v1/models",{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(6500)});if(!r.ok)return {status:"BLOCKED",reasons:["provider_metadata_failed"],called:false};models=await r.json();}catch{return {status:"BLOCKED",reasons:["provider_metadata_failed"],called:false};}
  if(!Array.isArray(models?.data)||!models.data.some((m:any)=>m.id===MODEL))return {status:"BLOCKED",reasons:["provider_model_unavailable"],called:false};
  const keyFp=await fingerprint(key),cfg=makeFreeConfig(keyFp);
  return await db.begin(async(tx:any)=>{
   await owner(tx);
   const [c]=await tx`SELECT cap_vnd,live_enabled FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
   if(!c||c.live_enabled||Number(c.cap_vnd)<0||Number(c.cap_vnd)>150000)throw Error("DISABLED");
   const [probe]=await tx`SELECT state FROM fanpage_care_v1.provider_probe WHERE id`;
   if(probe?.state!=="passed")return {status:"BLOCKED",reasons:["provider_probe_required"],called:false};
   const [old]=await tx`SELECT price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR UPDATE`;
   const blocked=Date.parse(old?.price_bound?.blockedUntil);if(Number.isFinite(blocked)&&blocked>Date.now())return {status:"BLOCKED",reasons:["provider_cooldown"],retry_at:new Date(blocked).toISOString(),called:false};
   // No paid provider config is silently converted.
   if(old&&old.price_bound?.mode!=="free_only")return {status:"BLOCKED",reasons:["existing_provider_review"],called:false};
   await tx`INSERT INTO fanpage_care_v1.providers(provider,model,enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound) VALUES('groq',${MODEL},true,true,${uid}::uuid,clock_timestamp(),${cfg.verifiedUntil}::timestamptz,${JSON.stringify(cfg)}::text::jsonb) ON CONFLICT(provider,model) DO UPDATE SET enabled=true,data_authorized=true,approved_by=excluded.approved_by,approved_at=excluded.approved_at,price_valid_until=excluded.price_valid_until,price_bound=excluded.price_bound`;
   await tx`UPDATE fanpage_care_v1.controls SET external_data_authorized=true,revision=revision+1,updated_at=clock_timestamp() WHERE id AND NOT live_enabled`;
   await tx`INSERT INTO fanpage_care_v1.audit(action,actor,reason_code) VALUES('free_first_attested',${uid}::uuid,'owner_free_only_12h_public_preview')`;
   return {status:"ACTIVATED",called:false,expires_at:cfg.verifiedUntil};
  });
 }
 if(b.confirm_public!==true||("semantic" in b&&typeof b.semantic!=="boolean"))throw Error("INVALID");
 const semantic=action==="ai_kb_answer"&&b.semantic===true;
 const prepared=await db.begin(async(tx:any)=>{
  await actor(tx);
  // Same controls lock order as Customer Service reserve_cost; atomic shared cap.
  const state=await sharedState(tx,key,true);
  if(!state.ready)return {kind:"blocked",state};
  await tx`SELECT pg_advisory_xact_lock(hashtextextended('v51-ai:'||${uid},0))`;
  let input:any,request:any,itemId:string|null=null,purpose:string,source:any=null,version:string|null=null;
  if(action==="ai_marketing_review"){
   if(!uuid.test(b.id||"")||typeof b.expected_updated_at!=="string"||!Number.isFinite(Date.parse(b.expected_updated_at)))throw Error("INVALID");
   const [item]=await tx`SELECT id,title,body,tags,status,updated_at FROM fanpage_v51_preview.items WHERE id=${b.id}::uuid AND owner_id=${uid}::uuid FOR SHARE`;
   if(!item)throw Error("NOT_FOUND");
   version=new Date(item.updated_at).toISOString();if(version!==new Date(b.expected_updated_at).toISOString())throw Error("STALE");
   input=marketingInput(item,b.mode,b.confirm_public);if(!input)return {kind:"unsafe"};
   purpose="marketing_review";itemId=item.id;request=reviewRequest(input);
  }else{
   if(typeof b.query!=="string"||!b.query.trim()||b.query.length>300)throw Error("INVALID");
   const day=vnToday();
   const docs=await tx`SELECT id,name,version,source,sha256,updated_at,classification,content AS text,approved,active,archived,valid_from::text,valid_until::text FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND classification='public' AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date`;
   const hits=retrieve(docs.map((d:any)=>({...d,validFrom:d.valid_from,validUntil:d.valid_until})),b.query,day);
   if(semantic){
    if(hits.status==="review_conflict")return {kind:"no_evidence",reason:"review_conflict"};
    const selected=semanticCandidates(docs,b.query,hits.hits.map((h:any)=>h.id),day);
    if(!selected)return {kind:"no_evidence",reason:"semantic_scope_not_supported"};
    input=selected.input;source=selected.sources;request=semanticRequest(input);purpose="kb_answer";
   }else{
   if(hits.status!=="review_evidence"||!hits.hits.length)return {kind:"no_evidence",reason:hits.status};
   const h=hits.hits[0],excerpt=docs.find((d:any)=>d.id===h.id)?.text?.trim();
   // Do not send truncated documents which could omit conditions. Longer sources require human review.
   if(typeof excerpt!=="string"||excerpt.length>1800)return {kind:"no_evidence",reason:"full_source_required"};
   input={query:b.query,excerpt};request=answerRequest(b.query,excerpt);if(!request)return {kind:"unsafe"};
   source={id:h.id,name:h.name,version:h.version,url:h.source,sha256:docs.find((d:any)=>d.id===h.id)?.sha256};purpose="kb_answer";
   }
  }
  const jobKey=await hash(JSON.stringify([semantic?"semantic-selection-r1":"source-preserving-r1",purpose,itemId,version,source,input,vnToday()]));
  const [existing]=await tx`SELECT request_id,state,result,ceiling_vnd FROM fanpage_v51_preview.shared_ai_jobs WHERE owner_id=${uid}::uuid AND job_key=${jobKey}`;
  if(existing)return {kind:existing.state==="complete"?"cached":"uncertain",result:existing.state==="complete"&&purpose==="marketing_review"?localizeReview(existing.result):existing.result,request_id:existing.request_id,ceiling:existing.ceiling_vnd};
  const [daily]=await tx`SELECT count(*)::int n FROM fanpage_v51_preview.shared_ai_jobs WHERE owner_id=${uid}::uuid AND created_at>=date_trunc('day',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'`;
  if(daily.n>=20)return {kind:"daily_limit"};
  const requestId=crypto.randomUUID(),ceiling=state.ceiling_vnd;
  if(!Number.isSafeInteger(ceiling)||!ceiling)return {kind:"blocked",state};
  const [reserved]=await tx`SELECT fanpage_care_v1.reserve_cost(${requestId}::uuid,'groq',${MODEL},${ceiling},false) AS ok`;
  if(!reserved?.ok)return {kind:"budget_blocked"};
  await tx`INSERT INTO fanpage_v51_preview.shared_ai_jobs(owner_id,job_key,request_id,purpose,item_id,ceiling_vnd) VALUES(${uid}::uuid,${jobKey},${requestId}::uuid,${purpose},${itemId}::uuid,${ceiling})`;
  await tx`INSERT INTO fanpage_care_v1.audit(action,actor,entity,reason_code) VALUES('provider_reserved',${uid}::uuid,${requestId}::uuid,${purpose==='marketing_review'?'v51_public_marketing_review':'v51_public_kb_answer'})`;
  return {kind:"prepared",requestId,request,purpose,input,ceiling,source,version};
 });
 if(prepared.kind==="blocked")return {status:"BLOCKED",...prepared.state,called:false};
 if(prepared.kind==="cached")return {status:"CACHED",result:prepared.result,request_id:prepared.request_id,reserved_vnd:Number(prepared.ceiling),called:false};
 if(prepared.kind!=="prepared")return {status:prepared.kind.toUpperCase(),called:false,review_required:true};
 let result:any,called=false;
 try{
  // A second check prevents sending after a queued reservation outlives approval.
  const current=await db.begin(async(tx:any)=>{
    await actor(tx);
    if(semantic&&!(await semanticCurrent(tx,uid,prepared.source)))throw Error("STALE");
    return sharedState(tx,key);
   });
  // The reserved amount is already deducted. Recheck authorization and provider, not free remaining capacity.
  if(current.reasons.some((x:string)=>x!=="budget_blocked"))throw Error("free_guard_changed");
  called=true;
  const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(prepared.request),signal:AbortSignal.timeout(15000)});
  if(!response.ok){
   const until=pauseUntil(response.status,response.headers.get("retry-after"));
   if(until)await db.begin(async(tx:any)=>{
    await tx`SELECT id FROM fanpage_care_v1.controls WHERE id FOR UPDATE`;
    await tx`UPDATE fanpage_care_v1.providers SET price_bound=jsonb_set(price_bound,'{blockedUntil}',to_jsonb(greatest(coalesce((price_bound->>'blockedUntil')::timestamptz,'-infinity'::timestamptz),${until}::timestamptz)::text)) WHERE provider='groq' AND model=${MODEL} AND price_bound->>'mode'='free_only'`;
   });
   throw Error("provider_error");
  }
  const data=await response.json();
  if(semantic){
   const {source_slot,...review}=parseSemantic(data?.choices?.[0]?.message?.content,prepared.input);
   result={...review,source:source_slot===null?null:prepared.source[source_slot-1],content_updated_at:null};
  }else result={...parseAdvisory(data?.choices?.[0]?.message?.content,prepared.purpose,prepared.input),source:prepared.source,content_updated_at:prepared.version};
 }catch{
  await db.begin(async(tx:any)=>{await tx`SELECT fanpage_care_v1.settle_cost(${prepared.requestId}::uuid,NULL,false)`;await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='uncertain',finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;});
  return {status:"UNCERTAIN",called,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
 }
 const stillCurrent=await db.begin(async(tx:any)=>{
  // Hold full reserve until independently reconciled provider billing, even after success.
  await tx`SELECT fanpage_care_v1.settle_cost(${prepared.requestId}::uuid,NULL,false)`;
  const [member]=await tx`SELECT is_active,role FROM fanpage.members WHERE user_id=${uid}::uuid`;
  let current=!!member?.is_active&&["owner","admin"].includes(member.role);
  if(prepared.purpose==="marketing_review"){
   const [item]=await tx`SELECT updated_at FROM fanpage_v51_preview.items WHERE id=(SELECT item_id FROM fanpage_v51_preview.shared_ai_jobs WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid) AND owner_id=${uid}::uuid FOR SHARE`;
   current=current&&!!item&&new Date(item.updated_at).toISOString()===prepared.version;
  }else if(semantic){current=current&&await semanticCurrent(tx,uid,prepared.source);}
  else{
   const day=vnToday(),[doc]=await tx`SELECT id FROM fanpage_v51_preview.documents WHERE id=${prepared.source.id}::uuid AND owner_id=${uid}::uuid AND version=${prepared.source.version} AND sha256=${prepared.source.sha256} AND classification='public' AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date FOR SHARE`;
   current=current&&!!doc;
  }
  if(!current){await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='uncertain',finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;return false;}
  await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='complete',result=${JSON.stringify(result)}::text::jsonb,finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;
  return true;
 });
 if(!stillCurrent)return {status:"STALE",called:true,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
 return {status:"UNVERIFIED",called:true,result,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
}
