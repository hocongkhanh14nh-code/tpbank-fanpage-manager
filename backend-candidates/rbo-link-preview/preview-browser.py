"""Mock-only browser test on exact Preview URL. Never contacts hosted Auth or databases."""
from pathlib import Path
from urllib.parse import urlparse
import json, mimetypes
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PREVIEW = "https://deploy-preview-22--tpbank-ai-fanpage-manager.netlify.app"
TARGET = "dxoxpgudpuespexthacv.supabase.co"
SOURCE = "viexnmacvbxfczdkswlj.supabase.co"
flags = dict(ok=True,previewOnly=True,syntheticQueue=True,liveAssign=False,send=False)
fixture_id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001"
state = {"staff": "assigned", "assignments": 0, "password_source_calls": 0, "target_password": False, "unexpected": []}

def route_handler(route):
    q = route.request
    u = urlparse(q.url)
    if u.hostname in (urlparse(PREVIEW).hostname, "tpbank-ai-fanpage-manager.netlify.app"):
        f = (ROOT / u.path.lstrip("/")).resolve()
        if not f.is_relative_to(ROOT) or not f.is_file():
            route.fulfill(status=404,body="not found"); return
        mime = "application/javascript" if f.suffix in (".js",".mjs") else mimetypes.guess_type(str(f))[0] or "application/octet-stream"
        route.fulfill(status=200,content_type=mime,body=f.read_bytes());return
    cors = {"Access-Control-Allow-Origin":PREVIEW,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"apikey,authorization,content-type","Cache-Control":"no-store"}
    def reply(d,status=200):
        route.fulfill(status=status,headers=cors,content_type="application/json",body=json.dumps(d))
    if q.method=="OPTIONS":
        route.fulfill(status=204,headers=cors);return
    try:
        b=q.post_data_json or {}
    except Exception:
        b={}
    if u.hostname==SOURCE and u.path=="/auth/v1/token":
        assert b=={"email":"fixture@example.test","password":"fixture-only"}, "source credential routing"
        state["password_source_calls"]+=1
        reply({"access_token":"staff.token.fixture","expires_in":3600});return
    if u.hostname==TARGET:
        if "password" in b and u.path!="/auth/v1/token":
            state["target_password"]=True
        if u.path=="/auth/v1/token":
            assert b["email"]=="owner@example.test"
            reply({"access_token":"owner.token.fixture","expires_in":3600});return
        if u.path.endswith("/fanpage-flex-advice-qa-v1"):
            assert b["action"]=="list"
            reply({"mode":"flexible_preview_only","sent":False,"rows":[]});return
        if u.path.endswith("/fanpage-rbo-link-preview-v1"):
            a=b.get("action")
            if a=="staff_config":
                reply(dict(flags,sourceUrl="https://"+SOURCE,publishableKey="sb_publishable_fixture"));return
            if a.startswith("owner_"):
                assert q.headers.get("authorization")=="Bearer owner.token.fixture"
                if a=="owner_roster":
                    rows=[dict(staff_code=f"KHCN-RBO{i:02}",capacity=5,specialty=["auto"],state="verified" if i==1 else "pending_link",recently_verified=i==1,fixture_load=state["assignments"] if i==1 else 0) for i in range(1,13)]
                    reply(dict(flags,rows=rows));return
                if a=="owner_assign_fixture":
                    assert b["staffCode"]=="KHCN-RBO01" and b["priority"] in ("HOT","WARM","SERVICE")
                    state["assignments"]+=1
                    reply(dict(flags,deadline="2026-12-09T06:05:00.000Z"));return
            if a.startswith("staff_"):
                assert q.headers.get("authorization")=="Bearer staff.token.fixture"
                if a=="staff_link":
                    reply(dict(flags,linked=True,staffCode="KHCN-RBO01"));return
                if a=="staff_queue":
                    rows=[] if state["staff"]=="finished" else [dict(id=fixture_id,product="auto",priority="HOT",deadline="2026-12-09T06:05:00.000Z",state=state["staff"])]
                    reply(dict(flags,staffCode="KHCN-RBO01",rows=rows));return
                if a in ("staff_accept","staff_finish"):
                    assert b["fixtureId"]==fixture_id
                    state["staff"]="accepted" if a=="staff_accept" else "finished"
                    reply(flags);return
    state["unexpected"].append((u.hostname,u.path))
    reply({"ok":False},403)

with sync_playwright() as p:
    browser=p.chromium.launch()
    context=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    context.route("**/*", route_handler)
    owner=context.new_page()
    owner.on("dialog",lambda d:d.accept())
    owner.goto(PREVIEW+"/flexible-qa.html")
    owner.locator("#email").fill("owner@example.test")
    owner.locator("#password").fill("fixture-owner")
    owner.locator("#login").click()
    owner.get_by_role("button",name="Tải danh sách 12 RBO").click(timeout=10000)
    owner.get_by_role("heading",name="KHCN-RBO12",exact=True).wait_for()
    assert owner.locator("h3").filter(has_text=r"KHCN-RBO").count()==12
    owner.get_by_role("button",name="Giao hồ sơ giả lập").click()
    owner.get_by_text("1/5 hồ sơ giả lập",exact=False).wait_for()
    owner.locator("#logout").click()
    assert owner.get_by_role("heading",name="KHCN-RBO12",exact=True).count()==0
    staff=context.new_page();staff.on("dialog",lambda d:d.accept())
    staff.goto(PREVIEW+"/customer-service-v1/rbo-link-preview.html")
    staff.locator("#email").fill("fixture@example.test");staff.locator("#password").fill("fixture-only")
    staff.locator("#login").click()
    staff.get_by_role("button",name="Tiếp nhận hồ sơ giả lập").click(timeout=10000)
    staff.get_by_role("button",name="Hoàn thành hồ sơ giả lập").click(timeout=10000)
    staff.get_by_text("0/5 hồ sơ giả lập",exact=False).wait_for()
    assert staff.locator("#password").input_value()==""
    assert staff.evaluate("localStorage.length===0 && sessionStorage.length===0")
    staff.locator("#logout").click()
    assert staff.locator("#signin").is_visible()
    assert not state["target_password"] and state["password_source_calls"]==1
    assert state["staff"]=="finished" and state["assignments"]==1
    # All external requests were intercepted; unexpected origins indicate a regression.
    assert not state["unexpected"], str(state["unexpected"])
    browser.close()
print("PASS mocked mobile browser: 12 roster rows, logout clearing, source-only password request, staff fixture transitions.")
