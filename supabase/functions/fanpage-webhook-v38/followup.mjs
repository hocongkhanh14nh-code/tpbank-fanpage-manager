// Bounded public-information queries only. Never infer an individual offer or eligibility.
import {normalize,classify} from './policy-core.mjs';
import {sources} from './source-catalog.mjs';
const key=s=>normalize(s).replace(/[?!.,:;]+/g,' ').replace(/\s+/g,' ').trim();
const aliases={
 'qr-product':['qr van nang la gi','qr van nang tpbank','tpbank co qr van nang khong','tim hieu qr van nang'],
 'softpos-product':['softpos la gi','softpos tpbank la gi','tpbank co softpos khong','tim hieu softpos'],
 'auto-product':['tpbank co vay mua o to khong','tpbank co cho vay mua o to khong','tim hieu san pham vay mua o to','toi can tu van vay mua o to','can tu van vay mua o to'],
 'home-product':['tpbank co vay mua nha khong','tpbank co cho vay mua nha khong','tim hieu san pham vay mua nha'],
 'business-product':['tpbank co vay kinh doanh khong','tpbank co cho vay kinh doanh khong','tim hieu san pham vay kinh doanh','tpbank co cho vay kd ko','tpbank co vay kd ko','tpbank co cho vay kinh doanh ko'],
 'card-product':['tpbank co the tin dung khong','tpbank co the tin dung quoc te khong','tim hieu the tin dung tpbank'],
 'deposit-product':['tpbank co tiet kiem khong','tim hieu san pham tiet kiem tpbank']
};
export function publicQuestion(text){
 if(typeof text!=='string'||classify(text)!=='general'||text.length>200||/\d|https?:|@/.test(text))return null;
 const q=key(text),ids=Object.entries(aliases).filter(([,arr])=>arr.includes(q)).map(([id])=>id);
 return ids.length===1?sources.find(s=>s.id===ids[0])?.question??null:null;
}
export function priorBot(row,generation,now=Date.now()){
 if(!row||row.state!=='sent'||row.generation!==generation||!/^[a-f0-9]{64}$/.test(row.outbound_hash||''))return null;
 const at=Date.parse(row.updated_at);if(!Number.isFinite(at)||now-at<5000||now-at>600000)return null;
 return row.outbound_hash;
}
export async function continuedInbound(d,e,page,expected,hash){
 if(!expected||typeof hash!=='function'||!Array.isArray(d?.data)||d.data.length!==1||d.paging?.next)return false;
 const m=d.data[0]?.messages?.data;if(!Array.isArray(m)||m.length!==2)return false;
 // Meta conversation pagination can contain older history. Only the two newest messages matter.
 const [latest,prior]=m;
 if(String(latest?.id)!==e.key.slice(2)||String(latest?.from?.id)!==e.sender||String(prior?.from?.id)!==page||typeof prior?.id!=='string'||prior.id.length>512)return false;
 const a=Date.parse(latest.created_time),b=Date.parse(prior.created_time);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<b||Math.abs(a-e.timestamp)>60000)return false;
 return await hash(prior.id)===expected;
}
export function handoffReason(text){
 const c=classify(text);
 if(c==='urgent')return 'urgent_support_review';
 if(c==='lead')return 'branch_staff_support';
 if(c==='restricted'||c==='personalized')return 'financial_policy_review';
 if(c==='sensitive'||c==='injection')return 'privacy_or_security_review';
 return 'no_approved_public_answer';
}
