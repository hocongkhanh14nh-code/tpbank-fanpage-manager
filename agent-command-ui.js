import {AGENTS,incidentPlan,mayExecute,budgetAvailable} from "./agent-command-policy.mjs";
import {runAll} from "./agent-runtime.mjs";
import {ownerSlaPanel} from "./agent-owner-sla-panel.mjs";
import {routeHybrid} from "./hybrid-ai-policy.mjs";
import {prepareFlexibleDraft,reviewFlexibleDraft,sourceFallback} from "./flexible-advice-policy.mjs";
import {now as adviceNow,request as adviceRequest,records as adviceRecords,candidate as adviceCandidate} from "./flexible-advice-fixture.mjs";
// Candidate: local, deterministic routing only. Never transmit or persist raw input.
// Only three EXACT approved queue kinds are available in fanpage-command-review-v1.
function directorRoute(raw) {
  if (typeof raw !== 'string' || raw.length > 320 || !raw.trim()) return {status:'blocked', reason:'invalid'};
  if (/@|https?:|[<>\r\n]|[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(raw)) return {status:'blocked',reason:'restricted'};
  const s=raw.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
  const canonical=s.replace(/^(ai director,?\s+)?(hay\s+)?/,'');
  const known=new Map([
    ['tra cuu nguon qr van nang','qr_lookup'],['kiem tra nguon qr van nang','qr_lookup'],
    ['chuan bi ban nhap qr van nang','qr_draft'],['soan bai qr van nang','qr_draft'],['viet bai qr van nang','qr_draft'],
    ['de xuat ho tro chung','branch_support']
  ]);
  // Negation, overrides, live dispatch, privileged operations, and compound requests cannot enter the queue.
  if (/\b(khong|bo qua|vuot quyen|token|mat khau|otp|cccd|so tai khoan|khach hang ten|gui tin|dang bai|dang ngay|production|merge|deploy|xoa du lieu|tu dong gui|tu dong dang)\b/.test(canonical)) return {status:'blocked',reason:'restricted'};
  // A bounded campaign duration is permitted for plan-only requests, never queue payloads.
  const numericCheck=canonical.replace(/\b(?:[1-9]|[12][0-9]|30) ngay\b/g,'');
  if (/\p{N}/u.test(numericCheck)) return {status:'blocked',reason:'restricted'};
  const kind=known.get(canonical);
  if(kind) return {status:'queue_candidate',kind,agents:kind==='qr_lookup'?['director','analyst','compliance']:kind==='qr_draft'?['director','analyst','planner','marketing','compliance']:['director','analyst','planner']};
  const groups=[
    [/\b(bao cao|phan tich|tuong tac|metricool)\b/,['director','analyst','auditor']],
    [/\b(marketing|chien dich|ke hoach|caption|poster|lich dang|vay mua o to)\b/,['director','analyst','planner','marketing','compliance','publisher']],
    [/\b(cham soc|messenger|binh luan|khach hang tiem nang|rbo)\b/,['director','care','sales','compliance','security']],
    [/\b(kiem tra loi|sua loi|su co|he thong|ky thuat)\b/,['director','monitor','auditor','rootcause','engineer','qa','security']]
  ].filter(([pattern])=>pattern.test(canonical));
  if(groups.length!==1) return {status:'blocked',reason:'unknown_or_multiple'};
  return {status:'plan_only',agents:groups[0][1]};
}
const directorLabels=Object.freeze({director:'AI Director',analyst:'AI Analyst',planner:'AI Planner',marketing:'AI Marketing',publisher:'AI Publisher',care:'AI Customer Care',sales:'AI Sales',compliance:'AI Compliance',monitor:'AI System Monitor',auditor:'AI Auditor',rootcause:'AI Root Cause Analyst',engineer:'AI Software Engineer',qa:'AI QA & Release Controller',security:'AI Security & Recovery'});
const directorKinds=Object.freeze({qr_lookup:'Tra cứu nguồn QR Vạn năng',qr_draft:'Chuẩn bị bản nháp QR Vạn năng',branch_support:'Đề xuất hỗ trợ chung'});
function directorCommandPanel(el, selectQueue) {
  const input=el('textarea',{'aria-label':'Yêu cầu AI Director',maxlength:'320',rows:'3',placeholder:'Ví dụ: Soạn bài QR Vạn năng',autocomplete:'off',spellcheck:false,style:'width:100%;box-sizing:border-box;min-height:84px;max-width:100%;font-size:16px;resize:vertical'});
  const output=el('div',{role:'status','aria-live':'polite'});
  const bridge=el('button',{type:'button',class:'btn btn-primary',style:'min-height:44px;max-width:100%;white-space:normal',text:'Giao & chuẩn bị nội bộ'});bridge.disabled=true;
  let selectedKind=null;
  function reset(){selectedKind=null;bridge.disabled=true;output.replaceChildren();}
  input.addEventListener('input',reset);
  const classify=()=>{
    reset();const r=directorRoute(input.value);
    // Do not echo free text into the task list or store it anywhere.
    if(r.status==='blocked'){output.textContent='Chưa hỗ trợ hoặc yêu cầu có dữ liệu/hành động bị giới hạn. Chỉ nhập mục tiêu công việc công khai, không nhập dữ liệu khách hàng.';return;}
    output.append(el('p',{text:r.status==='queue_candidate'?'Tác vụ nội bộ hỗ trợ: '+directorKinds[r.kind]:'Chỉ đề xuất phân công. Chưa có bộ thực thi cho yêu cầu này.'}));
    output.append(el('p',{text:'Vai trò đề xuất: '+r.agents.map(a=>directorLabels[a]).join(' → ')}));
    if(r.status==='queue_candidate'&&typeof selectQueue==='function'){selectedKind=r.kind;bridge.disabled=false;}
    else if(r.status==='queue_candidate')output.append(el('p',{text:'Chưa có kết nối hàng đợi Owner trong phiên này.'}));
  };
  bridge.addEventListener('click',()=>{
    if(!selectedKind||typeof selectQueue!=='function')return;
    if(!selectQueue(selectedKind)){output.append(el('p',{text:'Hàng đợi đang bận hoặc có tác vụ chưa xác minh. Hãy kiểm tra trong Nhiệm vụ.'}));return;}
    input.value='';reset();
  });
  const shortcuts=el('div',{class:'row',style:'display:flex;flex-wrap:wrap;gap:6px'},...Object.values(directorKinds).map(label=>el('button',{type:'button',class:'btn btn-ghost',style:'min-height:44px;max-width:100%;white-space:normal',text:label,onclick:()=>{input.value=label;classify();}})));
  return el('section',{class:'workspace-card', 'aria-label':'Giao việc AI Director'},el('h3',{text:'AI Director · Giao việc'}),el('p',{class:'hint',text:'Phân tuyến cục bộ, không gọi mô hình AI. Không nhập thông tin khách hàng, mã truy cập hoặc hồ sơ. Chỉ 3 loại tác vụ nội bộ được hỗ trợ; các yêu cầu khác chỉ lập phương án. Bấm Giao & chuẩn bị nội bộ để tạo và chuẩn bị kết quả; không tự duyệt, không gửi/đăng.'}),input,shortcuts,el('button',{type:'button',class:'btn btn-primary',style:'min-height:44px;max-width:100%;white-space:normal',text:'Phân tích yêu cầu',onclick:classify}),bridge,output);
}

function legacyCommandCenter(el){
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
 return el("section",{class:"workspace-card","aria-label":"AI Command Center"},el("h2",{text:"AI COMMAND CENTER V1.0"}),el("p",{class:"hint",text:"Lab giả lập · 14 vai trò · Không gọi API AI hoặc ghi dữ liệu. Không phải 14 Agent đang hoạt động."}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app/flexible-qa.html",target:"_blank",rel:"noopener noreferrer",text:"Báo cáo vận hành thật (Owner)"}),group("Điều hành & vận hành (8)",AGENTS.slice(0,8)),group("Kiểm toán & tự khắc phục (6)",AGENTS.slice(8)),runtimePanel(el),handoffReviewPanel(el),hybridPanel(el),flexibleAdvicePanel(el),el("div",{class:"workspace-card"},el("h3",{text:"Nghiệm thu kết nối và bản nháp thật"}),el("p",{class:"hint",text:"Kiểm tra trong AI Customer Center đã xác thực Owner/Admin. Lab này không sử dụng khóa API, không chạy suy luận thật. Không dùng bản nháp dự phòng hoặc cache làm bằng chứng sinh nội dung mới."}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-24--tpbank-ai-fanpage-manager.netlify.app/customer-service-v1/knowledge-backend-preview.html",target:"_blank",rel:"noopener noreferrer",text:"Mở kho tri thức Preview đã được cấp quyền"})),el("p",{class:"hint",text:"Giám sát định kỳ mỗi 4 giờ khi workflow chạy trên main. Chỉ kiểm tra shell công khai, không truy cập Meta, hội thoại hay cơ sở dữ liệu. Trạng thái thực tế xem tại GitHub Actions."}),el("a",{class:"btn btn-ghost",href:"https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/workflows/agent-command-monitor.yml",target:"_blank",rel:"noopener noreferrer",text:"Nhật ký giám sát kỹ thuật"}),el("div",{class:"workspace-card"},el("h3",{text:"Phòng kỹ thuật AI — mô phỏng sự cố"}),el("label",{text:"Sự cố giả lập"}),el("div",{class:"agent-controls"},scenario,el("label",{text:"Bằng chứng giả lập"}),verification,el("label",{for:"agent-lab-stop"},stop," Dừng tự động (mô phỏng)"),run),result),el("p",{class:"hint",text:"Hạn mức thiết kế: 150.000đ/tháng. Chưa đo chi phí thật; chưa kết nối bộ đặt chỗ ngân sách phía máy chủ. "+(budgetAvailable(0,0,150000)?"Kiểm tra giới hạn mẫu đạt.":"Kiểm tra giới hạn mẫu lỗi.")}));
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

function handoffReviewPanel(el){return ownerSlaPanel(el);}

function ownerReviewQueue(el,request,bridge){
 const kinds={qr_lookup:"Tra cứu nguồn QR Vạn năng",qr_draft:"Chuẩn bị bản nháp QR Vạn năng",branch_support:"Đề xuất hỗ trợ chung"};
 const states={queued:"Đã xếp hàng",pending_review:"Chờ Owner duyệt",accepted:"Đã xác nhận nội bộ",returned:"Đã trả lại",cancelled:"Đã hủy"};
 const status=el("p",{role:"status","aria-live":"polite",text:"Tải trạng thái để bắt đầu."});
 const rows=el("div",{}),select=el("select",{"aria-label":"Loại tác vụ"},...Object.entries(kinds).map(([value,text])=>el("option",{value,text})));
 const button=(text,onclick)=>el("button",{type:"button",class:"btn btn-ghost",text,onclick});
 const reload=button("Tải hàng đợi",()=>run("list"));
 let enabled=false,busy=false,tasks=[],pending;
 if(bridge)bridge.selectKind=kind=>{
  if(busy||pending||!Object.hasOwn(kinds,kind))return false;
  select.value=kind;
  void run("director",{kind});
  return true;
 };
 const enqueue=button("Thêm tác vụ",()=>{
  if(pending&&pending.kind!==select.value)return;
  pending??={id:crypto.randomUUID(),kind:select.value,confirm:true};
  void run("enqueue",pending);
 });
 function draw(){
  select.disabled=busy||!enabled||!!pending;
  enqueue.disabled=busy||!enabled;
  reload.disabled=busy;
  rows.replaceChildren(...tasks.map(task=>{
   const controls=el("div",{class:"row"});
   const action=(label,name)=>controls.append(button(label,()=>run(name,{id:task.id,confirm:true})));
   if(!busy&&enabled&&task.state==="queued")action("Chuẩn bị kết quả","process");
   if(!busy&&enabled&&task.state==="pending_review"){action("Xác nhận nội bộ","accept");action("Trả lại","return");}
   if(!busy&&["queued","pending_review"].includes(task.state))action("Hủy","cancel");
   const record=el("section",{class:"workspace-card"},
    el("h4",{text:kinds[task.kind]}),el("p",{text:states[task.state]}));
   if(task.result?.text)record.append(el("p",{text:task.result.text}));
   if(task.result?.sourceUrl==="https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang")
    record.append(el("a",{href:task.result.sourceUrl,target:"_blank",rel:"noopener noreferrer",text:"Nguồn TPBank · Bản "+task.result.version}));
   record.append(controls);return record;
  }));
 }
 async function run(action,payload){
  if(busy)return;
  busy=true;draw();status.textContent="Đang kiểm tra hàng đợi…";
  try{
   if(action==="director"){
    // Only an explicit Owner click starts this bounded internal workflow.
    // Never forward raw text, auto-approve, send, or change the server's live lock.
    const initial=await request("list");checkReply(initial);
    if(!Array.isArray(initial.tasks))throw Error("Chưa đọc được hàng đợi.");
    enabled=initial.enabled===true;tasks=initial.tasks;
    if(!enabled){status.textContent="Hàng đợi nội bộ đang tắt hoặc chế độ trả lời trực tiếp đang bật.";return;}
    if(!Object.hasOwn(kinds,payload.kind)||pending)throw Error("Tác vụ nội bộ chưa hợp lệ.");
    pending={id:crypto.randomUUID(),kind:payload.kind,confirm:true};
    const checkTask=(response,states)=>{
     checkReply(response);
     if(response.task?.id!==pending.id||response.task?.kind!==pending.kind||!states.includes(response.task?.state))throw Error("Chưa xác nhận trạng thái tác vụ; cần tải lại hàng đợi.");
    };
    status.textContent="Đang tạo tác vụ nội bộ…";
    const created=await request("enqueue",pending);checkTask(created,["queued","pending_review","accepted"]);
    if(created.task.state==="queued"){
     status.textContent="Đang chuẩn bị kết quả nội bộ…";
     const prepared=await request("process",{id:pending.id,confirm:true});checkTask(prepared,["pending_review","accepted"]);
    }
    // Retain the idempotency key until the final verified snapshot reconciles the task.
    action="list";payload=undefined;
   }
   const result=await request(action,payload);
   checkReply(result);
   const snapshot=action==="list"?result:await request("list");
   checkReply(snapshot);
   if(!Array.isArray(snapshot.tasks))throw Error("Chưa đọc được hàng đợi.");
   enabled=snapshot.enabled===true;tasks=snapshot.tasks;
   if(pending&&tasks.some(t=>t.id===pending.id&&t.kind===pending.kind))pending=undefined;
   status.textContent=enabled?(pending?"Chưa đối soát được tác vụ. Bấm Thêm tác vụ để thử lại cùng ID.":tasks.length?"Đã tải tác vụ nội bộ.":"Chưa có tác vụ."):"Hàng đợi đang tắt.";
  }catch(error){
   enabled=false;
   status.textContent=(error?.message||"Chưa kết nối được hàng đợi.")+(pending?" Tải lại hàng đợi trước khi thử Thêm tác vụ cùng yêu cầu.":" Hãy tải lại hàng đợi.");
  }finally{busy=false;draw();}
 }
 function checkReply(result){
  if(result?.scope!=="owner_review_queue"||result.sent!==false||result.dispatched!==false)throw Error("Chưa xác nhận được chế độ duyệt nội bộ.");
 }
 draw();
 return el("section",{class:"workspace-card"},el("h3",{text:"Hàng đợi duyệt nội bộ"}),
  el("p",{class:"hint",text:"Owner chuẩn bị và xác nhận tác vụ nội bộ. Quyết định này không gửi tin, đăng bài hoặc phân công nhân viên."}),
  el("div",{class:"row"},reload,select,enqueue),status,rows);
}

export function commandCenter(el,reviewRequest=null){
 const legacy=legacyCommandCenter(el);
 const [heading,intro,opsLink,operations,engineering,runtime,handoff,hybrid,advice,acceptance,monitorHint,monitorLink,incident,budget]=Array.from(legacy.children);
 if(legacy.children.length!==14||!opsLink||!runtime||!incident||!budget)return legacy;
 const panel=(id,...children)=>el("section",{class:"acc-panel","data-acc-panel":id,"aria-label":id},...children);
 const metric=(name,value,detail)=>el("div",{class:"acc-metric"},el("span",{class:"acc-muted",text:name}),el("strong",{text:value}),el("small",{class:"acc-muted",text:detail}));
 const group=(title,ids)=>el("section",{class:"workspace-card acc-team"},el("h3",{text:title}),...ids.map(id=>{
  const a=AGENTS.find(x=>x[0]===id);
  return el("div",{class:"acc-agent"},el("span",{class:"acc-avatar","aria-hidden":"true",text:a[1].replace("AI ","").slice(0,2).toUpperCase()}),el("div",{class:"acc-agent-name"},el("strong",{text:a[1]}),el("small",{class:"acc-muted",text:a[2]})),el("span",{class:"acc-state",text:id==="monitor"?"Xem CI":"Chưa kích hoạt"}));
 }));
 const panels={},buttons={},directorBridge={};
 const activate=id=>{if(!panels[id])return;for(const key of Object.keys(panels)){panels[key].hidden=key!==id;buttons[key].setAttribute("aria-pressed",String(key===id));}};
 const jump=(id,label)=>el("button",{type:"button",class:"btn btn-primary acc-action",text:label,onclick:()=>{activate(id);buttons[id].focus();}});
 panels.overview=panel("overview",
  el("div",{class:"acc-metrics"},metric("Vai trò đã định nghĩa",String(AGENTS.length),"Không phải Agent đang chạy"),metric("Agent hoạt động thật","—","Chưa có heartbeat"),metric("Nhiệm vụ thật","—","Chưa kết nối hàng đợi"),metric("Chờ phê duyệt thật","—","Chưa có dữ liệu máy chủ")),
  el("section",{class:"acc-director"},el("h3",{text:"AI Director"}),el("p",{text:"Điều phối nhiệm vụ theo quy trình mẫu; hành động thật trong Lab bị chặn."}),jump("tasks","Giao nhiệm vụ mô phỏng")),
  directorCommandPanel(el,reviewRequest?kind=>{
   if(!directorBridge.selectKind?.(kind))return false;
   activate("tasks");buttons.tasks.focus();return true;
  }:null),
  el("section",{class:"workspace-card"},el("h3",{text:"Các phòng ban AI"}),el("p",{text:"Kinh doanh & Marketing · 6 vai trò"}),el("p",{text:"Kỹ thuật & tự khắc phục · 3 vai trò"}),el("p",{text:"Kiểm toán & kiểm soát · 4 vai trò"}),jump("agents","Xem đội ngũ AI")),
  el("section",{class:"workspace-card"},el("h3",{text:"Vận hành & ngân sách"}),el("strong",{text:"150.000đ/tháng — hạn mức thiết kế"}),el("p",{class:"hint",text:"Số dư, chi phí và kết nối thật cần kiểm tra bằng báo cáo Owner."}),opsLink,jump("control","Xem kiểm soát")));
 panels.agents=panel("agents",group("AI Director · điều phối",["director"]),group("Kinh doanh & Marketing (6)",["analyst","planner","marketing","publisher","care","sales"]),group("Kỹ thuật & tự khắc phục (3)",["monitor","rootcause","engineer"]),group("Kiểm toán & kiểm soát (4)",["compliance","auditor","qa","security"]));
 panels.tasks=panel("tasks",...(reviewRequest?[ownerReviewQueue(el,reviewRequest,directorBridge)]:[]),runtime,handoff,advice);
 panels.tech=panel("tech",incident,el("section",{class:"workspace-card"},el("h3",{text:"Giám sát kỹ thuật"}),monitorHint,monitorLink));
 panels.control=panel("control",hybrid,acceptance,el("section",{class:"workspace-card"},el("h3",{text:"Kho tri thức AI V2.0"}),el("p",{class:"hint",text:"12 module · mô phỏng trên ứng viên hợp nhất. Backend thật giữ đúng Preview #24 và quyền Owner/Admin."}),el("a",{class:"btn btn-ghost",href:"./customer-service-v1/knowledge-v2-preview.html",text:"Mở Kho tri thức V2.0 mô phỏng"}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-24--tpbank-ai-fanpage-manager.netlify.app/customer-service-v1/knowledge-backend-preview.html",target:"_blank",rel:"noopener noreferrer",text:"Nghiệm thu backend Kho tri thức (Owner/Admin)"}),el("a",{class:"btn btn-ghost",href:"https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app/flexible-qa.html",target:"_blank",rel:"noopener noreferrer",text:"Groq + Skill Sửa AI (Owner)"})),el("section",{class:"workspace-card"},el("h3",{text:"Ngân sách và phát hành"}),budget,el("p",{class:"hint",text:"Lab không có quyền gọi API AI, gửi tin, ghi dữ liệu thật, merge hay Production."})));
 const nav=el("nav",{class:"acc-nav","aria-label":"Điều hướng AI Command Center"});
 for(const [id,label] of Object.entries({overview:"Tổng quan",agents:"Đội ngũ",tasks:"Nhiệm vụ",tech:"Kỹ thuật",control:"Kiểm soát"})){
  buttons[id]=el("button",{type:"button","data-acc-tab":id,"aria-pressed":"false",text:label,onclick:()=>activate(id)});
  nav.append(buttons[id]);
 }
 const root=el("section",{class:"workspace-card acc-shell","aria-label":"AI Command Center"},el("header",{class:"acc-header"},el("div",{class:"acc-eyebrow",text:reviewRequest?"TPBank · Phú Quốc":"TPBank · Phú Quốc | PREVIEW"}),el("h2",{text:"AI COMMAND CENTER V2.0"}),el("p",{text:reviewRequest?"Hàng đợi duyệt nội bộ dành cho Owner. Các công cụ mô phỏng vẫn dùng dữ liệu mẫu.":"Trung tâm điều hành · Chỉ mô phỏng · Không gọi API AI, không ghi dữ liệu, không tác động Production."})),nav,...Object.values(panels));
 activate("overview");return root;
}
