// Explicit fictional fixtures; never indicate actual availability or holidays.
import {proposeOwnerCalendarHandoff} from './agent-owner-handoff.mjs';
const calendar=Object.freeze({from:'2026-12-07',until:'2026-12-22',closedDates:Object.freeze(['2026-12-14']),reviewedForSimulation:true});
const scenarios=Object.freeze({morning:'2026-12-07T09:00:00+07:00',lunch:'2026-12-07T11:50:00+07:00',evening:'2026-12-07T16:50:00+07:00',weekend:'2026-12-11T16:50:00+07:00',closure:'2026-12-14T09:00:00+07:00'});
const roster=[{id:'sim-rbo-a',active:true,approvedForSimulation:true,available:true,specialties:['auto_loan'],capacity:5,open:2,relationship:false},{id:'sim-rbo-b',active:true,approvedForSimulation:true,available:true,specialties:['auto_loan'],capacity:5,open:1,relationship:false}];
export function evaluateOwnerSlaFixture(level,scenario,consent){
 const receivedAt=Object.hasOwn(scenarios,scenario)?Date.parse(scenarios[scenario]):NaN;
 return proposeOwnerCalendarHandoff({mode:'synthetic',channel:'messenger',intent:'consultation',product:'auto_loan',consent:consent===true,consentCurrent:consent===true,contextVerified:true,humanTakeover:false,duplicate:false},roster,level,receivedAt,calendar);
}
export function ownerSlaPanel(el){
 const out=el('p',{role:'status',text:'Chưa thử nghiệm.'});
 const consent=el('input',{type:'checkbox',checked:false,id:'handoff-sim-consent'});
 const levels=el('select',{'aria-label':'Mức SLA giả lập'},...['HOT','WARM','SERVICE'].map(v=>el('option',{value:v,text:v})));
 const when=el('select',{'aria-label':'Thời điểm tiếp nhận giả lập'},...Object.entries({morning:'Thứ Hai 09:00',lunch:'Thứ Hai 11:50',evening:'Thứ Hai 16:50',weekend:'Thứ Sáu 16:50',closure:'Ngày đóng cửa giả định'}).map(([value,text])=>el('option',{value,text})));
 const button=el('button',{type:'button',class:'btn btn-primary',text:'Thử phân công RBO giả lập',onclick:()=>{
 const r=evaluateOwnerSlaFixture(levels.value,when.value,consent.checked);
 const deadline=r.deadline?new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(r.deadline)):'';
 out.textContent=r.status==='REVIEW'?'Ứng viên '+r.candidate+' · '+r.slaLevel+' · Hạn '+deadline+' (GMT+7) · Không phân công thật.':'Tạm chặn · '+r.reason+' · Không gửi hoặc phân công.';
 }});
 return el('section',{class:'workspace-card'},el('h3',{text:'Sales AI — kiểm tra chuyển giao RBO'}),el('p',{text:'Mô phỏng SLA đã duyệt: HOT 15, WARM 30, SERVICE 60 phút; T2–T6 08:00–12:00 và 13:00–17:00. Ngày đóng cửa 14/12 chỉ là dữ liệu thử nghiệm, không phải lịch nghỉ thực tế.'}),el('label',{for:'handoff-sim-consent'},consent,' Có đồng ý trong kịch bản mẫu'),levels,when,button,out);
}
