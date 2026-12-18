import {testDraft,ORG,CHANNEL,PAGE} from './draft-test.mjs';
export async function runCases(testDraft,ORG,CHANNEL,PAGE){
 const marker='abcdef0123456789',assetId='a'.repeat(24),draftId='b'.repeat(24),results=[];
 const assert=(a,b)=>{if(a!==b)throw Error("Assertion failed: "+a+" vs "+b)};
 for(const [fault,expected,stage,writes] of [['',true,'complete',1],['wrongPage',false,'preflight',0],['incomplete',false,'preflight',0],['upload403',false,'upload',0],['uploadTimeout',false,'upload',0],['wrongWidth',false,'upload',0],['writeTimeout',false,'create_draft',1],['graphql',false,'create_draft',1],['scheduled',false,'create_draft',1],['missingDraft',false,'readback',1]]){
  const calls=[];let input;
  const response=(data,status=200)=>({status,ok:status>=200&&status<300,text:async()=>JSON.stringify(data)});
  const fetcher=async(url,opt)=>{
   assert(opt.redirect,'error');
   if(url==='https://uploads.buffer.com/uploads'){
    calls.push('upload');assert(opt.headers['Upload-Length'],String(opt.body.length));
    if(fault==='upload403')return response({},403);
    if(fault==='uploadTimeout')throw Error('network timeout');
    return response({id:assetId,status:'ready',type:'image',mimeType:'image/png',size:opt.body.length,image:{width:fault==='wrongWidth'?1:512,height:512}},201);
   }
   assert(url,'https://api.buffer.com');const q=JSON.parse(opt.body);
   if(q.query.includes('account {')){calls.push('account');return response({data:{account:{organizations:[{id:ORG}]}}})}
   if(q.query.includes('channels(input:')){calls.push('channels');return response({data:{channels:[{id:CHANNEL,organizationId:ORG,service:'facebook',type:'page',serviceId:fault==='wrongPage'?'1':PAGE,timezone:'Asia/Ho_Chi_Minh',isDisconnected:false,isLocked:false,isQueuePaused:false,allowedActions:['readUpdates','scheduleUpdates']}]}})}
   if(q.query.includes('status:[scheduled,sending]')){calls.push('queue');return response({data:{posts:{edges:[],pageInfo:{hasNextPage:fault==='incomplete'}}}})}
   const post=()=>({id:draftId,channelId:CHANNEL,status:'draft',text:input.text,externalLink:null,assets:[{id:assetId}]});
   if(q.query.includes('mutation CreateQADraft')){
    calls.push('draft');input=q.variables.input;
    assert(input.saveToDraft,true);assert(Object.hasOwn(input,'dueAt'),false);
    if(fault==='writeTimeout')throw Error('network timeout');
    if(fault==='graphql')return response({errors:[{message:'mock'}]});
    return response({data:{createPost:{__typename:'PostActionSuccess',post:{...post(),status:fault==='scheduled'?'scheduled':'draft'}}}});
   }
   if(q.query.includes('status:[draft]')){calls.push('readback');return response({data:{posts:{edges:fault==='missingDraft'?[]:[{node:post()}],pageInfo:{hasNextPage:false}}}})}
   throw Error('unexpected query');
  };
  const r=await testDraft('fixture-key',marker,fetcher);assert(r.ok,expected);assert(r.stage,stage);assert(calls.filter(x=>x==='draft').length,writes);
  if(!expected)assert(r.retry,false);else {assert(r.published,false);assert(r.scheduled,false)}
  results.push(fault||'happy path');
 }
 return results;
}
console.log(await runCases(testDraft,ORG,CHANNEL,PAGE));
