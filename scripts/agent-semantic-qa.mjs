import {classifyV2} from "../supabase/functions/fanpage-webhook-v38/intent-v2.mjs";
// Independent evaluation accounting — predictions and labels are supplied separately in an authorized environment.
// No raw conversations or source IDs; no claim that self-authored fixtures establish independence.
const labels=["greeting","product_information","consultation","application","complaint","decline","praise","unknown"];
const products=["none","auto","business","qr","deposit"];
const channels=["messenger","comment"];
const exact=(o,ks)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
export function scoreIndependentQA(rows,manifest){
 const hold=reason=>({status:"HOLD",reason,releaseAllowed:false});
 if(!exact(manifest,["frozenBeforeEvaluation","humanLabelsVerified","reviewerIndependent","datasetVersion"])||manifest.frozenBeforeEvaluation!==true||manifest.humanLabelsVerified!==true||manifest.reviewerIndependent!==true||typeof manifest.datasetVersion!=="string"||!/^qa-[a-z0-9-]{1,40}$/.test(manifest.datasetVersion))return hold("independent_evidence_required");
 if(!Array.isArray(rows)||rows.length>10000)return hold("invalid_rows");
 const seen=new Set();
 for(const r of rows){
  if(!exact(r,["caseId","channel","expectedIntent","actualIntent","expectedProduct","actualProduct"])||typeof r.caseId!=="string"||!/^case-[a-z0-9-]{1,40}$/.test(r.caseId)||seen.has(r.caseId)||!channels.includes(r.channel)||![r.expectedIntent,r.actualIntent].every(x=>labels.includes(x))||![r.expectedProduct,r.actualProduct].every(x=>products.includes(x)))return hold("invalid_rows");
  seen.add(r.caseId);
 }
 const scores=channels.map(channel=>{
  const set=rows.filter(r=>r.channel===channel),correct=set.filter(r=>r.expectedIntent===r.actualIntent&&r.expectedProduct===r.actualProduct).length;
  const critical=set.filter(r=>["decline","complaint"].includes(r.expectedIntent)&&r.expectedIntent!==r.actualIntent).length;
  const coverage=labels.every(label=>set.filter(r=>r.expectedIntent===label).length>=10);
  return {channel,total:set.length,correct,accuracy:set.length?correct/set.length:null,criticalErrors:critical,coverage};
 });
 const passed=scores.every(s=>s.total>=100&&s.coverage&&s.correct*100>=s.total*95&&s.criticalErrors===0);
 return {status:passed?"METRIC_GATE_ONLY":"HOLD",scores,releaseAllowed:false,independenceIsAttestedNotProven:true};
}

// Candidate-only application intent: a direct request to initiate a dossier, not consent to handoff.
// Existing live webhook and V2 routing are unchanged.
export function classifyQA(text,postText=""){
 const p=classifyV2(text,postText);
 if(p.intent!=="consultation"||p.product==="none"||typeof text!=="string")return p;
 const t=text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase().replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
 if(/\b(?:cach|the nao|nhu the nao|bao lau|thong tin|dieu kien|thu tuc|huong dan|tu van)\b/.test(t))return p;
 if(/\b(?:muon|can|xin|nho) (?:dang ky|lam ho so|nop ho so)\b/.test(t))return {intent:"application",product:p.product};
 return p;
}
// Run candidate against frozen, synthetic, human-labeled inputs in an authorized local environment.
// Outputs are aggregate only. Independent-review flags are attestations, not independent proof.
export function evaluateIndependentQA(cases,manifest){
 if(!Array.isArray(cases)||cases.length>10000)return {status:"HOLD",reason:"invalid_rows",releaseAllowed:false};
 const fields=["caseId","channel","expectedIntent","expectedProduct","text","postText"];
 if(cases.some(c=>!exact(c,fields)||typeof c.text!=="string"||typeof c.postText!=="string"||c.text.length>1000||c.postText.length>1000))return {status:"HOLD",reason:"invalid_rows",releaseAllowed:false};
 return scoreIndependentQA(cases.map(c=>{const p=classifyQA(c.text,c.postText);return {caseId:c.caseId,channel:c.channel,expectedIntent:c.expectedIntent,expectedProduct:c.expectedProduct,actualIntent:p.intent,actualProduct:p.product};}),manifest);
}
