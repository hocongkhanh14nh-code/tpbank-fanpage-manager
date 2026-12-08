// Numeric-only release evidence; no identifiers, source URLs, content or authority to act.
export const TOPICS=Object.freeze(["account-product","account-shopname","auto-product","business-product","card-product","deposit-product","home-product","qr-product","softpos-product"]);
const fields=["source_id","live_count","preview_count","matching_preview"];
const totals=["live_rbo_prelim","preview_rbo_prelim","internal_queued","verified_published_all","old_scheduled","uncertain"];
const exact=(o,k)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const integer=x=>{if(typeof x==="string"&&/^(0|[1-9][0-9]{0,9})$/.test(x))x=Number(x);return Number.isSafeInteger(x)&&x>=0&&x<=1e9?x:null;};
export function reviewReadiness(rows,counts){
 if(!Array.isArray(rows)||rows.length!==TOPICS.length||!exact(counts,totals))return null;
 const by=new Map();
 for(const r of rows){if(!exact(r,fields)||!TOPICS.includes(r.source_id)||by.has(r.source_id))return null;
  const [l,p,m]=fields.slice(1).map(k=>integer(r[k]));if([l,p,m].includes(null)||m>p||(!l&&m))return null;
  by.set(r.source_id,{source_id:r.source_id,live_count:l,preview_count:p,matching_preview:m});
 }
 const metrics=Object.fromEntries(totals.map(k=>[k,integer(counts[k])]));
 if(Object.values(metrics).includes(null))return null;
 return {topics:TOPICS.map(t=>by.get(t)),counts:metrics};
}
