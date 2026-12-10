"""Browser contract tests for Care Preview, using intercepted synthetic fixtures only.
No request to Supabase, Meta, Groq or actual Netlify; no real data or secrets.
"""
import json, mimetypes, time, unittest
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
ORIGIN="https://tpbank-ai-fanpage-manager.netlify.app"
API="https://dxoxpgudpuespexthacv.supabase.co"
FAQ={"id":"11111111-1111-4111-8111-111111111111","version":1,"category":"product","question":"QR Vạn năng TPBank là gì?","answer":"QR hỗ trợ thanh toán.","source_url":"https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang","source_hash":"a"*64,"status":"approved","draft_eligible":True}
SOURCE={"id":"qr-product","url":FAQ["source_url"],"question":FAQ["question"]}
OVERVIEW={"sent":False,"live_send":False,"external_calls":0,"owner":True,"approvedPublicKnowledge":1,"docs":[],"policies":[],"roster":[],"leads":[],"proposals":[],"quality":[],"sourceChecks":[],"researchQueue":[{"source_id":"qr-product","source_url":FAQ["source_url"],"reason":"covered"}],"budget":{"cap_vnd":150000,"spent_vnd":0,"reserved_vnd":7000},"budgetAlert":0,"legacyMeta":{"dispatches":[]}}
class CareProductionBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        cls.browser=cls.p.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.p.stop()
    def setUp(self):
        self.ctx=self.browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,service_workers="block")
        self.calls=[];self.errors=[];self.pending=False;self.refreshed=False;self.approved=False
        self.ctx.add_init_script("""if(location.origin==='https://tpbank-ai-fanpage-manager.netlify.app'&&!sessionStorage.getItem('care.production.session.v1'))sessionStorage.setItem('care.production.session.v1',JSON.stringify({access_token:'synthetic-fixture-only',expires_at:Date.now()+3600000,last:Date.now()}));""")
        self.ctx.route("**/*",self.route)
        self.page=self.ctx.new_page();self.page.on("pageerror",lambda e:self.errors.append(str(e)))
        self.page.on("dialog",lambda d:d.accept())
    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors,[])
    def route(self,route):
        req=route.request; u=urlparse(req.url)
        if req.url.startswith(ORIGIN+"/"):
            path=(ROOT/u.path.lstrip("/")).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file():
                route.fulfill(status=404,body="not found");return
            ct="text/javascript" if path.suffix in (".js",".mjs") else mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            route.fulfill(status=200,content_type=ct,body=path.read_bytes());return
        if req.url.startswith(API+"/functions/v1/"):
            headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"}
            if req.method=="OPTIONS":
                route.fulfill(status=204,headers=headers,body="");return
            data=req.post_data_json;action=data.get("action");self.calls.append(action)
            assert "/fanpage-care-v1-prod-" in req.url, req.url
            if action=="overview":payload=OVERVIEW
            elif action=="list":
                row={**FAQ,"status":"approved" if self.approved else "pending","is_latest":True,"draft_eligible":self.approved,"source_hash":"b"*64 if self.refreshed else FAQ["source_hash"]} if self.pending else FAQ
                payload={"sources":[SOURCE],"rows":[row]}
            elif action=="approve":
                route.fulfill(status=409,headers=headers,json={"code":"SOURCE_CHANGED","error":"Nguồn đã thay đổi."});return
            elif action=="propose":
                assert data["id"]==FAQ["id"] and data["hash"]==FAQ["source_hash"]
                self.refreshed=True;payload={"sent":False,"unchanged":False,"id":FAQ["id"]}
            elif action=="batch_approve":
                if not self.refreshed:
                    route.fulfill(status=409,headers=headers,json={"code":"REVIEW_SOURCE_CHECK","error":"Nguồn đã thay đổi. Chưa duyệt mục nào.","issues":[{"id":FAQ["id"],"code":"SOURCE_CHANGED"}]});return
                assert data["items"][0]["hash"]=="b"*64
                self.approved=True;payload={"sent":False,"count":1}
            elif action=="feedback":payload={"saved":True,"sent":False,"external_calls":0}
            elif action=="local_draft":payload={"sent":False,"review_required":True,"draft":FAQ["answer"],"source":{"id":FAQ["id"],"version":1},"quality":"approved_source_fallback","cached":True,"local_only":True,"external_calls":0,"reserved_vnd":0}
            elif action=="readiness":payload={"provider_approved":False,"free_ready":False}
            else:route.fulfill(status=400,headers=headers,json={"error":"unhandled fixture: "+str(action)});return
            route.fulfill(status=200,headers=headers,json=payload);return
        route.abort()
    def test_operations_research_queue_and_logout(self):
        self.page.goto(ORIGIN+"/customer-service-v1/operations.html")
        expect(self.page.locator("#workspace")).to_be_visible(timeout=10000)
        expect(self.page.locator("#research-queue")).to_contain_text("Đã có kiến thức đủ điều kiện")
        expect(self.page.locator("#batch-prepare")).to_be_visible()
        expect(self.page.locator("#meta-test")).to_be_hidden()
        expect(self.page.locator("#notice")).to_contain_text("Đã đọc dữ liệu thực tế")
        self.page.locator("#logout").click()
        expect(self.page.locator("#workspace")).to_be_hidden()
        expect(self.page.locator("#research-queue")).to_be_empty()
    def test_knowledge_local_draft_and_provider_fallback(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        self.page.locator("#rows .hub-actions summary").filter(has_text="Bản nháp tư vấn và đánh giá").click()
        local=self.page.get_by_role("button",name="Bản nháp nguyên văn · không gọi AI")
        expect(local).to_be_visible(timeout=10000)
        local.click()
        expect(self.page.locator("#rows")).to_contain_text("Bản nháp dự phòng nguyên văn")
        expect(self.page.get_by_role("button",name="Tạo bản nháp tư vấn bằng Groq")).to_have_count(0)
        self.assertEqual(self.calls.count("local_draft"),1)
        self.assertNotIn("draft",self.calls)
    def test_feedback_structured_only(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        self.page.locator("#rows .hub-actions summary").filter(has_text="Bản nháp tư vấn và đánh giá").click()
        self.page.get_by_label("Đánh giá kiến thức").select_option("missing_condition")
        self.page.get_by_role("button",name="Gửi đánh giá nghiệp vụ").click()
        expect(self.page.locator("#rows")).to_contain_text("Đã ghi nhận đánh giá")
        self.assertEqual(self.calls.count("feedback"),1)
        self.assertNotIn("draft",self.calls)
    def test_single_review_conflict_is_inline_and_no_repeat(self):
        self.pending=True
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        self.page.locator("#rows .hub-actions summary").filter(has_text="Xem xét phiên bản").click()
        date=self.page.get_by_label("Ngày hết hiệu lực",exact=True)
        expect(date).to_be_visible(timeout=10000)
        date.fill(date.get_attribute("max"))
        self.page.get_by_role("button",name="Phê duyệt phiên bản",exact=True).click()
        expect(self.page.locator("#rows .review-result")).to_contain_text("Nguồn đã thay đổi")
        self.assertEqual(self.calls.count("approve"),1)
        expect(self.page.get_by_role("button",name="Phê duyệt phiên bản",exact=True)).to_be_enabled()
    def test_batch_refresh_and_confirm_once(self):
        self.pending=True
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        self.page.locator("[data-hub-tab=review]").click()
        select=self.page.locator("#select-pending")
        expect(select).to_be_visible(timeout=10000)
        select.click()
        date=self.page.locator("#batch-until")
        date.fill(date.get_attribute("max"))
        self.page.locator("#batch-approve").click()
        expect(self.page.locator("#batch-result")).to_contain_text("Chưa duyệt mục nào")
        expect(self.page.locator("#batch-result")).to_contain_text(FAQ["question"])
        self.page.locator("#refresh-pending").click()
        expect(self.page.locator("#batch-result")).to_contain_text("Có phiên bản mới chờ duyệt")
        expect(self.page.locator("#rows")).to_contain_text("b"*64)
        self.assertFalse(self.approved)
        select.click()
        self.page.locator("#batch-until").fill(date.get_attribute("max"))
        self.page.locator("#batch-approve").click()
        expect(self.page.locator("#batch-result")).to_contain_text("Đã duyệt 1 phiên bản")
        expect(self.page.locator("#rows .kb-badge")).to_contain_text("Đủ điều kiện")
        self.assertEqual(self.calls.count("propose"),1)
        self.assertEqual(self.calls.count("batch_approve"),2)
    def test_library_search_filters_and_logout(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        expect(self.page.locator("#count-ready")).to_have_text("1",timeout=10000)
        expect(self.page.locator(".kb-card")).to_be_visible()
        self.page.locator("#library-search").fill("khong co san pham nay")
        expect(self.page.locator("#library-empty")).to_be_visible()
        self.page.locator("#library-search").fill("qr van nang")
        expect(self.page.locator(".kb-card")).to_be_visible()
        self.page.locator("#library-state").select_option("pending")
        expect(self.page.locator("#library-empty")).to_be_visible()
        self.page.locator("#library-reset").click()
        expect(self.page.locator(".kb-card")).to_be_visible()
        self.assertEqual(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"),True)
        self.page.locator("#logout").click()
        expect(self.page.locator("#library-workspace")).to_be_hidden()
        expect(self.page.locator(".kb-card")).to_have_count(0)
if __name__=="__main__":unittest.main(verbosity=2)
