// Command Center V1 foundation: pure, offline policy. No live credentials, data or network.
export const AGENTS=Object.freeze([["director","AI Director","Điều phối"],["analyst","AI Analyst","Phân tích"],["planner","AI Planner","Lập kế hoạch"],["marketing","AI Marketing","Sáng tạo"],["publisher","AI Publisher","Đăng bài"],["care","AI Customer Care","Tin nhắn và bình luận"],["sales","AI Sales","Chuyển giao RBO"],["compliance","AI Compliance","Tuân thủ"],["monitor","AI System Monitor","Giám sát"],["auditor","AI Auditor","Kiểm toán"],["rootcause","AI Root Cause Analyst","Nguyên nhân gốc"],["engineer","AI Software Engineer","Sửa lỗi Preview"],["qa","AI QA & Release Controller","Nghiệm thu độc lập"],["security","AI Security & Recovery","Bảo mật và phục hồi"]].map(Object.freeze));
const SIGNALS=Object.freeze(["publish_overdue","transient_connection","duplicate_risk","permission_error","data_integrity","privacy_risk","service_unavailable","code_regression","unknown"]);
export function safeSignal(input){
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const keys=Object.keys(input);
 if(keys.length!==3||!keys.every(k=>["kind","verification","attempt"].includes(k)))return null;
 if(!SIGNALS.includes(input.kind)||!["absent","present","unknown"].includes(input.verification)||!Number.isInteger(input.attempt)||input.attempt<0||input.attempt>3)return null;
 return {kind:input.kind,verification:input.verification,attempt:input.attempt};
}

export function incidentPlan(input){
 const s=safeSignal(input);
 if(!s)return {level:"L4",action:"block",agents:["security","director"],reason:"unsafe_input"};
 if(s.kind==="privacy_risk")return {level:"L4",action:"isolate_proposal",agents:["security","auditor","director"],reason:"privacy_risk"};
 if(["permission_error","data_integrity","service_unavailable"].includes(s.kind))return {level:"L3",action:"owner_review",agents:["auditor","rootcause","security","director"],reason:"privileged_change"};
 if(s.kind==="duplicate_risk"||(["publish_overdue","transient_connection"].includes(s.kind)&&s.verification==="present"))return {level:"L2",action:"reconcile",agents:["monitor","publisher","qa"],reason:"no_duplicate"};
 if(["publish_overdue","transient_connection"].includes(s.kind)&&s.verification==="absent"&&s.attempt<3)return {level:"L1",action:"retry_proposal",agents:["monitor","publisher","qa"],reason:"verified_absent"};
 return {level:"L2",action:"preview_patch",agents:["auditor","rootcause","engineer","qa","director"],reason:"investigate"};
}

export function mayExecute(plan, mode, checks){
 // This module is a simulation. No action may be executed on live services.
 if(mode!=="simulation"||!plan||!checks||checks.killSwitch!==false)return false;
 if(plan.action==="retry_proposal")return checks.verifiedAbsent===true&&checks.atomicLock===true&&checks.withinPolicy===true;
 if(plan.action==="isolate_proposal")return checks.withinPolicy===true;
 return false;
}

export function budgetAvailable(spent,reserved,estimate,cap=150000){
 return [spent,reserved,estimate,cap].every(Number.isSafeInteger)&&spent>=0&&reserved>=0&&estimate>=0&&cap>=0&&cap<=150000&&spent<=cap&&reserved<=cap-spent&&estimate<=cap-spent-reserved;
}

export function releaseAllowed(evidence){
 // No automated production deployment, even when evidence passes.
 return false;
}

export function qaPassed(e){
 return !!e&&e.author==="engineer"&&e.reviewer==="qa"&&e.unit===true&&e.regression===true&&e.security===true&&e.preview===true;
}
