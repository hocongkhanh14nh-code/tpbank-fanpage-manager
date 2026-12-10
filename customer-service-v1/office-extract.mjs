// Local, bounded OOXML extraction. Never executes macros, formulas, links or embedded objects.
// The KB stores extracted text only, not original document bytes.
const MAX_FILE=8*1024*1024,MAX_XML=8*1024*1024,MAX_TOTAL=32*1024*1024,MAX_TEXT=200000;
const utf8=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
const encoder=new TextEncoder();
const bad=(why)=>{throw Error(why);};
function crc32(bytes){let crc=0xffffffff;for(const n of bytes){crc^=n;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function zipDirectory(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),len=bytes.length;
 const u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
 if(len<22||u32(0)!==0x04034b50)bad("Tệp Office không phải gói ZIP OOXML hợp lệ.");
 let end=-1;for(let o=len-22;o>=Math.max(0,len-65557);o--)if(u32(o)===0x06054b50&&o+22+u16(o+20)===len){end=o;break;}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))bad("ZIP chia phần hoặc lỗi định dạng.");
 const n=u16(end+10),size=u32(end+12),start=u32(end+16);
 if(n<1||n>2000||size===0xffffffff||start===0xffffffff||start+size!==end)bad("ZIP quá phức tạp hoặc ZIP64 không được hỗ trợ.");
 let off=start,total=0;const entries=new Map();
 for(let i=0;i<n;i++){
  if(off+46>end||u32(off)!==0x02014b50)bad("Bảng ZIP lỗi.");
  const flags=u16(off+8),method=u16(off+10),crc=u32(off+16),csize=u32(off+20),usize=u32(off+24),nl=u16(off+28),xl=u16(off+30),cl=u16(off+32),local=u32(off+42);
  if(off+46+nl+xl+cl>end||!nl||(flags&1)||![0,8].includes(method)||u16(off+34)||usize===0xffffffff||csize===0xffffffff||local===0xffffffff)bad("ZIP mã hóa hoặc cấu trúc không hỗ trợ.");
  const name=utf8.decode(bytes.subarray(off+46,off+46+nl));
  if(name.startsWith("/")||name.includes("\\")||name.split("/").some(x=>x===".."||x===".")||/[\u0000-\u001f]/.test(name)||entries.has(name))bad("Tên mục ZIP không an toàn hoặc trùng lặp.");
  if(/(?:vbaProject\.bin|\/activeX\/|\/embeddings\/|\/externalLinks\/)/i.test(name))bad("Tệp chứa macro, đối tượng nhúng hoặc liên kết dữ liệu ngoài.");
  total+=usize;if(total>MAX_TOTAL||usize>MAX_XML||(csize===0&&usize!==0))bad("Tệp giải nén vượt giới hạn an toàn.");
  if(local+30>start||u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method)bad("Header ZIP không nhất quán.");
  const lnl=u16(local+26),lxl=u16(local+28),data=local+30+lnl+lxl;
  if(data+csize>start||utf8.decode(bytes.subarray(local+30,local+30+lnl))!==name)bad("Mục ZIP bị hỏng.");
  entries.set(name,{method,crc,csize,usize,data});
  off+=46+nl+xl+cl;
 }
 if(off!==end||!entries.has("[Content_Types].xml"))bad("Không nhận dạng được tài liệu OOXML.");
 async function read(name){
  const e=entries.get(name);if(!e)bad("Thiếu thành phần "+name);
  let out;
  if(e.method===0)out=bytes.slice(e.data,e.data+e.csize);
  else{
   if(typeof DecompressionStream==="undefined")bad("Trình duyệt chưa hỗ trợ giải nén Office. Dùng Chrome/Safari mới hoặc TXT/CSV.");
   let stream;try{stream=new Blob([bytes.subarray(e.data,e.data+e.csize)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));}catch{bad("Trình duyệt chưa hỗ trợ giải nén Office.");}
   const reader=stream.getReader(),chunks=[];let count=0;
   try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>e.usize||count>MAX_XML){await reader.cancel();bad("ZIP vượt kích thước khai báo.");}chunks.push(value);}}finally{reader.releaseLock();}
   out=new Uint8Array(count);let pos=0;for(const chunk of chunks){out.set(chunk,pos);pos+=chunk.length;}
  }
  if(out.length!==e.usize||crc32(out)!==e.crc)bad("CRC hoặc kích thước ZIP không khớp.");
  const xml=utf8.decode(out);if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml))bad("XML DTD/ENTITY không được phép.");
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagName("parsererror").length||doc.documentElement.localName==="parsererror")bad("XML Office không hợp lệ.");
  return doc;
 }
 return {entries,read};
}
const W="http://schemas.openxmlformats.org/wordprocessingml/2006/main",S="http://schemas.openxmlformats.org/spreadsheetml/2006/main",R="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P="http://schemas.openxmlformats.org/package/2006/relationships";
const all=(n,ns,tag)=>Array.from(n.getElementsByTagNameNS(ns,tag));
const own=(n,ns,tag)=>Array.from(n.children).filter(x=>x.namespaceURI===ns&&x.localName===tag);
function textRuns(n,ns){return all(n,ns,"t").map(x=>x.textContent).join("");}
function finish(lines){const content=lines.filter(Boolean).join("\n").trim();if(!content)bad("Không trích xuất được văn bản. Tệp scan/ảnh cần OCR riêng.");if(encoder.encode(content).length>MAX_TEXT)bad("Văn bản trích xuất vượt 200 KB. Hãy chia tài liệu.");return content;}
async function word(zip){
 const names=["word/document.xml",...Array.from(zip.entries.keys()).filter(x=>/^word\/(?:header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(x)).sort()];
 const lines=[];
 for(const name of names){const d=await zip.read(name);if(d.documentElement.namespaceURI!==W)bad("Kiểu Word OOXML không hỗ trợ.");if(name!==names[0])lines.push("["+name+"]");
  for(const para of all(d,W,"p")){
   // Preserve paragraph and cell order; table rows have explicit cell markers.
   const pieces=[];
   for(const el of Array.from(para.getElementsByTagNameNS(W,"*"))){
    if(el.localName==="t")pieces.push(el.textContent);
    else if(el.localName==="tab")pieces.push("\t");else if(el.localName==="br")pieces.push("\n");
   }
   const t=pieces.join("").trim();if(t){const loc=[];for(let n=para.parentNode;n&&n!==d;n=n.parentNode){if(n.namespaceURI!==W||!["tc","tr","tbl"].includes(n.localName))continue;const peers=Array.from(n.parentNode?.children||[]).filter(x=>x.namespaceURI===W&&x.localName===n.localName);let marker=n.localName+":"+(peers.indexOf(n)+1);if(n.localName==="tc"){const prop=own(n,W,"tcPr")[0];for(const key of ["gridSpan","vMerge"]){const child=prop&&own(prop,W,key)[0];if(child)marker+=" "+key+"="+(child.getAttributeNS(W,"val")||"continue");}}loc.unshift(marker);}lines.push((loc.length?"["+loc.join("/") +"] ":"")+t);}
  }
 }
 return finish(lines);
}
function targetPath(target){if(typeof target!=="string"||!target||target.includes("\\")||target.includes("..")||target.includes(":")||target.includes("?")||target.includes("#"))bad("Đường dẫn worksheet không an toàn.");return target.startsWith("/")?target.slice(1):"xl/"+target;}
async function excel(zip){
 const book=await zip.read("xl/workbook.xml"),rels=await zip.read("xl/_rels/workbook.xml.rels");
 if(book.documentElement.namespaceURI!==S||rels.documentElement.namespaceURI!==P)bad("Kiểu Excel OOXML không hỗ trợ.");
 const byId=new Map();for(const r of all(rels,P,"Relationship")){
  if(r.getAttribute("TargetMode")==="External")bad("Workbook chứa quan hệ dữ liệu ngoài.");
  if(r.getAttribute("Type").endsWith("/worksheet"))byId.set(r.getAttribute("Id"),targetPath(r.getAttribute("Target")));
 }
 let shared=[];if(zip.entries.has("xl/sharedStrings.xml")){const d=await zip.read("xl/sharedStrings.xml");shared=all(d,S,"si").map(x=>textRuns(x,S));}
 const lines=[];let cellCount=0;const formats=new Map(),xf=[];if(zip.entries.has("xl/styles.xml")){const st=await zip.read("xl/styles.xml");for(const n of all(st,S,"numFmt"))formats.set(n.getAttribute("numFmtId"),n.getAttribute("formatCode"));const cells=all(st,S,"cellXfs")[0];if(cells)for(const x of own(cells,S,"xf"))xf.push(x.getAttribute("numFmtId")||"0");}
 for(const sh of all(book,S,"sheet")){
  const name=sh.getAttribute("name")||"Sheet",state=sh.getAttribute("state")||"visible",path=byId.get(sh.getAttributeNS(R,"id"));
  if(!path||!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(path))bad("Không tìm thấy worksheet hợp lệ.");
  const d=await zip.read(path);if(d.documentElement.namespaceURI!==S)bad("Worksheet không hợp lệ.");lines.push("[Sheet: "+name+(state!=="visible"?" | "+state:"")+"]");
  for(const row of all(d,S,"row")){
   const cells=[];
   for(const c of own(row,S,"c")){
    if(++cellCount>20000)bad("Bảng vượt giới hạn 20.000 ô.");
    const type=c.getAttribute("t"),ref=c.getAttribute("r")||"?",value=own(c,S,"v")[0]?.textContent??"",formula=own(c,S,"f").length>0;
    let val=value;
    if(type==="s"){const i=Number(value);if(!/^\d+$/.test(value)||!Number.isInteger(i)||i>=shared.length)bad("Chỉ số shared string không hợp lệ.");val=shared[i];}
    else if(type==="inlineStr")val=textRuns(c,S);
    else if(type==="b")val=value==="1"?"TRUE":value==="0"?"FALSE":value;
    else if(type==="e")val="[Lỗi ô: "+value+"]";
    if(formula)val=value?"[Giá trị lưu sẵn của công thức] "+val:"[Công thức chưa có giá trị lưu sẵn]";
    if(val){const style=c.getAttribute("s")||"0",fmt=xf[Number(style)]||"0",code=formats.get(fmt);cells.push(ref+": "+val+(fmt!=="0"?" [numFmtId="+fmt+(code?" "+code:"")+"]":""));}
   }
   if(cells.length)lines.push(cells.join(" | "));
  }
  for(const merge of all(d,S,"mergeCell"))lines.push("[Merged cells: "+merge.getAttribute("ref")+"]");
 }
 return finish(lines);
}
export async function extractKbText(file){
 const ext=String(file?.name??"").toLowerCase().split(".").pop();
 if(!["txt","csv","docx","xlsx"].includes(ext)||!file.size||file.size>MAX_FILE)bad("Chỉ hỗ trợ TXT, CSV, DOCX, XLSX tối đa 8 MiB; PDF/ảnh và định dạng Office cũ chưa hỗ trợ.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(ext==="txt"||ext==="csv"){if(bytes.length>MAX_TEXT)bad("TXT/CSV tối đa 200 KB.");return utf8.decode(bytes);}
 const zip=zipDirectory(bytes);
 if(ext==="docx")return word(zip);
 return excel(zip);
}
