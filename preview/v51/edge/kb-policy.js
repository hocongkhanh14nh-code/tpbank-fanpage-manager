// Preview-only public document eligibility and conservative Vietnamese concept retrieval. Not vector RAG.
export function validDay(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;}

export function normalized(s){return String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();}

export function safeDocument(text){return typeof text==="string"&&text.length>0&&text.length<=200000&&!/\u0000/.test(text)&&!/(?:ignore (?:all|previous|prior) instructions|system prompt|developer message|bo qua (?:tat ca|chi dan|huong dan)|ghi de quy tac|tiet lo (?:mat khau|system prompt)|reveal (?:secret|credentials)|(?:so cccd|so the|otp|mat khau)\s*[:=]\s*\S+|\b\d{12,19}\b)/i.test(normalized(text));}

export function eligible(doc,today){return doc.classification==="public"&&doc.approved===true&&doc.active===true&&!doc.archived&&validDay(doc.validFrom)&&validDay(doc.validUntil)&&doc.validFrom<=today&&doc.validUntil>=today&&safeDocument(doc.text);}

// Conservative Vietnamese lexical/concept search. No embedding model or external API.
// All qualifying sources count toward conflict detection, even if only five snippets are displayed.
const STOP=new Set("la gi co khong nao nhu the nao toi minh em anh chi ban xin cho hoi muon can biet thong tin ve cua va voi tai duoc hay nhung mot cac nhieu bao nhieu".split(" "));
const GROUPS=[
 ["vay mua o to","vay mua xe hoi","vay mua oto"],
 ["the tin dung","credit card"],
 ["ma qr","qr code","qr"],
 ["may pos","thiet bi pos","pos"],
 ["softpos","soft pos"],
 ["bieu phi","muc phi","phi"],
 ["lai suat","interest rate"],
 ["tai khoan ho kinh doanh","tai khoan hkd"],
 ["chi luong","tra luong"]
];
function words(s){return normalized(s).match(/[a-z0-9]+/g)||[];}
function phrase(tokens,terms){return tokens.some((_,i)=>terms.every((t,j)=>tokens[i+j]===t));}
function queryGroups(query){
 const tokens=words(query),used=new Set(),groups=[];
 const candidates=GROUPS.flatMap((g,i)=>g.map(s=>({i,terms:s.split(" ")}))).sort((a,b)=>b.terms.length-a.terms.length);
 for(const x of candidates){
  for(let i=0;i<=tokens.length-x.terms.length;i++){
   if(x.terms.every((t,j)=>tokens[i+j]===t&&!used.has(i+j))){
    if(!groups.some(g=>g.id===x.i))groups.push({id:x.i,alternatives:GROUPS[x.i].map(s=>s.split(" "))});
    x.terms.forEach((_,j)=>used.add(i+j));
   }
  }
 }
 for(const [i,t] of tokens.entries())if(!used.has(i)&&!STOP.has(t)&&t.length>=2&&!groups.some(g=>g.id==="word:"+t))groups.push({id:"word:"+t,alternatives:[[t]]});
 return groups;
}
export function retrieve(docs,query,today){
 if(typeof query!=="string"||query.length>300||!safeDocument(query))return {status:"handoff",hits:[]};
 const groups=queryGroups(query);
 if(!groups.length||groups.length>24)return {status:"handoff",hits:[]};
 const matches=[];
 for(const d of docs.filter(x=>eligible(x,today))){
  const tokens=words(d.text);
  if(!groups.every(g=>g.alternatives.some(a=>phrase(tokens,a))))continue;
  const snippets=d.text.split(/\n+/).filter(p=>p.trim()).map((p,index)=>{
   const ts=words(p),score=groups.filter(g=>g.alternatives.some(a=>phrase(ts,a))).length;
   return {id:d.id,name:d.name,version:d.version,source:d.source,excerpt:p.slice(0,700),score,index};
  }).filter(h=>h.score>0).sort((a,b)=>b.score-a.score||a.index-b.index);
  if(snippets.length)matches.push(snippets);
 }
 if(!matches.length)return {status:"handoff",hits:[]};
 // First show one excerpt per document; extra excerpts cannot hide competing sources.
 matches.sort((a,b)=>b[0].score-a[0].score||String(a[0].id).localeCompare(String(b[0].id)));
 const first=matches.map(x=>x[0]),rest=matches.flatMap(x=>x.slice(1)).sort((a,b)=>b.score-a.score||String(a.id).localeCompare(String(b.id))||a.index-b.index);
 const hits=first.concat(rest).slice(0,5).map(({index,...h})=>h);
 return {status:matches.length>1?"review_conflict":"review_evidence",hits,matching_documents:matches.length};
}
