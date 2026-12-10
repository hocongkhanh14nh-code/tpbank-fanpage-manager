import {readFileSync} from 'node:fs';
import {localIntent} from '../../supabase/functions/fanpage-webhook-v38/local-intent-baseline.mjs';
const cases=JSON.parse(readFileSync(new URL('./intent-corpus.vi.json',import.meta.url),'utf8')).cases;
let pass=true;
for(const channel of ['messenger','comment']){
 const subset=cases.filter(c=>c.channel===channel);let correct=0,unknown=0;const byIntent={};
 for(const c of subset){const r=localIntent(c.text,c.postText);const match=r.intent===c.expectedIntent&&r.product===c.expectedProduct;correct+=Number(match);unknown+=Number(r.intent==='unknown');const a=byIntent[c.expectedIntent]??={total:0,correct:0};a.total++;a.correct+=Number(match);}
 const accuracy=correct/subset.length;pass&&=accuracy>=.95;console.log(JSON.stringify({channel,total:subset.length,correct,unknown,accuracy,byIntent}));
}
console.log(JSON.stringify({scope:'synthetic_corpus_rule_baseline',accuracyGate:pass?'PASS':'HOLD',liveEnabled:false,externalCalls:0,modelAccuracyMeasured:false}));
// Report-only in Preview; explicit acceptance mode fails closed below threshold.
if(process.argv.includes('--acceptance')&&!pass)process.exitCode=1;
