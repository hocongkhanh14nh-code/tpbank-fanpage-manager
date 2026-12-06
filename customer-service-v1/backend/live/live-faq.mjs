import {publicQuestion,continuedInbound} from './followup.mjs';
import {routePublicQuery} from './knowledge-router.mjs';
import {publicPrompt,validateDraft} from './provider-policy.mjs';
import {sources,sourceMatches} from './source-catalog.mjs';
import {scopeReady,enabled,ID,COMMENT_ID} from './automation.js';
export function eligibleFaq(e,rows,now=Date.now(),variants=false){
 if(!e||!['messenger','comment'].includes(e.channel)||typeof e.text!=='string'||!e.sender||!ID.test(e.sender)||typeof e.key!=='string'||!Number.isFinite(e.timestamp)||e.timestamp>now||now-e.timestamp>600000)return null;
 let r=routePublicQuery(e.text,rows,now);
 if(r.route!=='faq'&&variants){const q=publicQuestion(e.text);if(q)r=routePublicQuery(q,rows,now);}
 if(r.route!=='faq'||r.reason!=='approved_exact_text')return null;
 const k=rows.find(x=>x.id===r.source?.id&&x.version===r.source?.version);
 if(!k||k.scope?.source_monitor_hold===true||!publicPrompt(k,now)||!validateDraft(k.answer)||!sources.some(s=>s.url===k.source_url&&s.question===k.question&&s.answer===k.answer)||!/^[a-f0-9]{64}$/.test(k.source_hash))return null;
 return k;
}
export function switches(c,legacy,v1,ch){return c?.enabled===true&&c[ch]===true&&enabled(legacy,ch)&&v1?.live_enabled===false&&v1[ch]===true&&v1.verify_online===true;}
// Older customer-only history is safe only if the latest message is the exact
// fresh inbound and the immediately preceding message is also from that customer.
// Any previous Page/human message, ambiguous ordering or missing metadata still blocks.
export function latestUnansweredInbound(d,e,page){
 if(!Array.isArray(d?.data)||d.data.length!==1||d.paging?.next)return false;
 const m=d.data[0]?.messages;
 if(!Array.isArray(m?.data)||m.data.length!==2||e.sender===page)return false;
 const [latest,prior]=m.data;
 const a=Date.parse(latest?.created_time),b=Date.parse(prior?.created_time);
 return String(latest?.id)===e.key.slice(2)&&String(latest?.from?.id)===e.sender&&
  String(prior?.from?.id)===e.sender&&typeof prior?.id==='string'&&prior.id!==latest.id&&
  Number.isFinite(a)&&Number.isFinite(b)&&a>b&&Math.abs(a-e.timestamp)<=60000;
}
export function firstInbound(d,e){
 if(!Array.isArray(d?.data)||d.data.length!==1||d.paging?.next)return false;
 const m=d.data[0]?.messages;
 return Array.isArray(m?.data)&&m.data.length===1&&!m.paging?.next&&String(m.data[0]?.id)===e.key.slice(2)&&String(m.data[0]?.from?.id)===e.sender;
}
export function unansweredComment(d,e,post,page){
 return typeof e.post==='string'&&e.post.startsWith(page+'_')&&COMMENT_ID.test(e.post)&&e.parent===e.post&&String(post?.id)===e.post&&String(post?.from?.id)===page&&String(d?.id)===e.target&&String(d?.from?.id)===e.sender&&d?.message===e.text&&!d?.parent?.id&&d?.is_hidden===false&&Array.isArray(d?.comments?.data)&&d.comments.data.length===0&&!d.comments.paging?.next;
}
export function metaReady(me,apps,page,appId,ch){
 return String(me?.id)===page&&Array.isArray(apps?.data)&&!apps.paging?.next&&apps.data.some(a=>String(a.id)===appId&&Array.isArray(a.subscribed_fields)&&a.subscribed_fields.includes(ch==='messenger'?'messages':'feed'));
}
export function graphPathSafe(path){return /^(?:me|\d{1,30}(?:_[0-9]{1,30})?)(?:\/(?:conversations|subscribed_apps))?$/.test(path);}
// Versioned evidence: raw-byte proof remains the default. A text baseline must be
// explicitly approved with the knowledge record; never fall back from a failed hash.
export function sourceTextV1(html){
 return html.normalize('NFC').replace(/<!--[\s\S]*?-->/g,' ')
 .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
 .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;|&#xA0;/gi,' ')
 .replace(/\s+/g,' ').trim();
}
export async function sourceProofDetails(k,fetcher=fetch){
 try{
  let u=new URL(k.source_url);
  if(!sources.some(s=>s.url===u.href))return 'source_url_not_allowed';
  const signal=AbortSignal.timeout(6000);
  let r;
  for(let hop=0;hop<=3;hop++){
   if(u.protocol!=='https:'||!['tpb.vn','www.tpb.vn'].includes(u.hostname)||u.username||u.password||u.port)return 'source_redirect_not_allowed';
   r=await fetcher(u.href,{redirect:'manual',signal,headers:{Accept:'text/html','Accept-Language':'vi-VN,vi;q=0.9'}});
   if(![301,302,303,307,308].includes(r.status))break;
   const dest=r.headers.get('location');await r.body?.cancel();if(!dest||hop===3)return 'source_redirect_invalid';u=new URL(dest,u);
  }
  if(!r?.ok)return 'source_http_unavailable';
  if(!r.body||!(r.headers.get('content-type')||'').toLowerCase().includes('text/html'))return 'source_content_type_invalid';
  const reader=r.body.getReader(),parts=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2000000)return 'source_size_limit';parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
  if(!n)return 'source_empty';const bytes=new Uint8Array(n);let at=0;for(const chunk of parts){bytes.set(chunk,at);at+=chunk.length;}
  const html=new TextDecoder().decode(bytes),visible=sourceTextV1(html);
  if(!sourceMatches(k.source_url,visible))return 'source_product_evidence_missing';
  const mode=k.scope?.source_proof_mode??'raw_v1';
  if(!['raw_v1','text_v1'].includes(mode))return 'source_proof_mode_invalid';
  if(mode==='text_v1'&&(!k.approved_by||k.status!=='approved'||!visible))return 'source_text_baseline_unapproved';
  const input=mode==='text_v1'?new TextEncoder().encode(visible):bytes;
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input)),v=>v.toString(16).padStart(2,'0')).join('');
  return h===k.source_hash?'verified':'source_hash_mismatch';
 }catch{return 'source_fetch_or_read_failed';}
}
export async function sourceProof(k,fetcher=fetch){return (await sourceProofDetails(k,fetcher))==='verified';}
export async function verifyContext({version,page,appId,e,token,fetcher=fetch,priorHash=null,hashOutbound=null}){
 try{
  if(!ID.test(page)||!ID.test(appId)||!/^v\d+\.\d+$/.test(version))return false;
  const get=async(path,params)=>{
   if(!graphPathSafe(path))throw Error('unsafe_graph_path');
   const u=new URL('https://graph.facebook.com/'+version+'/'+path);
   for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
   const r=await fetcher(u.href,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(4000)});
   const d=await r.json();if(!r.ok||d.error)throw Error('graph_unverified');return d;
  };
  const [me,apps]=await Promise.all([get('me',{fields:'id'}),get(page+'/subscribed_apps',{fields:'id,subscribed_fields',limit:'100'})]);
  if(!metaReady(me,apps,page,appId,e.channel))return false;
  if(e.channel==='messenger'){const d=await get(page+'/conversations',{platform:'messenger',user_id:e.sender,fields:'id,messages.limit(2){id,from{id},created_time}',limit:'2'});return priorHash?await continuedInbound(d,e,page,priorHash,hashOutbound):(firstInbound(d,e)||latestUnansweredInbound(d,e,page));}
  if(e.channel==='comment'&&e.post?.startsWith(page+'_')&&e.parent===e.post&&COMMENT_ID.test(e.target)&&COMMENT_ID.test(e.post)){
   const [comment,post]=await Promise.all([get(e.target,{fields:'id,from{id},message,parent{id},is_hidden,comments.limit(1){id}'}),get(e.post,{fields:'id,from{id}'})]);
   return unansweredComment(comment,e,post,page);
  }
  return false;
 }catch{return false;}
}
