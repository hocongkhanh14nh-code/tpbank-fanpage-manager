import {MODEL,readiness,marketingInput,reviewRequest,answerRequest,parseAdvisory} from "./shared-ai-policy.mjs";
import {retrieve} from "./kb-policy.js";
import {vnToday} from "./qa-policy.js";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
async function sharedState(tx:any,apiKey:string,lock=false){
 const [c]=lock?await tx`SELECT cap_vnd,external_data_authorized,allow_fallback FROM fanpage_care_v1.controls WHERE id FOR UPDATE`:await tx`SELECT cap_vnd,external_data_authorized,allow_fallback FROM fanpage_care_v1.controls WHERE id`;
 const [p]=lock?await tx`SELECT enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL} FOR SHARE`:await tx`SELECT enabled,data_authorized,approved_by,approved_at,price_valid_until,price_bound FROM fanpage_care_v1.providers WHERE provider='groq' AND model=${MODEL}`;
 const [budget]=await tx`SELECT cap_vnd,spent_vnd,reserved_vnd FROM fanpage_care_v1.monthly_budget WHERE month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
 return readiness(c,p,budget,!!apiKey);
}
export async function handleSharedAi(db:any,uid:string,b:any){
 const key=Deno.env.get("CARE_GROQ_API_KEY")||"";
 const action=b.action;
 if(!["ai_readiness","ai_marketing_review","ai_kb_answer"].includes(action))throw Error("INVALID");
 const allowed=action==="ai_readiness"?["action","scope"]:action==="ai_marketing_review"?["action","scope","id","expected_updated_at","mode","confirm_public"]:["action","scope","query","confirm_public"];
 if(Object.keys(b).some(k=>!allowed.includes(k)))throw Error("INVALID");
 const actor=async(tx:any)=>{const [m]=await tx`SELECT role,is_active FROM fanpage.members WHERE user_id=${uid}::uuid FOR SHARE`;if(!m?.is_active||!["owner","admin"].includes(m.role))throw Error("FORBIDDEN");};
 if(action==="ai_readiness")return await db.begin(async(tx:any)=>{await actor(tx);return {shared:true,...await sharedState(tx,key)};});
 if(b.confirm_public!==true)throw Error("INVALID");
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
   const docs=await tx`SELECT id,name,version,source,sha256,classification,content AS text,approved,active,archived,valid_from::text,valid_until::text FROM fanpage_v51_preview.documents WHERE owner_id=${uid}::uuid AND classification='public' AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date`;
   const hits=retrieve(docs.map((d:any)=>({...d,validFrom:d.valid_from,validUntil:d.valid_until})),b.query,day);
   if(hits.status!=="review_evidence"||!hits.hits.length)return {kind:"no_evidence",reason:hits.status};
   const h=hits.hits[0],excerpt=hits.hits.filter((x:any)=>x.id===h.id).map((x:any)=>x.excerpt).join("\n").slice(0,3000);
   input={query:b.query,excerpt};request=answerRequest(b.query,excerpt);if(!request)return {kind:"unsafe"};
   source={id:h.id,name:h.name,version:h.version,url:h.source,sha256:docs.find((d:any)=>d.id===h.id)?.sha256};purpose="kb_answer";
  }
  const jobKey=await hash(JSON.stringify([purpose,itemId,version,source,input,vnToday()]));
  const [existing]=await tx`SELECT request_id,state,result,ceiling_vnd FROM fanpage_v51_preview.shared_ai_jobs WHERE owner_id=${uid}::uuid AND job_key=${jobKey}`;
  if(existing)return {kind:existing.state==="complete"?"cached":"uncertain",result:existing.result,request_id:existing.request_id,ceiling:existing.ceiling_vnd};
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
 let result:any;
 try{
  const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(prepared.request),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("provider_error");
  const data=await response.json();
  result={...parseAdvisory(data?.choices?.[0]?.message?.content,prepared.purpose,prepared.input),source:prepared.source,content_updated_at:prepared.version};
 }catch{
  await db.begin(async(tx:any)=>{await tx`SELECT fanpage_care_v1.settle_cost(${prepared.requestId}::uuid,NULL,false)`;await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='uncertain',finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;});
  return {status:"UNCERTAIN",called:true,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
 }
 const stillCurrent=await db.begin(async(tx:any)=>{
  // Hold full reserve until independently reconciled provider billing, even after success.
  await tx`SELECT fanpage_care_v1.settle_cost(${prepared.requestId}::uuid,NULL,false)`;
  const [member]=await tx`SELECT is_active,role FROM fanpage.members WHERE user_id=${uid}::uuid`;
  let current=!!member?.is_active&&["owner","admin"].includes(member.role);
  if(prepared.purpose==="marketing_review"){
   const [item]=await tx`SELECT updated_at FROM fanpage_v51_preview.items WHERE id=(SELECT item_id FROM fanpage_v51_preview.shared_ai_jobs WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid) AND owner_id=${uid}::uuid FOR SHARE`;
   current=current&&!!item&&new Date(item.updated_at).toISOString()===prepared.version;
  }else{
   const day=vnToday(),[doc]=await tx`SELECT id FROM fanpage_v51_preview.documents WHERE id=${prepared.source.id}::uuid AND owner_id=${uid}::uuid AND version=${prepared.source.version} AND sha256=${prepared.source.sha256} AND classification='public' AND approved AND active AND NOT archived AND valid_from<=${day}::date AND valid_until>=${day}::date FOR SHARE`;
   current=current&&!!doc;
  }
  if(!current){await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='uncertain',finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;return false;}
  await tx`UPDATE fanpage_v51_preview.shared_ai_jobs SET state='complete',result=${JSON.stringify(result)}::jsonb,finished_at=clock_timestamp() WHERE request_id=${prepared.requestId}::uuid AND owner_id=${uid}::uuid AND state='reserved'`;
  return true;
 });
 if(!stillCurrent)return {status:"STALE",called:true,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
 return {status:"UNVERIFIED",called:true,result,request_id:prepared.requestId,reserved_vnd:prepared.ceiling,review_required:true};
}
