// Metricool assisted handoff. No API token, no direct publisher and no storage ACL change.
export function handoffEligibility(item, status, assets, now=Date.now(), handoffId=null) {
 if(item?.status!=="approved"||item.platform!=="facebook"||item.content_type!=="post"||!item.approved_at) return "Bài chưa đủ điều kiện phê duyệt.";
 if(typeof item.body!=="string"||!item.body.trim()) return "Thiếu nội dung.";
 if(!Number.isFinite(Date.parse(item.scheduled_at))||Date.parse(item.scheduled_at)<=now) return "Lịch đăng đã qua hoặc chưa hợp lệ.";
 if(!status||!Array.isArray(status.items)) return "Chưa đối soát được hàng đợi Meta.";
 if(status.metricool_handoff&&status.metricool_handoff.id!==handoffId) return "Bài đã có mã chuyển Metricool. Hãy đối soát lịch hiện hữu trước khi thu hồi duyệt.";
 if(status.items.some(j=>j.content_id===item.id&&j.state!=="cancelled")) return "Bài còn giao dịch Meta chưa hủy xác minh. Không chuyển để tránh trùng.";
 if(!Array.isArray(assets)||assets.length<1||assets.length>4||assets.some(a=>!a||a.type!=="image"||!a.bucket||!a.path||!/^[a-f0-9]{64}$/.test(a.sha256||""))) return "Thiếu ảnh gốc hợp lệ.";
 return "";
}
export function createHandoff(item,assets,links,handoffId) {
 if(assets.length!==links.length||!links.length) throw Error("Thiếu ảnh.");
 return {schema:"metricool-assisted-v1",handoff_id:handoffId,content_id:item.id,approved_at:item.approved_at,updated_at:item.updated_at,scheduled_at:item.scheduled_at,timezone:"Asia/Ho_Chi_Minh",title:item.title,text:item.body,media:assets.map((a,i)=>({name:a.label||("poster-"+(i+1)),sha256:a.sha256,url:links[i]})),instruction:"Dùng cùng mã chuyển để đối soát, mỗi mã chỉ tạo một lịch cho Fanpage TPBank Phú Quốc brand 8579822. Giữ nguyên nội dung, ảnh và giờ. Chỉ ghi nhận đã đăng khi xác minh riêng."};
}
export function metricoolHandoff({el,item,assets,callStatus,claim,sign,origin}) {
 const out=el("p",{class:"hint",role:"status",text:"Chuyển bài qua ChatGPT + Metricool (không tự gọi API Metricool)."});
 let verifiedFiles=[],handoffId;
 const payload=el("textarea",{rows:"8",readonly:true,hidden:true,"aria-label":"Gói chuyển bài Metricool"});
 const btn=el("button",{class:"btn btn-primary",type:"button",text:"Owner tự chuyển bài sang Metricool",onclick:async()=>{
  if(!confirm("Chỉ chia sẻ nội dung marketing đã duyệt và URL ảnh tạm thời cho Metricool được phép sử dụng. Đã kiểm tra chưa có lịch trùng trên Metricool?"))return;
  btn.disabled=true;payload.hidden=true;payload.value="";verifiedFiles=[];downloads.replaceChildren();
  try{
   handoffId??=crypto.randomUUID();
   const s=await callStatus();const reason=handoffEligibility(item,s,assets,Date.now(),handoffId);if(reason)throw Error(reason);
   const links=[];
   for(const asset of assets){
    const r=await sign(asset);const u=new URL(r.url);
    if(u.origin!==origin||u.protocol!=="https:"||u.pathname!=="/storage/v1/object/sign/"+asset.bucket+"/"+asset.path||!u.searchParams.get("token")||u.username||u.password)throw Error("URL ảnh không hợp lệ.");
    const resp=await fetch(u.href,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});if(!resp.ok)throw Error("Không đọc được ảnh gốc.");
    const bytes=await resp.arrayBuffer();if(bytes.byteLength<16||bytes.byteLength>8388608)throw Error("Kích thước ảnh không hợp lệ.");
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
    if(sha!==asset.sha256)throw Error("Ảnh không khớp mã kiểm tra.");
    links.push(u.href);verifiedFiles.push({bytes,name:asset.label||"poster",mime:resp.headers.get("content-type")?.split(";")[0]||"application/octet-stream"});
   }
   const receipt=await claim(handoffId);
   if(receipt?.handoff_id!==handoffId||receipt.content_id!==item.id||Date.parse(receipt.updated_at)!==Date.parse(item.updated_at))throw Error("Chưa xác nhận được mã chuyển cho phiên bản bài này.");
   const pkg=createHandoff(item,assets,links,handoffId);
   payload.value=JSON.stringify(pkg,null,2);payload.hidden=false;downloads.replaceChildren(...verifiedFiles.map((file,i)=>el("button",{class:"btn btn-ghost",type:"button",text:"Tải poster gốc "+(i+1),onclick:()=>{const url=URL.createObjectURL(new Blob([file.bytes],{type:file.mime}));const link=document.createElement("a");link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}})));out.textContent="Đã kiểm tra ảnh gốc. Owner có thể sao chép nội dung, tải poster và tự đặt lịch trên Metricool hoặc chuyển gói qua ChatGPT. Chưa có lịch Metricool.";
  }catch(e){out.textContent=e.message||"Không thể chuyển bài."}finally{btn.disabled=Boolean(payload.value);}
 }});
 const downloads=el("div",{class:"row"});
 const copyCaption=el("button",{class:"btn btn-ghost",type:"button",text:"Sao chép caption",onclick:async()=>{if(!verifiedFiles.length||!payload.value){out.textContent="Hãy kiểm tra và tạo gói trước.";return;}try{await navigator.clipboard.writeText(item.body);out.textContent="Đã sao chép caption. Mở Metricool để đặt lịch đúng giờ.";}catch{out.textContent="Không sao chép được; dùng nội dung bài ở phía trên.";}}});
 const copy=el("button",{class:"btn btn-ghost",type:"button",text:"Sao chép gói",onclick:async()=>{if(!payload.value)return;try{await navigator.clipboard.writeText(payload.value);out.textContent="Đã sao chép. Dán vào ChatGPT ngay; chưa xác nhận lịch."}catch{payload.focus();payload.select();out.textContent="Hãy sao chép phần đã chọn."}}});
 return el("section",{class:"workspace-card"},el("h3",{text:"Đặt lịch qua Metricool — hỗ trợ chuyển bài"}),el("p",{class:"hint",text:"Chỉ Owner, chỉ bài đã duyệt. Không thay đổi caption/poster, không tự đặt lịch Meta, không tự xác nhận đã đăng."}),btn,copyCaption,downloads,copy,payload,out,el("a",{href:"https://app.metricool.com/",target:"_blank",rel:"noopener noreferrer",text:"Mở Metricool"}));
}
