import {inspectRemote} from './reconcile.mjs';
import {DESTINATION as d} from './schedule-contract.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const dueAt=new Date(3600000).toISOString();
const p={id:'a'.repeat(24),channelId:d.channelId,status:'scheduled',text:'fixture',assets:[{id:'b'.repeat(24)}],dueAt};
const job={state:'canceling',remote_id:p.id,provider:'buffer',photo_ids:[p.assets[0].id],snapshot:{body:p.text,scheduled_at:dueAt}};
for(const [name,change,want,deletes] of [
 ['confirmed',{},'cancelled',1],['wrong channel',{channelId:'other'},'uncertain',0],['wrong image',{assets:[]},'uncertain',0],['sent without link',{status:'sent'},'uncertain',0],['sending',{status:'sending'},'uncertain',0],['unconfirmed delete',{},'uncertain',1],['still visible',{},'uncertain',1],['already sent',{status:'sent',sentAt:new Date(0).toISOString(),externalLink:'https://www.facebook.com/fixture'},'published',0]
])test(name,async()=>{
 let writes=0;
 const graph=async(q,v,op)=>{
 if(op==='cancel'){writes++;assert.equal(v.input.id,p.id);return {deletePost:{__typename:'DeletePostSuccess',id:name==='unconfirmed delete'?'x':p.id}}}
 return {posts:{edges:writes&&name!=='still visible'?[]:[{node:{...p,...change}}],pageInfo:{hasNextPage:false}}}};
 assert.equal((await inspectRemote(job,graph,0)).state,want);assert.equal(writes,deletes);
});
