// Offline scoring only; predictions must come from a separately approved model run.
// Usage: node tests/smart-ai/score-intents.mjs predictions.json
import {readFileSync} from 'node:fs';
const cases=JSON.parse(readFileSync(new URL('./intent-corpus.vi.json',import.meta.url),'utf8')).cases;
if(!process.argv[2])throw Error('Provide independently generated predictions JSON');
const predictions=JSON.parse(readFileSync(process.argv[2],'utf8'));
if(!Array.isArray(predictions)||predictions.length!==cases.length)throw Error('Incomplete predictions');
const byId=new Map(predictions.map(p=>[p.id,p]));
if(byId.size!==cases.length||cases.some(c=>!byId.has(c.id)))throw Error('Invalid or duplicate case IDs');
let pass=true;
for(const channel of ['messenger','comment']){
 const subset=cases.filter(c=>c.channel===channel);
 const errors=subset.filter(c=>{const p=byId.get(c.id);return p.intent!==c.expectedIntent||p.product!==c.expectedProduct});
 const accuracy=(subset.length-errors.length)/subset.length;
 console.log(JSON.stringify({channel,total:subset.length,correct:subset.length-errors.length,accuracy,passed:accuracy>=.95,errorIds:errors.map(c=>c.id)}));
 pass&&=accuracy>=.95;
}
console.log('Candidate synthetic corpus only; human-reviewed labels, independent model execution, sensitive safety and real Meta delivery must be verified separately.');
process.exitCode=pass?0:1;
