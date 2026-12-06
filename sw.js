// Service worker của Fanpage Manager.
// Chỉ lưu khung ứng dụng (HTML, CSS, JS, biểu tượng) để mở nhanh và cài được lên điện thoại.
// KHÔNG lưu bất kỳ dữ liệu bài viết, phiên đăng nhập hay phản hồi máy chủ nào: mọi yêu cầu tới Supabase đi thẳng ra mạng.
const CACHE = "fm-shell-v51-preview-r10";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./v51-tools.js",
  "./v51-skill-runtime.js",
  "./v51-kb-server.js",
  "./v51-kb-extract.js",
  "./v51-kb-pdf.js",
  "./v51-ocr.js",
  "./v51-media-review.js",
  "./v51-qa-policy.js",
  "./v51-qa-panel.js",
  "./v51-realtime.js",
  "./v51-shared-ai-ui.js",
  "./v51-kb-policy.js",
  "./v51-kb-preview.js",
  "./calendar.js",
  "./facebook.js",
  "./relaunch.js",
  "./brand-logo.js",
  "./care-policy.js",
  "./care-center.js",
  "./auto-control.js",
  "./publishing-v43.js",
  "./publish-qa-v44.js",
  "./publish-live-v45.js",
  "./media-v39.js",
  "./media-v39-policy.js",
  "./workspace.css",
  "./config.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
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
  const isShell = request.mode === "navigate" || SHELL.includes(rel);
  if (!isShell) return;
  // Mạng trước để luôn có bản mới; mất mạng thì dùng bản đã lưu.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request.mode === "navigate" ? "./index.html" : request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request.mode === "navigate" ? "./index.html" : request).then((hit) => hit || caches.match("./index.html"))),
  );
});
