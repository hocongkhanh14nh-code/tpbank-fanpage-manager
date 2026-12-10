// Trusted-checkout, single-file repair candidate. Never sends data, calls a provider or deploys.
import {readFile,lstat,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {proposeShellRepair,verifyShellCandidate} from "./agent-preview-repair.mjs";
const root=new URL("../",import.meta.url);
const required=["agent-command-ui.js","agent-command-policy.mjs","agent-runtime.mjs","internal-publish-policy.mjs"];
export async function prepareRepair({rootURL=root,apply=false}={}){
 const manifest=new URL("sw.js",rootURL);
 const st=await lstat(manifest);
 if(!st.isFile()||st.isSymbolicLink()||st.size>100000)return {status:"hold",reason:"unsafe_manifest"};
 const original=await readFile(manifest,"utf8");
 const available=[];
 for(const path of required){try{const stat=await lstat(new URL(path,rootURL));if(stat.isFile()&&!stat.isSymbolicLink())available.push(path);}catch{}}
 const proposal=proposeShellRepair(original,available);
 if(proposal.status!=="candidate")return {status:proposal.status,reason:proposal.reason??"nothing_to_repair"};
 if(!verifyShellCandidate(original,proposal,available))return {status:"hold",reason:"independent_verification_failed"};
 if(apply)await writeFile(manifest,proposal.candidate,{encoding:"utf8",flag:"r+"});
 return {status:"candidate",added:proposal.added,applied:apply,autoMerge:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const apply=process.argv.includes("--apply-candidate");
 if(process.argv.slice(2).some(x=>x!=="--apply-candidate"))throw Error("unsupported argument");
 const result=await prepareRepair({apply});
 console.log(JSON.stringify(result));
 if(result.status==="hold")process.exitCode=1;
}
