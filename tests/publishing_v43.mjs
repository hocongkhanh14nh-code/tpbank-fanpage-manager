import assert from "node:assert/strict";
import {PAGE,preflight,compareScheduled,graphFeedBody,verifyMetaPost} from "../supabase/functions/fanpage-publish-v43/policy.js";
import {createMetaTransport} from "../supabase/functions/fanpage-publish-v43/transport.js";
const now=Date.parse("2026-12-06T00:00:00Z"),at=Math.floor(now/1000)+7200,version=new Date(now).toISOString(),hash="a".repeat(64),id="11111111-2222-4333-8444-555555555555";
const item={id,platform:"facebook",content_type:"post",status:"approved",approved_at:version,approved_by:id,updated_at:version,scheduled_at:new Date(at*1000).toISOString(),body:"Synthetic QA only",metadata:JSON.stringify({requires_compliance_check:true}),media_assets:JSON.stringify([{type:"image",bucket:"fanpage-draft-media",path:id+"/"+hash+".webp",sha256:hash}])};
const account={external_page_id:PAGE,connection_status:"connected",granted_scopes:["pages_manage_posts","pages_read_engagement"],page_tasks:["CREATE_CONTENT"]};
const args={item,account,now,expectedVersion:version,approvalEvent:{action:"approved"},confirm:true,live:true};
assert.equal(preflight(args).ok,true);
for(const a of [{...args,live:false},{...args,confirm:false},{...args,expectedVersion:"2025-01-01"},{...args,item:{...item,status:"draft"}},{...args,item:{...item,media_assets:[]}},{...args,account:{...account,external_page_id:"123"}},{...args,item:{...item,scheduled_at:version}}])assert.equal(preflight(a).ok,false);
assert.equal(compareScheduled({items:[],complete:false,message:item.body,at}).state,"unverified");
assert.equal(compareScheduled({items:[{message:"other",scheduled_publish_time:at}],complete:true,message:item.body,at}).state,"collision");
const feed=graphFeedBody({message:item.body,at,photoIds:["123"],now});assert.equal(feed.get("published"),"false");assert.equal(feed.get("unpublished_content_type"),"SCHEDULED");
assert.throws(()=>graphFeedBody({message:item.body,at:Math.floor(now/1000),photoIds:["123"],now}));
const postId=PAGE+"_12345";
const verified={id:postId,message:item.body,is_published:false,scheduled_publish_time:at};
assert.equal(verifyMetaPost({data:verified,id:postId,message:item.body,at}),true);
assert.equal(verifyMetaPost({data:{...verified,is_published:true},id:postId,message:item.body,at}),false);
const photo={blob:new Blob([new Uint8Array(32)],{type:"image/webp"})};
async function run(mode){
 const calls=[],stages=[];
 const transport=createMetaTransport({version:"v26.0",token:"synthetic-only",clock:()=>now,fetcher:async(url,opts)=>{
 const path=url.pathname;calls.push([path,opts.method]);
 if(path.endsWith("/scheduled_posts"))return Response.json({data:mode==="collision"?[{message:item.body}]:[]});
 if(path.endsWith("/photos")){assert.equal(opts.body.get("published"),"false");assert.equal(opts.body.get("temporary"),"true");return Response.json({id:"123"});}
 if(path.endsWith("/feed")){assert.equal(opts.body.get("published"),"false");if(mode==="timeout")throw Error("timeout");return Response.json({id:postId});}
 if(path.endsWith(postId))return Response.json(mode==="mismatch"?{...verified,scheduled_publish_time:at+60}:verified);
 throw Error("unexpected mock path");
 }});
 let result;try{result=await transport.scheduleOnce({message:item.body,at,photos:[photo],onStage:async x=>stages.push(x)});}catch(e){result={state:"blocked",error:e.message}}
 return {result,calls,stages};
}
for(const [mode,state,n] of [["ok","scheduled",2],["timeout","uncertain",2],["mismatch","uncertain",2],["collision","blocked",0]]){
 const r=await run(mode);assert.equal(r.result.state,state);assert.equal(r.calls.filter(x=>x[1]==="POST").length,n);if(state==="uncertain")assert.equal(r.stages.at(-1).state,"uncertain");
}
console.log("PASS: publishing policy + simulated Meta transport, no live sends.");
