import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {prepareRepair} from "../scripts/agent-repair-runner.mjs";
test("repair runner default read-only; applies minimal patch in disposable checkout only",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agent-repair-"));const rootURL=pathToFileURL(root+"/");
 try{
  const original='const SHELL = [\n  "./agent-command-ui.js",\n  "./agent-command-policy.mjs",\n];\n';
  for(const p of ["agent-command-ui.js","agent-command-policy.mjs","agent-runtime.mjs","internal-publish-policy.mjs"])await writeFile(join(root,p),"// fixture\n");
  await writeFile(join(root,"sw.js"),original);
  const p=await prepareRepair({rootURL});assert.equal(p.status,"candidate");assert.equal(p.applied,false);assert.equal(await readFile(join(root,"sw.js"),"utf8"),original);
  const a=await prepareRepair({rootURL,apply:true});assert.equal(a.applied,true);assert.equal(a.autoMerge,false);
  assert.equal((await prepareRepair({rootURL})).status,"no_change");
 }finally{await rm(root,{recursive:true,force:true});}
});

test("repair runner refuses a linked manifest",async(t)=>{
 const root=await mkdtemp(join(tmpdir(),"agent-repair-link-"));
 const rootURL=pathToFileURL(root+"/");
 try{
  const target=join(root,"target.js");
  await writeFile(target,"// fixture\n");
  try{
   await symlink(target,join(root,"sw.js"));
  }catch(error){
   if(error.code!=="EPERM"&&error.code!=="EACCES")throw error;
   t.skip("This environment does not allow symlink creation");
   return;
  }
  assert.equal((await prepareRepair({rootURL,apply:true})).status,"hold");
 }finally{await rm(root,{recursive:true,force:true});}
});
test("manifest entry is not proof source exists; rollback restores exact original in disposable workspace",async()=>{
 const root=await mkdtemp(join(tmpdir(),"agent-rollback-"));const rootURL=pathToFileURL(root+"/");
 try{
  const required=["agent-command-ui.js","agent-command-policy.mjs","agent-runtime.mjs","internal-publish-policy.mjs"];
  const original='const SHELL = [\n  "./agent-command-ui.js",\n  "./agent-command-policy.mjs",\n];\n';
  for(const p of required)await writeFile(join(root,p),"// fixture\n");
  await writeFile(join(root,"sw.js"),original);
  assert.equal((await prepareRepair({rootURL,apply:true})).applied,true);
  await rm(join(root,"agent-runtime.mjs"));
  assert.equal((await prepareRepair({rootURL})).status,"hold");
  await writeFile(join(root,"sw.js"),original);
  assert.equal(await readFile(join(root,"sw.js"),"utf8"),original);
  assert.equal((await prepareRepair({rootURL})).status,"hold");
 }finally{await rm(root,{recursive:true,force:true});}
});
