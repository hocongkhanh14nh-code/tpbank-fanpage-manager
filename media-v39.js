import {MAX_FILE,MAX_BATCH,UUID,HASH,validAsset as validProductionAsset,formatOf,destinationFor,retryable,normalizedAssets} from "./media-v39-policy.js";
export function validAsset(itemId,asset){
 if(validProductionAsset(itemId,asset))return true;
 if(globalThis.location?.origin!=="https://deploy-preview-7--tpbank-ai-fanpage-manager.netlify.app")return false;
 return !!(asset&&asset.type==="image"&&asset.bucket==="fanpage-v511-preview-media"&&UUID.test(itemId)&&HASH.test(asset.sha256||"")&&typeof asset.path==="string"&&new RegExp("^"+itemId+"/"+asset.sha256+"\\.(png|jpg|webp)$").test(asset.path));
}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function retryMedia(task,attempts=3){
 let last;
 for(let n=0;n<attempts;n++){
  try{return await task(n);}catch(e){last=e;if(n===attempts-1||!retryable(e))throw e;await pause(250*(n+1));}
 }
 throw last;
}
function decodeImage(url){
 return new Promise((resolve,reject)=>{
  const img=new Image();img.referrerPolicy="no-referrer";let finished=false;
  const end=(ok)=>{if(finished)return;finished=true;clearTimeout(timer);img.onload=img.onerror=null;
   if(ok&&img.naturalWidth&&img.naturalHeight)resolve({width:img.naturalWidth,height:img.naturalHeight});
   else{img.src="";reject(Error("Ảnh không giải mã/hiển thị được."));}};
  const timer=setTimeout(()=>end(false),15000);img.onload=()=>end(true);img.onerror=()=>end(false);img.src=url;
 });
}
function safeUrl(raw,origin){
 const u=new URL(raw);if(u.origin!==origin||u.protocol!=="https:"||u.username||u.password)throw Error("URL ảnh không hợp lệ.");
 return u.href;
}
export async function signedImage({item,asset,call,origin}){
 if(!validAsset(item.id,asset))throw Error("Ảnh không thuộc kho được hỗ trợ.");
 return retryMedia(async()=>{
  const r=await call("sign",{id:item.id,bucket:asset.bucket,path:asset.path});if(!r.url)throw Error("Chưa có đường dẫn ảnh.");
  const url=safeUrl(r.url,origin);const dims=await decodeImage(url);return {url,...dims};
 });
}
export function originalImagePanel({el,item,asset,call,origin}){
 const box=el("figure",{class:"draft-media-item"}),caption=el("figcaption",{text:"Đang kiểm tra ảnh gốc…",role:"status"});box.append(caption);
 let busy=false;
 async function load(){
  if(busy)return;busy=true;caption.textContent="Đang kiểm tra ảnh gốc…";box.replaceChildren(caption);
  try{
   const result=await signedImage({item,asset,call,origin});if(!box.isConnected)return;
   const img=el("img",{alt:asset.label||"Ảnh gốc",class:"workspace-image",referrerpolicy:"no-referrer","data-media-verified":"false"});
   img.addEventListener("load",()=>{img.dataset.mediaVerified="true";caption.textContent=(asset.label||"Ảnh gốc")+" · "+img.naturalWidth+" × "+img.naturalHeight+" · Hiển thị OK";});
   img.addEventListener("error",()=>{img.dataset.mediaVerified="false";caption.textContent="Ảnh không hiển thị. Bấm Thử lại.";});
   box.replaceChildren(img,caption,el("div",{class:"row"},el("a",{href:result.url,target:"_blank",rel:"noopener noreferrer",text:"Mở file gốc"}),el("button",{type:"button",class:"btn btn-ghost",text:"Thử lại",onclick:load})));
   img.src=result.url;
  }catch(e){if(box.isConnected){caption.textContent=e.message;box.replaceChildren(caption,el("button",{type:"button",class:"btn btn-ghost",text:"Thử lại",onclick:load}));}}
  finally{busy=false;}
 }
 queueMicrotask(load);return box;
}
export async function verifyRequiredImages({item,call,origin}){
 const state=await call("status",{id:item.id});
 if(!state.required)return {required:false,present:state.present};
 if(!state.present)throw Error("Thiếu hình ảnh bắt buộc. Hãy tải ảnh trước khi gửi duyệt.");
 const assets=normalizedAssets(item.media_assets).filter(a=>validAsset(item.id,a));
 if(!assets.length)throw Error("Chưa có ảnh riêng tư hợp lệ.");
 for(const asset of assets)await signedImage({item,asset,call,origin});
 return {required:true,present:true};
}
async function prepareFile(file){
 if(file.size<16||file.size>MAX_FILE)throw Error("Tệp phải không quá 8 MiB.");
 const bytes=new Uint8Array(await file.arrayBuffer()),fmt=formatOf(bytes);if(!fmt)throw Error("Chỉ nhận PNG, JPEG, WebP hợp lệ.");
 const objectUrl=URL.createObjectURL(file);
 let dims;try{dims=await decodeImage(objectUrl);}finally{URL.revokeObjectURL(objectUrl);}
 if(dims.width*dims.height>60000000)throw Error("Ảnh quá lớn (trên 60 triệu điểm ảnh).");
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error("Không đọc được tệp."));reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(file);});
 return {base64,sha256:hash,...dims};
}
export function batchMediaPanel({el,items,selectedId=null,call,origin,onItem,onFinish}){
 const drafts=items.filter(i=>UUID.test(i.id)&&["idea","draft","rejected"].includes(i.status));
 if(!drafts.length)return el("section",{class:"workspace-card"},el("h3",{text:"Nhập nhiều ảnh gốc"}),el("p",{class:"hint",text:"Cần có bản nháp trước khi gắn ảnh."}));
 const select=el("select",{id:"media-batch-destination"},el("option",{value:"",text:"Chọn bài đích (hoặc tên tệp có mã bài)"}),...drafts.map(i=>el("option",{value:i.id,text:i.title||i.id})));
 if(selectedId&&drafts.some(i=>i.id===selectedId)){select.value=selectedId;select.disabled=true;}
 const input=el("input",{id:"media-batch-files",type:"file",accept:"image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",multiple:true});
 const bundleInput=el("input",{id:"media-chatgpt-bundle",type:"file",accept:".json,application/json"});
 const report=el("div",{id:"media-batch-report",role:"status"}),mapping=el("div",{id:"media-batch-mapping"}),hint=el("p",{class:"hint",id:"media-batch-hint"});
 const submit=el("button",{class:"btn btn-primary",id:"media-batch-upload",type:"button",disabled:true,text:"Xác nhận tải ảnh"});
 const again=el("button",{class:"btn btn-ghost",id:"media-batch-retry",type:"button",hidden:true,text:"Thử lại các ảnh lỗi"});
 const zone=el("div",{class:"workspace-card",id:"media-drop-zone"},el("p",{class:"hint",text:"Chọn nhiều tệp hoặc kéo thả ảnh gốc vào đây."}),input,el("label",{for:"media-chatgpt-bundle",text:"Nhập gói ảnh ChatGPT (.json)"}),bundleInput);
 const panel=el("section",{class:"workspace-card hybrid-import",id:"media-batch-panel"},el("h3",{text:"Nhập ảnh gốc hàng loạt"}),el("p",{class:"hint",text:"Tối đa 12 tệp/lượt, 8 MiB/tệp. Giữ nguyên byte ảnh, không nén. Tự gắn theo tên <ID bài>__tên-ảnh.png nếu ID khớp bản nháp; nếu không, phải chọn bài đích. Không lấy ảnh từ đường dẫn chia sẻ tùy ý."}),el("label",{for:"media-batch-destination",text:"Bài đích"}),select,zone,hint,mapping,submit,again,report);
 let files=[],plan=[],failed=[],busy=false;
 const known=drafts.map(x=>x.id);
 function buildPlan(){
  plan=files.slice(0,MAX_BATCH).map(file=>{const id=destinationFor(file.name,select.value,known);return {file,id:selectedId&&id!==selectedId?null:id};});
  mapping.replaceChildren(...plan.map(x=>el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:x.file.name}),el("small",{text:x.id?(drafts.find(i=>i.id===x.id)?.title||x.id):"Chưa xác định bài — không tải"}),el("small",{text:(x.file.size/1024/1024).toFixed(2)+" MiB"})))));
  const ok=plan.length&&files.length<=MAX_BATCH&&plan.every(x=>x.id&&x.file.size<=MAX_FILE&&x.file.size>=16);
  submit.disabled=busy||!ok;hint.textContent=files.length>MAX_BATCH?"Tối đa 12 ảnh/lượt.":plan.some(x=>!x.id)?"Có ảnh chưa khớp đúng mã bài.":"Kiểm tra danh sách bài đích trước khi xác nhận.";
 }
 function setFiles(list){if(busy)return;files=Array.from(list||[]);failed=[];report.replaceChildren();again.hidden=true;buildPlan();}
 input.addEventListener("change",()=>setFiles(input.files));select.addEventListener("change",buildPlan);
 bundleInput.addEventListener("change",async()=>{
 if(busy)return;const file=bundleInput.files?.[0];if(!file)return;
 busy=true;bundleInput.disabled=true;submit.disabled=true;hint.textContent="Đang kiểm tra gói ảnh…";
 try{
  if(file.size>40*1024*1024)throw Error("Gói ảnh tối đa 40 MiB.");
  const bundle=JSON.parse(await file.text());
  if(bundle.version!==39||!Array.isArray(bundle.files)||!bundle.files.length||bundle.files.length>MAX_BATCH)throw Error("Gói phải có version=39 và 1–12 ảnh.");
  const converted=[];
  for(const entry of bundle.files){
   if(!entry||typeof entry.item_id!=="string"||!known.includes(entry.item_id)||(selectedId&&entry.item_id!==selectedId)||typeof entry.name!=="string"||entry.name.length>160||typeof entry.base64!=="string"||entry.base64.length>Math.ceil(MAX_FILE/3)*4||!(/^[0-9a-f]{64}$/.test(entry.sha256||"")))throw Error("Gói ảnh có mã bài hoặc dữ liệu không hợp lệ.");
   const bytes=Uint8Array.from(atob(entry.base64),c=>c.charCodeAt(0)),fmt=formatOf(bytes);
   if(!fmt)throw Error("Gói chứa ảnh không hợp lệ.");
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
   if(hash!==entry.sha256)throw Error("SHA-256 không khớp: "+entry.name);
   converted.push(new File([bytes],entry.item_id+"__"+entry.name,{type:fmt.mime}));
  }
  busy=false;setFiles(converted);
 }catch(e){busy=false;setFiles([]);hint.textContent=e.message;}finally{busy=false;bundleInput.disabled=false;bundleInput.value="";}
 });
 const copy=el("button",{class:"btn btn-ghost",type:"button",text:"Sao chép hướng dẫn chuyển ảnh ChatGPT",onclick:async()=>{
 const id=select.value;const guide="Tạo gói JSON version 39 từ các file ảnh gốc được phép sử dụng. Không resize/convert. Mỗi phần tử files gồm item_id (UUID bài đích), name, base64 (byte nguyên bản, không data URL), sha256 (hex lowercase của byte gốc). "+(id?"Bài đích: "+id+". ":"Gắn theo đúng UUID từng bài. ")+"Tối đa 12 ảnh, 8 MiB/ảnh, 40 MiB/gói JSON. Không tạo bài nháp mới. Xuất gói thành file .json để nhập vào Hình ảnh trong PWA.";
 try{await navigator.clipboard.writeText(guide);hint.textContent="Đã sao chép hướng dẫn.";}catch{hint.textContent=guide;}
 }});
 zone.append(copy);
 zone.addEventListener("dragover",ev=>{ev.preventDefault();});zone.addEventListener("drop",ev=>{ev.preventDefault();if(ev.dataTransfer?.files?.length)setFiles(ev.dataTransfer.files);});
 async function run(batch){
  if(busy||!batch.length)return;
  busy=true;submit.disabled=again.disabled=input.disabled=bundleInput.disabled=select.disabled=true;again.hidden=true;failed=[];report.replaceChildren();
  let ok=0;
  for(let i=0;i<batch.length;i++){
   const x=batch[i];if(!panel.isConnected)break;
   const status=el("p",{class:"hint",text:(i+1)+"/"+batch.length+" · "+x.file.name+" · Đang kiểm tra ảnh…"});report.append(status);
   try{
    const payload=await prepareFile(x.file);
    const res=await retryMedia(()=>call("upload_original",{id:x.id,name:x.file.name,base64:payload.base64,sha256:payload.sha256}));
    if(!res.verified||!res.item?.id||res.item.id!==x.id||!res.asset?.path)throw Error("Máy chủ chưa xác nhận ảnh gắn đúng bài.");
    onItem?.(res.item);
    const verified=await signedImage({item:res.item,asset:res.asset,call,origin});
    if(verified.width!==payload.width||verified.height!==payload.height)throw Error("Độ phân giải sau lưu không khớp file nguồn.");
    status.textContent=x.file.name+" · "+(res.duplicate?"Đã có, không tải trùng":"Đã lưu file gốc")+" · "+verified.width+" × "+verified.height+" · Hiển thị OK";
    status.dataset.result="success";ok++;
   }catch(e){failed.push(x);status.textContent=x.file.name+" · "+e.message;status.dataset.result="error";if(e.status===401)break;}
  }
  busy=false;input.disabled=false;bundleInput.disabled=false;select.disabled=!!selectedId;again.disabled=false;again.hidden=!failed.length;submit.disabled=true;
  report.append(el("strong",{text:"Hoàn tất "+ok+"/"+batch.length+" ảnh. "+(failed.length?"Có thể thử lại ảnh lỗi.":"Không tạo thêm bản nháp.")}));
  if(ok&&panel.isConnected)onFinish?.({ok,failed:failed.length});
 }
 submit.addEventListener("click",()=>{if(!submit.disabled)run(plan.slice());});again.addEventListener("click",()=>run(failed.slice()));
 return panel;
}