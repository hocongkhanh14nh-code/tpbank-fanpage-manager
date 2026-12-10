import json
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://tpbank-ai-fanpage-manager.netlify.app"
SB = "https://dxoxpgudpuespexthacv.supabase.co"
results = []
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + (f" — {detail}" if detail and not cond else ""))

def select_tab(page, name, mobile):
    tab = page.locator(f"#tab-{name}")
    if mobile:
        # The mobile tab strip implements touch hit-testing on the nav itself.
        tab.scroll_into_view_if_needed()
        box = tab.bounding_box()
        page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    else:
        tab.click()

S = {"secret": False, "accounts": [], "pending": False, "calls": [], "fb_nav": None}
def account(status="connected", token=True):
    return {"id": "11111111-1111-4111-8111-111111111111", "platform": "facebook", "page_id": "123456789012", "page_name": "TPBank Phú Quốc (TEST)",
            "connection_status": status, "has_token": token, "granted_scopes": ["pages_show_list","pages_read_engagement","pages_manage_posts"],
            "page_tasks": ["MANAGE","CREATE_CONTENT"], "last_checked_at": "2026-12-05T01:00:00Z", "last_error": None,
            "connected_at": "2026-12-05T01:00:00Z", "disconnected_at": None, "token_expires_at": None,
            "page_info": {"followers_count": 1234, "fan_count": 1200}}
def handle(route):
    req = route.request; url = req.url
    if url.startswith(ORIGIN + "/"):
        path = (ROOT / (urlsplit(url).path.lstrip("/") or "index.html")).resolve()
        if not path.is_relative_to(ROOT) or not path.is_file():
            return route.fulfill(status=404, body="")
        content_type = "text/javascript" if path.suffix in {".js", ".mjs"} else mimetypes.guess_type(path.name)[0]
        return route.fulfill(path=path, content_type=content_type)
    if not url.startswith(SB + "/"):
        return route.abort()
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
    if url.endswith("/fanpage-owner-v36") and a == "owner_permissions":
        return ok({"owner_override": True, "manage_reviewers": True})
    if url.endswith("/fanpage-publish-live-v45") and a == "status":
        return ok({"settings":{"auto_enabled":False,"last_tick":None},"items":[],"unqueued":[]})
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
    b = p.chromium.launch()
    for vp_name, vp in [("iphone", {"width":390,"height":844}), ("desktop", {"width":1280,"height":860})]:
        S.update({"secret": False, "accounts": [], "pending": False, "calls": [], "fb_nav": None})
        ctx = b.new_context(viewport=vp, is_mobile=vp_name == "iphone",
                            has_touch=vp_name == "iphone", service_workers="block")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "tpb.vn" not in m.text and "ERR_FAILED" not in m.text else None)
        page.on("response", lambda response: errors.append(
            f"HTTP {response.status} {urlsplit(response.url).path}"
        ) if response.status >= 400 else None)
        ctx.route("**/*", handle)
        def fb_route(r): S["fb_nav"] = r.request.url; r.fulfill(status=200, content_type="text/html", body="<p>FB</p>")
        ctx.route("https://www.facebook.com/**", fb_route)
        page.goto(ORIGIN + "/")
        page.fill("#email", "owner@test.vn"); page.fill("#password", "x"); page.click("button[type=submit]")
        page.wait_for_selector("#tab-facebook")
        check(f"[{vp_name}] Đăng nhập + các tab nghiệp vụ hiển thị",
              all(page.locator(f"#tab-{tab}").is_visible() for tab in ("content", "calendar", "facebook")))
        paragraphs = page.locator("#view-relaunch .relaunch-draft-body").evaluate_all(
            "nodes => nodes.map(node => getComputedStyle(node).whiteSpace)"
        )
        check(f"[{vp_name}] Ba bản nháp giữ xuống dòng theo CSP", paragraphs == ["pre-line"] * 3)
        select_tab(page, "content", vp_name == "iphone")
        page.locator("#list").get_by_text("Bài thử QR", exact=True).wait_for()
        check(f"[{vp_name}] Hồi quy: Content Studio tải danh sách", page.locator("#list").is_visible())
        select_tab(page, "calendar", vp_name == "iphone"); page.locator("#view-calendar").wait_for()
        check(f"[{vp_name}] Hồi quy: Lịch đăng mở được", not page.locator("#view-calendar").is_hidden() and any(c[1]=="list_content" for c in S["calls"]))
        select_tab(page, "facebook", vp_name == "iphone"); page.wait_for_selector("#view-facebook .alert-error")
        check(f"[{vp_name}] Chưa có secret: cảnh báo + nút Kết nối bị khoá", page.locator("text=META_APP_SECRET").count() >= 1 and page.locator("button:has-text('Kết nối Facebook')").is_disabled())
        S["secret"] = True
        select_tab(page, "content", vp_name == "iphone")
        select_tab(page, "facebook", vp_name == "iphone")
        page.wait_for_selector("button:has-text('Kết nối Facebook'):not([disabled])")
        page.click("button:has-text('Kết nối Facebook')"); page.wait_for_url("https://www.facebook.com/**")
        check(f"[{vp_name}] Bấm Kết nối → chuyển sang facebook.com/dialog/oauth", (S["fb_nav"] or "").startswith("https://www.facebook.com/v26.0/dialog/oauth"), S["fb_nav"])
        S["pending"] = True; S["fb_nav"] = None
        page.goto(ORIGIN + "/?meta=authorized#ket-noi-facebook")
        page.wait_for_selector("text=Chọn Fanpage")
        check(f"[{vp_name}] Quay về ?meta=authorized → mở màn Facebook, xoá tham số URL", "meta=" not in page.url and page.locator("text=Facebook đã cấp quyền").count()==1, page.url)
        check(f"[{vp_name}] Page không có quyền đăng bị khoá", page.locator("button.item:has-text('Page khác')").is_disabled())
        page.once("dialog", lambda d: d.accept())
        page.click("button.item:has-text('TPBank Phú Quốc (TEST)')")
        connection = page.locator("details.premium-connection")
        connection.locator("summary").click()
        page.wait_for_selector("text=Đang kết nối")
        check(f"[{vp_name}] Chọn Page → trạng thái Đang kết nối + số người theo dõi", page.locator("dd", has_text=re.compile(r'^1234$')).count()==1)
        with page.expect_response(lambda response: response.url == SB + "/functions/v1/meta-connect"
                                  and response.request.method == "POST"
                                  and response.request.post_data_json.get("action") == "status"):
            page.click("button:has-text('Kiểm tra kết nối')")
        check(f"[{vp_name}] Kiểm tra kết nối gọi action check", any(c[1]=="check" for c in S["calls"]))
        page.locator("details.premium-connection:not([open]) > summary").click()
        page.once("dialog", lambda d: d.accept())
        page.click("button:has-text('Ngắt kết nối')")
        page.get_by_text("Đã ngắt kết nối và xoá token.", exact=True).wait_for()
        connection.locator("summary").click()
        connection.locator(".badge").get_by_text("Đã ngắt kết nối", exact=True).wait_for()
        check(f"[{vp_name}] Ngắt kết nối → trạng thái Đã ngắt", page.locator("button:has-text('Ngắt kết nối')").count()==0)
        tokens_leak = [c for c in S["calls"] if "access_token" in json.dumps(c[2])]
        ls = page.evaluate("JSON.stringify(Object.keys(localStorage))")
        check(f"[{vp_name}] Không gửi/lưu token Meta ở trình duyệt", not tokens_leak and "meta" not in ls.lower(), ls)
        check(f"[{vp_name}] Scheduler chỉ đọc trạng thái trong luồng kết nối Facebook", all(c[1]=="status" for c in S["calls"] if c[0]=="fanpage-publish-live-v45"))
        check(f"[{vp_name}] Không lỗi JavaScript, CSP hoặc tải tài nguyên", not errors, "; ".join(errors[:6]))
        ctx.close()
    b.close()
fails = [r for r in results if not r[1]]
print(f"\nTổng: {len(results)-len(fails)}/{len(results)} PASS")
sys.exit(1 if fails else 0)
