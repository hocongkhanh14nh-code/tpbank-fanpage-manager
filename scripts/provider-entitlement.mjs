// Read-only account model entitlement probe, not inference and never an activation or billing attestation.
// Run in trusted server environment with the dedicated key. No customer data or response bodies printed.
const ENDPOINTS=Object.freeze({groq:"https://api.groq.com/openai/v1/models",openai:"https://api.openai.com/v1/models"});
const EXPECTED=Object.freeze({groq:["openai/gpt-oss-20b","openai/gpt-oss-120b"],openai:["gpt-6-luna"]});
const validKey=k=>typeof k==="string"&&k.length>=10&&k.length<=512&&/^[A-Za-z0-9_.-]+$/.test(k);
const result=(provider,reason,extra={})=>({provider,reason,accountBillingVerified:false,retentionVerified:false,activationAllowed:false,inferenceCalls:0,...extra});
export async function probeProvider({provider,apiKey,fetcher=fetch}={}){
 if(!Object.hasOwn(ENDPOINTS,provider)||!validKey(apiKey))return result("unverified","missing_or_invalid_key");
 try{
  const response=await fetcher(ENDPOINTS[provider],{method:"GET",headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"},redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(12000)});
  if(!response.ok||!response.body||!response.headers.get("content-type")?.toLowerCase().includes("application/json"))return result(provider,"entitlement_unverified");
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>524288)return result(provider,"response_limit");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const buf=new Uint8Array(size);let p=0;for(const c of chunks){buf.set(c,p);p+=c.byteLength;}
  const body=JSON.parse(new TextDecoder().decode(buf));
  if(!Array.isArray(body?.data)||body.data.length>2000)return result(provider,"entitlement_unverified");
  const models=EXPECTED[provider].map(model=>({model,available:body.data.some(x=>x?.id===model&&x.active!==false)}));
  return result(provider,models.every(x=>x.available)?"models_listed":"model_missing",{models,credentialsAccepted:true});
 }catch{return result(provider,"connection_unverified");}
}
