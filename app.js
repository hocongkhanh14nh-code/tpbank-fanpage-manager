// Fanpage Manager – ứng dụng duyệt bài (PWA) cho TPBank Phú Quốc.
// Nối vào Edge Function fanpage-ai (v9) trên Supabase STAGING. Mọi quyền và chốt chặn do máy chủ quyết định;
// kiểm tra ở giao diện chỉ để hướng dẫn người dùng sớm hơn.
import { CONFIG } from "./config.js";
import { COMMAND_QA } from "./command-qa-config.js";
import { createCalendar } from "./calendar.js";
import { createFacebookPanel, analyticsOverview } from "./facebook.js";
import { createRelaunchPanel } from "./relaunch.js";
import { BRAND_LOGO } from "./brand-logo.js";
import {renderCare,lifecyclePanel,policyPanel} from "./care-center.js";
import {automationPanel} from "./auto-control.js";
import {schedulePanel} from "./publishing-v43.js";
import {publishingLab} from "./publish-qa-v44.js";
import {livePublishing as internalPublishing} from "./publish-live-internal.js";
import {schedulerModeOf} from "./scheduler-capability.mjs";
import {batchMediaPanel,originalImagePanel,verifyRequiredImages} from "./media-v39.js";
import {ORIGINALS,requiresImage,normalizedAssets,imageLink,visibleImageLinks} from "./media-v39-policy.js";
import {validAsset} from "./preview-media-policy.js";
import {commandCenter} from "./agent-command-ui.js";
import {directorV4Panel} from "./agent-command-v4-ui.mjs";

const FN_URL = `${CONFIG.supabaseUrl}/functions/v1/${CONFIG.functionName}`;
const OWNER_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-owner-v36`;
const SKILL_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-marketing-skill-v13`;
const CARE_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-care-v37`;
const CARE_STATUS_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-care-v1-prod-status`;
const COMMAND_REVIEW_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-command-review-v1`;
const DIRECTOR_V4_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-director-v4`;
const PUBLISH_PREFLIGHT_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-publish-v43`;
const LIVE_PUBLISH_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-publish-live-v45`;
const LIVE_ORIGIN = location.origin==="https://tpbank-ai-fanpage-manager.netlify.app";
const COMMAND_QA_ACTIVE = COMMAND_QA?.origin === location.origin;
const AUTH_CONFIG = COMMAND_QA_ACTIVE ? COMMAND_QA : CONFIG;
const COMMAND_QA_FN = COMMAND_QA_ACTIVE && COMMAND_QA.supabaseUrl ? `${COMMAND_QA.supabaseUrl}/functions/v1/fanpage-command-review-v1` : null;
const RELEASE_PREVIEW=location.origin==="https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app";
const ISOLATED_PREVIEW=RELEASE_PREVIEW||["https://deploy-preview-15--tpbank-ai-fanpage-manager.netlify.app","https://deploy-preview-16--tpbank-ai-fanpage-manager.netlify.app"].includes(location.origin);
// Candidate supports only the canonical Production and isolated Preview origins, plus the existing local QA harness.
const APP_ORIGIN_ALLOWED=COMMAND_QA ? COMMAND_QA_ACTIVE : LIVE_ORIGIN||ISOLATED_PREVIEW||location.origin==="http://127.0.0.1:4173";
const UNSUPPORTED_ORIGIN_MESSAGE="Tên miền chưa được cấp phép. Hãy mở ứng dụng từ địa chỉ Production hoặc Preview #16 chính thức.";
const PREVIEW_FN_URL=`${CONFIG.supabaseUrl}/functions/v1/fanpage-v52-preview`;
const PREVIEW_CARE_URL=`${CONFIG.supabaseUrl}/functions/v1/fanpage-care-v52-status`;
const PUBLISH_QA_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-publish-qa-v44`;
const CONTROL_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-care-control-v40`;
const MEDIA_V39_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-media-v39`;
const META_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/${CONFIG.metaFunctionName}`;
const VIEWS = ["dashboard","director","content","review","calendar","media","posts","facebook","relaunch","ai","care","settings"];
const SESSION_KEY = "fm.session.v1";
const ACTIVE_KEY = "fm.lastActive.v1";
const VIEW_KEY = "fm.view.v1";

const STATUS = {
  idea: "Ý tưởng", draft: "Nháp", pending_approval: "Chờ duyệt", approved: "Đã duyệt",
  rejected: "Bị từ chối", scheduled: "Đã hẹn giờ", published: "Đã đăng", archived: "Lưu trữ",
};
const ROLE = {
  owner: "Chủ sở hữu", admin: "Quản trị", editor: "Biên tập", approver: "Người duyệt",
  analyst: "Phân tích", lead_manager: "Quản lý KH tiềm năng",
};
const COMPLIANCE = { PASS: "Tuân thủ: PASS", WARNING: "Tuân thủ: WARNING", FAIL: "Tuân thủ: FAIL", NONE: "Chưa kiểm tra tuân thủ" };
const APPROVER_ROLES = ["owner", "admin", "approver"];
const EDITOR_ROLES = ["owner", "admin", "editor"];
const SUBMITTABLE = ["idea", "draft", "rejected"];
const FILTERS = [
  ["", "Tất cả"], ["draft", "Nháp"], ["pending_approval", "Chờ duyệt"],
  ["approved", "Đã duyệt"], ["published", "Đã đăng"], ["rejected", "Bị từ chối"], ["archived","Lưu trữ"],
];
const MIN_WARNING_NOTE = 10; // khớp quy tắc COMPLIANCE_NOTE_REQUIRED của máy chủ
const MIN_REJECT_NOTE = 10;  // quy tắc của giao diện: từ chối phải có lý do cụ thể

const state = {
  session: null, me: null, counts: null, filter: "pending_approval",
  items: [], selectedId: null, loading: false, listError: "", installEvent: null, view: "dashboard", search: "",
};
const app = document.getElementById("app");

/* ---------- Tiện ích dựng giao diện (chỉ dùng textContent, không chèn HTML từ dữ liệu) ---------- */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = tag==="textarea"||props.class==="body"?value:(typeof value==="string"&&/^(?:null|undefined)$/i.test(value.trim())?"":value);
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
function cleanNodes(nodes){return nodes.flat(Infinity).filter(n=>n!==null&&n!==undefined&&n!==false&&!(typeof n==="string"&&/^(?:null|undefined)$/i.test(n.trim())));}
function replaceNodes(node,...nodes){node.replaceChildren(...cleanNodes(nodes));}
function appendNodes(node,...nodes){node.append(...cleanNodes(nodes));}
function mount(...nodes) { replaceNodes(app,...nodes); }

let toastTimer = null;
function toast(message) {
  const box = document.getElementById("toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3500);
}

function toastAction(message, label, fn, ms = 9000) {
  const box = document.getElementById("toast");
  const btn = el("button", {
    class: "toast-btn", type: "button", text: label,
    onclick: async () => { box.hidden = true; clearTimeout(toastTimer); await fn(); },
  });
  box.replaceChildren(document.createTextNode(`${message} `), btn);
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, ms);
}

const dateFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: CONFIG.timeZone, weekday: "short", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit",
});
function fmtDate(value) {
  if (!value) return "Chưa đặt";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Chưa đặt" : dateFmt.format(d);
}

function parseMeta(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch { /* không phải JSON */ }
  }
  return {};
}
function complianceOf(item) {
  const metadata = parseMeta(item.metadata);
  const c = metadata.compliance;
  const overall = (metadata.requires_compliance_check === true || metadata.requires_compliance_check === "true") || c?.stale_since ? "NONE" : String(c?.overall ?? "").toUpperCase();
  return { level: ["PASS", "WARNING", "FAIL"].includes(overall) ? overall : "NONE", data: c && typeof c === "object" ? c : null };
}
function str(value) { return typeof value === "string" ? value.trim() : (typeof value === "number" ? String(value) : ""); }
// Presentation only: optional metadata placeholders are not content or validation errors.
function optionalText(value){const t=str(value);return /^(?:null|undefined)$/i.test(t)?"":t;}

/* ---------- Phiên đăng nhập ---------- */
function loadSession() {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY)); return s && s.access_token && s.refresh_token ? s : null; } catch { return null; }
}
function saveSession(s) { try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* bộ nhớ bị chặn */ } }
function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch { /* bỏ qua */ } }
function markActive() { try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch { /* bỏ qua */ } }
function idleExpired() {
  try {
    const last = Number(localStorage.getItem(ACTIVE_KEY) || 0);
    return last > 0 && Date.now() - last > CONFIG.idleMinutes * 60000;
  } catch { return false; }
}

async function authRequest(path, body, token) {
  if (!APP_ORIGIN_ALLOWED) throw new Error(UNSUPPORTED_ORIGIN_MESSAGE);
  const headers = { apikey: AUTH_CONFIG.publishableKey, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${AUTH_CONFIG.supabaseUrl}/auth/v1/${path}`, { method: "POST", headers, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(12000), cache: "no-store" });
  } catch {
    return { ok: false, status: 0, data: null };
  }
  let data = null;
  try { data = await res.json(); } catch { /* không có nội dung */ }
  return { ok: res.ok, status: res.status, data };
}
function toSession(d, email) {
  const expiresAt = typeof d.expires_at === "number" ? d.expires_at * 1000 : Date.now() + (Number(d.expires_in) || 3600) * 1000;
  return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: expiresAt, email: d.user?.email ?? email ?? null };
}
async function signIn(email, password) {
  const r = await authRequest("token?grant_type=password", { email, password });
  if (r.ok && r.data?.access_token) return toSession(r.data, email);
  const code = String(r.data?.error_code ?? r.data?.code ?? "");
  const text = String(r.data?.msg ?? r.data?.error_description ?? r.data?.message ?? "");
  if (r.status === 0) throw new Error("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.");
  if (code === "email_not_confirmed" || /not confirmed/i.test(text)) throw new Error("Email chưa được xác nhận. Nhờ Owner bấm xác nhận tài khoản trong Supabase rồi thử lại.");
  if (r.status === 429) throw new Error("Đăng nhập sai quá nhiều lần. Hãy đợi vài phút rồi thử lại.");
  if (r.status === 400 || r.status === 401) throw new Error("Email hoặc mật khẩu không đúng.");
  throw new Error("Không đăng nhập được lúc này. Hãy thử lại sau.");
}

class ApiError extends Error {
  constructor(message, status = 0, code = "") { super(message); this.status = status; this.code = code; }
}
let refreshing = null;
async function getToken() {
  if (!state.session) throw new ApiError("Bạn cần đăng nhập.", 401);
  if (state.session.expires_at - Date.now() > 60000) return state.session.access_token;
  if (!refreshing) {
    refreshing = (async () => {
      const r = await authRequest("token?grant_type=refresh_token", { refresh_token: state.session.refresh_token });
      if (!r.ok || !r.data?.access_token) {
        if (r.status === 0) throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.");
        signOutLocal("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.");
        throw new ApiError("Phiên đăng nhập đã hết hạn.", 401);
      }
      state.session = toSession(r.data, state.session.email);
      saveSession(state.session);
    })().finally(() => { refreshing = null; });
  }
  await refreshing;
  return state.session.access_token;
}

async function rawApi(action, payload = {}, url = FN_URL) {
  if (!APP_ORIGIN_ALLOWED) throw new ApiError(UNSUPPORTED_ORIGIN_MESSAGE,403);
  if (COMMAND_QA_ACTIVE && url !== COMMAND_QA_FN) throw new ApiError("Chức năng nằm ngoài môi trường nghiệm thu.",403);
  const requestSession = sessionEpoch;
  const token = await getToken();
  if (requestSession !== sessionEpoch) throw new ApiError("Phiên đăng nhập đã thay đổi.",401);
  let res;
  try {
    res = await fetch(ISOLATED_PREVIEW?(url===CARE_STATUS_FN_URL?PREVIEW_CARE_URL:PREVIEW_FN_URL):url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, apikey: AUTH_CONFIG.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify(ISOLATED_PREVIEW&&url!==CARE_STATUS_FN_URL?{...payload,action,scope:url===SKILL_FN_URL?"fanpage-ai":url.split("/").pop()==="fanpage-media"?"fanpage-media-v39":url.split("/").pop()}:{...payload,action}),
      signal: AbortSignal.timeout(["upload","upload_original","submit_content","preflight"].includes(action) ? 60000 : 15000), cache: "no-store",
    });
  } catch {
    throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng và thử lại.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* không có nội dung */ }
  if (requestSession !== sessionEpoch) throw new ApiError("Phiên đăng nhập đã thay đổi.",401);
  if (res.status === 401) {
    signOutLocal("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.");
    throw new ApiError("Phiên đăng nhập đã hết hạn.", 401);
  }
  if (!res.ok) {
    const baseMessage = str(data?.error) || `Máy chủ báo lỗi (${res.status}).`;
    const meta = data?.meta_error && typeof data.meta_error === "object" ? data.meta_error : null;
    const metaDetails = meta
      ? `\nMeta code ${meta.code ?? "?"}${meta.subcode ? `/subcode ${meta.subcode}` : ""}${meta.type ? ` (${meta.type})` : ""}: ${str(meta.message).slice(0, 220)}${meta.fbtrace_id ? ` · Trace ${meta.fbtrace_id}` : ""}`
      : "";
    throw new ApiError(baseMessage + metaDetails, res.status, str(data?.code));
  }
  return data ?? {};
}

const readCache = new Map(), readPending = new Map();
let dataEpoch = 0, sessionEpoch = 0, refreshSeq = 0;
let schedulerMode="unknown";
async function readSchedulerMode(){if(!LIVE_ORIGIN||role()!=="owner")return "unknown";const epoch=sessionEpoch;try{const r=await api("status",{},LIVE_PUBLISH_URL);return epoch===sessionEpoch?schedulerModeOf(r):"unknown";}catch{return "unknown";}}
async function publishCall(action,payload){if(action!=="status"&&action!=="history"){const current=await readSchedulerMode();if(current!=="internal"||schedulerMode!=="internal")throw Error("Phiên bản Scheduler chưa xác minh hoặc đã thay đổi. Tải lại ứng dụng trước khi thao tác.");}return api(action,schedulerMode==="internal"&&["approve_queue","queue_approved","reschedule_queue"].includes(action)?{...payload,expected_scheduler_mode:"internal_v1"}:payload,LIVE_PUBLISH_URL);}
function livePublishing(deps){return schedulerMode==="internal"?internalPublishing(deps):deps.el("p",{id:deps.item?"live-publish-item":"live-publish-v45",class:"hint",text:"Chưa xác minh Scheduler nội bộ. Luồng chuyển lịch cũ đã ngừng; không gửi bài."});}
function invalidateReads() { dataEpoch++; readCache.clear(); readPending.clear(); }
async function api(action,payload={},url=FN_URL) {
  const epoch=sessionEpoch;
  const isRead=url===FN_URL&&["dashboard","list_content"].includes(action);
  if(!isRead){
    const changes = (url===LIVE_PUBLISH_URL&&["approve_queue","queue_approved","reschedule_queue","cancel","sync","set_enabled"].includes(action))||(url===MEDIA_V39_URL&&["upload_original","create_draft","require_image","submit_content","remove_image"].includes(action))||(url===CARE_FN_URL&&["cancel_approval","cancel_schedule","archive_post","restore_post"].includes(action))||(url===OWNER_FN_URL&&["owner_review","owner_manual_compliance"].includes(action))||(url===FN_URL&&["save_content","submit_content","review_content","reschedule_content","archive_content","restore_content"].includes(action))||(url===MEDIA_FN_URL&&action==="upload");
    if(changes)invalidateReads();
    try { const r=await rawApi(action,payload,url); if(epoch!==sessionEpoch)throw new ApiError("Phiên đăng nhập đã thay đổi.",401); return r; }
    finally {if(changes)invalidateReads();}
  }
  const key=action+":"+JSON.stringify(payload), cached=readCache.get(key), generation=dataEpoch;
  if(cached&&Date.now()-cached.at<20000)return cached.result;
  if(readPending.has(key))return readPending.get(key);
  const task=rawApi(action,payload,url).then(result=>{
    if(epoch!==sessionEpoch||generation!==dataEpoch)throw new ApiError("Dữ liệu vừa thay đổi. Hãy tải lại.");
    readCache.set(key,{at:Date.now(),result});return result;
  });
  readPending.set(key,task);
  try{return await task;}finally{if(readPending.get(key)===task)readPending.delete(key);}
}
function signOutLocal(message) {
  sessionEpoch++; refreshSeq++; invalidateReads(); schedulerMode="unknown";
  const token = state.session?.access_token;
  state.session = null; state.me = null; state.items = []; state.selectedId = null; state.counts = null;
  calendar.reset();
  facebook.reset();
  clearSession();
  if(ISOLATED_PREVIEW)try{sessionStorage.removeItem("care.preview.session.v1");}catch{}
  if (token) authRequest("logout", {}, token); // thu hồi phiên trên máy chủ, không chờ kết quả
  renderLogin(message);
}

/* ---------- Màn hình đăng nhập ---------- */
function renderLogin(message = "") {
  const email = el("input", { id: "email", type: "email", autocomplete: "username", required: true, inputmode: "email" });
  const password = el("input", { id: "password", type: "password", autocomplete: "current-password", required: true });
  const error = el("div", { class: "alert alert-error", role: "alert", hidden: !message || undefined, text: message });
  const submit = el("button", { class: "btn btn-primary", type: "submit", text: "Đăng nhập" });
  const form = el("form", {
    novalidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      error.hidden = true;
      const e = email.value.trim().toLowerCase();
      const p = password.value;
      if (!e || !p) { error.textContent = "Nhập email và mật khẩu."; error.hidden = false; return; }
      submit.disabled = true; submit.textContent = "Đang đăng nhập…";
      try {
        state.session = await signIn(e, p);
        password.value = "";
        saveSession(state.session);
        markActive();
        await startApp();
      } catch (err) {
        error.textContent = err.message; error.hidden = false;
        submit.disabled = false; submit.textContent = "Đăng nhập";
      }
    },
  },
  el("div", { class: "field" }, el("label", { for: "email", text: "Email" }), email),
  el("div", { class: "field" }, el("label", { for: "password", text: "Mật khẩu" }), password),
  error, submit);

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;
  mount(el("section", { class: "login" },
    el("div", { class: "card" },
      el("h1", { text: "Fanpage Manager" }),
      el("p", { class: "lead", text: "Quản lý nội dung TPBank Phú Quốc" }),
      form,
      RELEASE_PREVIEW ? el("a",{class:"btn btn-ghost",href:"./flexible-qa.html",text:"Kho tri thức / nghiệm thu AI (Preview #22)"}) : null,
      el("p", { class: "foot", text: "Mật khẩu chỉ gửi tới máy chủ đăng nhập Supabase, không lưu trong ứng dụng. Quên mật khẩu: nhờ Owner đặt lại trong Supabase. Không gửi mật khẩu qua chat." }),
      ios ? el("p", { class: "foot", text: "Cài lên iPhone: mở bằng Safari, bấm Chia sẻ rồi chọn “Thêm vào MH chính”." }) : null,
    )));
  email.focus();
}

/* ---------- Ứng dụng chính ---------- */
async function startApp() {
  if (COMMAND_QA_ACTIVE) {
    mount(el("main", { class: "view" },
      el("h1", { text: "Nghiệm thu Command Center" }),
      el("p", { class: "hint", text: `Preview cô lập · ${COMMAND_QA.commit}` }),
      el("button", { class: "btn btn-ghost", type: "button", onclick: () => signOutLocal(""), text: "Đăng xuất" }),
      commandCenter(el, (action, payload) => rawApi(action, payload, COMMAND_QA_FN))));
    return;
  }
  mount(el("p", { class: "boot", text: "Đang kiểm tra quyền truy cập…" }));
  try {
    const me = await api("me");
    state.me = me;
    if(me.member?.role==="owner"){
      try{me.owner_v36=await api("owner_permissions",{},OWNER_FN_URL);}catch(e){if(e.status===401)return;me.owner_v36=null;}
    }
  } catch (err) {
    if (err.status === 401) return; // đã chuyển về màn hình đăng nhập
    const membership = err.code === "MEMBERSHIP_REQUIRED";
    mount(el("section", { class: "login" }, el("div", { class: "card" },
      el("h1", { text: membership ? "Chưa được cấp quyền" : "Không mở được ứng dụng" }),
      el("div", { class: "alert alert-error", role: "alert", text: err.message }),
      membership ? el("p", { class: "lead", text: "Tài khoản đã đăng nhập đúng nhưng chưa có vai trò trong Fanpage Manager. Nhờ Owner nhắn Claude cấp quyền cho email này." }) : null,
      location.origin === "https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app" ? el("button", { class: "btn btn-primary", type: "button", onclick: () => location.assign("./customer-service-v1/knowledge.html"), text: "Mở Kho tri thức AI (Preview)" }) : null,
      el("div", { class: "row" },
        el("button", { class: "btn btn-primary", type: "button", onclick: () => startApp(), text: "Thử lại" }),
        el("button", { class: "btn btn-ghost", type: "button", onclick: () => signOutLocal(""), text: "Đăng xuất" })),
    )));
    return;
  }
  const modeEpoch=sessionEpoch;
  const mode=await readSchedulerMode();if(modeEpoch!==sessionEpoch||!state.session||!state.me)return;
  schedulerMode=mode;
  state.filter = "pending_approval";
  renderShell();
  // Quay về từ Facebook (OAuth callback): ?meta=<kết quả>. Xoá tham số khỏi thanh địa chỉ rồi mở màn Facebook.
  const metaResult = new URLSearchParams(location.search).get("meta");
  if (metaResult !== null) {
    try { history.replaceState(null, "", location.pathname); } catch { /* bỏ qua */ }
    facebook.setNotice(facebook.messageFor(metaResult.replace(/[^a-z_]/g, "")));
    showView("facebook");
    return;
  }
  let saved = "dashboard";
  try { const v = localStorage.getItem(VIEW_KEY); saved = VIEWS.includes(v) ? v : "dashboard"; } catch { /* bỏ qua */ }
  await showView(saved);
}

function role() { return state.me?.member?.role ?? ""; }
function canApprove() { return APPROVER_ROLES.includes(role()); }
function canSubmit() { return EDITOR_ROLES.includes(role()); }
function canSelfApprove() { return canApprove() && canSubmit() && (state.me?.permissions?.self_approve === true || canOwnerOverride()); }
function canOwnerOverride(){return role()==="owner"&&state.me?.owner_v36?.owner_override===true;}
function canManageReviewers(){return role()==="owner"&&state.me?.owner_v36?.manage_reviewers===true;}

const calendar = createCalendar({
  el, api: (...a) => api(...a), config: CONFIG, toast: (m) => toast(m), toastAction: (...a) => toastAction(...a),
  complianceOf, str, statusLabels: STATUS, canEdit: () => canSubmit(),
  openInReview: (id) => openInReview(id),
  canScheduleApproved:()=>!LIVE_ORIGIN||role()==="owner"&&schedulerMode==="internal",
  schedulerMode:()=>LIVE_ORIGIN?schedulerMode:"legacy",
  rescheduleLegacyApproved:async(item,scheduled_at)=>{if(LIVE_ORIGIN)throw Error("Chỉ đổi lịch bài đã duyệt qua Scheduler nội bộ.");return api("reschedule_content",{id:item.id,scheduled_at});},
  publishStatus:()=>LIVE_ORIGIN&&role()==="owner"&&schedulerMode==="internal"?api("status",{},LIVE_PUBLISH_URL):null,
  rescheduleApproved:async(item,scheduled_at)=>{const r=await publishCall("reschedule_queue",{id:item.id,scheduled_at,expected_updated_at:item.updated_at,confirm:true});if(r.job?.state!=="queued"||r.job.content_id!==item.id)throw Error("Chưa xác nhận hàng đợi. Tải lại trước khi thao tác tiếp.");return r;},
  renderCalendarImages: (item) => renderImagePreview(item,parseMeta(item.metadata)),renderCalendarThumb:editorialThumb,
  calendarImageCount: (item) => mediaAssets(item).filter(a=>validAsset(item.id,a)).length,
  calendarMediaEditor: (item,onItem,onFinish) => batchMediaPanel({el,items:[item],selectedId:item.id,call:mediaCall,origin:new URL(CONFIG.supabaseUrl).origin,onItem:updated=>{mergeItem(updated);onItem(updated);},onFinish}),
});

const facebook = createFacebookPanel({
  el, toast: (m) => toast(m), fmtDate,
  api: (action, payload) => api(action, payload, META_FN_URL),
});

const relaunch = createRelaunchPanel({ el, toast });

function enableNavSwipe(tabs) {
  // One touch surface. Do not let native button hit-testing or Safari scrolling arbitrate the drag.
  const buttons = [...tabs.querySelectorAll('.tab')];
  const touchDevice = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const compact = window.matchMedia('(max-width: 1100px)');
  const enabled = () => touchDevice && compact.matches;
  let active = null, frame = 0, ignoreClickUntil = 0;
  const limit = () => Math.max(0, tabs.scrollWidth - tabs.clientWidth);
  const clamp = x => Math.max(0, Math.min(limit(), x));
  const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; };
  const hit = (x,y) => buttons.find(b => {
    const r=b.getBoundingClientRect();
    return !b.disabled && x>=r.left && x<r.right && y>=r.top && y<r.bottom;
  });
  const configure = () => {
    stop(); active=null;
    tabs.style.touchAction = enabled() ? 'none' : '';
    tabs.style.transform = enabled() ? 'none' : '';
    tabs.style.webkitTouchCallout = enabled() ? 'none' : '';
    for (const b of buttons) b.style.pointerEvents = enabled() ? 'none' : '';
  };
  configure();
  const onResize=()=>{if(!tabs.isConnected){compact.removeEventListener('change',onResize);return;}configure();};
  compact.addEventListener('change',onResize);
  tabs.addEventListener('touchstart', e => {
    if (!enabled()) return;
    stop(); active=null;
    if (e.touches.length !== 1) return;
    const t=e.touches[0];
    // Claim the gesture immediately, including touches originating over the icon/label.
    if(e.cancelable)e.preventDefault();
    ignoreClickUntil=Date.now()+700;
    active={id:t.identifier,x:t.clientX,y:t.clientY,left:tabs.scrollLeft,lastX:t.clientX,lastT:performance.now(),speed:0,drag:false,button:hit(t.clientX,t.clientY)};
  },{capture:true,passive:false});
  tabs.addEventListener('touchmove', e => {
    const g=active;if(!g)return;
    if(e.touches.length!==1){active=null;return;}
    const t=e.touches[0];if(t.identifier!==g.id)return;
    if(e.cancelable)e.preventDefault();
    const dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(Math.hypot(dx,dy)>6)g.drag=true;
    if(!g.drag)return;
    const now=performance.now(),dt=Math.max(8,now-g.lastT);
    g.speed=g.speed*.35+Math.max(-2.8,Math.min(2.8,(g.lastX-t.clientX)/dt))*.65;
    g.lastX=t.clientX;g.lastT=now;
    tabs.scrollLeft=clamp(g.left-dx);
  },{capture:true,passive:false});
  tabs.addEventListener('touchend',e=>{
    const g=active;if(!g)return;
    const t=[...e.changedTouches].find(v=>v.identifier===g.id);if(!t)return;
    active=null;if(e.cancelable)e.preventDefault();ignoreClickUntil=Date.now()+700;
    if(!g.drag && Math.hypot(t.clientX-g.x,t.clientY-g.y)<=6){if(g.button&&hit(t.clientX,t.clientY)===g.button)g.button.click();return;}
    if(performance.now()-g.lastT>110||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let speed=g.speed,prev=0;
    const tick=now=>{if(!tabs.isConnected||Math.abs(speed)<.025){frame=0;return;}const dt=prev?Math.min(32,now-prev):16;prev=now;const x=clamp(tabs.scrollLeft+speed*dt);if(x===tabs.scrollLeft&&(x===0||x===limit())){frame=0;return;}tabs.scrollLeft=x;speed*=Math.pow(.92,dt/16);frame=requestAnimationFrame(tick);};
    if(Math.abs(speed)>.05)frame=requestAnimationFrame(tick);
  },{capture:true,passive:false});
  tabs.addEventListener('touchcancel',()=>{active=null;stop();ignoreClickUntil=Date.now()+700;},{capture:true,passive:true});
  tabs.addEventListener('click',e=>{
    if(!enabled()||e.target!==tabs)return;
    if(Date.now()<ignoreClickUntil){e.preventDefault();return;}
    hit(e.clientX,e.clientY)?.click();
  });
}

function renderShell() {
  const member = state.me?.member ?? {};
  const install = el("button", {
    class: "btn-top", type: "button", id: "install-btn", hidden: !state.installEvent || undefined,
    onclick: async () => {
      const ev = state.installEvent; if (!ev) return;
      state.installEvent = null; install.hidden = true;
      ev.prompt();
      try { await ev.userChoice; } catch { /* bỏ qua */ }
    },
    text: "Cài ứng dụng",
  });
  const header = el("header", { class: "topbar v51-topbar" },
    el("div", { class: "brand-lockup" },
      el("img", {
        class: "tpbank-official-logo",
        src: BRAND_LOGO,
        alt: "TPBank",
        width: "104",
        decoding: "async",
      }),
      el("div", {}, el("h1", { text: "Phú Quốc" }), el("div", { class: "sub", text: "Fanpage Manager" }))),
    ...(!LIVE_ORIGIN?[el("span",{class:"env",text:"Thử nghiệm"})]:[]),
    el("div", { class: "spacer" }),
    el("div", { class: "who" },
      el("div", { text: optionalText(member.display_name) || optionalText(state.me?.user?.email) }),
      el("div", { text: ROLE[member.role] || member.role || "" })),
    install,
    el("button", { class: "btn-top", type: "button", onclick: () => signOutLocal("Bạn đã đăng xuất."), text: "Đăng xuất" }));
  const navLabels = [["dashboard","Tổng quan"],["content","Content Studio"],...(["owner","admin"].includes(role())?[["care","Chăm sóc KH AI"],["director","Giao nhiệm vụ"]]:[]),["calendar","Lịch nội dung"],["media","Hình ảnh"],["facebook","Thống kê FB"],["ai","AI Agent"],["settings","Cài đặt"],["relaunch","Kế hoạch 30 ngày"]];
  const tabs=el("nav",{class:"tabs",role:"tablist","aria-label":"Màn hình"},navLabels.map(([id,label])=>el("button",{class:"tab",type:"button",role:"tab",id:"tab-"+id,"data-view":id,onclick:()=>showView(id),text:label})));
  enableNavSwipe(tabs);
  const overview=el("section",{id:"view-dashboard",role:"tabpanel","aria-labelledby":"tab-dashboard",hidden:true});
  const mediaView=el("section",{id:"view-media",role:"tabpanel","aria-labelledby":"tab-media",hidden:true});
  const aiView=el("section",{id:"view-ai",role:"tabpanel","aria-labelledby":"tab-ai",hidden:true});
  const directorView=el("section",{id:"view-director",role:"tabpanel","aria-labelledby":"tab-director",hidden:true});
  const careView=el("section",{id:"view-care",role:"tabpanel","aria-labelledby":"tab-care",hidden:true});
  const settingsView=el("section",{id:"view-settings",role:"tabpanel","aria-labelledby":"tab-settings",hidden:true});
  const reviewView = el("div", { id: "view-review", role: "tabpanel", "aria-labelledby": "tab-content" },
    el("div",{id:"editor-head",class:"workspace-heading"}),
    el("div",{id:"draft-create",hidden:true}),
    el("div", { class: "counts", id: "counts" }),
    el("div",{class:"workspace-search"},el("input",{id:"search-content",type:"search",placeholder:"Tìm tiêu đề hoặc nội dung bài viết…","aria-label":"Tìm bài viết",oninput:e=>{state.search=e.target.value;renderList();}}),el("button",{class:"btn btn-ghost",type:"button",text:"Tải lại",onclick:()=>{invalidateReads();refresh();}})),
    el("div", { class: "filters", id: "filters", role: "toolbar", "aria-label": "Lọc theo trạng thái" }),
    el("div", { class: "layout", id: "layout" },
      el("div", { class: "list-col" }, el("div", { class: "list", id: "list" })),
      el("div", { class: "detail-col", id: "detail" })));
  const calendarView = el("div", { id: "view-calendar", role: "tabpanel", "aria-labelledby": "tab-calendar", hidden: true });
  const facebookView = el("div", { id: "view-facebook", class: "fb-view", role: "tabpanel", "aria-labelledby": "tab-facebook", hidden: true });
  const relaunchView = el("div", { id: "view-relaunch", role: "tabpanel", "aria-labelledby": "tab-relaunch", hidden: true });
  const wrap = el("div", { class: "wrap", id: "wrap" }, overview,directorView,reviewView,calendarView,mediaView,facebookView,aiView,careView,settingsView,relaunchView);
  mount(header, tabs, wrap);
  calendar.mount(calendarView);
  facebook.mount(facebookView);
  relaunch.mount(relaunchView);
  renderFilters();
}

function sharedReview(name){return ["content","review","posts"].includes(name);}
async function showView(name,{keepFilter=false}={}) {
  const requested=VIEWS.includes(name)?name:"dashboard";
  state.view=sharedReview(requested)?"content":requested;
  const viewSeq=++refreshSeq,viewEpoch=sessionEpoch;
  try { localStorage.setItem(VIEW_KEY,state.view); } catch {}
  const active=sharedReview(state.view)?"review":state.view;
  for(const v of VIEWS)document.getElementById("view-"+v)?.toggleAttribute("hidden",v!==active);
  document.getElementById("wrap")?.classList.toggle("wrap-wide",state.view==="calendar");
  document.querySelectorAll(".tab").forEach(t=>t.setAttribute("aria-selected",String(t.dataset.view===state.view)));
  if(sharedReview(state.view)){
    if(!keepFilter){state.filter=requested==="posts"?"published":requested==="review"?"pending_approval":"draft";state.selectedId=null;state.search="";const input=document.getElementById("search-content");if(input)input.value="";}
    const heading=document.getElementById("editor-head");
    replaceNodes(heading,el("h2",{text:"Content Studio"}),canSubmit()?el("button",{class:"btn btn-primary",type:"button",text:"+ Tạo bản nháp",onclick:()=>openNewDraft()}):null);
    document.getElementById("draft-create").hidden=true;
    renderFilters();return refresh();
  }
  if(state.view==="calendar")return calendar.load();
  if(state.view==="facebook"&&ISOLATED_PREVIEW){replaceNodes(document.getElementById("view-facebook"),analyticsOverview(el,null,null,{isolated:true}));return;}
  if(state.view==="facebook")return facebook.load();
  if(state.view==="dashboard")return renderOverview();
  if(state.view==="media")return renderMediaWorkspace();
  if(state.view==="ai")return renderAiWorkspace();
  if(state.view==="director"){
    const target=document.getElementById("view-director");
    if(!["owner","admin"].includes(role())){target.textContent="Chỉ Owner/Admin được truy cập.";return;}
    const directorEpoch=sessionEpoch;
    replaceNodes(target,directorV4Panel(el,LIVE_ORIGIN&&role()==="owner"?(action,payload)=>api(action,payload,DIRECTOR_V4_URL):null,LIVE_ORIGIN&&role()==="owner"?async prefill=>{
      if(directorEpoch!==sessionEpoch||role()!=="owner"||state.view!=="director"||!target.isConnected)return;
      await showView("content");
      if(directorEpoch!==sessionEpoch||role()!=="owner"||state.view!=="content")return;
      openNewDraft(prefill);
    }:null,LIVE_ORIGIN&&role()==="owner"?()=>api("insights_90d",{},META_FN_URL):null));return;
  }
  if(state.view==="care"){
    const target=document.getElementById("view-care");
    if(!["owner","admin"].includes(role())){target.textContent="Chỉ Owner/Admin được truy cập.";return;}
    if(ISOLATED_PREVIEW){renderIsolatedCare(target);return;}
    // Single in-flight status request shared by both panels, no persistent cache of live switches.
    let pendingLive=null;
    const readLive=LIVE_ORIGIN?()=>{if(!pendingLive){const p=api("status",{},CARE_STATUS_FN_URL);pendingLive=p;p.finally(()=>{if(pendingLive===p)pendingLive=null;}).catch(()=>{});}return pendingLive;}:null;
    const controls=automationPanel({el,readLive,call:(action,payload={})=>api(action,payload,CONTROL_FN_URL)});
    if(role()!=="owner"){replaceNodes(target,controls);return;}
    const rendered=renderCare({el,target,readLive,controlPanel:controls,call:(action,payload={})=>api(action,payload,CARE_FN_URL)});
    // Reserve the final position synchronously. Never prepend after asynchronous requests complete.
    if(LIVE_ORIGIN){target.append(livePublishing({el,call:publishCall,onOpen:id=>openInReview(id)}));}
    if(["https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","http://127.0.0.1:4173"].includes(location.origin))target.append(publishingLab({el,call:(action,payload={})=>api(action,payload,PUBLISH_QA_URL)}));
    await rendered;
    if(viewSeq!==refreshSeq||viewEpoch!==sessionEpoch||state.view!=="care"||!target.isConnected)return;
    return;
  }
  if(state.view==="settings")return renderWorkspaceSettings();
}
async function openInReview(id) {
  state.filter="";state.selectedId=id;state.search="";const input=document.getElementById("search-content");if(input)input.value="";
  await showView("review",{keepFilter:true});
  if(state.selectedId===id)document.getElementById("layout")?.classList.add("show-detail");
}
function renderIsolatedCare(target){
 const status=el("p",{role:"status",class:"hint",text:"Đang tải trạng thái mô phỏng…"}),switches=el("div",{}),metrics=el("div",{class:"workspace-metrics premium-care-metrics"});let busy=false;
 const link=(label,href,primary=false)=>el("a",{class:"btn "+(primary?"btn-primary":"btn-ghost"),href,text:label});
 replaceNodes(target,el("header",{id:"care-heading",class:"workspace-heading care-heading"},el("h2",{text:"Chăm sóc KH AI"}),link("Mở Trung tâm nghiệp vụ AI",RELEASE_PREVIEW?"./flexible-qa.html":"./customer-service-v1/operations.html",true)),el("section",{class:"workspace-card",id:"automation-control"},el("h3",{text:"Điều khiển phản hồi mô phỏng"}),status,metrics,switches),el("section",{class:"workspace-card"},el("h3",{text:"Công cụ nghiệp vụ"}),el("div",{class:"care-actions"},link("Nhật ký & trạng thái",RELEASE_PREVIEW?"./flexible-qa.html":"./customer-service-v1/status.html"),link("Kho tri thức AI",RELEASE_PREVIEW?"./flexible-qa.html#integrated-knowledge":"./customer-service-v1/knowledge.html"),link("Báo cáo chất lượng",RELEASE_PREVIEW?"./flexible-qa.html":"./customer-service-v1/operations.html"))),el("section",{class:"workspace-card publish-panel"},el("h3",{text:"Xuất bản tự động Facebook"}),el("p",{class:"hint",text:"Preview cô lập: không gửi bài thật. Lịch và hàng đợi Production không bị tác động."})));
 async function load(){try{const data=await api("status",{},CARE_STATUS_FN_URL);if(!status.isConnected||state.view!=="care")return;if(data.simulation_only!==true||data.live_dispatch_integrated!==false||data.controls?.live_enabled!==false)throw Error("Không xác minh được môi trường cô lập.");const c=data.controls;status.textContent="Mô phỏng · Không gửi tin thật";switches.replaceChildren(...[["simulation_master","Công tắc tổng"],["messenger","Tin nhắn Messenger"],["comment","Bình luận Facebook"]].map(([k,label])=>{const on=c[k]===true;return el("div",{class:"workspace-row"},el("strong",{text:label}),el("button",{class:"btn premium-switch "+(on?"btn-state-on":"btn-state-off"),type:"button",disabled:!data.owner||busy,"aria-label":label+" "+(on?"đang bật":"đang tắt"),"aria-pressed":String(on),text:on?"BẬT":"TẮT",onclick:async()=>{if(busy||!data.owner)return;busy=true;try{await api("controls_save",{master:k==="simulation_master"?!on:c.simulation_master,messenger:k==="messenger"?!on:c.messenger,comment:k==="comment"?!on:c.comment,fallback:c.allow_fallback,revision:c.revision,confirm:true},CARE_STATUS_FN_URL);}catch(e){status.textContent=e.message;return;}finally{busy=false;}await load();}}));}));metrics.replaceChildren(...[["Trạng thái AI",c.simulation_master?"BẬT":"TẮT"],["Messenger",c.messenger?"BẬT":"TẮT"],["Bình luận",c.comment?"BẬT":"TẮT"],["FAQ hiệu lực",data.knowledge?.effective??"—"]].map(([l,n])=>el("div",{class:"workspace-metric"},el("small",{text:l}),el("strong",{text:String(n)}))));}catch(e){if(status.isConnected)status.textContent=e.message;}}
 void load();
}
function viewHeading(title,sub,action){return el("div",{class:"workspace-heading"},el("div",{},el("h2",{text:title}),sub?el("p",{class:"hint",text:sub}):null),action);}
function mediaAssets(item){return normalizedAssets(item?.media_assets).filter(x=>x&&typeof x==="object"&&!Array.isArray(x));}
function itemRow(item){return el("button",{class:"workspace-row",type:"button",onclick:()=>openInReview(item.id)},el("div",{class:"workspace-thumb",text:mediaAssets(item).length?"IMG":"TXT"}),el("div",{class:"workspace-grow"},el("strong",{text:str(item.title)||"(Chưa có tiêu đề)"}),el("small",{text:fmtDate(item.scheduled_at)})),el("span",{class:"badge st-"+item.status,text:STATUS[item.status]||item.status}));}
function retryPanel(target,err,fn){replaceNodes(target,el("div",{class:"alert alert-error",role:"alert",text:err.message}),el("button",{class:"btn btn-ghost",type:"button",text:"Thử lại",onclick:()=>{invalidateReads();fn();}}));}
async function renderOverview(){
  const target=document.getElementById("view-dashboard");const epoch=sessionEpoch;
  replaceNodes(target,viewHeading("Tổng quan",""),el("p",{class:"empty",text:"Đang tải dữ liệu…"}));
  try{
    const [dash,list]=await Promise.all([api("dashboard"),api("list_content")]);
    if(epoch!==sessionEpoch||state.view!=="dashboard"||!target.isConnected)return;
    const items=Array.isArray(list.items)?list.items:[],c=dash.counts||{};
    const metric=(label,value,filter)=>el("button",{class:"workspace-metric v51-status-tile",type:"button","data-status":filter,onclick:()=>{state.filter=filter;state.selectedId=null;state.search="";const input=document.getElementById("search-content");if(input)input.value="";showView(filter==="draft"?"content":filter==="published"?"posts":"review",{keepFilter:true});}},el("small",{text:label}),el("strong",{text:Number.isFinite(value)?String(value):"—"}),null);
    const pending=items.filter(i=>i.status==="pending_approval").slice(0,4),upcoming=items.filter(i=>i.scheduled_at&&Date.parse(i.scheduled_at)>=Date.now()&&!["archived","published"].includes(i.status)).sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at)).slice(0,4);
    replaceNodes(target,viewHeading("Tổng quan",""),
      el("div",{class:"workspace-hero"},el("div",{},el("p",{class:"eyebrow",text:"EDITORIAL WORKSPACE"}),el("h2",{text:"Điều phối nội dung hôm nay"}),el("p",{class:"hint",text:"Bản nháp · Phê duyệt · Lịch đăng"})),el("div",{class:"row"},...(["owner","admin"].includes(role())?[el("button",{class:"btn btn-primary",type:"button",text:"Giao nhiệm vụ AI",onclick:()=>showView("director")})]:[]),el("button",{class:"btn btn-primary",type:"button",text:"Mở Content Studio",onclick:()=>showView("content")}),el("button",{class:"btn btn-ghost",type:"button",text:"Xem lịch",onclick:()=>showView("calendar")}))),
      el("div",{class:"workspace-metrics"},metric("Chờ duyệt",c.pending_approval,"pending_approval"),metric("Bản nháp",c.drafts,"draft"),metric("Đã duyệt",c.approved,"approved"),metric("Đã đăng",c.published,"published")),
      el("div",{class:"workspace-split premium-overview-sections"},el("div",{class:"workspace-card"},el("h3",{text:"Cần xử lý"}),pending.length?pending.map(itemRow):el("p",{class:"empty",text:"Không có bài chờ duyệt trong danh sách."})),el("div",{class:"workspace-card"},el("h3",{text:"Lịch dự kiến"}),upcoming.length?upcoming.map(itemRow):el("p",{class:"empty",text:"Chưa có lịch sắp tới trong danh sách."}))),el("div",{class:"premium-quick"},...[[canSubmit()?"Tạo bài mới":"Content Studio","✎",async()=>{await showView("content");if(canSubmit())openNewDraft();}],["Lịch nội dung","▦",()=>showView("calendar")],["Kho ảnh","▧",()=>showView("media")],["Thống kê FB","▥",()=>showView("facebook")]].map(([label,icon,fn])=>el("button",{class:"btn btn-ghost",type:"button",onclick:fn},el("span",{"aria-hidden":"true",text:icon}),label))),
      items.length>=200?el("p",{class:"hint",text:"Máy chủ hiện giới hạn danh sách 200 bài; số đếm tổng lấy từ dashboard."}):null);
  }catch(e){if(epoch===sessionEpoch&&state.view==="dashboard"&&target.isConnected)retryPanel(target,e,renderOverview);}
}
async function renderMediaWorkspace(){
  const target=document.getElementById("view-media"),epoch=sessionEpoch;
  replaceNodes(target,viewHeading("Hình ảnh","Tài nguyên đã đính kèm bài viết"),el("p",{class:"empty",text:"Đang tải danh sách…"}));
  try{
    const list=await api("list_content");
    if(epoch!==sessionEpoch||state.view!=="media"||!target.isConnected)return;
    const rows=(Array.isArray(list.items)?list.items:[]).filter(i=>mediaAssets(i).length);
    const cards=rows.map(i=>{const preview=el("div",{hidden:true});const btn=el("button",{class:"btn btn-ghost",type:"button",text:"Xem ảnh",onclick:()=>{preview.replaceChildren(renderImagePreview(i,parseMeta(i.metadata)));preview.hidden=false;btn.disabled=true;}});return el("article",{class:"workspace-card"},el("h3",{text:str(i.title)}),el("p",{class:"hint",text:mediaAssets(i).length+" tài nguyên"}),el("div",{class:"row"},btn,el("button",{class:"btn btn-ghost",type:"button",text:"Mở bài",onclick:()=>openInReview(i.id)})),preview);});
    replaceNodes(target,viewHeading("Hình ảnh",""),canSubmit()?renderBatchImages(Array.isArray(list.items)?list.items:[]):null,renderMediaImport(),el("section",{class:"workspace-card premium-library"},el("h3",{text:"Thư viện ảnh"}),el("div",{class:"workspace-media"},cards.length?cards:el("p",{class:"empty",text:"Chưa có tài nguyên ảnh."}))));
  }catch(e){if(epoch===sessionEpoch&&state.view==="media"&&target.isConnected)retryPanel(target,e,renderMediaWorkspace);}
}
// ChatGPT Hybrid: explicit copy/paste only. No embedded model, automatic external calls or approvals.
const HYBRID_FIELDS=["title","body","tags","source_notes","pillar","format"];
function parseHybridDraft(raw){
  if(typeof raw!=="string"||raw.length>22000)throw Error("JSON quá lớn (tối đa 22.000 ký tự).");
  const clean=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,"$1");
  let d;try{d=JSON.parse(clean);}catch{throw Error("JSON không hợp lệ. Hãy sao chép đúng một bản nháp.");}
  if(!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).length!==HYBRID_FIELDS.length||Object.keys(d).some(k=>!HYBRID_FIELDS.includes(k)))throw Error("Chỉ chấp nhận 6 trường bản nháp. Không nhập quyền, trạng thái, lịch đăng hoặc kết quả tuân thủ.");
  const limits={title:200,body:8000,source_notes:1000,pillar:100,format:100};
  const out={};for(const [key,max] of Object.entries(limits)){
    if(typeof d[key]!=="string"||d[key].trim().length>max||(["title","body"].includes(key)&&!d[key].trim()))throw Error("Trường "+key+" không hợp lệ (tối đa "+max+" ký tự).");
    out[key]=d[key].trim();
  }
  if(!Array.isArray(d.tags)||d.tags.length>12||d.tags.some(t=>typeof t!=="string"||!t.trim()||t.trim().length>40))throw Error("Hashtag: tối đa 12 thẻ, mỗi thẻ 40 ký tự.");
  out.tags=d.tags.map(t=>t.trim());return out;
}
function renderAiWorkspace(){
  const target=document.getElementById("view-ai");
  const brief=el("textarea",{id:"hybrid-brief",rows:4,maxlength:1000,placeholder:"Ví dụ: giới thiệu QR Vạn Năng cho hộ kinh doanh tại Phú Quốc. Chỉ nhập yêu cầu công khai, không nhập dữ liệu khách hàng."});
  const prompt=el("textarea",{id:"hybrid-prompt",rows:9,readonly:true,"aria-label":"Prompt ChatGPT"});
  const status=el("p",{class:"hint",role:"status",id:"hybrid-status"});
  const requiresSkill=LIVE_ORIGIN||ISOLATED_PREVIEW,mayReadSkill=canSubmit();let skillText="",skillReady=!requiresSkill;
  const skillStatus=el("p",{class:"hint",role:"status",id:"marketing-skill-status",text:requiresSkill?(mayReadSkill?"Đang xác minh Skill V1.3…":"Tài khoản chỉ đọc không có quyền truy cập Skill."):""});
  const refreshPrompt=()=>{if(requiresSkill&&!skillReady){prompt.value="Chưa xác minh hoặc không có quyền đọc toàn bộ Skill V1.3.";return;}prompt.value=(requiresSkill?skillText+"\n\n---\nYÊU CẦU VÀ HỢP ĐỒNG JSON PWA\n":"")+"Bạn là Giám đốc Marketing AI cho TPBank Phú Quốc. Nghiên cứu nguồn TPBank công khai, soạn một bản nháp Facebook theo yêu cầu sau: "+(brief.value.trim()||"Đề xuất nội dung hữu ích cho hộ kinh doanh tại Phú Quốc.")+"\nKhông bịa chính sách, phí, lãi suất, ưu đãi hoặc số liệu. Ghi [CẦN TPBANK XÁC NHẬN] khi thiếu bằng chứng. Không dùng dữ liệu khách hàng hoặc tài liệu nội bộ; không tự đánh dấu PASS, duyệt hay đăng. Trả đúng một đối tượng JSON gồm title (tối đa 200 ký tự), body (8000), tags (mảng tối đa 12 chuỗi, mỗi chuỗi 40), source_notes (1000, nguồn và cảnh báo), pillar (100), format (100). Không thêm khóa khác. Không gửi trực tiếp lên Facebook.";};
  brief.addEventListener("input",refreshPrompt);refreshPrompt();
  const copy=el("button",{class:"btn btn-primary",type:"button",disabled:!skillReady,text:requiresSkill?"Sao chép Skill V1.3 + yêu cầu":"Sao chép prompt",onclick:async()=>{if(!skillReady)return;try{await navigator.clipboard.writeText(prompt.value);status.textContent="Đã sao chép. Mở ChatGPT và dán prompt.";}catch{prompt.focus();prompt.select();status.textContent="Hãy sao chép phần văn bản đang được chọn."}}});
  const retrySkill=el("button",{type:"button",class:"btn btn-ghost",hidden:true,text:"Tải lại Skill",onclick:()=>loadSkill()});
  async function loadSkill(){if(!requiresSkill||!mayReadSkill)return;const epoch=sessionEpoch;skillReady=false;copy.disabled=true;retrySkill.hidden=true;skillStatus.textContent="Đang xác minh Skill V1.3…";refreshPrompt();try{const r=await api("skill_read",{},SKILL_FN_URL);if(epoch!==sessionEpoch||state.view!=="ai"||!prompt.isConnected)return;const names=["SKILL.md","references/meta-qa-checklist.md","README.md"];if(r.verified!==true||r.version!=="1.3"||!Array.isArray(r.files)||r.files.length!==3)throw Error("Thiếu tệp Skill V1.3.");const parts=[];for(const name of names){const f=r.files.find(x=>x.filename===name);if(!f||f.version!=="1.3"||typeof f.content!=="string"||!f.content||f.content.length>50000)throw Error("Skill không hợp lệ.");const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(f.content))),x=>x.toString(16).padStart(2,"0")).join("");if(digest!==f.sha256)throw Error("SHA-256 không khớp.");parts.push("--- "+name+" ---\n"+f.content);}if(epoch!==sessionEpoch||state.view!=="ai"||!prompt.isConnected)return;skillText=parts.join("\n\n");skillReady=true;copy.disabled=false;skillStatus.textContent="Đã xác minh đủ 3 tệp nguyên bản · V1.3 · SHA-256 khớp.";refreshPrompt();}catch(e){if(epoch!==sessionEpoch||!prompt.isConnected)return;skillStatus.textContent=e.message||"Không đọc được Skill.";retrySkill.hidden=false;}}
  const input=el("textarea",{id:"hybrid-json",rows:8,maxlength:22000,placeholder:'{"title":"...","body":"...","tags":[],"source_notes":"...","pillar":"...","format":"..."}'});
  const preview=el("div",{id:"hybrid-preview",hidden:true});
  const transfer=el("button",{class:"btn btn-primary",type:"button",id:"hybrid-transfer",disabled:true,text:"Mở bản nháp trong Content Studio"});
  let validated=null;
  input.addEventListener("input",()=>{validated=null;transfer.disabled=true;preview.hidden=true;});
  const validate=el("button",{class:"btn btn-ghost",type:"button",id:"hybrid-validate",text:"Kiểm tra JSON",onclick:()=>{
    validated=null;transfer.disabled=true;preview.hidden=true;
    try{validated=parseHybridDraft(input.value);preview.replaceChildren(el("h3",{text:validated.title}),el("p",{class:"body",text:validated.body}),el("p",{class:"hint",text:"Nguồn: "+(validated.source_notes||"Chưa có")}),el("p",{class:"hint",text:"Hashtag: "+validated.tags.join(", ")}));preview.hidden=false;transfer.disabled=false;status.textContent="Định dạng hợp lệ; nội dung vẫn cần kiểm tra tuân thủ.";}catch(e){status.textContent=e.message;}
  }});
  transfer.addEventListener("click",async()=>{if(!canSubmit()||!validated)return;const draft=validated;transfer.disabled=true;await showView("content");openNewDraft(draft);});
  replaceNodes(target,viewHeading(requiresSkill?"TPBANK MARKETING STUDIO V1.3":"AI Agent Hybrid","ChatGPT Plus · Không gọi OpenAI API từ PWA"),el("div",{class:"workspace-card"},el("h3",{text:"1. Tạo yêu cầu cho ChatGPT"}),el("label",{for:"hybrid-brief",text:"Yêu cầu nội dung"}),brief,el("label",{for:"hybrid-prompt",text:requiresSkill?"Toàn bộ Skill V1.3 + yêu cầu":"Prompt"}),prompt,...(requiresSkill?[skillStatus,retrySkill]:[]),el("div",{class:"row"},copy,el("a",{class:"btn btn-ghost",href:"https://chatgpt.com/",target:"_blank",rel:"noopener noreferrer",text:"Mở ChatGPT"})),status),canSubmit()?el("div",{class:"workspace-card hybrid-import"},el("h3",{text:"2. Nhập kết quả ChatGPT"}),el("p",{class:"hint",text:"Chỉ nhập nội dung công khai. Lưu nháp trước khi gửi duyệt."}),el("label",{for:"hybrid-json",text:"JSON bản nháp"}),input,el("div",{class:"row"},validate,transfer),preview):el("p",{class:"hint",text:"Tài khoản chỉ đọc/duyệt không có quyền nhập bản nháp."}),el("div",{class:"workspace-card hybrid-import"},el("h3",{text:"3. Phân tích và lập kế hoạch"}),el("p",{text:"Tác vụ Fanpage AI trong ChatGPT hỗ trợ báo cáo tuần. Xem thống kê qua Facebook hoặc Metricool đã kết nối trong ChatGPT; dữ liệu thiếu sẽ không được tự suy đoán."}),el("div",{class:"row"},el("button",{class:"btn btn-ghost",type:"button",text:"Facebook / Thống kê",onclick:()=>showView("facebook")}),el("button",{class:"btn btn-ghost",type:"button",text:"Kế hoạch 30 ngày",onclick:()=>showView("relaunch")}))));
  if(["owner","admin"].includes(role())){
    const review = LIVE_ORIGIN && role()==="owner"
      ? (action,payload)=>api(action,payload,COMMAND_REVIEW_FN_URL)
      : null;
    target.prepend(commandCenter(el,review,{onDirector:()=>showView("director")}));
  }
  if(requiresSkill&&mayReadSkill)void loadSkill();
}
function renderWorkspaceSettings(){
  const target=document.getElementById("view-settings"),member=state.me?.member||{};
  replaceNodes(target,viewHeading("Cài đặt","Quyền truy cập và kết nối"),el("div",{class:"workspace-card"},el("h3",{text:"Tài khoản"}),el("p",{text:member.display_name||state.me?.user?.email||""}),el("p",{class:"hint",text:"Vai trò: "+(ROLE[member.role]||member.role||"—")}),el("p",{class:"hint",text:"Backend: "+(state.me?.api_version||"Chưa xác nhận")}),el("p",{class:"hint",id:"owner-self-approval",text:"Tự phê duyệt: "+(canSelfApprove()?"Được backend cấp quyền":"Không được backend cấp quyền")}),el("p",{class:"hint",id:"owner-override-status",text:canOwnerOverride()?"Owner: có thể kiểm tra thủ công, duyệt WARNING khi xác nhận; ghi chú không bắt buộc. Bài FAIL vẫn bị chặn.":"Quyền duyệt ngoại lệ Owner: chưa được backend xác nhận."}),el("div",{class:"row"},el("button",{class:"btn btn-ghost",type:"button",text:"Kết nối Facebook",onclick:()=>showView("facebook")}),el("button",{class:"btn btn-ghost",type:"button",text:"Đăng xuất",onclick:()=>signOutLocal("")}))));
  if(canManageReviewers())target.append(renderReviewerManagement());
}
function renderReviewerManagement(){
  const epoch=sessionEpoch;
  const email=el("input",{id:"reviewer-email",type:"email",maxlength:254,autocomplete:"off",placeholder:"email kiểm duyệt viên"});
  const name=el("input",{id:"reviewer-name",type:"text",maxlength:120,autocomplete:"off",placeholder:"Tên hiển thị (tùy chọn)"});
  const status=el("p",{id:"reviewer-status",role:"status",class:"hint"});
  const list=el("div",{id:"reviewer-list"});
  let busy=false,rows=[];
  const add=el("button",{class:"btn btn-primary",id:"reviewer-add",type:"button",text:"+ Thêm kiểm duyệt viên"});
  const reload=el("button",{class:"btn btn-ghost",type:"button",text:"Tải lại danh sách"});
  const panel=el("section",{class:"workspace-card hybrid-import",id:"reviewer-management"},el("h3",{text:"Quản lý kiểm duyệt viên"}),el("p",{class:"hint",text:"Chỉ Owner được cấp hoặc thu hồi quyền Kiểm duyệt viên. Email phải thuộc tài khoản đăng nhập đã xác thực. Không xóa tài khoản Auth dùng chung."}),el("div",{class:"field"},el("label",{for:"reviewer-email",text:"Email"}),email),el("div",{class:"field"},el("label",{for:"reviewer-name",text:"Tên hiển thị"}),name),el("div",{class:"row"},add,reload),status,list);
  const valid=()=>epoch===sessionEpoch&&panel.isConnected&&canManageReviewers();
  const lock=(value)=>{busy=value;add.disabled=value;reload.disabled=value;for(const b of list.querySelectorAll("button"))b.disabled=value;};
  function draw(){
    if(!valid())return;
    list.replaceChildren(...(rows.length?rows.map(r=>el("div",{class:"workspace-row"},el("div",{class:"workspace-grow"},el("strong",{text:r.display_name||r.email}),el("small",{text:r.email}),el("small",{text:r.is_active?"Đang hoạt động":"Đã thu hồi quyền"})),r.is_active?el("button",{class:"btn btn-reject",type:"button","data-revoke-reviewer":r.user_id,disabled:busy||undefined,text:"Xóa quyền",onclick:()=>change("revoke_reviewer",{user_id:r.user_id},"Thu hồi quyền của "+r.email+"? Tài khoản đăng nhập và lịch sử duyệt được giữ nguyên.")}):null)): [el("p",{class:"hint",text:"Chưa có kiểm duyệt viên."})]));
  }
  async function load(){
    if(!valid())return;lock(true);status.textContent="Đang tải…";
    try{const r=await api("list_reviewers",{},OWNER_FN_URL);if(!valid())return;rows=Array.isArray(r.items)?r.items:[];status.textContent="";draw();}
    catch(e){if(valid())status.textContent=e.message;}finally{if(valid())lock(false);}
  }
  async function change(action,payload,message){
    if(busy||!valid()||!window.confirm(message))return;lock(true);status.textContent="Đang xử lý…";
    try{const r=await api(action,payload,OWNER_FN_URL);if(!valid())return;
      if(action==="grant_reviewer"&&!r.member?.user_id||action==="revoke_reviewer"&&r.revoked!==true)throw Error("Chưa xác nhận thay đổi quyền.");
      if(action==="grant_reviewer"){email.value="";name.value="";}
      toast(action==="grant_reviewer"?"Đã cấp quyền Kiểm duyệt viên.":"Đã thu hồi quyền Kiểm duyệt viên.");
      await load();
    }catch(e){if(valid())status.textContent=e.message;}finally{if(valid())lock(false);}
  }
  add.addEventListener("click",()=>{const value=email.value.trim().toLowerCase();if(!value||!email.checkValidity()){status.textContent="Nhập email hợp lệ.";return;}change("grant_reviewer",{email:value,display_name:name.value.trim()},"Cấp quyền Kiểm duyệt viên cho "+value+"?");});
  reload.addEventListener("click",()=>{if(!busy)load();});
  queueMicrotask(load);
  return panel;
}
function openNewDraft(prefill=null){
  if(!canSubmit()||state.view!=="content")return;
  const box=document.getElementById("draft-create");const title=el("input",{maxlength:200,placeholder:"Tiêu đề",id:"new-draft-title"}),body=el("textarea",{maxlength:8000,rows:6,id:"new-draft-body",placeholder:"Nội dung cần kiểm tra tuân thủ"}),error=el("p",{role:"status",class:"hint"});
  const imageRequired=el("input",{id:"new-draft-image-required",type:"checkbox",checked:true});
  if(prefill){title.value=prefill.title;body.value=prefill.body;}
  const save=el("button",{class:"btn btn-primary",type:"button",text:"Lưu nháp",onclick:async()=>{
    if(!title.value.trim()||!body.value.trim()){error.textContent="Nhập tiêu đề và nội dung.";return;}save.disabled=true;
    try{const r=await mediaCall("create_draft",{title:title.value.trim(),body:body.value.trim(),content_type:"post",tags:prefill?.tags||[],source_notes:prefill?.source_notes||"",pillar:prefill?.pillar||"",format:prefill?.format||"",source_type:prefill?"ai_generated":"manual",image_required:imageRequired.checked});if(!r.item?.id)throw Error("Chưa xác nhận lưu bản nháp.");box.hidden=true;state.filter=r.item.status||"draft";state.selectedId=r.item.id;renderFilters();await refresh();toast(r.duplicate?"Đã có nội dung trùng; mở bản hiện có, không tạo thêm.":"Đã lưu bản nháp; chưa gửi duyệt.");}catch(e){error.textContent=e.message;save.disabled=false;}
  }});
  box.replaceChildren(el("div",{class:"workspace-card"},el("label",{for:"new-draft-title",text:"Tiêu đề"}),title,el("label",{for:"new-draft-body",text:"Nội dung"}),body,el("label",{class:"ack",for:"new-draft-image-required"},imageRequired," Bắt buộc có ảnh khi gửi duyệt"),prefill?el("p",{class:"hint",text:"Nguồn: "+(prefill.source_notes||"Chưa có")+" · Hashtag: "+prefill.tags.join(", ")+" · Chưa kiểm tra tuân thủ."}):null,error,el("div",{class:"row"},save,el("button",{class:"btn btn-ghost",type:"button",text:"Huỷ",onclick:()=>{box.hidden=true;}}))));box.hidden=false;title.focus();
}

function renderCounts() {
  const box = document.getElementById("counts");
  if (!box) return;
  const c = state.counts ?? {};
  const cell = (n, label) => el("button", { class: "count v51-status-tile",type:"button","aria-label":"Lọc nhanh: "+label,"data-status":({"Chờ duyệt":"pending_approval","Nháp":"draft","Đã duyệt":"approved","Đã đăng":"published"})[label],"aria-pressed":String(state.filter===({"Chờ duyệt":"pending_approval","Nháp":"draft","Đã duyệt":"approved","Đã đăng":"published"})[label]),onclick:()=>{const f=({"Chờ duyệt":"pending_approval","Nháp":"draft","Đã duyệt":"approved","Đã đăng":"published"})[label];state.filter=f;state.selectedId=null;renderFilters();void refresh();}}, el("b", { text: Number.isFinite(n) ? String(n) : "–" }), el("span", { text: label }));
  box.replaceChildren(cell(c.drafts, "Nháp"), cell(c.pending_approval, "Chờ duyệt"), cell(c.approved, "Đã duyệt"), cell(c.published, "Đã đăng"));
}

function renderFilters() {
  const box = document.getElementById("filters");
  if (!box) return;
  box.replaceChildren(...FILTERS.map(([value, label]) => el("button", {
    class: "chip", type: "button", "aria-pressed": String(state.filter === value), "data-filter": value || "all",
    onclick: async () => { if (state.filter === value) return; state.filter = value; state.selectedId = null; renderFilters(); await refresh(); },
    text: label,
  })));
}

async function refresh() {
  const seq=++refreshSeq, epoch=sessionEpoch, filter=state.filter;
  const key="list_content:"+JSON.stringify(filter?{status:filter}:{}),cached=readCache.get(key);
  state.loading=!(cached&&Date.now()-cached.at<20000);state.listError="";
  if(!state.loading)state.items=Array.isArray(cached.result.items)?cached.result.items:[];
  renderList();
  try {
    const [dash, list] = await Promise.all([
      api("dashboard").catch(() => null),
      api("list_content", filter ? { status: filter } : {}),
    ]);
    if(seq!==refreshSeq||epoch!==sessionEpoch||!sharedReview(state.view))return;
    if (dash?.counts) state.counts = dash.counts;
    state.items = Array.isArray(list.items) ? list.items : [];
  } catch (err) {
    if (err.status === 401||seq!==refreshSeq||epoch!==sessionEpoch||!sharedReview(state.view)) return;
    state.listError = err.message;
  }
  state.loading = false;
  if (state.selectedId && !state.items.some((i) => i.id === state.selectedId)) state.selectedId = null;
  renderCounts();
  renderList();
  renderDetail();
}

function renderList() {
  const box = document.getElementById("list");
  if (!box) return;
  if (state.loading) { box.replaceChildren(el("p", { class: "empty", text: "Đang tải bài…" })); return; }
  if (state.listError) {
    box.replaceChildren(el("div", { class: "alert alert-error", role: "alert", text: state.listError }),
      el("button", { class: "btn btn-ghost", type: "button", onclick: () => refresh(), text: "Tải lại" }));
    return;
  }
  if (!state.items.length) {
    const label = FILTERS.find(([v]) => v === state.filter)?.[1] ?? "";
    box.replaceChildren(el("p", { class: "empty", text: state.filter ? `Không có bài nào ở trạng thái “${label}”.` : "Chưa có bài nào." }));
    return;
  }
  const query=state.search.trim().toLocaleLowerCase("vi");
  const visible=state.items.filter(i=>!query||(str(i.title)+" "+str(i.body)).toLocaleLowerCase("vi").includes(query));
  if(!visible.length){box.replaceChildren(el("p",{class:"empty",text:"Không tìm thấy bài phù hợp."}));return;}
  box.replaceChildren(...visible.map((item) => {
    const c = complianceOf(item);
    const open=()=>{state.selectedId=item.id;renderList();renderDetail();document.getElementById("layout")?.classList.add("show-detail");window.scrollTo({top:0});};
    const editable=canSubmit()&&["idea","draft","rejected","pending_approval"].includes(item.status);
    return el("article",{class:"premium-post"},el("button", {
      class: "item premium-post-main", type: "button", "data-id": item.id, "aria-current": String(item.id === state.selectedId),
      onclick:open,
    },
    editorialThumb(item),el("div",{class:"premium-post-text"},el("div", { class: "t", text: str(item.title) || "(Chưa có tiêu đề)" }),
    el("div", { class: "m" },
      el("span", { class: `badge st-${item.status}`, text: STATUS[item.status] || item.status }),
      el("span", { class: `badge c-${c.level}`, text: c.level === "NONE" ? "Chưa KT" : c.level }),
      el("span", {class:"premium-post-date", text: item.scheduled_at?"Dự kiến: "+fmtDate(item.scheduled_at):"Chưa hẹn ngày" })))),
      el("div",{class:"premium-post-actions"},editable?el("button",{class:"btn btn-ghost",type:"button",text:"Chỉnh sửa",onclick:()=>{open();document.querySelector("#detail [data-action=edit-draft]")?.click();}}):null,el("button",{class:"btn btn-ghost",type:"button",text:"Sao chép",onclick:async()=>{try{await navigator.clipboard.writeText(str(item.body));toast("Đã sao chép nội dung.");}catch{toast("Không thể sao chép tự động.");}}}),el("button",{class:"btn btn-primary",type:"button",text:item.status==="pending_approval"&&canApprove()?"Mở duyệt":item.status==="approved"?"Xem lịch":"Chi tiết",onclick:open})));
  }));
}

// Read-only thumbnail: use the actual attachment, never infer an image from the title.
function editorialThumb(item){
 const assets=presentationAssets(item),meta=parseMeta(item.metadata)||{};
 const origin=new URL(CONFIG.supabaseUrl).origin,epoch=sessionEpoch;
 const node=el("span",{class:"premium-thumb","aria-hidden":"true"});
 const placeholder=(label)=>node.replaceChildren(el("span",{class:"premium-thumb-placeholder"},el("span",{class:"premium-thumb-symbol",text:"▧"}),el("span",{class:"premium-thumb-label",text:label})));
 const active=()=>node.isConnected&&epoch===sessionEpoch;
 const safeUrl=(raw,privateOnly=false)=>{try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&(u.origin===origin||(!privateOnly&&u.origin==="https://tpb.vn"))?u.href:null;}catch{return null;}};
 const sources=[];
 for(const asset of assets){
  if(validAsset(item.id,asset))sources.push({get:async()=>safeUrl((await mediaCall("sign",{id:item.id,bucket:asset.bucket,path:asset.path})).url,true)});
 }
 // The old six-poster endpoint signs only the exact manifest-linked attachment.
 const legacy=LEGACY_MEDIA_MANIFEST.find(x=>x.id===item.id);
 if(legacy&&assets.some(a=>a.bucket==="fanpage-draft-media"&&a.path===legacy.id+"/"+legacy.sha256+".webp"))sources.push({get:async()=>safeUrl((await api("sign",{id:item.id},MEDIA_FN_URL)).url,true)});
 const values=[...visibleImageLinks(item,CONFIG.supabaseUrl),item.image_url,item.media_url,item.cover_url,...(Array.isArray(item.media)?item.media:[])];
 const hidden=["published","archived"].includes(item.status)&&Array.isArray(meta.hidden_internal_images)?meta.hidden_internal_images:[];
 const seen=new Set();
 for(const value of values){
  if(value?.type==="canva_design"||value?.isLink||value?.bucket)continue;
  const url=safeUrl(typeof value==="string"?value:value?.url||value?.src);
  if(url&&!hidden.some(x=>x?.url===url)&&!seen.has(url)){seen.add(url);sources.push({get:async()=>url});}
 }
 placeholder(sources.length?"Đang tải ảnh…":(assets.length?"Ảnh chưa khả dụng":"Chưa có ảnh"));
 if(!sources.length)return node;
 // Mount before requesting; start only near viewport when supported.
 async function load(){
  for(const source of sources){
   if(!active())return;
   try{
    const url=await source.get();if(!active())return;if(!url)continue;
    const img=el("img",{alt:"",decoding:"async",referrerpolicy:"no-referrer"});
    const loaded=await new Promise(resolve=>{let timer;const finish=ok=>{clearTimeout(timer);img.onload=null;img.onerror=null;resolve(ok);};img.onload=()=>finish(true);img.onerror=()=>finish(false);timer=setTimeout(()=>finish(false),15000);img.src=url;});
    if(!active())return;if(loaded){node.replaceChildren(img);return;}
   }catch(err){if(!active()||err?.status===401)return;}
  }
  if(active())placeholder("Không tải được ảnh");
 }
 queueMicrotask(()=>{
  if(!active())return;
  if(!window.IntersectionObserver){void load();return;}
  const observer=new IntersectionObserver(entries=>{if(!entries.some(e=>e.isIntersecting))return;observer.disconnect();void load();},{rootMargin:"40px"});
  observer.observe(node);
 });
 return node;
}

function fact(label, value) {
  const v = optionalText(value);
  return v ? [el("dt", { text: label }), el("dd", { text: v })] : [];
}

const MEDIA_FN_URL = `${CONFIG.supabaseUrl}/functions/v1/fanpage-media`;
const LEGACY_MEDIA_MANIFEST = [{"index":1,"id":"b9b8443a-c15f-414a-a48b-62d15edfbccc","sha256":"ef1cb84c42ff328c6afad61bffa711d919cafd2fe5133d34b13e492a21fa47e4","name":"01-QR-Van-Nang.webp"},{"index":2,"id":"48d4edfd-0e71-4711-a2cf-b642b41f1133","sha256":"a95972a42f6771a149ec7fe9e10436fbf508567c99ec5c1f8652a09b52edf443","name":"02-May-POS.webp"},{"index":3,"id":"5c6a8a4a-ccc4-4a67-a828-89a7e4638109","sha256":"813f1e0a94c21df3a332d412c21b93c8f63a16ea30d4030bc020d66c0d61d333","name":"03-SoftPOS.webp"},{"index":4,"id":"f581101e-0855-4efb-9191-61b0164e16c7","sha256":"e222b10d70b31a1a1caccea55995e99d1aa33f71a12eda4c08c78f4a2907e713","name":"04-Tai-Khoan-Ho-Kinh-Doanh.webp"},{"index":5,"id":"1637b9c8-b263-43c8-9c5d-b61e170f1174","sha256":"33ecc1620e5c1e330b66f357eb58ae486d99192c879f745e557b01139d8f9743","name":"05-Chi-Luong.webp"},{"index":6,"id":"0020c2af-988c-4a13-8975-93f1c791c5e8","sha256":"aff6da19d65919c6e09fcaf7799f0a24256a6cc46319031548099df9d9d6f6e4","name":"06-Vay-Mua-O-To.webp"}];
function mediaCall(action,payload={}){return api(action,payload,MEDIA_V39_URL);}
function renderBatchImages(items,selectedId=null){return batchMediaPanel({el,items,selectedId,call:mediaCall,origin:new URL(CONFIG.supabaseUrl).origin,onItem:mergeItem,onFinish:({ok,failed})=>{toast("Đã kiểm tra "+ok+" ảnh"+(failed?"; còn "+failed+" ảnh lỗi":" hiển thị OK")+".");if(!failed&&selectedId)refresh();}});}
function renderMediaImport() {
  if (!["owner","admin"].includes(state.me?.member?.role)) return null;
  const status = el("p", { class: "hint", role: "status", text: "" });
  const input = el("input", { type: "file", accept: ".json,application/json", hidden: true });
  const button = el("button", { class: "btn btn-ghost", type: "button", text: "Đồng bộ bộ 6 ảnh", onclick: () => input.click() });
  input.addEventListener("change", async () => {
    const file = input.files?.[0]; if (!file) return;
    button.disabled = true;
    let succeeded = 0; const errors = [];
    try {
      if (file.size > 10000000) throw new Error("Tệp nhập quá lớn.");
      const bundle = JSON.parse(await file.text());
      if (bundle.version !== 1 || !Array.isArray(bundle.files) || bundle.files.length !== 6 ||
          new Set(bundle.files.map(x=>x.index)).size !== 6 ||
          !bundle.files.every(x=>Number.isInteger(x.index)&&x.index>=1&&x.index<=6&&typeof x.name==="string"&&typeof x.base64==="string")) throw new Error("Tệp không đúng định dạng bộ 6 ảnh.");
      for (const image of bundle.files) {
        status.textContent = `Đang đồng bộ ${image.index}/6 — ${image.name}`;
        try { const entry=LEGACY_MEDIA_MANIFEST.find(x=>x.index===image.index&&x.name===image.name);if(!entry)throw Error("Ảnh không khớp bộ 6 ảnh gốc.");const r=await mediaCall("upload_original",{id:entry.id,name:entry.name,base64:image.base64,sha256:entry.sha256});if(r.item?.id!==entry.id||!r.verified)throw Error("Chưa xác nhận ảnh.");succeeded++; }
        catch(err){ errors.push(image.name+": "+err.message); if(err.status===401) break; }
      }
      status.textContent = `Đã lưu ${succeeded}/6 ảnh. ${errors.join(" · ")}`;
      if(state.view==="media")await renderMediaWorkspace();else{state.filter = "draft"; renderFilters(); await refresh();}
      toast(`Đã lưu ${succeeded}/6 ảnh; chưa đăng bài.`);
    } catch(err) { status.textContent=err.message; }
    finally { input.value=""; button.disabled=false; }
  });
  return el("div", {class:"card"},button,input,status);
}
function renderPrivateImage(item, asset) {
  if(asset.bucket===ORIGINALS||validAsset(item.id,asset))return originalImagePanel({el,item,asset,call:mediaCall,origin:new URL(CONFIG.supabaseUrl).origin});
  const box=el("figure",{class:"draft-media-item"});
  const caption=el("figcaption",{text:"Đang tải ảnh chất lượng cao…"});
  box.append(caption);
  api("sign",{id:item.id},MEDIA_FN_URL).then(result=>{
    if(!result.url) {caption.textContent="Không tìm thấy tệp ảnh.";return;}
    const u=new URL(result.url); if(u.protocol!=="https:"||u.origin!==new URL(CONFIG.supabaseUrl).origin) throw new Error("Sai máy chủ ảnh.");
    const img=el("img",{src:u.href,alt:asset.label||"Ảnh bài đăng",loading:"lazy",class:"workspace-image",referrerpolicy:"no-referrer",onerror:()=>{caption.textContent="Không tải được ảnh. Mở lại bài để thử lại.";}});
    caption.textContent="";caption.hidden=true;
    box.replaceChildren(img,caption,el("a",{href:u.href,target:"_blank",rel:"noopener noreferrer",text:"Mở ảnh chất lượng cao"}));
  }).catch(err=>{caption.textContent=err.message||"Không tải được ảnh.";});
  return box;
}
function presentationAssets(item){
 const assets=mediaAssets(item),meta=parseMeta(item.metadata);
 if(!["published","archived"].includes(item.status)||!Array.isArray(meta.hidden_internal_images))return assets;
 return assets.filter(a=>!meta.hidden_internal_images.some(h=>h?.bucket===a?.bucket&&h?.path===a?.path));
}
// Detach eligible attachments; published/archived hide only from Content Studio.
function draftImageRemoval(item,asset){
  const external=!!asset.url&&!asset.bucket;
  if(!canSubmit()||(external?!visibleImageLinks(item,CONFIG.supabaseUrl).some(x=>x.url===asset.url):!validAsset(item.id,asset)))return null;
  const locked=["approved","scheduled"].includes(item.status);
  const historical=["published","archived"].includes(item.status);
  if(historical&&!["owner","admin"].includes(role()))return null;
  if(!["idea","draft","rejected","pending_approval","approved","scheduled","published","archived"].includes(item.status))return null;
  const msg=el("p",{class:"hint",role:"status",text:""});
  const btn=el("button",{class:"btn btn-ghost draft-remove-image",type:"button",text:"Xóa ảnh","aria-label":"Xóa ảnh "+(asset.label||"đính kèm")});
  let busy=false;
  btn.addEventListener("click",async()=>{
    if(busy||!btn.isConnected||!canSubmit())return;
    if(locked){
      msg.textContent="Cần Owner hủy lịch/hủy phê duyệt và đối soát Meta/Metricool trước khi xóa ảnh. Không thay đổi hàng đợi đang chạy.";
      const target=item.status==="scheduled"?document.querySelector("#live-publish-item"):document.querySelector("#lifecycle-actions")||document.querySelector("#live-publish-item");
      if(item.status==="approved"&&role()==="owner")target?.querySelector?.('[data-lifecycle="cancel_approval"]')?.click();
      target?.scrollIntoView?.({block:"center"});
      return;
    }
    if(document.querySelector('#detail [data-action="save-draft"]')?.closest(".confirm")?.hidden===false){msg.textContent="Hãy lưu hoặc hủy phần chỉnh sửa nội dung trước khi xóa ảnh.";return;}
    const warning=historical?"Ẩn ảnh khỏi hiển thị Content Studio? Bài đã đăng, lịch sử và file gốc không thay đổi.":item.status==="pending_approval"?"Gỡ ảnh và đưa bài về Nháp để kiểm tra, duyệt lại? File gốc được giữ nguyên.":"Xóa ảnh khỏi bài? Nội dung và file ảnh gốc vẫn được giữ nguyên.";
    if(!window.confirm(warning))return;
    const epoch=sessionEpoch;busy=true;btn.disabled=true;msg.textContent="Đang xóa ảnh…";
    try{
      const r=await mediaCall("remove_image",{id:item.id,...(external?{image_url:asset.url}:{bucket:asset.bucket,path:asset.path}),expected_updated_at:item.updated_at});
      if(epoch!==sessionEpoch)return;
      if(r.item?.id!==item.id||r.removed!==true||(external?visibleImageLinks(r.item,CONFIG.supabaseUrl).some(a=>a.url===asset.url):presentationAssets(r.item).some(a=>a.bucket===asset.bucket&&a.path===asset.path))||(historical?r.presentation_only!==true:item.status==="pending_approval"&&r.item.status!=="draft"))throw Error("Máy chủ chưa xác nhận xóa ảnh. Hãy tải lại bài.");
      mergeItem(r.item);
      if(item.status==="pending_approval"){state.filter="draft";state.selectedId=item.id;renderFilters();}
      toast(historical?"Đã ẩn ảnh trong Content Studio; không thay đổi Facebook.":"Đã gỡ ảnh. File gốc được giữ nguyên.");
      if(state.selectedId===item.id&&sharedReview(state.view)){renderList();renderDetail();await refresh();}
    }catch(err){if(epoch===sessionEpoch&&btn.isConnected){msg.textContent=err.message||"Không xóa được ảnh.";btn.disabled=false;}}
    finally{busy=false;}
  });
  return el("div",{class:"draft-remove-image-controls"},btn,msg);
}
function renderImagePreview(item, meta, allowRemoval=false) {
  const assets = presentationAssets(item);
  const privateAssets = Array.isArray(assets) ? assets.filter(x=>["fanpage-draft-media",ORIGINALS,...(ISOLATED_PREVIEW?["fanpage-v52-preview-media"]:[])].includes(x?.bucket)&&x?.path) : [];
  const persisted=visibleImageLinks(item,CONFIG.supabaseUrl);
  const candidates=[item.image_url,item.media_url,item.cover_url,...(Array.isArray(item.media)?item.media:[])];
  const entries=new Map(persisted.map(x=>[x.url,x]));
  const hidden=["published","archived"].includes(item.status)&&Array.isArray(meta.hidden_internal_images)?meta.hidden_internal_images:[];
  for (const value of candidates) {
    const raw = typeof value === "string" ? value : (value?.url || value?.src || "");
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username || url.password || !["canva.link","canva.com","www.canva.com",new URL(CONFIG.supabaseUrl).hostname,"tpb.vn"].includes(url.hostname)) continue;
      if(!hidden.some(x=>x?.url===url.href)&&!entries.has(url.href))entries.set(url.href, { url: url.href, isLink: value?.type === "canva_design", label: value?.label || "" });
    } catch { /* URL không hợp lệ */ }
  }
  if (!entries.size && !privateAssets.length) return el("p", { class: "hint", text: "Bài nháp chưa có hình ảnh đính kèm." });
  return el("div", { class: "draft-media" }, ...privateAssets.map(asset=>{const figure=renderPrivateImage(item,asset),remove=allowRemoval?draftImageRemoval(item,asset):null;return remove?el("div",{class:"draft-media-entry"},figure,remove):figure;}), ...Array.from(entries.values()).slice(0,8).map((asset, index) => {
    const link = el("a", { href: asset.url, target: "_blank", rel: "noopener noreferrer", text: asset.isLink ? "Mở thiết kế Canva" : "Mở ảnh gốc" });
    const caption = el("figcaption", { text: asset.label || "Ảnh " + (index + 1) });
    const img = asset.isLink ? null : el("img", { src: asset.url, alt: "Ảnh bài đăng " + (index + 1), class:"workspace-image", loading: "lazy", referrerpolicy: "no-referrer",
      onerror: (event) => { event.currentTarget.hidden = true; caption.textContent = "Không tải được ảnh. Hãy kiểm tra đường dẫn."; } });
    const figure=el("figure",{class:"draft-media-item"},img,caption,link);
    const remove=allowRemoval&&persisted.some(x=>x.url===asset.url)?draftImageRemoval(item,asset):null;
    return remove?el("div",{class:"draft-media-entry"},figure,remove):figure;
  }));
}

function renderDetail() {
  const box = document.getElementById("detail");
  if (!box) return;
  const item = state.items.find((i) => i.id === state.selectedId);
  const layout = document.getElementById("layout");
  if (!item) {
    layout?.classList.remove("show-detail");
    box.replaceChildren(el("div", { class: "detail" }, el("p", { class: "empty", text: state.items.length ? "Chọn một bài ở danh sách để đọc và duyệt." : "Không có bài để xem." })));
    return;
  }
  const meta = parseMeta(item.metadata);
  const c = complianceOf(item);
  const tags = Array.isArray(item.tags) ? item.tags.filter((t) => typeof t === "string" && t.trim()) : [];
  const lastReview = item.last_review && typeof item.last_review === "object" ? item.last_review : null; // có từ v8 trở đi

  const back = el("button", {
    class: "back", type: "button", text: "← Danh sách",
    onclick: () => { state.selectedId = null; layout?.classList.remove("show-detail"); renderList(); renderDetail(); },
  });
  const complianceText = [optionalText(c.data?.notes), optionalText(c.data?.checked_at) ? `Kiểm tra ngày ${optionalText(c.data.checked_at)}` : ""].filter(Boolean).join(" · ");

  box.replaceChildren(el("article", { class: "detail", "data-id": item.id },
    back,
    el("div", { class: "m" },
      el("span", { class: `badge st-${item.status}`, text: STATUS[item.status] || item.status }), " ",
      el("span", { class: `badge c-${c.level}`, text: COMPLIANCE[c.level] })),
    el("h2", { text: str(item.title) || "(Chưa có tiêu đề)" }),
    el("details",{class:"v51-fold editorial-info"},el("summary",{text:"Thông tin & kế hoạch"}),el("dl", { class: "facts" },
      fact("Ngày đăng dự kiến", fmtDate(item.scheduled_at)),
      fact("Mục tiêu", meta.objective), fact("Đối tượng", meta.audience), fact("Thông điệp", meta.message),
      fact("Lời kêu gọi", meta.cta), fact("Định dạng", meta.format), fact("Nhóm nội dung", meta.pillar),
      fact("Kế hoạch", meta.plan), fact("Người soạn", meta.agent),
      item.approved_at ? fact("Duyệt lúc", fmtDate(item.approved_at)) : [])),
    el("div", { class: "section-title", text: "Nội dung bài" }),
    el("div", { class: "body", text: str(item.body) }),
    el("div", { class: "section-title", text: "Hình ảnh trong bài đăng" }),
    renderImagePreview(item, meta, true),
    canSubmit()&&SUBMITTABLE.includes(item.status)?renderBatchImages([item],item.id):null,
    tags.length ? el("div", { class: "section-title", text: "Hashtag" }) : null,
    tags.length ? el("div", { class: "tags" }, tags.map((t) => el("span", { class: "tag", text: `#${t.replace(/^#/, "")}` }))) : null,
    el("div", { class: "section-title", text: "Kết quả tuân thủ" }),
    el("div", { class: `note note-${c.level}`, text: complianceText || (c.level === "NONE" ? "Bài chưa có kết quả kiểm tra tuân thủ. Owner có thể duyệt ngoại lệ nếu được backend cấp quyền." : COMPLIANCE[c.level]) }),
    optionalText(item.source_notes) ? el("details",{class:"v51-fold"},el("summary",{text:"Nguồn xác minh"}),el("div",{class:"sources",text:optionalText(item.source_notes)})):null,
    lastReview ? el("div", { class: "section-title", text: "Lần duyệt gần nhất" }) : null,
    lastReview ? el("div", { class: "note note-NONE", text: [STATUS[lastReview.action] || str(lastReview.action), fmtDate(lastReview.at), optionalText(lastReview.note)].filter(Boolean).join(" · ") }) : null,
    renderDraftEditor(item),
    policyPanel(el,item),
    renderActions(item, c.level, str(c.data?.notes)),
    role()==="owner"&&LIVE_ORIGIN&&["approved","scheduled","published"].includes(item.status)?livePublishing({el,item,call:publishCall,onRefresh:()=>{invalidateReads();void refresh();}}):null,
    role()==="owner"&&!LIVE_ORIGIN&&["approved","scheduled","published"].includes(item.status)?schedulePanel({el,item,live:LIVE_ORIGIN,call:(action,payload)=>api(action,payload,CARE_FN_URL),preflightCall: ["https://deploy-preview-3--tpbank-ai-fanpage-manager.netlify.app","http://127.0.0.1:4173"].includes(location.origin)?(action,payload)=>api(action,payload,PUBLISH_PREFLIGHT_URL):null}):null,
    role()==="owner"?lifecyclePanel({el,item,call:(action,payload)=>api(action,payload,CARE_FN_URL),onChanged:async(updated,label)=>{mergeItem(updated);toast(label+" thành công.");await refresh();}}):null));
}

function renderDraftEditor(item) {
  if (!canSubmit() || !["idea", "draft", "rejected", "pending_approval"].includes(item.status)) return null;
  const box = el("div", { class: "actions" });
  const edit = el("button", { class: "btn btn-primary", type: "button", "data-action": "edit-draft", text: "Chỉnh sửa bản nháp" });
  const title = el("input", { id: "draft-title", type: "text", maxlength: "200", value: str(item.title) });
  const body = el("textarea", { id: "draft-body", maxlength: "8000", rows: "12" });
  body.value = str(item.body);
  const error = el("div", { class: "alert alert-error", role: "alert", hidden: true });
  const save = el("button", { class: "btn btn-primary", type: "button", "data-action": "save-draft", text: "Lưu bản nháp" });
  const cancel = el("button", { class: "btn btn-ghost", type: "button", text: "Huỷ" });
  const form = el("div", { class: "confirm", hidden: true },
    el("label", { for: "draft-title", text: "Tiêu đề" }), title,
    el("label", { for: "draft-body", text: "Nội dung bài viết" }), body,
    el("p", { class: "hint", text: "Sửa nội dung: về Nháp, kiểm tra tuân thủ lại. Giữ nguyên ảnh và lịch." }),
    el("div", { class: "row" }, save, cancel), error);
  const toggle = (editing) => {
    form.hidden = !editing; edit.hidden = editing;
    for(let sibling=box.nextElementSibling;sibling;sibling=sibling.nextElementSibling){if(editing){sibling.dataset.editorPreviouslyHidden=String(sibling.hidden);sibling.hidden=true;}else if("editorPreviouslyHidden" in sibling.dataset){sibling.hidden=sibling.dataset.editorPreviouslyHidden==="true";delete sibling.dataset.editorPreviouslyHidden;}}
  };
  edit.addEventListener("click", () => { toggle(true); title.focus(); });
  cancel.addEventListener("click", () => { title.value = str(item.title); body.value = str(item.body); error.hidden = true; toggle(false); });
  save.addEventListener("click", async () => {
    error.hidden = true;
    const nextTitle = title.value.trim(), nextBody = body.value.trim();
    if (!nextTitle || !nextBody || nextTitle.length > 200 || nextBody.length > 8000) {
      error.textContent = "Nhập tiêu đề và nội dung hợp lệ (tối đa 200 và 8.000 ký tự)."; error.hidden = false; return;
    }
    if (nextTitle === str(item.title) && nextBody === str(item.body)) { toggle(false); return; }
    save.disabled = cancel.disabled = true;
    try {
      const result = await api("save_content", { id: item.id, ...(ISOLATED_PREVIEW?{expected_updated_at:item.updated_at}:{}), title: nextTitle, body: nextBody,
        content_type: item.content_type || "post", tags: Array.isArray(item.tags) ? item.tags : [],
        scheduled_at: item.scheduled_at ?? null, submit: false });
      mergeItem(result.item);
      state.filter = "draft"; state.selectedId = item.id; renderFilters();
      toast("Đã lưu bản nháp. Kiểm tra tuân thủ trước khi duyệt.");
      await refresh();
    } catch (err) {
      if (err.status === 401) return;
      error.textContent = err.message; error.hidden = false;
      save.disabled = cancel.disabled = false;
    }
  });
  box.append(edit, form);
  return box;
}

function renderActions(item, level, warningText = "") {
  const box=el("div",{class:"actions"});
  const error=el("div",{class:"alert alert-error",role:"alert",hidden:true});
  const showError=msg=>{error.textContent=msg;error.hidden=false;};
  const reloadError=(err,prefix="")=>{
    showError(prefix+err.message+" Hãy tải lại để đối soát trước khi thao tác tiếp.");
    error.append(el("button",{class:"btn btn-ghost",type:"button",text:"Tải lại bài",onclick:()=>refresh()}));
  };
  if(item.status==="pending_approval"&&canApprove()){
    const note=el("textarea",{id:"review-note",maxlength:"1000",placeholder:"Ghi chú thêm nếu cần",rows:"2"});
    const approve=el("button",{class:"btn btn-approve",type:"button","data-action":"approve",text:"Duyệt"});
    const reject=el("button",{class:"btn btn-reject",type:"button","data-action":"reject",text:"Từ chối"});
    const hint=el("p",{class:"hint",role:"status"});
    const ownerOverride=canOwnerOverride();
    const manualEligible=ownerOverride&&level==="NONE"&&item.platform==="facebook"&&item.content_type==="post"&&String(parseMeta(item.metadata).compliance?.overall||"").toUpperCase()!=="FAIL";
    const manualAck=manualEligible?el("input",{type:"checkbox",id:"manual-compliance-ack"}):null;
    const manualRow=manualAck?el("label",{class:"ack",for:"manual-compliance-ack"},manualAck," Tôi đã trực tiếp kiểm tra nội dung, nguồn, poster, điều kiện sản phẩm và chấp nhận kết quả WARNING của kiểm tra thủ công."):null;
    const ackBox=level==="WARNING"?el("input",{type:"checkbox",id:"warning-ack","data-role":"warning-ack"}):null;
    const ackRow=ackBox?el("label",{class:"ack",for:"warning-ack"},ackBox," Tôi xác nhận đã xử lý điểm cảnh báo: "+(warningText||"(xem kết quả tuân thủ phía trên)")):null;
    const internalQueue=LIVE_ORIGIN&&schedulerMode==="internal"&&ownerOverride&&item.platform==="facebook"&&item.content_type==="post"&&!!item.scheduled_at;
    const manualBtn=manualEligible?el("button",{class:"btn btn-approve",type:"button","data-action":"manual-approve",text:internalQueue?"Kiểm tra thủ công, duyệt & đặt lịch":"Kiểm tra thủ công & duyệt"}):null;
    const confirmBox=el("div",{class:"confirm",hidden:true});
    let busy=false,uncertain=false;
    if(internalQueue)approve.textContent="Duyệt & đặt lịch";
    if(manualBtn)approve.hidden=true;
    const update=()=>{
      approve.disabled=busy||uncertain||level==="FAIL"||level==="NONE"||(level==="WARNING"&&!ackBox.checked);
      reject.disabled=busy||uncertain;
      if(manualBtn)manualBtn.disabled=busy||uncertain||!manualAck.checked;
      if(ackBox)ackBox.disabled=busy||uncertain;
      if(manualAck)manualAck.disabled=busy||uncertain;
      note.disabled=busy||uncertain;
      hint.textContent=busy?"Đang xử lý…":uncertain?"Tải lại bài trước khi thao tác tiếp.":level==="FAIL"?"Bài FAIL không được duyệt.":level==="WARNING"?"Xác nhận cảnh báo rồi bấm duyệt. Ghi chú không bắt buộc.":level==="NONE"?(manualEligible?"Owner có thể kiểm tra thủ công và duyệt trong một luồng.":"Cần kết quả tuân thủ hợp lệ trước khi duyệt."):(internalQueue?"Duyệt và đưa vào hàng đợi; chỉ đăng khi đến giờ.":"Duyệt nội dung, chưa đăng bài.");
    };
    if(ackBox)ackBox.addEventListener("change",update);
    if(manualAck)manualAck.addEventListener("change",update);
    const auditNote=(decision,manual=false)=>{
      const typed=note.value.trim();
      if(decision==="reject")return typed.length>=MIN_REJECT_NOTE?typed:("Từ chối: cần người soạn kiểm tra và chỉnh sửa."+(typed?" "+typed:""));
      if(manual)return typed.length>=MIN_WARNING_NOTE?typed:("Owner xác nhận kiểm tra thủ công nội dung, nguồn, poster và điều kiện sản phẩm."+(typed?" "+typed:""));
      if(level==="WARNING")return typed.length>=MIN_WARNING_NOTE?typed:("Người duyệt xác nhận đã xử lý cảnh báo tuân thủ."+(typed?" "+typed:""));
      return typed;
    };
    async function review(decision,manual=false){
      update();
      if(busy||uncertain||(manual?manualBtn?.disabled:decision==="approve"?approve.disabled:reject.disabled))return;
      const queue=decision==="approve"&&internalQueue;
      const ack=manual||ackBox?.checked===true;
      const message=auditNote(decision,manual).slice(0,1000);
      let current=item,manualSaved=false;
      busy=true;error.hidden=true;confirmBox.hidden=true;update();
      try{
        if(manual){
          const checked=await api("owner_manual_compliance",{id:item.id,expected_updated_at:item.updated_at,note:message,acknowledge_manual:true},OWNER_FN_URL);
          if(checked.manual_review!==true||checked.item?.id!==item.id||checked.item?.status!=="pending_approval"||complianceOf(checked.item).level!=="WARNING"||!checked.item.updated_at)throw Error("Chưa xác nhận kết quả kiểm tra thủ công.");
          current=checked.item;manualSaved=true;mergeItem(current);
        }
        const payload={id:current.id,expected_updated_at:current.updated_at,note:message,acknowledge_override:ack};
        const res=queue?await publishCall("approve_queue",{...payload,confirm:true}):ownerOverride?await api("owner_review",{...payload,decision},OWNER_FN_URL):await api("review_content",{id:item.id,...(ISOLATED_PREVIEW?{expected_updated_at:item.updated_at}:{}),decision,note:message,acknowledge_warning:decision==="approve"&&ack});
        if(res.item?.id!==item.id||res.item?.status!==(decision==="approve"?"approved":"rejected"))throw Error("Chưa xác nhận trạng thái bài.");
        if(queue&&(!res.job||res.job.content_id!==item.id||res.job.state!=="queued"))throw Error("Chưa xác nhận giao dịch hàng đợi.");
        mergeItem(res.item);
        toast(queue?"Đã duyệt và vào hàng đợi nội bộ. Chưa đăng.":decision==="approve"?"Đã duyệt nội dung.":"Đã từ chối bài.");
        await refresh();
      }catch(err){if(err.status===401)return;uncertain=true;reloadError(err,manualSaved?"Đã lưu kiểm tra thủ công; chưa xác nhận duyệt/đặt lịch. ":"");}
      finally{busy=false;update();}
    }
    approve.addEventListener("click",()=>review("approve"));
    if(manualBtn)manualBtn.addEventListener("click",()=>review("approve",true));
    reject.addEventListener("click",()=>{
      if(busy||uncertain)return;
      confirmBox.replaceChildren(el("p",{text:"Từ chối bài và yêu cầu người soạn kiểm tra, chỉnh sửa?"}),el("div",{class:"row"},
        el("button",{class:"btn btn-reject",type:"button","data-confirm":"reject",text:"Xác nhận từ chối",onclick:()=>review("reject")}),
        el("button",{class:"btn btn-ghost",type:"button",text:"Hủy",onclick:()=>{confirmBox.hidden=true;}})));
      confirmBox.hidden=false;
    });
    update();
    appendNodes(box,ackRow,manualRow,el("details",{class:"v51-fold"},el("summary",{text:"Ghi chú (không bắt buộc)"}),el("label",{for:"review-note",text:"Ghi chú duyệt"}),note),hint,el("div",{class:"row"},approve,manualBtn,reject),confirmBox,error);
    return box;
  }
  if(SUBMITTABLE.includes(item.status)&&canSubmit()){
    const missingRequired=requiresImage(item)&&!mediaAssets(item).some(a=>validAsset(item.id,a));
    const send=el("button",{class:"btn btn-primary",type:"button","data-action":"submit",disabled:missingRequired||undefined,text:"Gửi duyệt"});
    let busy=false;
    send.addEventListener("click",async()=>{
      if(busy||send.disabled)return;
      busy=true;send.disabled=true;error.hidden=true;
      try{
        await verifyRequiredImages({item,call:mediaCall,origin:new URL(CONFIG.supabaseUrl).origin});
        const res=await mediaCall("submit_content",{id:item.id,expected_updated_at:item.updated_at});
        if(res.item?.id!==item.id||res.item?.status!=="pending_approval")throw Error("Chưa xác nhận gửi duyệt.");
        mergeItem(res.item);
        if(canSelfApprove()){state.filter="pending_approval";state.selectedId=item.id;renderFilters();}
        toast(canSelfApprove()?"Đã gửi. Anh có thể duyệt ngay.":"Đã gửi duyệt.");
        await refresh();
      }catch(err){if(err.status!==401)reloadError(err);}
      finally{busy=false;}
    });
    appendNodes(box,missingRequired?el("p",{class:"alert alert-error",text:"Thiếu ảnh bắt buộc. Hãy tải ảnh gốc trước khi gửi duyệt."}):null,el("div",{class:"row"},send),error,el("p",{class:"hint",text:canSelfApprove()?"Có thể duyệt ngay sau khi gửi.":"Gửi cho người có quyền duyệt."}));
    return box;
  }

  const why = item.status === "pending_approval"
    ? "Bài đang chờ người duyệt. Tài khoản của bạn không có quyền duyệt."
    : item.status === "approved" ? "Bài đã duyệt nội dung. Kiểm tra trạng thái hàng đợi đăng tự động."
    : item.status === "scheduled" ? "Lịch từ xa cũ: cần đối soát, không tạo lịch mới hoặc đăng lại." : item.status === "published" ? "Trạng thái nội bộ: Đã đăng. Kiểm tra bằng chứng bài trên Facebook."
    : "Không có thao tác nào cho bài này với quyền hiện tại.";
  box.append(el("p", { class: "hint", text: why }));
  return box;
}

function mergeItem(updated) {
  if (!updated?.id) return;
  const i = state.items.findIndex((x) => x.id === updated.id);
  if (i >= 0) state.items[i] = { ...state.items[i], ...updated };
}

/* ---------- Khởi động ---------- */
function watchActivity() {
  let last = 0;
  const touch = () => {
    // Kiểm tra quá hạn TRƯỚC khi ghi nhận hoạt động: mở lại ứng dụng sau thời gian dài phải đăng nhập lại.
    if (state.session && idleExpired()) { signOutLocal(`Bạn đã được đăng xuất vì không dùng quá ${CONFIG.idleMinutes} phút.`); return; }
    const now = Date.now();
    if (now - last > 30000) { last = now; markActive(); }
  };
  ["pointerdown", "keydown", "visibilitychange"].forEach((ev) => document.addEventListener(ev, touch, { passive: true }));
  setInterval(() => { if (state.session && idleExpired()) signOutLocal(`Bạn đã được đăng xuất vì không dùng quá ${CONFIG.idleMinutes} phút.`); }, 60000);
}
function watchNetwork() {
  const banner = document.getElementById("offline");
  const set = () => { banner.hidden = navigator.onLine; };
  window.addEventListener("online", set); window.addEventListener("offline", set); set();
}
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installEvent = event;
  const btn = document.getElementById("install-btn");
  if (btn) btn.hidden = false;
});
if (APP_ORIGIN_ALLOWED && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => { /* ứng dụng vẫn chạy không cần SW */ }); });
}

watchNetwork();
if (COMMAND_QA_ACTIVE && !COMMAND_QA_FN) {
  mount(el("section", { class: "login" }, el("div", { class: "card" },
    el("h1", { text: "Nghiệm thu Command Center" }),
    el("p", { text: "Preview chưa kết nối máy chủ thử nghiệm." }),
    el("p", { class: "hint", text: COMMAND_QA.commit }))));
} else if (!APP_ORIGIN_ALLOWED) {
  renderLogin(UNSUPPORTED_ORIGIN_MESSAGE);
  for (const field of document.querySelectorAll(".login input, .login button[type=submit]")) field.disabled = true;
} else {
  watchActivity();
  state.session = loadSession();
  if (state.session && idleExpired()) {
    signOutLocal(`Bạn đã được đăng xuất vì không dùng quá ${CONFIG.idleMinutes} phút.`);
  } else if (state.session) {
    markActive();
    startApp();
  } else {
    renderLogin();
  }
}
