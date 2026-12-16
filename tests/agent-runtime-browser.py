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
        # R4: exercise actual commandCenter DOM, with a strictly in-page fake Owner API.
        # No external network, no credentials, no live queue.
        page.goto(origin+"/agent-command-lab.html")
        page.evaluate("""async () => {
          const {commandCenter} = await import('/agent-command-ui.js');
          function el(tag, attrs={}, ...children) {
            const n=document.createElement(tag);
            for(const [k,v] of Object.entries(attrs)){
              if(k==='text')n.textContent=v;
              else if(k==='onclick')n.addEventListener('click',v);
              else if(k==='checked')n.checked=v;
              else n.setAttribute(k,String(v));
            }
            n.append(...children);return n;
          }
          const h=window.directorFixture={calls:[],tasks:[],enabled:true,failFinalList:true,failEnqueue:false};
          const envelope={scope:'owner_review_queue',sent:false,dispatched:false};
          async function request(action,payload){
            h.calls.push({action,payload});
            if(action==='list'){
              if(h.failFinalList&&h.tasks.some(t=>t.state==='pending_review'))throw Error('fixture list timeout');
              return {...envelope,enabled:h.enabled,tasks:h.tasks.map(t=>({...t}))};
            }
            if(action==='enqueue'){
              if(h.failEnqueue)throw Error('fixture enqueue timeout');
              let task=h.tasks.find(t=>t.id===payload.id);
              if(!task){task={id:payload.id,kind:payload.kind,state:'queued'};h.tasks.push(task);}
              return {...envelope,task:{...task}};
            }
            const task=h.tasks.find(t=>t.id===payload.id);
            if(!task)throw Error('fixture missing task');
            if(action==='process'){task.state='pending_review';task.result={text:'Fixture public QR result'};}
            else if(action==='accept')task.state='accepted';
            else throw Error('fixture unexpected action');
            return {...envelope,task:{...task}};
          }
          document.querySelector('#agent-lab').replaceChildren(commandCenter(el,request));
        }""")
        def director_command(text):
            page.get_by_role("button",name="Tổng quan",exact=True).click()
            page.get_by_label("Yêu cầu AI Director").fill(text)
            page.get_by_role("button",name="Phân tích yêu cầu").click()
        def fixture_actions():
            return page.evaluate("window.directorFixture.calls.map(x=>x.action)")
        director_command("Soạn bài QR Vạn năng")
        page.get_by_role("button",name="Giao & chuẩn bị nội bộ").click()
        expect(page.get_by_text("fixture list timeout",exact=False)).to_be_visible()
        expect(page.get_by_role("button",name="Thêm tác vụ",exact=True)).to_be_disabled()
        assert fixture_actions()==["list","enqueue","process","list"],fixture_actions()
        director_command("Soạn bài QR Vạn năng")
        page.get_by_role("button",name="Giao & chuẩn bị nội bộ").click()
        expect(page.get_by_text("Hàng đợi đang bận hoặc có tác vụ chưa xác minh.",exact=False)).to_be_visible()
        assert fixture_actions()==["list","enqueue","process","list"],fixture_actions()
        page.evaluate("window.directorFixture.failFinalList=false")
        page.get_by_role("button",name="Nhiệm vụ",exact=True).click()
        page.get_by_role("button",name="Tải hàng đợi").click()
        expect(page.get_by_text("Fixture public QR result",exact=True)).to_be_visible()
        expect(page.get_by_role("button",name="Xác nhận nội bộ")).to_be_enabled()
        assert page.evaluate("window.directorFixture.tasks.length")==1
        assert page.evaluate("window.directorFixture.tasks[0].state")=="pending_review"
        assert "accept" not in fixture_actions()
        assert page.evaluate("Object.keys(window.directorFixture.calls[1].payload).sort().join(',')")=="confirm,id,kind"
        page.get_by_role("button",name="Xác nhận nội bộ").click()
        expect(page.get_by_text("Đã xác nhận nội bộ",exact=True)).to_be_visible()
        director_command("Soạn bài QR Vạn năng và đăng ngay")
        expect(page.get_by_role("button",name="Giao & chuẩn bị nội bộ")).to_be_disabled()
        director_command("Lập kế hoạch Marketing vay mua ô tô")
        expect(page.get_by_text("Chỉ đề xuất phân công.",exact=False)).to_be_visible()
        expect(page.get_by_role("button",name="Giao & chuẩn bị nội bộ")).to_be_disabled()
        page.evaluate("window.directorFixture.enabled=false")
        director_command("Đề xuất hỗ trợ chung")
        page.get_by_role("button",name="Giao & chuẩn bị nội bộ").click()
        expect(page.get_by_text("Hàng đợi nội bộ đang tắt hoặc chế độ trả lời trực tiếp đang bật.",exact=True)).to_be_visible()
        assert page.evaluate("window.directorFixture.tasks.length")==1
        assert fixture_actions().count("enqueue")==1
        # The non-Owner lab retains only a plan; no backend bridge.
        page.goto(origin+"/agent-command-lab.html")
        director_command("Soạn bài QR Vạn năng")
        expect(page.get_by_role("button",name="Giao & chuẩn bị nội bộ")).to_be_disabled()
        expect(page.get_by_text("Chưa có kết nối hàng đợi Owner trong phiên này.",exact=True)).to_be_visible()
        print("Director R4 actual DOM / mock API reconciliation PASS")
        # V4 actual panel at phone width, strictly intercepted mock queue.
        page.goto(origin+"/agent-command-lab.html")
        page.evaluate("""async () => {
          const {directorV4Panel}=await import('/agent-command-v4-ui.mjs');
          function el(tag,attrs={},...children){const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='text')n.textContent=v;else if(k==='onclick')n.addEventListener('click',v);else n.setAttribute(k,String(v));}n.append(...children);return n;}
          const f=window.v4Fixture={tasks:[],calls:[]};const env={scope:'director_v4_internal',sent:false,dispatched:false};
          async function request(action,payload){f.calls.push({action,payload});if(action==='list')return {...env,enabled:true,tasks:f.tasks};if(action==='prepare'){const task={id:payload.id,brief:payload.brief,state:'pending_review',result:{steps:[{role:'analyst',status:'partial',detail:'Fixture aggregate only'}],calendar:[],coverage:'Fixture'}};f.tasks.push(task);return {...env,task};}throw Error('unexpected');}
          document.querySelector('#agent-lab').replaceChildren(directorV4Panel(el,request));
        }""")
        page.get_by_label("Yêu cầu AI Director V4").fill("Nghiên cứu trend, nội dung và poster, tăng tương tác trong 7 ngày")
        page.get_by_role("button",name="Phân tích & phân công").click()
        expect(page.get_by_text("Phân công đề xuất:",exact=False)).to_be_visible()
        assert page.evaluate("window.v4Fixture.calls.length")==0
        page.get_by_role("button",name="Giao nhiệm vụ nội bộ").click()
        expect(page.get_by_text("Chờ Owner rà soát",exact=True)).to_be_visible()
        assert page.evaluate("window.v4Fixture.tasks.length")==1
        assert page.evaluate("Object.keys(window.v4Fixture.calls[1].payload).sort().join(',')")=="brief,confirm,id"
        assert page.evaluate("Object.keys(window.v4Fixture.calls[1].payload.brief).sort().join(',')")=="days,goals,product,startDate"
        assert page.get_by_role("button",name="Tra cứu nguồn QR Vạn năng",exact=True).count()==0
        assert page.get_by_role("button",name="Chuẩn bị bản nháp QR Vạn năng",exact=True).count()==0
        for width in [320,375,390,430]:
            page.set_viewport_size({"width":width,"height":844})
            assert page.locator('[aria-label="AI Director V4"]').evaluate("(n)=>n.scrollWidth<=n.clientWidth+2")
        page.set_viewport_size({"width":390,"height":844})
        page.get_by_label("Yêu cầu AI Director V4").fill("Poster OTP 123456")
        page.get_by_role("button",name="Phân tích & phân công").click()
        expect(page.get_by_role("button",name="Giao nhiệm vụ nội bộ")).to_be_disabled()
        # Local rendering uses only the approved bundled logo; no image service.
        png = page.evaluate("""async () => {
          const {renderDraftPoster}=await import('/director-v4-poster.mjs');
          const url=await renderDraftPoster('Anh chị muốn tìm hiểu QR Vạn năng?');
          const img=new Image();img.src=url;await img.decode();
          return {type:url.slice(0,22),w:img.naturalWidth,h:img.naturalHeight,bytes:url.length};
        }""")
        assert png["type"]=="data:image/png;base64," and png["w"]==1080 and png["h"]==1080 and png["bytes"]>10000,png
        print("Director V4 local branded PNG canvas PASS")
        print("Director V4 mobile DOM / mock task persistence PASS")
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
