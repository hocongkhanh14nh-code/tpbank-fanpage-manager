import unittest
from playwright.sync_api import sync_playwright, expect
BASE="http://127.0.0.1:4173/"
class WorkspaceRegression(unittest.TestCase):
    def setUp(self):
        self.p=sync_playwright().start()
        self.browser=self.p.chromium.launch()
        self.context=self.browser.new_context(viewport={"width":1440,"height":900},service_workers="block")
        self.context.route("**/*",lambda r:r.continue_() if r.request.url.startswith(BASE) else r.abort())
        self.page=self.context.new_page()
        self.errors=[]
        self.page.on("pageerror",lambda e:self.errors.append(str(e)))
        self.page.on("dialog",lambda d:d.accept())
        self.page.goto(BASE,wait_until="domcontentloaded")
        expect(self.page.locator("h1")).to_have_text("Tổng quan")
    def tearDown(self):
        try: self.assertEqual(self.errors,[])
        finally:
            self.browser.close()
            self.p.stop()
    def open_item(self,id):
        self.page.locator('[data-nav="content"]').click()
        self.page.locator(f'[data-open="{id}"]').click()
    def test_layout_and_navigation(self):
        for width,height in [(1440,900),(390,844),(360,800)]:
            self.page.set_viewport_size({"width":width,"height":height})
            for nav in ["dashboard","content","review","calendar","media","posts","analytics","ai","settings"]:
                self.page.locator(f'[data-nav="{nav}"]').click()
                self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"),width+1,nav)
        expect(self.page.locator("body")).to_have_attribute("data-design","2")
    def test_warning_requires_note_and_ack(self):
        self.open_item("D01")
        approve=self.page.locator('[data-action="approve"]')
        expect(approve).to_be_disabled()
        self.page.locator("#review-note").fill("Đã kiểm tra nội dung mẫu")
        expect(approve).to_be_disabled()
        self.page.locator("#ack").check()
        expect(approve).to_be_enabled()
        approve.click()
        expect(self.page.locator("#detail .pill.approved")).to_be_visible()
    def test_fail_blocked(self):
        self.open_item("D05")
        expect(self.page.locator('[data-action="approve"]')).to_be_disabled()
    def test_owner_self_approval_required_v34(self):
        self.open_item("D09")
        expect(self.page.locator('[data-action="approve"]')).to_be_enabled()
        self.page.locator('[data-action="approve"]').click()
        expect(self.page.locator("#detail .pill.approved")).to_be_visible()
    def test_other_roles_restricted(self):
        self.open_item("D09")
        self.page.locator("#role").select_option("admin")
        self.assertEqual(self.page.locator('[data-action="approve"]:enabled').count(),0)
        self.page.locator("#role").select_option("analyst")
        self.assertEqual(self.page.locator('[data-action="edit"]').count(),0)
    def test_edit_invalidates_approval(self):
        self.open_item("D04")
        self.page.locator('[data-action="edit"]').click()
        self.page.locator("#title").fill("Bản nháp kiểm thử hồi quy")
        self.page.locator('[data-action="save"]').click()
        expect(self.page.locator("#detail .pill.draft")).to_be_visible()
    def test_webkit_mobile_shell(self):
        browser=self.p.webkit.launch()
        try:
            ctx=browser.new_context(viewport={"width":390,"height":844},service_workers="block")
            ctx.route("**/*",lambda r:r.continue_() if r.request.url.startswith(BASE) else r.abort())
            page=ctx.new_page()
            page.goto(BASE,wait_until="domcontentloaded")
            expect(page.locator("h1")).to_have_text("Tổng quan")
            page.locator('[data-nav="content"]').click()
            expect(page.locator("#items")).to_be_visible()
            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"),391)
        finally: browser.close()
if __name__=="__main__": unittest.main(verbosity=2)
