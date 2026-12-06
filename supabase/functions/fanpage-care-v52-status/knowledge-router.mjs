// Read-only router for real reviewed public records. No external calls or dispatch.
import {normalize,classify} from './policy-core.mjs';
import {publicPrompt,validateDraft} from './provider-policy.mjs';
import {bilingualCandidates} from './operations-policy.mjs';
const canonical=s=>normalize(s).replace(/[?!.,:;]+/g,' ').replace(/\s+/g,' ').trim();
const stop=new Set(['la','gi','cho','hoi','ve','cua','co','khong','the','nao','tpbank','em','anh','chi','toi','xin','biet','muon','tim','hieu']);
const tokens=s=>new Set(canonical(s).split(/[^a-z0-9]+/).filter(t=>t.length>1&&!stop.has(t)));
const result=(route,reason,extra={})=>({route,reason,sent:false,external_calls:0,review_required:true,...extra});
export function routePublicQuery(query,rows,now=Date.now()){
 if(typeof query!=='string'||!query.trim()||query.length>200)return result('review','invalid_query');
 const q=canonical(query),category=classify(query);
 if(category==='urgent')return result('urgent','official_support_handoff');
 if(['sensitive','injection','personalized'].includes(category)||/\b(?:pin|cvv|cvc|password|passport|email)\b|\d{4,}/i.test(q))return result('handoff','privacy_or_personalized');
 if(category==='restricted'||/\b(?:interest rate|loan term|deposit rate|interest|repayment|phi|fee|lai|vay.*thang)\b/i.test(q))return result('policy_review','mandatory_human_review');
 if(category==='lead')return result('lead_review','consent_and_rbo_review');
 if(category!=='general'||!Array.isArray(rows)||rows.length>200)return result('review','incomplete_or_invalid_index');
 const active=rows.filter(r=>publicPrompt(r,now)&&validateDraft(r.answer));
 const exact=active.filter(r=>canonical(r.question)===q);
 const safeSource=r=>({id:r.id,version:r.version,question:r.question,url:r.source_url});
 if(exact.length>1)return result('review','ambiguous_sources',{candidates:exact.slice(0,5).map(safeSource)});
 if(exact.length===1)return result('faq','approved_exact_text',{answer:exact[0].answer,source:safeSource(exact[0])});
 const qs=tokens(q);
 if(!qs.size)return result('review','no_approved_match');
 const matches=active.map(r=>{const ts=tokens(r.question);const overlap=[...qs].filter(t=>ts.has(t)).length;return {r,overlap,score:overlap/Math.max(qs.size,ts.size,1)};}).filter(x=>x.overlap>=2&&x.score>=0.5).sort((a,b)=>b.score-a.score);
 if(matches.length)return result('review','lexical_candidates_only',{candidates:matches.slice(0,5).map(x=>safeSource(x.r))});
 const semantic=bilingualCandidates(query,active);if(semantic.length)return result('review','bilingual_concept_candidates',{candidates:semantic.slice(0,5).map(safeSource)});
 return result('review','knowledge_gap');
}
