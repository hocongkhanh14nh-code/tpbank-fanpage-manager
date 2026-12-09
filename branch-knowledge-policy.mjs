// Pure contract for the new scope. Not a network fetcher or a live reply authorization.
const hosts=new Set(["tpb.vn","www.tpb.vn"]);
export const BRANCH_MODE=Object.freeze({rboLink:false,rboAssignment:false,individualSla:false,publicKnowledgeApproval:false});
export function officialSourceUrl(value){
 try{const u=new URL(value);return u.protocol==="https:"&&hosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash;}catch{return false;}
}
export function referenceDecision(e,now=Date.now()){
 // A fetch adapter must establish these evidence fields, not user upload metadata.
 if(!e||!officialSourceUrl(e.requestUrl)||!officialSourceUrl(e.finalUrl)||e.httpStatus!==200||e.verifiedTransport!==true||typeof e.sourceText!=="string"||typeof e.passage!=="string"||!e.passage.trim()||e.passage.length>3000||e.sourceText.length>200000||!e.sourceText.includes(e.passage)||typeof e.hash!=="string"||!/^[a-f0-9]{64}$/.test(e.hash)||!Number.isFinite(now))return {state:"hold",autoImport:false,send:false};
 const checked=Date.parse(e.checkedAt);
 if(!Number.isFinite(checked)||checked>now||now-checked>36*3600000)return {state:"hold",autoImport:false,send:false};
 return {state:"source_verified_reference",autoImport:true,humanApprovalRequired:false,customerAnswerAuthorized:false,send:false};
}
export function supportDecision(reason){
 return {route:"branch_support",reason:["consultation","application","complaint","uncertain","policy","privacy"].includes(reason)?reason:"uncertain",assign:false,rboId:null,send:false};
}
