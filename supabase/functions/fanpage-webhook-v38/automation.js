import {normalize,classify,validSource,scanPost} from "./policy.js";
export const CHANNELS=["messenger","comment"];
export const TEST_REPLY="TPBank Phú Quốc: Phản hồi tự động thử nghiệm đã thành công. Vui lòng không gửi dữ liệu cá nhân trong bài thử.";
export const TEST_RE=/^TPB-QA-[a-f0-9]{32}$/;
export const ID=/^[0-9]{1,30}$/;
export const COMMENT_ID=/^[0-9]{1,30}(?:_[0-9]{1,30})?$/;
export const scopesFor=ch=>ch==="messenger"?["pages_manage_metadata","pages_messaging"]:["pages_manage_metadata","pages_read_engagement","pages_read_user_content","pages_manage_engagement"];
export const enabled=(settings,ch)=>settings?.master_enabled===true&&(ch==="messenger"?settings.messenger_enabled===true:ch==="comment"&&settings.comment_enabled===true);
export const scopeReady=(scopes,ch)=>CHANNELS.includes(ch)&&Array.isArray(scopes)&&scopesFor(ch).every(x=>scopes.includes(x));
export function timestampMs(value){
 if(typeof value==="string"&&!/^\d+(\.\d+)?$/.test(value))return Date.parse(value);
 const t=Number(value);return t>0?(t<1e12?t*1000:t):NaN;
}
export function fresh(ts,now=Date.now()){return Number.isFinite(ts)&&ts>=now-10*60*1000&&ts<=now+120000;}
export function sensitive(text){
 const t=normalize(text);
 return !t||t.length>500||/(otp|pin\b|mat khau|passcode|cccd|cmnd|can cuoc|ho chieu|tai khoan cua|tai khoan toi|so tai khoan|so the|the cua|du no|so du|lich su giao dich|giao dich cua|ma giao dich|thong tin ca nhan|dia chi nha|so dien thoai|sdt|email|khieu nai|khieu kien|phan anh|lua dao|mat tien|bi tru|bi khoa|khong rut duoc|khong chuyen duoc|chua nhan|loi giao dich|to cao|buc xuc|gian lan|ho so vay|lai suat|bieu phi|phi dich vu|han muc|vay von|vay mua|vay tien|giai ngan)/.test(t)||/\d(?:[\s().-]*\d){5,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|www\./i.test(t);
}
export function exactFAQ(text,ch,entries){
 if(sensitive(text))return null;
 const c=classify(text,ch,entries);
 if(c.category!=="faq"||c.outcome!=="template_draft")return null;
 const candidates=entries.filter(k=>k.active===true&&normalize(k.question)===normalize(text));
 if(candidates.length!==1)return null;
 const k=candidates[0],a=String(k.answer||"").trim();
 if(!validSource(k.source_url)||!a||a.length>900||sensitive(a)||scanPost(a).some(w=>w.level==="HIGH"))return null;
 return {id:k.id,answer:a+"\nNguồn: "+k.source_url};
}
// Receive genuine signed events; diagnostics never include raw IDs/text.
export function extractEvents(payload,pageId){
 const events=[],counts={};
 const note=k=>counts[k]=(counts[k]||0)+1;
 if(payload?.object!=="page"||!Array.isArray(payload.entry)){note("not_page_payload");return {events,counts};}
 for(const e of payload.entry.slice(0,100)){
 if(String(e.id)!==pageId){note("different_or_sample_page");continue;}
 for(const m of (Array.isArray(e.messaging)?e.messaging:[]).slice(0,100)){
 if(m.message?.is_echo||String(m.sender?.id)===pageId){note("own_message");continue;}
 if(!m.message?.mid||String(m.recipient?.id)!==pageId||typeof m.message.text!=="string"||!ID.test(String(m.sender?.id||""))){note("message_non_text_or_missing_identity");continue;}
 const sender=String(m.sender.id);events.push({channel:"messenger",key:"m:"+String(m.message.mid).slice(0,256),sender,target:sender,text:m.message.text,timestamp:timestampMs(m.timestamp)});note("messenger_text");
 }
 for(const c of (Array.isArray(e.changes)?e.changes:[]).slice(0,100)){
 if(c.field!=="feed"){note("other_field");continue;}
 note("feed_received");
 const v=c.value;
 if(v?.item!=="comment"||v.verb!=="add"){note("feed_not_new_comment");continue;}
 if(!COMMENT_ID.test(String(v.comment_id||""))||typeof v.message!=="string"){note("comment_missing_id_or_text");continue;}
 if(String(v.from?.id)===pageId){note("own_comment");continue;}
 const sender=ID.test(String(v.from?.id||""))?String(v.from.id):null;
 if(!sender)note("comment_missing_sender");
 events.push({channel:"comment",key:"c:"+String(v.comment_id),sender,target:String(v.comment_id),post:String(v.post_id||""),parent:String(v.parent_id||""),text:v.message,timestamp:timestampMs(v.created_time)});note("comment_text");
 }
 }
 return {events:events.slice(0,200),counts};
}
export function buildRequest(version,page,event,answer){
 if(!/^v\d+\.\d+$/.test(version)||!ID.test(page)||!event.sender||event.sender===page||typeof answer!=="string"||!answer.trim()||answer.length>2000)throw Error("invalid_dispatch");
 const root="https://graph.facebook.com/"+version+"/";
 if(event.channel==="messenger"&&ID.test(event.target)&&event.target===event.sender)return {url:root+page+"/messages",body:{recipient:{id:event.target},messaging_type:"RESPONSE",message:{text:answer}}};
 if(event.channel==="comment"&&COMMENT_ID.test(event.target))return {url:root+event.target+"/comments",body:{message:answer}};
 throw Error("invalid_dispatch");
}
export async function sendOnce({version,page,event,answer,token,fetcher=fetch}){
 const request=buildRequest(version,page,event,answer);
 try{
 const r=await fetcher(request.url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(request.body),signal:AbortSignal.timeout(5000)});
 let d;try{d=await r.json()}catch{return {state:"uncertain",reason:"unreadable_meta_response"};}
 if(r.ok&&!d?.error&&((event.channel==="messenger"&&typeof d?.message_id==="string")||(event.channel==="comment"&&typeof d?.id==="string")))return {state:"sent",reason:"meta_confirmed",...(event.channel==="messenger"&&d.message_id.length<=512?{messageId:d.message_id}:{})};
 if(r.status>=500||r.status===429)return {state:"uncertain",reason:"meta_unconfirmed",code:Number.isInteger(d?.error?.code)?d.error.code:null};
 return {state:r.ok?"uncertain":"failed",reason:r.ok?"missing_confirmation":"meta_rejected",code:Number.isInteger(d?.error?.code)?d.error.code:null};
 }catch{return {state:"uncertain",reason:"network_or_timeout_no_retry"};}
}
