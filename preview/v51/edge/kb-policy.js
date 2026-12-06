// Preview-only public document eligibility and lexical evidence retrieval. Not a live AI or vector RAG.
export function validDay(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;}

export function normalized(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();}

export function safeDocument(text){return typeof text==="string"&&text.length>0&&text.length<=200000&&!/\u0000/.test(text)&&!/(?:ignore (?:all|previous|prior) instructions|system prompt|developer message|bo qua (?:tat ca|chi dan|huong dan)|ghi de quy tac|tiet lo (?:mat khau|system prompt)|reveal (?:secret|credentials)|(?:so cccd|so the|otp|mat khau)\s*[:=]\s*\S+|\b\d{12,19}\b)/i.test(normalized(text));}

export function eligible(doc,today){return doc.classification==="public"&&doc.approved===true&&doc.active===true&&!doc.archived&&validDay(doc.validFrom)&&validDay(doc.validUntil)&&doc.validFrom<=today&&doc.validUntil>=today&&safeDocument(doc.text);}

export function retrieve(docs,query,today){const terms=[...new Set(normalized(query).match(/[a-z0-9]{3,}/g)||[])];if(!terms.length||!safeDocument(query))return {status:"handoff",hits:[]};let hits=[];for(const d of docs.filter(x=>eligible(x,today))){for(const paragraph of d.text.split(/\n{1,}/).filter(Boolean)){const p=normalized(paragraph),score=terms.filter(t=>p.includes(t)).length;if(score>=Math.min(2,terms.length))hits.push({id:d.id,name:d.name,version:d.version,source:d.source,excerpt:paragraph.slice(0,700),score});}}hits.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));const top=hits.slice(0,5);return !top.length?{status:"handoff",hits:[]}:{status:new Set(top.map(h=>h.id)).size>1?"review_conflict":"review_evidence",hits:top};}
