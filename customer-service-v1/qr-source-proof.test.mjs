import assert from "node:assert/strict";
import test from "node:test";
import { matchesProof, sourceProof } from "./backend/production/qr-source-proof.mjs";

const qrUrl = "https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang";
const encode = new TextEncoder();
const render = (digest, content = "QR Vạn năng hỗ trợ thanh toán đa quốc gia.") =>
  encode.encode('<script type="text/javascript">i$.merge({"ibmCfg":{"themeConfig":{"themeUniqueName":"custom.portal.theme.TPBThemev1","contentHandlerURI":"/wps/contenthandler/!ut/p/digest!' + digest + '/"}}});</script><p>' + content + "</p>");

test("QR review ignores only the observed IBM Portal digest change", async () => {
  const original = await sourceProof(render("A".repeat(22)), qrUrl, qrUrl);
  const refreshed = await sourceProof(render("B".repeat(22)), qrUrl, qrUrl);
  assert.ok(original.canonical);
  assert.notEqual(original.raw, refreshed.raw);
  assert.equal(original.canonical, refreshed.canonical);

  const legacy = { source_hash: original.raw };
  assert.ok(matchesProof(legacy, original));
  assert.ok(!matchesProof(legacy, refreshed));

  const verified = { ...legacy, scope: { qr_portal_digest_v1: original.canonical } };
  assert.ok(matchesProof(verified, refreshed));

  const alteredContent = await sourceProof(render("B".repeat(22), "QR Vạn năng chỉ hỗ trợ thanh toán trong nước."), qrUrl, qrUrl);
  assert.ok(!matchesProof(verified, alteredContent));

  const redirected = await sourceProof(render("B".repeat(22)), qrUrl, qrUrl + "/other");
  assert.equal(redirected.canonical, null);
  assert.ok(!matchesProof(verified, redirected));
});
