// Constant public acknowledgement, no model, source claim, personal data or promise of a completed handoff.
import {classify,normalize} from './policy-core.mjs';
import {publicQuestion} from './followup.mjs';
import {sources} from './source-catalog.mjs';
import {publicPrompt,validateDraft} from './provider-policy.mjs';
import {ID,COMMENT_ID,fresh} from './automation.js';
const clean=s=>normalize(s).replace(/[?!.,:;]+/g,' ').replace(/\s+/g,' ').trim();
const greeting=new Set(['chao','xin chao','chao ban','chao anh','chao chi','hello','hi','cho hoi','cho minh hoi','cho em hoi','tu van giup minh','tu van giup em','can tu van','minh can tu van','em can tu van','tu van giup','cho hoi ve san pham','tpbank']);
export function fallbackAllowed(e,now=Date.now()){
 if(!e||!['messenger','comment'].includes(e.channel)||!ID.test(e.sender||'')||!fresh(e.timestamp,now)||e.timestamp>now||typeof e.text!=='string'||!e.text.trim()||e.text.length>200||classify(e.text)!=='general'||/[\d@<>]|https?:|www\.|[\r\n]/i.test(e.text))return false;
 if(e.channel==='comment'&&(!COMMENT_ID.test(e.target||'')||e.parent!==e.post))return false;
 const q=clean(e.text);
 return greeting.has(q)||!!publicQuestion(e.text)||sources.some(s=>clean(s.question)===q);
}
export function fallbackText(channel,event){
 const hello=greeting.has(clean(event?.text||''));
 if(hello)return channel==='comment'?'Trợ lý TPBank Phú Quốc: Dạ chào anh/chị! Anh/chị muốn tìm hiểu sản phẩm nào ạ?':'Trợ lý TPBank Phú Quốc: Dạ chào anh/chị! Anh/chị cần tìm hiểu sản phẩm hoặc dịch vụ nào ạ?';
 return channel==='comment'?'Trợ lý TPBank Phú Quốc: Dạ, em chưa đủ thông tin đã xác minh về câu hỏi này. Anh/chị vui lòng nhắn tin Fanpage để được tư vấn.':'Trợ lý TPBank Phú Quốc: Dạ, em chưa đủ thông tin đã xác minh về câu hỏi này. Anh/chị có thể trao đổi thêm với nhân viên TPBank Phú Quốc tại đây.';
}
export function chooseReply({event,knowledge,verifiedSource,verifiedExistence=false,allowFallback,now=Date.now()}){
 if(knowledge&&verifiedSource===true)return {mode:'faq',answer:'Trợ lý TPBank Phú Quốc: Dạ, '+knowledge.answer+'\nNguồn: '+knowledge.source_url};
 const catalog=knowledge&&sources.find(s=>s.url===knowledge.source_url&&s.question===knowledge.question&&s.answer===knowledge.answer);
 // Only the unchanged, already-approved existence answer plus its caveat, with independent proof of current official publication. Never use this for terms, fees, rates, or benefits.
 if(verifiedExistence===true&&catalog&&['auto-product','home-product','card-product','business-product'].includes(catalog.id)&&publicPrompt(knowledge,now)&&validateDraft(knowledge.answer)&&knowledge.scope?.source_monitor_hold!==true&&fallbackAllowed(event,now)&&(clean(event.text)===clean(knowledge.question)||publicQuestion(event.text)===knowledge.question))return {mode:'existence',reason:'meta_confirmed_product_existence',answer:'Trợ lý TPBank Phú Quốc: Dạ, '+knowledge.answer+'\nThông tin chính thức: '+knowledge.source_url};
 if(allowFallback===true&&fallbackAllowed(event,now))return {mode:'fallback',answer:fallbackText(event.channel,event),reason:knowledge?'fallback_source_unverified':'fallback_no_approved_answer'};
 return null;
}
