import {validDay,safeDocument,eligible,retrieve} from "./v51-kb-policy.js";
import {vnDay,fold} from "./v51-tools.js";
// No live API, storage, external model or customer replies. Public-content sandbox only.
export function createKnowledgePreview({el,canManage}) {
 let docs=[],generation=0;
 function reset(){generation++;docs=[];}
 function panel(){
  if(!canManage())return null;
  const root=el("section",{class:"workspace-card",id:"v51-kb-preview"});
  const status=el("p",{role:"status",class:"hint"}),list=el("div",{class:"list"}),results=el("div",{role:"status"}),today=()=>vnDay(Date.now());
  const classify=el("select",{"aria-label":"Phân loại tài liệu"},el("option",{value:"",text:"Chọn phân loại"}),el("option",{value:"public",text:"Được phép tư vấn công khai"}),el("option",{value:"internal",text:"Chỉ sử dụng nội bộ (không nhập thử)"}),el("option",{value:"restricted",text:"Hạn chế/không được phép (không nhập)"}));
  const source=el("input",{type:"url",placeholder:"https://tpb.vn/…","aria-label":"Nguồn TPBank công khai",maxlength:400});
  const group=el("input",{type:"text",placeholder:"Nhóm sản phẩm","aria-label":"Nhóm sản phẩm",maxlength:80});
  const from=el("input",{type:"date",value:today(),"aria-label":"Có hiệu lực từ"}),until=el("input",{type:"date","aria-label":"Hết hiệu lực"});
  const file=el("input",{type:"file",multiple:true,"aria-label":"Chọn tệp TXT hoặc CSV"});
  const consent=el("input",{type:"checkbox",id:"kb-public-confirm"});
  const query=el("input",{type:"search",placeholder:"Tìm bằng chứng trong tài liệu đã duyệt","aria-label":"Câu hỏi thử nghiệm",maxlength:300});
  const search=el("input",{type:"search",placeholder:"Tìm tài liệu","aria-label":"Tìm tài liệu",maxlength:100});
  function clearResults(){results.replaceChildren();}
  function render(){
   if(!canManage()){reset();root.replaceChildren(el("p",{text:"Không có quyền."}));return;}
   const q=search.value.toLocaleLowerCase("vi").trim();
   const rows=docs.filter(d=>[d.name,d.group,d.description].join(" ").toLocaleLowerCase("vi").includes(q));
   list.replaceChildren(...(rows.length?rows.map(d=>{
    const name=el("input",{value:d.name,maxlength:160,"aria-label":"Tên tài liệu"}),desc=el("input",{value:d.description||"",maxlength:300,"aria-label":"Mô tả tài liệu"});
    const commit=el("button",{class:"btn btn-ghost",type:"button",text:"Lưu tên/mô tả",onclick:()=>{if(name.value.trim()){d.name=name.value.trim();d.description=desc.value.trim();clearResults();render();}}});
    const approve=el("button",{class:"btn btn-ghost",type:"button",disabled:d.archived||!safeDocument(d.text),text:d.approved?"Thu hồi duyệt":"Duyệt thử",onclick:()=>{d.approved=!d.approved;clearResults();render();}});
    const active=el("button",{class:"btn btn-ghost",type:"button",disabled:d.archived||!d.approved,text:d.active?"Tắt sử dụng":"Bật sử dụng",onclick:()=>{d.active=!d.active;clearResults();render();}});
    const archive=el("button",{class:"btn btn-ghost",type:"button",text:d.archived?"Khôi phục":"Lưu trữ",onclick:()=>{d.archived=!d.archived;d.active=false;d.approved=false;clearResults();render();}});
    const remove=el("button",{class:"btn btn-reject",type:"button",text:"Xóa khỏi phiên",onclick:()=>{if(!confirm("Xóa tài liệu thử nghiệm khỏi phiên này?"))return;docs=docs.filter(x=>x.id!==d.id);clearResults();render();}});
    return el("article",{class:"workspace-card"},el("strong",{text:d.name+" · V"+d.version}),el("p",{class:"hint",text:d.group+" · "+d.validFrom+" → "+d.validUntil+" · "+(d.archived?"Lưu trữ":eligible(d,today())?"Đủ điều kiện truy xuất thử":"Chưa đủ điều kiện truy xuất")}),fold(el,"Xem tài liệu",el("div",{},el("p",{class:"sources",text:d.text.slice(0,12000)}),el("p",{class:"hint",text:"Nguồn: "+d.source}),name,desc,commit)),el("div",{class:"row"},approve,active,archive,remove));
   }):[el("p",{class:"empty",text:"Chưa có tài liệu thử nghiệm."})]));
  }
  search.addEventListener("input",render);
  const upload=el("button",{class:"btn btn-primary",type:"button",text:"Nhập tài liệu thử",onclick:async()=>{
   const g=generation;status.textContent="";
   if(!canManage()||classify.value!=="public"||!consent.checked){status.textContent="Chỉ nhập tài liệu công khai đã được phép; không nhập dữ liệu khách hàng/nội bộ/mật.";return;}
   let url;try{url=new URL(source.value);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!(url.hostname==="tpb.vn"||url.hostname.endsWith(".tpb.vn")))throw Error();}catch{status.textContent="Nhập URL nguồn TPBank công khai, không có thông tin truy vấn.";return;}
   if(!group.value.trim()||!validDay(from.value)||!validDay(until.value)||from.value>until.value){status.textContent="Nhập nhóm sản phẩm và thời hạn hợp lệ.";return;}
   const fs=Array.from(file.files||[]);if(!fs.length||fs.length>10||docs.length+fs.length>30){status.textContent="Chọn 1–10 tệp; tối đa 30 tài liệu trong phiên.";return;}
   upload.disabled=true;let ok=0;const failures=[];
   try{for(const f of fs){
     if(g!==generation||!canManage()||!root.isConnected)return;
     try{
       if(!/\.(txt|csv)$/i.test(f.name)||!f.size||f.size>200000)throw Error("Chỉ nhận TXT/CSV UTF-8 tối đa 200 KB trong thử nghiệm.");
       const bytes=await f.arrayBuffer(),text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
       if(!safeDocument(text))throw Error("Nội dung rỗng, quá lớn hoặc có dấu hiệu thông tin nhạy cảm/câu lệnh độc hại.");
       const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
       if(g!==generation||!canManage()||!root.isConnected)return;
       if(docs.some(d=>d.hash===digest))throw Error("Tài liệu trùng.");
       const previous=docs.filter(d=>d.originalName===f.name&&d.source===url.href);
       // A new revision suspends older revisions in this test session pending review.
       for(const d of previous){d.active=false;d.approved=false;}
       docs.push({id:crypto.randomUUID(),hash:digest,name:f.name.slice(0,160),originalName:f.name,version:Math.max(0,...previous.map(d=>d.version))+1,group:group.value.trim(),description:"",source:url.href,classification:"public",text,validFrom:from.value,validUntil:until.value,approved:false,active:false,archived:false});ok++;
     }catch(e){failures.push(f.name+": "+e.message);}
   }}finally{upload.disabled=false;if(g===generation&&root.isConnected){file.value="";clearResults();render();status.textContent="Đã nhập "+ok+"/"+fs.length+" tài liệu thử; "+(failures.join(" · ")||"chưa duyệt.");}}
  }});
  const test=el("button",{class:"btn btn-ghost",type:"button",text:"Tra cứu thử",onclick:()=>{if(!canManage())return;const r=retrieve(docs,query.value,today());results.replaceChildren(el("p",{class:"note note-WARNING",text:r.status==="handoff"?"Không đủ căn cứ — chuyển nhân viên.":r.status==="review_conflict"?"Nhiều nguồn khớp — cần đối chiếu, không tự trả lời.":"Trích đoạn tham khảo — chưa tạo câu trả lời AI."}),...r.hits.map(h=>el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:h.name+" · V"+h.version}),el("p",{text:h.excerpt}),el("small",{text:h.source})))));}});
  root.append(el("h3",{text:"Kho tri thức AI · Phòng thử nghiệm"}),el("p",{class:"note note-WARNING",text:"Chỉ dùng tài liệu công khai được phép. TXT/CSV thử nghiệm lưu trong bộ nhớ phiên trình duyệt; không gửi lên server, không dùng cho phản hồi khách hàng. PDF/Word/Excel/ảnh, OCR, RAG ngữ nghĩa và lưu trữ lâu dài chưa kết nối."}),classify,source,group,el("label",{text:"Có hiệu lực từ"}),from,el("label",{text:"Hết hiệu lực"}),until,el("label",{class:"ack",for:"kb-public-confirm"},consent," Tôi xác nhận tài liệu công khai và được phép sử dụng."),file,upload,status,search,list,el("h4",{text:"Thử nghiệm truy xuất có dẫn nguồn"}),query,test,results);render();return root;
 }
 return {panel,reset};
}
