import json, sys, subprocess, time
from playwright.sync_api import sync_playwright
ROOT = sys.argv[1]
SB = "https://dxoxpgudpuespexthacv.supabase.co"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "5173", "--bind", "127.0.0.1", "-d", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
results = []
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail and not cond else ""))

S = {"secret": False, "accounts": [], "pending": False, "calls": [], "fb_nav": None}
def account(status="connected", token=True):
    return {"id": "11111111-1111-4111-8111-111111111111", "platform": "facebook", "page_id": "123456789012", "page_name": "TPBank Phú Quốc (TEST)",
            "connection_status": status, "has_token": token, "granted_scopes": ["pages_show_list","pages_read_engagement","pages_manage_posts"],
            "page_tasks": ["MANAGE","CREATE_CONTENT"], "last_checked_at": "2026-12-05T01:00:00Z", "last_error": None,
            "connected_at": "2026-12-05T01:00:00Z", "disconnected_at": None, "token_expires_at": None,
            "page_info": {"followers_count": 1234, "fan_count": 1200}}
def handle(route):
    req = route.request; url = req.url
    if "tpb.vn" in url: return route.abort()
    if url.startswith(SB + "/auth/v1/token"):
        return route.fulfill(status=200, content_type="application/json", body=json.dumps({"access_token":"T","refresh_token":"R","expires_in":3600,"user":{"email":"owner@test.vn"}}))
    if url.startswith(SB + "/auth/v1/"): return route.fulfill(status=204, body="")
    body = json.loads(req.post_data or "{}"); a = body.get("action"); S["calls"].append((url.rsplit("/",1)[-1], a, body))
    ok = lambda d, st=200: route.fulfill(status=st, content_type="application/json", body=json.dumps(d))
    if url.endswith("/fanpage-ai"):
        if a == "me": return ok({"user":{"id":"u1","email":"owner@test.vn"},"member":{"role":"owner","is_active":True,"display_name":"Owner"}})
        if a == "dashboard": return ok({"counts":{"total_content":2,"pending_approval":1,"approved":0,"published":0,"drafts":1},"recent":[]})
        if a == "list_content": return ok({"items":[{"id":"22222222-2222-4222-8222-222222222222","title":"Bài thử QR","body":"Nội dung","status":"pending_approval","metadata":{},"tags":[],"created_at":"2026-12-04T01:00:00Z","scheduled_at":"2026-12-10T02:00:00Z"}]})
        return ok({})
    if url.endswith("/meta-connect"):
        if a == "status":
            return ok({"api_version":"meta-connect v1","config":{"app_id":"1563133192319503","graph_version":"v26.0","redirect_uri":SB+"/functions/v1/meta-connect/callback","deauthorize_url":"x","data_deletion_url":"y","server_secret_configured":S["secret"],"login_mode":"facebook_login","scopes":["pages_show_list","pages_read_engagement","pages_manage_posts"]},"accounts":S["accounts"],"pending_selection":S["pending"],"can_manage":True})
        if a == "start": return ok({"auth_url":"https://www.facebook.com/v26.0/dialog/oauth?client_id=1563133192319503&state=abc"})
        if a == "list_pages": return ok({"pages":[{"id":"123456789012","name":"TPBank Phú Quốc (TEST)","category":"Bank","tasks":["MANAGE","CREATE_CONTENT"],"can_post":True},{"id":"999999999","name":"Page khác","tasks":["ANALYZE"],"can_post":False}],"granted_scopes":["pages_show_list","pages_read_engagement","pages_manage_posts"],"missing_scopes":[]})
        if a == "select_page": S["pending"]=False; S["accounts"]=[account()]; return ok({"account":account()})
        if a == "check": return ok({"account":account(),"missing_scopes":[]})
        if a == "disconnect": S["accounts"]=[account("not_connected", False)]; return ok({"account":S["accounts"][0]})
    return route.fulfill(status=404, body="")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for vp_name, vp in [("iphone", {"width":390,"height":844}), ("desktop", {"width":1280,"height":860})]:
        S.update({"secret": False, "accounts": [], "pending": False, "calls": []})
        ctx = b.new_context(viewport=vp, service_workers="block")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "tpb.vn" not in m.text and "ERR_FAILED" not in m.text else None)
        ctx.route("**/*", lambda r: handle(r) if not r.request.url.startswith("http://127.0.0.1:5173") else (r.abort() if "facebook.com" in r.request.url else r.continue_()))
        def fb_route(r): S["fb_nav"] = r.request.url; r.fulfill(status=200, content_type="text/html", body="<p>FB</p>")
        ctx.route("https://www.facebook.com/**", fb_route)
        page.goto("http://127.0.0.1:5173/")
        page.fill("#email", "owner@test.vn"); page.fill("#password", "x"); page.click("button[type=submit]")
        page.wait_for_selector("#tab-facebook")
        check(f"[{vp_name}] Đăng nhập + 3 tab hiển thị", page.locator(".tab").count() == 3)
        page.wait_for_selector("#list .item"); check(f"[{vp_name}] Hồi quy: Duyệt bài tải danh sách", page.locator("#list .item").count() >= 1)
        page.click("#tab-calendar"); page.wait_for_timeout(600)
        check(f"[{vp_name}] Hồi quy: Lịch đăng mở được", not page.locator("#view-calendar").is_hidden() and any(c[1]=="list_content" for c in S["calls"]))
        page.click("#tab-facebook"); page.wait_for_selector("#view-facebook .alert-error")
        check(f"[{vp_name}] Chưa có secret: cảnh báo + nút Kết nối bị khoá", page.locator("text=META_APP_SECRET").count() >= 1 and page.locator("button:has-text('Kết nối Facebook')").is_disabled())
        S["secret"] = True
        page.click("#tab-review"); page.click("#tab-facebook"); page.wait_for_selector("button:has-text('Kết nối Facebook'):not([disabled])")
        page.click("button:has-text('Kết nối Facebook')"); page.wait_for_timeout(1200)
        check(f"[{vp_name}] Bấm Kết nối → chuyển sang facebook.com/dialog/oauth", (S["fb_nav"] or "").startswith("https://www.facebook.com/v26.0/dialog/oauth"), S["fb_nav"])
        S["pending"] = True; S["fb_nav"] = None
        page.goto("http://127.0.0.1:5173/?meta=authorized#ket-noi-facebook")
        page.wait_for_selector("text=Chọn Fanpage")
        check(f"[{vp_name}] Quay về ?meta=authorized → mở màn Facebook, xoá tham số URL", "meta=" not in page.url and page.locator("text=Facebook đã cấp quyền").count()==1, page.url)
        check(f"[{vp_name}] Page không có quyền đăng bị khoá", page.locator("button.item:has-text('Page khác')").is_disabled())
        page.once("dialog", lambda d: d.accept())
        page.click("button.item:has-text('TPBank Phú Quốc (TEST)')")
        page.wait_for_selector("text=Đang kết nối")
        check(f"[{vp_name}] Chọn Page → trạng thái Đang kết nối + số người theo dõi", page.locator("dd", has_text=__import__('re').compile(r'^1234$')).count()==1)
        page.click("button:has-text('Kiểm tra kết nối')"); page.wait_for_timeout(500)
        check(f"[{vp_name}] Kiểm tra kết nối gọi action check", any(c[1]=="check" for c in S["calls"]))
        if vp_name == "iphone": page.screenshot(path="/home/claude/tests/fb_iphone.png", full_page=True)
        else: page.screenshot(path="/home/claude/tests/fb_desktop.png", full_page=True)
        page.once("dialog", lambda d: d.accept())
        page.click("button:has-text('Ngắt kết nối')"); page.wait_for_selector("text=Đã ngắt kết nối")
        check(f"[{vp_name}] Ngắt kết nối → trạng thái Đã ngắt", page.locator("button:has-text('Ngắt kết nối')").count()==0)
        tokens_leak = [c for c in S["calls"] if "access_token" in json.dumps(c[2])]
        ls = page.evaluate("JSON.stringify(Object.keys(localStorage))")
        check(f"[{vp_name}] Không gửi/lưu token Meta ở trình duyệt", not tokens_leak and "meta" not in ls.lower(), ls)
        check(f"[{vp_name}] Không lỗi JavaScript", not errors, "; ".join(errors[:3]))
        ctx.close()
    b.close()
srv.terminate()
fails = [r for r in results if not r[1]]
print(f"\nTổng: {len(results)-len(fails)}/{len(results)} PASS")
sys.exit(1 if fails else 0)
