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

// A WARNING recovery marker is audit metadata, not the owner's explanation.
export function validWarningApprovalNote(note) {
 const prefix="[OWNER_OVERRIDE WARNING] ";
 if(typeof note!=="string"||!note.startsWith(prefix))return false;
 return note.slice(prefix.length).replace(/^\[OWNER_RECONFIRMED_QUEUE\]\s*/, "").trim().length>=10;
}
