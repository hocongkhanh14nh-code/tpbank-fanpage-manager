import {safeDocument,validDay} from "./v51-kb-policy.js";
import {vnDay,fold} from "./v51-tools.js";
import {hashText} from "./v51-skill-runtime.js";
import {advisoryResult} from "./v51-shared-ai-ui.js";
import {extractKbText} from "./v51-kb-extract.js";
export function knowledgeServerPanel({el,call,canManage}){
 if(!canManage())return null;
 const root=el("section",{class:"workspace-card",id:"v51-kb-server"});
 let docs=[],selected=[],busy=false,seq=0,qSeq=0;
 const status=el("p",{role:"status",class:"hint","aria-live":"polite"}),list=el("div",{class:"list"}),results=el("div",{role:"status"});
 const day=()=>vnDay(Date.now());
 const classification=el("select",{"aria-label":"Phân loại tài liệu"},el("option",{value:"",text:"Chọn phân loại"}),el("option",{value:"public",text:"Công khai – tư vấn khách hàng"}),el("option",{value:"internal",text:"Nội bộ được phép – chỉ hỗ trợ nhân viên"}),el("option",{value:"restricted",text:"Hạn chế / cấm đưa vào AI"}));
 const source=el("input",{placeholder:"URL chính thức hoặc mã tài liệu nội bộ được phép","aria-label":"Nguồn tài liệu",maxlength:500});
 const group=el("input",{placeholder:"Nhóm sản phẩm","aria-label":"Nhóm sản phẩm",maxlength:80});
 const from=el("input",{type:"date",value:day(),"aria-label":"Có hiệu lực từ"}),until=el("input",{type:"date","aria-label":"Hết hiệu lực"});
 const file=el("input",{type:"file",multiple:true,"aria-label":"Chọn tệp TXT hoặc CSV, Word DOCX, Excel XLSX hoặc PDF"});
 const fileLabel=el("p",{class:"hint",role:"status",text:"Chưa chọn tệp"}),consent=el("input",{type:"checkbox",id:"kb-v51-consent"});
 const search=el("input",{type:"search",placeholder:"Tìm tài liệu","aria-label":"Tìm tài liệu"});
 const query=el("input",{type:"search",placeholder:"Nhập câu hỏi kiểm thử","aria-label":"Câu hỏi thử nghiệm",maxlength:300});
 const audience=el("select",{"aria-label":"Phạm vi truy xuất"},el("option",{value:"public",text:"Tư vấn công khai"}),el("option",{value:"staff",text:"Hỗ trợ nhân viên – không gửi khách"}));
 const alive=()=>root.isConnected&&canManage();
 const clearResults=()=>{qSeq++;results.replaceChildren();};
 const setFiles=fs=>{if(!busy){selected=Array.from(fs||[]);fileLabel.textContent=selected.length?selected.length+" tệp: "+selected.map(f=>f.name).join(", "):"Chưa chọn tệp";}};
 file.addEventListener("change",()=>setFiles(file.files));
 const ocr=el("input",{type:"checkbox",id:"v51-kb-ocr"});
 const drop=el("div",{class:"v51-kb-drop"},el("p",{class:"hint",text:"Chọn hoặc kéo thả TXT/CSV UTF-8, DOCX, XLSX, PDF có lớp chữ. Ảnh PNG/JPEG hỗ trợ OCR. Tối đa 8 MiB; văn bản 200 KB. PDF có chữ tối đa 50 trang, OCR tối đa 5 trang."}),file,fileLabel,el("label",{class:"ack",for:"v51-kb-ocr"},ocr," Đọc PDF bằng OCR (ảnh scan, tối đa 5 trang; đối chiếu thủ công trước khi duyệt)."));
 drop.addEventListener("dragover",e=>e.preventDefault());drop.addEventListener("drop",e=>{e.preventDefault();setFiles(e.dataTransfer.files);});
 async function load(){const v=++seq;try{const r=await call("kb_list");if(v!==seq||!alive())return;docs=Array.isArray(r.items)?r.items:[];draw();}catch(e){if(v===seq&&alive())status.textContent=e.message;}}
 async function change(d,op,extra={}){
  if(busy||!alive())return;if(!confirm("Xác nhận thao tác với tài liệu Preview: "+d.name+"?"))return;
  busy=true;clearResults();
  try{await call("kb_change",{id:d.id,expected_updated_at:d.updated_at,op,confirm:true,...extra});status.textContent="Đã xác nhận thay đổi trên kho Preview.";await load();}
  catch(e){status.textContent=e.message;await load();}finally{busy=false;}
 }
 function draw(){
  const q=search.value.toLocaleLowerCase("vi").trim();
  const rows=docs.filter(d=>[d.name,d.product_group,d.description,d.classification].join(" ").toLocaleLowerCase("vi").includes(q));
  list.replaceChildren(...(rows.length?rows.map(d=>{
   const info=el("div",{class:"sources",text:"Chưa tải nội dung."}),details=fold(el,"Xem nội dung và thông tin",info);
   details.addEventListener("toggle",async()=>{if(!details.open)return;info.textContent="Đang tải…";try{const r=await call("kb_get",{id:d.id});if(details.isConnected&&details.open)info.textContent=r.document.content;}catch(e){if(details.isConnected)info.textContent=e.message;}});
   const name=el("input",{value:d.name,maxlength:160,"aria-label":"Tên tài liệu"}),desc=el("input",{value:d.description||"",maxlength:300,"aria-label":"Mô tả"});
   const begin=el("input",{type:"date",value:d.valid_from,"aria-label":"Ngày bắt đầu"}),end=el("input",{type:"date",value:d.valid_until,"aria-label":"Ngày hết hạn"});
   const edit=fold(el,"Chỉnh sửa thông tin",el("div",{},name,desc,el("button",{class:"btn btn-ghost",type:"button",text:"Lưu tên và mô tả",onclick:()=>change(d,"rename",{name:name.value,description:desc.value})}),begin,end,el("button",{class:"btn btn-ghost",type:"button",text:"Lưu hiệu lực – yêu cầu duyệt lại",onclick:()=>change(d,"dates",{valid_from:begin.value,valid_until:end.value})})));
   const btn=(label,op,disabled=false)=>el("button",{class:"btn btn-ghost",type:"button",text:label,disabled:disabled||undefined,onclick:()=>change(d,op)});
   const expired=d.valid_until<day(),effective=d.valid_from<=day()&&!expired;
   return el("article",{class:"workspace-card"},el("strong",{text:d.name+" · V"+d.version}),el("p",{class:"hint",text:d.product_group+" · "+(d.classification==="public"?"Công khai":"Nội bộ")+" · "+d.valid_from+" → "+d.valid_until}),el("p",{class:"note "+(d.active&&d.approved&&effective&&!d.archived?"note-PASS":"note-WARNING"),text:d.archived?"Đã lưu trữ":expired?"Hết hiệu lực":!d.approved?"Chưa duyệt":!d.active?"Đã duyệt – chưa bật":effective?"Đang sử dụng trong kho thử":"Chưa đến ngày hiệu lực"}),el("p",{class:"hint",text:"Nguồn: "+d.source}),details,edit,el("div",{class:"row"},btn(d.approved?"Thu hồi duyệt":"Duyệt tài liệu",d.approved?"revoke":"approve",d.archived||expired&&!d.approved),btn(d.active?"Tắt sử dụng":"Bật sử dụng",d.active?"deactivate":"activate",d.archived||!d.approved||expired&&!d.active),btn(d.archived?"Khôi phục":"Lưu trữ",d.archived?"restore":"archive"),btn("Xóa", "delete",d.active)));
  }):[el("p",{class:"empty",text:"Chưa có tài liệu trong kho Preview của tài khoản."})]));
 }
 search.addEventListener("input",draw);
 const upload=el("button",{class:"btn btn-primary",type:"button",text:"Tải tài liệu vào kho Preview",onclick:async()=>{
  if(busy||!alive())return;
  if(!consent.checked||!["public","internal"].includes(classification.value)){status.textContent="Cần xác nhận quyền lưu trữ; không nhập tài liệu hạn chế, mật hoặc dữ liệu khách hàng.";return;}
  if(!source.value.trim()||!group.value.trim()||!validDay(from.value)||!validDay(until.value)||from.value>until.value||selected.length<1||selected.length>10){status.textContent="Nhập nguồn, nhóm, thời hạn hợp lệ và chọn 1–10 tệp.";return;}
  busy=true;upload.disabled=true;clearResults();let count=0;const failed=[];
  const useOcr=ocr.checked;
  const meta={classification:classification.value,source:source.value,product_group:group.value,valid_from:from.value,valid_until:until.value,confirm_authorized:true};
  try{for(const f of selected.slice()){if(!alive())break;try{
   const content=await extractKbText(f,{ocrPdf:useOcr});if(!safeDocument(content)||!content.trim())throw Error("Tài liệu không hợp lệ hoặc có dấu hiệu nhạy cảm/câu lệnh độc hại.");
   const sha256=await hashText(content);if(!alive())break;await call("kb_upload",{...meta,name:f.name,content,sha256});count++;
  }catch(e){failed.push(f.name+": "+e.message);}}
  }finally{busy=false;upload.disabled=false;if(alive()){selected=[];file.value="";fileLabel.textContent="Chưa chọn tệp";status.textContent="Đã xác nhận "+count+" tệp. "+failed.join(" · ");await load();}}
 }});
 const run=el("button",{class:"btn btn-ghost",type:"button",text:"Tra cứu thử",onclick:async()=>{
  if(!alive())return;const v=++qSeq;results.textContent="Đang tra cứu nguồn đã duyệt…";
  try{const r=await call("kb_query",{query:query.value.trim(),audience:audience.value});if(v!==qSeq||!alive())return;
   results.replaceChildren(el("p",{class:"note note-WARNING",text:r.status==="handoff"?"Không đủ căn cứ – chuyển nhân viên.":r.status==="review_conflict"?"Nhiều nguồn liên quan – cần đối chiếu, không tự trả lời.":"Trích đoạn tham khảo; chưa tạo câu trả lời AI."}),...(r.hits||[]).map(h=>el("article",{class:"workspace-card"},el("strong",{text:h.name+" · V"+h.version+" · "+(h.classification==="internal"?"NỘI BỘ":"Công khai")}),el("p",{text:h.excerpt}),el("small",{text:h.source}))));
  }catch(e){if(v===qSeq&&alive())results.textContent=e.message;}
 }});
 const semantic=el("input",{type:"checkbox",id:"kb-v51-semantic"});
 const aiConsent=el("input",{type:"checkbox",id:"kb-v51-ai-public"}),aiBtn=el("button",{class:"btn btn-ghost",type:"button",text:"Soạn câu trả lời thử bằng AI",disabled:true});
 function resetAi(){aiConsent.checked=false;aiBtn.disabled=true;clearResults();}
 aiConsent.addEventListener("change",()=>{aiBtn.disabled=!aiConsent.checked||audience.value!=="public"||busy;});
 aiBtn.addEventListener("click",async()=>{
  if(!alive()||busy||audience.value!=="public"||!aiConsent.checked)return;
  const revision=++qSeq;busy=true;aiBtn.disabled=true;aiConsent.disabled=true;results.textContent="Đang kiểm tra nguồn và ngân sách chung…";
  try{const r=await call("ai_kb_answer",{query:query.value.trim(),confirm_public:true,...(semantic.checked?{semantic:true}:{})});if(revision===qSeq&&alive()&&audience.value==="public")results.replaceChildren(advisoryResult(el,r));}
  catch(e){if(revision===qSeq&&alive())results.textContent=e.message+" Không tự thử lại.";}
  finally{busy=false;aiConsent.checked=false;aiConsent.disabled=false;aiBtn.disabled=true;}
 });
 audience.addEventListener("change",()=>{resetAi();aiConsent.disabled=audience.value!=="public";semantic.disabled=audience.value!=="public";if(semantic.disabled)semantic.checked=false;});query.addEventListener("input",resetAi);semantic.addEventListener("change",resetAi);
 root.append(el("h3",{text:"Kho tri thức AI · Preview riêng"}),el("p",{class:"note note-WARNING",text:"Chỉ nhập tài liệu đã được ngân hàng cho phép lưu tại hạ tầng này. Không nhập hồ sơ khách hàng, thông tin định danh hoặc tài liệu mật. TXT/CSV và văn bản trích xuất từ DOCX/XLSX/PDF được lưu riêng theo tài khoản. Không tải bản gốc Office/PDF lên máy chủ; không chạy macro, công thức hoặc theo liên kết ngoài. Cần kiểm tra văn bản và giá trị ô trước khi duyệt. PDF mặc định chỉ trích lớp chữ; bật OCR để đọc ảnh scan. Phải đối chiếu từng trang với bản gốc trước khi duyệt, kể cả trang có chữ và ảnh. OCR Việt/Anh cần kiểm tra từng chữ, số, bảng trước khi duyệt; DOC/XLS cũ và vector ngữ nghĩa chưa hỗ trợ."}),classification,source,group,el("label",{text:"Có hiệu lực từ"}),from,el("label",{text:"Hết hiệu lực"}),until,el("label",{class:"ack",for:"kb-v51-consent"},consent," Tôi xác nhận được phép lưu và xử lý tài liệu này tại kho Preview; không chứa dữ liệu bị cấm."),drop,upload,status,search,el("button",{class:"btn btn-ghost",type:"button",text:"Tải lại danh sách",onclick:()=>{clearResults();void load();}}),list,el("h4",{text:"Thử nghiệm truy xuất có dẫn nguồn"}),audience,query,run,el("div",{class:"note note-NONE"},el("small",{text:"Chỉ dùng nguồn công khai còn hiệu lực. Không gửi tài liệu nội bộ; AI chỉ soạn nháp, không trả lời khách thật."}),el("label",{class:"ack",for:"kb-v51-semantic"},semantic," Tìm nguồn theo ngữ cảnh AI (tối đa 5 nguồn công khai ngắn, đầy đủ; không dùng vector)."),el("label",{class:"ack",for:"kb-v51-ai-public"},aiConsent," Tôi xác nhận câu hỏi và các nguồn công khai được chọn được phép gửi tới Groq, không chứa dữ liệu cá nhân hoặc nội bộ."),aiBtn),results);
 queueMicrotask(load);
 return root;
}
