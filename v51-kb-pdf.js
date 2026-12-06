// Local text extraction only. Never execute PDF JavaScript, render forms, follow links, or upload the PDF.
export async function extractPdfText(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>8*1024*1024||new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")throw Error("Tệp PDF không hợp lệ hoặc vượt 8 MiB.");
 let lib;try{lib=await import("./vendor/v51-pdf/pdf.mjs");}catch{throw Error("Bộ đọc PDF cục bộ chưa sẵn sàng. Không tải tài liệu lên.");}
 const base=new URL("./vendor/v51-pdf/",import.meta.url);
 lib.GlobalWorkerOptions.workerSrc=new URL("pdf.worker.mjs",base).href;
 const task=lib.getDocument({data:bytes,stopAtErrors:true,isEvalSupported:false,useWasm:false,disableFontFace:true,useSystemFonts:false,cMapUrl:new URL("cmaps/",base).href,cMapPacked:true,standardFontDataUrl:new URL("standard_fonts/",base).href,wasmUrl:new URL("wasm/",base).href,enableXfa:false});
 let timer,doc;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{void task.destroy().catch(()=>{});reject(Error("Đọc PDF quá thời gian cho phép."));},30000);});
 const read=async()=>{
  doc=await task.promise;
  if(doc.numPages<1||doc.numPages>50)throw Error("PDF tối đa 50 trang trong một lượt.");
  const pages=[];let size=0;
  for(let n=1;n<=doc.numPages;n++){
   const page=await doc.getPage(n);
   try{
    const content=await page.getTextContent();
    let text="";
    for(const x of content.items){if(typeof x.str==="string")text+=x.str+(x.hasEOL?"\n":" ");if(text.length>200000)throw Error("Văn bản PDF vượt 200 KB.");}
    text=text.trim();
    if(!text||!/\p{L}|\p{N}/u.test(text)||text.includes("\ufffd"))throw Error("Trang "+n+" không có lớp chữ đọc được hoặc mã hóa lỗi; cần OCR/kiểm tra thủ công. Không nhập một phần tài liệu.");
    const part="[Trang "+n+"]\n"+text;size+=new TextEncoder().encode(part+"\n").length;
    if(size>200000)throw Error("Văn bản PDF vượt 200 KB. Hãy chia tài liệu.");
    pages.push(part);
   }finally{page.cleanup();}
  }
  return pages.join("\n\n");
 };
 try{return await Promise.race([read(),timeout]);}
 catch(e){if(e?.name==="PasswordException")throw Error("PDF có mật khẩu; không nhập tài liệu mã hóa.");throw e;}
 finally{clearTimeout(timer);try{await task.destroy();}catch{}}
}
