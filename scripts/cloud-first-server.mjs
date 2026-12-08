// Server-side Cloud transport candidate. Not imported by PWA/webhook or registered as an endpoint.
// Trusted callers must supply an authorized, transactional shared ledger, never browser-provided flags.
// Only fixed public task enums enter the provider body. Tests inject fake fetch; no real calls in CI.
import {buildProviderCandidate,estimateProviderCeiling,fallbackCandidate} from "../hybrid-ai-policy.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const out=(status,reason,extra={})=>({status,reason,send:false,autoRelease:false,...extra});
const int=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
async function boundedJson(r){
 if(!r?.ok||!r.body||!r.headers?.get("content-type")?.toLowerCase().includes("application/json"))throw Error("provider_unverified");
 const reader=r.body.getReader();const chunks=[];let n=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>262144)throw Error("response_limit");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
function parseResult(d,p){
 if(p==="groq"){
  if(!Array.isArray(d?.choices)||d.choices.length!==1||d.choices[0]?.finish_reason!=="stop"||d.choices[0]?.message?.tool_calls||d.choices[0]?.message?.function_call)return null;
  return {model:d.model,text:d.choices[0]?.message?.content,input:d.usage?.prompt_tokens,output:d.usage?.completion_tokens};
 }
 if(d?.status!=="completed"||!Array.isArray(d.output))return null;
 const items=d.output.filter(x=>x.type==="message");
 if(d.output.some(x=>!["message","reasoning"].includes(x.type))||items.length!==1||items[0].role!=="assistant"||!Array.isArray(items[0].content)||items[0].content.length!==1||items[0].content[0].type!=="output_text")return null;
 return {model:d.model,text:items[0].content[0].text,input:d.usage?.input_tokens,output:d.usage?.output_tokens};
}
export async function runPublicCloudTask({task,provider="groq",requestId,primaryStatus,allowFallback=false,authority,ledger,price,apiKey,fetcher=fetch,now=Date.now()}={}){
 // All adapters must be supplied by a trusted server; the actual hosted entrypoint remains absent.
 if(authority?.enabled!==true||authority?.scope!=="independent_public_catalog"||authority?.ownerVerified!==true||authority?.releaseVerified!==true||!uuid.test(requestId||"")||typeof apiKey!=="string"||apiKey.length<10||apiKey.length>512||!/^[A-Za-z0-9_\-.]+$/.test(apiKey)||typeof ledger?.reserve!=="function"||typeof ledger?.uncertain!=="function"||typeof ledger?.settle!=="function")return out("HOLD","server_activation_unverified",{externalCalls:0});
 if(provider==="openai"&&!fallbackCandidate(task,primaryStatus,allowFallback))return out("HOLD","fallback_not_authorized",{externalCalls:0});
 const candidate=buildProviderCandidate(task,provider),ceiling=estimateProviderCeiling(task,provider,price,now);
 if(!candidate||ceiling===null)return out("HOLD","data_or_price_unverified",{externalCalls:0});
 // reserve must atomically recheck the server's price/config, Owner, and shared monthly cap; never use the Preview file ledger.
 let reservation;try{reservation=await ledger.reserve({requestId,provider,model:candidate.body.model,ceiling,price});}catch{return out("HOLD","reservation_failed",{externalCalls:0});}
 if(reservation?.ok!==true)return out("HOLD","reservation_denied",{externalCalls:0});
 let attempted=0;
 const uncertain=async(reason)=>{try{await ledger.uncertain(requestId);}catch{}return out("HOLD",reason,{externalCalls:attempted,reservedVnd:ceiling});};
 try{
  attempted++;
  const r=await fetcher(candidate.endpoint,{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(candidate.body),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000)});
  const d=await boundedJson(r),p=parseResult(d,provider);
  const maxInput=provider==="groq"?131072:1050000;
  if(!p||p.model!==candidate.body.model||typeof p.text!=="string"||!p.text.trim()||p.text.length>8000||!int(p.input,maxInput)||!int(p.output,512))return uncertain("response_or_usage_unverified_no_retry");
  // Charge conservatively using verified price including buffer, not provider-provided currency.
  const charge=Math.ceil((p.input*price.inputVndPerMillion+p.output*price.outputVndPerMillion)*price.bufferBps/1e10);
  if(!int(charge,ceiling))return uncertain("cost_unverified_no_retry");
  const settled=await ledger.settle({requestId,actualVnd:charge});
  if(settled?.ok!==true)return uncertain("settlement_unverified_no_retry");
  // Untrusted model output: never executed, never sent, never automatically saved/published.
  // Suppress obvious unsafe output before returning even a review draft.
  if(/\b(?:otp|cccd|cvv|cvc)\b|mat khau|password|https?:\/\/|<[^>]*>|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\d(?:[\s().-]*\d){7,}/i.test(p.text.normalize("NFD").replace(/[\u0300-\u036f]/g,"")))return out("HOLD","output_review_blocked",{externalCalls:attempted,chargedVnd:charge});
  return out("REVIEW_REQUIRED","public_draft_unverified",{externalCalls:attempted,chargedVnd:charge,draft:p.text,reviewRequired:true});
 }catch{return uncertain("provider_or_settlement_uncertain_no_retry");}
}
