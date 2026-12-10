import {readFileSync} from "node:fs";
import {classifyV2} from "../../supabase/functions/fanpage-webhook-v38/intent-v2.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).cases;
let passed=true;
for(const [scope,cases] of [["development",read("./intent-corpus.vi.json")],["challenge",read("./intent-challenge-v2.json")]]){
 for(const channel of ["messenger","comment"]){
  const subset=cases.filter(c=>c.channel===channel);let correct=0,criticalErrors=0;
  for(const c of subset){const p=classifyV2(c.text,c.postText);correct+=Number(p.intent===c.expectedIntent&&p.product===c.expectedProduct);criticalErrors+=Number(["decline","complaint"].includes(c.expectedIntent)&&p.intent!==c.expectedIntent);}
  const accuracy=correct/subset.length;passed&&=accuracy>=.95&&criticalErrors===0;
  console.log(JSON.stringify({scope,channel,total:subset.length,correct,accuracy,criticalErrors}));
 }
}
console.log(JSON.stringify({qualityGate:passed?"SYNTHETIC_PASS":"HOLD",liveEnabled:false,externalCalls:0,independentlyHumanReviewed:false,modelAccuracyMeasured:false}));
if(process.argv.includes("--acceptance")&&!passed)process.exitCode=1;
