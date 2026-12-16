import {validAsset as productionAsset,UUID,HASH} from "./media-v39-policy.js";
// The shared server/client production policy stays byte-identical. The separate Preview-only adapter permits the synthetic bucket on its exact authorized origin.
export function validAsset(itemId,asset,origin=typeof location==="undefined"?"":location.origin){
 if(productionAsset(itemId,asset))return true;
 return ["https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-26--tpbank-ai-fanpage-manager.netlify.app"].includes(origin)&&asset?.type==="image"&&asset.bucket==="fanpage-v52-preview-media"&&UUID.test(itemId)&&typeof asset.path==="string"&&asset.path.startsWith(itemId+"/")&&HASH.test(asset.sha256||"")&&new RegExp("^"+asset.sha256+"\\.(png|jpg|webp)$").test(asset.path.slice(itemId.length+1));
}
