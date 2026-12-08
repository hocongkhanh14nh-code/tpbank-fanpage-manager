// Read-only operational evidence. Neither a successful inspection nor a draft is permission to activate an Agent.
const BOOL=["publishing_enabled","worker_recent","full_ai_enabled","faq_enabled"];
const NUM=["overdue_queued","stuck_jobs","uncertain_jobs","legacy_remote_scheduled","active_metricool_handoffs","duplicate_open_groups","cap_vnd","spent_vnd","reserved_vnd","eligible_providers","unsettled_reservations"];
const keys=[...BOOL,...NUM];
const int=x=>typeof x==="string"&&/^(0|[1-9][0-9]{0,14})$/.test(x)?Number(x):x;
/** @param {Record<string, unknown>} row
 * @param {string} observedAt
 * @param {Record<string, unknown>|null} [legacyRow]
 */
export function operationalReport(row,observedAt,legacyRow=null){
 if(!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).length!==keys.length||keys.some(k=>!Object.hasOwn(row,k))||BOOL.some(k=>typeof row[k]!=="boolean")||NUM.some(k=>!Number.isSafeInteger(int(row[k]))||int(row[k])<0)||typeof observedAt!=="string"||!Number.isFinite(Date.parse(observedAt)))return null;
 const s=Object.fromEntries(keys.map(k=>[k,BOOL.includes(k)?row[k]:int(row[k])]));
 const scheduler=s.publishing_enabled&&s.worker_recent&&!s.overdue_queued&&!s.stuck_jobs&&!s.uncertain_jobs&&!s.duplicate_open_groups;
 const legacy=s.legacy_remote_scheduled+s.active_metricool_handoffs;
 const legacyKeys=["total","verified_future","overdue"];
 const validLegacy=legacyRow&&typeof legacyRow==="object"&&!Array.isArray(legacyRow)&&Object.keys(legacyRow).length===legacyKeys.length&&legacyKeys.every(k=>Object.hasOwn(legacyRow,k)&&Number.isSafeInteger(int(legacyRow[k]))&&int(legacyRow[k])>=0);
 const legacyEvidence=validLegacy?Object.fromEntries(legacyKeys.map(k=>[k,int(legacyRow[k])])):null;
 if(legacyRow!==null&&(!legacyEvidence||legacyEvidence.total!==s.legacy_remote_scheduled||legacyEvidence.verified_future+legacyEvidence.overdue>legacyEvidence.total))return null;
 const legacyPending=s.active_metricool_handoffs>0||(s.legacy_remote_scheduled>0&&(!legacyEvidence||legacyEvidence.verified_future!==legacyEvidence.total||legacyEvidence.overdue!==0));
 const budget=s.cap_vnd===150000&&s.spent_vnd<=s.cap_vnd&&s.reserved_vnd<=s.cap_vnd-s.spent_vnd;
 const issues=[];
 if(!scheduler)issues.push("scheduler_review");
 if(legacyPending)issues.push("legacy_reconciliation");
 if(!budget||s.reserved_vnd||s.unsettled_reservations)issues.push("budget_review");
 if(!s.eligible_providers)issues.push("provider_review");
 if(s.full_ai_enabled)issues.push("unexpected_full_ai_enabled");
 issues.push("independent_semantic_qa","live_agent_integration","explicit_owner_release");
 const role=(agent,state,reason)=>({agent,state,reason});
 const tasks=[
 role("director","inspected","aggregate_report"),
 role("analyst","pending","analytics_connector_not_integrated"),
 role("planner","pending","verified_timing_evidence_needed"),
 role("marketing","pending","approved_source_and_creative_qa_needed"),
 role("publisher",scheduler&&!legacyPending?"inspected":"hold",legacyPending?"legacy_reconciliation":scheduler?"scheduler_snapshot_ok":"scheduler_review"),
 role("care",s.faq_enabled?"inspected":"hold",s.faq_enabled?"faq_switch_on":"faq_switch_off"),
 role("sales","pending","consent_and_rbo_live_acceptance"),
 role("compliance",budget&&s.eligible_providers&&!s.full_ai_enabled?"inspected":"hold","budget_provider_switch_review"),
 role("monitor","inspected","scheduler_snapshot"),
 role("auditor","inspected","aggregate_integrity_review"),
 role("rootcause","pending","requires_incident_evidence"),
 role("engineer","pending","requires_verified_isolated_patch"),
 role("qa","pending","independent_release_acceptance"),
 role("security","pending","no_live_security_audit_in_this_report")];
 return {scope:"owner_preview_read_only",observedAt,snapshot:s,legacyEvidence,tasks,issues,budgetAvailable:budget?s.cap_vnd-s.spent_vnd-s.reserved_vnd:null,releaseAllowed:false,liveActivationAllowed:false,providerInferenceCalls:0,liveWrites:0};
}
