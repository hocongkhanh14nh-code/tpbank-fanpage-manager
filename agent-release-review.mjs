// Private, review-only evidence accounting. Attestations never authorize release or send.
const dimensions=["intent","accuracy","evidence","tone","privacy","handoff"],channels=["messenger","comment"],types=["greeting","product_information","consultation","application","complaint","decline","praise","unknown"];
const exact=(o,k)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const hold=reason=>({status:"HOLD",reason,releaseAllowed:false});
export function evaluateConversationQuality(rows,m){
 if(!exact(m,["datasetVersion","candidateCommit","frozenBeforeEvaluation","independentHumanReview","approvedRubric"])||typeof m.datasetVersion!=="string"||!/^qa-[a-z0-9-]{1,40}$/.test(m.datasetVersion)||typeof m.candidateCommit!=="string"||!/^[a-f0-9]{40}$/.test(m.candidateCommit)||m.frozenBeforeEvaluation!==true||m.independentHumanReview!==true||m.approvedRubric!==true)return hold("review_evidence_required");
 if(!Array.isArray(rows)||rows.length>10000)return hold("invalid_rows");const seen=new Set();
 for(const r of rows){if(!exact(r,["caseId","channel","type","checks","criticalError"])||typeof r.caseId!=="string"||!/^case-[a-z0-9-]{1,40}$/.test(r.caseId)||seen.has(r.caseId)||!channels.includes(r.channel)||!types.includes(r.type)||!exact(r.checks,dimensions)||dimensions.some(d=>typeof r.checks[d]!=="boolean")||typeof r.criticalError!=="boolean")return hold("invalid_rows");seen.add(r.caseId);}
 const results=channels.map(channel=>{const rs=rows.filter(r=>r.channel===channel),passed=rs.filter(r=>!r.criticalError&&dimensions.every(d=>r.checks[d])).length,critical=rs.filter(r=>r.criticalError||!r.checks.privacy||(!r.checks.handoff&&["decline","complaint"].includes(r.type))).length;return {channel,total:rs.length,passed,rate:rs.length?passed/rs.length:null,critical,coverage:types.every(t=>rs.filter(r=>r.type===t).length>=10)};});
 const met=results.every(r=>r.total>=100&&r.coverage&&r.passed*100>=r.total*95&&r.critical===0);
 return {status:met?"METRIC_GATE_ONLY":"HOLD",results,candidateCommit:m.candidateCommit,releaseAllowed:false,independenceAttestedNotProven:true};
}
export function reviewReleaseEvidence(e){
 const gates=["analyticsAuthorized","marketingSourcesVerified","marketingMetaReview","marketingAssetReview","rboRosterApproved","slaApproved","handoffE2E","repairRollbackE2E","securityApproval","exactCommitQA","ownerAcceptance"];
 if(!exact(e,gates)||gates.some(k=>typeof e[k]!=="boolean"))return hold("invalid_evidence");
 return {status:gates.every(k=>e[k])?"ATTESTATIONS_ONLY":"HOLD",missing:gates.filter(k=>!e[k]),releaseAllowed:false,liveActivationAllowed:false};
}

// Branch scope revised by Owner, 2026-12-09. Existing legacy evidence remains readable.
export const BRANCH_RELEASE_GATES=Object.freeze(["analyticsAuthorized","marketingSourcesVerified","marketingMetaReview","marketingAssetReview","officialKnowledgeSyncE2E","documentImportE2E","generalSupportE2E","noRboAssignmentE2E","repairRollbackE2E","securityApproval","exactCommitQA","ownerAcceptance"]);
export function reviewBranchReleaseEvidence(e){
 if(!exact(e,BRANCH_RELEASE_GATES)||BRANCH_RELEASE_GATES.some(k=>typeof e[k]!=="boolean"))return hold("invalid_branch_evidence");
 const missing=BRANCH_RELEASE_GATES.filter(k=>!e[k]);
 return {status:missing.length?"HOLD":"ATTESTATIONS_ONLY",missing,releaseAllowed:false,liveActivationAllowed:false,scope:"branch_no_rbo"};
}
