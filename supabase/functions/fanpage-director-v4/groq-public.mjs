// Server-only. No raw Owner text, private metrics, customer data, URLs, IDs or secrets in prompt.
export const MODEL="openai/gpt-oss-20b";
const PRODUCTS={general:"dịch vụ ngân hàng",qr:"QR Vạn năng",auto:"vay mua ô tô",softpos:"SoftPOS",pos:"POS",account:"tài khoản",savings:"tiết kiệm",credit_card:"thẻ tín dụng"};
const GOALS=["research","engagement","calendar","caption","poster","schedule","care","sales","incident","audit"];
const exact=(o,keys)=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).sort().join(",")===keys.slice().sort().join(",");
export function publicPrompt(brief){
 if(!exact(brief,["goals","startDate","days","product"])||!Object.hasOwn(PRODUCTS,brief.product)||!Array.isArray(brief.goals)||!brief.goals.length||brief.goals.length>10||brief.goals.some(g=>!GOALS.includes(g))||new Set(brief.goals).size!==brief.goals.length||!Number.isInteger(brief.days)||brief.days<1||brief.days>30||typeof brief.startDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(brief.startDate))return null;
 if(!brief.goals.some(g=>["calendar","caption","poster","engagement","research","schedule"].includes(g)))return null;
 return {model:MODEL,stream:false,max_completion_tokens:1200,reasoning_effort:"low",response_format:{type:"json_object"},messages:[
 {role:"system",content:"Bạn tạo ý tưởng marketing công khai bằng tiếng Việt, bản nháp để người có thẩm quyền duyệt. Chỉ trả JSON {ideas:[{headline,caption,posterBrief}]}, đúng 3 ý tưởng khác nhau. Headline tối đa 75 ký tự, caption 350 ký tự, posterBrief 180 ký tự. Mở đầu bằng câu hỏi hoặc tình huống, CTA hỏi thông tin chung. Không nêu lãi suất, phí, ưu đãi, cam kết, số liệu, thông tin chính sách, link, thông tin cá nhân. Không giả đã nghiên cứu trend. Không thực thi công cụ."},
 {role:"user",content:"Chủ đề công khai: "+PRODUCTS[brief.product]+". Mục tiêu: "+brief.goals.filter(g=>["research","engagement","calendar","caption","poster","schedule"].includes(g)).join(", ")+". Hãy đưa ba hướng nội dung khác nhau, dễ đọc trên điện thoại."}]};
}
const safeText=(s,max)=>typeof s==="string"&&s.trim().length>0&&s.length<=max&&!/[@<>]|https?:|www\.|[\p{N}\p{C}]/iu.test(s)&&!/\b(otp|cccd|cvv|password|token|mat khau|lai suat|mien phi|cam ket|bao dam|uu dai|bao lanh|dam bao|chac chan|tot nhat)\b/.test(s.normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").toLowerCase());
export function validateIdeas(v){
 if(!exact(v,["ideas"])||!Array.isArray(v.ideas)||v.ideas.length!==3)return null;
 if(v.ideas.some(x=>!exact(x,["headline","caption","posterBrief"])||!safeText(x.headline,75)||!safeText(x.caption,350)||!safeText(x.posterBrief,180))||new Set(v.ideas.map(x=>x.headline.trim().toLowerCase())).size!==3)return null;
 return {ideas:v.ideas.map(x=>({headline:x.headline.trim(),caption:x.caption.trim(),posterBrief:x.posterBrief.trim()}))};
}
/** @param {{brief?: any, key?: string, fetcher?: typeof fetch}} [options] */
export async function generatePublicIdeas({brief,key,fetcher=fetch}={}){
 const prompt=publicPrompt(brief);
 if(!prompt||typeof key!=="string"||key.length<10||key.length>512||!/^[A-Za-z0-9_.-]+$/.test(key))return {status:"unavailable",attempted:false};
 try{
  const r=await fetcher("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(prompt),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(!r.ok||!r.body||!r.headers.get("content-type")?.includes("application/json"))return {status:"uncertain",attempted:true};
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>131072)return {status:"uncertain",attempted:true};chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
  const d=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));const choice=d?.choices?.[0],usage=d?.usage;
  if(d.model!==MODEL||d.choices?.length!==1||choice?.finish_reason!=="stop"||choice.message?.tool_calls||choice.message?.function_call||typeof choice.message?.content!=="string"||choice.message.content.length>8000||!Number.isSafeInteger(usage?.prompt_tokens)||usage.prompt_tokens<0||usage.prompt_tokens>131072||!Number.isSafeInteger(usage?.completion_tokens)||usage.completion_tokens<0||usage.completion_tokens>1200)return {status:"uncertain",attempted:true};
  const draft=validateIdeas(JSON.parse(choice.message.content));if(!draft)return {status:"uncertain",attempted:true};
  return {status:"review_required",attempted:true,draft,usage:{input:usage.prompt_tokens,output:usage.completion_tokens}};
 }catch{return {status:"uncertain",attempted:true};}
}
