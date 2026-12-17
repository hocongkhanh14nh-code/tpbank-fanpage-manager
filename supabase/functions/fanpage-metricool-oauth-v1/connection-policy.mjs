export function connectionPlan(row,now,force=false){
 if(!row)return "DISCONNECTED";
 if(!Number.isFinite(now))throw Error("INVALID_CLOCK");
 if(row.status==="reauth_required")return "REAUTH_REQUIRED";
 if(row.status==="authorizing"||row.status==="refreshing"){
  if(!Number.isFinite(Date.parse(row.lease_until))||Date.parse(row.lease_until)<=now)return "EXPIRE";
  return "BUSY";
 }
 if(row.status!=="connected"||row.scope!=="mcp:read"||row.brand_id!=="8579822"||row.page_id!=="103251161490806")return "INVALID";
 const expiry=Date.parse(row.expires_at);
 if(!Number.isFinite(expiry))return "INVALID";
 return force||expiry<=now+120000?"REFRESH":"CONNECTED";
}
export function credentialRecord(token,proof,clientId,tokenEndpoint,now){
 if(token?.scope!=="mcp:read"||token.token_type?.toLowerCase()!=="bearer"||typeof token.access_token!=="string"||!token.access_token||token.access_token.length>32768||typeof token.refresh_token!=="string"||!token.refresh_token||token.refresh_token.length>32768||!Number.isSafeInteger(token.expires_in)||token.expires_in<1||token.expires_in>31536000||typeof clientId!=="string"||!clientId||clientId.length>1024||typeof tokenEndpoint!=="string"||!tokenEndpoint||!Number.isFinite(now))throw Error("PERSISTENT_TOKEN_INVALID");
 if(proof?.brandVerified!==true||proof.brandId!=="8579822"||proof.pageId!=="103251161490806"||proof.timezone!=="Asia/Ho_Chi_Minh")throw Error("DESTINATION_NOT_VERIFIED");
 return {scope:"mcp:read",access_token:token.access_token,refresh_token:token.refresh_token,clientId,tokenEndpoint,expiresAt:new Date(now+token.expires_in*1000).toISOString()};
}
