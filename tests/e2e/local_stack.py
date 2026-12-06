"""Real local-stack E2E: genuine Supabase Auth, PostgreSQL, Storage and checked-in Edge handlers.
Never connect to the hosted project. No production credentials, no real customer data.
Run only against an empty disposable local Supabase instance. No browser API mocks."""
import base64, contextlib, hashlib, http.server, json, os, pathlib, re, secrets, shlex, shutil, ssl, subprocess, tempfile, threading, time, unittest, urllib.error, urllib.request, uuid
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

HARNESS=pathlib.Path(__file__).resolve().parents[2]
ROOT=pathlib.Path(os.environ.get('QA_SOURCE_ROOT',str(HARNESS))).resolve()
APP='https://127.0.0.1:4173'
API='http://127.0.0.1:54321'
ORIGINAL='https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app'
NAMES=['fanpage-v52-preview','fanpage-care-v52-status','fanpage-care-v52-knowledge','fanpage-care-v52-operations','fanpage-care-v52-provider']
PORTS={name:8810+i for i,name in enumerate(NAMES)}
S='fanpage_care_v52_preview'
E='fanpage_v52_preview'
ITEM='10000000-0000-4000-8000-000000000001'
PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGPM05rIAANMDEgANwcAOuMBMR68EQkAAAAASUVORK5CYII=')
SKILL={n:'Synthetic QA skill file '+n for n in ['SKILL.md','references/meta-qa-checklist.md','README.md']}
EXPECTED=['8366ef5c27189c89cc30877ec2444c9effb6621789ba9caf9f359cd56be92c18','c35aa0a6f218e008c967a1c67dec88de664f3c1be61c794c247a13f0b2a26662','2cf38e8f362860c04a5c0f840b9cb1b457e1a57b5929091fc364c332f3fcd871']
def digest(v): return hashlib.sha256(v if isinstance(v,bytes) else v.encode()).hexdigest()
def quote(v): return "'"+str(v).replace("'","''")+"'"
def request(url,body=None,headers=None,method=None):
    u=urlsplit(url)
    if u.scheme!='http' or u.hostname!='127.0.0.1' or u.port not in [4173,54321,*PORTS.values()]: raise AssertionError('Blocked nonlocal endpoint')
    data=None if body is None else json.dumps(body).encode()
    req=urllib.request.Request(url,data=data,headers={'Content-Type':'application/json',**(headers or {})},method=method)
    try:
        with urllib.request.urlopen(req,timeout=25) as r:return r.status,json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code,json.loads(e.read())
def status_env(path):
    result=subprocess.run(['supabase','status','-o','env'],cwd=path,check=True,capture_output=True,text=True).stdout
    out={}
    for line in result.splitlines():
        if re.match(r'^[A-Z_]+=',line):
            key,value=line.split('=',1);out[key]=shlex.split(value)[0] if value else ''
    if out.get('API_URL')!=API or urlsplit(out.get('DB_URL','')).hostname!='127.0.0.1' or urlsplit(out['DB_URL']).port!=54322:raise RuntimeError('Not a disposable local stack')
    if not out.get('ANON_KEY') or not out.get('SERVICE_ROLE_KEY'):raise RuntimeError('Missing local test keys')
    return out
def sql(q):
    r=subprocess.run(['psql',ENV['DB_URL'],'-X','-v','ON_ERROR_STOP=1','-Atq'],input=q,capture_output=True,text=True)
    if r.returncode:raise RuntimeError('Local SQL failed: '+r.stderr[-2000:])
    return r.stdout.strip()
def api(role,name,body,expected=200,origin=APP):
    code,d=request('http://127.0.0.1:'+str(PORTS[name]),body,{'Authorization':'Bearer '+TOKENS[role],'apikey':ENV['ANON_KEY'],'Origin':origin})
    if code!=expected:raise AssertionError(f'{name}:{body.get("action")} HTTP {code} expected {expected} {d.get("code",d.get("error",""))}')
    return d
def prepare():
    if sql("select count(*) from pg_namespace where nspname in ('fanpage','fanpage_v52_preview','fanpage_care_v52_preview');")!='0':raise RuntimeError('Refusing non-empty QA schema')
    sql((HARNESS/'tests/e2e/local-schema.sql').read_text())
    for role in ['owner','approver','editor','analyst','unassigned']:
        email='qa-'+role+'@example.com';pwd=secrets.token_urlsafe(28)
        code,user=request(API+'/auth/v1/admin/users',{'email':email,'password':pwd,'email_confirm':True},{'Authorization':'Bearer '+ENV['SERVICE_ROLE_KEY'],'apikey':ENV['SERVICE_ROLE_KEY']})
        assert code in (200,201) and user.get('id'),f'Local Auth create {role}: HTTP {code}'
        USERS[role]=user['id']; CREDS[role]=(email,pwd)
        code,token=request(API+'/auth/v1/token?grant_type=password',{'email':email,'password':pwd},{'apikey':ENV['ANON_KEY']})
        assert code==200 and token.get('access_token'),f'Local Auth login {role}: HTTP {code}'
        TOKENS[role]=token['access_token']
        if role!='unassigned':sql(f"insert into fanpage.members(user_id,role,display_name) values({quote(user['id'])},{quote(role)},{quote('QA '+role)});")
    o=quote(USERS['owner']);ed=quote(USERS['editor'])
    sql(f"""insert into {E}.items(id,owner_id,title,body,status,metadata,created_by,updated_by) values('{ITEM}',{o},'QA · Gắn và xóa ảnh','Synthetic content only','draft','{{"preview_only":true,"media_v39_required":false,"requires_compliance_check":true}}'::jsonb,{o},{o});
    insert into {S}.controls(id,live_enabled,external_data_authorized,messenger,comment,simulation_master,cap_vnd) values(true,false,false,false,false,false,150000);
    insert into {S}.monthly_budget(month_start,cap_vnd) values(date_trunc('month',now() at time zone 'Asia/Ho_Chi_Minh')::date,150000);
    insert into {S}.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,status,created_by,approved_by,approved_at) values(gen_random_uuid(),1,'product','public','QR Vạn năng TPBank là gì?','QR hỗ trợ thanh toán. Cần đối chiếu điều kiện hiện hành.','https://tpb.vn/qa-fixture','{digest('qa-source')}','{{"general":true,"conditions_verified":true,"source_monitor_hold":false}}',now()-interval '1 day',now()+interval '7 days','approved',{o},{o},now());
    insert into {S}.rbo_roster(staff_code,specialty,capacity,member_user_id) values('QA_EDITOR',array['merchant'],2,{ed});
    with s as (insert into {S}.synthetic_leads(status,consent_status) values('new','consented') returning id)
    insert into {S}.lead_reviews(source_lead_id,product,priority,suggested_rbo,assigned_rbo,state,follow_up_at,created_by,handoff_verified_by,handoff_verified_at) select s.id,'merchant','WARM',r.id,r.id,'assigned',now()+interval '1 day',{o},{o},now() from s cross join {S}.rbo_roster r where r.staff_code='QA_EDITOR';
    select {S}.refresh_quality();""")
    for n,c in SKILL.items():sql(f"insert into fanpage_v51_preview.skill_files values({quote(n)},'1.3',{quote(c)},{quote(digest(c))});")
def prepare_copy(target):
    for name in subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode().split('\0'):
        if not name or name.startswith(('.github/','tests/','supabase/','docs/')):continue
        src=ROOT/name
        if not src.is_file():continue
        dst=target/name;dst.parent.mkdir(parents=True,exist_ok=True)
        if src.suffix in ('.js','.mjs','.html'):
            content=src.read_text().replace(ORIGINAL,APP)
            if name=='config.js':
                content=re.sub(r'supabaseUrl:\s*["\'][^"\']+["\']','supabaseUrl: '+json.dumps(APP),content,count=1)
                content=re.sub(r'publishableKey:\s*["\'][^"\']+["\']','publishableKey: '+json.dumps(ENV['ANON_KEY']),content,count=1)
                assert APP in content and ENV['ANON_KEY'] in content
            dst.write_text(content)
        else:shutil.copyfile(src,dst)
def start_edges(target):
    cleanenv={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','DENO_DIR','TMPDIR','SSL_CERT_FILE')}
    cleanenv.update(SUPABASE_URL=API,SUPABASE_DB_URL=ENV['DB_URL'],SUPABASE_SERVICE_ROLE_KEY=ENV['SERVICE_ROLE_KEY'],SUPABASE_ANON_KEY=ENV['ANON_KEY'])
    for name in NAMES:
        src=ROOT/'supabase/functions'/name;dst=target/name;shutil.copytree(src,dst)
        f=dst/'index.ts';code=f.read_text()
        code=code.replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";','').replace(ORIGINAL,APP).replace('ssl:"require"','ssl:false')
        code,n=re.subn(r'Deno\.serve\(',f'Deno.serve({{hostname:"127.0.0.1",port:{PORTS[name]}}},',code,count=1);assert n==1
        if name==NAMES[0]:
            for old,new in zip(EXPECTED,SKILL.values()):assert old in code;code=code.replace(old,digest(new))
        f.write_text(code)
        subprocess.run(['deno','cache',str(f)],env=cleanenv,check=True,stdout=subprocess.DEVNULL)
        logfile=open(target/(name+'.log'),'w');LOGS.append(logfile)
        proc=subprocess.Popen(['deno','run','--cached-only','--no-check','--allow-env','--allow-read='+str(dst),'--allow-net=127.0.0.1:54321,127.0.0.1:54322,127.0.0.1:'+str(PORTS[name]),str(f)],env=cleanenv,stdout=logfile,stderr=logfile);PROCS.append(proc)
        for i in range(60):
            if proc.poll() is not None:raise RuntimeError('Local edge failed: '+name+' '+(target/(name+'.log')).read_text()[-1500:])
            try:
                code,_=request('http://127.0.0.1:'+str(PORTS[name]),method='GET',headers={'Origin':APP})
                if code==405:break
            except OSError:pass
            time.sleep(.5)
        else:raise RuntimeError('Edge did not start: '+name)
def signed_storage_path(path):
    u=urlsplit(path)
    return (not u.scheme and not u.netloc and bool(re.fullmatch(r'/storage/v1/object/sign/fanpage-v52-preview-media/[0-9a-f-]{36}/[0-9a-f]{64}\.(png|jpg|webp)',u.path)) and bool(u.query) and not u.fragment)
def proxy_signed_url(raw):
    u=urlsplit(raw)
    if u.scheme!='http' or u.netloc!='127.0.0.1:54321' or not signed_storage_path(u.path+'?'+u.query):
        raise ValueError('Nonlocal or unexpected signed storage URL')
    return APP+u.path+'?'+u.query
class Proxy(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):super().__init__(*args,directory=str(WEB),**kw)
    def log_message(self,*args):pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store');super().end_headers()
    def forward(self):
        path=self.path
        if path.startswith('/functions/v1/'):
            name=path.split('?')[0].split('/')[-1]
            if name not in PORTS:self.send_error(403);return
            dest='http://127.0.0.1:'+str(PORTS[name])
        elif path.startswith('/auth/v1/'):dest=API+path
        elif self.command=='GET' and signed_storage_path(path):dest=API+path
        else:self.send_error(403);return
        body=self.rfile.read(int(self.headers.get('Content-Length',0))) if self.command=='POST' else None
        req=urllib.request.Request(dest,data=body,headers={k:v for k,v in self.headers.items() if k.lower() in ['origin','authorization','apikey','content-type','x-client-info','access-control-request-method','access-control-request-headers']},method=self.command)
        try:r=urllib.request.urlopen(req,timeout=35)
        except urllib.error.HTTPError as e:r=e
        with r:
            data=r.read()
            if path.startswith('/functions/v1/') and r.code==200 and body:
                payload=json.loads(body)
                if payload.get('action')=='sign' and payload.get('scope')=='fanpage-media-v39':
                    result=json.loads(data)
                    try:result['url']=proxy_signed_url(result['url'])
                    except (KeyError,ValueError):self.send_error(502,'Unexpected signed URL');return
                    data=json.dumps(result).encode()
            self.send_response(r.code)
            for k,v in r.headers.items():
                if k.lower() in ('content-type','access-control-allow-origin','access-control-allow-headers','access-control-allow-methods','cache-control','vary'):self.send_header(k,v)
            self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
    def do_POST(self):self.forward()
    def do_OPTIONS(self):self.forward()
    def do_GET(self):
        if self.path.startswith(('/auth/v1/','/functions/v1/','/storage/v1/')):self.forward()
        else:super().do_GET()
class FullStack(unittest.TestCase):
    def setUp(self):
        self.ctx=BROWSER.new_context(viewport={'width':390,'height':844},service_workers='block',ignore_https_errors=True)
        def guard(route):
            u=urlsplit(route.request.url)
            if u.scheme=='https' and u.hostname=='127.0.0.1' and u.port==4173:route.continue_()
            else:route.abort()
        self.ctx.route('**/*',guard)
        self.page=self.ctx.new_page();self.page.on('dialog',lambda d:d.accept())
    def tearDown(self):self.ctx.close()
    def login(self,role):
        self.page.goto(APP+'/');self.page.fill('#email',CREDS[role][0]);self.page.fill('#password',CREDS[role][1]);self.page.click('button[type=submit]')
        expect(self.page.locator('#view-dashboard h2').first).to_have_text('Tổng quan',timeout=20000)
    def test_01_owner_browser_upload_remove_approve_persistence(self):
        self.login('owner');self.page.locator('#tab-content').click();self.page.locator('#list [data-id="'+ITEM+'"]').click()
        self.page.locator('#media-batch-files').set_input_files([{'name':'qa.png','mimeType':'image/png','buffer':PNG}]);self.page.click('#media-batch-upload')
        try:
            expect(self.page.locator('#detail img[data-media-verified="true"]')).to_have_count(1,timeout=30000)
        except AssertionError:
            print('QA media report:',self.page.locator('#media-batch-report').all_text_contents())
            print('QA image captions:',self.page.locator('#detail figcaption').all_text_contents())
            print('QA stored image count:',sql(f"select jsonb_array_length(media_assets) from {E}.items where id='{ITEM}';"))
            raise
        self.assertEqual(sql(f"select jsonb_typeof(media_assets)||':'||jsonb_array_length(media_assets) from {E}.items where id='{ITEM}';"),'array:1')
        self.assertEqual(sql(f"select media_assets->0->>'sha256' from {E}.items where id='{ITEM}';"),digest(PNG))
        self.assertEqual(self.page.locator('#detail img[data-media-verified="true"]').evaluate('(img)=>[img.naturalWidth,img.naturalHeight]'),[4,4])
        self.page.get_by_role('button',name='Xóa ảnh',exact=True).click()
        expect(self.page.locator('#detail')).to_contain_text('Bài nháp chưa có hình ảnh',timeout=20000)
        self.assertEqual(sql(f"select jsonb_typeof(media_assets)||':'||jsonb_array_length(media_assets) from {E}.items where id='{ITEM}';"),'array:0')
        self.page.get_by_role('button',name='PASS giả lập (chỉ kiểm thử)',exact=True).click()
        expect(self.page.get_by_role('button',name='Duyệt ngay',exact=True)).to_be_enabled(timeout=20000)
        self.page.get_by_role('button',name='Duyệt ngay',exact=True).click()
        expect(self.page.locator('#detail .badge.st-approved')).to_be_visible(timeout=20000)
        self.assertEqual(sql(f"select status||':'||jsonb_typeof(metadata) from {E}.items where id='{ITEM}';"),'approved:object')
        self.page.reload();expect(self.page.locator('#tab-content')).to_be_visible(timeout=20000);self.page.locator('#tab-content').click();self.page.locator('#list [data-id="'+ITEM+'"]').click()
        expect(self.page.locator('#detail .badge.st-approved')).to_be_visible()
    def test_02_auth_roles_stale_and_no_live_publish(self):
        f=NAMES[0]; me={'scope':'fanpage-ai','action':'me'}
        api('unassigned',f,me,403);api('owner',f,me,403,origin='https://example.invalid')
        row=api('editor',f,{'scope':'fanpage-media-v39','action':'create_draft','title':'QA editor','body':'Synthetic','image_required':False})['item']
        api('editor',f,{'scope':'fanpage-owner-v36','action':'owner_approve_draft','id':row['id'],'expected_updated_at':row['updated_at']},403)
        api('analyst',f,{'scope':'fanpage-media-v39','action':'create_draft','title':'Denied','body':'Synthetic'},403)
        api('owner',f,{'scope':'fanpage-ai','action':'save_content','id':row['id'],'title':'Stale','body':'Synthetic','expected_updated_at':'2000-01-01T00:00:00Z'},409)
        api('owner',f,{'scope':'fanpage-ai','action':'publish','id':row['id']},403)
        self.assertEqual(sql(f"select status from {E}.items where id='{row['id']}';"),'draft')
    def test_03_skill_integrity(self):
        d=api('owner',NAMES[0],{'scope':'fanpage-ai','action':'skill_read'})
        self.assertTrue(d['verified']);self.assertEqual(len(d['files']),3)
        self.assertTrue(all(digest(f['content'])==f['sha256'] for f in d['files']))
        sql("update fanpage_v51_preview.skill_files set content='changed' where filename='SKILL.md';")
        try:api('owner',NAMES[0],{'scope':'fanpage-ai','action':'skill_read'},503)
        finally:sql("update fanpage_v51_preview.skill_files set content="+quote(SKILL['SKILL.md'])+" where filename='SKILL.md';")
    def test_04_care_simulation_budget_exact_draft(self):
        status=NAMES[1];provider=NAMES[4];know=NAMES[2]
        c=api('owner',status,{'action':'status'})['controls']
        api('owner',status,{'action':'controls_save','master':True,'messenger':True,'comment':False,'fallback':True,'revision':str(c['revision']),'confirm':True})
        for channel,scenario,expected in [('messenger','faq','faq'),('messenger','urgent','urgent'),('comment','faq','disabled')]:
            r=api('owner',status,{'action':'simulate','channel':channel,'scenario':scenario,'confirm':True});self.assertEqual(r['route'],expected);self.assertFalse(r['actual_send']);self.assertEqual(r['external_calls'],0)
        k=api('owner',know,{'action':'list'})['rows'][0]
        r=api('owner',provider,{'action':'save_local_draft','id':k['id'],'hash':k['source_hash'],'confirm':True});self.assertTrue(r['saved']);self.assertEqual(r['draft'],k['answer'])
        r=api('owner',provider,{'action':'draft_history','id':k['id'],'hash':k['source_hash']});self.assertTrue(r['found']);self.assertEqual(r['draft'],k['answer'])
        self.assertEqual(sql(f"select spent_vnd||':'||reserved_vnd from {S}.monthly_budget;"),'0:0')
        api('owner',provider,{'action':'draft','id':k['id'],'hash':k['source_hash']},400)
    def test_05_real_rbo_acceptance(self):
        d=api('editor',NAMES[3],{'action':'rbo_my_queue'});self.assertEqual(len(d['rows']),1);lead=d['rows'][0]['id']
        api('analyst',NAMES[3],{'action':'rbo_accept','id':lead,'confirm':True},403)
        r=api('editor',NAMES[3],{'action':'rbo_accept','id':lead,'confirm':True});self.assertTrue(r['ok']);self.assertFalse(r['sent'])
        self.assertEqual(sql(f"select state||':'||(accepted_at is not null)::text from {S}.lead_reviews where id='{lead}';"),'accepted:true')
    def test_06_report_backup_and_budget_lock(self):
        api('owner',NAMES[3],{'action':'report_refresh','confirm':True})
        self.assertEqual(sql(f"select count(*) from {S}.knowledge_backups where payload_sha=encode(sha256(convert_to(payload::text,'UTF8')),'hex');"),'1')
        self.assertEqual(sql(f"select (not live_enabled and not external_data_authorized and cap_vnd=150000)::text from {S}.controls;"),'true')
        with self.assertRaises(RuntimeError):sql(f"update {S}.controls set live_enabled=true where id;")
        self.assertEqual(sql(f"select live_enabled::text from {S}.controls;"),'false')
if __name__=='__main__':
    import sys
    if not os.environ.get('QA_SUPABASE_DIR'):raise SystemExit('QA_SUPABASE_DIR must point to disposable local supabase init')
    ENV=status_env(os.environ['QA_SUPABASE_DIR']);USERS={};CREDS={};TOKENS={};PROCS=[];LOGS=[]
    with tempfile.TemporaryDirectory(prefix='fanpage-e2e-') as tmp:
        temp=pathlib.Path(tmp);WEB=temp/'web';WEB.mkdir();edge=temp/'edge';edge.mkdir()
        try:
            prepare();prepare_copy(WEB);start_edges(edge)
            cert=temp/'qa-cert.pem';key=temp/'qa-key.pem'
            subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',str(key),'-out',str(cert)],check=True,capture_output=True)
            tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
            server=http.server.ThreadingHTTPServer(('127.0.0.1',4173),Proxy);server.socket=tls.wrap_socket(server.socket,server_side=True)
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                with sync_playwright() as pw:
                    BROWSER=pw.chromium.launch()
                    try:result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(FullStack))
                    finally:BROWSER.close()
                sys.exit(0 if result.wasSuccessful() else 1)
            finally:server.shutdown();server.server_close()
        finally:
            for proc in PROCS:proc.terminate()
            for proc in PROCS:
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
            for log in LOGS:log.close()
