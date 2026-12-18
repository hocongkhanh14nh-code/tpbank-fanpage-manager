import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {bufferProvider,approvedStorage} from './buffer-provider.mjs';
import {DESTINATION as d} from './schedule-contract.mjs';
import {runServerTick} from './worker.mjs';
const bytes=Buffer.from('89504e470d0a1a0a0000000000000000000000','hex');
const sha256=createHash('sha256').update(bytes).digest('hex');
const contentId='12345678-1234-1234-1234-123456789012';
const img={type:'image',bucket:'fanpage-draft-media',path:contentId+'/'+sha256+'.webp',sha256};
const original={...img,bucket:'fanpage-originals-v39',path:sha256+'.png'};
const job={provider:'buffer',contentId,approved:true,snapshotCurrent:true,ownerActive:true,compliance:'PASS',message:'synthetic',dueAt:3600000,images:[original]};
const storage=approvedStorage({from:()=>({download:async()=>({data:new Blob([bytes])})})});
const asset='a'.repeat(24),remote='b'.repeat(24);
const row={id:remote,channelId:d.channelId,status:'scheduled',dueAt:new Date(job.dueAt).toISOString(),text:job.message,assets:[{id:asset}]};
function setup({rows=[],timeout=false,quota=true,wrong=false,paused=false,more=false}={}){
 const calls=[];
 const provider=bufferProvider({key:'fixture',clock:()=>0,db:{reserveRequest:async op=>{calls.push(op);return quota}},fetcher:async(url,init)=>{
 assert.equal(init.redirect,'error');
 if(url==='https://uploads.buffer.com/uploads')return Response.json({id:asset,status:'ready'},{status:201});
 assert.equal(url,'https://api.buffer.com');
 const {query,variables}=JSON.parse(init.body);
 if(query.includes('Destination'))return Response.json({data:{account:{organizations:[{id:d.organizationId}]},channels:[{id:d.channelId,organizationId:d.organizationId,service:'facebook',serviceId:wrong?'bad':d.pageId,type:'page',timezone:d.timezone,isDisconnected:false,isLocked:false,isQueuePaused:paused,allowedActions:['readUpdates','scheduleUpdates']}]}});
 if(query.includes('Calendar'))return Response.json({data:{posts:{edges:rows.map(node=>({node})),pageInfo:{hasNextPage:more}}}});
 assert.equal(variables.input.mode,'customScheduled');assert.equal(variables.input.dueAt,row.dueAt);
 assert.deepEqual(variables.input.assets,[{image:{id:asset}}]);
 if(timeout)throw Error('lost');
 rows.push(row);return Response.json({data:{createPost:{__typename:'PostActionSuccess',post:{id:remote}}}});
 }});
 return {calls,provider};
}
test('server defaults closed',async()=>assert.equal((await runServerTick({})).state,'disabled'));
test('verified bytes, schedule, exact readback and no repeated mutation',async()=>{
 const {calls,provider:p}=setup();await p.preflight(job);
 await p.upload(await storage.readApproved(original,job));await p.preflight(job);
 assert.equal((await p.schedule(job,[asset])).id,remote);
 assert.deepEqual(await p.readback(remote,job,[asset]),{exact:true,status:'scheduled'});
 await assert.rejects(p.schedule(job,[asset]));assert.equal(calls.filter(x=>x==='create').length,1);
});
test('lost response never retries',async()=>{
 const {calls,provider:p}=setup({timeout:true});await p.preflight(job);await p.upload(await storage.readApproved(original,job));
 await assert.rejects(p.schedule(job,[asset]),/lost/);await assert.rejects(p.schedule(job,[asset]));assert.equal(calls.filter(x=>x==='create').length,1);
});
for(const reason of ['wrong','paused','more','quota'])test('block '+reason,async()=>{
 const {provider:p}=setup({[reason]:reason!=='quota'});await assert.rejects(p.preflight(job));
});
test('conflicting calendar blocks upload',async()=>{
 const {provider:p}=setup({rows:[row]});assert.equal((await p.preflight(job)).collision,true);await assert.rejects(p.upload(await storage.readApproved(original,job)));
});
test('wrong poster invalidates readback',async()=>assert.equal((await setup({rows:[row]}).provider.readback(remote,job,[remote])).exact,false));
test('reject path belonging to another draft',async()=>await assert.rejects(storage.readApproved(img,{contentId:'other',images:[img]}),/INVALID_PATH/));
test('reject changed bytes',async()=>await assert.rejects(approvedStorage({from:()=>({download:async()=>({data:new Blob([bytes,'changed'])})})}).readApproved(original,job),/IMAGE_MISMATCH/));
