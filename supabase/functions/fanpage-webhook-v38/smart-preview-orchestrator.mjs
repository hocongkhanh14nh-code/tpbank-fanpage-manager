// Isolated, synthetic-only orchestrator for the shared semantic classifier.
// Deliberately not imported by the live webhook. Never dispatches or stores raw data.
import {semanticReview} from './smart-intent-review.mjs';
import {budgetDecision} from './policy-core.mjs';

const hold=(reason,extra={})=>({mode:'preview_review',action:'hold',reason,send:false,review_required:true,external_calls:0,...extra});
const social=Object.freeze({
 greeting:'Trợ lý AI TPBank Phú Quốc: Em chào anh/chị! Anh/chị đang cần hỗ trợ về vấn đề gì ạ?',
 praise:'Trợ lý AI TPBank Phú Quốc: Em cảm ơn anh/chị đã dành lời động viên!',
 feedback:'Trợ lý AI TPBank Phú Quốc: Em cảm ơn anh/chị đã góp ý. Nội dung này cần được nhân viên tiếp nhận.',
 complaint:'Trợ lý AI TPBank Phú Quốc: Em rất tiếc về trải nghiệm của anh/chị. Vấn đề này cần được nhân viên hỗ trợ.',
 clarification:'Trợ lý AI TPBank Phú Quốc: Anh/chị có thể nói rõ hơn nhu cầu cần hỗ trợ được không ạ?',
});
export function reviewAction(result,channel){
 const base={mode:'preview_review',send:false,review_required:true,reason:result?.reason??'unknown'};
 if(!['messenger','comment'].includes(channel)||!result||result.send!==false)return {...base,action:'hold'};
 const intents=result.intents??[];
 // Refusal dominates commercial action; complaints and mixed intents require review.
 if(intents.includes('decline'))return {...base,action:'stop_sales'};
 if(intents.includes('complaint'))return {...base,action:'human_review',draft:social.complaint};
 if(result.reason==='local_policy_review'||result.reason==='history_policy_review'||result.reason==='post_context_policy_review'||result.reason==='parent_context_policy_review')return {...base,action:'human_review'};
 if(result.reason==='clarification_review')return {...base,action:'clarify',draft:social.clarification};
 if(result.reason==='approved_answer_candidate'&&typeof result.approvedAnswer==='string'&&result.knowledge?.length===1)return {...base,action:'knowledge_review',draft:'Trợ lý AI TPBank Phú Quốc: '+result.approvedAnswer,source:result.knowledge[0]};
 if(result.reason!=='intent_specific_review'||intents.length!==1)return {...base,action:'hold'};
 switch(intents[0]){
  case 'greeting':case 'praise':case 'feedback':return {...base,action:'social_review',draft:social[intents[0]]};
  case 'consultation':case 'application':return {...base,action:'consent_review',draft:channel==='comment'?'Trợ lý AI TPBank Phú Quốc: Anh/chị có muốn trao đổi riêng qua Messenger để được hỗ trợ không ạ?':'Trợ lý AI TPBank Phú Quốc: Anh/chị có muốn trao đổi thêm với chuyên viên tư vấn không ạ?'};
  case 'tag_or_reaction':case 'spam':return {...base,action:'no_reply_review'};
  default:return {...base,action:'hold'};
 }
}
export function budgetGate(config){
 if(config?.capVnd!==150000)return {allow:false,reason:'shared_cap_unverified'};
 return budgetDecision(config);
}
// Fixture inference only: no arbitrary provider callback or network request.
// A future external adapter needs atomic budget reservation, approved model,
// verified price/retention and explicit authorization before any invocation.
export async function runSyntheticReview({input,rows,prediction,settings,now=Date.now()}={}){
 if(input?.mode!=='synthetic'||settings?.mode!=='synthetic'||settings?.master!==true||settings?.[input.channel]!==true||settings?.externalDataAuthorized!==false)return hold('preview_switch_or_scope');
 const result=await semanticReview(input,rows,async()=>prediction,now);
 const action=reviewAction(result,input.channel);
 // Return only allowlisted reason codes, never user utterances or model output.
 return {...action,external_calls:0,semantic_accuracy_measured:false,diagnostic:{channel:input.channel,reason:result.reason,action:action.action}};
}
