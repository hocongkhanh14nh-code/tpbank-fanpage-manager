"""Isolated browser smoke test; no login, customer data, or external network."""
import os
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root)))
thread = Thread(target=server.serve_forever, daemon=True)
thread.start()
origin = f"http://127.0.0.1:{server.server_port}"
try:
    with sync_playwright() as p:
        executable = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
        browser = p.chromium.launch(**({"executable_path": executable} if executable else {}))
        page = browser.new_page(viewport={"width":390, "height":844}, service_workers="block")
        errors, blocked = [], []
        page.on("pageerror", lambda err: errors.append(str(err)))
        def route(r):
            if r.request.url.startswith(origin+"/"): r.continue_()
            else:
                blocked.append(r.request.url)
                r.abort()
        page.route("**/*", route)
        page.goto(origin+"/agent-command-lab.html")
        expect(page.get_by_role("heading",name="AI COMMAND CENTER V2.0")).to_be_visible()
        assert page.locator("[data-acc-panel=overview]").is_visible()
        expect(page.get_by_role("link",name="Báo cáo vận hành thật (Owner)")).to_be_visible()
        page.get_by_role("button",name="Đội ngũ",exact=True).click()
        assert page.locator(".acc-agent").count() == 14
        page.get_by_role("button",name="Nhiệm vụ",exact=True).click()
        expect(page.get_by_role("heading",name="AI CORE ENGINE — điều phối thử nghiệm")).to_be_visible()
        button=page.get_by_role("button",name="Chạy quy trình mẫu")
        selector=page.get_by_label("Quy trình giả lập")
        button.click()
        expect(page.get_by_text("Đang dừng. Tắt chốt dừng mô phỏng để chạy.")).to_be_visible()
        page.locator("#runtime-stop").uncheck()
        button.click()
        expect(page.get_by_text("Tương tác/tầm tiếp cận mẫu: 5.00%")).to_be_visible()
        expect(page.get_by_text("Chặn đăng khi chưa duyệt")).to_be_visible()
        expect(page.get_by_text("Khung thử nghiệm từ điểm mẫu:",exact=False)).to_be_visible()
        expect(page.get_by_text("Gọi API ngoài: 0 · Ghi Production: 0 · Phát hành: bị chặn.")).to_be_visible()
        for value, expected in [("care","Đề xuất chuyển RBO"),("decline","Dừng bán hàng"),("incident","Cần QA độc lập"),("privacy","Đề xuất cô lập")]:
            selector.select_option(value)
            button.click()
            expect(page.get_by_text(expected,exact=True).first).to_be_visible()
        page.get_by_role("button",name="Kiểm soát",exact=True).click()
        expect(page.get_by_role("link",name="Mở kho tri thức Preview đã được cấp quyền")).to_be_visible()
        expect(page.get_by_role("heading",name="TPBANK HYBRID AI ENGINE V1.0")).to_be_visible()
        agent=page.get_by_label("Hybrid Agent")
        data=page.get_by_label("Loại dữ liệu Hybrid")
        route_button=page.get_by_role("button",name="Kiểm tra phân tuyến Hybrid")
        agent.select_option("care")
        data.select_option("public_catalog")
        route_button.click()
        expect(page.get_by_text("Quy tắc máy chủ / nhân viên · Không gửi Cloud",exact=False)).to_be_visible()
        agent.select_option("marketing")
        route_button.click()
        expect(page.get_by_text("Ứng viên Cloud công khai · openai/gpt-oss-20b",exact=False)).to_be_visible()
        page.locator("#hybrid-deep").check()
        route_button.click()
        expect(page.get_by_text("Ứng viên Cloud công khai · openai/gpt-oss-120b",exact=False)).to_be_visible()
        data.select_option("internal_technical")
        route_button.click()
        expect(page.get_by_text("Quy tắc máy chủ / nhân viên · Không gửi Cloud",exact=False)).to_be_visible()
        agent.select_option("publisher")
        route_button.click()
        expect(page.get_by_text("Quy tắc xác định, không cần AI",exact=False)).to_be_visible()
        page.get_by_role("button",name="Nhiệm vụ",exact=True).click()
        expect(page.get_by_role("heading",name="FLEXIBLE ADVICE — tư vấn linh hoạt có căn cứ")).to_be_visible()
        btn=page.get_by_role("button",name="Kiểm tra tư vấn linh hoạt")
        sel=page.get_by_label("Kịch bản tư vấn linh hoạt")
        btn.click()
        expect(page.get_by_text("Bản nháp linh hoạt · Chờ duyệt đúng nghĩa nghiệp vụ · Không tự gửi",exact=True)).to_be_visible()
        for value,reason in [("missing","missing_required_conditions"),("invent","unsupported_or_risky_claim"),("expired","source_changed_or_expired")]:
            sel.select_option(value)
            btn.click()
            expect(page.get_by_text("Đã chặn · "+reason,exact=True)).to_be_visible()
        sel.select_option("contradiction")
        btn.click()
        expect(page.get_by_text("Bản nháp linh hoạt · Chờ duyệt đúng nghĩa nghiệp vụ · Không tự gửi",exact=True)).to_be_visible()
        page.get_by_role("button",name="Kỹ thuật",exact=True).click()
        page.get_by_role("button",name="Mô phỏng xử lý").click()
        expect(page.get_by_text("Không tự thực thi; cần đối soát hoặc phê duyệt.",exact=False)).to_be_visible()
        for width in [320,375,390,430,1024]:
            page.set_viewport_size({"width":width,"height":844})
            for tab in ["Tổng quan","Đội ngũ","Nhiệm vụ","Kỹ thuật","Kiểm soát"]:
                page.get_by_role("button",name=tab,exact=True).click()
                assert page.locator("[data-acc-panel]:visible").count() == 1
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), (width,tab)
        page.get_by_role("button",name="Nhiệm vụ",exact=True).click()
        expect(page.get_by_role("heading",name="Sales AI — kiểm tra chuyển giao RBO")).to_be_visible()
        page.get_by_role("button",name="Thử phân công RBO giả lập").click()
        expect(page.get_by_text("Tạm chặn",exact=False)).to_be_visible()
        page.locator("#handoff-sim-consent").check()
        page.get_by_role("button",name="Thử phân công RBO giả lập").click()
        expect(page.get_by_text("Ứng viên sim-rbo-b",exact=False)).to_be_visible()
        page.get_by_label("Mức SLA giả lập").select_option("WARM")
        page.get_by_label("Thời điểm tiếp nhận giả lập").select_option("lunch")
        page.get_by_role("button",name="Thử phân công RBO giả lập").click()
        expect(page.get_by_text("13:20",exact=False)).to_be_visible()
        page.get_by_role("button",name="Kiểm soát",exact=True).click()
        expect(page.get_by_role("link",name="Mở Kho tri thức V2.0 mô phỏng")).to_have_attribute("href","./customer-service-v1/knowledge-v2-preview.html")
        expect(page.get_by_role("link",name="Nghiệm thu backend Kho tri thức (Owner/Admin)")).to_have_attribute("href","https://deploy-preview-24--tpbank-ai-fanpage-manager.netlify.app/customer-service-v1/knowledge-backend-preview.html")
        # Exact Preview 22 root provides PWA login and a separate QA link; no live API.
        preview = "https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app"
        denied = "https://deploy-preview-220--tpbank-ai-fanpage-manager.netlify.app"
        entry = browser.new_page(service_workers="block")
        external = []
        def serve_entry(r):
            from urllib.parse import urlsplit
            u = urlsplit(r.request.url)
            if u.scheme + "://" + u.netloc not in (preview, denied):
                external.append(r.request.url); r.abort(); return
            path = root / (u.path.lstrip("/") or "index.html")
            if not path.is_file(): r.fulfill(status=404, body="not found"); return
            r.fulfill(path=str(path))
        entry.route("**/*", serve_entry)
        entry.goto(preview+"/")
        expect(entry.get_by_role("button",name="Đăng nhập",exact=True)).to_be_enabled()
        entry.get_by_role("link",name="Kho tri thức / nghiệm thu AI (Preview #22)").click()
        expect(entry.get_by_role("heading",name="Trung tâm điều hành AI – Preview #22")).to_be_visible()
        assert entry.url==preview+"/flexible-qa.html",entry.url
        expect(entry.get_by_role("button",name="Đăng nhập Owner và tải nguồn")).to_be_enabled()
        entry.goto(denied+"/")
        expect(entry.get_by_text("Tên miền chưa được cấp phép.",exact=False)).to_be_visible()
        expect(entry.get_by_role("button",name="Đăng nhập",exact=True)).to_be_disabled()
        assert not external,external
        entry.close()
        assert not errors, errors
        assert not blocked, "unexpected external request"
        browser.close()
finally:
    server.shutdown()
    server.server_close()
print("Isolated browser workflow smoke PASS")
