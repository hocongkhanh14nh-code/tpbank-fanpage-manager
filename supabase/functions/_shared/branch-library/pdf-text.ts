import {pageGeometry} from './pdf-layout.mjs';

async function digest(bytes:Uint8Array<ArrayBuffer>){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}

export async function pdfText(b64:string,withLayout=false){
 if(typeof b64!=="string"||b64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error("INVALID");
 let bytes:Uint8Array<ArrayBuffer>;try{bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{throw Error("INVALID");}
 if(bytes.byteLength>2097152||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("INVALID");
 const original=await digest(bytes);
 let pdf;try{
 const {getDocumentProxy,extractText}=await import("npm:unpdf@1.6.2");
 pdf=await getDocumentProxy(bytes,{isEvalSupported:false,disableFontFace:true,useSystemFonts:false,useWorkerFetch:false,stopAtErrors:true,maxImageSize:1000000});
 if(pdf.numPages<1||pdf.numPages>30)throw Error("LIMIT");
 const result=await extractText(pdf,{mergePages:false});
 if(!Array.isArray(result.text)||result.text.some(x=>typeof x!=="string"||!x.trim()))throw Error("EXTRACTION");
 const content=result.text.map((x,i)=>"[Trang "+(i+1)+"]\n"+x).join("\n\n");
 const pages=[];
 if(withLayout){
  if(pdf.numPages>10)throw Error("LIMIT");
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i);
   try{const text=await page.getTextContent();pages.push(pageGeometry(text.items,page.getViewport({scale:1}),i));}finally{page.cleanup();}
  }
  if(JSON.stringify(pages).length>900000)throw Error("LIMIT");
 }
 return {content,original,pages};
 }catch(e){
  if(e instanceof Error&&["LIMIT","LAYOUT","EXTRACTION"].includes(e.message))throw e;
  throw Error("EXTRACTION");
 }finally{if(pdf)await pdf.destroy().catch(()=>{});}
}
