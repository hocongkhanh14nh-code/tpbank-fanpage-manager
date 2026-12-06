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
    def test_03_legacy_text_and_overview(self):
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
