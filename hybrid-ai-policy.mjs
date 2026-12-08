// Hybrid routing contract. Public browser-safe planning only, never performs inference or network calls.
export const MODELS=Object.freeze({
 localPrimary:"qwen3.5:9b",localSecondary:"gemma4:e4b",
 cloudPrimary:"openai/gpt-oss-20b",cloudDeep:"openai/gpt-oss-120b",
 cloudFallback:"gpt-6-luna"
});
const roleNames=["director","analyst","planner","marketing","publisher","care","sales","compliance","monitor","auditor","rootcause","engineer","qa","security"];
const sensitiveRoles=new Set(["care","sales","compliance","security"]);
const deterministic=new Set(["publisher","monitor","qa"]);
const publicRoles=new Set(["director","analyst","planner","marketing"]);
const engineering=new Set(["auditor","rootcause","engineer"]);
const publicTopics=Object.freeze({qr:"QR Vạn Năng",pos:"POS",softpos:"SoftPOS",payroll:"chi lương",auto_loan:"vay mua ô tô",business_account:"tài khoản kinh doanh",financial_education:"kiến thức tài chính"});
const publicTasks=Object.freeze({director:"Đề xuất khung điều hành marketing.",analyst:"Đề xuất phương pháp đo lường hiệu quả nội dung, không giả định số liệu.",planner:"Đề xuất khung kế hoạch nội dung 30 ngày.",marketing:"Đề xuất ý tưởng truyền thông, không đưa ra điều kiện hay quyền lợi sản phẩm chưa được xác minh.",auditor:"Đề xuất checklist kiểm toán phần mềm tổng quát.",rootcause:"Đề xuất các bước phân tích nguyên nhân lỗi phần mềm tổng quát.",engineer:"Đề xuất hướng sửa lỗi phần mềm tổng quát, không dùng mã nguồn hay log nội bộ."});
const fixedTopics=Object.freeze({...publicTopics,software:"an toàn và chất lượng phần mềm"});
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>record(x)&&Reflect.ownKeys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),"value"));
const hold=(reason)=>({status:"HOLD",reason,model:null,externalCalls:0,send:false,autoRelease:false});
export function routeHybrid(e){
 if(!exact(e,["mode","agent","dataClass","complexity"])||e.mode!=="synthetic"||!roleNames.includes(e.agent)||!["public_catalog","customer_context","internal_technical"].includes(e.dataClass)||!["routine","deep"].includes(e.complexity))return hold("invalid_or_live_scope");
 if(deterministic.has(e.agent))return {...hold("deterministic_workflow"),status:"DETERMINISTIC",model:"rules"};
 if(sensitiveRoles.has(e.agent)||e.dataClass!=="public_catalog")return {...hold("server_rules_or_human_no_cloud_fallback"),status:"SERVER_REVIEW",model:"rules",optionalLocal:[MODELS.localPrimary,MODELS.localSecondary]};
 if(!publicRoles.has(e.agent)&&!engineering.has(e.agent))return hold("unsupported_role");
 return {...hold("public_catalog_only_provider_unverified"),status:"CLOUD_CANDIDATE",model:e.complexity==="deep"?MODELS.cloudDeep:MODELS.cloudPrimary,provider:"groq",fallback:MODELS.cloudFallback};
}
// Reconstruct all bytes from fixed public enum values. No free text, identifiers, stats,
// customer labels, logs, source code, attachments, or URLs enter the request.
export function buildPublicRequest(e){
 if(!exact(e,["mode","agent","dataClass","complexity","topic"])||!Object.hasOwn(fixedTopics,e.topic)||!Object.hasOwn(publicTasks,e.agent))return null;
 const route=routeHybrid({mode:e.mode,agent:e.agent,dataClass:e.dataClass,complexity:e.complexity});
 if(route.status!=="CLOUD_CANDIDATE"||engineering.has(e.agent)!==(e.topic==="software"))return null;
 return {provider:"groq",model:route.model,messages:[{role:"system",content:"Chỉ tạo đề xuất để người có thẩm quyền kiểm duyệt. Không bịa dữ kiện, không tư vấn cá nhân, không thực thi công cụ, không đưa ra thông tin chính sách ngân hàng chưa được xác minh."},{role:"user",content:publicTasks[e.agent]+" Chủ đề công khai: "+fixedTopics[e.topic]+"."}],max_completion_tokens:512,stream:false};
}
// Conservative bound uses the provider's entire context limit, not a guessed token count.
// Verified price must include the current tax/FX buffer. No live adapter is enabled here.
export function estimateCloudCeiling(q,price,now=Date.now()){
 const request=buildPublicRequest(q);
 if(!request||!exact(price,["provider","model","inputVndPerMillion","outputVndPerMillion","bufferBps","verifiedUntil","approved","retentionVerified","hardCapVerified","dedicatedKeyVerified"])||price.provider!=="groq"||price.model!==request.model||price.approved!==true||price.retentionVerified!==true||price.hardCapVerified!==true||price.dedicatedKeyVerified!==true||typeof price.verifiedUntil!=="string"||!(Date.parse(price.verifiedUntil)>now))return null;
 const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 if(!int(price.inputVndPerMillion,1,10000000)||!int(price.outputVndPerMillion,1,10000000)||!int(price.bufferBps,10000,30000)||!Number.isFinite(now))return null;
 const ceiling=Math.ceil((131072*price.inputVndPerMillion+512*price.outputVndPerMillion)*price.bufferBps/1e10);
 return int(ceiling,1,150000)?ceiling:null;
}
export function hybridReleaseGate(){return {allowed:false,reason:"independent_scope_specific_acceptance_provider_budget_and_owner_confirmation_required"};}

// OpenAI fallback is an explicit, separately reviewed public task candidate.
// It never inherits the original failed request's credentials or authorization.
export function buildProviderCandidate(e,provider){
 const q=buildPublicRequest(e);if(!q)return null;
 if(provider==="groq")return {provider,endpoint:"https://api.groq.com/openai/v1/chat/completions",body:{model:q.model,messages:q.messages,max_completion_tokens:512,stream:false,reasoning_effort:"low"}};
 if(provider==="openai")return {provider,endpoint:"https://api.openai.com/v1/responses",body:{model:MODELS.cloudFallback,input:q.messages,max_output_tokens:512,store:false,reasoning:{effort:"none"}}};
 return null;
}
export function fallbackCandidate(e,primaryStatus,allowFallback){
 if(allowFallback!==true||primaryStatus!=="not_dispatched")return null;
 return buildProviderCandidate(e,"openai");
}
export function estimateProviderCeiling(e,provider,price,now=Date.now()){
 if(provider==="groq")return estimateCloudCeiling(e,price,now);
 const r=buildProviderCandidate(e,provider);
 if(!r||provider!=="openai"||!exact(price,["provider","model","inputVndPerMillion","outputVndPerMillion","bufferBps","verifiedUntil","approved","retentionVerified","hardCapVerified","dedicatedKeyVerified"])||price.provider!=="openai"||price.model!==r.body.model||price.approved!==true||price.retentionVerified!==true||price.hardCapVerified!==true||price.dedicatedKeyVerified!==true||typeof price.verifiedUntil!=="string"||!(Date.parse(price.verifiedUntil)>now))return null;
 const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 // Approval price must cover the highest applicable tier, including long context and tax/FX.
 if(!int(price.inputVndPerMillion,1,10000000)||!int(price.outputVndPerMillion,1,10000000)||!int(price.bufferBps,10000,30000)||!Number.isFinite(now))return null;
 const ceiling=Math.ceil((1050000*price.inputVndPerMillion+512*price.outputVndPerMillion)*price.bufferBps/1e10);
 return int(ceiling,1,150000)?ceiling:null;
}
