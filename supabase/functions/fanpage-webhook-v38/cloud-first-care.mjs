// Cloud-first care review: no fetch, no raw output, no live dispatch. Server-side only.
import {classify,normalize} from "./policy-core.mjs";
import {classifyV2} from "./intent-v2.mjs";
import {eligibleFaq} from "./live-faq.mjs";
const hold=(reason,action="human_review")=>({action,reason,externalCalls:0,send:false,handoff:false,reviewRequired:true});
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function cloudFirstCareReview(input,rows=[],now=Date.now()){
 // Live dispatch is outside this candidate. The existing verified FAQ path is not changed.
 if(!exact(input,["mode","channel","text","postText","contextVerified","humanTakeover","duplicate","ownEvent","consent"])||input.mode!=="synthetic"||!["messenger","comment"].includes(input.channel)||input.contextVerified!==true||input.humanTakeover!==false||input.duplicate!==false||input.ownEvent!==false||typeof input.consent!=="boolean"||!Number.isFinite(now))return hold("unverified_context");
 if(typeof input.text!=="string"||!input.text.trim()||input.text.length>1000||typeof input.postText!=="string"||input.postText.length>1000||input.channel==="comment"&&!input.postText.trim())return hold("invalid_input");
 const texts=[input.text,...(input.channel==="comment"?[input.postText]:[])];
 const risks=texts.map(classify);
 if(risks.includes("urgent"))return hold("urgent_support","urgent_review");
 if(risks.some(x=>["sensitive","injection","restricted","personalized","unknown"].includes(x))||texts.some(x=>/\d|@|https?:|www\.|\b(?:lai|phi|han muc)\b/i.test(normalize(x))))return hold("sensitive_or_policy_review");
 const local=classifyV2(input.text,input.channel==='comment'?input.postText:'');
 // Mixed language and question negation are not proof of consent or refusal. Hold for human review.
 const t=normalize(input.text);
 if(local.intent==="praise"&&/\b(?:tu van|lien he|dang ky|can vay|muon vay|gap chuyen vien|khong can|dung nhan)\b/.test(t))return hold("mixed_intent_review");
 if(local.intent==="decline"&&/\b(?:khong can|khong muon)\b.*\b(?:hay khong|duoc khong|co khong|sao|phai khong)\b/.test(t))return hold("ambiguous_refusal_review");
 if(local.intent==="decline")return hold("customer_declined","stop_sales");
 if(local.intent==="complaint")return hold("complaint","human_review");
 // Synthetic scores do not authorize dispatch; classification remains review-only.
 if(local.intent==="consultation"||risks[0]==="lead")return hold(input.channel==="comment"?"public_no_handoff":input.consent?"consent_review":"consent_required","rbo_review");
 if(local.intent==="product_information"&&Array.isArray(rows)&&rows.length<=200){
  const e={channel:input.channel,text:input.text,sender:"123",key:"m:synthetic",timestamp:now};
  const k=eligibleFaq(e,rows,now,false);
  if(k)return {...hold("approved_exact_candidate","faq_review"),requiresFreshSourceProof:true};
 }
 return hold("unverified_semantics");
}
