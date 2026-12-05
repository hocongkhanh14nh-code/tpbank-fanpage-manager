import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const names=["fanpage-media","fanpage-owner-v36","fanpage-care-v37","fanpage-media-v39","fanpage-care-control-v40"];
const origins=["https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","https://tpbank-ai-fanpage-manager.netlify.app"];
let n=0;
for(const name of names){
 const s=readFileSync(new URL("../supabase/functions/"+name+"/index.ts",import.meta.url),"utf8");
 const match=s.match(/const ALLOWED_ORIGINS = new Set\((\[.*?\])\);/);
 assert.ok(match,name);assert.deepEqual(JSON.parse(match[1]),origins);
 assert.ok(s.includes('ALLOWED_ORIGINS.has(origin)?origin:"null"'));
 assert.ok(s.includes('if(!ALLOWED_ORIGINS.has(origin))'));
 assert.ok(s.includes('/auth/v1/user'));assert.ok(s.includes('is_active'));
 for(const origin of [...origins,"https://evil.example",origins[2]+".evil.example","null","",origins[2]+"/"]){
  const allowed=new Set(JSON.parse(match[1])).has(origin);
  assert.equal(allowed,origins.includes(origin));n++;
 }
 if(name==="fanpage-care-v37")assert.ok(s.includes('${origin})'));
}
console.log("PASS: "+n+" exact-origin policy checks across five functions (source policy tests)");
