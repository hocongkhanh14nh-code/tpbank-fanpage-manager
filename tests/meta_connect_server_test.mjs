import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
const env = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_DB_URL: "postgres://fake", META_APP_SECRET: "s3cret" };
let handler; const queries = [];
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
// SQL giả: ghi nhận câu lệnh, trả rỗng (state không tồn tại)
const fakeSql = (strings, ...vals) => { queries.push(strings.join("?")); return Promise.resolve([]); };
fakeSql.begin = async (fn) => fn(fakeSql);
globalThis.__pg = () => fakeSql;
const fetched = [];
globalThis.fetch = async (url) => {
  fetched.push(String(url));
  assert.equal(String(url), `${env.SUPABASE_URL}/auth/v1/user`, "Unexpected outbound request");
  return new Response("{}", { status: 401 });
};

const entrypoint = new URL("../supabase/functions/meta-connect/index.ts", import.meta.url);
const runtimeTypes = "data:text/javascript,export%20{}";
const postgresStub = "data:text/javascript,export%20default%20globalThis.__pg";
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL !== entrypoint.href) return nextResolve(specifier, context);
    if (specifier === "jsr:@supabase/functions-js/edge-runtime.d.ts") {
      return { url: runtimeTypes, shortCircuit: true };
    }
    if (specifier === "npm:postgres@3.4.7") {
      return { url: postgresStub, shortCircuit: true };
    }
    throw new Error("Unexpected Meta Connect dependency. Review its isolation before testing.");
  },
  load(url, context, nextLoad) {
    if (url !== entrypoint.href) return nextLoad(url, context);
    return {
      format: "module",
      source: stripTypeScriptTypes(readFileSync(entrypoint, "utf8")),
      shortCircuit: true,
    };
  },
});
try {
  await import(entrypoint.href);
} finally {
  hooks.deregister();
}
assert.equal(typeof handler, "function", "Meta Connect must register a request handler");
const B = "https://x.supabase.co/functions/v1/meta-connect";
const PREV = "https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app";
let n = 0, ok = 0;
async function t(name, req, expect) {
  const r = await handler(req); const body = await r.text(); n++;
  const pass = await expect(r, body); if (pass) ok++;
  console.log((pass ? "PASS " : "FAIL ") + name + (pass ? "" : ` — HTTP ${r.status}`));
}
const sign = (obj, key = "s3cret") => { const p = Buffer.from(JSON.stringify(obj)).toString("base64url"); const s = crypto.createHmac("sha256", key).update(p).digest("base64url"); return `${s}.${p}`; };
const form = (sr) => new URLSearchParams({ signed_request: sr });
await t("POST không Origin → 403", new Request(B, { method: "POST", body: "{}" }), (r) => r.status === 403);
await t("POST Origin lạ → 403 & CORS null", new Request(B, { method: "POST", headers: { Origin: "https://evil.example" }, body: "{}" }), (r) => r.status === 403 && r.headers.get("access-control-allow-origin") === "null");
await t("Preflight Preview → cho phép đúng origin", new Request(B, { method: "OPTIONS", headers: { Origin: PREV } }), (r) => r.headers.get("access-control-allow-origin") === PREV);
await t("Không JWT → 401", new Request(B, { method: "POST", headers: { Origin: PREV }, body: '{"action":"status"}' }), (r) => r.status === 401);
await t("JWT sai (Auth từ chối) → 401", new Request(B, { method: "POST", headers: { Origin: PREV, Authorization: "Bearer bad" }, body: '{"action":"start"}' }), (r) => r.status === 401);
await t("GET API → 405", new Request(B, { headers: { Origin: PREV } }), (r) => r.status === 405);
await t("Callback thiếu state → 400", new Request(B + "/callback?code=x"), (r) => r.status === 400);
await t("Callback state giả/hết hạn → 400, không gọi Meta", new Request(B + "/callback?state=fake&code=x"), (r, b) => r.status === 400 && !fetched.some((u) => u.includes("graph.facebook.com")));
await t("Deauthorize chữ ký sai → 400", new Request(B + "/deauthorize", { method: "POST", body: form(sign({ algorithm: "HMAC-SHA256", user_id: "1" }, "wrong")) }), (r) => r.status === 400);
await t("Data deletion chữ ký sai → 400", new Request(B + "/data-deletion", { method: "POST", body: form("abc.def") }), (r) => r.status === 400);
await t("Deauthorize chữ ký đúng → 200 + xoá token theo fb_user_id", new Request(B + "/deauthorize", { method: "POST", body: form(sign({ algorithm: "HMAC-SHA256", user_id: "42" })) }), (r) => r.status === 200 && queries.some((q) => q.includes("token_vault_id = null")));
await t("Data deletion chữ ký đúng → JSON url + confirmation_code", new Request(B + "/data-deletion", { method: "POST", body: form(sign({ algorithm: "HMAC-SHA256", user_id: "42" })) }), (r, b) => { try { const j = JSON.parse(b); return r.status === 200 && j.url.includes("/deletion-status?code=") && j.confirmation_code.length >= 12; } catch { return false; } });
await t("deletion-status lọc ký tự lạ", new Request(B + "/deletion-status?code=a<script>b"), (r, b) => r.status === 200 && !b.includes("<script>"));
console.log(`\nTổng: ${ok}/${n} PASS`);
assert.equal(ok, n, "Meta Connect regression failed");
assert.deepEqual(fetched, [`${env.SUPABASE_URL}/auth/v1/user`], "Only the synthetic Auth check may use fetch");
