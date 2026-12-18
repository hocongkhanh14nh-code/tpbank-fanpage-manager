export const PAGE="103251161490806";
const id=x=>typeof x==="string"&&/^[0-9a-f]{24}$/i.test(x);
export function selectChannel(orgs,channels){
 if(!Array.isArray(orgs)||orgs.length!==1||!id(orgs[0].id))throw Error("ORGANIZATION_NOT_ISOLATED");
 if(!Array.isArray(channels)||channels.length!==1)throw Error("CHANNEL_NOT_ISOLATED");
 const c=channels[0];
 if(!id(c.id)||c.service!=="facebook"||c.type!=="page"||c.serviceId!==PAGE||c.organizationId!==orgs[0].id)throw Error("FACEBOOK_PAGE_MISMATCH");
 if(c.isDisconnected!==false||c.isLocked!==false)throw Error("CHANNEL_NOT_READY");
 if(typeof c.isQueuePaused!=="boolean"||!Array.isArray(c.allowedActions)||typeof c.timezone!=="string")throw Error("CHANNEL_SCHEMA_UNVERIFIED");
 return {organizationId:orgs[0].id,channelId:c.id,pageId:PAGE,timezone:c.timezone,queuePaused:c.isQueuePaused,channelSchedulingAllowed:c.allowedActions.includes("scheduleUpdates"),channelReadingAllowed:c.allowedActions.includes("readUpdates")};
}
async function query(fetcher,key,q){
 const r=await fetcher("https://api.buffer.com",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({query:q}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("BUFFER_HTTP_"+r.status);
 const body=await r.text();if(body.length>262144)throw Error("BUFFER_RESPONSE_TOO_LARGE");
 const j=JSON.parse(body);if(j.errors?.length||!j.data)throw Error("BUFFER_GRAPHQL_ERROR");return j.data;
}
export async function probe(key,fetcher=fetch){
 if(typeof key!=="string"||!key.trim()||key.length>8192)throw Error("BUFFER_KEY_MISSING");
 const a=await query(fetcher,key,"query { account { organizations { id } } }");
 const orgs=a.account?.organizations;if(!Array.isArray(orgs)||orgs.length!==1||!id(orgs[0].id))throw Error("ORGANIZATION_NOT_ISOLATED");
 const b=await query(fetcher,key,"query { channels(input:{organizationId:"+JSON.stringify(orgs[0].id)+"}) { id organizationId service serviceId type timezone isDisconnected isLocked isQueuePaused allowedActions } }");
 const c=selectChannel(orgs,b.channels);
 const d=await query(fetcher,key,"query { posts(first:20,input:{organizationId:"+JSON.stringify(c.organizationId)+",filter:{status:[scheduled,sending],channelIds:["+JSON.stringify(c.channelId)+"]}}) { edges { node { id channelId status } } pageInfo { hasNextPage } } }");
 const posts=d.posts;if(!Array.isArray(posts?.edges)||typeof posts.pageInfo?.hasNextPage!=="boolean"||posts.edges.some(x=>!id(x.node?.id)||x.node.channelId!==c.channelId||!["scheduled","sending"].includes(x.node.status)))throw Error("POSTS_RESPONSE_UNVERIFIED");
 return {ok:true,...c,postsReadVerified:true,queuedCount:posts.edges.length,queueComplete:!posts.pageInfo.hasNextPage,writeTested:false,schedulerEnabled:false};
}
