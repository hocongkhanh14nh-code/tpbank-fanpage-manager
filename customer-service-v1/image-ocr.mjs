// Local OCR. All executable code and language assets served by this app origin.
// No network upload of images, no persistent text cache, no model/API calls.
const ASSETS=new URL('./ocr-assets/',import.meta.url);
const MAX_BYTES=2*1024*1024,MAX_PIXELS=12000000,MAX_TEXT=200000;
const modes={auto:'3',block:'6',sparse:'11'};
export function validateImageFile(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<12||file.size>MAX_BYTES||!/\.(png|jpe?g|webp)$/i.test(file.name||'')||!['','image/png','image/jpeg','image/webp'].includes(file.type||''))throw Error('Chọn PNG, JPEG hoặc WebP hợp lệ, tối đa 2 MiB.');
 return true;
}
export function analyzeOcr(result){
 const text=String(result?.text??'').trim(),confidence=Math.round(Math.min(100,Math.max(0,Number(result?.confidence)||0)));
 const lines=text.split(/\n/).filter(x=>x.trim()),words=text.split(/\s+/).filter(Boolean);
 const warnings=[];
 if(confidence<85)warnings.push('Độ tin cậy chưa cao: đối chiếu kỹ dấu tiếng Việt, chữ nhỏ và ký tự tương tự.');
 if(/\d|%|lãi suất|biểu phí|kỳ hạn|thời hạn/iu.test(text))warnings.push('Có số hoặc điều kiện tài chính: bắt buộc đối chiếu nguyên văn; không suy diễn bảng hoặc phê duyệt chính sách từ OCR.');
 if(!text)warnings.push('Không nhận diện được chữ.');
 return {confidence,lines:lines.length,words:words.length,blocks:Array.isArray(result?.blocks)?result.blocks.length:0,warnings,lowLines:(result?.lines??[]).filter(x=>Number(x.confidence)<85&&x.text?.trim()).slice(0,30)};
}
let loadPromise;
function loadEngine(){
 if(globalThis.Tesseract?.createWorker)return Promise.resolve(globalThis.Tesseract);
 if(!loadPromise)loadPromise=new Promise((resolve,reject)=>{
  if(ASSETS.origin!==location.origin){reject(Error('Nguồn bộ nhận diện không hợp lệ.'));return;}
  const s=document.createElement('script');s.src=new URL('tesseract.min.js',ASSETS).href;s.async=true;
  s.onload=()=>globalThis.Tesseract?.createWorker?resolve(globalThis.Tesseract):reject(Error('Không nạp được OCR.'));
  s.onerror=()=>{s.remove();reject(Error('Bộ OCR chưa được cài đặt trên bản triển khai này.'));};document.head.append(s);
 }).catch(e=>{loadPromise=null;throw e;});
 return loadPromise;
}
async function decode(file){
 const b=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const png=b.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v),jpeg=b[0]===255&&b[1]===216&&b[2]===255,webp=String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 const ext=file.name.toLowerCase().split('.').pop();
 if(!(ext==='png'?png:ext==='webp'?webp:jpeg))throw Error('Nội dung ảnh không khớp định dạng.');
 const url=URL.createObjectURL(file);
 try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Ảnh bị lỗi hoặc không giải mã được.'));img.src=url;});
 if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>MAX_PIXELS)throw Error('Ảnh vượt giới hạn 12 triệu điểm ảnh. Hãy chọn ảnh nhỏ hơn.');
 // Preserve original image bytes separately; only OCR input is decoded to a local canvas.
 const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Trình duyệt chưa hỗ trợ xử lý ảnh.');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);
 return canvas;
 }finally{URL.revokeObjectURL(url);}
}
export async function recognizeImage(file,{layout='auto',signal,onProgress=()=>{}}={}){
 validateImageFile(file);if(!Object.hasOwn(modes,layout))throw Error('Bố cục OCR không hợp lệ.');
 let worker=null,canvas=null,finished=false,timer,abort;
 const stop=()=>{finished=true;if(worker)void worker.terminate().catch(()=>{});};
 const canceled=new Promise((_,reject)=>{abort=()=>{stop();reject(Error('Đã hủy nhận diện.'));};if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{stop();reject(Error('Nhận diện quá thời gian. Hãy chọn ảnh rõ hơn hoặc chia nhỏ.'));},120000);});
 const job=(async()=>{
  canvas=await decode(file);if(finished)throw Error('Đã dừng nhận diện.');
  const engine=await loadEngine();if(finished)throw Error('Đã dừng nhận diện.');
  worker=await engine.createWorker('vie+eng',1,{workerPath:new URL('worker.min.js',ASSETS).href,corePath:new URL('core/',ASSETS).href,langPath:new URL('lang/',ASSETS).href.replace(/\/$/,''),workerBlobURL:false,cacheMethod:'none',gzip:true,logger:m=>{if(finished)return;const p=Math.max(0,Math.min(1,Number(m.progress)||0));onProgress({percent:Math.round(m.status==='recognizing text'?45+55*p:Math.min(44,10+35*p)),label:m.status==='recognizing text'?'Đang nhận diện chữ…':'Đang khởi tạo bộ OCR…'});}});
  if(finished){await worker.terminate();throw Error('Đã dừng nhận diện.');}
  await worker.setParameters({tessedit_pageseg_mode:modes[layout],preserve_interword_spaces:'1'});
  const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
  const text=String(data.text??'').normalize('NFC').trim();
  if(!text||text.length>MAX_TEXT||new TextEncoder().encode(text).length>MAX_TEXT)throw Error('Không tìm thấy chữ hoặc văn bản vượt 200 KB.');
  const blocks=Array.isArray(data.blocks)?data.blocks:[],lines=[];
  for(const b of blocks)for(const p of b.paragraphs??[])for(const l of p.lines??[])lines.push({text:String(l.text??'').trim(),confidence:Number(l.confidence)||0});
  return {text,confidence:data.confidence,blocks,lines};
 })();
 try{return await Promise.race([job,canceled]);}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);stop();if(canvas){canvas.width=0;canvas.height=0;}}
}
