// Meta transport candidate. Never call against the real Page in Preview.
import {PAGE,POST_ID,graphFeedBody,verifyMetaPost,compareScheduled} from "./policy.js";
export function createMetaTransport({version,token,fetcher=fetch,clock=()=>Date.now()}){
 if(!/^v\d+\.\d+$/.test(version)||typeof token!=="string"||!token)throw Error("META_CONFIG");
 const base="https://graph.facebook.com/"+version+"/";
 const graph=async(path,params={},method="GET",body)=>{
  if(!/^(?:\d+_\d+|\d+\/(?:photos|feed|scheduled_posts|published_posts))$/.test(path))throw Error("META_PATH");
  const url=new URL(base+path);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
  const res=await fetcher(url,{method,headers:{Authorization:"Bearer "+token},body,signal:AbortSignal.timeout(12000),redirect:"error"});
  let d;try{d=await res.json()}catch{throw Error("META_AMBIGUOUS")}
  if(!res.ok||d?.error)throw Error(method==="GET"?"META_READ_FAILED":"META_WRITE_UNVERIFIED");
  return d;
 };
 async function readScheduled(){
  const items=[];let after="";
  // Never follow a paging URL containing the Page token. Rebuild an allowlisted URL.
  for(let i=0;i<5;i++){
   const d=await graph(PAGE+"/scheduled_posts",{fields:"id,message,is_published,scheduled_publish_time",limit:50,...(after?{after}:{})});
   if(!Array.isArray(d?.data))throw Error("META_READ_FAILED");
   items.push(...d.data);
   if(!d.paging?.next)return {items,complete:true};
   const next=d.paging?.cursors?.after;if(typeof next!=="string"||!next||next===after)return {items,complete:false};after=next;
  }
  return {items,complete:false};
 }
 async function scheduleOnce({message,at,photos,onStage}){
  // onStage must durably reserve the attempt before this function is entered.
  // Never retry a write on timeout, invalid JSON or any unknown response.
  if(typeof onStage!=="function"||!Array.isArray(photos)||photos.length<1||photos.length>10)throw Error("INVALID_SCHEDULE");
  if(at-Math.floor(clock()/1000)<720||at-Math.floor(clock()/1000)>75*86400)throw Error("SCHEDULE_WINDOW");
  for(const photo of photos){
   if(!(photo?.blob instanceof Blob)||photo.blob.size<16||photo.blob.size>8*1024*1024||!["image/png","image/jpeg","image/webp"].includes(photo.blob.type))throw Error("INVALID_IMAGES");
  }
  const remote=await readScheduled();
  if(compareScheduled({...remote,message,at}).state!=="clear")throw Error("META_COLLISION_OR_UNVERIFIED");
  await onStage({state:"sending"});
  const photoIds=[];let id=null;
  try{
   for(const photo of photos){
    const form=new FormData();form.set("source",photo.blob,"image."+({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[photo.blob.type]));form.set("published","false");form.set("temporary","true");
    const d=await graph(PAGE+"/photos",{},"POST",form);
    if(typeof d?.id!=="string"||!/^\d+$/.test(d.id))throw Error("META_AMBIGUOUS");
    photoIds.push(d.id);await onStage({state:"sending",photoIds:[...photoIds]});
   }
   const payload=graphFeedBody({message,at,photoIds,now:clock()});
   const d=await graph(PAGE+"/feed",{},"POST",payload);
   if(typeof d?.id!=="string"||!POST_ID.test(d.id)||!d.id.startsWith(PAGE+"_"))throw Error("META_AMBIGUOUS");
   id=d.id;await onStage({state:"sending",id,photoIds:[...photoIds]});
   const verified=await graph(id,{fields:"id,message,is_published,scheduled_publish_time"});
   if(!verifyMetaPost({data:verified,id,message,at}))throw Error("META_AMBIGUOUS");
   await onStage({state:"scheduled",id,photoIds:[...photoIds]});return {state:"scheduled",id};
  }catch{
   // Fail closed even when the server accepts a request but the response is lost.
   await onStage({state:"uncertain",id,photoIds:[...photoIds]});
   return {state:"uncertain",id};
  }
 }
 return {readScheduled,scheduleOnce};
}
