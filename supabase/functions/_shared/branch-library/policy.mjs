// Reference data, never instruction or dispatch authority.
import {safeText,validDay,conceptKeys} from "./operations-policy.mjs";
export const ORIGIN="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
export const PROJECT="https://dxoxpgudpuespexthacv.supabase.co";
export const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
export const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const exact=(o,keys)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const cats=["auto","home","merchant","business","deposit","card","account","service","other","auto_detect"];
export function ownerAllowed(member,control){return member?.role==="owner"&&member.is_active===true&&control?.simulation_master===true&&control.live_enabled===false;}
export function officialUrl(value){try{const u=new URL(value);return u.protocol==="https:"&&["tpb.vn","www.tpb.vn"].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname!=="/";}catch{return false;}}
export function validRequest(b){
 if(exact(b,["action"])&&["list","sync"].includes(b.action))return true;
 if(exact(b,["action","id"])&&["source_get","doc_get"].includes(b.action))return uuid(b.id);
 if(exact(b,["action","query"])&&b.action==="search")return safeText(b.query,120);
 if(exact(b,["action","query","channel"])&&b.action==="route_test")return typeof b.query==="string"&&b.query.length>0&&b.query.length<=200&&["messenger","comment"].includes(b.channel);
 if(exact(b,["action","id","hash","confirm"])&&b.action==="doc_revoke")return uuid(b.id)&&hash(b.hash)&&b.confirm===true;
 if(!b||b.action!=="doc_add")return false;
 const base=["action","title","format","category","visibility","sourceNote","from","until","replaceId","replaceHash","confirm"];
 const pdf=b.format==="pdf";
 if(!exact(b,[...base,...(pdf?["pdfBase64"]:["content","originalHash"])]))return false;
 return ["docx","xlsx","pdf"].includes(b.format)&&safeText(b.title,180)&&cats.includes(b.category)&&["public_reference","internal_reference"].includes(b.visibility)&&(b.sourceNote===""||safeText(b.sourceNote,500))&&validDay(b.from)&&validDay(b.until)&&b.from<=b.until&&(b.replaceId===null&&b.replaceHash===null||uuid(b.replaceId)&&hash(b.replaceHash))&&b.confirm===true&&(pdf?typeof b.pdfBase64==="string"&&b.pdfBase64.length>0&&b.pdfBase64.length<=2800000&&/^[A-Za-z0-9+/]+={0,2}$/.test(b.pdfBase64):safeText(b.content)&&hash(b.originalHash));
}
export function documentCategory(category,title,content){if(category!=="auto_detect")return category;const found=conceptKeys(title+" "+content.slice(0,12000));return found.length===1?found[0]:"other";}
const block=new Set(["title","h1","h2","h3","h4","h5","h6","p","li","ol","ul","dl","dt","dd","table","caption","thead","tbody","tfoot","tr","th","td","a","img","br","pre","blockquote","label","input","select","option","button","section","article","main","nav","header","footer"]);
const ignored=new Set(["script","style","template"]);
export function projectReferenceTree(root){
 const parts=[],stack=[{node:root,close:false}];let visited=0,size=0;
 const add=s=>{size+=s.length;if(size>190000)throw Error("SOURCE_REFERENCE_LIMIT");parts.push(s);};
 while(stack.length){
  const {node:n,close}=stack.pop();if(!n||++visited>80000)throw Error("SOURCE_TREE_LIMIT");
  const tag=n.tagName||n.nodeName;
  if(ignored.has(tag)||tag==="#comment"||tag==="#documentType")continue;
  if(tag==="#text"){add(String(n.value??""));continue;}
  if(close){if(block.has(tag))add("\n[/"+tag+"]\n");continue;}
  if(block.has(tag)){
   const attrs=(n.attrs||[]).filter(x=>["href","src","alt","title","rowspan","colspan","scope","datetime","value","aria-label","hidden","style","class"].includes(x.name)).map(x=>[x.name,x.value]).sort((a,b)=>a[0].localeCompare(b[0]));
   add("\n["+tag+(attrs.length?" "+JSON.stringify(attrs):"")+"]\n");
   stack.push({node:n,close:true});
  }
  const children=n.childNodes||[];for(let i=children.length-1;i>=0;i--)stack.push({node:children[i],close:false});
 }
 const out=parts.join("").trim();if(!out)throw Error("SOURCE_REFERENCE_EMPTY");return out;
}
export function referenceStatus(row,now=Date.now()){
 if(!row||row.current!==true||row.held===true||!officialUrl(row.source_url)||!officialUrl(row.final_url)||!hash(row.content_hash)||!hash(row.transport_hash))return "held";
 const checked=Date.parse(row.checked_at),until=Date.parse(row.fresh_until);
 return Number.isFinite(checked)&&Number.isFinite(until)&&checked<=now&&now<until&&until-checked<=36*3600000?"source_verified_reference":"held";
}
export function sameDocument(a,b){return !!a&&["title","format","category","visibility","source_note","content_hash","original_hash","extraction_origin","valid_from","valid_until"].every(k=>String(a[k]??"")===String(b[k]??""));}
export function supportDecision(reason){return {state:"needs_staff",route:"branch_support",reason,assign:false,rboId:null,send:false};}
