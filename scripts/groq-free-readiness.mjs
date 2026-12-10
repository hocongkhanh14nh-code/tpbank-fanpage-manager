// Groq Free-only readiness. No dispatch, no billing changes and no activation token.
// Evidence must be supplied by the trusted server after Owner review, never by a browser.
// The existing paid Cloud gate is unchanged; a Free screenshot is not a paid hard-cap attestation.
import {probeProvider} from "./provider-entitlement.mjs";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const fields=["plan","globalZdr","noUpgrade","dedicatedKeyFingerprint","observedAt","expiresAt"];
const exact=(x)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const hold=(reason)=>({mode:"groq_free_only",status:"HOLD",reason,paidFallback:false,upgrade:false,activationAllowed:false,inferenceCalls:0});
export async function assessFreeOnly({evidence,apiKey,now=Date.now(),fetcher=fetch}={}){
 if(!exact(evidence)||evidence.plan!=="free"||evidence.globalZdr!==true||evidence.noUpgrade!==true||!hex(evidence.dedicatedKeyFingerprint)||!Number.isFinite(now))return hold("account_evidence_unverified");
 const observed=Date.parse(evidence.observedAt),expiry=Date.parse(evidence.expiresAt);
 if(!Number.isFinite(observed)||!Number.isFinite(expiry)||observed>now||expiry<=now||expiry-observed>86400000)return hold("evidence_expired");
 if(typeof apiKey!=="string"||apiKey.length<10||apiKey.length>512||!/^[A-Za-z0-9_.-]+$/.test(apiKey))return hold("dedicated_key_unavailable");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(apiKey))),x=>x.toString(16).padStart(2,"0")).join("");
 if(digest!==evidence.dedicatedKeyFingerprint)return hold("key_binding_unverified");
 const p=await probeProvider({provider:"groq",apiKey,fetcher});
 if(!p.credentialsAccepted||!p.models?.some(m=>m.model==="openai/gpt-oss-20b"&&m.available===true))return hold("primary_model_unverified");
 return {...hold("provider_access_checked_separate_release_required"),status:"REVIEW_REQUIRED",primaryModel:"openai/gpt-oss-20b",deepModelAvailable:p.models.some(m=>m.model==="openai/gpt-oss-120b"&&m.available===true),credentialsAccepted:true};
}
export function freeOnlyFailure(status){
 // No automatic retry of inference; quota exhaustion pauses cloud work, not customer FAQ.
 return {...hold(status===429?"free_quota_exhausted":status===401||status===403?"credential_or_permission_hold":"cloud_unverified"),next:"local_public_draft_or_human_review",retry:false};
}
