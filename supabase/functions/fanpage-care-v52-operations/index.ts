import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";
import {pageGeometry,requiresStructuredReview,sourceHashMatches,cellEvidence} from "./pdf-layout.mjs";
import {PRODUCTS,POLICIES,safeText,validDay,officialUrl,recommendRbo,salesSuggestions,evidence} from "./operations-policy.mjs";
const ORIGIN=new Set(["https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app"]),url=Deno.env.get("SUPABASE_URL")||"",dbUrl=Deno.env.get("SUPABASE_DB_URL")||"";
const key=Deno.env.get("SUPABASE_ANON_KEY")||(()=>{try{return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";}catch{return "";}})();
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,hex=/^[a-f0-9]{64}$/;
const MAX_BODY=2900000,MAX_TEXT=200000,enc=new TextEncoder();
const day=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
let db:ReturnType<typeof postgres>|undefined;
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
const requireId=(v:any)=>{if(typeof v!=="string"||!uuid.test(v))throw Error("INVALID");return v;};
const fail=(code:string)=>{throw Error(code);};
async function bodyOf(req:Request){const reader=req.body?.getReader();if(!reader)throw Error("INVALID");let size=0;const chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY)throw Error("LIMIT");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}const bytes=new Uint8Array(size);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length;}try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{throw Error("INVALID");}}
async function pdfText(b64:string,withLayout=false){
 if(typeof b64!=="string"||b64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error("INVALID");
 let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));}catch{throw Error("INVALID");}
 if(bytes.byteLength>2097152||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("INVALID");
 const original=await hash(bytes);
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
 }finally{if(pdf)await pdf.destroy().catch(()=>{});}
}
const OFFICIAL_PDF="https://tpb.vn/wps/wcm/connect/56b36cb3-596d-4fd8-b477-7480b0e42023/BieuLaiSuat_upwweb_14h%2B-%2B19.10.2026.pdf?CVID=p-Nk-.A&CVID=pRTihT0&CVID=pVIBjqg&CVID=pVdozUo&CVID=q2ggRJo&CVID=q6MOwA5&CVID=q7zMEl7&MOD=AJPERES";
async function officialPdf(withLayout=false){
 const r=await fetch(OFFICIAL_PDF,{redirect:"error",headers:{Accept:"application/pdf"},signal:AbortSignal.timeout(12000)});
 if(!r.ok||!r.body||!/^application\/pdf\b/i.test(r.headers.get("content-type")||""))throw Error("SOURCE");
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>2097152)throw Error("LIMIT");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(n);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 let raw="";for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
 const extracted=await pdfText(btoa(raw),withLayout);
 const normalized=extracted.content.normalize("NFC").replace(/\s+/g," ");
 if(!/lãi suất huy động tiền gửi/i.test(normalized)||!/khách hàng cá nhân/i.test(normalized)||!/16\s*\/\s*11\s*\/\s*2026/.test(normalized))throw Error("SOURCE");
 return {...extracted,bytes};
}
const errors:Record<string,[number,string]>={LAYOUT:[422,"Không thể bảo toàn tọa độ PDF. Cần đối chiếu bản gốc."],SOURCE_CHANGED:[409,"PDF hiện tại khác mã băm bản đã lưu. Không dùng để phê duyệt."],STRUCTURED_REQUIRED:[409,"Khóa duyệt chính sách PDF: chưa có ánh xạ ô và xác nhận hiệu lực nguồn."],SOURCE:[422,"Nguồn PDF không khớp nội dung hoặc ngày áp dụng dự kiến; cần đối chiếu lại."],INVALID:[400,"Dữ liệu hoặc xác nhận không hợp lệ."],FORBIDDEN:[403,"Không đủ quyền."],LOCKED:[409,"Trạng thái đã thay đổi hoặc không đủ điều kiện."],LIMIT:[413,"Vượt giới hạn xử lý Preview."],EXTRACTION:[422,"Không trích xuất đầy đủ được văn bản PDF; tệp scan cần OCR và đối chiếu riêng."],DUPLICATE:[409,"Đã có bản ghi cùng nguồn."],MISSING:[404,"Không tìm thấy bản ghi đủ điều kiện."]};
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin")||"",cors={"Access-Control-Allow-Origin":ORIGIN.has(origin)?origin:"null","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Vary":"Origin"};
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
 if(!ORIGIN.has(origin))return reply(403,{error:"Chỉ hỗ trợ Preview cô lập đã cấp phép."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 const authorization=req.headers.get("authorization")||"";
 if(!/^Bearer\s+\S+$/i.test(authorization)||!url||!key||!dbUrl)return reply(401,{error:"Cần đăng nhập."});
 try{
  const a=await fetch(url+"/auth/v1/user",{headers:{apikey:key,authorization},signal:AbortSignal.timeout(7500)});
  if(!a.ok)return reply(401,{error:"Phiên không hợp lệ."});const user=await a.json(),uid=requireId(user.id);
  db??=postgres(dbUrl,{ssl:"require",max:1,prepare:false,connect_timeout:8,idle_timeout:10});
  const [member]=await db`select role,is_active from fanpage.members where user_id=${uid}::uuid`;
  if(!member?.is_active)throw Error("FORBIDDEN");
  const b=await bodyOf(req);
  if(!b||typeof b.action!=="string")throw Error("INVALID");
  const allowed:Record<string,string[]>={overview:[],doc_get:["id"],image_get:["id"],doc_layout:["id"],doc_cell_save:["id","original_sha","page","selection","confirm"],doc_cell_list:["id"],evidence:["query"],policy_lookup:["category"],lead_sources:[],doc_official:["valid_until","confirm"],doc_archive:["id","confirm"],doc_upload:["name","format","source_url","category","valid_from","valid_until","content","original_sha","pdf_base64","image_base64","confirm"],doc_review:["id","op","text_sha","confirm"],policy_create:["document_id","exact_text","scope","valid_from","valid_until","confirm"],policy_review:["id","content_hash","op","confirm"],roster_save:["staff_code","specialty","capacity","available","confirm"],roster_batch:["rows","confirm"],rbo_members:[],rbo_my_queue:[],rbo_accept:["id","confirm"],rbo_finish:["id","confirm"],lead_create:["source_id","product","priority","handoff_verified","confirm"],lead_assign:["id","rbo_id","follow_up_at","confirm"],lead_close:["id","confirm"],report_refresh:["confirm"],proposal_reject:["id","confirm"]};
  if(["roster_save","roster_batch","rbo_members","rbo_my_queue","rbo_accept","rbo_finish","lead_assign","lead_create"].includes(b.action))throw Error("LOCKED");
  if(!Object.hasOwn(allowed,b.action)||Object.keys(b).some(k=>k!=="action"&&!allowed[b.action].includes(k)))throw Error("INVALID");
  const staffAction=["rbo_my_queue","rbo_accept","rbo_finish"].includes(b.action);
  const read=["overview","doc_get","image_get","doc_layout","doc_cell_list","evidence","policy_lookup","lead_sources","rbo_members","rbo_my_queue"].includes(b.action);
  if(!staffAction&&!["owner","admin"].includes(member.role))throw Error("FORBIDDEN");
  if(!read&&(b.confirm!==true||(!staffAction&&member.role!=="owner")))throw Error("FORBIDDEN");
  let layoutResult:any=null;
  if(["doc_layout","doc_cell_save"].includes(b.action)){
   const [doc]=await db`select id,format,source_url,original_sha,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid`;
   const [guard]=await db`select live_enabled from fanpage_care_v52_preview.controls where id`;
   if(!doc||doc.format!=="pdf"||doc.source_url!==OFFICIAL_PDF||!["pending","approved"].includes(doc.status)||guard?.live_enabled!==false)throw Error("LOCKED");
   const source=await officialPdf(true);
   if(!sourceHashMatches(doc.original_sha,source.original))throw Error("SOURCE_CHANGED");
   layoutResult={id:doc.id,original_sha:source.original,pages:source.pages,source_date_conflict:true,review_only:true,external_ai_calls:0};
   if(b.action==="doc_cell_save"){
    if(!sourceHashMatches(b.original_sha,source.original)||!Number.isInteger(b.page))throw Error("SOURCE_CHANGED");
    const page=source.pages.find(p=>p.page===b.page),selected=cellEvidence(page,b.selection);
    if(!selected)throw Error("INVALID");
    layoutResult={id:doc.id,original_sha:source.original,page_no:b.page,evidence:selected,evidence_hash:await hash(enc.encode(JSON.stringify(selected)))};
   }
  }
  let archiveCandidate:any=null;
  if(b.action==="doc_archive"){
   const [doc]=await db`select id,source_url,original_sha,format,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid`;
   const [guard]=await db`select live_enabled from fanpage_care_v52_preview.controls where id`;
   if(!doc||doc.format!=="pdf"||doc.source_url!==OFFICIAL_PDF||!["pending","approved"].includes(doc.status)||guard?.live_enabled!==false)throw Error("LOCKED");
   const [old]=await db`select original_sha from fanpage_care_v52_preview.public_pdf_archive where original_sha=${doc.original_sha}`;
   if(old)archiveCandidate={original:doc.original_sha,bytes:null};
   else{
    const source=await officialPdf();
    if(!sourceHashMatches(doc.original_sha,source.original))throw Error("SOURCE_CHANGED");
    archiveCandidate=source;
   }
  }
  if(b.action==="doc_official"){
   const limit=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
   if(!validDay(b.valid_until)||b.valid_until<day()||b.valid_until>limit)throw Error("INVALID");
   // Fixed source, not a caller supplied URL. Preserve normal document review and actor audit.
   const [guard]=await db`select live_enabled from fanpage_care_v52_preview.controls where id`;
   if(guard?.live_enabled!==false)throw Error("LOCKED");
   const result=await officialPdf();
   b.action="doc_upload";b.name="Biểu lãi suất tiền gửi KHCN - nguồn 16-11-2026";b.format="pdf";b.source_url=OFFICIAL_PDF;b.category="deposit_rate";b.valid_from="2026-11-16";
   b.official_extracted=result;
  }
  // Only attested public uploads; no internal or customer files, no external AI.
  let extracted:any=null;
  if(b.action==="doc_upload"){
   if(!safeText(b.name,160)||!officialUrl(b.source_url)||!["docx","xlsx","pdf","txt","csv","png","jpg","jpeg","webp"].includes(b.format)||!["product","faq","service",...POLICIES].includes(b.category)||!validDay(b.valid_from)||!validDay(b.valid_until)||b.valid_from>b.valid_until||b.valid_until<day())throw Error("INVALID");
   if(["png","jpg","jpeg","webp"].includes(b.format)){
    if(!["product","faq","service"].includes(b.category)||typeof b.image_base64!=="string"||b.image_base64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.image_base64)||!safeText(b.content))throw Error("INVALID");
    let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(b.image_base64),(x)=>x.charCodeAt(0));}catch{throw Error("INVALID");}
    if(bytes.length<12||bytes.length>2097152)throw Error("LIMIT");
    const isPng=bytes.slice(0,8).every((v,j)=>v===[137,80,78,71,13,10,26,10][j]);
    const isJpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
    const isWebp=String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP";
    if(!(b.format==="png"?isPng:b.format==="webp"?isWebp:isJpeg))throw Error("INVALID");
    const original=await hash(bytes);if(original!==b.original_sha)throw Error("SOURCE_CHANGED");
    extracted={content:b.content,original,bytes,image:true};
   }else if(b.format==="pdf")extracted=b.official_extracted??await pdfText(b.pdf_base64);
   else{if(typeof b.original_sha!=="string"||!hex.test(b.original_sha))throw Error("INVALID");extracted={content:b.content,original:b.original_sha};}
   if(!safeText(extracted.content)||enc.encode(extracted.content).length>MAX_TEXT)throw Error("EXTRACTION");extracted.textHash=await hash(enc.encode(extracted.content));
  }
  const result=await db.begin(async(tx)=>{
   const [actor]=await tx`select role,is_active from fanpage.members where user_id=${uid}::uuid for share`;
   if(!actor?.is_active||(!staffAction&&(!["owner","admin"].includes(actor.role)||(!read&&actor.role!=="owner"))))throw Error("FORBIDDEN");
   const [c]=await tx`select live_enabled,cross_sell,learning,verify_online,cap_vnd from fanpage_care_v52_preview.controls where id for update`;
   if(!c||c.live_enabled!==false)throw Error("LOCKED");
   const audit=async(action:string,id:string|null,reason:string)=>{await tx`insert into fanpage_care_v52_preview.audit(action,actor,entity,reason_code) values(${action},${uid}::uuid,${id}::uuid,${reason})`;};
   const roster=async()=>await tx`select r.*,exists(select 1 from fanpage.members m where m.user_id=r.member_user_id and m.is_active) as member_active, (select count(*)::int from fanpage_care_v52_preview.lead_reviews l join fanpage_care_v52_preview.synthetic_leads s on s.id=l.source_lead_id and s.consent_status='consented' and s.status not in ('closed','not_interested','converted') where l.assigned_rbo=r.id and l.state in ('assigned','accepted')) as load from fanpage_care_v52_preview.rbo_roster r order by r.staff_code limit 100`;
   if(staffAction){
    const [staff]=await tx`select id,staff_code from fanpage_care_v52_preview.rbo_roster where member_user_id=${uid}::uuid for share`;
    if(!staff)throw Error("FORBIDDEN");
    if(b.action==="rbo_my_queue"){
     const rows=await tx`select l.id,l.product,l.priority,l.state,l.follow_up_at,l.accepted_at from fanpage_care_v52_preview.lead_reviews l join fanpage_care_v52_preview.synthetic_leads s on s.id=l.source_lead_id where l.assigned_rbo=${staff.id}::uuid and l.handoff_verified_at is not null and s.consent_status='consented' and s.status in ('new','contacting','qualified') and l.state in ('assigned','accepted') order by case l.priority when 'HOT' then 1 when 'WARM' then 2 when 'COLD' then 3 else 0 end,l.follow_up_at nulls last limit 100`;
     return {staff_code:staff.staff_code,rows,preview_only:true};
    }
    const [lead]=await tx`select l.id,l.state from fanpage_care_v52_preview.lead_reviews l join fanpage_care_v52_preview.synthetic_leads s on s.id=l.source_lead_id where l.id=${requireId(b.id)}::uuid and l.assigned_rbo=${staff.id}::uuid and l.handoff_verified_at is not null and s.consent_status='consented' and s.status in ('new','contacting','qualified') for update of l for share of s`;
    if(!lead||lead.state!==(b.action==="rbo_accept"?"assigned":"accepted"))throw Error("LOCKED");
    if(b.action==="rbo_accept")await tx`update fanpage_care_v52_preview.lead_reviews set state='accepted',accepted_at=now(),updated_at=now() where id=${lead.id}::uuid`;
    else await tx`update fanpage_care_v52_preview.lead_reviews set state='closed',updated_at=now() where id=${lead.id}::uuid`;
    await audit(b.action,lead.id,"authenticated_rbo_preview_no_conversion");return {ok:true,preview_only:true};
   }
   if(b.action==="rbo_members"){
    if(actor.role!=="owner")throw Error("FORBIDDEN");
    const rows=await tx`select user_id as id,display_name,role from fanpage.members where is_active order by display_name nulls last,user_id limit 100`;
    return {rows};
   }
   if(b.action==="roster_batch"){
    if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>30)throw Error("INVALID");
    const codes=new Set(),members=new Set();
    for(const r of b.rows){
     if(!r||Object.keys(r).some(k=>!["staff_code","specialty","capacity","available","member_user_id"].includes(k))||typeof r.staff_code!=="string"||!/^[A-Z][A-Z0-9_-]{1,19}$/.test(r.staff_code)||codes.has(r.staff_code)||!Array.isArray(r.specialty)||!r.specialty.length||r.specialty.length>8||!r.specialty.every((x:string)=>PRODUCTS.includes(x))||!Number.isInteger(r.capacity)||r.capacity<1||r.capacity>50||typeof r.available!=="boolean"||!uuid.test(r.member_user_id||"")||members.has(r.member_user_id))throw Error("INVALID");
     codes.add(r.staff_code);members.add(r.member_user_id);
     const [m]=await tx`select user_id from fanpage.members where user_id=${r.member_user_id}::uuid and is_active for share`;
     if(!m)throw Error("LOCKED");
     const [old]=await tx`select id,member_user_id from fanpage_care_v52_preview.rbo_roster where staff_code=${r.staff_code} for update`;
     if(old&&old.member_user_id&&old.member_user_id!==r.member_user_id)throw Error("LOCKED");
     const [duplicate]=await tx`select id from fanpage_care_v52_preview.rbo_roster where member_user_id=${r.member_user_id}::uuid and staff_code<>${r.staff_code}`;
     if(duplicate)throw Error("DUPLICATE");
    }
    for(const r of b.rows){
     const [saved]=await tx`insert into fanpage_care_v52_preview.rbo_roster(staff_code,specialty,capacity,available,member_user_id) values(${r.staff_code},${tx.array([...new Set(r.specialty)])}::text[],${r.capacity},${r.available},${r.member_user_id}::uuid) on conflict(staff_code) do update set specialty=excluded.specialty,capacity=excluded.capacity,available=excluded.available,member_user_id=excluded.member_user_id,updated_at=now() returning id`;
     await audit("rbo_roster_saved",saved.id,"owner_batch_authenticated_roster");
    }
    return {saved:b.rows.length};
   }
   const saveArchive=async(source:any)=>{
    if(!source?.bytes||!hex.test(source.original)||source.bytes.byteLength>2097152||!sourceHashMatches(source.original,await hash(source.bytes)))throw Error("SOURCE_CHANGED");
    const [old]=await tx`select original_sha from fanpage_care_v52_preview.public_pdf_archive where original_sha=${source.original}`;
    if(old)return false;
    const [usage]=await tx`select coalesce(sum(octet_length(bytes)),0)::bigint n from fanpage_care_v52_preview.public_pdf_archive`;
    if(Number(usage.n)+source.bytes.byteLength>20971520)throw Error("LIMIT");
    await tx`insert into fanpage_care_v52_preview.public_pdf_archive(original_sha,source_url,bytes,created_by) values(${source.original},${OFFICIAL_PDF},${source.bytes},${uid}::uuid)`;
    return true;
   };
   if(b.action==="doc_archive"){
    const [doc]=await tx`select id,original_sha,source_url,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid for share`;
    if(!doc||doc.source_url!==OFFICIAL_PDF||!["pending","approved"].includes(doc.status)||!sourceHashMatches(doc.original_sha,archiveCandidate?.original))throw Error("SOURCE_CHANGED");
    const [existing]=await tx`select original_sha from fanpage_care_v52_preview.public_pdf_archive where original_sha=${doc.original_sha}`;
    if(!existing){await saveArchive(archiveCandidate);await audit("public_pdf_archived",doc.id,"exact_source_bytes");}
    return {archived:true,reused:!!existing,original_sha:doc.original_sha};
   }
   if(b.action==="overview"){
    const docs=await tx`select d.id,d.name,d.format,d.source_url,d.category,d.text_sha,d.original_sha,d.valid_from::text,d.valid_until::text,d.status,d.created_at,exists(select 1 from fanpage_care_v52_preview.public_pdf_archive a where a.original_sha=d.original_sha and a.source_url=d.source_url) as original_archived from fanpage_care_v52_preview.documents d order by d.created_at desc limit 100`;
    const policies=await tx`select p.id,p.document_id,p.category,p.exact_text,p.scope,p.valid_from::text,p.valid_until::text,p.content_hash,p.status,d.name as document_name,d.status as document_status from fanpage_care_v52_preview.policy_cards p join fanpage_care_v52_preview.documents d on d.id=p.document_id order by p.created_at desc limit 100`;
    const leads=await tx`select l.id,l.product,l.priority,l.suggested_rbo,l.assigned_rbo,l.state,l.follow_up_at,l.updated_at,l.handoff_verified_at,l.accepted_at,s.consent_status,s.status as source_status from fanpage_care_v52_preview.lead_reviews l left join fanpage_care_v52_preview.synthetic_leads s on s.id=l.source_lead_id order by l.created_at desc limit 100`;
    const proposals=await tx`select l.id,l.category,l.reason_code,l.status,l.proposed_at,k.question from fanpage_care_v52_preview.learning_proposals l left join fanpage_care_v52_preview.knowledge k on k.id=l.source_id order by l.proposed_at desc limit 100`;
    const quality=await tx`select * from fanpage_care_v52_preview.quality_daily order by day_vn desc limit 14`;
    const sourceChecks=await tx`select day_vn::text,source_id,state,http_status,checked_at from fanpage_care_v52_preview.source_checks order by day_vn desc,source_id limit 63`;
    const feedback=await tx`select reason,count(*)::int n from fanpage_care_v52_preview.quality_feedback where day_vn>=(now() at time zone 'Asia/Ho_Chi_Minh')::date-29 group by reason order by reason`;
    const [backup]=await tx`select day_vn::text,created_at,payload_sha=encode(sha256(convert_to(payload::text,'UTF8')),'hex') digest_ok,octet_length(payload::text) bytes from fanpage_care_v52_preview.knowledge_backups order by created_at desc limit 1`;
    const researchQueue=await tx`select source_id,source_url,reason,checked_at,refreshed_at from fanpage_care_v52_preview.research_queue order by source_id`;
    const [webhook]=await tx`select verified_at from fanpage_care_v52_preview.webhook_checks where id=true`;
    const legacy=await tx`select channel,state,count(*)::int n from fanpage_care_v52_preview.dispatches group by channel,state order by channel,state`;
    const [budget]=await tx`select coalesce(spent_vnd,0) as spent,coalesce(reserved_vnd,0) as reserved from fanpage_care_v52_preview.monthly_budget where month_start=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date`;
    const used=Number(budget?.spent??0)+Number(budget?.reserved??0),cap=Number(c.cap_vnd);
    const budgetAlert=cap<=0||used>=cap?100:used>=cap*.8?80:used>=cap*.5?50:0;
    const [activeProducts]=await tx`select count(*)::int n from fanpage_care_v52_preview.knowledge where visibility='public' and status='approved' and category in ('product','faq','service') and valid_from<=now() and valid_until>now() and scope->>'conditions_verified'='true' and scope->>'general'='true'`;
    return {feedback,backup:backup??null,researchQueue,budget:{cap_vnd:cap,spent_vnd:Number(budget?.spent??0),reserved_vnd:Number(budget?.reserved??0)},sourceChecks,legacyMeta:{verifiedAt:webhook?.verified_at??null,dispatches:legacy,version:"legacy_v38_v40",v1_accepted:false},budgetAlert,approvedPublicKnowledge:activeProducts?.n??0,docs,policies,roster:await roster(),leads:leads.map(l=>({...l,suggestions:c.cross_sell?salesSuggestions(l.product,l.priority,l.consent_status==="consented",["closed","not_interested","converted"].includes(l.source_status)||["closed","withdrawn"].includes(l.state),l.priority==="SERVICE"):[]})),proposals,quality,owner:actor.role==="owner",live_send:false,external_calls:0};
   }
   if(b.action==="doc_layout"){
    const [doc]=await tx`select id,original_sha,source_url,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid for share`;
    if(!doc||doc.source_url!==OFFICIAL_PDF||!["pending","approved"].includes(doc.status)||!sourceHashMatches(doc.original_sha,layoutResult?.original_sha))throw Error("SOURCE_CHANGED");
    return layoutResult;
   }
   if(b.action==="doc_cell_save"){
    const [doc]=await tx`select id,category,original_sha,source_url,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid for share`;
    if(!doc||doc.category!=="deposit_rate"||doc.source_url!==OFFICIAL_PDF||doc.status!=="pending"||!sourceHashMatches(doc.original_sha,layoutResult?.original_sha))throw Error("LOCKED");
    const [existing]=await tx`select id from fanpage_care_v52_preview.pdf_cell_reviews where document_id=${doc.id}::uuid and evidence_hash=${layoutResult.evidence_hash}`;
    if(existing)return {id:existing.id,reused:true,review_state:"pending_source"};
    const [count]=await tx`select count(*)::int n from fanpage_care_v52_preview.pdf_cell_reviews where document_id=${doc.id}::uuid`;
    if(count.n>=300)throw Error("LIMIT");
    const [row]=await tx`insert into fanpage_care_v52_preview.pdf_cell_reviews(document_id,original_sha,evidence_hash,page_no,evidence,reviewed_by) values(${doc.id}::uuid,${doc.original_sha},${layoutResult.evidence_hash},${layoutResult.page_no},${tx.json(layoutResult.evidence)},${uid}::uuid) returning id`;
    await audit("pdf_cell_evidence_saved",row.id,"source_effective_date_unresolved");return {id:row.id,review_state:"pending_source"};
   }
   if(b.action==="doc_cell_list"){
    const [doc]=await tx`select id,original_sha,status from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid`;
    if(!doc||!["pending","approved"].includes(doc.status))throw Error("MISSING");
    const rows=await tx`select id,page_no,evidence,review_state,created_at from fanpage_care_v52_preview.pdf_cell_reviews where document_id=${doc.id}::uuid and original_sha=${doc.original_sha} order by created_at desc limit 300`;
    return {rows,review_only:true};
   }
   if(b.action==="image_get"){
    const [image]=await tx`select d.format,i.sha256,i.bytes from fanpage_care_v52_preview.image_originals i join fanpage_care_v52_preview.documents d on d.id=i.document_id where d.id=${requireId(b.id)}::uuid`;
    if(!image)throw Error("MISSING");let raw="";for(let i=0;i<image.bytes.length;i+=8192)raw+=String.fromCharCode(...image.bytes.subarray(i,i+8192));
    return {base64:btoa(raw),sha256:image.sha256,format:image.format};
   }
   if(b.action==="doc_get"){const [doc]=await tx`select id,name,content,text_sha,status,category,source_url,valid_from::text,valid_until::text from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid`;if(!doc)throw Error("MISSING");return {doc};}
   if(b.action==="evidence"){
    if(!safeText(b.query,200))throw Error("INVALID");
    const docs=await tx`select id,name,source_url,category,content,status,approved_by,valid_from::text,valid_until::text from fanpage_care_v52_preview.documents where status='approved' and valid_from<=${day()}::date and valid_until>=${day()}::date and category in ('product','faq','service') order by id limit 201`;
    const official=await tx`select id,question as name,source_url,category,answer as content,status,approved_by,(valid_from at time zone 'Asia/Ho_Chi_Minh')::date::text as valid_from,(valid_until at time zone 'Asia/Ho_Chi_Minh')::date::text as valid_until from fanpage_care_v52_preview.knowledge where visibility='public' and status='approved' and valid_from<=now() and valid_until>now() and scope->>'general'='true' and scope->>'conditions_verified'='true' and category in ('product','faq','service') order by id limit 201`;
    return evidence(b.query,[...docs,...official],day());
   }
   if(b.action==="policy_lookup"){
    if(!POLICIES.includes(b.category))throw Error("INVALID");
    const rows=await tx`select p.id,p.category,p.exact_text,p.scope,p.valid_from::text,p.valid_until::text,p.content_hash,d.source_url,d.text_sha,d.format,d.content from fanpage_care_v52_preview.policy_cards p join fanpage_care_v52_preview.documents d on d.id=p.document_id where p.category=${b.category} and p.status='approved' and p.approved_by is not null and d.status='approved' and d.approved_by is not null and p.valid_from<=${day()}::date and p.valid_until>=${day()}::date and d.valid_from<=${day()}::date and d.valid_until>=${day()}::date and p.valid_from>=d.valid_from and p.valid_until<=d.valid_until and p.category=d.category order by p.created_at desc limit 21`;
    if(rows.length>20)return {rows:[],review_required:true,reason:"too_many_policies",external_calls:0};
    const safe=[];
    for(const r of rows){if(requiresStructuredReview(r.format,r.category)||!officialUrl(r.source_url)||!r.content.includes(r.exact_text)||await hash(enc.encode(r.content))!==r.text_sha)continue;const {content,format,...rest}=r;safe.push(rest);}
    return {rows:safe,review_required:true,external_calls:0,reason:safe.length?"approved_evidence_only":"no_approved_policy"};
   }
   if(b.action==="lead_sources"){
    if(actor.role!=="owner")throw Error("FORBIDDEN");
    const items=await tx`select s.id,s.status,s.created_at from fanpage_care_v52_preview.synthetic_leads s where s.consent_status='consented' and s.status in ('new','contacting','qualified') and not exists(select 1 from fanpage_care_v52_preview.lead_reviews l where l.source_lead_id=s.id) order by s.created_at desc limit 100`;
    return {items,read_only:true};
   }
   if(b.action==="doc_upload"){
    if(b.official_extracted){
     const [existing]=await tx`select id,status,valid_until::text as valid_until from fanpage_care_v52_preview.documents where source_url=${b.source_url} and original_sha=${extracted.original} and text_sha=${extracted.textHash} and category=${b.category} and status in ('pending','approved') and valid_until>=${day()}::date order by valid_until desc,created_at desc limit 1`;
     if(existing){if(await saveArchive(extracted))await audit('public_pdf_archived',existing.id,'exact_source_bytes');return {id:existing.id,status:existing.status,valid_until:existing.valid_until,reused:true};}
    }
    const [count]=await tx`select count(*)::int n from fanpage_care_v52_preview.documents`;if(count.n>=200)throw Error("LIMIT");
    const [row]=await tx`insert into fanpage_care_v52_preview.documents(name,format,source_url,content,text_sha,original_sha,category,valid_from,valid_until,created_by) values(${b.name.trim()},${b.format},${b.source_url},${extracted.content},${extracted.textHash},${extracted.original},${b.category},${b.valid_from}::date,${b.valid_until}::date,${uid}::uuid) on conflict do nothing returning id`;
    if(!row)throw Error("DUPLICATE");
    if(extracted.image){const [size]=await tx`select coalesce(sum(octet_length(bytes)),0)::bigint n from fanpage_care_v52_preview.image_originals`;if(Number(size.n)+extracted.bytes.length>20971520)throw Error("LIMIT");await tx`insert into fanpage_care_v52_preview.image_originals(document_id,sha256,bytes) values(${row.id}::uuid,${extracted.original},${extracted.bytes})`;await audit("image_original_uploaded",row.id,"manual_transcription_pending_review");}
    if(b.official_extracted&&await saveArchive(extracted))await audit("public_pdf_archived",row.id,"exact_source_bytes");await audit("document_uploaded",row.id,"public_pending_review");return {id:row.id,status:"pending"};
   }
   if(b.action==="doc_review"){
    const [doc]=await tx`select *,valid_until::text as until_text from fanpage_care_v52_preview.documents where id=${requireId(b.id)}::uuid for update`;
    if(!doc||doc.text_sha!==b.text_sha)throw Error("LOCKED");
    if(b.op==="approve"&&requiresStructuredReview(doc.format,doc.category))throw Error("STRUCTURED_REQUIRED");
    if(b.op==="approve"&&doc.status==="pending"&&doc.until_text>=day()){
     await tx`update fanpage_care_v52_preview.documents set status='approved',approved_by=${uid}::uuid,approved_at=now() where id=${doc.id}::uuid`;
    }else if(b.op==="reject"&&doc.status==="pending")await tx`update fanpage_care_v52_preview.documents set status='rejected' where id=${doc.id}::uuid`;
    else if(b.op==="revoke"&&doc.status==="approved"){
     await tx`update fanpage_care_v52_preview.documents set status='revoked' where id=${doc.id}::uuid`;
     await tx`update fanpage_care_v52_preview.policy_cards set status='revoked' where document_id=${doc.id}::uuid and status='approved'`;
    }else throw Error("LOCKED");
    await audit("document_"+b.op,doc.id,"owner_public_source_review");return {ok:true};
   }
   if(b.action==="policy_create"){
    if(!safeText(b.exact_text,3000)||!safeText(b.scope,1000)||!validDay(b.valid_from)||!validDay(b.valid_until)||b.valid_from>b.valid_until||b.valid_until<day())throw Error("INVALID");
    const [doc]=await tx`select id,format,category,content,status,valid_from::text,valid_until::text from fanpage_care_v52_preview.documents where id=${requireId(b.document_id)}::uuid for share`;
    if(!doc||doc.status!=="approved"||!POLICIES.includes(doc.category)||!doc.content.includes(b.exact_text)||b.valid_from<doc.valid_from||b.valid_until>doc.valid_until)throw Error("LOCKED");
    if(requiresStructuredReview(doc.format,doc.category))throw Error("STRUCTURED_REQUIRED");
    const digest=await hash(enc.encode(JSON.stringify([doc.id,doc.category,b.exact_text,b.scope,b.valid_from,b.valid_until])));
    const [row]=await tx`insert into fanpage_care_v52_preview.policy_cards(document_id,category,exact_text,scope,valid_from,valid_until,content_hash,created_by) values(${doc.id}::uuid,${doc.category},${b.exact_text},${b.scope},${b.valid_from}::date,${b.valid_until}::date,${digest},${uid}::uuid) on conflict do nothing returning id`;
    if(!row)throw Error("DUPLICATE");await audit("policy_proposed",row.id,"exact_text_owner_review_required");return {id:row.id,status:"pending"};
   }
   if(b.action==="policy_review"){
    const [p]=await tx`select p.*,d.format as doc_format,d.status as doc_status,d.valid_from::text as doc_from,d.valid_until::text as doc_until,p.valid_until::text as until_text from fanpage_care_v52_preview.policy_cards p join fanpage_care_v52_preview.documents d on d.id=p.document_id where p.id=${requireId(b.id)}::uuid for update of p`;
    if(!p||p.content_hash!==b.content_hash)throw Error("LOCKED");
    if(b.op==="approve"&&requiresStructuredReview(p.doc_format,p.category))throw Error("STRUCTURED_REQUIRED");
    if(b.op==="approve"&&p.status==="pending"&&p.doc_status==="approved"&&p.until_text>=day()&&p.doc_until>=day()){
     await tx`update fanpage_care_v52_preview.policy_cards set status='approved',approved_by=${uid}::uuid,approved_at=now() where id=${p.id}::uuid`;
    }else if(b.op==="reject"&&p.status==="pending")await tx`update fanpage_care_v52_preview.policy_cards set status='rejected' where id=${p.id}::uuid`;
    else if(b.op==="revoke"&&p.status==="approved")await tx`update fanpage_care_v52_preview.policy_cards set status='revoked' where id=${p.id}::uuid`;
    else throw Error("LOCKED");
    await audit("policy_"+b.op,p.id,"owner_exact_policy_review_no_dispatch");return {ok:true};
   }
   if(b.action==="roster_save"){
    if(typeof b.staff_code!=="string"||!/^[A-Z][A-Z0-9_-]{1,19}$/.test(b.staff_code)||!Array.isArray(b.specialty)||!b.specialty.length||b.specialty.length>8||!b.specialty.every((x:string)=>PRODUCTS.includes(x))||!Number.isInteger(b.capacity)||b.capacity<1||b.capacity>50||typeof b.available!=="boolean")throw Error("INVALID");
    const [row]=await tx`insert into fanpage_care_v52_preview.rbo_roster(staff_code,specialty,capacity,available) values(${b.staff_code},${tx.array([...new Set(b.specialty)])}::text[],${b.capacity},${b.available}) on conflict(staff_code) do update set specialty=excluded.specialty,capacity=excluded.capacity,available=excluded.available,updated_at=now() returning id`;
    await audit("rbo_roster_saved",row.id,"owner_preview_roster");return {id:row.id};
   }
   if(b.action==="lead_create"){
    if(b.handoff_verified!==true||!PRODUCTS.includes(b.product)||!["HOT","WARM","COLD","SERVICE"].includes(b.priority)||(b.product==="service")!==(b.priority==="SERVICE"))throw Error("INVALID");
    const [s]=await tx`select id from fanpage_care_v52_preview.synthetic_leads where id=${requireId(b.source_id)}::uuid and consent_status='consented' and status in ('new','contacting','qualified') for share`;
    if(!s)throw Error("LOCKED");
    const suggested=recommendRbo(b.product,(await roster()).filter(r=>r.member_active));
    const [row]=await tx`insert into fanpage_care_v52_preview.lead_reviews(source_lead_id,product,priority,suggested_rbo,created_by,handoff_verified_by,handoff_verified_at) values(${s.id}::uuid,${b.product},${b.priority},${suggested}::uuid,${uid}::uuid,${uid}::uuid,now()) on conflict do nothing returning id`;
    if(!row)throw Error("DUPLICATE");await audit("lead_review_created",row.id,"consented_source_preview_only");return {id:row.id,suggested};
   }
   if(b.action==="lead_assign"){
    const [l]=await tx`select l.*,s.consent_status,s.status as source_status from fanpage_care_v52_preview.lead_reviews l join fanpage_care_v52_preview.synthetic_leads s on s.id=l.source_lead_id where l.id=${requireId(b.id)}::uuid for update of l for share of s`;
    if(!l||!l.handoff_verified_at||l.consent_status!=="consented"||!["new","contacting","qualified"].includes(l.source_status)||!["pending","assigned"].includes(l.state))throw Error("LOCKED");
    const r=(await roster()).find(x=>x.id===requireId(b.rbo_id));
    if(!r||!r.member_active||!r.available||!r.specialty.includes(l.product)||Number(r.load)-(l.assigned_rbo===r.id?1:0)>=r.capacity||typeof b.follow_up_at!=="string"||!Number.isFinite(Date.parse(b.follow_up_at))||Date.parse(b.follow_up_at)<=Date.now()||Date.parse(b.follow_up_at)>Date.now()+90*86400000)throw Error("INVALID");
    await tx`update fanpage_care_v52_preview.lead_reviews set assigned_rbo=${r.id}::uuid,state='assigned',follow_up_at=${b.follow_up_at}::timestamptz,updated_at=now() where id=${l.id}::uuid`;
    await audit("lead_assignment_preview",l.id,"owner_override_or_suggestion_no_customer_send");return {ok:true};
   }
   if(b.action==="lead_close"){
    const [l]=await tx`update fanpage_care_v52_preview.lead_reviews set state='closed',updated_at=now() where id=${requireId(b.id)}::uuid and state in ('pending','assigned','accepted') returning id`;if(!l)throw Error("LOCKED");await audit("lead_preview_closed",l.id,"no_conversion_claim");return {ok:true};
   }
   if(b.action==="report_refresh"){
    // Only public website monitoring metadata; retain actual timestamps and hashes. Never write to production.
    await tx`insert into fanpage_care_v52_preview.source_checks(day_vn,request_id,state,http_status,content_hash,checked_at,created_at,source_id)
    select day_vn,request_id,state,http_status,content_hash,checked_at,created_at,source_id from fanpage_care_v1.source_checks where day_vn=(now() at time zone 'Asia/Ho_Chi_Minh')::date and checked_at is not null
    on conflict(day_vn,source_id) do update set state=excluded.state,http_status=excluded.http_status,content_hash=excluded.content_hash,checked_at=excluded.checked_at where excluded.checked_at>fanpage_care_v52_preview.source_checks.checked_at`;
    await tx`select fanpage_care_v52_preview.refresh_quality()`;await tx`select fanpage_care_v52_preview.refresh_research_queue()`;
    await tx`with snapshot as(select jsonb_build_object('scope','v52_preview_public_only','knowledge',coalesce(jsonb_agg(to_jsonb(k)-'created_by'-'approved_by' order by k.id),'[]'::jsonb)) payload from fanpage_care_v52_preview.knowledge k where visibility='public') insert into fanpage_care_v52_preview.knowledge_backups(day_vn,payload,payload_sha) select (now() at time zone 'Asia/Ho_Chi_Minh')::date,payload,encode(sha256(convert_to(payload::text,'UTF8')),'hex') from snapshot on conflict(day_vn) do nothing`;
    await audit("preview_report_refresh",null,"public_monitor_metadata_no_live_write");return {ok:true,source_origin:"existing_public_monitor",external_calls:0};
   }
   if(b.action==="proposal_reject"){const [l]=await tx`update fanpage_care_v52_preview.learning_proposals set status='rejected',reviewed_by=${uid}::uuid,reviewed_at=now() where id=${requireId(b.id)}::uuid and status='pending' and reason_code in ('approved_text_not_preserved','source_expired_review','source_snapshot_changed','source_monitor_unavailable','reviewer_missing_condition','reviewer_wrong_product','reviewer_outdated_source','reviewer_unclear','reviewer_needs_human_review') returning id`;if(!l)throw Error("LOCKED");await audit("learning_proposal_rejected",l.id,"owner_review");return {ok:true};}
   throw Error("INVALID");
  });
  return reply(200,{...result,sent:false});
 }catch(e){const code=e instanceof Error?e.message:"";const found=errors[code];if(!found)console.warn("care_operations_failure",typeof (e as {code?:unknown})?.code==="string"?(e as {code:string}).code:"UNKNOWN");return reply(found?.[0]??503,{error:found?.[1]??"Không xử lý được. Không thực hiện gửi tin.",sent:false});}
});
