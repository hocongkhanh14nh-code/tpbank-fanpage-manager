import {runBufferWorker} from './worker.mjs';
export async function runWorkerTests(runBufferWorker){
 const results=[];
 for(const [name,expected,writes] of [["ok","scheduled",1],["no job","idle",0],["stale","blocked",0],["warning","blocked",0],["too close","blocked",0],["wrong channel","blocked",0],["full","blocked",0],["bad image","blocked",0],["lost lease","blocked",0],["upload failure","uncertain",0],["gate changed","uncertain",0],["schedule timeout","uncertain",1],["remote commit","uncertain",1],["bad readback","uncertain",1],["final commit","uncertain",1],["disabled","disabled",0]]){
  let scheduled=0,claimed=false,remoteRecorded=false;const now=10000000;
  const job={id:"fixture",provider:"buffer",approved:name!=="stale",snapshotCurrent:true,ownerActive:true,compliance:name==="warning"?"WARNING":"PASS",warningAck:false,dueAt:now+(name==="too close"?10:1800000),images:[{sha256:"a"}]};
  const db={kind:"mock",claim:async()=>{if(claimed||name==="no job")return null;claimed=true;return {id:"fixture",lease:"fake"}},load:async()=>job,startWrite:async()=>name!=="lost lease",recordAsset:async()=>true,beforeSchedule:async()=>name!=="gate changed",recordRemote:async()=>{remoteRecorded=true;return name!=="remote commit"},finish:async(c,state)=>!(name==="final commit"&&state==="scheduled")};
  const provider={kind:"mock",preflight:async()=>({exactDestination:name!=="wrong channel",calendarComplete:true,collision:false,paused:false,limit:10,pending:name==="full"?10:0,reservations:0}),upload:async()=>{if(name==="upload failure")throw Error("mock");return {status:"ready",sha256:"a",id:"asset"}},schedule:async()=>{scheduled++;if(name==="schedule timeout")throw Error("mock");return {id:"remote"}},readback:async()=>({exact:name!=="bad readback",status:"scheduled"})};
  const storage={readApproved:async()=>({sha256:name==="bad image"?"bad":"a",size:100,mimeType:"image/png"})};
  const input={db,provider,storage,clock:()=>now,mode:name==="disabled"?"live":"mock"};
  const result=await runBufferWorker(input);
  if(result.state!==expected||scheduled!==writes)throw Error(name+" "+JSON.stringify(result));
  if(name==="bad readback"&&!remoteRecorded)throw Error("remote ID not persisted before readback");
  const second=await runBufferWorker(input);if(scheduled!==writes||!["idle","disabled"].includes(second.state))throw Error("duplicate "+name);
  results.push(name);
 }
 return results;
}
console.log(await runWorkerTests(runBufferWorker));
