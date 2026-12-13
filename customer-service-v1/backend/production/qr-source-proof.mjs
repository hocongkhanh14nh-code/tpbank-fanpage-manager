const qrUrl = "https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang";
const themeStart = '<script type="text/javascript">i$.merge({"ibmCfg":{"themeConfig":{"themeUniqueName":"custom.portal.theme.TPBThemev1"';
const portalDigest = /("contentHandlerURI":"\/wps\/contenthandler\/!ut\/p\/digest!)[A-Za-z0-9_-]{22}(\/")/g;
export async function sourceProof(bytes, source, finalUrl) {
  const hex = async data => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), v => v.toString(16).padStart(2, "0")).join("");
  const raw = await hex(bytes);
  if (source !== qrUrl || finalUrl !== qrUrl) return {raw, canonical: null};
  const html = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes);
  const start = html.indexOf(themeStart);
  const end = html.indexOf("</script>", start);
  if (start < 0 || start !== html.lastIndexOf(themeStart) || end < 0) return {raw, canonical:null};
  const script = html.slice(start,end);
  if (Array.from(script.matchAll(portalDigest)).length !== 1) return {raw, canonical:null};
  const canonical = html.slice(0,start) + script.replace(portalDigest, "$1{portal-digest}$2") + html.slice(end);
  return {raw, canonical:await hex(new TextEncoder().encode(canonical))};
}
export function matchesProof(record, proof) {
  return record.source_hash === proof.raw || (proof.canonical !== null && record.scope?.qr_portal_digest_v1 === proof.canonical);
}
