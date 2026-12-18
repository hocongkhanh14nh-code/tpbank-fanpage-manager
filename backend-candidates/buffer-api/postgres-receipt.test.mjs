import test from 'node:test';
import assert from 'node:assert/strict';
import {createPostgresStore} from './postgres-foundation.mjs';
import {runBufferWorker} from './worker.mjs';
const C={id:'00000000-0000-4000-8000-000000000001',lease:'00000000-0000-4000-8000-000000000002'};
test('adapter binds every argument rather than interpolating user input',async()=>{
 const calls=[]; const store=createPostgresStore({unsafe:async(q,p)=>{calls.push([q,p]);return [{result:true}]}});
 const unsafe="'; DROP TABLE jobs;--";
 assert.equal(await store.recordRemote(C,unsafe),true);
 assert.equal(calls[0][0],'select fanpage_buffer_v1.record_remote($1::uuid,$2::uuid,$3::text) as result');
 assert.deepEqual(calls[0][1],[C.id,C.lease,unsafe]);
 assert.equal(await store.reserveRequest('invalid'),false);assert.equal(calls.length,1);
});
test('unknown SQL outcomes are not treated as successful state commits',async()=>{
 const store=createPostgresStore({unsafe:async()=>[{result:null}]});
 for(const fn of [()=>store.startWrite(C),()=>store.beforeSchedule(C),()=>store.finish(C,'uncertain','TEST'),()=>store.recordAsset(C,'asset','hash'),()=>store.recordRemote(C,'remote')])assert.equal(await fn(),false);
});
test('worker reports unresolved when blocked status cannot be committed',async()=>{
 const v=await runBufferWorker({mode:'mock',db:{kind:'mock',claim:async()=>C,load:async()=>null,finish:async()=>false},provider:{kind:'mock'}});
 assert.deepEqual(v,{state:'unresolved',reason:'FINAL_COMMIT_FAILED',retry:false});
});
test('worker reports unresolved if write attempt cannot be reconciled in DB',async()=>{
 const img={sha256:'a'.repeat(64)};
 const v=await runBufferWorker({mode:'mock',clock:()=>0,db:{kind:'mock',claim:async()=>C,load:async()=>({approved:true,snapshotCurrent:true,ownerActive:true,provider:'buffer',compliance:'PASS',dueAt:3600000,images:[img]}),startWrite:async()=>true,finish:async()=>false},
 provider:{kind:'mock',preflight:async()=>({exactDestination:true,calendarComplete:true,collision:false,paused:false,limit:10,pending:0,reservations:0}),upload:async()=>{throw Error('timeout')}},
 storage:{readApproved:async()=>({...img,size:100,mimeType:'image/png'})}});
 assert.deepEqual(v,{state:'unresolved',reason:'FINAL_COMMIT_FAILED',retry:false});
});
test('live worker remains disabled',async()=>{
 const v=await runBufferWorker({mode:'live',db:{kind:'postgres'},provider:{kind:'buffer'}});
 assert.equal(v.state,'disabled');
});
