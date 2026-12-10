"""Browser contract tests for Care Preview, using intercepted synthetic fixtures only.
No request to Supabase, Meta, Groq or actual Netlify; no real data or secrets.
"""
import json, mimetypes, os, time, unittest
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

class KnowledgeBackendPreview(unittest.TestCase):
    """Intercept all requests; never authenticate to actual Supabase."""
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        cls.browser=getattr(cls.p,os.getenv('HUB_BROWSER','chromium')).launch()
    @classmethod
    def tearDownClass(cls):
        cls.browser.close();cls.p.stop()
    def setUp(self):
        self.origin="https://deploy-preview-24--tpbank-ai-fanpage-manager.netlify.app"
        self.ctx=self.browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,service_workers="block")
        self.calls=[];self.errors=[];self.deny=False;self.scope="preview";self.response_scope=None
        self.ctx.route("**/*",self.route)
        self.page=self.ctx.new_page()
        self.page.on("pageerror",lambda e:self.errors.append(str(e)))
    def tearDown(self):
        self.ctx.close()
        self.assertEqual(self.errors,[])
    def route(self,route):
        req=route.request;u=urlparse(req.url)
        if req.url.startswith(self.origin+"/") or req.url.startswith(ORIGIN+"/") or req.url.startswith("https://tpbank-ai-fanpage-manager.netlify.app/"):
            path=(ROOT/u.path.lstrip("/")).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file():
                route.fulfill(status=404,body="not found");return
            ct="text/javascript" if path.suffix in (".js",".mjs") else mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            route.fulfill(status=200,content_type=ct,body=path.read_bytes());return
        if req.url.startswith(API+"/"):
            headers={"Access-Control-Allow-Origin":self.origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"}
            if req.method=="OPTIONS":
                route.fulfill(status=204,headers=headers,body="");return
            if u.path=="/auth/v1/token":
                self.calls.append("auth")
                route.fulfill(status=200,headers=headers,json={"access_token":"synthetic-only","expires_in":3600});return
            if u.path=="/functions/v1/fanpage-knowledge-hub-v2-"+self.scope:
                action=req.post_data_json.get("action");self.calls.append(action)
                assert req.headers.get("authorization")=="Bearer synthetic-only"
                assert action in ("snapshot","audit")
                if self.deny:
                    route.fulfill(status=403,headers=headers,json={"error":"denied"});return
                data={"scope":self.response_scope or self.scope,"sent":False,"external_calls":0}
                if action=="snapshot":data.update({"revision":"a"*32,"research":[{"source_id":"qr-product","reason":"source_changed"}]})
                else:data.update({"events":[{"action":"knowledge_approve","created_at":"2026-12-08T01:00:00Z"}]})
                route.fulfill(status=200,headers=headers,json=data);return
        route.abort()
    def login(self):
        self.page.goto(self.origin+"/customer-service-v1/"+("knowledge-backend.html" if self.scope=="production" else "knowledge-backend-preview.html"))
        self.page.locator("#backend-email").fill("fixture@example.invalid")
        self.page.locator("#backend-password").fill("fixture-only")
        self.page.locator("#backend-signin").click()
    def test_readonly_authorized_and_logout(self):
        self.login()
        expect(self.page.locator("#backend-workspace")).to_be_visible()
        expect(self.page.locator("#backend-audit")).to_contain_text("Phê duyệt")
        expect(self.page.locator("#backend-research")).to_contain_text("Nguồn thay đổi")
        expect(self.page.locator("#backend-password")).to_have_value("")
        self.assertEqual(self.calls,["auth","snapshot","audit"])
        self.page.locator("#backend-reload").click()
        expect(self.page.locator("#backend-status")).to_contain_text("Đã đọc dữ liệu Preview")
        self.assertEqual(self.calls,["auth","snapshot","audit","snapshot","audit"])
        self.page.locator("#backend-logout").click()
        expect(self.page.locator("#backend-workspace")).to_be_hidden()
        expect(self.page.locator("#backend-audit")).to_be_empty()
    def test_role_denied(self):
        self.deny=True;self.login()
        expect(self.page.locator("#backend-status")).to_contain_text("quyền truy cập không hợp lệ")
        expect(self.page.locator("#backend-workspace")).to_be_hidden()
        self.assertEqual(self.calls,["auth","snapshot"])
    def test_wrong_origin_blocks_login(self):
        self.page.goto(ORIGIN+"/customer-service-v1/knowledge-backend-preview.html")
        expect(self.page.locator("#backend-status")).to_contain_text("chỉ được phép")
        expect(self.page.locator("#backend-login")).to_be_hidden()
        self.assertEqual(self.calls,[])


    def test_production_candidate_scope_and_readonly(self):
        self.origin="https://tpbank-ai-fanpage-manager.netlify.app";self.scope="production"
        self.login()
        expect(self.page.locator("#backend-workspace")).to_be_visible()
        expect(self.page.locator("#backend-status")).to_contain_text("Production")
        self.assertEqual(self.calls,["auth","snapshot","audit"])
        self.page.locator("#backend-logout").click()
        expect(self.page.locator("#backend-audit")).to_be_empty()
    def test_cross_environment_response_rejected(self):
        self.response_scope="production";self.login()
        expect(self.page.locator("#backend-status")).to_contain_text("không đúng phạm vi Preview")
        expect(self.page.locator("#backend-workspace")).to_be_hidden()
        self.assertEqual(self.calls,["auth","snapshot"])
    def test_production_page_wrong_origin(self):
        self.page.goto(self.origin+"/customer-service-v1/knowledge-backend.html")
        expect(self.page.locator("#backend-status")).to_contain_text("chỉ được phép chạy trên Production")
        expect(self.page.locator("#backend-login")).to_be_hidden()
        self.assertEqual(self.calls,[])
    def test_realtime_signal_refresh_and_logout(self):
        # The transport is synthetic, but all browser lifecycle and rendering code is real.
        self.ctx.route("**/hub-assets/supabase-2.120.0.js",lambda route:route.fulfill(content_type="text/javascript",body="""globalThis.supabase={createClient:()=>{let ch;return {channel:(name,opts)=>{if(name!=='knowledge-hub-v2-preview'||opts!==undefined)throw Error('wrong topic');ch={on:(type,filter,cb)=>{if(type!=='postgres_changes'||filter.event!=='UPDATE'||filter.schema!=='knowledge_hub_v2_preview_signal'||filter.table!=='change_signal'||filter.filter!=='id=eq.1')throw Error('wrong signal');globalThis.fixtureSignal=cb;return ch},subscribe:cb=>{Promise.resolve().then(()=>cb('SUBSCRIBED'));return ch}};return ch;},removeChannel:()=>{globalThis.fixtureSignal=null;return Promise.resolve()},realtime:{disconnect:()=>{globalThis.fixtureDisconnected=true}}}}}"""))
        self.login()
        expect(self.page.locator("#backend-workspace")).to_be_visible()
        self.page.locator("#backend-realtime").check()
        expect(self.page.locator("#backend-realtime-status")).to_contain_text("Đã kết nối")
        expect(self.page.locator("#backend-status")).to_contain_text("Đã đọc dữ liệu Preview")
        self.assertEqual(self.calls,["auth","snapshot","audit","snapshot","audit"])
        with self.page.expect_response(lambda r:r.url.endswith("/functions/v1/fanpage-knowledge-hub-v2-preview") and r.request.method=="POST" and r.request.post_data_json.get("action")=="audit"):
            self.page.evaluate("() => globalThis.fixtureSignal({payload:{ignored:true}})")
        self.assertEqual(self.calls.count("snapshot"),3)
        self.assertEqual(self.calls.count("audit"),3)
        self.page.locator("#backend-logout").click()
        self.assertTrue(self.page.evaluate("globalThis.fixtureDisconnected===true"))
        expect(self.page.locator("#backend-audit")).to_be_empty()

if __name__=="__main__":unittest.main(verbosity=2)
