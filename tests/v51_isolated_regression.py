"""V5.1 isolated browser QA. All authenticated requests are intercepted; no live writes."""
import json,hashlib,unittest
from datetime import datetime,timedelta,timezone
from playwright.sync_api import sync_playwright,expect
BASE="http://127.0.0.1:4173/"
PREVIEW="https://deploy-preview-4--tpbank-ai-fanpage-manager.netlify.app/"
SB="https://dxoxpgudpuespexthacv.supabase.co/"
IDS=["11111111-2222-4333-8444-555555555551","11111111-2222-4333-8444-555555555552","11111111-2222-4333-8444-555555555553"]
def iso(days):return (datetime.now(timezone.utc)+timedelta(days=days)).isoformat().replace("+00:00","Z")
class V51(unittest.TestCase):
 def setUp(self):
  self.p=sync_playwright().start();self.browser=self.p.chromium.launch();self.context=self.browser.new_context(viewport={"width":390,"height":844},service_workers="block")
  self.page=self.context.new_page();self.errors=[];self.calls=[];self.docs=[]
  self.items=[{"id":i,"title":title,"body":"Nội dung kiểm thử","status":"draft","scheduled_at":date,"created_at":iso(-2),"updated_at":iso(-1),"source_notes":"Nguồn QA tổng hợp","media_assets":[],"metadata":{"requires_compliance_check":True},"tags":[]} for i,title,date in zip(IDS,["QA chưa lịch","QA ngày mai","QA quá hạn"],[None,iso(1),iso(-1)])]
  self.page.on("pageerror",lambda e:self.errors.append(str(e)));self.page.on("dialog",lambda d:d.accept());self.context.route("**/*",self.route)
 def route(self,r):
  url=r.request.url
  if url.startswith(BASE):return r.continue_()
  if url.startswith(PREVIEW):return r.fulfill(response=r.fetch(url=BASE+url[len(PREVIEW):]))
  if not url.startswith(SB):return r.abort()
  headers={"Access-Control-Allow-Origin":PREVIEW.rstrip("/"),"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"}
  def ok(d,status=200):return r.fulfill(status=status,headers=headers,content_type="application/json",body=json.dumps(d))
  if r.request.method=="OPTIONS":return r.fulfill(status=204,headers=headers,body="")
  if "/auth/v1/token" in url:return ok({"access_token":"synthetic","refresh_token":"synthetic","expires_in":3600,"user":{"email":"qa@example.invalid"}})
  if "/auth/v1/" in url:return ok({})
  self.assertTrue(url.endswith("/functions/v1/fanpage-v51-sandbox"),url)
  b=json.loads(r.request.post_data or "{}");a=b.get("action");self.calls.append(b)
  self.assertIn("scope",b)
  if a=="me":return ok({"user":{"email":"qa@example.invalid"},"member":{"role":"owner","display_name":"QA synthetic","is_active":True},"permissions":{"self_approve":False},"api_version":"isolated QA"})
  if a=="owner_permissions":return ok({"owner_override":False,"manage_reviewers":False})
  if a=="dashboard":return ok({"counts":{"pending_approval":0,"drafts":len(self.items),"approved":0,"published":0}})
  if a=="list_content":return ok({"items":[x for x in self.items if not b.get("status") or x["status"]==b["status"]]})
  if a=="save_content":
   item=next(x for x in self.items if x["id"]==b["id"])
   self.assertEqual(b["expected_updated_at"],item["updated_at"])
   item.update({"title":b["title"],"body":b["body"],"status":"draft","updated_at":iso(0)})
   return ok({"item":item})

  if a=="skill_read":return ok({"version":"1.2","files":[]})
  if a=="ai_free_activate":
   self.assertEqual({k for k,v in b.items() if v is True},{"confirm_free","confirm_retention","confirm_key","confirm_no_upgrade"});return ok({"status":"ACTIVATED","called":False,"expires_at":iso(0)})
  if a=="ai_free_pause":return ok({"status":"PAUSED","called":False})
  if a=="create_draft" and b.get("title","").startswith("[QA PREVIEW]"):
   self.assertFalse(b["image_required"]);return ok({"item":{"id":IDS[0],"updated_at":iso(0)},"duplicate":False})
  if a=="ai_readiness":return ok({"shared":True,"ready":False,"cap_vnd":150000,"spent_vnd":0,"reserved_vnd":5000,"remaining_vnd":145000,"reasons":["provider_unapproved"],"provider":"groq","model":"openai/gpt-oss-20b"})
  if a in ("ai_marketing_review","ai_kb_answer"):
   self.assertTrue(b["confirm_public"]);return ok({"status":"BLOCKED","reasons":["provider_unapproved"],"called":False})
  if a=="kb_list":return ok({"items":self.docs})
  if a=="kb_upload":
   self.assertTrue(b["confirm_authorized"]);self.assertEqual(hashlib.sha256(b["content"].encode()).hexdigest(),b["sha256"]);self.assertEqual(b["classification"],"public")
   doc={k:b[k] for k in ["name","source","classification","sha256","valid_from","valid_until","product_group"]};doc.update({"id":IDS[0],"version":1,"active":False,"approved":False,"archived":False,"description":"","updated_at":iso(0)})
   self.docs.append(doc);return ok({"item":doc})
  if a=="kb_query":return ok({"status":"handoff","hits":[]})
  return ok({"error":"Isolated operation blocked"},403)
 def login(self):
  self.page.goto(PREVIEW);self.page.fill("#email","qa@example.invalid");self.page.fill("#password","synthetic");self.page.click("button[type=submit]")
  expect(self.page.locator("#view-dashboard h2").first).to_have_text("Tổng quan")
 def tab(self,t):self.page.locator("#tab-"+t).evaluate("(b)=>b.click()")
 def tearDown(self):
  try:self.assertEqual(self.errors,[])
  finally:self.browser.close();self.p.stop()
 def test_dashboard_removes_only_duplicate_intro_and_action(self):
  self.login();dash=self.page.locator("#view-dashboard")
  hero=dash.locator(".workspace-hero");head=dash.locator(".workspace-heading")
  expect(hero).to_be_visible()
  expect(head.locator("h2")).to_have_text("Tổng quan")
  expect(head.get_by_text("KHÔNG GIAN BIÊN TẬP",exact=True)).to_be_visible()
  expect(head.locator(".hint")).to_have_count(0)
  expect(head.get_by_role("button")).to_have_count(0)
  expect(hero.get_by_text("Điều phối nội dung hôm nay",exact=True)).to_be_visible()
  expect(dash.get_by_role("button",name="Mở Content Studio",exact=True)).to_have_count(1)
  expect(hero.get_by_role("button",name="Xem lịch",exact=True)).to_be_visible()
  expect(dash.locator(".workspace-metric")).to_have_count(4)
  expect(dash.get_by_text("Cần xử lý",exact=True)).to_be_visible()
  expect(dash.get_by_text("Lịch dự kiến",exact=True)).to_be_visible()
  for width in [320,390,430,768,1280]:
   self.page.set_viewport_size({"width":width,"height":844})
   geometry=dash.evaluate("""d=>{const a=d.querySelector('.workspace-heading'),b=d.querySelector('.workspace-hero'),x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return {gap:y.top-x.bottom,overflow:d.scrollWidth>d.clientWidth+1};}""")
   self.assertGreaterEqual(geometry["gap"],0,(width,geometry))
   self.assertLessEqual(geometry["gap"],16,(width,geometry))
   self.assertFalse(geometry["overflow"],(width,geometry))
  self.page.set_viewport_size({"width":390,"height":844})
  hero.get_by_role("button",name="Mở Content Studio",exact=True).click()
  expect(self.page.locator("#tab-content")).to_have_attribute("aria-selected","true")
  self.tab("dashboard")
  expect(hero).to_be_visible()
  hero.get_by_role("button",name="Xem lịch",exact=True).click()
  expect(self.page.locator("#tab-calendar")).to_have_attribute("aria-selected","true")
 def test_compact_header_hides_sync_status_without_disabling_updates(self):
  self.login()
  bar=self.page.locator(".v51-topbar")
  sync=bar.locator("#v51-sync-state")
  expect(sync).to_be_hidden()
  expect(sync).to_have_attribute("aria-hidden","true")
  for width in [320,390,430,768,1280]:
   self.page.set_viewport_size({"width":width,"height":844})
   result=bar.evaluate("""h=>{
    const b=h.getBoundingClientRect(),brand=h.querySelector('.brand-lockup').getBoundingClientRect(),logout=[...h.querySelectorAll('button')].find(x=>x.textContent==='Đăng xuất').getBoundingClientRect();
    return {inside:brand.left>=b.left&&logout.right<=b.right+1,overlap:brand.right>logout.left&&brand.bottom>logout.top&&brand.top<logout.bottom,overflow:h.scrollWidth>h.clientWidth+1,logoutHeight:logout.height};
   }""")
   self.assertTrue(result["inside"],(width,result))
   self.assertFalse(result["overlap"],(width,result))
   self.assertFalse(result["overflow"],(width,result))
   self.assertGreaterEqual(result["logoutHeight"],44)
  self.tab("relaunch")
  self.items[0]["scheduled_at"]=iso(3);self.items[0]["updated_at"]=iso(0)
  self.page.evaluate("(()=>{const c=new BroadcastChannel('v51-isolated-changes');c.postMessage('refresh');setTimeout(()=>c.close(),100)})()")
  expect(self.page.locator("#v51-actual-plan")).to_contain_text("QA chưa lịch",timeout=16000)
  expect(sync).to_be_hidden()
 def test_draft_order_sources_and_live_risk(self):
  self.login();self.tab("content");expect(self.page.locator("#list .item")).to_have_count(3)
  self.assertEqual(self.page.locator("#list .item").evaluate_all("(els)=>els.map(e=>e.dataset.id)"),[IDS[2],IDS[1],IDS[0]])
  self.page.locator('[data-id="'+IDS[1]+'"]').click()
  s=self.page.locator("#detail details").filter(has=self.page.locator("summary",has_text="Nguồn xác minh")).first
  expect(s).to_be_visible();self.assertIsNone(s.get_attribute("open"));s.locator("summary").click();expect(s).to_have_attribute("open","")
  self.page.locator('[data-action="edit-draft"]').click()
  self.page.fill("#draft-title","Bảo duyệt 100%")
  expect(self.page.locator("#detail .v51-risk .alert-error")).to_have_count(1)
  self.page.fill("#draft-title","An toàn giao dịch");self.page.fill("#draft-body","Không gửi OTP cho bất kỳ ai.")
  expect(self.page.locator("#detail .v51-risk")).to_contain_text("Ngữ cảnh cảnh báo")
  expect(self.page.locator("#detail .v51-risk .alert-error")).to_have_count(0)
 def test_plan_from_schedule_and_sync(self):
  self.login();self.tab("relaunch")
  expect(self.page.locator("#v51-actual-plan")).to_contain_text("QA ngày mai")
  expect(self.page.locator("#v51-actual-plan")).not_to_contain_text("QA quá hạn")
  self.items[0]["scheduled_at"]=iso(3);self.items[0]["updated_at"]=iso(0)
  self.page.evaluate("(()=>{const c=new BroadcastChannel('v51-isolated-changes');c.postMessage('refresh');setTimeout(()=>c.close(),100)})()")
  expect(self.page.locator("#v51-actual-plan")).to_contain_text("QA chưa lịch",timeout=16000)
 def test_skill_fail_closed_and_meta_isolation(self):
  self.login();self.tab("ai")
  expect(self.page.locator("#v51-skill-status")).to_contain_text("Không nạp được Skill chính thức")
  expect(self.page.get_by_role("button",name="Sao chép prompt",exact=True)).to_be_disabled()
  expect(self.page.locator("#hybrid-prompt")).to_have_value("")
  self.tab("facebook");expect(self.page.locator("#view-facebook")).to_contain_text("không kết nối Meta thật")
  self.tab("care");expect(self.page.locator("#view-care")).to_contain_text("không thay đổi công tắc trả lời tự động")
  self.assertFalse(any(b["scope"] in ("meta-connect","fanpage-care-control-v40","fanpage-publish-live-v45") for b in self.calls))
 def test_kb_import_and_retrieval(self):
  self.login();self.tab("ai");root=self.page.locator("#v51-kb-server");expect(root).to_be_visible()
  root.get_by_label("Nguồn tài liệu",exact=True).fill("https://tpb.vn/")
  root.get_by_label("Nhóm sản phẩm",exact=True).fill("QR")
  root.get_by_label("Có hiệu lực từ",exact=True).fill((datetime.now(timezone.utc)-timedelta(days=2)).date().isoformat())
  root.get_by_label("Hết hiệu lực",exact=True).fill((datetime.now(timezone.utc)+timedelta(days=10)).date().isoformat())
  root.get_by_label("Chọn tệp TXT hoặc CSV, Word DOCX, Excel XLSX hoặc PDF").set_input_files({"name":"qa.txt","mimeType":"text/plain","buffer":"Nội dung QA".encode()})
  root.locator("#kb-v51-consent").check()
  root.get_by_label("Phân loại tài liệu").select_option("restricted")
  root.get_by_role("button",name="Tải tài liệu vào kho Preview").click()
  self.assertFalse(any(b["action"]=="kb_upload" for b in self.calls))
  root.get_by_label("Phân loại tài liệu").select_option("public")
  root.get_by_role("button",name="Tải tài liệu vào kho Preview").click()
  expect(root).to_contain_text("qa.txt · V1")
  root.get_by_label("Câu hỏi thử nghiệm").fill("QR là gì")
  root.get_by_role("button",name="Tra cứu thử").click();expect(root).to_contain_text("Không đủ căn cứ")
 def test_json_picker_validation(self):
  self.login();self.tab("media");picker=self.page.locator("#media-chatgpt-bundle")
  expect(picker).to_be_visible();self.assertIsNone(picker.get_attribute("accept"))
  picker.set_input_files({"name":"invalid.json","mimeType":"application/json","buffer":b'{"version":1}'})
  expect(self.page.locator("#media-batch-hint")).to_contain_text("version=39")
  self.assertFalse(any(b["action"]=="upload_original" for b in self.calls))

 def test_office_local_extraction_and_rejects(self):
  import io,zipfile
  self.login();self.tab("ai");root=self.page.locator("#v51-kb-server")
  def makezip(parts):
   out=io.BytesIO()
   with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml",'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
    for name,body in parts.items():z.writestr(name,body)
   return out.getvalue()
  W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  S='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  P='http://schemas.openxmlformats.org/package/2006/relationships'
  word=makezip({"word/document.xml":f'<w:document xmlns:w="{W}"><w:body><w:p><w:r><w:t>Thanh toán QR Việt Nam</w:t></w:r></w:p></w:body></w:document>'})
  excel=makezip({"xl/workbook.xml":f'<workbook xmlns="{S}" xmlns:r="{R}"><sheets><sheet name="Bảng phí" r:id="rId1"/></sheets></workbook>',"xl/_rels/workbook.xml.rels":f'<Relationships xmlns="{P}"><Relationship Id="rId1" Type="{R}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',"xl/worksheets/sheet1.xml":f'<worksheet xmlns="{S}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Phí thử nghiệm</t></is></c><c r="B1"><f>2+3</f><v>5</v></c></row></sheetData></worksheet>'})
  def extract(data,name):
   return self.page.evaluate("""async ({data,name})=>{const {extractKbText}=await import('/v51-kb-extract.js');return await extractKbText(new File([new Uint8Array(data)],name));}""",{"data":list(data),"name":name})
  self.assertEqual(extract(word,"qa.docx"),"Thanh toán QR Việt Nam")
  result=extract(excel,"qa.xlsx")
  self.assertIn("[Sheet: Bảng phí]",result);self.assertIn("A1: Phí thử nghiệm",result);self.assertIn("[Giá trị lưu sẵn của công thức] 5",result)
  with self.assertRaises(Exception):extract(makezip({"word/document.xml":'<x/>',"../malicious":"abc"}),"bad.docx")
  with self.assertRaises(Exception):extract(makezip({"word/document.xml":'<x/>',"word/vbaProject.bin":"abc"}),"bad.docx")
  with self.assertRaises(Exception):extract(makezip({"word/document.xml":'<!DOCTYPE x [<!ENTITY test "hello">]><x>&test;</x>'}),"bad.docx")
  with self.assertRaises(Exception):extract(b"not OOXML","bad.xlsx")
  with self.assertRaises(Exception):extract(b"scan","bad.pdf")
  root.get_by_label("Nguồn tài liệu",exact=True).fill("https://tpb.vn/")
  root.get_by_label("Nhóm sản phẩm",exact=True).fill("QR")
  root.get_by_label("Có hiệu lực từ",exact=True).fill((datetime.now(timezone.utc)-timedelta(days=2)).date().isoformat())
  root.get_by_label("Hết hiệu lực",exact=True).fill((datetime.now(timezone.utc)+timedelta(days=10)).date().isoformat())
  root.get_by_label("Phân loại tài liệu").select_option("public")
  root.locator("#kb-v51-consent").check()
  root.get_by_label("Chọn tệp TXT hoặc CSV, Word DOCX, Excel XLSX hoặc PDF").set_input_files({"name":"qa.docx","mimeType":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","buffer":word})
  root.get_by_role("button",name="Tải tài liệu vào kho Preview").click()
  expect(root).to_contain_text("qa.docx · V1")
  upload=next(b for b in self.calls if b["action"]=="kb_upload")
  self.assertEqual(upload["content"],"Thanh toán QR Việt Nam");self.assertNotIn("base64",upload)


 def test_shared_budget_and_explicit_ai_consent(self):
  self.login();self.tab("ai")
  root=self.page.locator("#v51-shared-ai")
  expect(root).to_contain_text("150.000");expect(root).to_contain_text("145.000");expect(root).to_contain_text("Đang chặn API")
  kb=self.page.locator("#v51-kb-server")
  kb.get_by_label("Câu hỏi thử nghiệm").fill("QR là gì")
  btn=kb.get_by_role("button",name="Soạn câu trả lời thử bằng AI")
  expect(btn).to_be_disabled()
  kb.locator("#kb-v51-ai-public").check()
  kb.get_by_label("Phạm vi truy xuất").select_option("staff")
  expect(btn).to_be_disabled()
  self.assertFalse(any(b["action"]=="ai_kb_answer" for b in self.calls))
  kb.get_by_label("Phạm vi truy xuất").select_option("public")
  kb.locator("#kb-v51-ai-public").check();btn.click()
  expect(kb).to_contain_text("Không gọi AI")
  self.assertEqual(sum(b["action"]=="ai_kb_answer" for b in self.calls),1)
  self.tab("content");self.page.locator('[data-id="'+IDS[1]+'"]').click()
  review=self.page.locator("#v51-ai-review")
  review.locator("summary").click()
  run=review.get_by_role("button",name="Rà soát văn bản bằng AI")
  expect(run).to_be_disabled()
  review.locator("#v51-ai-public-confirm").check();run.click()
  expect(review).to_contain_text("Không gọi AI")
  self.assertEqual(sum(b["action"]=="ai_marketing_review" for b in self.calls),1)


 def test_free_only_owner_attestation(self):
  self.login();self.tab("ai");root=self.page.locator("#v51-shared-ai")
  expect(root).to_contain_text("Groq Free-first")
  root.locator("summary",has_text="Xác nhận tài khoản Free").click()
  button=root.get_by_role("button",name="Xác nhận Groq Free trong 12 giờ")
  expect(button).to_be_disabled()
  for key in ["confirm_free","confirm_retention","confirm_key"]:
   root.locator("#v51-free-"+key).check()
  expect(button).to_be_disabled()
  self.assertFalse(any(b["action"]=="ai_free_activate" for b in self.calls))
  root.locator("#v51-free-confirm_no_upgrade").check()
  expect(button).to_be_enabled();button.click()
  expect(root).to_contain_text("Đã lưu xác nhận Owner")
  self.assertEqual(sum(b["action"]=="ai_free_activate" for b in self.calls),1)
  self.assertFalse(any(b["action"] in ("ai_marketing_review","ai_kb_answer") for b in self.calls))
  root.get_by_role("button",name="Tạm dừng API dùng chung").click()
  expect(root).to_contain_text("Đã tạm dừng API dùng chung.")
  self.assertEqual(sum(b["action"]=="ai_free_pause" for b in self.calls),1)


 def test_real_smoke_button_blocks_before_creating_fixture(self):
  self.login();self.tab("ai")
  root=self.page.locator("#v51-shared-ai")
  root.get_by_role("button",name="Kiểm thử AI thật").click()
  expect(root).to_contain_text("Không gọi AI")
  self.assertFalse(any(b["action"] in ("create_draft","ai_marketing_review") for b in self.calls))


 def test_pdf_local_extraction_and_rejects(self):
  # Minimal, self-contained PDF fixtures with a valid xref, no external fonts or files.
  def pdf(streams):
   objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count '+str(len(streams)).encode()+b' /Kids ['+b' '.join(str(4+2*i).encode()+b' 0 R' for i in range(len(streams)))+b'] >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
   for i,stream in enumerate(streams):
    objects.append(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+str(5+2*i).encode()+b' 0 R >>')
    objects.append(b'<< /Length '+str(len(stream)).encode()+b' >>\nstream\n'+stream+b'\nendstream')
   out=bytearray(b'%PDF-1.4\n');offsets=[]
   for i,obj in enumerate(objects,1):
    offsets.append(len(out));out+=str(i).encode()+b' 0 obj\n'+obj+b'\nendobj\n'
   xref=len(out);out+=b'xref\n0 '+str(len(objects)+1).encode()+b'\n0000000000 65535 f \n'
   for off in offsets:out+=f'{off:010d} 00000 n \n'.encode()
   out+=b'trailer\n<< /Size '+str(len(objects)+1).encode()+b' /Root 1 0 R >>\nstartxref\n'+str(xref).encode()+b'\n%%EOF\n';return bytes(out)
  text1=b'BT /F1 12 Tf 50 700 Td (QR test - condition applies.) Tj ET'
  text2=b'BT /F1 12 Tf 50 700 Td (Second page: staff verification.) Tj ET'
  source=pdf([text1,text2])
  self.login();self.tab("ai")
  def extract(data):
   return self.page.evaluate("""async data=>{const {extractKbText}=await import('/v51-kb-extract.js');return await extractKbText(new File([new Uint8Array(data)],'qa.pdf'));}""",list(data))
  result=extract(source)
  self.assertIn("[Trang 1]",result);self.assertIn("QR test - condition applies.",result)
  self.assertIn("[Trang 2]",result);self.assertIn("Second page: staff verification.",result)
  with self.assertRaisesRegex(Exception,"Trang 2"):extract(pdf([text1,b'']))
  with self.assertRaisesRegex(Exception,"50 trang"):extract(pdf([text1]*51))
  with self.assertRaises(Exception):extract(b"fake pdf")
  root=self.page.locator("#v51-kb-server")
  root.get_by_label("Nguồn tài liệu",exact=True).fill("https://tpb.vn/")
  root.get_by_label("Nhóm sản phẩm",exact=True).fill("QR")
  root.get_by_label("Có hiệu lực từ",exact=True).fill((datetime.now(timezone.utc)-timedelta(days=2)).date().isoformat())
  root.get_by_label("Hết hiệu lực",exact=True).fill((datetime.now(timezone.utc)+timedelta(days=10)).date().isoformat())
  root.get_by_label("Phân loại tài liệu").select_option("public")
  root.locator("#kb-v51-consent").check()
  root.get_by_label("Chọn tệp TXT hoặc CSV, Word DOCX, Excel XLSX hoặc PDF").set_input_files({"name":"qa.pdf","mimeType":"application/pdf","buffer":source})
  root.get_by_role("button",name="Tải tài liệu vào kho Preview").click()
  expect(root).to_contain_text("qa.pdf · V1",timeout=35000)
  upload=next(b for b in self.calls if b["action"]=="kb_upload")
  self.assertIn("QR test - condition applies.",upload["content"]);self.assertIn("Second page: staff verification.",upload["content"])
  self.assertNotIn("base64",upload)
  self.assertFalse(any(b["action"] in ("ai_marketing_review","ai_kb_answer") for b in self.calls))


 def test_local_ocr_and_media_risk(self):
  self.login();self.tab("ai")
  text=self.page.evaluate("""async ()=>{
   const {extractImageOcr}=await import('/v51-ocr.js');
   const c=document.createElement('canvas');c.width=1300;c.height=320;
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.font='bold 64px Arial';x.fillText('CAM KẾT DUYỆT 100%',40,110);x.font='48px Arial';x.fillText('Kiểm tra điều kiện vay',40,210);
   const b=await new Promise(r=>c.toBlob(r,'image/png'));
   const result=await extractImageOcr(new File([b],'qa.png',{type:'image/png'}));
   const {contextualRisk}=await import('/v51-tools.js');
   return {text:result.text,confidence:result.confidence,risks:contextualRisk(result.text)};
  }""")
  self.assertIn("100%",text["text"]);self.assertGreaterEqual(text["confidence"],65)
  self.assertTrue(any(x["level"]=="HIGH" for x in text["risks"]),text)
  self.assertFalse(any(b["action"] in ("ai_marketing_review","ai_kb_answer","kb_upload") for b in self.calls))
  self.tab("content");self.page.locator('[data-id="'+IDS[1]+'"]').click()
  panel=self.page.locator("#v51-media-review");panel.locator("summary").click()
  expect(panel.get_by_role("button",name="Rà soát chữ trên ảnh / video")).to_be_disabled()
  self.assertFalse(any(b["action"]=="upload_original" for b in self.calls))


 def test_scanned_pdf_ocr_real(self):
  import base64
  self.login()
  # Real scanned PDF fixture: the only page content is an image XObject, no font/text layer.
  jpg=base64.b64decode(self.page.evaluate("""async ()=>{
   const c=document.createElement('canvas');c.width=1200;c.height=420;
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.font='bold 70px Arial';x.fillText('KIỂM TRA QR',80,130);x.font='50px Arial';x.fillText('Điều kiện áp dụng',80,250);
   return c.toDataURL('image/jpeg',0.95).split(',')[1];
  }"""))
  content=b'q 600 0 0 210 0 0 cm /Im1 Do Q'
  objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 210] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',b'<< /Type /XObject /Subtype /Image /Width 1200 /Height 420 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+str(len(jpg)).encode()+b' >>\nstream\n'+jpg+b'\nendstream',b'<< /Length '+str(len(content)).encode()+b' >>\nstream\n'+content+b'\nendstream']
  out=bytearray(b'%PDF-1.4\n');offsets=[]
  for i,obj in enumerate(objects,1):
   offsets.append(len(out));out+=str(i).encode()+b' 0 obj\n'+obj+b'\nendobj\n'
  xref=len(out);out+=b'xref\n0 '+str(len(objects)+1).encode()+b'\n0000000000 65535 f \n'
  for off in offsets:out+=f'{off:010d} 00000 n \n'.encode()
  out+=b'trailer\n<< /Size '+str(len(objects)+1).encode()+b' /Root 1 0 R >>\nstartxref\n'+str(xref).encode()+b'\n%%EOF\n'
  data=base64.b64encode(out).decode()
  result=self.page.evaluate("""async data=>{
   const {extractKbText}=await import('/v51-kb-extract.js');
   const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'scan.pdf',{type:'application/pdf'});
   let rejected=false;try{await extractKbText(file);}catch{rejected=true;}
   return {rejected,text:await extractKbText(file,{ocrPdf:true})};
  }""",data)
  self.assertTrue(result["rejected"]);self.assertIn("[Trang 1]",result["text"]);self.assertIn("QR",result["text"]);self.assertIn("áp dụng",result["text"].lower())
  self.assertFalse(any(b["action"] in ("kb_upload","ai_marketing_review","ai_kb_answer") for b in self.calls))


 def test_review_after_save_consent_is_revision_bound(self):
  self.login();self.tab("content");self.page.locator('[data-id="'+IDS[1]+'"]').click()
  self.page.locator('[data-action="edit-draft"]').click()
  self.page.fill("#draft-title","QA version one")
  self.page.locator("#detail summary",has_text="AI tự rà soát sau khi lưu").click()
  flag=self.page.locator("#v51-review-after-save")
  flag.check();self.page.fill("#draft-title","QA version two")
  expect(flag).not_to_be_checked()
  flag.check();self.page.locator('[data-action="save-draft"]').click()
  slot=self.page.locator("#v51-auto-review-result")
  expect(slot).to_contain_text("Không gọi AI")
  calls=[b for b in self.calls if b["action"]=="ai_marketing_review"]
  self.assertEqual(len(calls),1);self.assertEqual(calls[0]["expected_updated_at"],self.items[1]["updated_at"]);self.assertTrue(calls[0]["confirm_public"])
  self.page.locator('[data-action="edit-draft"]').click();self.page.fill("#draft-title","QA version three")
  self.page.locator('[data-action="save-draft"]').click()
  expect(self.page.locator("#detail h2")).to_have_text("QA version three")
  self.assertEqual(sum(b["action"]=="ai_marketing_review" for b in self.calls),1)
  expect(self.page.locator("#v51-auto-review-result")).to_be_hidden()
 def test_video_sample_ocr_real(self):
  import base64,subprocess,tempfile,pathlib,imageio_ffmpeg
  self.login()
  png=base64.b64decode(self.page.evaluate("""()=>{
   const c=document.createElement('canvas');c.width=960;c.height=320;
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.font='bold 52px Arial';x.fillText('CAM KẾT DUYỆT 100%',30,130);
   return c.toDataURL('image/png').split(',')[1];
  }"""))
  with tempfile.TemporaryDirectory() as t:
   root=pathlib.Path(t);(root/"qa.png").write_bytes(png)
   subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),"-hide_banner","-loglevel","error","-loop","1","-i",str(root/"qa.png"),"-t","1.6","-r","10","-c:v","libvpx","-pix_fmt","yuv420p","-an",str(root/"qa.webm")],check=True,timeout=20)
   data=base64.b64encode((root/"qa.webm").read_bytes()).decode()
  rows=self.page.evaluate("""async data=>{
   const {scanVideo}=await import('/v51-media-review.js');
   return await scanVideo(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],'qa.webm',{type:'video/webm'}));
  }""",data)
  self.assertEqual(len(rows),3)
  self.assertTrue(all("100%" in x["text"] for x in rows),rows)
  self.assertFalse(any(b["action"] in ("ai_marketing_review","ai_kb_answer","kb_upload") for b in self.calls))


 def test_semantic_scope_consent(self):
  self.login();self.tab("ai");root=self.page.locator("#v51-kb-server")
  root.get_by_label("Câu hỏi thử nghiệm").fill("Cách trả tiền qua mã")
  consent=root.locator("#kb-v51-ai-public");semantic=root.locator("#kb-v51-semantic")
  consent.check();semantic.check();expect(consent).not_to_be_checked()
  btn=root.get_by_role("button",name="Soạn câu trả lời thử bằng AI")
  expect(btn).to_be_disabled();consent.check();btn.click()
  expect(root).to_contain_text("Không gọi AI")
  calls=[b for b in self.calls if b["action"]=="ai_kb_answer"]
  self.assertEqual(len(calls),1);self.assertTrue(calls[0]["semantic"])
  root.get_by_label("Phạm vi truy xuất").select_option("staff")
  expect(semantic).to_be_disabled();expect(semantic).not_to_be_checked();expect(btn).to_be_disabled()

if __name__=="__main__":unittest.main(verbosity=2)
