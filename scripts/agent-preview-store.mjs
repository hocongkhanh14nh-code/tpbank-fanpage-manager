// Preview-only file ledger. Run only in disposable private test workspace, never a hosted DB.
import {mkdir,readFile,writeFile,rename,rm} from "node:fs/promises";
import {resolve,join} from "node:path";
import {randomUUID} from "node:crypto";
import {newLedger,reserve,settle,runAll,privacyGate,ledgerValid} from "../agent-runtime.mjs";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export async function transaction(directory,operation){
 const root=resolve(directory);await mkdir(root,{recursive:true,mode:0o700});
 const lock=join(root,".lock"),file=join(root,"state.json");let locked=false;
 for(let n=0;n<200;n++){try{await mkdir(lock,{mode:0o700});locked=true;break;}catch(e){if(e.code!=="EEXIST")throw e;await wait(10);}}
 if(!locked)throw Error("lock_busy_manual_recovery_required");
 try{
  let state;try{state=JSON.parse(await readFile(file,"utf8"));}catch(e){if(e.code!=="ENOENT")throw Error("ledger_invalid");state={version:1,ledger:newLedger(),runs:[]};}
  if(state.version!==1||!ledgerValid(state.ledger)||!Array.isArray(state.runs))throw Error("ledger_invalid");
  const out=operation(state);
  if(!out||typeof out!=="object")throw Error("transaction_invalid");
  if(out.changed){
   const tmp=join(root,".state-"+randomUUID());
   try{await writeFile(tmp,JSON.stringify(state),{mode:0o600,flag:"wx"});await rename(tmp,file);}finally{await rm(tmp,{force:true});}
  }
  return out.result;
 }finally{await rm(lock,{recursive:true,force:true});}
}
export const reserveAtomic=(dir,id,amount)=>transaction(dir,s=>{const r=reserve(s.ledger,id,amount);if(r.ok)s.ledger=r.ledger;return {changed:r.ok,result:{ok:r.ok,spent:s.ledger.spent}};});
export const settleAtomic=(dir,id,actual,outcome)=>transaction(dir,s=>{const r=settle(s.ledger,id,actual,outcome);if(r.ok)s.ledger=r.ledger;return {changed:r.ok,result:{ok:r.ok,spent:s.ledger.spent}};});
export function submitSynthetic(dir,id,event,stop=true){
 if(typeof id!=="string"||!/^run-[a-z0-9]{1,32}$/.test(id)||!privacyGate(event))return Promise.resolve({ok:false,reason:"privacy_gate"});
 return transaction(dir,s=>{
  if(s.runs.some(r=>r.id===id))return {changed:false,result:{ok:false,reason:"duplicate"}};
  if(s.runs.length>=1000)return {changed:false,result:{ok:false,reason:"capacity"}};
  const run=runAll(event,{stop});s.runs.push({id,run});return {changed:true,result:{ok:true,status:run.status,audit:run.audit}};
 });
}
export const snapshot=dir=>transaction(dir,s=>({changed:false,result:{version:s.version,ledger:s.ledger,runs:s.runs}}));
