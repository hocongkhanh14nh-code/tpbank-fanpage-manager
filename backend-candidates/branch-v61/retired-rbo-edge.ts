// Retired by Owner scope V6.1; no cross-project authentication or writes.
Deno.serve(req=>{
 const origin=req.headers.get("origin")||"",allowed="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
 const headers={"Access-Control-Allow-Origin":origin===allowed?allowed:"null","Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
 if(origin===allowed&&req.method==="OPTIONS")return new Response(null,{status:204,headers});
 return new Response(JSON.stringify({ok:false,reason:"branch_rbo_retired",previewOnly:true,liveAssign:false,send:false}),{status:origin===allowed?410:403,headers});
});