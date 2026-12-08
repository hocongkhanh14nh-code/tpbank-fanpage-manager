"""Browser contract tests for Care Preview, using intercepted synthetic fixtures only.
No request to Supabase, Meta, Groq or actual Netlify; no real data or secrets.
"""
import json, mimetypes, time, unittest
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
ORIGIN="https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app"
API="https://dxoxpgudpuespexthacv.supabase.co"
FAQ={"id":"11111111-1111-4111-8111-111111111111","version":1,"category":"product","question":"QR Vạn năng TPBank là gì?","answer":"QR hỗ trợ thanh toán.","source_url":"https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang","source_hash":"a"*64,"status":"approved","draft_eligible":True}
SOURCE={"id":"qr-product","url":FAQ["source_url"],"question":FAQ["question"]}
OVERVIEW={"sent":False,"live_send":False,"external_calls":0,"owner":True,"approvedPublicKnowledge":1,"docs":[],"policies":[],"roster":[],"leads":[],"proposals":[],"quality":[],"sourceChecks":[],"researchQueue":[{"source_id":"qr-product","source_url":FAQ["source_url"],"reason":"covered"}],"budget":{"cap_vnd":150000,"spent_vnd":0,"reserved_vnd":7000},"budgetAlert":0,"legacyMeta":{"dispatches":[]}}
class CareBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        cls.browser=cls.p.chromium.launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.p.stop()
    def setUp(self):
        self.ctx=self.browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,service_workers="block")
        self.calls=[];self.errors=[]
        self.ctx.add_init_script("""if(location.origin==='https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app'&&!sessionStorage.getItem('care.preview.session.v1'))sessionStorage.setItem('care.preview.session.v1',JSON.stringify({access_token:'synthetic-fixture-only',expires_at:Date.now()+3600000,last:Date.now()}));""")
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
            if action=="overview":payload=OVERVIEW
            elif action=="list":payload={"sources":[SOURCE],"rows":[FAQ]}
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
        self.page.get_by_role("button",name="Tạo bản nháp tư vấn bằng Groq").click()
        expect(self.page.locator("#rows")).to_contain_text("Dự phòng nội bộ (Groq chưa đủ điều kiện)")
        self.assertEqual(self.calls.count("local_draft"),2)
        self.assertNotIn("draft",self.calls)
    def test_feedback_structured_only(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge.html")
        self.page.locator("#rows .hub-actions summary").filter(has_text="Bản nháp tư vấn và đánh giá").click()
        self.page.get_by_label("Đánh giá kiến thức").select_option("missing_condition")
        self.page.get_by_role("button",name="Gửi đánh giá nghiệp vụ").click()
        expect(self.page.locator("#rows")).to_contain_text("Đã ghi nhận đánh giá")
        self.assertEqual(self.calls.count("feedback"),1)
        self.assertNotIn("draft",self.calls)
    def test_v2_synthetic_research_journal_and_isolation(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge-v2-preview.html")
        expect(self.page.locator("#count-ready")).to_have_text("4")
        self.page.locator("[data-hub-tab=sources]").click()
        self.page.get_by_text("Rà soát và đề xuất cải tiến",exact=True).click()
        self.page.locator("#hub-research-run").click()
        expect(self.page.locator("#hub-research-result")).to_contain_text("1 đề xuất mới")
        self.page.locator("#hub-research-run").click()
        expect(self.page.locator("#hub-research-result")).to_contain_text("0 đề xuất mới")
        self.page.locator("[data-hub-tab=tools]").click()
        self.page.get_by_text("Nhật ký hoạt động phiên này",exact=True).click()
        expect(self.page.locator("#hub-journal")).to_contain_text("Rà soát nguồn mô phỏng")
        self.page.locator("[data-hub-tab=library]").click()
        expect(self.page.locator("#count-ready")).to_have_text("4")
        self.assertEqual(self.calls,[])
        self.page.locator("#logout").click()
        expect(self.page.locator("#library-workspace")).to_be_hidden()
if __name__=="__main__":unittest.main(verbosity=2)
