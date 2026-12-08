import {AGENTS,incidentPlan,mayExecute,budgetAvailable} from "./agent-command-policy.mjs";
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
 return el("section",{class:"workspace-card","aria-label":"AI Command Center"},el("h2",{text:"AI COMMAND CENTER V1.0"}),el("p",{class:"hint",text:"Nền tảng thử nghiệm · 14 Agent · Không gọi API AI, không ghi dữ liệu, không tác động Production."}),group("Điều hành & vận hành (8)",AGENTS.slice(0,8)),group("Kiểm toán & tự khắc phục (6)",AGENTS.slice(8)),el("p",{class:"hint",text:"Giám sát định kỳ mỗi 4 giờ khi workflow chạy trên main. Chỉ kiểm tra shell công khai, không truy cập Meta, hội thoại hay cơ sở dữ liệu. Trạng thái thực tế xem tại GitHub Actions."}),el("a",{class:"btn btn-ghost",href:"https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/workflows/agent-command-monitor.yml",target:"_blank",rel:"noopener noreferrer",text:"Nhật ký giám sát kỹ thuật"}),el("div",{class:"workspace-card"},el("h3",{text:"Phòng kỹ thuật AI — mô phỏng sự cố"}),el("label",{text:"Sự cố giả lập"}),scenario,el("label",{text:"Bằng chứng giả lập"}),verification,el("label",{for:"agent-lab-stop"},stop," Dừng tự động (mô phỏng)"),run,result),el("p",{class:"hint",text:"Hạn mức thiết kế: 150.000đ/tháng. Chưa đo chi phí thật; chưa kết nối bộ đặt chỗ ngân sách phía máy chủ. "+(budgetAvailable(0,0,150000)?"Kiểm tra giới hạn mẫu đạt.":"Kiểm tra giới hạn mẫu lỗi.")}));
}
