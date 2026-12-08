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
