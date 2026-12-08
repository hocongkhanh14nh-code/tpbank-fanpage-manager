import {incidentPlan} from "../agent-command-policy.mjs";
import {readFile,access} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const root=new URL("../",import.meta.url);
const ORIGIN="https://tpbank-ai-fanpage-manager.netlify.app";
const TARGETS=Object.freeze([["/","html"],["/app.js","js"],["/sw.js","js"],["/agent-command-ui.js","js"],["/agent-command-policy.mjs","js"],["/agent-command-lab.html","html"]].map(Object.freeze));
const RESULT=Object.freeze(["ok","restricted","transient","invalid"]);
export async function auditShell(){
 const sw=await readFile(new URL("sw.js",root),"utf8");
 const app=await readFile(new URL("app.js",root),"utf8");
 const match=sw.match(/const SHELL = \[([\s\S]*?)\];/);
 if(!match||!app.includes('import {commandCenter} from "./agent-command-ui.js";'))return false;
 const paths=[...match[1].matchAll(/"\.\/([^"]+)"/g)].map(m=>m[1]);
 if(new Set(paths).size!==paths.length||!["agent-command-ui.js","agent-command-policy.mjs"].every(p=>paths.includes(p)))return false;
 for(const p of paths){if(!/^[a-zA-Z0-9_./-]+$/.test(p)||p.split("/").includes(".."))return false;try{await access(new URL(p,root));}catch{return false;}}
 return true;
}
export async function probe(fetcher=fetch){
 const results=[];
 for(const [path,type] of TARGETS){
  let result="transient",attempts=0;
  for(let i=0;i<2;i++){
   attempts++;
   try{
    // HEAD only, fixed public static assets, no cookies, auth, query, body or customer routes.
    const r=await fetcher(ORIGIN+path,{method:"HEAD",redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(5000)});
    if([401,403,302,303,307,308].includes(r.status)){result="restricted";break;}
    if(r.status===429||r.status>=500){result="transient";continue;}
    const mime=(r.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    result=r.ok&&(type==="html"?mime==="text/html":/^(?:text|application)\/(?:javascript|ecmascript|x-javascript)$/.test(mime))?"ok":"invalid";
    break;
   }catch{result="transient";}
  }
  results.push({result,attempts});
 }
 return results;
}
export function classifyAudit(shell,results){
 if(!shell)return incidentPlan({kind:"code_regression",verification:"unknown",attempt:0});
 if(!Array.isArray(results)||results.length!==TARGETS.length||results.some(x=>!RESULT.includes(x?.result)))return incidentPlan(null);
 if(results.some(x=>x.result==="invalid"||x.result==="transient"))return incidentPlan({kind:"service_unavailable",verification:"unknown",attempt:0});
 if(results.some(x=>x.result==="restricted"))return {level:"L2",action:"access_review",agents:["monitor","security"],reason:"unverified"};
 return {level:"OK",action:"none",agents:["monitor","auditor"],reason:"static_only"};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const shell=await auditShell().catch(()=>false);
 if(process.argv.includes("--local")){console.log(shell?"Static shell audit PASS":"Static shell audit FAIL");process.exitCode=shell?0:1;}
 else{
  const checks=await probe(),plan=classifyAudit(shell,checks);
  // Emit only aggregate enums and counts, never response bodies, URLs, headers, identities or secrets.
  const counts=Object.fromEntries(RESULT.map(k=>[k,checks.filter(x=>x.result===k).length]));
  console.log(JSON.stringify({scope:"public_static_only",shell,counts,level:plan.level,action:plan.action,reason:plan.reason}));
  if(plan.level!=="OK")process.exitCode=1;
 }
}
