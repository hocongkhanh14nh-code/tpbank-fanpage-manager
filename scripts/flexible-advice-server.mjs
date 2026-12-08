// Candidate server adapter, not a hosted route. Independent public knowledge QA only.
// Trusted server must supply Owner authorization, an approved source repository and shared atomic ledger.
// Never call from a customer-event handler. No retry, paid fallback, auto-send or Production action.
import {prepareFlexibleDraft,reviewFlexibleDraft,sourceFallback} from "../flexible-advice-policy.mjs";
import {assessFreeOnly} from "./groq-free-readiness.mjs";
const model="openai/gpt-oss-20b";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hold=(reason,extra={})=>({status:"HOLD",reason,send:false,autoRelease:false,reviewRequired:true,inferenceCalls:0,...extra});
const validUsage=u=>Number.isSafeInteger(u?.prompt_tokens)&&u.prompt_tokens>=0&&u.prompt_tokens<=131072&&Number.isSafeInteger(u?.completion_tokens)&&u.completion_tokens>=0&&u.completion_tokens<=512;
async function bodyOf(r){
 if(!r?.ok||!r.body||!r.headers?.get("content-type")?.toLowerCase().includes("application/json"))throw Error("unverified_response");
 const reader=r.body.getReader(),chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>262144)throw Error("response_limit");chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 const b=new Uint8Array(total);let i=0;for(const c of chunks){b.set(c,i);i+=c.length}
 return JSON.parse(new TextDecoder().decode(b));
}
export async function runFlexiblePublicQA({request,requestId,authority,evidence,apiKey,repository,ledger,fetcher=fetch,clock=Date.now}={}){
 if(authority?.ownerVerified!==true||authority?.previewQaVerified!==true||authority?.customerEvent!==false||authority?.releaseEnabled!==false||!uuid.test(requestId||"")||typeof repository?.loadApprovedPublic!=="function"||typeof ledger?.reserveFreeQA!=="function"||typeof ledger?.completeAndHold!=="function"||typeof ledger?.uncertain!=="function"||typeof ledger?.cancelUndispatched!=="function")return hold("server_authority_unverified");
 // Validate scope before loading any records. The only accepted IDs refer to approved public knowledge.
 if(request?.mode!=="synthetic"||request?.scope!=="independent_public_catalog"||!Array.isArray(request.sourceIds)||request.sourceIds.length<1||request.sourceIds.length>3||!request.sourceIds.every(x=>typeof x==="string"&&/^[a-z0-9-]{1,64}$/.test(x))||Object.keys(request).length!==5||!["customer_care","sales","compliance"].includes(request.task))return hold("invalid_public_scope");
 let prepared;
 try{prepared=prepareFlexibleDraft(request,await repository.loadApprovedPublic(request.sourceIds),clock())}catch{return hold("source_unverified")}
 if(!prepared)return hold("source_unverified");
 const ready=await assessFreeOnly({evidence,apiKey,now:clock(),fetcher});
 if(ready.status!=="REVIEW_REQUIRED"||ready.credentialsAccepted!==true)return hold("free_provider_unverified");
 // Existing shared budget adapter must recheck free attestation/key binding, Owner, idempotency,
 // source versions and cap in the same transaction. A 1000 VND hold is not a billed amount.
 let reservation;
 try{reservation=await ledger.reserveFreeQA({requestId,model,sourceEvidence:prepared.evidence,ceilingVnd:1000,freeOnly:true})}catch{return hold("reservation_unverified")}
 if(reservation?.ok!==true)return hold("reservation_denied");
 let attempted=0;
 const uncertain=async reason=>{try{await ledger.uncertain(requestId)}catch{}return hold(reason,{inferenceCalls:attempted,reservedVnd:1000})};
 try{
  const fresh=prepareFlexibleDraft(request,await repository.loadApprovedPublic(request.sourceIds),clock());
  if(!fresh||JSON.stringify(fresh.evidence)!==JSON.stringify(prepared.evidence)||JSON.stringify(fresh.facts)!==JSON.stringify(prepared.facts)||!(Date.parse(evidence.expiresAt)>clock())){
   const cancelled=await ledger.cancelUndispatched(requestId);
   return hold(cancelled?.ok===true?"source_or_attestation_changed":"reservation_release_unverified");
  }
  attempted=1;
  const response=await fetcher("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({model,messages:fresh.messages,max_completion_tokens:512,reasoning_effort:"low",temperature:0,stream:false}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});
  const d=await bodyOf(response);
  if(d.model!==model||!Array.isArray(d.choices)||d.choices.length!==1||d.choices[0]?.finish_reason!=="stop"||d.choices[0]?.message?.tool_calls||d.choices[0]?.message?.function_call||!validUsage(d.usage))return uncertain("provider_result_unverified_no_retry");
  const current=await repository.loadApprovedPublic(request.sourceIds);
  const result=reviewFlexibleDraft(d.choices[0].message?.content,prepared,current,clock());
  const safe=result.status==="REVIEW_REQUIRED"?result:sourceFallback(prepared,current,clock());
  // Record only review state/usage and provenance in trusted ledger; no generated or raw text in logs.
  // Keep the existing hold pending independent billing reconciliation; never assume cost zero.
  const completed=await ledger.completeAndHold({requestId,quality:safe.quality??"held",promptTokens:d.usage.prompt_tokens,completionTokens:d.usage.completion_tokens,sourceEvidence:prepared.evidence});
  if(completed?.ok!==true)return uncertain("completion_unverified_no_retry");
  return {...safe,model,inferenceCalls:attempted,providerResponseVerified:true,semanticVerified:false,send:false,autoRelease:false,reviewRequired:true,reservedVnd:1000,settlement:"pending_billing_reconciliation"};
 }catch{return attempted?uncertain("provider_or_ledger_uncertain_no_retry"):uncertain("reservation_state_unverified")}
}
