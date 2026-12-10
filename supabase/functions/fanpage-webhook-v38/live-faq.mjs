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
// Verify the complete bounded customer-only history; never assume older pages are safe.
export function firstInbound(d,e){
 if(!Array.isArray(d?.data)||d.data.length!==1||d.paging?.next||!e?.sender||typeof e.key!=='string'||!Number.isFinite(e.timestamp))return false;
 const m=d.data[0]?.messages;
 if(!Array.isArray(m?.data)||m.data.length<1||m.data.length>25||m.paging?.next)return false;
 const [latest]=m.data;
 const a=Date.parse(latest?.created_time);
 if(String(latest?.id)!==e.key.slice(2)||String(latest?.from?.id)!==e.sender||!Number.isFinite(a)||Math.abs(a-e.timestamp)>60000)return false;
 const ids=new Set();let previous=a;
 for(const item of m.data){
  const at=Date.parse(item?.created_time);
  if(typeof item?.id!=='string'||!item.id||ids.has(item.id)||String(item?.from?.id)!==e.sender||!Number.isFinite(at)||at>previous)return false;
  ids.add(item.id);previous=at;
 }
 return true;
}
export function unansweredComment(d,e,post,page){
 return typeof e.post==='string'&&e.post.startsWith(page+'_')&&COMMENT_ID.test(e.post)&&e.parent===e.post&&String(post?.id)===e.post&&String(post?.from?.id)===page&&String(d?.id)===e.target&&String(d?.from?.id)===e.sender&&d?.message===e.text&&!d?.parent?.id&&d?.is_hidden===false&&Array.isArray(d?.comments?.data)&&d.comments.data.length===0&&!d.comments.paging?.next;
}
export function metaReady(me,apps,page,appId,ch){
 return String(me?.id)===page&&Array.isArray(apps?.data)&&!apps.paging?.next&&apps.data.some(a=>String(a.id)===appId&&Array.isArray(a.subscribed_fields)&&a.subscribed_fields.includes(ch==='messenger'?'messages':'feed'));
}
export function graphPathSafe(path){return /^(?:me|\d{1,30}(?:_[0-9]{1,30})?)(?:\/(?:conversations|subscribed_apps))?$/.test(path);}
const existenceRules=Object.freeze({
 "auto-product":{heading:/\bvay\b.{0,70}\bmua\b.{0,25}\b(?:o\s*to|oto)\b/,body:/\b(?:goi|san pham|giai phap)\s+vay\s+mua\s+(?:o\s*to|oto)\b/},
 "home-product":{heading:/\bvay\b.{0,60}\bmua nha\b.{0,65}\b(?:sua nha|xay sua)\b/,body:/\b(?:goi|san pham|giai phap)\s+(?:san pham\s+)?vay mua nha\b/},
 "card-product":{heading:/\bthe tin dung quoc te\b|\bthe tin dung\b/,body:/\btpbank\s+(?:vietnam airlines\s+)?(?:visa|mastercard|jcb)\b/},
 "business-product":{heading:/\bvay\b.{0,50}\bkinh doanh\b/,body:/\btpbank\s+mang den giai phap vay the chap\b/}
});
const visibleText=s=>s.replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|apos);/gi,' ').replace(/&#(\d{1,6});/g,(_,n)=>{const v=Number(n);return v>0&&v<=0x10ffff?String.fromCodePoint(v):' ';}).replace(/&#x([a-f0-9]{1,6});/gi,(_,n)=>{const v=parseInt(n,16);return v>0&&v<=0x10ffff?String.fromCodePoint(v):' ';}).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/\s+/g,' ').trim();
export function existenceEvidence(k,html,now=Date.now()){
 if(!k||!publicPrompt(k,now)||!validateDraft(k.answer)||k.scope?.source_monitor_hold===true||typeof html!=='string'||html.length>2000000)return false;
 const catalog=sources.find(s=>s.url===k.source_url&&s.question===k.question&&s.answer===k.answer),rule=catalog&&existenceRules[catalog.id];
 if(!rule)return false;
 const cleaned=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|template|noscript|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
 const headings=[...cleaned.matchAll(/<(title|h1|h2)\b[^>]*>([\s\S]{1,500}?)<\/\1\s*>/gi)].map(m=>visibleText(m[2]));
 const body=visibleText(cleaned.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi,' '));
 // Positive current publication, never infer availability from menu links, scripts, or withdrawn-product pages.
 if(/(?:ngung|tam dung|dung|khong con)\s+(?:cung cap|trien khai|ap dung|kinh doanh)|(?:san pham|dich vu)\s+da\s+(?:ngung|dung)|\b404\b.{0,30}\bnot found\b|khong tim thay trang/.test(body))return false;
 return headings.some(h=>rule.heading.test(h))&&rule.body.test(body);
}
// Versioned evidence: raw-byte proof remains the default. A text baseline must be
// explicitly approved with the knowledge record; never fall back from a failed hash.
export function sourceTextV1(html){
 return html.normalize('NFC').replace(/<!--[\s\S]*?-->/g,' ')
 .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
 .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;|&#xA0;/gi,' ')
 .replace(/\s+/g,' ').trim();
}
const unverifiedSource=(reason,existence=false)=>({exact:false,existence,reason});
export async function sourceEvidenceDetails(k,fetcher=fetch){
 try{
  const mode=k.scope?.source_proof_mode??'raw_v1';
  if(!['raw_v1','text_v1'].includes(mode))return unverifiedSource('source_proof_mode_invalid');
  if(mode==='text_v1'&&(!k.approved_by||k.status!=='approved'))return unverifiedSource('source_text_baseline_unapproved');
  let u=new URL(k.source_url);
  if(!sources.some(s=>s.url===u.href))return unverifiedSource('source_url_not_allowed');
  const signal=AbortSignal.timeout(6000);
  let r;
  for(let hop=0;hop<=3;hop++){
   if(u.protocol!=='https:'||!['tpb.vn','www.tpb.vn'].includes(u.hostname)||u.username||u.password||u.port)return unverifiedSource('source_redirect_not_allowed');
   r=await fetcher(u.href,{redirect:'manual',signal,headers:{Accept:'text/html','Accept-Language':'vi-VN,vi;q=0.9'}});
   if(![301,302,303,307,308].includes(r.status))break;
   const dest=r.headers.get('location');await r.body?.cancel();if(!dest||hop===3)return unverifiedSource('source_redirect_invalid');u=new URL(dest,u);
  }
  if(!r?.ok)return unverifiedSource('source_http_unavailable');
  if(!r.body||!(r.headers.get('content-type')||'').toLowerCase().includes('text/html'))return unverifiedSource('source_content_type_invalid');
  const reader=r.body.getReader(),parts=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2000000)return unverifiedSource('source_size_limit');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
  if(!n)return unverifiedSource('source_empty');const bytes=new Uint8Array(n);let at=0;for(const chunk of parts){bytes.set(chunk,at);at+=chunk.length;}
  const html=new TextDecoder().decode(bytes);
  const visible=sourceTextV1(html);
  if(!visible||!sourceMatches(k.source_url,visible))return unverifiedSource('source_product_evidence_missing');
  const input=mode==='text_v1'?new TextEncoder().encode(visible):bytes;
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',input)),v=>v.toString(16).padStart(2,'0')).join('');
  if(h===k.source_hash)return {exact:true,existence:false,reason:'verified'};
  return unverifiedSource('source_hash_mismatch',mode==='raw_v1'&&existenceEvidence(k,html));
 }catch{return unverifiedSource('source_fetch_or_read_failed');}
}
export async function sourceEvidence(k,fetcher=fetch){const {exact,existence}=await sourceEvidenceDetails(k,fetcher);return {exact,existence};}
export async function sourceProofDetails(k,fetcher=fetch){return (await sourceEvidenceDetails(k,fetcher)).reason;}
export async function sourceProof(k,fetcher=fetch){return (await sourceEvidence(k,fetcher))?.exact===true;}
/** @param {{version:string,page:string,appId:string,e:any,token:string,fetcher?:typeof fetch,priorHash?:string|null,hashOutbound?:((id:string)=>Promise<string>)|null,includePostText?:boolean}} options */
export async function contextProof({version,page,appId,e,token,fetcher=fetch,priorHash=null,hashOutbound=null,includePostText=false}){
 try{
  if(!ID.test(page)||!ID.test(appId)||!/^v\d+\.\d+$/.test(version))return {ok:false,reason:'meta_invalid_context_config'};
  const get=async(path,params)=>{
   if(!graphPathSafe(path))throw Error('unsafe_graph_path');
   const u=new URL('https://graph.facebook.com/'+version+'/'+path);
   for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
   const r=await fetcher(u.href,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(4000)});
   const d=await r.json();if(!r.ok||d.error)throw Error('graph_unverified');return d;
  };
  const [me,apps]=await Promise.all([get('me',{fields:'id'}),get(page+'/subscribed_apps',{fields:'id,subscribed_fields',limit:'100'})]);
  if(!metaReady(me,apps,page,appId,e.channel))return {ok:false,reason:'meta_identity_or_subscription_unverified'};
  if(e.channel==='messenger'){const d=await get(page+'/conversations',{platform:'messenger',user_id:e.sender,fields:'id,messages.limit('+(priorHash?2:25)+'){id,from{id},created_time}',limit:'2'});const ok=priorHash?await continuedInbound(d,e,page,priorHash,hashOutbound):firstInbound(d,e);if(ok)return {ok:true,reason:'context_verified'};
   const messages=d?.data?.[0]?.messages;
   if(d?.data?.length!==1||d.paging?.next)return {ok:false,reason:'meta_messenger_conversation_unverified'};
   if(!Array.isArray(messages?.data)||String(messages.data[0]?.id)!==e.key.slice(2))return {ok:false,reason:'meta_messenger_latest_event_unverified'};
   if(messages.data.slice(1).some(m=>String(m?.from?.id)===page))return {ok:false,reason:'meta_messenger_prior_page_reply_unverified'};
   if(messages.paging?.next)return {ok:false,reason:'meta_messenger_older_history_unverified'};
   return {ok:false,reason:'meta_messenger_history_unverified'};}
  if(e.channel==='comment'&&e.post?.startsWith(page+'_')&&e.parent===e.post&&COMMENT_ID.test(e.target)&&COMMENT_ID.test(e.post)){
   const [comment,post]=await Promise.all([get(e.target,{fields:'id,from{id},message,parent{id},is_hidden,comments.limit(1){id}'}),get(e.post,{fields:includePostText?'id,from{id},message':'id,from{id}'})]);
   const ok=unansweredComment(comment,e,post,page);
   if(ok&&includePostText&&typeof post.message==='string'&&post.message.length<=1000)return {ok,reason:'context_verified',postText:post.message};
   return {ok,reason:ok?'context_verified':'meta_comment_context_unverified'};
  }
  return {ok:false,reason:'meta_event_context_invalid'};
 }catch{return {ok:false,reason:'meta_context_read_failed'};}
}
export async function verifyContext(args){return (await contextProof(args)).ok;}
