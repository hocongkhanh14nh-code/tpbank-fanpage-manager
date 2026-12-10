import {proposeHandoff} from './agent-handoff-review.mjs';
import {ownerPreviewDeadline} from './agent-owner-calendar.mjs';
export function proposeOwnerCalendarHandoff(event,roster,level,receivedAt,calendar){
 const timing=ownerPreviewDeadline(level,receivedAt,calendar);
 if(timing.status!=='REVIEW')return {status:'HOLD',reason:timing.reason,assign:false,send:false};
 const proposal=proposeHandoff(event,roster,{approvedForSimulation:true,minutes:timing.minutes},receivedAt);
 if(proposal.status!=='REVIEW')return proposal;
 return {...proposal,deadline:timing.deadline,slaLevel:timing.level,assign:false,send:false};
}
