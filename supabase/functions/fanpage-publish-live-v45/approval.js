// Human override policy. Non-Owner review remains on the existing API.
export function ownerApprovalPolicy(level, acknowledged) {
  const effective = ["PASS","WARNING","FAIL"].includes(level) ? level : "NONE";
  const allowed=effective==="PASS"||(effective==="WARNING"&&acknowledged===true);
  return {level:effective,allowed,override:allowed&&effective==="WARNING"};
}
export function effectiveCompliance(metadata) {
  let m=metadata;
  for(let i=0;i<2&&typeof m==="string";i++){try{m=JSON.parse(m)}catch{return "NONE"}}
  if(!m||typeof m!=="object"||Array.isArray(m)||m.requires_compliance_check===true||m.requires_compliance_check==="true"||m.compliance?.stale_since)return "NONE";
  const level=String(m.compliance?.overall||"").toUpperCase();
  return ["PASS","WARNING","FAIL"].includes(level)?level:"NONE";
}
