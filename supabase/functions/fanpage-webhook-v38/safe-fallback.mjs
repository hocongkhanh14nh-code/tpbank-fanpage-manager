// Constant public acknowledgement, no model, source claim, personal data or promise of a completed handoff.
import {classify,normalize} from './policy-core.mjs';
import {publicQuestion} from './followup.mjs';
import {sources} from './source-catalog.mjs';
import {ID,COMMENT_ID,fresh} from './automation.js';
const clean=s=>normalize(s).replace(/[?!.,:;]+/g,' ').replace(/\s+/g,' ').trim();
const greeting=new Set(['chao','xin chao','chao ban','chao anh','chao chi','hello','hi','cho hoi','cho minh hoi','cho em hoi','tu van giup minh','tu van giup em','can tu van','minh can tu van','em can tu van','tu van giup','cho hoi ve san pham','tpbank']);
export function fallbackAllowed(e,now=Date.now()){
 if(!e||!['messenger','comment'].includes(e.channel)||!ID.test(e.sender||'')||!fresh(e.timestamp,now)||e.timestamp>now||typeof e.text!=='string'||!e.text.trim()||e.text.length>200||classify(e.text)!=='general'||/[\d@<>]|https?:|www\.|[\r\n]/i.test(e.text))return false;
 if(e.channel==='comment'&&(!COMMENT_ID.test(e.target||'')||e.parent!==e.post))return false;
 const q=clean(e.text);
 return greeting.has(q)||!!publicQuestion(e.text)||sources.some(s=>clean(s.question)===q);
}
export function fallbackText(channel){
 return channel==='comment'?'Trợ lý tự động TPBank Phú Quốc: Cảm ơn anh/chị đã quan tâm. Hiện chưa đủ thông tin đã xác minh để trả lời tự động. Anh/chị vui lòng nhắn tin Fanpage để trao đổi với nhân viên. Không đăng thông tin cá nhân tại bình luận.':'Trợ lý tự động TPBank Phú Quốc: Cảm ơn anh/chị đã gửi câu hỏi. Hiện chưa đủ thông tin đã xác minh để trả lời tự động. Anh/chị có thể trao đổi với nhân viên qua hộp thư Fanpage. Vui lòng không gửi OTP, mật khẩu hoặc thông tin tài khoản.';
}
export function chooseReply({event,knowledge,verifiedSource,allowFallback,now=Date.now()}){
 if(knowledge&&verifiedSource===true)return {mode:'faq',answer:'Trợ lý tự động TPBank Phú Quốc: '+knowledge.answer+'\nNguồn: '+knowledge.source_url};
 if(allowFallback===true&&fallbackAllowed(event,now))return {mode:'fallback',answer:fallbackText(event.channel),reason:knowledge?'fallback_source_unverified':'fallback_no_approved_answer'};
 return null;
}
