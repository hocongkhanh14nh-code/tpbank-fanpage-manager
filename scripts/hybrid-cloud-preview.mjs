// Preview-only fixture runner; no real HTTP, API key, arbitrary payload, callback or provider activation.
import {buildProviderCandidate,estimateProviderCeiling,fallbackCandidate} from "../hybrid-ai-policy.mjs";
import {reserveAtomic,settleAtomic} from "./agent-preview-store.mjs";
export async function simulateCloud({directory,id,task,provider="groq",price,fixture="success",primaryStatus,allowFallback=false,now=Date.now()}={}){
 const result=(status,reason,extra={})=>({status,reason,externalCalls:0,send:false,autoRelease:false,...extra});
 if(!["success","timeout","not_dispatched"].includes(fixture)||!["groq","openai"].includes(provider))return result("HOLD","invalid_fixture");
 if(provider==="openai"&&!fallbackCandidate(task,primaryStatus,allowFallback))return result("HOLD","fallback_not_authorized");
 const candidate=buildProviderCandidate(task,provider),ceiling=estimateProviderCeiling(task,provider,price,now);
 if(!candidate||ceiling===null)return result("HOLD","provider_or_data_unverified");
 const reserved=await reserveAtomic(directory,id,ceiling);
 if(!reserved.ok)return result("HOLD","budget_or_duplicate");
 if(fixture==="not_dispatched"){
  const settled=await settleAtomic(directory,id,0,"cancelled");
  return result(settled.ok?"NOT_DISPATCHED":"HOLD","fixture_pre_dispatch",{reservedVnd:ceiling,settled: settled.ok});
 }
 if(fixture==="timeout"){
  const settled=await settleAtomic(directory,id,0,"uncertain");
  return result("HOLD","uncertain_charge_no_retry",{reservedVnd:ceiling,settled: settled.ok});
 }
 // Fixture is never real provider usage. Keep its response review-only; real invoices need independent reconciliation.
 const settled=await settleAtomic(directory,id,ceiling,"charged");
 return result(settled.ok?"REVIEW_REQUIRED":"HOLD","fixture_only",{reservedVnd:ceiling,settled:settled.ok,model:candidate.body.model});
}
