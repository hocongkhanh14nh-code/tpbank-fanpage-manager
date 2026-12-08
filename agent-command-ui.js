import {AGENTS,incidentPlan,mayExecute,budgetAvailable} from "./agent-command-policy.mjs";
import {runAll} from "./agent-runtime.mjs";
import {proposeHandoff} from "./agent-handoff-review.mjs";
import {routeHybrid} from "./hybrid-ai-policy.mjs";
import {prepareFlexibleDraft,reviewFlexibleDraft,sourceFallback} from "./flexible-advice-policy.mjs";
import {now as adviceNow,request as adviceRequest,records as adviceRecords,candidate as adviceCandidate} from "./flexible-advice-fixture.mjs";
export function commandCenter(el){
 const scenario=el("select",{"aria-label":"Kịch bản lỗi giả lập"},...[
 ["publish_overdue","Bài đăng quá hạn"],["transient_connection","Mất kết nối tạm thời"],["duplicate_risk","Nguy cơ đăng trùng"],["permission_error","Lỗi phân quyền"],["privacy_risk","Nguy cơ lộ dữ liệu"],["data_integrity","Lỗi toàn vẹn dữ liệu"],["code_regression","Lỗi hồi quy"]].map(([value,label])=>el("option",{value,text:label})));
 const verification=el("select",{"aria-label":"Bằng chứng giả lập"},...[
 ["unknown","Chưa xác minh"],["absent","Xác nhận chưa đăng"],["present","Đã xuất hiện trên Facebook"]].map(([value,label])=>el("option",{value,text:label})));
 const stop=el("input",{type:"checkbox",checked:true,id:"agent-lab-stop"});
 const result=el("div",{role:"status","aria-live":"polite",class:"hint",text:"Chưa mô phỏng."});
 const actions={block:"Chặn dữ liệu",reconcile:"Đối soát, không đăng lại",retry_proposal:"Đề xuất thử lại có giới hạn",isolate_proposal:"Đề xuất cô lập",owner_review:"Chờ Owner duyệt",preview_patch:"Phân tích và chuẩn bị bản sửa Preview"};
 const run=el("button",{class:"btn btn-primary",type:"button",text:"Mô phỏng xử lý",onclick:()=>{
  const plan=incidentPlan({kind:scenario.value,verification:verification.value,attempt:0});
  const allowed=mayExecute(plan,"simulation",{killSwitch:stop.checked,verifiedAbsent:verification.value==="absent",atomicLock:true,withinPolicy:true});
  result.textContent=plan.level+" · "+actions[plan.action]+" · "+plan.agents.map(id=>AGENTS.find(a=>a[0]===id)?.[1]).join(" → ")+". "+(allowed?"Điều kiện mô phỏng đạt; không thực thi thật.":"Không tự thực thi; cần đối soát hoặc phê duyệt.");
 }});
 const group=(title,rows)=>el("div",{class:"workspace-card"},el("h3",{text:title}),...rows.map(a=>el("p",{text:a[1]+" — "+a[2]+" · "+(a[0]==="monitor"?"Giám sát shell qua CI; xem nhật ký": "Chưa kích hoạt")})));
 return el("section",{class:"workspace-card","aria-label":"AI Command Center"},el("h2",{text:"AI COMMAND CENTER V1.0"}),el("p",{class:"hint",text:"Lab giả lập · 14 vai trò · Không gọi API AI hoặc ghi dữ liệu. Không phải 14 Agent đang hoạt động."}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app/flexible-qa.html",target:"_blank",rel:"noopener noreferrer",text:"Báo cáo vận hành thật (Owner)"}),group("Điều hành & vận hành (8)",AGENTS.slice(0,8)),group("Kiểm toán & tự khắc phục (6)",AGENTS.slice(8)),runtimePanel(el),handoffReviewPanel(el),hybridPanel(el),flexibleAdvicePanel(el),el("div",{class:"workspace-card"},el("h3",{text:"Nghiệm thu kết nối và bản nháp thật"}),el("p",{class:"hint",text:"Kiểm tra trong AI Customer Center đã xác thực Owner/Admin. Lab này không sử dụng khóa API, không chạy suy luận thật. Không dùng bản nháp dự phòng hoặc cache làm bằng chứng sinh nội dung mới."}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app/customer-service-v1/knowledge.html",target:"_blank",rel:"noopener noreferrer",text:"Mở kho tri thức Preview đã được cấp quyền"})),el("p",{class:"hint",text:"Giám sát định kỳ mỗi 4 giờ khi workflow chạy trên main. Chỉ kiểm tra shell công khai, không truy cập Meta, hội thoại hay cơ sở dữ liệu. Trạng thái thực tế xem tại GitHub Actions."}),el("a",{class:"btn btn-ghost",href:"https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/workflows/agent-command-monitor.yml",target:"_blank",rel:"noopener noreferrer",text:"Nhật ký giám sát kỹ thuật"}),el("div",{class:"workspace-card"},el("h3",{text:"Phòng kỹ thuật AI — mô phỏng sự cố"}),el("label",{text:"Sự cố giả lập"}),el("div",{class:"agent-controls"},scenario,el("label",{text:"Bằng chứng giả lập"}),verification,el("label",{for:"agent-lab-stop"},stop," Dừng tự động (mô phỏng)"),run),result),el("p",{class:"hint",text:"Hạn mức thiết kế: 150.000đ/tháng. Chưa đo chi phí thật; chưa kết nối bộ đặt chỗ ngân sách phía máy chủ. "+(budgetAvailable(0,0,150000)?"Kiểm tra giới hạn mẫu đạt.":"Kiểm tra giới hạn mẫu lỗi.")}));
}

// Closed synthetic workflow lab: no input text, API calls, persistence or production write.
function runtimePanel(el){
 const examples={
  marketing:{mode:"synthetic",type:"marketing",product:"qr",reach:400,interactions:20,posts:4,timingScores:[{day:1,hour:10,score:80},{day:1,hour:19,score:40},{day:2,hour:11,score:70},{day:3,hour:12,score:90},{day:4,hour:10,score:65},{day:5,hour:19,score:30},{day:6,hour:11,score:20}]},
  care:{mode:"synthetic",type:"care",channel:"messenger",intent:"consultation",product:"auto_loan",consent:true,contextVerified:true,knowledgeVerified:true,humanTakeover:false,confidence:95},
  decline:{mode:"synthetic",type:"care",channel:"comment",intent:"decline",product:"qr",consent:false,contextVerified:true,knowledgeVerified:true,humanTakeover:false,confidence:95},
  incident:{mode:"synthetic",type:"incident",kind:"code_regression",verification:"unknown",attempt:0},
  privacy:{mode:"synthetic",type:"incident",kind:"privacy_risk",verification:"unknown",attempt:0}
 };
 const select=el("select",{"aria-label":"Quy trình giả lập"},...Object.entries({marketing:"Marketing & kế hoạch 30 ngày",care:"Messenger — đề nghị tư vấn",decline:"Bình luận — từ chối tư vấn",incident:"Kỹ thuật — lỗi hồi quy",privacy:"Bảo mật — nguy cơ lộ dữ liệu"}).map(([value,text])=>el("option",{value,text})));
 const out=el("div",{role:"status","aria-live":"polite",class:"hint",text:"Chọn quy trình để xem từng bước."});
 const stop=el("input",{type:"checkbox",checked:true,id:"runtime-stop"});
 const labels={marketing_workflow:"Khởi tạo marketing",aggregate_analysis:"Phân tích số liệu mẫu",calendar_proposal:"Đề xuất kế hoạch",draft_candidate:"Nháp mẫu",human_review_required:"Cần kiểm duyệt",hold_unapproved:"Chặn đăng khi chưa duyệt",care_workflow:"Khởi tạo chăm sóc",consent_review:"Đề xuất xin đồng ý",no_live_dispatch:"Chặn gửi thật",rbo_handoff_candidate:"Đề xuất chuyển RBO",stop_sales:"Dừng bán hàng",incident_workflow:"Khởi tạo sự cố",signal_recorded:"Ghi nhận tín hiệu",evidence_required:"Cần bằng chứng",root_cause_hypothesis:"Giả thuyết, chưa xác minh",isolated_patch_candidate:"Ứng viên bản sửa Preview",independent_qa_required:"Cần QA độc lập",security_review:"Kiểm tra an toàn",isolate_candidate:"Đề xuất cô lập",owner_review:"Chờ Owner",approved_knowledge_candidate:"Ứng viên kiến thức đã duyệt",no_handoff:"Không chuyển giao",service_review:"Chuyển kiểm tra dịch vụ",human_review:"Cần người kiểm tra",review_required:"Chờ duyệt"};
 const run=el("button",{class:"btn btn-primary",type:"button",text:"Chạy quy trình mẫu",onclick:()=>{
  const r=runAll(examples[select.value],{stop:stop.checked});
  out.replaceChildren(el("p",{text:r.status==="paused"?"Đang dừng. Tắt chốt dừng mô phỏng để chạy.":"Hoàn thành xử lý quy tắc mẫu; chờ kiểm duyệt. Không thực thi thật."}),
   ...r.tasks.map(t=>el("div",{class:"workspace-card"},el("strong",{text:AGENTS.find(a=>a[0]===t.agent)?.[1]||t.agent}),el("p",{text:t.result?labels[t.result.code]||t.result.code:"Chưa chạy"}),...[t.result?.title?el("p",{text:t.result.title}):null,t.result?.body?el("p",{class:"agent-caption",text:t.result.body}):null,t.result?.evidenceChecklist?el("div",{class:"agent-evidence"},el("p",{text:"Skill Marketing V1.3 · WARNING · Chưa xác minh nguồn, Meta và hình ảnh."}),...t.result.evidenceChecklist.map(v=>el("p",{text:"• "+v})),el("p",{text:t.result.visualBrief})):null,t.result?.workflow?el("div",{class:"agent-evidence"},el("p",{text:"Quy trình V1.3 · Chỉ đề xuất, chưa xác minh nguồn"}),...t.result.workflow.steps.map(s=>el("p",{text:s.id+" · "+s.label+" · "+s.status})),...t.result.workflow.concepts.map(c=>el("p",{text:c.label+" — "+c.layout}))):null,t.result?.weeks?el("p",{text:"4 tuần · 4 bài/tuần · "+(t.result.timingStatus==="experiment_only"?"Khung thử nghiệm từ điểm mẫu: "+t.result.slots.map(s=>"T"+s.day+" "+String(s.hour).padStart(2,"0")+":00").join(", "):"Chưa đủ bằng chứng chọn giờ")+" · không phải giờ vàng xác minh"}):null,t.result?.engagementBps!==undefined?el("p",{text:"Tương tác/tầm tiếp cận mẫu: "+(t.result.engagementBps===null?"chưa đủ dữ liệu":(t.result.engagementBps/100).toFixed(2)+"%")}):null].filter(Boolean))),
   el("p",{text:"Gọi API ngoài: "+r.externalCalls+" · Ghi Production: "+r.liveWrites+" · Phát hành: bị chặn."}));
 }});
 return el("section",{class:"workspace-card"},el("h3",{text:"AI CORE ENGINE — điều phối thử nghiệm"}),el("p",{class:"hint",text:"Luồng quy tắc chạy tuần tự, dữ liệu giả lập đóng; không phải mô hình suy luận AI đã kết nối."}),el("div",{class:"agent-controls"},select,el("label",{for:"runtime-stop"},stop," Dừng quy trình mẫu"),run),out);
}

function hybridPanel(el){
 const agent=el("select",{"aria-label":"Hybrid Agent"},...AGENTS.map(a=>el("option",{value:a[0],text:a[1]})));
 const data=el("select",{"aria-label":"Loại dữ liệu Hybrid"},...Object.entries({customer_context:"Hội thoại khách hàng (loại dữ liệu mẫu)",internal_technical:"Kỹ thuật nội bộ (loại dữ liệu mẫu)",public_catalog:"Danh mục công khai"}).map(([value,text])=>el("option",{value,text})));
 const deep=el("input",{type:"checkbox",checked:false,id:"hybrid-deep"});
 const out=el("div",{role:"status","aria-live":"polite",class:"hint",text:"Chưa phân tuyến."});
 const run=el("button",{class:"btn btn-primary",type:"button",text:"Kiểm tra phân tuyến Hybrid",onclick:()=>{
  const r=routeHybrid({mode:"synthetic",agent:agent.value,dataClass:data.value,complexity:deep.checked?"deep":"routine"});
  out.textContent=(r.status==="SERVER_REVIEW"?"Quy tắc máy chủ / nhân viên · Không gửi Cloud":r.status==="CLOUD_CANDIDATE"?"Ứng viên Cloud công khai · "+r.model:r.status==="DETERMINISTIC"?"Quy tắc xác định, không cần AI":"Tạm chặn")+" · Không gọi API thật · Chưa kích hoạt.";
 }});
 return el("section",{class:"workspace-card"},el("h3",{text:"TPBANK HYBRID AI ENGINE V1.0"}),el("p",{class:"hint",text:"Cloud-first trên hạ tầng hiện có. Groq GPT-OSS 20B/120B và OpenAI GPT-6 Luna chỉ xử lý tác vụ công khai độc lập. Hội thoại và kỹ thuật nội bộ: quy tắc máy chủ hoặc nhân viên. Ollama tùy chọn, không cần máy chủ TPBank. API thật chưa kích hoạt."}),el("div",{class:"agent-controls"},agent,data,el("label",{for:"hybrid-deep"},deep," Tác vụ chuyên sâu"),run),out);
}

function flexibleAdvicePanel(el){
 const role=el("select",{"aria-label":"Vai trò tư vấn linh hoạt"},...Object.entries({customer_care:"Customer Care",sales:"Sales",compliance:"Compliance"}).map(([value,text])=>el("option",{value,text})));
 const test=el("select",{"aria-label":"Kịch bản tư vấn linh hoạt"},...Object.entries({rewrite:"Diễn đạt lại từ hai nguồn",missing:"Bỏ sót điều kiện",invent:"Tự bổ sung quyền lợi",contradiction:"Diễn đạt sai ý nguồn",expired:"Nguồn hết hiệu lực"}).map(([value,text])=>el("option",{value,text})));
 const out=el("div",{role:"status","aria-live":"polite",class:"hint",text:"Chưa kiểm tra."});
 const go=el("button",{class:"btn btn-primary",type:"button",text:"Kiểm tra tư vấn linh hoạt",onclick:()=>{
 const p=prepareFlexibleDraft({...adviceRequest,task:role.value},adviceRecords,adviceNow);
 const x={...adviceCandidate};
 if(test.value==="missing")x.conditions=x.conditions.slice(0,1);
 if(test.value==="invent")x.claims=[{text:"Cam kết miễn phí",refs:["qa-a:a","qa-b:b"]}];
 if(test.value==="contradiction")x.claims=[{text:"Dịch vụ không hỗ trợ thanh toán quốc tế.",refs:["qa-a:a","qa-b:b"]}];
 const t=test.value==="expired"?Date.parse("2027-01-02"):adviceNow;
 const r=reviewFlexibleDraft(JSON.stringify(x),p,adviceRecords,t);
 out.replaceChildren(el("p",{text:r.status==="REVIEW_REQUIRED"?"Bản nháp linh hoạt · Chờ duyệt đúng nghĩa nghiệp vụ · Không tự gửi":"Đã chặn · "+r.reason}),...[r.draft?el("p",{text:r.draft}):null,...(r.claims||[]).flatMap(c=>[el("p",{text:"Câu đề xuất: "+c.text}),...c.sourceExcerpts.map(e=>el("p",{text:"Đối chiếu nguồn mẫu: "+e.text}))]),r.status==="HOLD"&&sourceFallback(p,adviceRecords,t).draft?el("p",{text:"Có bản nguyên văn dự phòng, chưa gửi."}):null].filter(Boolean));
 }});
 return el("section",{class:"workspace-card"},el("h3",{text:"FLEXIBLE ADVICE — tư vấn linh hoạt có căn cứ"}),el("p",{class:"hint",text:"Chỉ dữ liệu giả lập. Cho phép diễn đạt và phối hợp nguồn; giữ điều kiện nguyên văn; kiểm duyệt theo bằng chứng. Không khẳng định đúng ngữ nghĩa chỉ từ mã tham chiếu. Không gọi Groq hoặc gửi tin."}),el("div",{class:"agent-controls"},role,test,go),out);
}

function handoffReviewPanel(el){
 const out=el("p",{role:"status",text:"Chưa thử nghiệm."});
 const consent=el("input",{type:"checkbox",checked:false,id:"handoff-sim-consent"});
 const button=el("button",{type:"button",class:"btn btn-primary",text:"Thử phân công RBO giả lập",onclick:()=>{
 const r=proposeHandoff({mode:"synthetic",channel:"messenger",intent:"consultation",product:"auto_loan",consent:consent.checked,consentCurrent:consent.checked,contextVerified:true,humanTakeover:false,duplicate:false},[{id:"sim-rbo-a",active:true,approvedForSimulation:true,available:true,specialties:["auto_loan"],capacity:5,open:2,relationship:false},{id:"sim-rbo-b",active:true,approvedForSimulation:true,available:true,specialties:["auto_loan"],capacity:5,open:1,relationship:false}],{approvedForSimulation:true,minutes:30},Date.now());
 out.textContent=r.status==="REVIEW"?"Ứng viên "+r.candidate+" · SLA thử nghiệm 30 phút · Không phân công thật.":"Tạm chặn · "+r.reason+" · Không gửi hoặc phân công.";
 }});
 return el("section",{class:"workspace-card"},el("h3",{text:"Sales AI — kiểm tra chuyển giao RBO"}),el("p",{text:"Chỉ nhân sự giả lập. Không đại diện danh sách thật, SLA thật hoặc quyền chuyển giao."}),el("label",{for:"handoff-sim-consent"},consent," Có đồng ý trong kịch bản mẫu"),button,out);
}
