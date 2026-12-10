// Preview-only business calendar; no network, writes, or dispatch authority.
export const SLA_MINUTES=Object.freeze({HOT:15,WARM:30,SERVICE:60});
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const ts=n=>Number.isSafeInteger(n)&&Math.abs(n)<=8.64e15;
const hold=reason=>({status:'HOLD',reason,deadline:null,assign:false,send:false});
export function previewSlaDeadline(level,receivedAt,c){
 if(typeof level!=='string'||!Object.hasOwn(SLA_MINUTES,level)||!ts(receivedAt))return hold('invalid_request');
 if(!exact(c,['approvedForSimulation','coverageStart','coverageEnd','intervals'])||c.approvedForSimulation!==true||!ts(c.coverageStart)||!ts(c.coverageEnd)||c.coverageStart>=c.coverageEnd||!Array.isArray(c.intervals)||c.intervals.length>10000)return hold('missing_or_invalid_calendar');
 if(receivedAt<c.coverageStart||receivedAt>=c.coverageEnd)return hold('outside_calendar_coverage');
 let last=c.coverageStart;
 for(const i of c.intervals){if(!exact(i,['start','end'])||!ts(i.start)||!ts(i.end)||i.start<last||i.start>=i.end||i.end>c.coverageEnd)return hold('invalid_intervals');last=i.end;}
 let remaining=SLA_MINUTES[level]*60000;
 for(const i of c.intervals){const start=Math.max(receivedAt,i.start);if(start>=i.end)continue;const available=i.end-start;if(remaining<=available)return {status:'REVIEW',level,minutes:SLA_MINUTES[level],deadline:new Date(start+remaining).toISOString(),assign:false,send:false,scope:'synthetic_only'};remaining-=available;}
 return hold('insufficient_calendar_coverage');
}
