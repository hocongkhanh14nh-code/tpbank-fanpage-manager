// Service worker của Fanpage Manager.
// Chỉ lưu khung ứng dụng (HTML, CSS, JS, biểu tượng) để mở nhanh và cài được lên điện thoại.
// KHÔNG lưu bất kỳ dữ liệu bài viết, phiên đăng nhập hay phản hồi máy chủ nào: mọi yêu cầu tới Supabase đi thẳng ra mạng.
const CACHE = "fm-shell-director-v4-r5";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./agent-command-ui.js",
  "./agent-command-v4-policy.mjs",
  "./agent-command-v4-ui.mjs",
  "./director-v4-poster.mjs",
  "./director-v4-meta.mjs",
  "./agent-command-policy.mjs",
  "./agent-runtime.mjs",
  "./agent-marketing-brief.mjs",
  "./agent-marketing-workflow.mjs",
  "./agent-handoff-review.mjs",
  "./agent-business-sla.mjs",
  "./agent-owner-calendar.mjs",
  "./agent-owner-handoff.mjs",
  "./agent-owner-sla-panel.mjs",
  "./hybrid-ai-policy.mjs",
  "./flexible-advice-policy.mjs",
  "./flexible-advice-fixture.mjs",
  "./calendar.js",
  "./internal-publish-policy.mjs",
  "./facebook.js",
  "./relaunch.js",
  "./brand-logo.js",
  "./care-policy.js",
  "./care-center.js",
  "./auto-control.js",
  "./publish-qa-v44.js",
  "./publish-live-v45.js",
  "./publish-live-internal.js",
  "./scheduler-capability.mjs",
  "./publishing-v43.js",
  "./metricool-handoff.js",
  "./media-v39.js",
  "./media-v39-policy.js",
  "./preview-media-policy.js",
  "./workspace.css",
  "./premium.css",
  "./config.js",
  "./command-qa-config.js",
  "./manifest.webmanifest",
  "./icons/fanpage-home-v1-192.png",
  "./icons/fanpage-home-v1-512.png",
  "./icons/fanpage-home-v1-maskable-512.png",
  "./icons/fanpage-home-v1-180.png",
  "./icons/fanpage-home-v1-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fm-shell-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;               // POST (đăng nhập, duyệt) luôn đi thẳng ra mạng
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;     // Supabase và mọi máy chủ khác: không can thiệp, không lưu
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;
  const rel = "./" + url.pathname.slice(scopePath.length);
  // Never intercept or cache authenticated Customer Center subpages. Do not substitute the root page for an unknown route.
  if (rel.startsWith("./customer-service-v1/")) return;
  const rootNavigation = request.mode === "navigate" && (rel === "./" || rel === "./index.html");
  const isShell = rootNavigation || (request.mode !== "navigate" && SHELL.includes(rel));
  if (!isShell) return;
  // Versioned, unchanged approved PNG assets can use cache first. HTML/JS/CSS remain network first.
  if(request.mode!=="navigate"&&/^\.\/icons\/fanpage-home-v1-[a-z0-9-]+\.png$/.test(rel)){event.respondWith(caches.open(CACHE).then(async cache=>{const hit=await cache.match(request);if(hit)return hit;const r=await fetch(request);if(r.ok&&r.type==="basic")await cache.put(request,r.clone());return r;}));return;}
  // Mạng trước để luôn có bản mới; mất mạng thì dùng bản đã lưu.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(rootNavigation ? "./index.html" : request, copy));
        }
        return response;
      })
      .catch(() => caches.match(rootNavigation ? "./index.html" : request).then((hit) => hit || Response.error())),
  );
});
