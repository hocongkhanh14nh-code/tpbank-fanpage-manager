// meta-connect – kết nối Facebook Page cho TPBANK AI FANPAGE MANAGER (STAGING).
// Nguyên tắc: App Secret và mọi token chỉ ở máy chủ; token lưu trong Supabase Vault; không ghi token vào log;
// trình duyệt chỉ nhận trạng thái kết nối, không bao giờ nhận token.
//
// Đường dẫn:
//   POST /meta-connect                 – API cho PWA (cần đăng nhập + fanpage.members)
//   GET  /meta-connect/callback        – OAuth Redirect URI (khai báo trong Facebook Login)
//   POST /meta-connect/deauthorize     – Deauthorize Callback URL (Meta gọi khi người dùng gỡ app)
//   POST /meta-connect/data-deletion   – Data Deletion Request URL
//   GET  /meta-connect/deletion-status – trang trạng thái yêu cầu xoá dữ liệu
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.7";

const API_VERSION = "meta-connect v1 (2026-12-05)";
const PROJECT_URL = Deno.env.get("SUPABASE_URL") ?? "";
const AUTH_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? (() => {
  try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default ?? ""; } catch { return ""; }
})();
const DATABASE_URL = Deno.env.get("SUPABASE_DB_URL") ?? "";
const APP_ID = Deno.env.get("META_APP_ID") || "1563133192319503";
const APP_SECRET = Deno.env.get("META_APP_SECRET") ?? "";
const GRAPH_VERSION = Deno.env.get("META_GRAPH_VERSION") || "v26.0";
const LOGIN_CONFIG_ID = Deno.env.get("META_LOGIN_CONFIG_ID") ?? "";
// Quyền tối thiểu cho: đọc danh sách Page, đọc thông tin/tương tác, đăng bài. Bình luận/Insights bổ sung khi có yêu cầu.
const SCOPES = (Deno.env.get("META_SCOPES") || "pages_show_list,pages_read_engagement,pages_manage_posts")
  .split(",").map((s) => s.trim()).filter(Boolean);
const REDIRECT_URI = `${PROJECT_URL}/functions/v1/meta-connect/callback`;
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

const allowedOrigins = new Set([
  "https://hocongkhanh14nh-code.github.io",
  "https://tpbank-ai-fanpage-manager.netlify.app",
  "https://deploy-preview-1--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

let db: any = null;
function getDb() {
  if (!DATABASE_URL) throw new Error("DATABASE_URL_NOT_CONFIGURED");
  if (!db) db = postgres(DATABASE_URL, { ssl: "require", max: 1, prepare: false, connect_timeout: 10, idle_timeout: 20 });
  return db;
}
function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function json(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function redirect(url: string) {
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
const enc = new TextEncoder();
function hex(buf: ArrayBuffer) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function sha256(text: string) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(text))); }
async function hmacSha256(key: string, data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(s: string) {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}
function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}

type GraphResult = { ok: boolean; status: number; data: any; error: { code?: number; subcode?: number; type?: string; message?: string; fbtrace_id?: string } | null };
// Gọi Graph API phía máy chủ. Có appsecret_proof khi dùng token người dùng/Page. Không bao giờ log tham số.
async function graph(path: string, params: Record<string, string>, token?: string, method = "GET"): Promise<GraphResult> {
  const q = new URLSearchParams(params);
  if (token) {
    q.set("access_token", token);
    q.set("appsecret_proof", hex((await hmacSha256(APP_SECRET, token)).buffer as ArrayBuffer));
  }
  const url = `${GRAPH}${path}`;
  const res = method === "GET"
    ? await fetch(`${url}?${q}`, { signal: AbortSignal.timeout(15000) })
    : await fetch(url, { method, body: q, signal: AbortSignal.timeout(15000) });
  let data: any = null;
  try { data = await res.json(); } catch { data = null; }
  const e = data?.error;
  return {
    ok: res.ok && !e, status: res.status, data,
    error: e ? {
      code: e.code,
      subcode: e.error_subcode,
      type: e.type,
      message: String(e.message ?? "").slice(0, 300),
      fbtrace_id: typeof e.fbtrace_id === "string" ? e.fbtrace_id.slice(0, 80) : undefined,
    } : null,
  };
}
function appToken() { return `${APP_ID}|${APP_SECRET}`; }

async function authenticate(req: Request) {
  const authorization = req.headers.get("authorization") ?? "";
  if (!/^Bearer\s+\S+$/i.test(authorization) || !PROJECT_URL || !AUTH_KEY) return null;
  const response = await fetch(`${PROJECT_URL}/auth/v1/user`, {
    headers: { apikey: AUTH_KEY, authorization }, signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const user = await response.json();
  if (typeof user?.id !== "string" || !user.id) return null;
  return { id: user.id as string, email: typeof user.email === "string" ? user.email.toLowerCase() : null };
}

const ADMINS = ["owner", "admin"];
const READERS = ["owner", "admin", "editor", "approver", "analyst", "lead_manager"];

async function cleanupStates(sql: any) {
  // Xoá token người dùng tạm thời quá 30 phút chưa dùng và các state cũ.
  const stale = await sql`
    select state_hash, user_token_vault_id from fanpage.meta_oauth_states
    where created_at < now() - interval '30 minutes' and user_token_vault_id is not null
  `;
  for (const s of stale) {
    await sql`select fanpage.vault_del(${s.user_token_vault_id}::uuid)`;
    await sql`update fanpage.meta_oauth_states set user_token_vault_id = null, result = case when result = 'authorized' then 'consumed' else result end where state_hash = ${s.state_hash}`;
  }
  await sql`delete from fanpage.meta_oauth_states where created_at < now() - interval '1 day' and user_token_vault_id is null`;
}

async function latestAuthorizedState(sql: any, userId: string) {
  const rows = await sql`
    select state_hash, user_token_vault_id, fb_user_id, granted_scopes, declined_scopes, created_at
    from fanpage.meta_oauth_states
    where user_id = ${userId}::uuid and result = 'authorized' and user_token_vault_id is not null
      and created_at > now() - interval '30 minutes'
    order by created_at desc limit 1
  `;
  return rows[0] ?? null;
}

function publicAccount(a: any) {
  return {
    id: a.id, platform: a.platform, page_id: a.external_page_id, page_name: a.page_name,
    connection_status: a.connection_status, has_token: !!a.token_vault_id,
    granted_scopes: a.granted_scopes ?? [], page_tasks: a.page_tasks ?? [],
    last_checked_at: a.last_checked_at, last_error: a.last_error,
    connected_at: a.connected_at, disconnected_at: a.disconnected_at,
    token_expires_at: a.metadata?.token_expires_at ?? null,
    page_info: a.metadata?.page_info ?? null,
  };
}

function classifyGraphError(e: GraphResult["error"]) {
  if (!e) return { status: "error", reason: "UNKNOWN" };
  if (e.code === 190) return { status: "expired", reason: "TOKEN_INVALID_OR_REVOKED" };
  if (e.code === 10 || (e.code && e.code >= 200 && e.code < 300)) return { status: "error", reason: "PERMISSION_MISSING" };
  if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613) return { status: "error", reason: "RATE_LIMITED" };
  return { status: "error", reason: `GRAPH_${e.code ?? "ERR"}` };
}

async function removeTokensForFbUser(sql: any, fbUserId: string) {
  const accounts = await sql`select id, token_vault_id from fanpage.publishing_accounts where fb_user_id = ${fbUserId} and token_vault_id is not null`;
  for (const a of accounts) await sql`select fanpage.vault_del(${a.token_vault_id}::uuid)`;
  await sql`
    update fanpage.publishing_accounts
    set token_vault_id = null, connection_status = 'not_connected', disconnected_at = now(),
        last_error = 'Người dùng đã gỡ quyền ứng dụng trên Facebook', updated_at = now()
    where fb_user_id = ${fbUserId}
  `;
  const states = await sql`select state_hash, user_token_vault_id from fanpage.meta_oauth_states where fb_user_id = ${fbUserId} and user_token_vault_id is not null`;
  for (const s of states) await sql`select fanpage.vault_del(${s.user_token_vault_id}::uuid)`;
  await sql`delete from fanpage.meta_oauth_states where fb_user_id = ${fbUserId}`;
  return accounts.length;
}

async function parseSignedRequest(req: Request) {
  if (!APP_SECRET) return null;
  const form = await req.formData().catch(() => null);
  const signed = form?.get("signed_request");
  if (typeof signed !== "string" || !signed.includes(".")) return null;
  const [sig, payload] = signed.split(".", 2);
  const expected = await hmacSha256(APP_SECRET, payload);
  if (!timingSafeEqual(b64urlDecode(sig), expected)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (String(data.algorithm).toUpperCase() !== "HMAC-SHA256" || typeof data.user_id !== "string") return null;
    return data;
  } catch { return null; }
}

// ---------- OAuth callback (GET, trình duyệt được Meta chuyển về) ----------
async function handleCallback(url: URL) {
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  const metaError = url.searchParams.get("error") ?? url.searchParams.get("error_reason");
  if (!state || state.length > 200) return new Response("Yêu cầu không hợp lệ.", { status: 400 });
  const sql = getDb();
  const stateHash = await sha256(state);
  // Dùng một lần: đánh dấu used_at nguyên tử.
  const rows = await sql`
    update fanpage.meta_oauth_states set used_at = now()
    where state_hash = ${stateHash} and used_at is null and expires_at > now()
    returning user_id, return_origin
  `;
  const st = rows[0];
  if (!st) return new Response("Phiên kết nối đã hết hạn hoặc đã được dùng. Hãy quay lại ứng dụng và bấm Kết nối lại.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const back = (status: string) => redirect(`${st.return_origin}/?meta=${encodeURIComponent(status)}#ket-noi-facebook`);
  const fail = async (codeName: string) => {
    await sql`update fanpage.meta_oauth_states set result = 'error', error_code = ${codeName} where state_hash = ${stateHash}`;
    return back(codeName.toLowerCase());
  };
  if (metaError || !code) return await fail("DENIED");
  if (!APP_SECRET) return await fail("SERVER_NOT_CONFIGURED");

  const short = await graph("/oauth/access_token", { client_id: APP_ID, client_secret: APP_SECRET, redirect_uri: REDIRECT_URI, code });
  if (!short.ok || typeof short.data?.access_token !== "string") {
    console.error("meta callback: code exchange failed", short.error?.code, short.error?.type);
    return await fail("CODE_EXCHANGE_FAILED");
  }
  const long = await graph("/oauth/access_token", {
    grant_type: "fb_exchange_token", client_id: APP_ID, client_secret: APP_SECRET, fb_exchange_token: short.data.access_token,
  });
  const userToken: string = long.ok && typeof long.data?.access_token === "string" ? long.data.access_token : short.data.access_token;
  const me = await graph("/me", { fields: "id" }, userToken);
  if (!me.ok || typeof me.data?.id !== "string") return await fail("PROFILE_FAILED");
  const perms = await graph("/me/permissions", {}, userToken);
  const list: any[] = Array.isArray(perms.data?.data) ? perms.data.data : [];
  const granted = list.filter((p) => p.status === "granted").map((p) => String(p.permission));
  const declined = list.filter((p) => p.status !== "granted").map((p) => String(p.permission));
  const vaultId = (await sql`select fanpage.vault_put(${userToken}, ${"fanpage_meta_user_" + stateHash.slice(0, 16)}, 'Meta user token tạm thời (xoá sau khi chọn Page)') as id`)[0].id;
  await sql`
    update fanpage.meta_oauth_states
    set result = 'authorized', user_token_vault_id = ${vaultId}::uuid, fb_user_id = ${me.data.id},
        granted_scopes = ${granted}, declined_scopes = ${declined}
    where state_hash = ${stateHash}
  `;
  return back("authorized");
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const origin = req.headers.get("origin");

  try {
    if (req.method === "GET" && path.endsWith("/callback")) return await handleCallback(url);

    if (req.method === "GET" && path.endsWith("/deletion-status")) {
      const code = (url.searchParams.get("code") ?? "").slice(0, 64).replace(/[^A-Za-z0-9_-]/g, "");
      return new Response(
        `Mã yêu cầu: ${code || "(không có)"}\nDữ liệu kết nối Facebook (token, liên kết tài khoản) của người dùng đã được xoá ngay khi nhận yêu cầu.\nTPBANK AI FANPAGE MANAGER – TPBank Phú Quốc.`,
        { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } },
      );
    }

    if (req.method === "POST" && (path.endsWith("/deauthorize") || path.endsWith("/data-deletion"))) {
      const data = await parseSignedRequest(req);
      if (!data) return new Response("invalid signed_request", { status: 400 });
      const removed = await removeTokensForFbUser(getDb(), data.user_id);
      console.log("meta signed_request processed", path.endsWith("/deauthorize") ? "deauthorize" : "data-deletion", "accounts:", removed);
      if (path.endsWith("/deauthorize")) return new Response("ok", { status: 200 });
      const confirmation = randomToken(12);
      return new Response(JSON.stringify({
        url: `${PROJECT_URL}/functions/v1/meta-connect/deletion-status?code=${confirmation}`,
        confirmation_code: confirmation,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  } catch (error) {
    console.error("meta-connect public endpoint failed", error instanceof Error ? error.message : "unknown");
    return new Response("Lỗi máy chủ.", { status: 500 });
  }

  // ---------- API cho PWA ----------
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(405, { error: "Chỉ hỗ trợ POST." }, origin);
  if (!origin || !allowedOrigins.has(origin)) return json(403, { error: "Nguồn truy cập không được phép." }, origin);

  let user: { id: string; email: string | null } | null = null;
  let member: any = null;
  try {
    user = await authenticate(req);
    if (!user) return json(401, { error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." }, origin);
    member = (await getDb()`select user_id, role, is_active from fanpage.members where user_id = ${user.id}::uuid limit 1`)[0] ?? null;
    if (!member || !member.is_active) return json(403, { error: "Tài khoản chưa được cấp quyền.", code: "MEMBERSHIP_REQUIRED" }, origin);
  } catch (error) {
    console.error("meta-connect auth failed", error instanceof Error ? error.message : "unknown");
    return json(503, { error: "Không thể xác minh quyền truy cập." }, origin);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 5000) return json(413, { error: "Yêu cầu quá lớn." }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("BAD_JSON");
  } catch {
    return json(400, { error: "JSON không hợp lệ." }, origin);
  }
  const action = typeof body.action === "string" ? body.action : "";
  const isAdmin = ADMINS.includes(member.role);
  const isReader = READERS.includes(member.role);
  const sql = getDb();
  const needSecret = () => !APP_SECRET
    ? json(503, { error: "Máy chủ chưa có META_APP_SECRET. Chủ dự án cần thêm secret này trong Supabase → Edge Functions → Secrets.", code: "SERVER_NOT_CONFIGURED" }, origin)
    : null;

  try {
    if (action === "status") {
      if (!isReader) return json(403, { error: "Không có quyền." }, origin);
      const accounts = await sql`select * from fanpage.publishing_accounts where platform = 'facebook' order by updated_at desc`;
      const pending = isAdmin ? await latestAuthorizedState(sql, user.id) : null;
      return json(200, {
        api_version: API_VERSION,
        config: {
          app_id: APP_ID, graph_version: GRAPH_VERSION, redirect_uri: REDIRECT_URI,
          deauthorize_url: `${PROJECT_URL}/functions/v1/meta-connect/deauthorize`,
          data_deletion_url: `${PROJECT_URL}/functions/v1/meta-connect/data-deletion`,
          server_secret_configured: !!APP_SECRET, login_mode: LOGIN_CONFIG_ID ? "facebook_login_for_business" : "facebook_login",
          scopes: SCOPES,
        },
        accounts: accounts.map(publicAccount),
        pending_selection: !!pending,
        can_manage: isAdmin,
      }, origin);
    }

    if (action === "start") {
      if (!isAdmin) return json(403, { error: "Chỉ owner/admin được kết nối Facebook." }, origin);
      const ns = needSecret(); if (ns) return ns;
      await cleanupStates(sql);
      const state = randomToken(32);
      await sql`insert into fanpage.meta_oauth_states (state_hash, user_id, return_origin) values (${await sha256(state)}, ${user.id}::uuid, ${origin})`;
      const q = new URLSearchParams({ client_id: APP_ID, redirect_uri: REDIRECT_URI, state, response_type: "code" });
      if (LOGIN_CONFIG_ID) q.set("config_id", LOGIN_CONFIG_ID); else q.set("scope", SCOPES.join(","));
      if (body.rerequest === true) q.set("auth_type", "rerequest");
      return json(200, { auth_url: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q}` }, origin);
    }

    if (action === "list_pages") {
      if (!isAdmin) return json(403, { error: "Không có quyền." }, origin);
      const ns = needSecret(); if (ns) return ns;
      const st = await latestAuthorizedState(sql, user.id);
      if (!st) return json(409, { error: "Chưa có phiên ủy quyền Facebook còn hiệu lực (30 phút). Hãy bấm Kết nối Facebook.", code: "NO_AUTHORIZATION" }, origin);
      const token = (await sql`select fanpage.vault_get(${st.user_token_vault_id}::uuid) as t`)[0]?.t;
      if (!token) return json(409, { error: "Phiên ủy quyền đã hết. Hãy kết nối lại.", code: "NO_AUTHORIZATION" }, origin);
      const res = await graph("/me/accounts", { fields: "id,name,category,tasks", limit: "100" }, token);
      if (!res.ok) {
        const c = classifyGraphError(res.error);
        return json(502, { error: "Facebook không trả danh sách Page.", code: c.reason, meta_error: res.error }, origin);
      }
      const pages = (res.data?.data ?? []).map((p: any) => ({
        id: String(p.id), name: String(p.name ?? ""), category: p.category ?? null,
        tasks: Array.isArray(p.tasks) ? p.tasks : [],
        can_post: Array.isArray(p.tasks) && (p.tasks.includes("CREATE_CONTENT") || p.tasks.includes("MANAGE")),
      }));
      const missing = SCOPES.filter((s) => !(st.granted_scopes ?? []).includes(s));
      return json(200, { pages, granted_scopes: st.granted_scopes ?? [], declined_scopes: st.declined_scopes ?? [], missing_scopes: missing }, origin);
    }

    if (action === "select_page") {
      if (!isAdmin) return json(403, { error: "Không có quyền." }, origin);
      const ns = needSecret(); if (ns) return ns;
      const pageId = typeof body.page_id === "string" && /^\d{5,30}$/.test(body.page_id) ? body.page_id : "";
      if (!pageId) return json(400, { error: "page_id không hợp lệ." }, origin);
      const st = await latestAuthorizedState(sql, user.id);
      if (!st) return json(409, { error: "Phiên ủy quyền đã hết. Hãy kết nối lại.", code: "NO_AUTHORIZATION" }, origin);
      const userToken = (await sql`select fanpage.vault_get(${st.user_token_vault_id}::uuid) as t`)[0]?.t;
      if (!userToken) return json(409, { error: "Phiên ủy quyền đã hết. Hãy kết nối lại.", code: "NO_AUTHORIZATION" }, origin);
      // Lấy Page access token từ chính edge /me/accounts đã dùng để liệt kê Page.
      // Không gọi trực tiếp /{page_id}; token chỉ tồn tại ở máy chủ và không đưa vào log/response.
      const res = await graph("/me/accounts", {
        fields: "id,name,access_token,tasks,category,link,fan_count,followers_count",
        limit: "100",
      }, userToken);
      if (!res.ok) {
        const meta = res.error;
        console.error("meta-connect: select_page /me/accounts failed", JSON.stringify({
          page_id: pageId,
          http_status: res.status,
          meta_code: meta?.code ?? null,
          meta_subcode: meta?.subcode ?? null,
          meta_type: meta?.type ?? null,
          meta_message: meta?.message ?? null,
          fbtrace_id: meta?.fbtrace_id ?? null,
        }));
        return json(502, {
          error: "Meta không trả được danh sách Page để lấy Page access token.",
          code: classifyGraphError(meta).reason,
          meta_error: meta,
        }, origin);
      }
      const page = (res.data?.data ?? []).find((p: any) => String(p.id) === pageId);
      if (!page) {
        console.warn("meta-connect: selected Page is not present in /me/accounts", JSON.stringify({ page_id: pageId }));
        return json(403, {
          error: "Fanpage đã chọn không còn nằm trong danh sách Page mà tài khoản Facebook được cấp quyền.",
          code: "PAGE_NOT_AVAILABLE_TO_USER",
        }, origin);
      }
      const tasks: string[] = Array.isArray(page.tasks) ? page.tasks : [];
      if (!tasks.includes("CREATE_CONTENT") && !tasks.includes("MANAGE")) {
        console.warn("meta-connect: selected Page has no publishing task", JSON.stringify({ page_id: pageId, tasks }));
        return json(403, {
          error: "Tài khoản Facebook không có quyền tạo nội dung hoặc quản lý trên Fanpage đã chọn.",
          code: "PAGE_PUBLISH_TASK_MISSING",
        }, origin);
      }
      if (typeof page.access_token !== "string" || !page.access_token) {
        console.error("meta-connect: /me/accounts did not return a Page access token", JSON.stringify({
          page_id: pageId,
          returned_fields: Object.keys(page).filter((key) => key !== "access_token"),
        }));
        return json(502, {
          error: "Meta không trả Page access token cho Fanpage đã chọn.",
          code: "PAGE_ACCESS_TOKEN_MISSING",
        }, origin);
      }
      const pageToken: string = page.access_token;
      const dbg = await graph("/debug_token", { input_token: pageToken, access_token: appToken() });
      const info = dbg.data?.data ?? {};
      if (!dbg.ok || !info.is_valid || String(info.app_id) !== APP_ID) {
        console.error("meta-connect: Page access token validation failed", JSON.stringify({
          page_id: pageId,
          http_status: dbg.status,
          meta_code: dbg.error?.code ?? null,
          meta_subcode: dbg.error?.subcode ?? null,
          meta_type: dbg.error?.type ?? null,
          meta_message: dbg.error?.message ?? null,
          fbtrace_id: dbg.error?.fbtrace_id ?? null,
          is_valid: info.is_valid ?? null,
          app_id_matches: String(info.app_id ?? "") === APP_ID,
        }));
        return json(502, {
          error: "Page access token không hợp lệ theo kiểm tra của Meta.",
          code: "PAGE_TOKEN_INVALID",
          meta_error: dbg.error,
        }, origin);
      }
      const scopes: string[] = Array.isArray(info.scopes) ? info.scopes : (st.granted_scopes ?? []);
      const expiresAt = info.expires_at && Number(info.expires_at) > 0 ? new Date(Number(info.expires_at) * 1000).toISOString() : null;
      const pageInfo = {
        name: page.name ?? null, category: page.category ?? null, link: page.link ?? null,
        fan_count: page.fan_count ?? null, followers_count: page.followers_count ?? null, fetched_at: new Date().toISOString(),
      };
      const account = await sql.begin(async (tx: any) => {
        const old = (await tx`select id, token_vault_id from fanpage.publishing_accounts where platform = 'facebook' and external_page_id = ${pageId} for update`)[0];
        const vaultId = (await tx`select fanpage.vault_put(${pageToken}, ${"fanpage_meta_page_" + pageId + "_" + Date.now()}, ${"Meta Page token – " + String(page.name ?? pageId).slice(0, 80)}) as id`)[0].id;
        const meta = JSON.stringify({ token_expires_at: expiresAt, page_info: pageInfo, data_access_expires_at: info.data_access_expires_at ?? null });
        const rows = await tx`
          insert into fanpage.publishing_accounts
            (platform, external_page_id, page_name, connection_status, token_vault_id, last_checked_at, metadata,
             connected_by, fb_user_id, granted_scopes, page_tasks, last_error, connected_at, disconnected_at, updated_at)
          values ('facebook', ${pageId}, ${page.name ?? null}, 'connected', ${vaultId}::uuid, now(), ${meta}::jsonb,
             ${user!.id}::uuid, ${st.fb_user_id}, ${scopes}, ${tasks}, null, now(), null, now())
          on conflict (platform, external_page_id) do update set
            page_name = excluded.page_name, connection_status = 'connected', token_vault_id = excluded.token_vault_id,
            last_checked_at = now(), metadata = coalesce(fanpage.publishing_accounts.metadata, '{}'::jsonb) || excluded.metadata,
            connected_by = excluded.connected_by, fb_user_id = excluded.fb_user_id, granted_scopes = excluded.granted_scopes,
            page_tasks = excluded.page_tasks, last_error = null, connected_at = now(), disconnected_at = null, updated_at = now()
          returning *
        `;
        if (old?.token_vault_id) await tx`select fanpage.vault_del(${old.token_vault_id}::uuid)`;
        await tx`select fanpage.vault_del(${st.user_token_vault_id}::uuid)`;
        await tx`update fanpage.meta_oauth_states set user_token_vault_id = null, result = 'consumed' where state_hash = ${st.state_hash}`;
        return rows[0];
      });
      console.log("meta-connect: page connected", pageId);
      return json(200, { account: publicAccount(account) }, origin);
    }

    // Chỉ đọc: kiểm tra khả năng lấy dữ liệu thực tế từ Graph API; không đăng bài.
    if (action === "read_diagnostics") {
      if (!isReader) return json(403, { error: "Không có quyền đọc dữ liệu." }, origin);
      const acc = (await sql`select * from fanpage.publishing_accounts where platform = 'facebook' and token_vault_id is not null order by updated_at desc limit 1`)[0];
      if (!acc) return json(409, { error: "Chưa kết nối Fanpage." }, origin);
      const token = (await sql`select fanpage.vault_get(${acc.token_vault_id}::uuid) as t`)[0]?.t;
      if (!token) return json(409, { error: "Token Fanpage không tồn tại." }, origin);
      const page = await graph(`/${acc.external_page_id}`, { fields: "id,name,fan_count,followers_count" }, token);
      const posts = await graph(`/${acc.external_page_id}/posts`, { fields: "id,created_time,permalink_url", limit: "5" }, token);
      const safeError = (r: GraphResult) => r.ok ? null : {
        code: r.error?.code ?? null, subcode: r.error?.subcode ?? null,
        type: r.error?.type ?? null, message: r.error?.message ?? "Meta Graph API không phản hồi",
      };
      return json(200, {
        page_name: acc.page_name, checked_at: new Date().toISOString(),
        page_read: { ok: page.ok, followers_count: page.ok ? page.data?.followers_count ?? null : null,
          fan_count: page.ok ? page.data?.fan_count ?? null : null, error: safeError(page) },
        posts_read: { ok: posts.ok, recent_posts: posts.ok && Array.isArray(posts.data?.data) ?
          posts.data.data.map((p: any) => ({ created_time: p.created_time ?? null, permalink_url: p.permalink_url ?? null })) : [],
          error: safeError(posts) },
      }, origin);
    }

    // Báo cáo 90 ngày chỉ đọc; dữ liệu không có quyền truy cập được đánh dấu thiếu, không suy diễn.
    if (action === "insights_90d") {
      if (!isReader) return json(403, { error: "Không có quyền đọc báo cáo." }, origin);
      const acc = (await sql`select * from fanpage.publishing_accounts where platform = 'facebook' and token_vault_id is not null order by updated_at desc limit 1`)[0];
      if (!acc) return json(409, { error: "Chưa kết nối Fanpage." }, origin);
      const token = (await sql`select fanpage.vault_get(${acc.token_vault_id}::uuid) as t`)[0]?.t;
      if (!token) return json(409, { error: "Không tìm thấy token." }, origin);
      const until = Math.floor(Date.now() / 1000);
      const since = until - 90 * 86400;
      const safeError = (r: GraphResult) => r.ok ? null : {
        code: r.error?.code ?? null, message: r.error?.message ?? "Graph API error",
      };
      const posts = await graph(`/${acc.external_page_id}/posts`, {
        fields: "id,created_time,permalink_url,shares,likes.summary(true).limit(0),comments.summary(true).limit(0)",
        since: String(since), until: String(until), limit: "100",
      }, token);
      const records = posts.ok && Array.isArray(posts.data?.data) ? posts.data.data.map((p: any) => ({
        created_time: p.created_time ?? null,
        permalink_url: p.permalink_url ?? null,
        likes: typeof p.likes?.summary?.total_count === "number" ? p.likes.summary.total_count : null,
        comments: typeof p.comments?.summary?.total_count === "number" ? p.comments.summary.total_count : null,
        shares: typeof p.shares?.count === "number" ? p.shares.count : null,
      })) : [];
      // Chẩn đoán độc lập với khoảng 90 ngày: tránh kết luận sai rằng Page không có bài đăng.
      const latest = await graph(`/${acc.external_page_id}/posts`, {
        fields: "id,created_time,permalink_url", limit: "5",
      }, token);
      const feed = await graph(`/${acc.external_page_id}/feed`, {
        fields: "id,created_time,permalink_url", since: String(since), until: String(until), limit: "100",
      }, token);
      const pageInsights = await graph(`/${acc.external_page_id}/insights`, {
        metric: "page_post_engagements", period: "day",
        since: String(since), until: String(until),
      }, token);
      const insightValues = pageInsights.ok && Array.isArray(pageInsights.data?.data)
        ? pageInsights.data.data.map((m: any) => ({
          name: m.name, period: m.period,
          values: Array.isArray(m.values) ? m.values.map((v: any) => ({
            end_time: v.end_time, value: typeof v.value === "number" ? v.value : null,
          })) : [],
        })) : [];
      return json(200, {
        page_name: acc.page_name, checked_at: new Date().toISOString(),
        period: { since: new Date(since * 1000).toISOString(), until: new Date(until * 1000).toISOString() },
        posts: { ok: posts.ok, records, has_more: !!posts.data?.paging?.next,
          error: safeError(posts) },
        page_insights: { ok: pageInsights.ok, metrics: insightValues, error: safeError(pageInsights) },
        diagnostics: {
          latest_posts: { ok: latest.ok, count: Array.isArray(latest.data?.data) ? latest.data.data.length : null,
            latest_date: latest.data?.data?.[0]?.created_time ?? null, error: safeError(latest) },
          feed_90d: { ok: feed.ok, count: Array.isArray(feed.data?.data) ? feed.data.data.length : null,
            has_more: !!feed.data?.paging?.next, error: safeError(feed) },
          insights_values_count: insightValues.reduce((n: number, m: any) => n + m.values.length, 0),
        },

        note: "Tối đa 100 bài đầu tiên; nếu has_more=true, số liệu bài đăng chưa đầy đủ. Không suy diễn reach, impressions hoặc giờ đăng tối ưu khi thiếu dữ liệu.",
      }, origin);
    }

    if (action === "check") {
      if (!isReader) return json(403, { error: "Không có quyền." }, origin);
      const ns = needSecret(); if (ns) return ns;
      const id = typeof body.id === "string" ? body.id : "";
      const acc = (await sql`select * from fanpage.publishing_accounts where id::text = ${id} and platform = 'facebook'`)[0];
      if (!acc) return json(404, { error: "Không tìm thấy kết nối." }, origin);
      if (!acc.token_vault_id) return json(409, { error: "Kết nối chưa có token. Hãy kết nối lại.", code: "NOT_CONNECTED", account: publicAccount(acc) }, origin);
      const token = (await sql`select fanpage.vault_get(${acc.token_vault_id}::uuid) as t`)[0]?.t;
      const dbg = await graph("/debug_token", { input_token: token ?? "", access_token: appToken() });
      const info = dbg.data?.data ?? {};
      let status = "connected";
      let lastError: string | null = null;
      let pageInfo: any = null;
      if (!dbg.ok || !info.is_valid) {
        status = "expired";
        lastError = "Token không còn hiệu lực (hết hạn, bị thu hồi hoặc mật khẩu Facebook đã đổi).";
      } else {
        const page = await graph(`/${acc.external_page_id}`, { fields: "id,name,link,fan_count,followers_count" }, token);
        if (page.ok) pageInfo = { ...page.data, fetched_at: new Date().toISOString() };
        else { const c = classifyGraphError(page.error); status = c.status; lastError = `${c.reason}: ${page.error?.message ?? ""}`.slice(0, 300); }
      }
      const scopes: string[] = Array.isArray(info.scopes) ? info.scopes : (acc.granted_scopes ?? []);
      const meta = JSON.stringify({
        ...(pageInfo ? { page_info: pageInfo } : {}),
        token_expires_at: info.expires_at && Number(info.expires_at) > 0 ? new Date(Number(info.expires_at) * 1000).toISOString() : null,
      });
      const updated = (await sql`
        update fanpage.publishing_accounts
        set connection_status = ${status}, last_error = ${lastError}, last_checked_at = now(), granted_scopes = ${scopes},
            page_name = coalesce(${pageInfo?.name ?? null}, page_name),
            metadata = coalesce(metadata, '{}'::jsonb) || ${meta}::jsonb, updated_at = now()
        where id = ${acc.id}::uuid returning *
      `)[0];
      return json(200, { account: publicAccount(updated), missing_scopes: SCOPES.filter((s) => !scopes.includes(s)) }, origin);
    }

    if (action === "disconnect") {
      if (!isAdmin) return json(403, { error: "Chỉ owner/admin được ngắt kết nối." }, origin);
      const id = typeof body.id === "string" ? body.id : "";
      const updated = await sql.begin(async (tx: any) => {
        const acc = (await tx`select id, token_vault_id from fanpage.publishing_accounts where id::text = ${id} and platform = 'facebook' for update`)[0];
        if (!acc) return null;
        if (acc.token_vault_id) await tx`select fanpage.vault_del(${acc.token_vault_id}::uuid)`;
        return (await tx`
          update fanpage.publishing_accounts
          set token_vault_id = null, connection_status = 'not_connected', disconnected_at = now(),
              last_error = null, updated_at = now()
          where id = ${acc.id}::uuid returning *
        `)[0];
      });
      if (!updated) return json(404, { error: "Không tìm thấy kết nối." }, origin);
      console.log("meta-connect: page disconnected", updated.external_page_id);
      return json(200, { account: publicAccount(updated) }, origin);
    }

    return json(400, { error: "Thao tác không được hỗ trợ." }, origin);
  } catch (error) {
    console.error("meta-connect failed", action, error instanceof Error ? error.message : "unknown");
    return json(500, { error: "Có lỗi khi xử lý kết nối Facebook." }, origin);
  }
});
