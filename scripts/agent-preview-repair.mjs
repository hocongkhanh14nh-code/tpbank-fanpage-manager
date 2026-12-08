// Narrow, deterministic source-repair candidate in a disposable Preview workspace only.
// Never writes a repository, deploys, accesses network or accepts arbitrary paths from a user.
const REQUIRED=["agent-command-ui.js","agent-command-policy.mjs","agent-runtime.mjs","internal-publish-policy.mjs"];
export function proposeShellRepair(source,available){
 if(typeof source!=="string"||source.length>100000||!Array.isArray(available))return {status:"hold",reason:"invalid_evidence"};
 const matches=[...source.matchAll(/const SHELL = \[([\s\S]*?)\];/g)];
 if(matches.length!==1)return {status:"hold",reason:"unknown_manifest"};
 const match=matches[0];
 const body=match[1];const paths=[...body.matchAll(/"\.\/([^"]*)"/g)].map(m=>m[1]);
 if(new Set(paths).size!==paths.length)return {status:"hold",reason:"duplicate_manifest"};
 const missing=REQUIRED.filter(p=>!paths.includes(p));
 if(REQUIRED.some(p=>!available.includes(p)))return {status:"hold",reason:"missing_source_file"};
 if(!missing.length)return {status:"no_change"};
 const insertion=missing.map(p=>'  "./'+p+'",\n').join("");
 const candidate=source.slice(0,match.index)+match[0].replace("];",insertion+"];")+source.slice(match.index+match[0].length);
 return {status:"candidate",candidate,added:missing,approvalRequired:true,autoMerge:false};
}
// Separate verifier compares minimal allowed change; no self-certification by repair function.
export function verifyShellCandidate(original,proposal,available){
 if(proposal?.status!=="candidate"||typeof proposal.candidate!=="string"||!Array.isArray(proposal.added)||proposal.added.length<1||proposal.added.some(p=>!REQUIRED.includes(p)||!available.includes(p)))return false;
 let reverted=proposal.candidate;
 for(const path of proposal.added){const line='  "./'+path+'",\n';if(reverted.split(line).length!==2)return false;reverted=reverted.replace(line,"");}
 if(reverted!==original)return false;
 const matches=[...proposal.candidate.matchAll(/const SHELL = \[([\s\S]*?)\];/g)];if(matches.length!==1)return false;
 const paths=[...matches[0][1].matchAll(/"\.\/([^"]*)"/g)].map(m=>m[1]);
 return new Set(paths).size===paths.length&&REQUIRED.every(p=>paths.includes(p));
}
