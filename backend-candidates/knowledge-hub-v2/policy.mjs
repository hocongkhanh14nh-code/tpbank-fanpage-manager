// Shared phase-3 contract. No free-text, identities, customer data, or direct table exposure.
export const AUDIT_ACTIONS=Object.freeze(['knowledge_proposed','knowledge_approve','knowledge_reject','knowledge_revoke','knowledge_feedback']);
export const RESEARCH_REASONS=Object.freeze(['awaiting_review','knowledge_gap','source_changed','source_unavailable','covered','review_due']);
export function canReadHub(member,control){return member?.is_active===true&&['owner','admin'].includes(member.role)&&control?.live_enabled===false;}
export function validHubRequest(body){return !!body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===1&&['snapshot','audit'].includes(body.action);}
export function publicAudit(rows){return rows.filter(r=>AUDIT_ACTIONS.includes(r.action)&&Number.isFinite(Date.parse(r.created_at))).slice(0,100).map(r=>({action:r.action,created_at:new Date(r.created_at).toISOString()}));}
export function publicResearch(rows){return rows.filter(r=>typeof r.source_id==='string'&&/^[a-z0-9-]{1,60}$/.test(r.source_id)&&RESEARCH_REASONS.includes(r.reason)).slice(0,50).map(r=>({source_id:r.source_id,reason:r.reason,checked_at:Number.isFinite(Date.parse(r.checked_at))?new Date(r.checked_at).toISOString():null}));}
export function validRevision(value){return typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);}
