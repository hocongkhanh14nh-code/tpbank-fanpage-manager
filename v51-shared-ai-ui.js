// Shared AI UI for isolated Preview only. No automatic egress, approval or publication.
import {fold} from "./v51-tools.js";
const format=n=>Number.isFinite(Number(n))?Number(n).toLocaleString("vi-VN")+" đ":"Chưa xác minh";
const reasonText={budget_invalid:"Sổ ngân sách chưa hợp lệ",missing_key:"Chưa có khóa CARE_GROQ_API_KEY riêng",external_data_disabled:"Quyền gửi dữ liệu công khai ra AI đang tắt",provider_unapproved:"Nhà cung cấp/mô hình chưa được duyệt",billing_unverified:"Chưa xác minh giá, cấu hình giới hạn chi tiêu và lưu giữ dữ liệu",budget_blocked:"Ngân sách không đủ hoặc chưa xác minh được"};
const statusText={UNSAFE:"Văn bản chưa đạt điều kiện dữ liệu công khai; không gửi AI. Dùng rà soát cục bộ hoặc nhân viên kiểm tra.",NO_EVIDENCE:"Không đủ nguồn công khai còn hiệu lực hoặc có nhiều nguồn cần đối chiếu; không gọi AI.",DAILY_LIMIT:"Đã đạt giới hạn kiểm thử trong ngày.",BUDGET_BLOCKED:"Ngân sách chung không đủ; không gọi AI.",UNCERTAIN:"Chưa xác nhận được kết quả. Khoản dự phòng vẫn được giữ; không tự thử lại.",STALE:"Dữ liệu đã thay đổi; kết quả AI không còn được sử dụng."};
export function blockedText(r){return (r.reasons||[]).map(x=>reasonText[x]||"Điều kiện chưa xác minh").join(" · ")||"Chưa đủ điều kiện gọi AI.";}
export function sharedAiStatus({el,call,canManage}){
 if(!canManage())return null;
 const status=el("p",{role:"status",class:"hint",text:"Đang kiểm tra ngân sách chung…"}),detail=el("div",{class:"v51-ai-details"}),root=el("section",{class:"workspace-card",id:"v51-shared-ai"},el("h3",{text:"AI dùng chung · Ngân sách tháng"}),status,detail);
 let seq=0;
 async function load(){const n=++seq;status.textContent="Đang đối chiếu sổ ngân sách…";
  try{const r=await call("ai_readiness",{});if(n!==seq||!root.isConnected)return;
   const valid=r.shared===true&&r.cap_vnd!==null&&Number.isSafeInteger(r.cap_vnd)&&r.cap_vnd>=0&&r.cap_vnd<=150000;
   if(!valid)throw Error("Không xác nhận được sổ ngân sách chung.");
   status.className=r.ready?"note note-PASS":"note note-WARNING";status.textContent=r.ready?"Đủ điều kiện ngân sách/cấu hình. Mọi lần gọi vẫn kiểm tra lại.":"Đang chặn API: "+blockedText(r);
   detail.replaceChildren(el("dl",{class:"facts"},...[["Hạn mức tháng",r.cap_vnd],["Đã ghi nhận",r.spent_vnd],["Đang dự phòng",r.reserved_vnd],["Còn khả dụng",r.remaining_vnd]].flatMap(([k,v])=>[el("dt",{text:k}),el("dd",{text:format(v)})])),el("p",{class:"hint",text:"Chung Customer Service & Sales AI + Marketing Studio · "+r.provider+" / "+r.model+". Chưa đối soát hóa đơn nhà cung cấp. Không có tự gửi tin, tự duyệt hoặc tự đăng."}));
  }catch(e){if(n===seq&&root.isConnected){status.className="note note-WARNING";status.textContent=e.message;detail.replaceChildren();}}
 }
 root.append(el("button",{class:"btn btn-ghost",type:"button",text:"Kiểm tra trạng thái AI",onclick:()=>void load()}));queueMicrotask(load);return root;
}
export function advisoryResult(el,r){
 if(r.status==="BLOCKED")return el("p",{class:"note note-WARNING",text:"Không gọi AI: "+blockedText(r)});
 if(!["UNVERIFIED","CACHED"].includes(r.status)||!r.result)return el("p",{class:"note note-WARNING",text:statusText[r.status]||"Chưa có kết quả AI được xác nhận."});
 const a=r.result,children=[el("p",{class:"note note-NONE",text:"Gợi ý AI · CHƯA XÁC MINH. Không thay cho biên bản QA V1.3."+(r.status==="CACHED"?" Dùng kết quả cùng phiên bản, không gọi API lại.":"")})];
 if(typeof a.summary==="string")children.push(el("p",{text:a.summary}));
 for(const x of Array.isArray(a.risks)?a.risks:[])children.push(el("div",{class:x.severity==="high"?"alert alert-error":"note note-WARNING"},el("strong",{text:x.excerpt}),el("p",{text:x.reason}),el("small",{text:x.suggestion})));
 if(typeof a.answer==="string")children.push(el("p",{class:"body",text:a.answer}),el("p",{class:"hint",text:a.caveat||""}));
 if(a.source)children.push(el("p",{class:"sources",text:"Nguồn đã chọn từ kho: "+a.source.name+" · V"+a.source.version+" · "+a.source.url}));
 if(r.reserved_vnd!=null)children.push(el("p",{class:"hint",text:"Giữ chỗ tối đa "+format(r.reserved_vnd)+" trong sổ chung; chưa phải chi phí thực tế."}));
 return el("div",{},...children);
}
export function marketingAdvisoryPanel({el,item,call,canManage,isCurrent}){
 if(!canManage()||!["draft","rejected"].includes(item.status))return null;
 const root=el("section",{class:"workspace-card",id:"v51-ai-review"}),result=el("div",{role:"status","aria-live":"polite"});
 const mode=el("select",{"aria-label":"Hình thức rà soát AI"},el("option",{value:"organic",text:"Bài tự nhiên"}),el("option",{value:"paid",text:"Quảng cáo / boost"}));
 const consent=el("input",{type:"checkbox",id:"v51-ai-public-confirm"});
 const btn=el("button",{class:"btn btn-ghost",type:"button",text:"Rà soát văn bản bằng AI",disabled:true});
 let n=0,busy=false;
 const reset=()=>{n++;consent.checked=false;btn.disabled=true;result.replaceChildren();};
 consent.addEventListener("change",()=>{btn.disabled=busy||!consent.checked;});
 mode.addEventListener("change",reset);
 btn.addEventListener("click",async()=>{
  if(busy||!consent.checked||!canManage()||!isCurrent())return;
  const generation=++n;busy=true;btn.disabled=true;mode.disabled=true;consent.disabled=true;result.textContent="Đang kiểm tra điều kiện AI và ngân sách chung…";
  try{const r=await call("ai_marketing_review",{id:item.id,expected_updated_at:item.updated_at,mode:mode.value,confirm_public:true});
   if(generation!==n||!root.isConnected||!canManage()||!isCurrent())return;
   result.replaceChildren(advisoryResult(el,r));
  }catch(e){if(generation===n&&root.isConnected)result.textContent=e.message+" Không tự thử lại.";}
  finally{busy=false;mode.disabled=false;consent.disabled=false;consent.checked=false;btn.disabled=true;}
 });
 root.append(el("h3",{text:"AI rà soát ngữ cảnh · Dùng chung ngân sách"}),fold(el,"Rà soát bản đã lưu",el("div",{},el("p",{class:"hint",text:"Chỉ gửi tiêu đề, caption, hashtag của phiên bản đã lưu. Không gửi ảnh, tài liệu nội bộ, nguồn ghi chú hay thông tin khách hàng. Rà soát cục bộ khi gõ vẫn hoạt động; AI bên ngoài cần xác nhận riêng."}),mode,el("label",{class:"ack",for:"v51-ai-public-confirm"},consent," Tôi xác nhận phiên bản này được phép gửi ra AI bên ngoài và không có dữ liệu bị hạn chế."),btn,result)));
 return root;
}
