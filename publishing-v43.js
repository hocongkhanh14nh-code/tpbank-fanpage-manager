// Read-only reconciliation. Never interpret planned_at or an empty Metricool calendar as Meta confirmation.
export function schedulePanel({el,item,call,preflightCall,live=false}){
 const box=el("section",{class:"workspace-card",id:"publishing-v43"},el("h3",{text:"Trạng thái xuất bản Facebook"}));
 const result=el("p",{class:"hint",role:"status",text:"Chưa đối soát Meta. Thời gian dự kiến chỉ nằm trong PWA."});
 const button=el("button",{class:"btn btn-primary",type:"button",text:"Đối soát lịch Facebook",onclick:async()=>{
  button.disabled=true;result.textContent="Đang đọc lịch từ Meta…";
  try{
   const r=await call("schedule_diagnostics");
   if(r.verified!==true||!Array.isArray(r.items))throw Error("Meta chưa xác nhận kết quả.");
   const at=Date.parse(item.scheduled_at||""),same=r.items.filter(x=>{const ts=x.scheduled_publish_time;const time=typeof ts==="number"||/^\d+$/.test(String(ts))?Number(ts)*1000:Date.parse(ts);return Number.isFinite(at)&&Math.abs(time-at)<1000;});
   result.textContent=(same.length?"Meta có "+same.length+" bài cùng giờ; chưa xác nhận đúng nội dung/ảnh.":"Không tìm thấy bài cùng giờ trong danh sách Meta đã đọc.")+(r.has_more?" Danh sách chưa đầy đủ.":"")+" Không tự thay đổi trạng thái hoặc tạo lịch.";
  }catch(e){result.textContent="Chưa đối soát được: "+e.message;}
  finally{button.disabled=false;}
 }});
 box.append(el("p",{class:"hint",text:live?"Đã duyệt ≠ đã hẹn giờ. Xem giao dịch V4.5 để biết Meta đã xác nhận hay chưa.":"Đã duyệt ≠ đã hẹn giờ. Preview không gửi bài thật."}),button,result,el("a",{href:"https://business.facebook.com/latest/planner",target:"_blank",rel:"noopener noreferrer",text:"Mở lịch Meta Business Suite"}));
 if(preflightCall&&item.status==="approved"){
  const out=el("div",{id:"publish-preflight-status",class:"note note-NONE",role:"status",text:"Chưa kiểm tra nội dung, ảnh gốc và quyền đặt lịch."});
  const messages={NOT_APPROVED:"Bài chưa đủ phê duyệt",ALREADY_LINKED:"Bài đã có liên kết xuất bản",STALE:"Bài đã thay đổi — tải lại",SCHEDULE_WINDOW:"Ngày giờ ngoài phạm vi đặt lịch",META_PERMISSION:"Thiếu quyền Meta",INVALID_MESSAGE:"Nội dung không hợp lệ",INVALID_IMAGES:"Ảnh thiếu hoặc liên kết sai",STORAGE_UNVERIFIED:"Kho ảnh chưa xác minh",IMAGE_MISSING_OR_TOO_LARGE:"Ảnh không tồn tại hoặc vượt 8 MiB",IMAGE_UNVERIFIED:"Không đọc được ảnh gốc",IMAGE_HASH_MISMATCH:"Ảnh gốc không khớp mã kiểm tra",META_UNVERIFIED:"Chưa đọc đầy đủ lịch Meta",META_COLLISION:"Meta đã có bài cùng nội dung hoặc cùng giờ"};
  const preflight=el("button",{id:"publish-preflight",type:"button",class:"btn btn-ghost",text:"Kiểm tra điều kiện lên lịch",onclick:async()=>{
   preflight.disabled=true;out.textContent="Đang xác minh bài, ảnh gốc và lịch Meta…";
   try{
    const r=await preflightCall("preflight",{id:item.id,expected_updated_at:item.updated_at});
    if(r.mode!=="preview_read_only"||r.sent!==false||r.live_enabled!==false||!Array.isArray(r.errors))throw Error("Phản hồi không đúng chế độ Preview.");
    out.replaceChildren(el("strong",{text:r.ready?"Điều kiện kỹ thuật sơ bộ: ĐẠT":"Chưa đủ điều kiện đặt lịch"}),el("p",{text:"Ảnh gốc xác minh: "+r.images_verified+"/"+r.images_expected+" · Meta: "+({clear:"Không phát hiện trùng lịch",collision:"Có khả năng trùng",not_checked:"Chưa kiểm tra",unverified:"Chưa xác minh"}[r.remote]||"Chưa rõ")}),...r.errors.map(e=>el("p",{text:messages[e]||"Cần kiểm tra lại: "+e})),r.review_exception?el("p",{text:"Bài cần Owner xác nhận ngoại lệ tuân thủ trước khi đặt lịch thật."}):null,el("p",{class:"hint",text:"Chỉ kiểm tra. Chưa gửi bài hoặc hẹn giờ. Cần đối soát Metricool riêng trước khi bật xuất bản thật."}));
   }catch(e){out.textContent="Kiểm tra không thành công: "+e.message;}
   finally{preflight.disabled=false;}
  }});
  box.append(preflight,out);
 }
 return box;
}
