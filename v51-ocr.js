// Local OCR: never sends document bytes, canvas or text to a third party.
const BASE=new URL("./vendor/v51-ocr/",import.meta.url);
const MAX=8*1024*1024,PIXELS=8000000;
let loader=null;
function load(){
 if(globalThis.Tesseract?.createWorker)return Promise.resolve(globalThis.Tesseract);
 if(loader)return loader;
 loader=new Promise((resolve,reject)=>{
  const s=document.createElement("script");s.src=new URL("tesseract.min.js",BASE).href;
  s.onload=()=>globalThis.Tesseract?.createWorker?resolve(globalThis.Tesseract):reject(Error("OCR không sẵn sàng."));
  s.onerror=()=>reject(Error("Không tải được bộ OCR cục bộ."));
  document.head.append(s);
 }).catch(e=>{loader=null;throw e;});
 return loader;
}
function limit(p,ms,onTimeout){
 let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>{onTimeout?.();reject(Error("OCR quá thời gian cho phép."));},ms);})]).finally(()=>clearTimeout(timer));
}
export async function withOcr(task){
 const lib=await load();let worker,abandoned=false;
 const creation=lib.createWorker(["vie","eng"],1,{workerPath:new URL("worker.min.js",BASE).href,corePath:new URL("core/",BASE).href,langPath:new URL("lang/",BASE).href,workerBlobURL:false,cacheMethod:"none",gzip:true,errorHandler:()=>{}});
 creation.then(w=>{if(abandoned)void w.terminate().catch(()=>{});},()=>{});
 try{
  worker=await limit(creation,45000,()=>{abandoned=true;});
  const recognize=async(canvas)=>{
   if(!canvas.width||!canvas.height||canvas.width*canvas.height>PIXELS)throw Error("Ảnh vượt giới hạn OCR.");
   const {data}=await limit(worker.recognize(canvas),45000,()=>void worker.terminate().catch(()=>{}));
   const value=String(data?.text||"").trim(),confidence=Number(data?.confidence);
   if(!value||!/\p{L}|\p{N}/u.test(value)||!Number.isFinite(confidence)||confidence<65||value.includes("\ufffd"))throw Error("OCR không đọc được chữ đáng tin cậy; cần bản rõ hơn hoặc kiểm tra thủ công.");
   if(new TextEncoder().encode(value).length>200000)throw Error("Văn bản OCR vượt giới hạn.");
   return {text:value,confidence};
  };
  return await task(recognize);
 }finally{abandoned=true;if(worker)try{await worker.terminate();}catch{}}
}
function dimensions(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length>=24&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[12]===73&&bytes[13]===72&&bytes[14]===68&&bytes[15]===82)return [v.getUint32(16),v.getUint32(20)];
 if(bytes[0]===255&&bytes[1]===216){
  let p=2;while(p+4<bytes.length){if(bytes[p++]!==255)break;while(bytes[p]===255)p++;const marker=bytes[p++];if(marker===218||marker===217)break;if(marker===1||marker>=208&&marker<=215)continue;const len=v.getUint16(p);if(len<2||p+len>bytes.length)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&len>=7)return [v.getUint16(p+5),v.getUint16(p+3)];p+=len;}
 }
 throw Error("Chỉ hỗ trợ ảnh PNG/JPEG hợp lệ.");
}
export async function extractImageOcr(file){
 if(!file?.size||file.size>MAX)throw Error("Ảnh tối đa 8 MiB.");
 const bytes=new Uint8Array(await file.arrayBuffer()),[w,h]=dimensions(bytes);
 if(!w||!h||w*h>16000000||Math.max(w,h)>6000)throw Error("Ảnh quá lớn; cần giảm kích thước trước khi OCR.");
 const blob=new Blob([bytes],{type:bytes[0]===137?"image/png":"image/jpeg"}),url=URL.createObjectURL(blob),img=new Image(),canvas=document.createElement("canvas");
 try{
  img.src=url;await limit(img.decode(),15000);
  const scale=Math.min(1,Math.sqrt(PIXELS/(img.naturalWidth*img.naturalHeight)),2400/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return await withOcr(recognize=>recognize(canvas));
 }finally{canvas.width=canvas.height=0;img.src="";URL.revokeObjectURL(url);}
}
export async function extractScanPdf(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length>MAX||new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")throw Error("PDF không hợp lệ.");
 const lib=await import("./vendor/v51-pdf/pdf.mjs"),base=new URL("./vendor/v51-pdf/",import.meta.url);
 lib.GlobalWorkerOptions.workerSrc=new URL("pdf.worker.mjs",base).href;
 const task=lib.getDocument({data:bytes,stopAtErrors:true,isEvalSupported:false,useWasm:false,disableFontFace:true,useSystemFonts:false,cMapUrl:new URL("cmaps/",base).href,cMapPacked:true,standardFontDataUrl:new URL("standard_fonts/",base).href,enableXfa:false});
 try{
  const doc=await limit(task.promise,30000,()=>void task.destroy().catch(()=>{}));
  if(doc.numPages<1||doc.numPages>5)throw Error("OCR PDF tối đa 5 trang/lượt. Chia tệp để không bỏ sót trang.");
  return await withOcr(async recognize=>{
   const pages=[];let min=100;
   for(let i=1;i<=doc.numPages;i++){
    const page=await doc.getPage(i),canvas=document.createElement("canvas");
    try{
     const vp=page.getViewport({scale:1}),scale=Math.min(2.5,2400/Math.max(vp.width,vp.height),Math.sqrt(PIXELS/(vp.width*vp.height))),view=page.getViewport({scale});
     canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
     const render=page.render({canvas,canvasContext:canvas.getContext("2d"),viewport:view,annotationMode:0});
     await limit(render.promise,20000,()=>render.cancel());
     const r=await recognize(canvas);min=Math.min(min,r.confidence);pages.push("[Trang "+i+"]\n"+r.text);
    }finally{canvas.width=canvas.height=0;page.cleanup();}
   }
   const text=pages.join("\n\n");if(new TextEncoder().encode(text).length>200000)throw Error("Văn bản OCR quá lớn.");
   return {text,confidence:min};
  });
 }finally{try{await task.destroy();}catch{}}
}
