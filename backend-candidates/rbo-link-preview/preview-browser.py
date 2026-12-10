"""Mobile Preview regression for the retired RBO entry and Owner knowledge panel."""
from pathlib import Path
from urllib.parse import urlparse
import json
import mimetypes
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW = "https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app"
TARGET = "dxoxpgudpuespexthacv.supabase.co"
unexpected = []

def route_handler(route):
    request = route.request
    url = urlparse(request.url)
    if url.hostname == urlparse(PREVIEW).hostname:
        path = (ROOT / url.path.lstrip("/")).resolve()
        if not path.is_relative_to(ROOT) or not path.is_file():
            route.fulfill(status=404, body="not found")
            return
        mime = "application/javascript" if path.suffix in (".js", ".mjs") else mimetypes.guess_type(str(path))[0]
        route.fulfill(content_type=mime or "application/octet-stream", body=path.read_bytes())
        return
    cors = {
        "Access-Control-Allow-Origin": PREVIEW,
        "Access-Control-Allow-Methods": "POST,OPTIONS",
        "Access-Control-Allow-Headers": "apikey,authorization,content-type",
    }
    def reply(data, status=200):
        route.fulfill(status=status, headers=cors, content_type="application/json", body=json.dumps(data))

    if url.hostname == TARGET and request.method == "OPTIONS":
        route.fulfill(status=204, headers=cors)
        return
    if url.hostname == TARGET and url.path == "/auth/v1/token":
        assert request.post_data_json["email"] == "owner@example.test"
        reply({"access_token": "owner.token.fixture", "expires_in": 3600})
        return
    if url.hostname == TARGET and url.path.endswith("/fanpage-flex-advice-qa-v1"):
        assert request.post_data_json["action"] == "list"
        reply({"mode": "flexible_preview_only", "sent": False, "rows": []})
        return
    if url.hostname == TARGET and url.path.endswith("/fanpage-branch-library-preview-v1"):
        assert request.headers.get("authorization") == "Bearer owner.token.fixture"
        body = request.post_data_json
        response = dict(scope="branch_library_preview", sent=False, liveWrites=0, providerCalls=0)
        if body["action"] == "list":
            reply(dict(response, sources=[], docs=[]))
            return
        if body["action"] == "sync":
            reply(dict(response, attempted=0, verified=0))
            return
        if body["action"] == "route_test":
            assert body["channel"] == "comment"
            reply(dict(response, syntheticOnly=True, result=dict(
                state="needs_staff", send=False, assign=False, rboId=None, customerDispatchAuthorized=False
            )))
            return
    unexpected.append((url.hostname, url.path))
    route.abort()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    context.route("**/*", route_handler)
    owner = context.new_page()
    owner.goto(PREVIEW + "/flexible-qa.html")
    owner.locator("#email").fill("owner@example.test")
    owner.locator("#password").fill("fixture-owner")
    owner.locator("#login").click()
    owner.get_by_text("Không còn lượt kiểm tra nguồn hôm nay hoặc đã đồng bộ.").wait_for()
    assert owner.get_by_role("button", name="Tải danh sách 12 RBO").count() == 0
    assert owner.get_by_role("button", name="Giao hồ sơ giả lập").count() == 0
    owner.get_by_label("Câu hỏi giả lập").fill("Tôi cần hỗ trợ")
    owner.locator("#integrated-knowledge select:has(option[value=comment])").select_option("comment")
    owner.get_by_role("button", name="Thử tra cứu CSKH").click()
    owner.get_by_text("Cần nhân viên hỗ trợ chung.", exact=False).wait_for()
    owner.locator("#logout").click()
    assert not owner.locator("#integrated-knowledge").is_visible()

    retired = context.new_page()
    retired.goto(PREVIEW + "/customer-service-v1/rbo-link-preview.html")
    retired.get_by_role("heading", name="Hỗ trợ khách hàng").wait_for()
    assert retired.locator("input, form, script").count() == 0
    assert not unexpected, str(unexpected)
    browser.close()

print("PASS mocked mobile browser: shared support, Owner logout and retired RBO entry without authentication.")
