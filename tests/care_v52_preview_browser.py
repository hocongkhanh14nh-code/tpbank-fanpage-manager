"""V5.2 controlled simulation UI test. All requests are intercepted; no credentials or live APIs."""
import mimetypes, unittest, json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
ORIGIN="https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app"
API="https://dxoxpgudpuespexthacv.supabase.co"
class V52Care(unittest.TestCase):
    def setUp(self):
        self.p=sync_playwright().start();self.b=self.p.chromium.launch()
        self.ctx=self.b.new_context(viewport={"width":390,"height":844},service_workers="block")
        self.controls={"live_enabled":False,"external_data_authorized":False,"messenger":False,"comment":False,"simulation_master":False,"cross_sell":True,"verify_online":True,"learning":True,"allow_fallback":True,"cap_vnd":150000,"revision":1}
        self.rows=[];self.calls=[];self.errors=[]
        self.ctx.add_init_script("""if(location.origin==='https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app')sessionStorage.setItem('care.preview.session.v1',JSON.stringify({access_token:'synthetic',expires_at:Date.now()+3600000,last:Date.now()}));""")
        self.ctx.route("**/*",self.route)
        self.page=self.ctx.new_page();self.page.on("pageerror",lambda e:self.errors.append(str(e)));self.page.on("dialog",lambda d:d.accept())
    def tearDown(self):
        self.ctx.close();self.b.close();self.p.stop();self.assertEqual(self.errors,[])
    def route(self,r):
        req=r.request;u=urlparse(req.url)
        if req.url.startswith(ORIGIN+"/"):
            path=(ROOT/u.path.lstrip("/")).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file():return r.fulfill(status=404,body="not found")
            ct="text/javascript" if path.suffix in (".js",".mjs") else mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            return r.fulfill(status=200,content_type=ct,body=path.read_bytes())
        if req.url.startswith(API+"/functions/v1/"):
            headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"}
            if req.method=="OPTIONS":return r.fulfill(status=204,headers=headers,body="")
            assert req.url.endswith("/fanpage-care-v52-status"),req.url
            body=req.post_data_json;a=body["action"];self.calls.append(a)
            if a=="status":d={"mode":"isolated_read_only","controls":self.controls,"budget":{"spent_vnd":0,"reserved_vnd":0},"knowledge":{"total":0,"effective":0,"pending":0},"providers":{"total":0,"ready":0},"learning":{"pending":0},"owner":True,"simulation_only":True,"live_dispatch_integrated":False,"external_calls":0}
            elif a=="simulation_history":d={"rows":self.rows,"sent":False}
            elif a=="controls_save":
                assert body["confirm"] and str(body["revision"])==str(self.controls["revision"])
                for k,v in [("simulation_master","master"),("messenger","messenger"),("comment","comment"),("allow_fallback","fallback")]:self.controls[k]=body[v]
                self.controls["revision"]+=1;d={"ok":True,"sent":False,"external_calls":0}
            elif a=="simulate":
                route="urgent" if self.controls["simulation_master"] and self.controls[body["channel"]] else "disabled"
                self.rows.append({"channel":body["channel"],"scenario":body["scenario"],"decision":route,"created_at":"2026-12-06T06:00:00Z"})
                d={"route":route,"reason":"fixture","simulated":True,"sent":False,"actual_send":False,"external_calls":0}
            else:return r.fulfill(status=400,headers=headers,json={"error":"blocked fixture"})
            return r.fulfill(status=200,headers=headers,json=d)
        r.abort()
    def test_master_channel_and_no_send(self):
        self.page.goto(ORIGIN+"/customer-service-v1/status.html")
        expect(self.page.locator("#v52-simulation")).to_be_visible(timeout=10000)
        expect(self.page.locator("#probe")).to_be_hidden()
        self.page.locator("#sim-scenario").select_option("urgent")
        self.page.locator("#sim-run").click()
        expect(self.page.locator("#sim-result")).to_contain_text("disabled")
        self.page.locator("#sim-master").check();self.page.locator("#sim-messenger").check()
        self.page.locator("#sim-save").click()
        expect(self.page.locator("#sim-result")).to_contain_text("Đã lưu công tắc mô phỏng")
        self.page.locator("#sim-run").click()
        expect(self.page.locator("#sim-result")).to_contain_text("urgent")
        self.page.locator("#sim-channel").select_option("comment");self.page.locator("#sim-run").click()
        expect(self.page.locator("#sim-result")).to_contain_text("disabled")
        expect(self.page.locator("#sim-history")).to_contain_text("comment")
        self.assertFalse(any(a in ("send","probe","draft","free_activate") for a in self.calls))
if __name__=="__main__":unittest.main(verbosity=2)
