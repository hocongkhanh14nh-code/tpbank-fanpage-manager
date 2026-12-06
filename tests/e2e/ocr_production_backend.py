"""Production OCR candidate tested with real local Supabase Auth, Deno and PostgreSQL.
No hosted project or live API; no production data, no Meta requests."""
import base64, datetime, hashlib, os, pathlib, re, shutil, subprocess, tempfile, time, unittest
import local_stack as qa
ROOT=pathlib.Path(__file__).resolve().parents[2]
API=qa.API
ORIGIN='https://tpbank-ai-fanpage-manager.netlify.app'
EDGE='http://127.0.0.1:8810'
S='fanpage_care_v1'
CONTENT='QR hỗ trợ thanh toán cho cửa hàng.'
DAY=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()
USERS={}
TOKENS={}
def digest(x):return hashlib.sha256(x if isinstance(x,bytes) else x.encode()).hexdigest()
def api(role,action,expected=200,**body):
    c,d=qa.request(EDGE,{'action':action,**body},{'Origin':ORIGIN,'Authorization':'Bearer '+TOKENS[role],'apikey':qa.ENV['ANON_KEY']})
    if c!=expected:raise AssertionError(f'{role} {action}: {c} != {expected}; {d.get("error","")}')
    if c==200:assert d.get('sent') is False
    return d
def prepare():
    if qa.sql("select count(*) from pg_namespace where nspname in ('fanpage','fanpage_care_v1');")!='0':raise RuntimeError('Refuse populated/local QA schema')
    qa.sql((ROOT/'tests/e2e/ocr_production_baseline.sql').read_text())
    import secrets
    for role in ['owner','admin','editor','unassigned']:
        email='qa-'+role+'@example.com';pw=secrets.token_urlsafe(24)
        c,u=qa.request(API+'/auth/v1/admin/users',{'email':email,'password':pw,'email_confirm':True},{'Authorization':'Bearer '+qa.ENV['SERVICE_ROLE_KEY'],'apikey':qa.ENV['SERVICE_ROLE_KEY']})
        assert c in (200,201) and u.get('id')
        USERS[role]=u['id']
        c,t=qa.request(API+'/auth/v1/token?grant_type=password',{'email':email,'password':pw},{'apikey':qa.ENV['ANON_KEY']})
        assert c==200;TOKENS[role]=t['access_token']
        if role!='unassigned':qa.sql(f"insert into fanpage.members(user_id,role,display_name) values('{u['id']}','{role}','QA {role}');")
    qa.sql(f"insert into {S}.controls(id,live_enabled,external_data_authorized) values(true,false,false);")
    sha=digest('Legacy synthetic text.')
    qa.sql(f"insert into {S}.documents(name,format,source_url,content,text_sha,original_sha,category,valid_from,valid_until,created_by) values('legacy.txt','txt','https://tpb.vn/qa-legacy','Legacy synthetic text.','{sha}','{sha}','service','{DAY}','{DAY+datetime.timedelta(days=7)}','{USERS['owner']}');")
    qa.sql((ROOT/'docs/releases/ocr-production-schema.sql').read_text())
    assert qa.sql(f"select count(*) from {S}.documents where name='legacy.txt';")=='1'
    assert qa.sql("select rowsecurity from pg_tables where schemaname='fanpage_care_v1' and tablename='image_originals';")=='t'
def payload(**kwargs):
    d={'name':'qa.png','format':'png','source_url':'https://tpb.vn/qa-ocr','category':'product','valid_from':str(DAY),'valid_until':str(DAY+datetime.timedelta(days=7)),'content':CONTENT,'original_sha':digest(qa.PNG),'image_base64':base64.b64encode(qa.PNG).decode(),'image_reviewed':True,'confirm':True}
    return {**d,**kwargs}
class OCRBackend(unittest.TestCase):
    def test_01_reject_unreviewed_and_sensitive_or_unauthorized(self):
        api('editor','doc_upload',403,**payload());api('admin','doc_upload',403,**payload());api('unassigned','doc_upload',403,**payload())
        api('owner','doc_upload',400,**payload(image_reviewed=False))
        api('owner','doc_upload',400,**payload(category='deposit_rate'))
        api('owner','doc_upload',409,**payload(original_sha='0'*64))
        api('owner','doc_upload',400,**payload(format='webp'))
        api('owner','doc_upload',400,**payload(content='OTP: 123456'))
        self.assertEqual(qa.sql(f"select count(*) from {S}.image_originals;"),'0')
    def test_02_real_save_original_review_and_retrieval(self):
        d=api('owner','doc_upload',**payload());self.assertEqual(d['status'],'pending');id=d['id']
        self.assertEqual(qa.sql(f"select status from {S}.documents where id='{id}';"),'pending')
        r=api('admin','image_get',id=id);self.assertEqual(base64.b64decode(r['base64']),qa.PNG);self.assertEqual(r['sha256'],digest(qa.PNG))
        api('editor','image_get',403,id=id)
        q=api('owner','evidence',query='QR thanh toán cho cửa hàng là gì?');self.assertFalse(any(x['id']==id for x in q['hits']))
        api('admin','doc_review',403,id=id,text_sha=digest(CONTENT),op='approve',confirm=True)
        api('owner','doc_review',409,id=id,text_sha='0'*64,op='approve',confirm=True)
        api('owner','doc_review',id=id,text_sha=digest(CONTENT),op='approve',confirm=True)
        q=api('owner','evidence',query='QR thanh toán cho cửa hàng là gì?');self.assertTrue(any(x['id']==id for x in q['hits']),q)
        api('owner','doc_review',id=id,text_sha=digest(CONTENT),op='revoke',confirm=True)
        self.assertFalse(any(x['id']==id for x in api('owner','evidence',query='QR thanh toán cho cửa hàng là gì?')['hits']))
        self.assertEqual(qa.sql(f"select count(*) from {S}.image_originals where document_id='{id}';"),'1')
        api('owner','doc_upload',409,**payload())
    def test_03_browser_real_ocr_to_local_database(self):
        import mimetypes,json
        from urllib.parse import urlsplit
        from playwright.sync_api import sync_playwright,expect
        with sync_playwright() as pw:
            browser=pw.chromium.launch()
            ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
            # Browser uses the exact production origin contract, but every request is intercepted.
            # All operations calls reach the real local Deno handler; no response mocks.
            ctx.add_init_script("sessionStorage.setItem('care.production.session.v1',JSON.stringify({access_token:"+json.dumps(TOKENS['owner'])+",expires_at:Date.now()+3600000,last:Date.now()}));")
            calls=[];blocked=[];errors=[]
            def route(r):
                req=r.request;u=urlsplit(req.url)
                if req.url.startswith(ORIGIN+'/'):
                    f=(ROOT/u.path.lstrip('/')).resolve()
                    if not f.is_relative_to(ROOT) or not f.is_file():r.fulfill(status=404,body='not found');return
                    ct='text/javascript' if f.suffix in ('.js','.mjs') else ('application/wasm' if f.suffix=='.wasm' else mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
                    h={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
                    if '/ocr-assets/' in u.path:h['Content-Security-Policy']="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'"
                    r.fulfill(status=200,content_type=ct,headers=h,body=f.read_bytes());return
                if req.url=='https://dxoxpgudpuespexthacv.supabase.co/functions/v1/fanpage-care-v1-prod-operations':
                    h={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'}
                    if req.method=='OPTIONS':r.fulfill(status=204,headers=h,body='');return
                    data=req.post_data_json;calls.append(data['action'])
                    if data['action'] not in ('overview','doc_upload','image_get','doc_get','doc_review','evidence'):r.fulfill(status=403,headers=h,json={'error':'QA blocked action'});return
                    status,result=qa.request(EDGE,data,{'Origin':ORIGIN,'Authorization':req.headers.get('authorization',''),'apikey':qa.ENV['ANON_KEY']})
                    r.fulfill(status=status,headers=h,json=result);return
                if req.url.startswith(('blob:','data:')):r.continue_();return
                blocked.append(u.hostname);r.abort()
            ctx.route('**/*',route)
            page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
            try:
                page.goto(ORIGIN+'/customer-service-v1/operations.html')
                expect(page.locator('#upload-panel')).to_be_visible(timeout=20000)
                expect(page.locator('#file')).to_have_attribute('accept',re.compile(r'png'))
                png=page.evaluate("""()=>{const c=document.createElement('canvas');c.width=1500;c.height=250;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';x.font='bold 52px sans-serif';x.fillText('QR hỗ trợ thanh toán cho cửa hàng.',40,130);return c.toDataURL('image/png').split(',')[1];}""")
                page.locator('#file').set_input_files([{'name':'qa-browser-ocr.png','mimeType':'image/png','buffer':base64.b64decode(png)}])
                expect(page.locator('#image-transcript-panel')).to_be_visible()
                page.locator('#ocr-public').check();page.locator('#ocr-layout').select_option('block');page.locator('#ocr-run').click()
                expect(page.locator('#ocr-result')).to_contain_text('Đã nhận diện.',timeout=120000)
                expect(page.locator('#image-transcript')).to_have_value(re.compile(r'QR.*thanh toán',re.I))
                page.locator('#image-transcript').fill('QR hỗ trợ thanh toán tại điểm bán.');page.locator('#ocr-reviewed').check()
                page.locator('#doc-source').fill('https://tpb.vn/qa-ocr-browser')
                page.locator('#doc-category').select_option('product');page.locator('#doc-until').fill(str(DAY+datetime.timedelta(days=7)))
                page.locator('#doc-consent').check();page.locator('#upload').click()
                expect(page.locator('#notice')).to_contain_text('Đã lưu văn bản trích xuất',timeout=30000)
                card=page.locator('#doc-list article').filter(has=page.get_by_role('heading',name='qa-browser-ocr.png',exact=True))
                expect(card).to_contain_text('Chờ duyệt')
                self.assertEqual(qa.sql(f"select count(*) from {S}.documents d join {S}.image_originals i on i.document_id=d.id where d.name='qa-browser-ocr.png' and d.status='pending' and i.sha256=d.original_sha;"),'1')
                card.get_by_role('button',name='Xem và xác minh ảnh gốc').click();expect(card).to_contain_text('SHA-256 khớp')
                card.get_by_role('button',name='Duyệt tài liệu').click();expect(page.locator('#doc-list article').filter(has=page.get_by_role('heading',name='qa-browser-ocr.png',exact=True))).to_contain_text('Đã duyệt')
                self.assertEqual(qa.sql(f"select status from {S}.documents where name='qa-browser-ocr.png';"),'approved')
                self.assertFalse(blocked,blocked);self.assertFalse(errors,errors)
                self.assertEqual(calls.count('doc_upload'),1)
            finally:ctx.close();browser.close()
    def test_04_legacy_text_and_overview(self):
        text='Synthetic legacy text.'
        r=api('owner','doc_upload',name='qa.txt',format='txt',source_url='https://tpb.vn/qa-text',category='service',valid_from=str(DAY),valid_until=str(DAY+datetime.timedelta(days=7)),content=text,original_sha=digest(text),confirm=True)
        self.assertEqual(r['status'],'pending')
        o=api('owner','overview');self.assertTrue(o['image_ocr_ready']);self.assertTrue(o['owner']);self.assertFalse(o['live_send']);self.assertEqual(o['external_calls'],0)
        self.assertEqual(o['budget']['spent_vnd'],0);self.assertTrue(any(x['name']=='legacy.txt' for x in o['docs']))
if __name__=='__main__':
    if not os.environ.get('QA_SUPABASE_DIR'):raise SystemExit('Disposable local stack required')
    qa.ENV=qa.status_env(os.environ['QA_SUPABASE_DIR'])
    prepare()
    with tempfile.TemporaryDirectory(prefix='care-ocr-local-') as tmp:
        dst=pathlib.Path(tmp);src=ROOT/'customer-service-v1/backend/production'
        f=dst/'index.ts';s=(src/'operations.ts').read_text().replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";','').replace('ssl:"require"','ssl:false')
        s,n=re.subn(r'Deno\.serve\(','Deno.serve({hostname:"127.0.0.1",port:8810},',s,count=1);assert n==1;f.write_text(s)
        for name in ['pdf-layout.mjs','operations-policy.mjs','policy-core.mjs']:
            # Production deploy imports the same reviewed policy module files as root Care code.
            shutil.copyfile(ROOT/'customer-service-v1'/name,dst/name)
        env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','DENO_DIR','TMPDIR','SSL_CERT_FILE')}
        env.update(SUPABASE_URL=API,SUPABASE_DB_URL=qa.ENV['DB_URL'],SUPABASE_ANON_KEY=qa.ENV['ANON_KEY'])
        subprocess.run(['deno','cache',str(f)],env=env,check=True)
        with open(dst/'edge.log','w') as log:
            proc=subprocess.Popen(['deno','run','--cached-only','--no-check','--allow-env','--allow-read='+str(dst),'--allow-net=127.0.0.1:54321,127.0.0.1:54322,127.0.0.1:8810',str(f)],env=env,stdout=log,stderr=log)
            try:
                for _ in range(60):
                    if proc.poll() is not None:raise RuntimeError('Edge exited')
                    try:
                        c,_=qa.request(EDGE,headers={'Origin':ORIGIN},method='GET')
                        if c==405:break
                    except OSError:pass
                    time.sleep(.5)
                else:raise RuntimeError('Edge failed startup')
                result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(OCRBackend))
                if not result.wasSuccessful():raise SystemExit(1)
            finally:
                proc.terminate()
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
                print((dst/'edge.log').read_text()[-2500:])
