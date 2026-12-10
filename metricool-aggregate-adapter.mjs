// Numeric-only private Metricool MCP import. Never authenticates, persists, schedules or publishes.
export const POST_METRICS=Object.freeze(["FBPO01","FBPO08","FBPO12","FBPO13","FBPO14"]);
export const FOLLOWER_METRICS=Object.freeze(["FBEV17"]);
const exact=(o,k)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function integer(v){if(typeof v==="string"&&/^(0|[1-9]\d*)(\.0+)?$/.test(v))v=Number(v);return Number.isSafeInteger(v)&&v>=0&&v<=1e9?v:null;}
function date(s){if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const d=Date.parse(s);return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===s?d:null;}
const metricDate=s=>typeof s==="string"&&/^\d{8}$/.test(s)?s.slice(0,4)+"-"+s.slice(4,6)+"-"+s.slice(6,8):null;
const order=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
export function adaptMetricool(input,now=Date.now()){
 const hold=reason=>({status:"HOLD",reason,schedule:false,release:false});
 if(!exact(input,["from","to","timingFrom","timingTo","observedAt","postMetrics","followerMetrics","postResponse","followerResponse","timingResponse"])||!Number.isFinite(now))return hold("invalid_envelope");
 const {from,to,timingFrom,timingTo,observedAt,postMetrics,followerMetrics,postResponse,followerResponse,timingResponse}=input;
 const ds=[from,to,timingFrom,timingTo].map(date),stamp=Date.parse(observedAt);
 if(ds.some(x=>x===null)||ds[0]>ds[1]||ds[2]>ds[3]||ds[1]-ds[0]>90*86400000||ds[3]-ds[2]>6*86400000||typeof observedAt!=="string"||!Number.isFinite(stamp)||stamp>now||stamp<ds[1]||now-stamp>7*86400000)return hold("invalid_window");
 if(!order(postMetrics,POST_METRICS)||!order(followerMetrics,FOLLOWER_METRICS))return hold("metric_order");
 if(!exact(postResponse,["rows"])||!Array.isArray(postResponse.rows)||postResponse.rows.length>1000||!exact(followerResponse,["rows"])||!Array.isArray(followerResponse.rows)||followerResponse.rows.length!==1||!exact(timingResponse,["data"])||!Array.isArray(timingResponse.data)||timingResponse.data.length>7)return hold("invalid_response");
 const fr=followerResponse.rows[0];if(!Array.isArray(fr)||fr.length!==2||metricDate(fr[1])!==to||integer(fr[0])===null)return hold("follower_snapshot");
 const posts=[];
 for(const row of postResponse.rows){if(!Array.isArray(row)||row.length!==5)return hold("post_row");const day=metricDate(row[0]),v=row.slice(1).map(integer);if(date(day)===null||day<from||day>to||v.some(x=>x===null))return hold("post_row");const [comments,reach,reactions,shares]=v,interactions=comments+reactions+shares;if(interactions>1e9)return hold("post_row");posts.push({day,reach,interactions});}
 const timing=[],days=new Set(),seen=new Set();
 for(const g of timingResponse.data){if(!exact(g,["dayOfWeek","bestTimesByHour"])||!Number.isInteger(g.dayOfWeek)||g.dayOfWeek<1||g.dayOfWeek>7||days.has(g.dayOfWeek)||!Array.isArray(g.bestTimesByHour)||g.bestTimesByHour.length>24)return hold("timing_row");days.add(g.dayOfWeek);for(const h of g.bestTimesByHour){if(!exact(h,["hourOfDay","value"])||!Number.isInteger(h.hourOfDay)||h.hourOfDay<0||h.hourOfDay>23||integer(h.value)===null)return hold("timing_row");const key=g.dayOfWeek+":"+h.hourOfDay;if(seen.has(key))return hold("timing_duplicate");seen.add(key);timing.push({day:g.dayOfWeek,hour:h.hourOfDay,score:integer(h.value)});}}
 return {status:"REVIEW",snapshot:{source:"metricool_owner_import",from,to,observedAt,followers:integer(fr[0]),posts,timingFrom,timingTo,timing},schedule:false,release:false};
}
