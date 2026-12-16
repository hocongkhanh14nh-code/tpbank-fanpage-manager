// Use only aggregate numbers from the existing, authenticated Meta report. No links, IDs, titles, tokens or messages retained.
const pageName="ngân hàng tiên phong - tpbank phú quốc";
const date=s=>typeof s==="string"&&Number.isFinite(Date.parse(s));
const numeric=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const day=s=>new Date(Date.parse(s)+7*3600000).toISOString().slice(0,10);
export function summarizeMetaReport(r){
 if(!r||typeof r.page_name!=="string"||r.page_name.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()!==pageName||!date(r.checked_at)||!date(r.period?.since)||!date(r.period?.until)||Date.parse(r.period.since)>=Date.parse(r.period.until)||Date.parse(r.period.until)-Date.parse(r.period.since)>91*86400000)return null;
 const rows=r.posts?.ok===true&&Array.isArray(r.posts.records)&&r.posts.records.length<=100?r.posts.records:null;
 const series=r.page_insights?.ok===true&&Array.isArray(r.page_insights.metrics)?r.page_insights.metrics.filter(m=>m.name==="page_post_engagements"&&m.period==="day"):[]; 
 const valid=new Map(),duplicate=new Set();
 if(series.length===1&&Array.isArray(series[0].values)&&series[0].values.length<=100)for(const v of series[0].values){
  if(!date(v.end_time)||!numeric(v.value)||Date.parse(v.end_time)<Date.parse(r.period.since)||Date.parse(v.end_time)>Date.parse(r.period.until))continue;
  const d=day(v.end_time);if(valid.has(d)){duplicate.add(d);continue;}valid.set(d,v.value);
 }
 for(const d of duplicate)valid.delete(d);
 const dates=[...valid.keys()].sort(), engagement=dates.length?dates.reduce((sum,d)=>sum+valid.get(d),0):null;
 // Compare exactly 7 consecutive returned day bins vs 7 previous bins, not unique people.
 let recent=null,prior=null,change=null;
 if(dates.length>=14){const last=dates.slice(-14);if(last.every((d,i)=>!i||Date.parse(d)-Date.parse(last[i-1])===86400000)){
  prior=last.slice(0,7).reduce((n,d)=>n+valid.get(d),0);recent=last.slice(7).reduce((n,d)=>n+valid.get(d),0);if(prior>0)change=Math.round((recent-prior)/prior*10000)/100;
 }}
 return {checkedAt:r.checked_at,from:day(r.period.since),to:day(r.period.until),feedRows:rows?.length??null,feedComplete:rows!==null&&r.posts.has_more===false,engagement,days:dates.length,recent,prior,change,reach:null};
}
