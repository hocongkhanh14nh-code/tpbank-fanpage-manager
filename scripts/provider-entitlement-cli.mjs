import {probeProvider} from "./provider-entitlement.mjs";
if(process.env.TPBANK_PUBLIC_PROVIDER_QA!=="1"||process.argv.length!==3||!["groq","openai"].includes(process.argv[2])){console.error("Read-only provider QA not authorized.");process.exitCode=2;}
else{
 const p=process.argv[2];
 const r=await probeProvider({provider:p,apiKey:process.env[p==="groq"?"TPBANK_GROQ_QA_KEY":"TPBANK_OPENAI_QA_KEY"]});
 console.log(JSON.stringify(r));
 if(r.reason!=="models_listed")process.exitCode=1;
}
