// Owner-approved weekly schedule. Explicit closure list is required, simulation only.
import {previewSlaDeadline} from './agent-business-sla.mjs';
export const OWNER_POLICY=Object.freeze({timeZone:'Asia/Ho_Chi_Minh',weekdays:Object.freeze([1,2,3,4,5]),sessions:Object.freeze([Object.freeze([480,720]),Object.freeze([780,1020])])});
const DAY=86400000,OFFSET=25200000;
const dayOf=s=>{if(typeof s!=='string'||!/^20\d\d-\d\d-\d\d$/.test(s))return NaN;const d=Date.parse(s+'T00:00:00Z');return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===s?d:NaN;};
export function buildOwnerPreviewCalendar(i){
 if(!i||typeof i!=='object'||Array.isArray(i)||Object.keys(i).length!==4||!['from','until','closedDates','reviewedForSimulation'].every(k=>Object.hasOwn(i,k))||i.reviewedForSimulation!==true||!Array.isArray(i.closedDates))return null;
 const from=dayOf(i.from),until=dayOf(i.until);
 if(!Number.isFinite(from)||!Number.isFinite(until)||until<=from||until-from>366*DAY||i.closedDates.length>366)return null;
 const closed=new Set();for(const s of i.closedDates){const d=dayOf(s);if(!Number.isFinite(d)||d<from||d>=until||closed.has(d))return null;closed.add(d);}
 const intervals=[];for(let d=from;d<until;d+=DAY){if(closed.has(d)||!OWNER_POLICY.weekdays.includes(new Date(d).getUTCDay()))continue;for(const [a,b] of OWNER_POLICY.sessions)intervals.push({start:d-OFFSET+a*60000,end:d-OFFSET+b*60000});}
 return {approvedForSimulation:true,coverageStart:from-OFFSET,coverageEnd:until-OFFSET,intervals};
}
export function ownerPreviewDeadline(level,receivedAt,c){return previewSlaDeadline(level,receivedAt,buildOwnerPreviewCalendar(c));}
