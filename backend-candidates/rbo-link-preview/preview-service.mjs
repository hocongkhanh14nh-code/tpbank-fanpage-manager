// Preview only. The real source identity is rechecked on every staff request.
import {createProofHandler,ORIGIN} from './source-proof.mjs';
import {ownerPreviewDeadline} from '../../agent-owner-calendar.mjs';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const code=x=>typeof x==='string'&&/^KHCN-RBO(0[1-9]|1[0-2])$/.test(x);
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const products=['merchant','auto','home','business','deposit','card','account','service'];
const levels=['HOT','WARM','SERVICE'];
const shapes={owner_roster:['action'],owner_assign_fixture:['action','staffCode','fixtureId','product','priority'],owner_revoke:['action','staffCode'],staff_link:['action'],staff_queue:['action'],staff_accept:['action','fixtureId'],staff_finish:['action','fixtureId']};
const reply=(status,fields)=>({status,body:{...fields,previewOnly:true,syntheticQueue:true,liveAssign:false,send:false}});
export function createRboPreviewService(deps){
 const proof=createProofHandler(deps);
 if(typeof deps.verifyOwner!=='function'||typeof deps.previewLocked!=='function'||typeof deps.now!=='function'||!deps.store||!['status','link','queue','transition','assignFixture','revoke'].every(k=>typeof deps.store[k]==='function'))throw Error('trusted_adapters_required');
 return async req=>{
  if(req?.origin!==ORIGIN||req.method!=='POST')return reply(403,{ok:false,reason:'scope'});
  const b=req.body,action=b?.action;
  if(typeof action!=='string'||!Object.hasOwn(shapes,action)||!exact(b,shapes[action]))return reply(400,{ok:false,reason:'action'});
  if(Object.hasOwn(b,'staffCode')&&!code(b.staffCode)||Object.hasOwn(b,'fixtureId')&&!uuid(b.fixtureId)||Object.hasOwn(b,'product')&&!products.includes(b.product)||Object.hasOwn(b,'priority')&&!levels.includes(b.priority))return reply(400,{ok:false,reason:'validation'});
  try{
   if(await deps.previewLocked()!==true)return reply(409,{ok:false,reason:'locked'});
   if(action.startsWith('owner_')){
    if(await deps.verifyOwner(req.authorization)!==true)return reply(403,{ok:false,reason:'owner_only'});
    if(action==='owner_roster')return reply(200,{ok:true,rows:await deps.store.status()});
    if(action==='owner_revoke'){const ok=await deps.store.revoke(b.staffCode);return reply(ok?200:409,{ok});}
    const timing=ownerPreviewDeadline(b.priority,deps.now(),deps.calendar);
    if(timing.status!=='REVIEW')return reply(409,{ok:false,reason:timing.reason});
    const ok=await deps.store.assignFixture({id:b.fixtureId,staffCode:b.staffCode,product:b.product,priority:b.priority,deadline:timing.deadline});
    return reply(ok?200:409,{ok,deadline:ok?timing.deadline:null});
   }
   const result=await proof({...req,body:{action:'check_own_pending'}});
   if(result.status!==200)return reply(result.status,{ok:false,reason:result.body.reason});
   const staffCode=result.body.staffCode;
   if(action==='staff_link'){const ok=await deps.store.link(staffCode);return reply(ok?200:409,{ok,staffCode:ok?staffCode:undefined,linked:ok});}
   if(action==='staff_queue'){const rows=await deps.store.queue(staffCode);return reply(rows===null?403:200,{ok:rows!==null,staffCode:rows===null?undefined:staffCode,rows:rows??[]});}
   const ok=await deps.store.transition(staffCode,b.fixtureId,action==='staff_accept'?'accept':'finish');
   return reply(ok?200:409,{ok});
  }catch{return reply(503,{ok:false,reason:'verification_unavailable'});}
 };
}
