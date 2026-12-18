import {DESTINATION as d} from './schedule-contract.mjs';
const validId=x=>typeof x==='string'&&/^[0-9a-f]{24}$/i.test(x);
const uncertain={state:'uncertain',retry:false};
export async function inspectRemote(j,graph,now=Date.now()){
 const cancel=j.state==='canceling';
 if(j.provider!=='buffer'||!validId(j.remote_id)||!['scheduled','uncertain','canceling'].includes(j.state))return uncertain;
 const query='query Receipt { posts(first:50,input:{organizationId:"'+d.organizationId+'",filter:{channelIds:["'+d.channelId+'"],status:[scheduled,sending,sent,error]}}){ edges { node { id channelId text dueAt status sentAt externalLink assets { id } } } pageInfo { hasNextPage } } }';
 const read=async()=>{const {posts}=await graph(query,{},'reconcile');
 if(!Array.isArray(posts?.edges)||typeof posts.pageInfo?.hasNextPage!=='boolean')throw Error('BAD_READBACK');
 return {matches:posts.edges.map(e=>e.node).filter(p=>p.id===j.remote_id),complete:!posts.pageInfo.hasNextPage}};
 const {matches}=await read(),p=matches[0];
 if(matches.length!==1||p.channelId!==d.channelId||p.text!==j.snapshot.body||Date.parse(p.dueAt)!==Date.parse(j.snapshot.scheduled_at)||
 !Array.isArray(j.photo_ids)||!j.photo_ids.length||!j.photo_ids.every(validId)||!Array.isArray(p.assets)||JSON.stringify(p.assets.map(a=>a.id))!==JSON.stringify(j.photo_ids))return uncertain;
 if(p.status==='sent'){
  const t=Date.parse(p.sentAt);
  if(!Number.isFinite(t)||t>now+60000||typeof p.externalLink!=='string'||!/^https:\/\/(www\.|m\.)?facebook\.com\/[^\s]+$/i.test(p.externalLink))return uncertain;
  return {state:'published',at:new Date(t).toISOString(),url:p.externalLink};
 }
 if(!cancel)return ['sending','scheduled'].includes(p.status)?{state:'scheduled'}:uncertain;
 if(p.status!=='scheduled'||Date.parse(p.dueAt)-now<900000||p.sentAt||p.externalLink)return uncertain;
 const {deletePost:r}=await graph('mutation Cancel($input:DeletePostInput!){ deletePost(input:$input){ __typename ... on DeletePostSuccess { id } } }',{input:{id:p.id}},'cancel');
 if(r?.__typename!=='DeletePostSuccess'||r.id!==p.id)return uncertain;
 const after=await read();
 return after.complete&&!after.matches.length?{state:'cancelled'}:uncertain;
}
