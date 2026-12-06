import assert from "node:assert/strict";
import {createProvider} from "../supabase/functions/fanpage-publish-live-v45/meta.js";
const page="103251161490806",id=page+"_12345",now=Date.parse("2026-12-06T00:00:00Z"),at=now/1000+3600,message="Synthetic QA",photo={blob:new Blob([new Uint8Array(40)],{type:"image/png"})};
const verified={id,message,is_published:false,scheduled_publish_time:at,attachments:{data:[{target:{id:"123"}}]}};
let calls=[],stages=[],mode="ok";
const fetcher=async(u,o)=>{calls.push([u.pathname,o.method]);assert.equal(u.origin,"https://graph.facebook.com");
 if(u.pathname.endsWith("/"+page))return Response.json({id:page});
 if(u.pathname.endsWith("/scheduled_posts")||u.pathname.endsWith("/published_posts"))return Response.json({data:mode==="collision"?[{message}]:[]});
 if(u.pathname.endsWith("/photos")){assert.equal(o.body.get("published"),"false");assert.equal(o.body.get("temporary"),"true");return Response.json({id:"123"});}
 if(u.pathname.endsWith("/feed")){assert.equal(o.body.get("published"),"false");assert.equal(o.body.get("scheduled_publish_time"),String(at));if(mode==="timeout")throw Error("lost");return Response.json({id});}
 if(u.pathname.endsWith(id)&&o.method==="DELETE")return Response.json({success:true});
 if(u.pathname.endsWith(id))return Response.json(mode==="mismatch"?{...verified,attachments:{data:[{target:{id:"987"}}]}}:mode==="published"?{...verified,is_published:true,created_time:new Date(now).toISOString(),permalink_url:"https://www.facebook.com/123/posts/123"}:verified);
 throw Error("unexpected");
};
const opts={page,token:"synthetic",environment:"production",writeEnabled:true,fetcher,clock:()=>now};
const context={message,at,photos:[photo]},stage=async s=>stages.push(s);
const provider=createProvider(opts);
assert.equal((await provider.preflight(context)).state,"clear");
mode="collision";assert.equal((await provider.preflight(context)).state,"collision");mode="ok";
for(const environment of ["preview","production"]){const p=createProvider({...opts,environment,writeEnabled:environment==="preview"});await assert.rejects(()=>p.schedule(context,stage),/LIVE_DISABLED/);}
for(const [m,expected] of [["ok","scheduled"],["timeout","uncertain"],["mismatch","uncertain"]]){mode=m;calls=[];stages=[];const r=await provider.schedule(context,stage);assert.equal(r.state,expected);assert.equal(calls.filter(c=>c[1]==="POST").length,2);assert.ok(stages.some(s=>s.photo_ids?.includes("123")));}
mode="ok";const j={remote_id:id,message,at,photo_ids:["123"]};assert.equal((await provider.cancel(j)).state,"cancelled");
mode="published";const p=createProvider({...opts,clock:()=>now+3600000});assert.equal((await p.lookup(j)).state,"published");await assert.rejects(()=>p.cancel(j),/CANCEL_UNSAFE/);
console.log("PASS live provider mocked contract, guard, timeout, attachment validation, cancellation and reconciliation");
