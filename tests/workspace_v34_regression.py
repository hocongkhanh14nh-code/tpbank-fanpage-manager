import base64,json,os,unittest,hashlib,zlib,struct
from playwright.sync_api import sync_playwright,expect
BASE="http://127.0.0.1:4173/"
PROD="https://tpbank-ai-fanpage-manager.netlify.app/"
UNSUPPORTED="https://candidate-unapproved--tpbank-ai-fanpage-manager.netlify.app/"
SB="https://dxoxpgudpuespexthacv.supabase.co"
PNG=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l5sAAAAASUVORK5CYII=")
def solid_png(rgb):
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",1,1,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(b"\x00"+bytes(rgb)))+chunk(b"IEND",b"")
NEW_ID="11111111-2222-4333-8444-555555555555"
PNG_A=solid_png([255,0,0])
PNG_B=solid_png([0,0,255])
def fixture():
    return [{"id":str(n),"title":title,"body":"Nội dung tổng hợp QA không có dữ liệu thật","status":status,"metadata":{"compliance":{"overall":level}},"tags":[],"media_assets":assets,"scheduled_at":"2027-01-01T12:30:00Z","created_at":"2026-12-01T00:00:00Z","updated_at":"2026-12-01T00:00:00Z"} for n,title,status,level,assets in [(1,"QR thử nghiệm","pending_approval","WARNING",[]),(2,"Bài FAIL","pending_approval","FAIL",[]),(3,"Bản nháp ảnh","draft","NONE",[{"type":"image","bucket":"fanpage-draft-media","path":"synthetic.webp","label":"Ảnh QA"}]),(4,"Bài đã đăng","published","PASS",[]),(5,"Nội dung cần kiểm tra lại","pending_approval","PASS",[])]]
class TestWorkspace(unittest.TestCase):
    def setUp(self):
        self.p=sync_playwright().start()
        self.browser=self.p.chromium.launch()
        self.context=self.browser.new_context(viewport={"width":1440,"height":900},service_workers="block")
        self.role="owner";self.items=fixture();self.items[-1]["metadata"]["requires_compliance_check"]=True
        self.items[2]["media_assets"]=json.dumps(self.items[2]["media_assets"])  # legacy JSON string matches the real six draft assets
        self.live_test=False;self.scheduler_mode=None;self.live_jobs=[];self.live_enabled=False;self.qa_jobs=[];self.calls=[];self.errors=[];self.reviewers=[];self.page_dummy=None;self.knowledge=[];self.care_history=[];self.meta_block=False;self.lifecycle=[];self.originals={};self.fail_upload_once=True;self.auto_settings={'master_enabled':False,'messenger_enabled':False,'comment_enabled':False,'revision':0};self.auto_logs=[]
        self.page=self.context.new_page()
        self.page.on("pageerror",lambda e:self.errors.append(str(e)))
        self.page.on("dialog",lambda d:d.accept("QA xác nhận lại điều kiện và nội dung") if d.type=="prompt" else d.accept())
        self.context.route("**/*",self.route)
    def route(self,r):
        url=r.request.url
        if url.startswith(BASE):return r.continue_()
        if self.live_test and url.startswith(PROD):return r.fulfill(response=r.fetch(url=BASE+url[len(PROD):]))
        if url.startswith(UNSUPPORTED):return r.fulfill(response=r.fetch(url=BASE+url[len(UNSUPPORTED):]))
        if not url.startswith(SB+"/"):return r.abort()
        headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,GET,OPTIONS"}
        def ok(d,status=200):return r.fulfill(status=status,headers=headers,content_type="application/json",body=json.dumps(d))
        if r.request.method=="OPTIONS":return r.fulfill(status=204,headers=headers,body="")
        if "/storage/" in url:
            name=url.split("?")[0].rsplit("/",1)[-1]
            return r.fulfill(status=200,headers=headers,content_type="image/png",body=self.originals.get(name,PNG))
        if "/auth/v1/token" in url:return ok({"access_token":"synthetic-token","refresh_token":"synthetic-refresh","expires_in":3600,"user":{"email":"qa@example.invalid"}})
        if "/auth/v1/" in url:return ok({})
        b=json.loads(r.request.post_data or "{}");a=b.get("action");self.calls.append((url.rsplit("/",1)[-1],a,b))
        if url.endswith("/fanpage-director-v4"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            env={"scope":"director_v4_internal","sent":False,"dispatched":False}
            if not hasattr(self,"director_tasks"):self.director_tasks=[]
            if a=="list":return ok({**env,"enabled":True,"tasks":self.director_tasks})
            if a=="prepare":
                task=next((t for t in self.director_tasks if t["id"]==b["id"]),None)
                if task is None:
                    task={"id":b["id"],"brief":b["brief"],"state":"pending_review","result":{"steps":[{"role":"analyst","status":"partial","detail":"Synthetic aggregate"}],"calendar":[{"date":b["brief"]["startDate"],"topic":"Synthetic planning topic","caption":"Synthetic draft caption","poster":"Synthetic poster brief"}]}}
                    self.director_tasks.append(task)
                return ok({**env,"task":task})
            if a=="accept":
                task=next((t for t in self.director_tasks if t["id"]==b["id"]),None)
                if task is None:return ok({"error":"not_found"},404)
                task["state"]="accepted"
                return ok({**env,"task":task})
            return ok({"error":"invalid"},400)
        if url.endswith("/fanpage-media-v39"):
            if a=="create_draft":
                if self.role not in ["owner","admin","editor"]:return ok({"error":"forbidden"},403)
                item=next((i for i in self.items if i["title"]==b["title"] and i["body"]==b["body"]),None)
                if item:return ok({"item":item,"duplicate":True})
                item={"id":NEW_ID,"title":b["title"],"body":b["body"],"status":"draft","media_assets":[],"metadata":{"media_v39_required":b.get("image_required",True),"requires_compliance_check":True},"tags":b.get("tags",[]),"updated_at":"2026-12-06T00:00:00Z"}
                self.items.append(item);return ok({"item":item,"duplicate":False})
            item=next((i for i in self.items if i["id"]==b.get("id")),None)
            if not item:return ok({"error":"not found"},404)
            if a=="status":return ok({"required":item.get("metadata",{}).get("media_v39_required",False),"present":bool(item["media_assets"])})
            if a=="upload_original":
                if self.fail_upload_once:self.fail_upload_once=False;return ok({"error":"Temporary QA failure"},503)
                blob=base64.b64decode(b["base64"]);self.assertEqual(hashlib.sha256(blob).hexdigest(),b["sha256"])
                name=b["sha256"]+".png";self.originals[name]=blob
                asset={"type":"image","bucket":"fanpage-originals-v39","path":name,"sha256":b["sha256"],"label":b["name"],"bytes":len(blob)}
                prev=next((x for x in item["media_assets"] if x["sha256"]==b["sha256"]),None)
                if not prev:item["media_assets"].append(asset)
                return ok({"item":item,"asset":prev or asset,"verified":True,"duplicate":bool(prev)})
            if a=="sign":return ok({"url":SB+"/storage/v1/object/sign/fanpage-originals-v39/"+b["path"]+"?token=synthetic"})
            if a=="remove_image":
                if b.get("expected_updated_at")!=item.get("updated_at"):return ok({"error":"STALE"},409)
                if item["status"] in ["approved","scheduled"]:return ok({"error":"LOCKED"},409)
                if item["status"] in ["published","archived"]:
                    item["metadata"].setdefault("hidden_internal_images",[]).append({"url":b.get("image_url"),"bucket":b.get("bucket"),"path":b.get("path")})
                    return ok({"item":item,"removed":True,"presentation_only":True})
                if b.get("image_url"):
                    item["metadata"].pop("image_url",None)
                else:
                    item["media_assets"]=[x for x in item["media_assets"] if x.get("path")!=b["path"]]
                item["metadata"]["requires_compliance_check"]=True
                if item["status"]=="pending_approval":item["status"]="draft"
                return ok({"item":item,"removed":True,"presentation_only":False})
            if a=="submit_content":
                if item.get("metadata",{}).get("media_v39_required") and not item["media_assets"]:return ok({"error":"Thiếu ảnh bắt buộc"},409)
                item["status"]="pending_approval";return ok({"item":item})
        if url.endswith("/fanpage-care-control-v40"):
            if self.role not in ["owner","admin"]:return ok({"error":"forbidden"},403)
            if a=="status":return ok({"settings":self.auto_settings,"ready":{"messenger":True,"comment":True},"mode":"controlled_test_only","live_enabled":False,"faq":0,"stats":[]})
            if a=="set":
                prev=dict(self.auto_settings)
                if b["expected_revision"]!=prev["revision"] and b["value"] is not False:return ok({"error":"stale"},409)
                self.auto_settings[b["field"]]=b["value"];self.auto_settings["revision"]+=1
                self.auto_logs.append({"previous":prev,"next":dict(self.auto_settings),"created_at":"2026-12-06T00:00:00Z"})
                return ok({"settings":self.auto_settings})
            if a=="create_test":
                if not self.auto_settings["master_enabled"] or not self.auto_settings[b["channel"]+"_enabled"]:return ok({"error":"Hãy bật AI và kênh thử nghiệm trước."},409)
                return ok({"code":"TPB-QA-"+"a"*32,"expires_at":"2026-12-06T00:10:00Z","channel":b["channel"],"one_time":True})
            if a=="history":return ok({"settings":self.auto_logs,"replies":[]})
            if a=="meta_diagnostics":return ok({"verified":True,"app_subscribed":True,"fields":["feed","messages"]})
            if a=="diagnostics":return ok({"items":[{"kind":"messenger_text","total":1}]})
        if url.endswith("/fanpage-marketing-skill-v13"):
            if self.role not in ("owner","admin","editor"):return ok({"error":"forbidden"},403)
            files=[{"filename":n,"version":"1.3","content":"Synthetic "+n,"sha256":hashlib.sha256(("Synthetic "+n).encode()).hexdigest()} for n in ["SKILL.md","references/meta-qa-checklist.md","README.md"]]
            return ok({"verified":True,"version":"1.3","files":files})
        if url.endswith("/fanpage-publish-live-v45"):
            if not self.live_test or self.role!="owner":return ok({"error":"forbidden"},403)
            if a=="status":return ok({**({"scheduler_mode":self.scheduler_mode} if self.scheduler_mode is not None else {}),"settings":{"auto_enabled":self.live_enabled,"last_tick":"2026-12-06T00:00:00Z"},"items":self.live_jobs,"unqueued":[i for i in self.items if i["status"]=="approved" and i.get("platform")=="facebook" and i.get("content_type")=="post" and i.get("scheduled_at") and not any(j["content_id"]==i["id"] for j in self.live_jobs)]})
            if a=="set_enabled":self.live_enabled=b["enabled"];return ok({"enabled":self.live_enabled})
            if a in ["approve_queue","queue_approved"]:
                if self.scheduler_mode!="internal_v1" or b.get("expected_scheduler_mode")!="internal_v1":return ok({"error":"mode mismatch"},409)
                if not self.live_enabled:return ok({"error":"Chưa bật tự động xuất bản"},409)
                i=next(i for i in self.items if i["id"]==b["id"])
                if a=="queue_approved" and (i["status"]!="approved" or any(j["content_id"]==i["id"] for j in self.live_jobs)):return ok({"error":"locked"},409)
                i["status"]="approved";j={"id":"live-qa","content_id":i["id"],"title":i["title"],"state":"queued","scheduled_at":i["scheduled_at"],"attempts":0,"revision":0}
                self.live_jobs.append(j);return ok({"item":i,"job":j})
            if a=="cancel":
                self.live_jobs[0]["state"]="cancelled";return ok({"job":self.live_jobs[0]})
            return ok({"error":"blocked"},403)
        if url.endswith("/fanpage-publish-qa-v44"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            m={"mode":"synthetic_qa_only","live_enabled":False,"real_meta_writes":0}
            if a=="list":return ok({**m,"items":self.qa_jobs})
            if a=="create":
                j={"id":"qa-"+str(len(self.qa_jobs)+1),"state":"draft","scenario":b["scenario"],"revision":0,"attempts":0,"scheduled_at":"2027-01-01T12:30:00Z","remote_id":None}
                self.qa_jobs.insert(0,j);return ok({**m,"item":j})
            j=next((j for j in self.qa_jobs if j["id"]==b.get("id")),None)
            if not j:return ok({"error":"not found"},404)
            if a=="history":return ok({**m,"items":[{"state":j["state"],"detail":"QA only"}]})
            if b.get("revision")!=j["revision"]:return ok({"error":"stale"},409)
            if a=="approve" and j["state"]=="draft":
                j["attempts"]=1;j["revision"]+=1
                j["state"]={"normal":"scheduled","lost_response":"uncertain","rejected":"blocked"}[j["scenario"]]
                if j["state"]=="scheduled":j["remote_id"]="QA-"+j["id"]
            elif a=="advance" and j["state"]=="scheduled":j["advanced"]=True
            elif a=="sync" and j["state"]=="uncertain":j["state"]="scheduled";j["remote_id"]="QA-"+j["id"];j["revision"]+=1
            elif a=="sync" and j["state"]=="scheduled" and j.get("advanced"):j["state"]="published";j["revision"]+=1
            elif a=="cancel" and j["state"]=="scheduled":j["state"]="cancelled";j["revision"]+=1
            else:return ok({"error":"locked"},409)
            return ok({**m,"item":j})
        if url.endswith("/fanpage-publish-v43"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            if a=="preflight":return ok({"mode":"preview_read_only","ready":True,"errors":[],"review_exception":True,"confirmed":False,"live_enabled":False,"remote":"clear","images_verified":1,"images_expected":1,"sent":False})
            return ok({"error":"not allowed"},403)
        if url.endswith("/fanpage-care-v1-prod-status"):
            return ok({"mode":"isolated_read_only","faq_live":{"enabled":True,"messenger_effective":True,"comment_effective":False,"stats":[{"state":"sent","n":2},{"state":"handoff","n":1}]},"knowledge":{"effective":6}})
        if url.endswith("/fanpage-care-v37"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            if a=="schedule_diagnostics":return ok({"verified":True,"has_more":False,"items":[],"read_only":True})
            if a=="care_status":return ok({"connected":True,"missing_scopes":["pages_messaging"],"auto_reply":False,"stats":{"total":len(self.care_history),"template":0,"handoff":len(self.care_history)},"knowledge":{"effective":len(self.knowledge)}})
            if a=="knowledge_list":return ok({"items":self.knowledge})
            if a=="knowledge_save":
                entry=dict(b,id="kb1",active=True);self.knowledge.append(entry);return ok({"item":entry})
            if a=="knowledge_revoke":
                self.knowledge[0]["active"]=False;return ok({"revoked":True})
            if a=="care_history":return ok({"items":self.care_history})
            if a=="care_test":
                e={"category":"loan_or_rate","outcome":"handoff","channel":b["channel"],"created_at":"2026-12-06T00:00:00Z"}
                self.care_history.append(e);return ok(dict(e,answer="Chuyển nhân viên xác minh",sent=False))
            if a=="lifecycle_history":return ok({"items":self.lifecycle})
            if a in ["cancel_approval","cancel_schedule","archive_post","restore_post"]:
                if self.meta_block:return ok({"error":"Chưa xác minh được lịch Facebook"},409)
                i=next(i for i in self.items if i["id"]==b["id"])
                if b.get("confirm") is not True or not b.get("reason"):return ok({"error":"invalid"},400)
                old=i["status"]
                i["status"]={"cancel_approval":"draft","cancel_schedule":"approved","archive_post":"archived","restore_post":"draft"}[a]
                i["scheduled_at"]=None
                if a!="cancel_schedule":i["approved_at"]=None
                self.lifecycle.append({"action":a,"reason":b["reason"],"previous_status":old,"created_at":"2026-12-06T00:00:00Z"})
                return ok({"item":i})
        if url.endswith("/fanpage-owner-v36"):
            if self.role!="owner":return ok({"error":"forbidden"},403)
            if a=="owner_permissions":return ok({"owner_override":True,"manage_reviewers":True})
            if a=="owner_manual_compliance":
                i=next(i for i in self.items if i["id"]==b["id"])
                if not b.get("acknowledge_manual") or len(b.get("note",""))<10 or b.get("expected_updated_at")!=i.get("updated_at"):return ok({"error":"ACK_REQUIRED"},400)
                i["metadata"]={"compliance":{"overall":"WARNING"},"requires_compliance_check":False}
                i["updated_at"]="2026-12-16T00:01:00Z"
                return ok({"item":i,"manual_review":True})
            if a=="owner_review":
                i=next(i for i in self.items if i["id"]==b["id"])
                if b.get("decision")=="approve" and i.get("metadata",{}).get("compliance",{}).get("overall")=="WARNING" and not b.get("acknowledge_override"):return ok({"error":"ACK_REQUIRED"},400)
                if b.get("expected_updated_at")!=i.get("updated_at"):return ok({"error":"STALE"},409)
                i["status"]="approved" if b.get("decision")=="approve" else "rejected";return ok({"item":i,"override":True})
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
        self.page.goto(PROD if self.live_test else BASE)
        self.page.fill("#email","qa@example.invalid")
        self.page.fill("#password","synthetic")
        self.page.click("button[type=submit]")
        expect(self.page.locator("#view-dashboard h2").first).to_have_text("Tổng quan")
        expect(self.page.locator(".workspace-metric")).to_have_count(4)
    def tab(self,t):
        if t in ("review","posts"):
            self.page.locator("#tab-content").click()
            self.page.locator("#filters [data-filter="+("pending_approval" if t=="review" else "published")+"]").click()
        else:self.page.locator("#tab-"+t).click()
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
    def test_approved_premium_design(self):
        # This flow needs an actual attachable draft, unlike the legacy numeric-ID fixtures.
        self.items[2]["id"]=NEW_ID
        self.login();self.tab("content")
        expect(self.page.locator("#counts .count")).to_have_count(4)
        expect(self.page.locator(".premium-post-actions").first).to_be_visible()
        self.tab("calendar");expect(self.page.locator(".premium-segment")).to_be_visible()
        self.page.locator(".premium-segment").get_by_role("button",name="Tuần",exact=True).click()
        expect(self.page.locator(".cal-week")).to_have_count(1)
        self.page.locator(".premium-segment").get_by_role("button",name="Tháng",exact=True).click()
        self.assertGreaterEqual(self.page.locator(".cal-week").count(),4)
        self.tab("media");expect(self.page.locator(".premium-library")).to_be_visible()
        expect(self.page.locator(".media-guide")).to_have_count(1)
        expect(self.page.locator(".media-guide")).not_to_have_attribute("open","")
        expect(self.page.locator("#media-batch-destination option[value=\""+NEW_ID+"\"]")).to_have_count(1)
        self.page.locator(".media-guide summary").click()
        expect(self.page.locator(".media-guide")).to_have_attribute("open","")
        self.page.locator(".media-guide summary").click()
        for width in [320,390,430,768]:
            self.page.set_viewport_size({"width":width,"height":844})
            self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"),width+1)
    def test_media_without_attachable_draft(self):
        self.items=[i for i in self.items if i["status"]!="draft"]
        self.login();self.tab("media")
        expect(self.page.locator(".premium-library")).to_be_visible()
        expect(self.page.get_by_text("Cần có bản nháp trước khi gắn ảnh.")).to_be_visible()
        expect(self.page.locator("#media-batch-upload, .media-guide")).to_have_count(0)
    def test_unknown_origin_blocks_auth_and_api(self):
        requests=[]
        self.page.on("request",lambda r: requests.append(r.url) if r.url.startswith(SB+"/") else None)
        self.page.goto(UNSUPPORTED)
        expect(self.page.get_by_role("alert")).to_contain_text("Tên miền chưa được cấp phép")
        expect(self.page.locator("#email")).to_be_disabled()
        expect(self.page.locator("button[type=submit]")).to_be_disabled()
        self.assertEqual(requests,[])
    def test_unified_editorial_no_structural_null(self):
        self.live_test=True;self.login()
        expect(self.page.locator("#tab-review, #tab-posts, .release-strip, .topbar .env")).to_have_count(0)
        self.tab("content");expect(self.page.locator("#editor-head h2")).to_have_text("Content Studio")
        self.page.locator("#filters [data-filter=pending_approval]").click()
        expect(self.page.locator("#tab-content")).to_have_attribute("aria-selected","true")
        expect(self.page.locator("#editor-head h2")).to_have_text("Content Studio")
        self.select("1")
        self.assertEqual(self.page.locator("#view-review").evaluate("""root=>{const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;const bad=[];while(n=w.nextNode())if(/^(null|undefined)$/i.test(n.textContent.trim())&&n.parentElement.getClientRects().length)bad.push(n.textContent);return bad;}"""),[])
        self.tab("posts");expect(self.page.locator("#editor-head h2")).to_have_text("Content Studio")
    def test_owner_warning_optional_note_and_fail_or_none_stay_blocked(self):
        self.login();self.tab("review");expect(self.page.locator("#list .item")).to_have_count(3)
        for item_id in ("2", "5"):
            self.select(item_id)
            expect(self.page.locator('[data-action="approve"]')).to_be_disabled()
            expect(self.page.locator("#warning-ack")).to_have_count(0)
        self.select("1")
        approve=self.page.locator('[data-action="approve"]')
        expect(approve).to_be_disabled()
        self.page.check("#warning-ack");expect(approve).to_be_enabled()
        approve.click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        approvals=[b for _,a,b in self.calls if a=="owner_review"]
        self.assertEqual(len(approvals),1)
        self.assertEqual(approvals[0]["id"],"1")
        self.assertTrue(approvals[0]["acknowledge_override"])
        self.assertIn("xác nhận đã xử lý cảnh báo",approvals[0]["note"])
    def test_external_image_pending_removal_returns_to_draft(self):
        target="https://tpb.vn/qa/poster.png"
        self.items[0]["metadata"]["image_url"]=target
        self.login();self.tab("review");self.select("1")
        self.page.get_by_role("button",name="Xóa ảnh đính kèm",exact=True).click()
        expect(self.page.locator("#detail")).to_contain_text("Nháp")
        self.assertEqual(self.items[0]["status"],"draft")
        self.assertNotIn("image_url",self.items[0]["metadata"])
        self.assertEqual([b["image_url"] for _,a,b in self.calls if a=="remove_image"],[target])
    def test_external_image_published_hide_only(self):
        target="https://tpb.vn/qa/poster.png"
        self.items[3]["metadata"]["image_url"]=target
        self.login();self.tab("posts");self.select("4")
        self.page.get_by_role("button",name="Xóa ảnh đính kèm",exact=True).click()
        expect(self.page.locator("#detail").get_by_role("button",name="Xóa ảnh đính kèm",exact=True)).to_have_count(0)
        self.assertEqual(self.items[3]["status"],"published")
        self.assertEqual(self.items[3]["metadata"]["image_url"],target)
        self.assertEqual(len(self.items[3]["metadata"]["hidden_internal_images"]),1)
    def test_director_v4_owner_entry_and_structured_request(self):
        self.live_test=True;self.login()
        expect(self.page.locator("#tab-director")).to_be_visible()
        self.page.get_by_role("button",name="Giao nhiệm vụ AI",exact=True).click()
        expect(self.page.get_by_role("heading",name="AI DIRECTOR V4.0")).to_be_visible()
        self.page.get_by_label("Yêu cầu AI Director V4").fill("Nghiên cứu xu hướng, nội dung, poster và tăng tương tác trong 7 ngày")
        self.page.get_by_role("button",name="Phân tích & phân công").click()
        expect(self.page.get_by_text("Phân công đề xuất:",exact=False)).to_be_visible()
        self.assertFalse(any(fn=="fanpage-director-v4" for fn,_,_ in self.calls))
        self.page.get_by_role("button",name="Giao nhiệm vụ nội bộ").click()
        expect(self.page.get_by_text("Chờ Owner rà soát",exact=True)).to_be_visible()
        payloads=[b for fn,a,b in self.calls if fn=="fanpage-director-v4" and a=="prepare"]
        self.assertEqual(len(payloads),1)
        self.assertEqual(set(payloads[0]),{"action","id","confirm","brief"})
        self.assertEqual(set(payloads[0]["brief"]),{"goals","startDate","days","product"})
        self.assertEqual(payloads[0]["brief"]["days"],7)
        expect(self.page.get_by_role("button",name="Mở nháp",exact=False)).to_have_count(0)
        self.page.get_by_role("button",name="Xác nhận nội bộ",exact=True).click()
        expect(self.page.get_by_text("Đã xác nhận nội bộ",exact=True)).to_be_visible()
        self.page.get_by_role("button",name="Mở nháp",exact=False).click()
        expect(self.page.locator("#new-draft-title")).to_have_value("Synthetic planning topic")
        expect(self.page.locator("#new-draft-body")).to_have_value("Synthetic draft caption")
        expect(self.page.locator("#new-draft-image-required")).to_be_checked()
        self.assertFalse(any(action=="create_draft" for _,action,_ in self.calls))
        self.tab("ai")
        expect(self.page.get_by_role("button",name="Giao nhiệm vụ",exact=True)).to_be_visible()
        expect(self.page.get_by_label("Yêu cầu AI Director",exact=True)).to_have_count(0)
    def test_director_v4_editor_cannot_enter(self):
        self.role="editor";self.login()
        expect(self.page.locator("#tab-director")).to_have_count(0)
        self.assertFalse(any(fn=="fanpage-director-v4" for fn,_,_ in self.calls))
    def test_owner_manual_review_and_approve_without_typing(self):
        self.items[-1].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("review");self.select("5")
        btn=self.page.locator('[data-action="manual-approve"]')
        expect(btn).to_be_disabled()
        self.page.check("#manual-compliance-ack");expect(btn).to_be_enabled()
        btn.click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        calls=[b for _,a,b in self.calls if a in ["owner_manual_compliance","owner_review"]]
        self.assertEqual(len(calls),2)
        self.assertEqual(calls[1]["expected_updated_at"],"2026-12-16T00:01:00Z")
        self.assertTrue(calls[1]["acknowledge_override"])
        self.assertTrue(all(len(b["note"])>=10 for b in calls))
    def test_pass_one_click_no_note(self):
        self.items[0]["metadata"]={"compliance":{"overall":"PASS"}}
        self.login();self.tab("review");self.select("1")
        btn=self.page.locator('[data-action="approve"]')
        expect(btn).to_be_enabled();btn.click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        calls=[b for _,a,b in self.calls if a=="owner_review"]
        self.assertEqual(len(calls),1);self.assertEqual(calls[0]["note"],"")
    def test_approver_restrictions(self):
        self.role="approver";self.login();self.tab("review")
        expect(self.page.locator("#list .item")).to_have_count(3)
        self.select("1");approve=self.page.locator('[data-action="approve"]')
        expect(approve).to_be_disabled()
        self.page.check("#warning-ack");expect(approve).to_be_enabled()
        for id in ["2","5"]:
            self.select(id);expect(self.page.locator('[data-action="approve"]')).to_be_disabled()
        self.tab("settings");expect(self.page.locator("#reviewer-management")).to_have_count(0)
        self.assertFalse(any(a=="owner_permissions" or a=="owner_review" for _,a,_ in self.calls))
    def test_manage_reviewers(self):
        self.login();self.tab("settings")
        expect(self.page.locator("#owner-override-status")).to_have_text("Owner: có thể kiểm tra thủ công, duyệt WARNING khi xác nhận; ghi chú không bắt buộc. Bài FAIL vẫn bị chặn.")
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
        expect(self.page.locator('#list [data-id="'+NEW_ID+'"]')).to_be_visible()
        self.assertTrue(any(a=="create_draft" and b.get("image_required") is True for _,a,b in self.calls))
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
        expect(self.page.locator('#list [data-id="'+NEW_ID+'"]')).to_be_visible()
        saved=[b for _,a,b in self.calls if a=="create_draft"]
        self.assertEqual(len(saved),1);self.assertEqual(saved[0]["source_type"],"ai_generated");self.assertTrue(saved[0]["image_required"])
        self.assertEqual(saved[0]["source_notes"],draft["source_notes"])
        self.assertFalse(any(a in ["publish","review_content","generate","research","submit_content"] for _,a,_ in self.calls))
        self.tab("settings");expect(self.page.locator("#owner-self-approval")).to_contain_text("Được backend cấp quyền")
    def test_production_skill_read_verified(self):
        self.live_test=True;self.login();self.tab("ai")
        expect(self.page.locator("#marketing-skill-status")).to_contain_text("SHA-256 khớp")
        self.page.fill("#hybrid-brief","QR synthetic")
        expect(self.page.locator("#hybrid-prompt")).to_have_value(__import__("re").compile("Synthetic SKILL.md[\\s\\S]*Synthetic references/meta-qa-checklist.md[\\s\\S]*Synthetic README.md[\\s\\S]*QR synthetic"))
        self.assertEqual(sum(a=="skill_read" for _,a,_ in self.calls),1)
    def test_hybrid_analyst_readonly(self):
        self.role="analyst";self.login();self.tab("ai")
        expect(self.page.locator("#hybrid-transfer")).to_have_count(0)
        self.tab("settings");expect(self.page.locator("#owner-self-approval")).to_contain_text("Không được backend cấp quyền")
    def test_lifecycle_confirmation_and_fail_closed(self):
        self.items.append({"id":"6","title":"Bảo duyệt 100% QA","body":"Synthetic content","status":"approved","metadata":{"compliance":{"overall":"FAIL"}},"media_assets":[{"type":"image","label":"QA"}],"tags":["qa"],"scheduled_at":"2027-01-01T12:30:00Z","approved_at":"2026-12-01T00:00:00Z","updated_at":"2026-12-01T00:00:00Z"})
        self.login();self.tab("review")
        self.page.get_by_role("button",name="Đã duyệt",exact=True).first.click()
        self.select("6")
        expect(self.page.locator("#post-policy-risk")).to_contain_text("Cam kết cấp tín dụng")
        self.page.locator('[data-lifecycle="cancel_schedule"]').click()
        self.page.click("#lifecycle-confirm")
        expect(self.page.locator("#lifecycle-status")).to_contain_text("Nhập lý do")
        self.assertFalse(any(a=="cancel_schedule" for _,a,_ in self.calls))
        self.page.fill("#lifecycle-reason","QA hủy lịch")
        self.meta_block=True;self.page.click("#lifecycle-confirm")
        expect(self.page.locator("#lifecycle-status")).to_contain_text("Chưa xác minh")
        self.assertIsNotNone(self.items[-1]["scheduled_at"])
        self.meta_block=False;self.page.click("#lifecycle-confirm")
        expect(self.page.locator('[data-lifecycle="cancel_schedule"]')).to_be_disabled()
        self.assertEqual(self.items[-1]["status"],"approved");self.assertIsNotNone(self.items[-1]["approved_at"])
        self.page.locator('[data-lifecycle="archive_post"]').click();self.page.fill("#lifecycle-reason","QA lưu trữ");self.page.click("#lifecycle-confirm")
        expect(self.page.locator('#list [data-id="6"]')).to_have_count(0)
        self.page.get_by_role("button",name="Lưu trữ",exact=True).first.click()
        self.select("6");self.page.locator('[data-lifecycle="restore_post"]').click();self.page.fill("#lifecycle-reason","QA khôi phục");self.page.click("#lifecycle-confirm")
        expect(self.page.locator('#list [data-id="6"]')).to_have_count(0)
        self.assertEqual(self.items[-1]["status"],"draft");self.assertEqual(self.items[-1]["body"],"Synthetic content");self.assertEqual(len(self.items[-1]["media_assets"]),1)
    def test_care_stable_position_and_lazy_requests(self):
        self.live_test=True;self.login();self.tab("care")
        expect(self.page.locator("#care-status")).to_contain_text("Messenger BẬT")
        self.assertEqual(self.page.locator(".tabs .tab").nth(2).get_attribute("data-view"),"care")
        expect(self.page.locator("#care-operations-link")).to_be_visible()
        self.assertTrue(self.page.locator("#view-care").evaluate("e=>e.firstElementChild.id==='care-heading' && e.lastElementChild.id==='live-publish-v45'"))
        self.assertEqual(sum(url=="fanpage-care-v1-prod-status" and action=="status" for url,action,_ in self.calls),1)
        self.assertFalse(any(a in ("knowledge_list","care_history") for _,a,_ in self.calls))
        for width in (320,390,430,768):
            self.page.set_viewport_size({"width":width,"height":844})
            self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"),width+1)
        self.page.locator("#automation-control details summary").click()
        expect(self.page.locator("#auto-test-messenger")).to_be_visible()
    def test_live_care_displays_effective_state(self):
        self.live_test=True;self.login();self.tab("care")
        expect(self.page.locator("#care-status")).to_contain_text("Messenger BẬT")
        expect(self.page.locator("#care-status")).to_contain_text("Bình luận TẮT")
        expect(self.page.locator("#auto-status")).to_contain_text("Messenger BẬT")
        expect(self.page.locator("#care-summary")).to_contain_text("Meta xác nhận gửi")
    def test_care_knowledge_and_synthetic_only(self):
        self.login();self.tab("care")
        expect(self.page.locator("#care-status")).to_contain_text("Tự trả lời: TẮT")
        expect(self.page.locator("#care-summary")).to_contain_text("pages_messaging")
        self.page.fill("#care-question","QR là gì?");self.page.fill("#care-answer","Câu trả lời QA")
        self.page.fill("#care-source","https://tpb.vn/");self.page.fill("#care-from","2026-12-01");self.page.fill("#care-until","2027-01-01")
        self.page.check("#care-public-confirm");self.page.click("#care-knowledge-add")
        expect(self.page.locator("#care-knowledge-list")).to_contain_text("QR là gì?")
        self.page.fill("#care-test-text","Tôi muốn vay vốn");self.page.click("#care-run")
        expect(self.page.locator("#care-test-result")).to_contain_text("Chưa gửi cho khách hàng")
        self.assertTrue(any(a=="care_test" and b.get("synthetic") for _,a,b in self.calls))
        self.assertFalse(any(a in ["publish","send_message","reply_comment","generate"] for _,a,_ in self.calls))
    def test_care_hidden_non_owner(self):
        self.role="approver";self.login();expect(self.page.locator("#tab-care")).to_have_count(0)
    def test_original_batch_required_and_dedup(self):
        self.login();self.tab("content")
        self.page.get_by_role("button",name="+ Tạo bản nháp",exact=True).click()
        self.page.fill("#new-draft-title","Ảnh gốc QA");self.page.fill("#new-draft-body","Synthetic original media")
        self.page.get_by_role("button",name="Lưu nháp",exact=True).click()
        expect(self.page.locator('#list [data-id="'+NEW_ID+'"]')).to_be_visible()
        self.select(NEW_ID)
        expect(self.page.locator('[data-action="submit"]')).to_be_disabled()
        expect(self.page.locator("#media-batch-panel")).to_be_visible()
        self.page.locator("#media-batch-files").set_input_files([{"name":"99999999-2222-4333-8444-555555555555__wrong.png","mimeType":"image/png","buffer":PNG_A}])
        expect(self.page.locator("#media-batch-upload")).to_be_disabled()
        self.page.locator("#media-batch-files").set_input_files([{"name":NEW_ID+"__one.png","mimeType":"image/png","buffer":PNG_A},{"name":"two.png","mimeType":"image/png","buffer":PNG_B},{"name":"duplicate.png","mimeType":"image/png","buffer":PNG_A}])
        expect(self.page.locator("#media-batch-upload")).to_be_enabled()
        self.page.click("#media-batch-upload")
        expect(self.page.locator('#detail img[data-media-verified="true"]')).to_have_count(2,timeout=20000)
        expect(self.page.locator('[data-action="submit"]')).to_be_enabled()
        self.assertEqual(len(self.originals),2)
        self.assertEqual(sum(a=="upload_original" for _,a,_ in self.calls),4)
        self.assertEqual(set(self.originals.values()),{PNG_A,PNG_B})
        self.page.get_by_role("button",name="+ Tạo bản nháp",exact=True).click()
        self.page.fill("#new-draft-title","Ảnh gốc QA");self.page.fill("#new-draft-body","Synthetic original media")
        self.page.get_by_role("button",name="Lưu nháp",exact=True).click()
        expect(self.page.locator('#list [data-id="'+NEW_ID+'"]')).to_have_count(1)
        self.assertEqual(sum(i["id"]==NEW_ID for i in self.items),1)
        self.select(NEW_ID);self.page.locator('[data-action="submit"]').click()
        expect(self.page.locator('[data-action="approve"]')).to_be_visible(timeout=20000)
        self.assertEqual(next(i for i in self.items if i["id"]==NEW_ID)["status"],"pending_approval")
    def test_automation_switches_and_test_codes(self):
        self.login();self.tab("care")
        master=self.page.locator("#auto-master_enabled")
        expect(master).to_have_attribute("aria-pressed","false")
        self.page.click("#auto-test-messenger")
        expect(self.page.locator("#auto-test-box")).to_contain_text("Hãy bật AI")
        self.page.click("#auto-master_enabled")
        expect(master).to_have_attribute("aria-pressed","true")
        self.page.click("#auto-messenger_enabled")
        expect(self.page.locator("#auto-messenger_enabled")).to_have_attribute("aria-pressed","true")
        expect(self.page.locator("#auto-comment_enabled")).to_have_attribute("aria-pressed","false")
        self.page.click("#auto-test-messenger")
        expect(self.page.locator("#auto-test-code")).to_have_value("TPB-QA-"+"a"*32)
        self.page.click("#auto-master_enabled")
        expect(master).to_have_attribute("aria-pressed","false")
        expect(self.page.locator("#auto-test-code")).to_have_count(0)
        self.page.reload();expect(self.page.locator("#tab-care")).to_be_visible()
        self.tab("care");expect(master).to_have_attribute("aria-pressed","false")
        self.page.click("#auto-read-history");expect(self.page.locator("#auto-history")).to_contain_text("Lịch sử bật/tắt")
        self.page.click("#auto-diagnose");expect(self.page.locator("#auto-diagnostics")).to_contain_text("feed, messages")
        self.assertFalse(any(a in ["send_message","reply_comment","publish"] for _,a,_ in self.calls))
    def test_automation_admin_access(self):
        self.role="admin";self.login();self.tab("care")
        expect(self.page.locator("#automation-control")).to_be_visible()
        expect(self.page.locator("#care-knowledge-add")).to_have_count(0)
    def test_calendar_images_and_upload(self):
        from datetime import datetime,timezone
        now=datetime.now(timezone.utc).isoformat()
        self.items[2]["scheduled_at"]=now
        self.items.append({"id":NEW_ID,"title":"QA không ảnh","body":"Synthetic only","status":"draft","metadata":{"media_v39_required":True},"media_assets":[],"scheduled_at":now,"updated_at":now,"tags":[]})
        self.login();self.page.set_viewport_size({"width":390,"height":844});self.tab("calendar")
        self.page.locator('[data-open="3"]').click()
        expect(self.page.locator("#ed-images img")).to_be_visible()
        self.page.locator('[data-act="close"]').click()
        self.page.locator('[data-open="'+NEW_ID+'"]').click()
        expect(self.page.locator("#ed-images")).to_contain_text("Chưa có ảnh riêng tư hợp lệ")
        self.page.fill("#ed-title","QA sửa chưa lưu")
        self.page.locator("#ed-images").get_by_role("button",name="Thêm ảnh gốc",exact=True).click()
        self.page.locator("#ed-images #media-batch-files").set_input_files({"name":"qa.png","mimeType":"image/png","buffer":PNG_A})
        self.page.locator("#ed-images #media-batch-upload").click()
        expect(self.page.locator("#ed-images img[data-media-verified=true]")).to_be_visible(timeout=15000)
        expect(self.page.locator("#ed-title")).to_have_value("QA sửa chưa lưu")
        self.assertEqual(len(self.items[-1]["media_assets"]),1)
        self.assertFalse(any(a in ["publish","save_content","submit_content"] for _,a,_ in self.calls))
    def test_publishing_truthful_and_read_only(self):
        self.items.append({"id":"7","title":"QA approved","body":"Synthetic approved","status":"approved","metadata":{},"media_assets":[],"scheduled_at":"2027-01-01T12:30:00Z","updated_at":"2026-12-06T00:00:00Z","tags":[]})
        self.login();self.tab("review");self.page.get_by_role("button",name="Đã duyệt",exact=True).first.click();self.select("7")
        expect(self.page.locator("#publishing-v43")).to_contain_text("Đã duyệt ≠ đã hẹn giờ")
        self.page.get_by_role("button",name="Đối soát lịch Facebook",exact=True).click()
        expect(self.page.locator("#publishing-v43")).to_contain_text("Không tìm thấy bài cùng giờ")
        self.assertEqual(self.items[-1]["status"],"approved")
        self.assertFalse(any(a in ["publish","schedule","schedule_content","review_content","save_content"] for _,a,_ in self.calls))
    def test_publishing_preflight_no_live_send(self):
        self.items.append({"id":"8","title":"QA kiểm tra lịch","body":"Synthetic approved","status":"approved","metadata":{},"media_assets":[],"scheduled_at":"2027-01-01T12:30:00Z","updated_at":"2026-12-06T00:00:00Z","tags":[]})
        self.login();self.tab("review");self.page.get_by_role("button",name="Đã duyệt",exact=True).first.click();self.select("8")
        self.page.locator("#publish-preflight").click()
        expect(self.page.locator("#publish-preflight-status")).to_contain_text("Điều kiện kỹ thuật sơ bộ: ĐẠT")
        expect(self.page.locator("#publish-preflight-status")).to_contain_text("1/1")
        expect(self.page.locator("#publish-preflight-status")).to_contain_text("Chưa gửi bài hoặc hẹn giờ")
        self.assertEqual(self.items[-1]["status"],"approved")
        self.assertEqual(sum(a=="preflight" for _,a,_ in self.calls),1)
        self.assertFalse(any(a in ["publish","schedule","schedule_content","review_content","save_content"] for _,a,_ in self.calls))
    def test_publish_qa_lifecycle(self):
        self.login();self.tab("care")
        expect(self.page.locator("#publish-qa-v44")).to_contain_text("DỮ LIỆU GIẢ LẬP")
        self.page.locator("#qa-create").click()
        self.page.locator("#qa-approve-qa-1").click()
        expect(self.page.locator('[data-qa-id="qa-1"]')).to_contain_text("Đã hẹn giờ mô phỏng")
        self.page.locator("#qa-advance-qa-1").click()
        self.page.locator("#qa-sync-qa-1").click()
        expect(self.page.locator('[data-qa-id="qa-1"]')).to_contain_text("Đã đăng mô phỏng")
        self.page.locator("#qa-publish-scenario").select_option("lost_response")
        self.page.locator("#qa-create").click()
        self.page.locator("#qa-approve-qa-2").click()
        expect(self.page.locator('[data-qa-id="qa-2"]')).to_contain_text("Cần đối soát")
        expect(self.page.locator("#qa-approve-qa-2")).to_have_count(0)
        self.page.locator("#qa-sync-qa-2").click()
        self.page.locator("#qa-cancel-qa-2").click()
        expect(self.page.locator('[data-qa-id="qa-2"]')).to_contain_text("Đã hủy mô phỏng")
        self.assertEqual([j["attempts"] for j in self.qa_jobs],[1,1])
        self.assertFalse(any(a in ["publish","schedule","schedule_content","review_content","save_content"] for _,a,_ in self.calls))
    def test_live_owner_opt_in_queue_cancel(self):
        self.live_test=True;self.scheduler_mode="internal_v1"
        self.items[0].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("care")
        expect(self.page.locator("#live-publish-v45")).to_contain_text("Tự động xuất bản: TẮT")
        self.page.get_by_role("button",name="Bật đăng tự động",exact=True).click()
        expect(self.page.locator("#live-publish-v45")).to_contain_text("Tự động xuất bản: BẬT")
        self.tab("review");self.select("1");self.page.check("#warning-ack")
        expect(self.page.locator("#auto-queue-v45")).to_have_count(0)
        expect(self.page.locator('[data-action="approve"]')).to_have_text("Duyệt & đặt lịch")
        self.page.get_by_text("Ghi chú (không bắt buộc)",exact=True).click()
        self.page.fill("#review-note","Đã xác minh cảnh báo trong ca QA")
        self.page.locator('[data-action="approve"]').click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        self.tab("care")
        expect(self.page.locator("#live-publish-v45")).to_contain_text("Đã đặt lịch")
        self.page.get_by_role("button",name="Yêu cầu hủy",exact=True).click()
        expect(self.page.locator("#live-publish-v45")).to_contain_text("Đã hủy")
        expect(self.page.locator("#live-publish-v45")).to_have_count(1)
        self.assertEqual(sum(a=="approve_queue" for _,a,_ in self.calls),1)
        self.assertFalse(any(a in ["publish","schedule","schedule_content"] for _,a,_ in self.calls))
    def test_approved_unqueued_warning_and_explicit_recovery(self):
        self.live_test=True;self.live_enabled=True;self.scheduler_mode="internal_v1"
        self.items[0].update({"platform":"facebook","content_type":"post","status":"approved"})
        self.login();self.tab("care")
        panel=self.page.locator("#live-publish-v45")
        expect(panel).to_contain_text("Đã duyệt — chưa vào hàng đợi đăng")
        self.assertFalse(any(a=="queue_approved" for _,a,_ in self.calls))
        panel.get_by_role("button",name="Mở bài",exact=True).click()
        detail=self.page.locator("#live-publish-item")
        expect(detail).to_contain_text("Đã duyệt — chưa vào hàng đợi đăng")
        detail.get_by_role("button",name="Đặt lịch",exact=True).click()
        expect(detail).to_contain_text("Đã đặt lịch")
        expect(detail.get_by_role("button",name="Đặt lịch",exact=True)).to_have_count(0)
        expect(detail.get_by_text("Gửi qua Meta App cũ",exact=False)).to_have_count(0)
        self.assertEqual(sum(a=="queue_approved" for _,a,_ in self.calls),1)
        self.assertEqual(len(self.live_jobs),1)
        self.assertTrue(all(b.get("expected_scheduler_mode")=="internal_v1" and b.get("confirm") is True for _,a,b in self.calls if a=="queue_approved"))
        self.assertFalse(any(a in ("publish","schedule","schedule_content","claim_metricool_handoff") for _,a,_ in self.calls))
    def test_approve_only_is_explicit_and_warned(self):
        self.live_test=True;self.live_enabled=True
        self.items[0].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("review");self.select("1");self.page.check("#warning-ack")
        expect(self.page.locator("#auto-queue-v45")).to_have_count(0)
        self.page.get_by_text("Ghi chú (không bắt buộc)",exact=True).click()
        self.page.fill("#review-note","Đã xác minh cảnh báo trong ca QA")
        expect(self.page.locator('[data-action="approve"]')).not_to_have_text("Duyệt & đặt lịch")
        self.page.locator('[data-action="approve"]').click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        self.tab("care")
        expect(self.page.locator("#live-publish-v45")).to_contain_text("Luồng chuyển lịch cũ đã ngừng")
        self.assertFalse(any(a in ("approve_queue","queue_approved","set_enabled","claim_metricool_handoff","schedule_content") for _,a,_ in self.calls))
        expect(self.page.get_by_role("button",name="Bật đăng tự động",exact=True)).to_have_count(0)
    def test_internal_scheduler_approval_requires_confirm_and_mode(self):
        self.live_test=True;self.live_enabled=True;self.scheduler_mode="internal_v1"
        self.items[0].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("review");self.select("1");self.page.check("#warning-ack")
        self.page.get_by_text("Ghi chú (không bắt buộc)",exact=True).click()
        self.page.fill("#review-note","Đã xác minh cảnh báo trong ca QA")
        expect(self.page.locator("#auto-queue-v45")).to_have_count(0)
        expect(self.page.locator('[data-action="approve"]')).to_have_text("Duyệt & đặt lịch")
        self.assertFalse(any(a=="approve_queue" for _,a,_ in self.calls))
        self.page.locator('[data-action="approve"]').click()
        expect(self.page.locator("#list .item")).to_have_count(2)
        payloads=[b for _,a,b in self.calls if a=="approve_queue"]
        self.assertEqual(len(payloads),1)
        self.assertEqual(payloads[0]["expected_scheduler_mode"],"internal_v1")
        self.assertTrue(payloads[0]["confirm"])
        self.tab("care");expect(self.page.locator("#live-publish-v45")).to_contain_text("Đã đặt lịch")
        self.assertFalse(any(a in ("publish","schedule","schedule_content","claim_metricool_handoff") for _,a,_ in self.calls))
    def test_scheduler_change_after_confirmation_blocks_queue(self):
        self.live_test=True;self.live_enabled=True;self.scheduler_mode="internal_v1"
        self.items[0].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("review");self.select("1");self.page.check("#warning-ack")
        self.page.get_by_text("Ghi chú (không bắt buộc)",exact=True).click()
        self.page.fill("#review-note","Đã xác minh cảnh báo trong ca QA")
        self.scheduler_mode=None
        self.page.locator('[data-action="approve"]').click()
        expect(self.page.get_by_text("Phiên bản Scheduler chưa xác minh hoặc đã thay đổi.",exact=False)).to_be_visible()
        self.assertFalse(any(a=="approve_queue" for _,a,_ in self.calls))
        self.assertEqual(self.items[0]["status"],"pending_approval")
    def test_unknown_scheduler_does_not_offer_queue(self):
        self.live_test=True;self.live_enabled=True;self.scheduler_mode="future_unknown"
        self.items[0].update({"platform":"facebook","content_type":"post"})
        self.login();self.tab("review");self.select("1")
        expect(self.page.locator("#auto-queue-v45")).to_have_count(0)
        expect(self.page.locator('[data-action="approve"]')).not_to_have_text("Duyệt & đặt lịch")
        self.tab("care")
        expect(self.page.get_by_text("Chưa xác minh Scheduler nội bộ. Luồng chuyển lịch cũ đã ngừng; không gửi bài.",exact=True)).to_be_visible()
        self.assertFalse(any(a in ("approve_queue","queue_approved","set_enabled") for _,a,_ in self.calls))
    def test_v51_production_ui_optional_nulls_and_compact_overview(self):
        self.live_test=True
        self.items[2]["metadata"].update({"objective":"null","audience":None,"message":"undefined","cta":"0","pillar":"QR"})
        self.items[2]["source_notes"]=" null "
        self.items[2]["body"]="Nội dung bài có từ null, không được thay đổi."
        self.login()
        dash=self.page.locator("#view-dashboard")
        hero=dash.locator(".workspace-hero")
        expect(dash.locator(".workspace-heading .hint")).to_have_count(0)
        expect(dash.get_by_role("button",name="Mở Content Studio",exact=True)).to_have_count(1)
        expect(hero.get_by_text("Điều phối nội dung hôm nay",exact=True)).to_be_visible()
        expect(hero.get_by_role("button",name="Xem lịch")).to_be_visible()
        expect(dash.locator(".workspace-metric")).to_have_count(4)
        for width in [320,390,430,768,1440]:
            self.page.set_viewport_size({"width":width,"height":844})
            g=dash.evaluate("""d=>{const a=d.querySelector('.workspace-heading').getBoundingClientRect(),b=d.querySelector('.workspace-hero').getBoundingClientRect();return {gap:b.top-a.bottom,overflow:d.scrollWidth>d.clientWidth+1}}""")
            self.assertGreaterEqual(g["gap"],0,(width,g))
            self.assertLessEqual(g["gap"],16,(width,g))
            self.assertFalse(g["overflow"],(width,g))
        self.page.set_viewport_size({"width":390,"height":844})
        hero.get_by_role("button",name="Mở Content Studio",exact=True).click()
        self.select("3")
        detail=self.page.locator("#detail")
        detail.locator(".editorial-info > summary").click()
        expect(detail.locator(".facts")).not_to_contain_text("null")
        expect(detail.locator(".facts")).not_to_contain_text("undefined")
        expect(detail.locator(".facts")).not_to_contain_text("Mục tiêu")
        expect(detail.locator(".facts")).not_to_contain_text("Đối tượng")
        expect(detail.locator(".facts")).to_contain_text("QR")
        expect(detail.locator(".facts")).to_contain_text("0")
        expect(detail.locator(".body")).to_have_text(self.items[2]["body"])
        expect(detail.locator(".v51-fold:not(.editorial-info):not(.policy-guide):not(.media-guide)")).to_have_count(0)
        self.assertFalse(any(a in ["save_content","submit_content","review_content","approve_queue","schedule","publish"] for _,a,_ in self.calls))
    def test_local_pwa_shell_reopens_offline(self):
        context=self.browser.new_context(
            viewport={"width":390,"height":844},
            service_workers="allow",
        )
        try:
            context.route("**/*",lambda route: route.continue_() if route.request.url.startswith(BASE) else route.abort())
            page=context.new_page()
            page.goto(BASE)
            expect(page.locator("#email")).to_be_visible()
            page.wait_for_function("() => Boolean(navigator.serviceWorker.controller)")
            cached=page.evaluate("""async () => {
                const names=await caches.keys();
                const shell=names.find(name=>name.startsWith("fm-shell-"));
                if(!shell)return false;
                const cache=await caches.open(shell);
                return (await Promise.all([
                    "index.html","app.js","metricool-handoff.js","manifest.webmanifest"
                ].map(file=>cache.match(file)))).every(Boolean);
            }""")
            self.assertTrue(cached)
            context.set_offline(True)
            page.reload(wait_until="load")
            expect(page.locator("#email")).to_be_visible()
            self.assertTrue(page.evaluate("Boolean(navigator.serviceWorker.controller)"))
        finally:
            context.close()
if __name__=="__main__":unittest.main(verbosity=2)
