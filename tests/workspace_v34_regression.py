import base64,json,os,unittest
from playwright.sync_api import sync_playwright,expect
BASE="http://127.0.0.1:4173/"
SB="https://dxoxpgudpuespexthacv.supabase.co"
PNG=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l5sAAAAASUVORK5CYII=")
def fixture():
    return [{"id":str(n),"title":title,"body":"Nội dung tổng hợp QA không có dữ liệu thật","status":status,"metadata":{"compliance":{"overall":level}},"tags":[],"media_assets":assets,"scheduled_at":"2027-01-01T12:30:00Z","created_at":"2026-12-01T00:00:00Z","updated_at":"2026-12-01T00:00:00Z"} for n,title,status,level,assets in [(1,"QR thử nghiệm","pending_approval","WARNING",[]),(2,"Bài FAIL","pending_approval","FAIL",[]),(3,"Bản nháp ảnh","draft","NONE",[{"type":"image","bucket":"fanpage-draft-media","path":"synthetic.webp","label":"Ảnh QA"}]),(4,"Bài đã đăng","published","PASS",[]),(5,"Nội dung cần kiểm tra lại","pending_approval","PASS",[])]]
class TestWorkspace(unittest.TestCase):
    def setUp(self):
        self.p=sync_playwright().start()
        self.browser=self.p.chromium.launch()
        self.context=self.browser.new_context(viewport={"width":1440,"height":900},service_workers="block")
        self.role="owner";self.items=fixture();self.items[-1]["metadata"]["requires_compliance_check"]=True
        self.items[2]["media_assets"]=json.dumps(self.items[2]["media_assets"])  # legacy JSON string matches the real six draft assets
        self.calls=[];self.errors=[];self.reviewers=[];self.page_dummy=None
        self.page=self.context.new_page()
        self.page.on("pageerror",lambda e:self.errors.append(str(e)))
        self.page.on("dialog",lambda d:d.accept())
        self.context.route("**/*",self.route)
    def route(self,r):
        url=r.request.url
        if url.startswith(BASE):return r.continue_()
        if not url.startswith(SB+"/"):return r.abort()
        headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,GET,OPTIONS"}
        def ok(d,status=200):return r.fulfill(status=status,headers=headers,content_type="application/json",body=json.dumps(d))
        if r.request.method=="OPTIONS":return r.fulfill(status=204,headers=headers,body="")
        if "/storage/" in url:return r.fulfill(status=200,headers=headers,content_type="image/png",body=PNG)
        if "/auth/v1/token" in url:return ok({"access_token":"synthetic-token","refresh_token":"synthetic-refresh","expires_in":3600,"user":{"email":"qa@example.invalid"}})
        if "/auth/v1/" in url:return ok({})
        b=json.loads(r.request.post_data or "{}");a=b.get("action");self.calls.append((url.rsplit("/",1)[-1],a,b))
        if url.endswith("/fanpage-owner-v36"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            if a=="owner_permissions":return ok({"owner_override":True,"manage_reviewers":True})
            if a=="owner_review":
                i=next(i for i in self.items if i["id"]==b["id"])
                if not b.get("acknowledge_override"):return ok({"error":"ACK_REQUIRED"},400)
                if b.get("expected_updated_at")!=i.get("updated_at"):return ok({"error":"STALE"},409)
                i["status"]="approved";return ok({"item":i,"override":True})
            if a=="list_reviewers":return ok({"items":self.reviewers})
            if a=="grant_reviewer":
                reviewer={"user_id":"qa-approver","display_name":b["display_name"],"email":b["email"],"is_active":True}
                self.reviewers=[reviewer];return ok({"member":reviewer})
            if a=="revoke_reviewer":
                self.reviewers[0]["is_active"]=False;return ok({"revoked":True})
        if url.endswith("/fanpage-ai"):
            if a=="me":return ok({"member":{"role":self.role,"is_active":True,"display_name":"QA"},"user":{"id":"qa","email":"qa@example.invalid"},"permissions":{"self_approve":self.role=="owner"},"api_version":"test-mock"})
            if a=="dashboard":return ok({"counts":{"pending_approval":sum(i["status"]=="pending_approval" for i in self.items),"drafts":sum(i["status"]=="draft" for i in self.items),"approved":sum(i["status"]=="approved" for i in self.items),"published":sum(i["status"]=="published" for i in self.items)}})
            if a=="list_content":return ok({"items":[i for i in self.items if not b.get("status") or i["status"]==b["status"]]})
            if a=="review_content":
                i=next(i for i in self.items if i["id"]==b["id"])
                if self.role not in ["owner","admin","approver"]:return ok({"error":"forbidden"},403)
                i["status"]="approved" if b["decision"]=="approve" else "rejected";return ok({"item":i})
            if a=="save_content":
                if self.role not in ["owner","admin","editor"]:return ok({"error":"forbidden"},403)
                i=next((i for i in self.items if i["id"]==b.get("id")),None)
                if i is None:
                    i={"id":"new-qa","media_assets":[],"metadata":{},"tags":[]};self.items.append(i)
                i.update(title=b["title"],body=b["body"],status="draft",metadata={"requires_compliance_check":True});return ok({"item":i})
            if a=="submit_content":
                i=next(i for i in self.items if i["id"]==b["id"]);i["status"]="pending_approval";return ok({"item":i})
        if url.endswith("/fanpage-media") and a=="sign":return ok({"url":SB+"/storage/v1/object/sign/test/synthetic.webp?token=synthetic","label":"Ảnh QA"})
        if url.endswith("/meta-connect") and a=="status":return ok({"api_version":"mock","config":{"server_secret_configured":False,"scopes":[]},"accounts":[],"pending_selection":False,"can_manage":True})
        return ok({"error":"Không có mock cho "+str(a)},400)
    def login(self):
        self.page.goto(BASE)
        self.page.fill("#email","qa@example.invalid")
        self.page.fill("#password","synthetic")
        self.page.click("button[type=submit]")
        expect(self.page.locator("#view-dashboard h2").first).to_have_text("Tổng quan")
        expect(self.page.locator(".workspace-metric")).to_have_count(4)
    def tab(self,t):
        self.page.locator("#tab-"+t).click()
    def select(self,id):
        self.page.locator('#list [data-id="'+id+'"]').click()
    def tearDown(self):
        try:self.assertEqual(self.errors,[])
        finally:self.browser.close();self.p.stop()
    def test_navigation_search_and_cache(self):
        self.login()
        expect(self.page.locator(".workspace-metric").first.locator("strong")).to_have_text("3")
        self.tab("content");expect(self.page.locator("#list .item")).to_have_count(1)
        self.page.fill("#search-content","notfound");expect(self.page.locator("#list .item")).to_have_count(0)
        self.page.fill("#search-content","");expect(self.page.locator("#list .item")).to_have_count(1)
        self.tab("dashboard");expect(self.page.locator(".workspace-metric")).to_have_count(4)
        self.assertEqual(sum(a=="dashboard" for _,a,_ in self.calls),1)
        for w,h in [(1440,900),(390,844),(360,800)]:
            self.page.set_viewport_size({"width":w,"height":h})
            for v in ["dashboard","content","review","calendar","media","posts","facebook","ai","settings","relaunch"]:
                self.tab(v)
                self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"),w+1,v)
    def test_owner_override_without_note(self):
        self.login();self.tab("review");expect(self.page.locator("#list .item")).to_have_count(3)
        for ix,id in enumerate(["1","2","5"]):
            self.select(id);approve=self.page.locator('[data-action="approve"]');expect(approve).to_be_disabled()
            self.page.check("#warning-ack");expect(approve).to_be_enabled()
            approve.click();self.page.locator('[data-confirm="approve"]').click()
            expect(self.page.locator("#list .item")).to_have_count(2-ix)
        approvals=[b for _,a,b in self.calls if a=="owner_review"]
        self.assertEqual(len(approvals),3)
        self.assertTrue(all(b["note"]=="" and b["acknowledge_override"] is True for b in approvals))
    def test_approver_restrictions(self):
        self.role="approver";self.login();self.tab("review")
        expect(self.page.locator("#list .item")).to_have_count(3)
        self.select("1");approve=self.page.locator('[data-action="approve"]')
        self.page.check("#warning-ack");expect(approve).to_be_disabled()
        self.page.fill("#review-note","Ghi chú đủ dài QA");expect(approve).to_be_enabled()
        for id in ["2","5"]:
            self.select(id);expect(self.page.locator('[data-action="approve"]')).to_be_disabled()
        self.tab("settings");expect(self.page.locator("#reviewer-management")).to_have_count(0)
        self.assertFalse(any(a=="owner_permissions" or a=="owner_review" for _,a,_ in self.calls))
    def test_manage_reviewers(self):
        self.login();self.tab("settings")
        expect(self.page.locator("#reviewer-list")).to_contain_text("Chưa có kiểm duyệt viên")
        self.page.fill("#reviewer-email","reviewer@example.invalid")
        self.page.fill("#reviewer-name","Kiểm duyệt QA")
        self.page.click("#reviewer-add")
        expect(self.page.locator("#reviewer-list")).to_contain_text("Kiểm duyệt QA")
        expect(self.page.locator("#reviewer-list")).to_contain_text("Đang hoạt động")
        self.page.locator("[data-revoke-reviewer]").click()
        expect(self.page.locator("#reviewer-list")).to_contain_text("Đã thu hồi quyền")
        self.assertEqual(sum(a=="grant_reviewer" for _,a,_ in self.calls),1)
        self.assertEqual(sum(a=="revoke_reviewer" for _,a,_ in self.calls),1)
    def test_private_image_and_create_draft(self):
        self.login();self.tab("media")
        expect(self.page.get_by_role("button",name="Xem ảnh",exact=True)).to_have_count(1)
        self.assertEqual(sum(a=="sign" for _,a,_ in self.calls),0)
        self.page.get_by_role("button",name="Xem ảnh",exact=True).click()
        expect(self.page.locator("#view-media img.workspace-image")).to_be_visible()
        self.assertTrue(any(a=="sign" for _,a,_ in self.calls))
        self.tab("content");self.page.get_by_role("button",name="+ Tạo bản nháp",exact=True).click()
        self.page.fill("#new-draft-title","Nháp QA");self.page.fill("#new-draft-body","Synthetic only")
        self.page.get_by_role("button",name="Lưu nháp",exact=True).click()
        expect(self.page.locator('#list [data-id="new-qa"]')).to_be_visible()
        self.assertTrue(any(a=="save_content" and b.get("submit") is False for _,a,b in self.calls))
        self.assertFalse(any(a in ["publish","generate","research","upload"] for _,a,_ in self.calls))
    def test_readonly_role(self):
        self.role="analyst";self.login();self.tab("content")
        expect(self.page.get_by_role("button",name="+ Tạo bản nháp",exact=True)).to_have_count(0)
        self.tab("review");expect(self.page.locator("#list .item")).to_have_count(3);self.select("1")
        expect(self.page.locator('[data-action="approve"]')).to_have_count(0)
    def test_hybrid_handoff(self):
        self.login();self.tab("ai")
        self.page.fill("#hybrid-brief","QR synthetic")
        expect(self.page.locator("#hybrid-prompt")).to_have_value(__import__("re").compile("QR synthetic"))
        draft={"title":"AI QA","body":"Nội dung tổng hợp","tags":["qa"],"source_notes":"Nguồn công khai cần đối chiếu","pillar":"QR","format":"post"}
        self.page.fill("#hybrid-json",json.dumps(dict(draft,status="approved")))
        self.page.click("#hybrid-validate");expect(self.page.locator("#hybrid-transfer")).to_be_disabled()
        self.page.fill("#hybrid-json",json.dumps(draft))
        self.page.click("#hybrid-validate");expect(self.page.locator("#hybrid-transfer")).to_be_enabled()
        self.assertFalse(any(a=="save_content" for _,a,_ in self.calls))
        self.page.click("#hybrid-transfer");expect(self.page.locator("#new-draft-title")).to_have_value("AI QA")
        self.page.get_by_role("button",name="Lưu nháp",exact=True).click()
        expect(self.page.locator('#list [data-id="new-qa"]')).to_be_visible()
        saved=[b for _,a,b in self.calls if a=="save_content"]
        self.assertEqual(len(saved),1);self.assertEqual(saved[0]["source_type"],"ai_generated");self.assertFalse(saved[0]["submit"])
        self.assertEqual(saved[0]["source_notes"],draft["source_notes"])
        self.assertFalse(any(a in ["publish","review_content","generate","research","submit_content"] for _,a,_ in self.calls))
        self.tab("settings");expect(self.page.locator("#owner-self-approval")).to_contain_text("Được backend cấp quyền")
    def test_hybrid_analyst_readonly(self):
        self.role="analyst";self.login();self.tab("ai")
        expect(self.page.locator("#hybrid-transfer")).to_have_count(0)
        self.tab("settings");expect(self.page.locator("#owner-self-approval")).to_contain_text("Không được backend cấp quyền")
if __name__=="__main__":unittest.main(verbosity=2)
