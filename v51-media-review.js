// Local sampled-media review, never a compliance verdict or publication action.
import {contextualRisk,fold} from "./v51-tools.js";
import {extractImageOcr,extractScanPdf,withOcr} from "./v51-ocr.js";
const MAX=8*1024*1024;
function waitEvent(node,event,action,timeout=12000){return new Promise((resolve,reject)=>{
 let timer;const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(Error("Không đọc được video hoặc hết thời gian."));};
 function cleanup(){clearTimeout(timer);node.removeEventListener(event,done);node.removeEventListener("error",fail);}
 node.addEventListener(event,done,{once:true});node.addEventListener("error",fail,{once:true});timer=setTimeout(fail,timeout);try{action();}catch{fail();}
});}
export async function scanVideo(file){
 if(!file?.size||file.size>MAX||!/\.(mp4|webm|mov)$/i.test(file.name))throw Error("Video MP4/WebM/MOV tối đa 8 MiB.");
 const video=document.createElement("video"),url=URL.createObjectURL(file),canvas=document.createElement("canvas");video.muted=true;video.playsInline=true;video.preload="metadata";
 try{
  await waitEvent(video,"loadedmetadata",()=>{video.src=url;});
  if(!Number.isFinite(video.duration)||video.duration<=0||video.duration>60||!video.videoWidth||video.videoWidth*video.videoHeight>16000000)throw Error("Video tối đa 60 giây và 16 triệu pixel.");
  const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
  const ctx=canvas.getContext("2d");
  return await withOcr(async recognize=>{
   const frames=[];
   for(const ratio of [0.1,0.5,0.9]){
    const time=video.duration*ratio;
    await waitEvent(video,"seeked",()=>{video.currentTime=time;});
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    try{const r=await recognize(canvas);frames.push({label:time.toFixed(1)+" giây",...r});}catch{frames.push({label:time.toFixed(1)+" giây",text:"",confidence:null});}
   }
   return frames;
  });
 }finally{video.pause();video.removeAttribute("src");video.load();URL.revokeObjectURL(url);canvas.width=canvas.height=0;}
}
export function mediaReviewPanel({el,assets=[],loadAsset,isCurrent=()=>true}){
 const root=el("section",{class:"workspace-card",id:"v51-media-review"}),out=el("div",{role:"status","aria-live":"polite"});
 const input=el("input",{type:"file",accept:"image/png,image/jpeg,.pdf,.mp4,.webm,.mov","aria-label":"Tệp rà soát OCR cục bộ"});
 const choose=el("select",{"aria-label":"Ảnh đính kèm cần rà soát"},el("option",{value:"",text:"Chọn ảnh từ bản nháp"}),...assets.map((a,i)=>el("option",{value:String(i),text:a.label||"Ảnh "+(i+1)})));
 const mode=el("select",{"aria-label":"Loại bài rà soát media"},el("option",{value:"organic",text:"Bài tự nhiên"}),el("option",{value:"paid",text:"Quảng cáo"}));
 const consent=el("input",{type:"checkbox"}),run=el("button",{type:"button",class:"btn btn-ghost",text:"Rà soát chữ trên ảnh / video",disabled:true});
 let seq=0,busy=false;
 function reset(){seq++;consent.checked=false;out.replaceChildren();sync();}
 function sync(){run.disabled=busy||!consent.checked||(!input.files?.length&&!choose.value);}
 input.addEventListener("change",()=>{choose.value="";reset();});choose.addEventListener("change",()=>{input.value="";reset();});mode.addEventListener("change",reset);consent.addEventListener("change",sync);
 run.addEventListener("click",async()=>{
  if(busy||!consent.checked||!isCurrent())return;
  const generation=++seq;busy=true;sync();out.textContent="Đang đọc chữ cục bộ, không gửi Groq…";
  try{
   const f=input.files?.[0]??await loadAsset(assets[Number(choose.value)]);
   if(!f||f.size>MAX)throw Error("Tệp vượt giới hạn hoặc không truy cập được.");
   let rows;
   if(/\.(mp4|webm|mov)$/i.test(f.name))rows=await scanVideo(f);
   else{const r=/\.pdf$/i.test(f.name)?await extractScanPdf(new Uint8Array(await f.arrayBuffer())):await extractImageOcr(f);rows=[{label:f.name,...r}];}
   if(generation!==seq||!root.isConnected||!isCurrent())return;
   out.replaceChildren(el("p",{class:"note note-WARNING",text:"Chưa xác minh chính sách. OCR có thể đọc thiếu hoặc sai. Video chỉ kiểm tra 3 khung hình, không phân tích âm thanh hay toàn cảnh."}),...rows.map(r=>el("article",{class:"workspace-card"},el("strong",{text:r.label}),el("p",{class:"hint",text:r.confidence==null?"Không đọc được chữ; cần xem thủ công.":"Độ tin cậy OCR: "+Math.round(r.confidence)+"% (không phải độ chính xác nghiệp vụ)."}),fold(el,"Chữ đọc được",el("p",{class:"body",text:r.text||"Chưa đọc được"})),...contextualRisk(r.text,mode.value).map(x=>el("div",{class:x.level==="HIGH"?"alert alert-error":"note note-WARNING"},el("strong",{text:x.label}),el("p",{text:x.excerpt}),el("small",{text:x.fix}))))));
  }catch(e){if(generation===seq&&root.isConnected)out.textContent=e.message;}
  finally{busy=false;consent.checked=false;sync();}
 });
 root.append(fold(el,"Rà soát chữ trên ảnh / video",el("div",{},el("p",{class:"hint",text:"OCR Việt/Anh tại thiết bị. Không lưu hoặc gửi kết quả đi; cần đối chiếu ảnh, logo, QR, âm thanh, quyền sử dụng và nguồn chính thức trước khi duyệt."}),assets.length?choose:null,input,mode,el("label",{class:"ack"},consent," Tôi xác nhận được phép xử lý tệp này cục bộ."),run,out)));
 return root;
}
