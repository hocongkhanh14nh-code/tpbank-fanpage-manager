// Read-only readiness evaluation. This is never an authorization, action or release token.
// Accept only an exact aggregate schema; no user utterances, identifiers or arbitrary metadata.
const BOOL=["publishing_enabled","worker_recent","full_ai_enabled","faq_enabled"];
const NUM=["overdue_queued","stuck_jobs","uncertain_jobs","legacy_remote_scheduled","active_metricool_handoffs","duplicate_open_groups","cap_vnd","spent_vnd","reserved_vnd","eligible_providers","unsettled_reservations"];
const safeInt=x=>Number.isSafeInteger(x)&&x>=0;
export function assessReadiness(s){
 const denied=(reason)=>({status:"HOLD",issues:[reason],canAutoRelease:false,canActivateLiveAI:false});
 const keys=[...BOOL,...NUM];
 if(!s||typeof s!=="object"||Array.isArray(s)||Object.keys(s).length!==keys.length||keys.some(k=>!Object.hasOwn(s,k))||BOOL.some(k=>typeof s[k]!=="boolean")||NUM.some(k=>!safeInt(s[k])))return denied("aggregate_schema_unverified");
 const issues=[];
 if(!s.publishing_enabled||!s.worker_recent)issues.push("scheduler_disabled_or_stale");
 if(s.overdue_queued||s.stuck_jobs||s.uncertain_jobs||s.duplicate_open_groups)issues.push("scheduler_reconciliation_required");
 if(s.legacy_remote_scheduled||s.active_metricool_handoffs)issues.push("legacy_schedule_reconciliation_required");
 if(s.cap_vnd!==150000||s.spent_vnd>s.cap_vnd||s.reserved_vnd>s.cap_vnd-s.spent_vnd)issues.push("budget_integrity_unverified");
 if(s.reserved_vnd||s.unsettled_reservations)issues.push("budget_reconciliation_required");
 if(s.eligible_providers<1)issues.push("no_eligible_provider");
 if(s.full_ai_enabled)issues.push("live_ai_requires_independent_review");
 // A clean snapshot never establishes environmental approval or semantic quality.
 issues.push("independent_live_acceptance_required","explicit_owner_release_required");
 return {status:"HOLD",issues,canAutoRelease:false,canActivateLiveAI:false};
}
