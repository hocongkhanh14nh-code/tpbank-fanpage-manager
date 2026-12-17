// Read-only connection boundary. No provider tokens, network, or publishing functions here.
export const EXPECTED_BRAND='8579822';
export const EXPECTED_PAGE='103251161490806';
export const EXPECTED_ZONE='Asia/Ho_Chi_Minh';
const fail=(code)=>{throw new Error(code)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const id=x=>typeof x==='string'&&/^\d+$/.test(x)?x:Number.isSafeInteger(x)&&x>0?String(x):null;
export function allowedBrandToolName(name){return name==="get_brands"||name==="getBrandSettings"}
export function brandsTool(list){
 if(!Array.isArray(list?.tools)||list.nextCursor)throw Error("BRANDS_TOOL_LIST_INCOMPLETE");
 const matches=list.tools.filter(t=>allowedBrandToolName(t?.name));
 if(matches.length!==1){
  const names=list.tools.map(t=>t?.name).filter(s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,80}$/.test(s)).slice(0,50);
  if(typeof console!=="undefined"&&typeof console.warn==="function")console.warn("METRICOOL_BRAND_TOOL_DIAGNOSTIC",JSON.stringify({toolCount:list.tools.length,names,matchCount:matches.length}));
  throw Error(matches.length>1?"BRANDS_TOOL_AMBIGUOUS":"BRANDS_TOOL_UNAVAILABLE");
 }
 const schema=matches[0].inputSchema;
 if(schema?.type!=="object"||(schema.required!==undefined&&(!Array.isArray(schema.required)||schema.required.length!==0)))throw Error("BRANDS_TOOL_SCHEMA_CHANGED");
 return {name:matches[0].name,arguments:{}};
}
function extract(result){
 if(!object(result)||result.isError===true)fail('BRANDS_TOOL_FAILED');
 let payload=result.structuredContent;
 if(payload===undefined){
  if(!Array.isArray(result.content)||result.content.length!==1||result.content[0]?.type!=='text'||typeof result.content[0].text!=='string'||result.content[0].text.length>262144)fail('BRANDS_RESPONSE_UNSUPPORTED');
  try{payload=JSON.parse(result.content[0].text)}catch{fail('BRANDS_RESPONSE_UNSUPPORTED')}
 }
 if(Array.isArray(payload))return payload;
 if(object(payload)&&!payload.nextCursor&&!payload.nextPage&&!payload.pagination&&!payload.hasMore){
  if(Array.isArray(payload.data))return payload.data;
  if(Array.isArray(payload.brands))return payload.brands;
 }
 fail('BRANDS_RESPONSE_UNSUPPORTED');
}
export function verifyBrand(result){
 const rows=extract(result);
 // User's account currently has exactly one brand. Fail closed if the account changes.
 if(rows.length!==1||!object(rows[0]))fail('BRAND_ACCOUNT_NOT_ISOLATED');
 const row=rows[0];
 if(id(row.id)!==EXPECTED_BRAND)fail('WRONG_BRAND');
 if(!object(row.networksData)||id(row.networksData.facebookData)!==EXPECTED_PAGE)fail('FACEBOOK_PAGE_NOT_VERIFIED');
 if(Object.entries(row.networksData).some(([k,v])=>k!=='facebookData'&&v!==null&&v!==false&&v!==''&&v!==undefined))fail('UNEXPECTED_NETWORK');
 if(row.timezone!==EXPECTED_ZONE)fail('TIMEZONE_NOT_VERIFIED');
 return Object.freeze({brandVerified:true,brandId:EXPECTED_BRAND,pageId:EXPECTED_PAGE,timezone:EXPECTED_ZONE});
}
export function persistenceGate(token,proof){
 // An omitted scope may be valid under OAuth, but is insufficient for durable storage in this diagnostic.
 if(token?.scope!=='mcp:read')return {eligible:false,reason:'READ_SCOPE_NOT_EXPLICIT'};
 if(token.token_type?.toLowerCase()!=='bearer'||typeof token.access_token!=='string'||!token.access_token)return {eligible:false,reason:'ACCESS_TOKEN_INVALID'};
 if(!proof?.brandVerified||proof.brandId!==EXPECTED_BRAND||proof.pageId!==EXPECTED_PAGE||proof.timezone!==EXPECTED_ZONE)return {eligible:false,reason:'DESTINATION_NOT_VERIFIED'};
 if(typeof token.refresh_token!=='string'||!token.refresh_token)return {eligible:false,reason:'REFRESH_TOKEN_NOT_GRANTED'};
 if(!Number.isSafeInteger(token.expires_in)||token.expires_in<=0)return {eligible:false,reason:'EXPIRY_NOT_VERIFIED'};
 // Actual storage requires a separate consent screen and server adapter, not provided by this module.
 return {eligible:true,reason:'READY_FOR_PERSISTENCE_DESIGN'};
}
