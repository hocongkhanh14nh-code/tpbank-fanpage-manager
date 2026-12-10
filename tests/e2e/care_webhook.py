"""Actual signed webhook handler + local PostgreSQL; fake Graph/source transport only.
Never contacts Meta or TPBank, never uses a hosted database or credential."""
import hashlib,hmac,json,os,pathlib,re,shutil,subprocess,tempfile,time,unittest,urllib.request,urllib.error
import local_stack as qa
ROOT=pathlib.Path(__file__).resolve().parents[2]
S='fanpage_care_v1';URL='http://127.0.0.1:8810';SECRET='isolated-local-webhook-qa-only'
def msg(sender,mid,text='QR Vạn năng TPBank là gì?'):
    return {'object':'page','entry':[{'id':'123','messaging':[{'sender':{'id':sender},'recipient':{'id':'123'},'timestamp':int(time.time()*1000),'message':{'mid':mid,'text':text}}]}]}
def comment(sender='991',target='123_91',text='Xin chào'):
    return {'object':'page','entry':[{'id':'123','changes':[{'field':'feed','value':{'item':'comment','verb':'add','comment_id':target,'post_id':'123_8','parent_id':'123_8','from':{'id':sender},'created_time':int(time.time()),'message':text}}]}]}
def post(payload,valid=True):
    body=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()
    sign=hmac.new(SECRET.encode(),body,hashlib.sha256).hexdigest() if valid else '0'*64
    req=urllib.request.Request(URL,data=body,headers={'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+sign},method='POST')
    try:
        with urllib.request.urlopen(req,timeout=25) as r:return r.status,r.read().decode()
    except urllib.error.HTTPError as e:return e.code,e.read().decode()
def count(where):return int(qa.sql(f"select count(*) from {S}.faq_live_dispatches where {where};"))
def seed():
    assert qa.sql("select count(*) from pg_namespace where nspname in ('fanpage','fanpage_care_v1','fanpage_preview_v37','fanpage_preview_v40');")=='0'
    qa.sql((ROOT/'tests/e2e/care_webhook_schema.sql').read_text())
    qa.sql("""insert into fanpage.publishing_accounts(platform,external_page_id,connection_status,token_vault_id,granted_scopes) values('facebook','123','connected',gen_random_uuid(),array['pages_manage_metadata','pages_messaging','pages_read_engagement','pages_read_user_content','pages_manage_engagement']);
    insert into fanpage_preview_v37.webhook_checks(id,verified_at) values(true,now());
    insert into fanpage_preview_v40.controls(id,master_enabled,messenger_enabled,comment_enabled,revision) values(true,true,true,true,1);
    insert into fanpage_care_v1.controls(id,live_enabled,messenger,comment,verify_online,allow_fallback) values(true,false,true,true,true,true);
    insert into fanpage_care_v1.faq_live_controls(id,enabled,messenger,comment,enabled_at,contextual_followup,public_query_variants) values(true,true,true,true,now()-interval '1 hour',true,true);
    insert into fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,status,created_by,approved_by,approved_at) values(gen_random_uuid(),1,'product','public','QR Vạn năng TPBank là gì?','QR Vạn năng là giải pháp giúp nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia qua một mã QR. Điều kiện và phạm vi sử dụng cần được đối chiếu với chính sách hiện hành.','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang',repeat('a',64),'{"conditions_verified":true,"general":true}'::jsonb,now()-interval '1 day',now()+interval '1 day','approved',gen_random_uuid(),gen_random_uuid(),now());""")
def writes():return [json.loads(x) for x in LOG.read_text().splitlines() if x.strip()]
class Webhook(unittest.TestCase):
    def test_01_bad_signature(self):
        self.assertEqual(post(msg('901','m901'),False)[0],403)
        self.assertEqual(count('true'),0);self.assertEqual(len(writes()),0)
    def test_02_changed_source_fallback_and_duplicate(self):
        d=msg('902','m902')
        self.assertEqual(post(d),(200,'EVENT_RECEIVED'))
        self.assertEqual(count("state='sent' and reason='fallback_source_unverified'"),1)
        self.assertEqual(len(writes()),1)
        self.assertNotIn('QR Vạn năng là giải pháp',writes()[-1]['text'])
        self.assertEqual(post(d)[0],200);self.assertEqual(len(writes()),1)
    def test_03_approved_exact_source(self):
        h=hashlib.sha256('QR Vạn năng'.encode()).hexdigest()
        qa.sql(f"update {S}.knowledge set source_hash='{h}';")
        self.assertEqual(post(msg('903','m903'))[0],200)
        self.assertEqual(count("state='sent' and reason='meta_confirmed'"),1)
        self.assertIn('QR Vạn năng là giải pháp',writes()[-1]['text'])
    def test_04_comment_fallback(self):
        self.assertEqual(post(comment())[0],200)
        self.assertEqual(count("channel='comment' and state='sent' and reason='fallback_no_approved_answer'"),1)
        self.assertEqual(writes()[-1]['channel'],'comment')
    def test_05_human_context_and_sensitive_no_send(self):
        n=len(writes());self.assertEqual(post(msg('905','m905','Xin chào'))[0],200)
        self.assertEqual(count("reason='meta_messenger_prior_page_reply_unverified'"),1)
        self.assertEqual(len(writes()),n) # Human Page reply must prevent automatic send.
        self.assertEqual(post(msg('906','m906','OTP 123456'))[0],200)
        self.assertEqual(count("reason='privacy_or_security_review'"),1);self.assertEqual(len(writes()),n)
    def test_06_switch_and_fallback_disabled(self):
        n=len(writes());qa.sql(f"update {S}.controls set allow_fallback=false;")
        self.assertEqual(post(msg('907','m907','Xin chào'))[0],200);self.assertEqual(len(writes()),n)
        qa.sql(f"update {S}.controls set allow_fallback=true;update {S}.faq_live_controls set comment=false;")
        self.assertEqual(post(comment('992','123_92'))[0],200);self.assertEqual(len(writes()),n)
        qa.sql(f"update {S}.faq_live_controls set comment=true;")
    def test_07_product_existence_when_html_hash_changes(self):
        qa.sql("""insert into fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,status,created_by,approved_by,approved_at) values(gen_random_uuid(),1,'product','public','TPBank có sản phẩm vay mua ô tô không?','TPBank có sản phẩm vay mua ô tô. Điều kiện cấp tín dụng và hồ sơ cần được xác minh theo quy định hiện hành và từng trường hợp cụ thể.','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to',repeat('b',64),'{"conditions_verified":true,"general":true}'::jsonb,now()-interval '1 day',now()+interval '1 day','approved',gen_random_uuid(),gen_random_uuid(),now());""")
        n=len(writes())
        self.assertEqual(post(msg('909','m909','TPBank có sản phẩm vay mua ô tô không?'))[0],200)
        self.assertEqual(count("state='sent' and reason='meta_confirmed_product_existence'"),1)
        self.assertIn('TPBank có sản phẩm vay mua ô tô',writes()[-1]['text'])
        self.assertEqual(len(writes()),n+1)
    def test_08_ambiguous_send_circuit_breaker(self):
        n=len(writes());d=msg('908','m908','Xin chào')
        self.assertEqual(post(d)[0],200)
        self.assertEqual(count("state='uncertain'"),1)
        self.assertEqual(qa.sql(f"select enabled::text from {S}.faq_live_controls;"),'false')
        self.assertEqual(post(d)[0],200);self.assertEqual(len(writes()),n+1)
    def test_09_branch_both_channels_and_stale_ref(self):
        qa.sql((ROOT/'backend-candidates/branch-v61/library-production.review.sql').read_text())
        qa.sql("""update fanpage_branch_care.controls set library_enabled=true,verify_online=true,messenger=true,comment=true;
        update fanpage_care_v1.faq_live_controls set enabled=true,branch_reference_enabled=true;
        insert into fanpage_branch_care.branch_source_versions(topic,version,source_url,final_url,content,content_hash,transport_hash,checked_at,fresh_until) values
        ('qr-product',1,'https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','[p]'||chr(10)||'QR Vạn năng - Trải nghiệm thanh toán đa nền tảng, đa quốc gia Siêu NHANH và chuyển tiền SIÊU TIỆN chỉ với 01 mã QR duy nhất.'||chr(10)||'[/p]'||chr(10)||'INTERNAL FIXTURE MUST NOT BE SENT',encode(sha256(convert_to('[p]'||chr(10)||'QR Vạn năng - Trải nghiệm thanh toán đa nền tảng, đa quốc gia Siêu NHANH và chuyển tiền SIÊU TIỆN chỉ với 01 mã QR duy nhất.'||chr(10)||'[/p]'||chr(10)||'INTERNAL FIXTURE MUST NOT BE SENT','UTF8')),'hex'),repeat('d',64),now()-interval '1 hour',now()+interval '1 hour'),
        ('deposit-product',1,'https://tpb.vn/so-sanh-san-pham/tiet-kiem','https://tpb.vn/so-sanh-san-pham/tiet-kiem','PUBLIC FIXTURE MUST NOT BE COPIED',repeat('e',64),repeat('f',64),now()-interval '1 hour',now()+interval '1 hour');""")
        n=len(writes())
        self.assertEqual(post(msg('910','m910','Tìm hiểu tiết kiệm điện tử'))[0],200)
        payload=comment('993','123_93','Mã này làm gì?')
        self.assertEqual(post(payload)[0],200)
        self.assertEqual(post(payload)[0],200)
        self.assertEqual(len(writes()),n+2)
        self.assertEqual(count("state='sent' and reason='branch_verified_public_reference'"),2)
        self.assertIn('tpb.vn/so-sanh-san-pham/tiet-kiem',writes()[-2]['text'])
        self.assertIn('tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang',writes()[-1]['text'])
        self.assertIn('hỗ trợ thanh toán từ nhiều nền tảng và nhiều quốc gia qua một mã QR',writes()[-1]['text'])
        self.assertNotIn('hình thức lĩnh lãi định kỳ',writes()[-2]['text'])
        self.assertNotIn('FIXTURE',writes()[-1]['text']+writes()[-2]['text'])
        self.assertEqual(post(comment('994','123_94','Mã này làm gì?'))[0],200)
        self.assertEqual(count("reason='meta_comment_context_unverified'"),1)
        qa.sql("update fanpage_branch_care.branch_source_versions set held=true where topic='deposit-product';")
        self.assertEqual(post(msg('911','m911','Tìm hiểu tiết kiệm điện tử'))[0],200)
        self.assertEqual(count("state='handoff' and reason='branch_staff_support'"),1)
        self.assertEqual(len(writes()),n+2)
if __name__=='__main__':
    qa.ENV=qa.status_env(os.environ['QA_SUPABASE_DIR']);seed()
    with tempfile.TemporaryDirectory(prefix='care-webhook-local-') as tmp:
        dst=pathlib.Path(tmp)/'fanpage-webhook-v38'
        shutil.copytree(ROOT/'supabase/functions/fanpage-webhook-v38',dst)
        shutil.copytree(ROOT/'supabase/functions/_shared/branch-library',dst.parent/'_shared/branch-library')
        f=dst/'index.ts';s=f.read_text().replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";','').replace('ssl:"require"','ssl:false')
        s,n=re.subn(r'Deno\.serve\(', 'Deno.serve({hostname:"127.0.0.1",port:8810},',s,count=1);assert n==1;f.write_text(s)
        LOG=dst/'fake-writes.jsonl';LOG.write_text('')
        wrapper=dst/'qa.ts'
        wrapper.write_text("""
const log=new URL('./fake-writes.jsonl',import.meta.url);
const out=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async(input,init={})=>{
 const u=new URL(String(input)),path=u.pathname;
 if(u.hostname==='tpb.vn')return new Response(path.endsWith('/vay-mua-o-to')?'<title>Vay ngân hàng mua xe ô tô tại TPBank</title><h1>Vay mua ô tô</h1><p>TPBank đồng hành với gói vay mua ô tô.</p>':'QR Vạn năng',{headers:{'content-type':'text/html'}});
 if(u.hostname!=='graph.facebook.com'||new Headers(init.headers).get('Authorization')!=='Bearer synthetic-local-token')throw Error('blocked transport');
 if(init.method==='POST'){
  const b=JSON.parse(init.body),channel=path.endsWith('/messages')?'messenger':'comment',text=channel==='messenger'?b.message.text:b.message;
  await Deno.writeTextFile(log,JSON.stringify({channel,text})+'\\n',{append:true});
  if(channel==='messenger'&&b.recipient.id==='908')throw Error('synthetic timeout');
  return out(channel==='messenger'?{message_id:'synthetic-confirmed'}:{id:'123_100'});
 }
 if(path.endsWith('/me'))return out({id:'123'});
 if(path.endsWith('/subscribed_apps'))return out({data:[{id:'456',subscribed_fields:['messages','feed']}]});
 if(path.endsWith('/conversations')){const sender=u.searchParams.get('user_id');const a=[{id:'m'+sender,from:{id:sender},created_time:new Date().toISOString()}];if(sender==='905')a.push({id:'human',from:{id:'123'},created_time:new Date(Date.now()-1000).toISOString()});return out({data:[{messages:{data:a}}]});}
 if(path.endsWith('/123_8'))return out({id:'123_8',from:{id:'123'},message:'Tìm hiểu QR Vạn năng'});
 if(path.endsWith('/123_91'))return out({id:'123_91',from:{id:'991'},message:'Xin chào',is_hidden:false,comments:{data:[]}});
 if(path.endsWith('/123_93'))return out({id:'123_93',from:{id:'993'},message:'Mã này làm gì?',is_hidden:false,comments:{data:[]}});
 if(path.endsWith('/123_94'))return out({id:'123_94',from:{id:'994'},message:'Mã này làm gì?',is_hidden:false,comments:{data:[{id:'existing-reply'}]}});
 throw Error('unexpected fake route');
};
await import('./index.ts');
""")
        env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','DENO_DIR','TMPDIR','SSL_CERT_FILE')}
        env.update(SUPABASE_DB_URL=qa.ENV['DB_URL'],META_APP_SECRET=SECRET,META_APP_ID='456')
        subprocess.run(['deno','cache',str(wrapper),str(f)],env=env,check=True)
        with open(dst/'edge.log','w') as log:
            proc=subprocess.Popen(['deno','run','--cached-only','--no-check','--allow-env','--allow-read='+str(dst.parent),'--allow-write='+str(LOG),'--allow-net=127.0.0.1:54322,127.0.0.1:8810',str(wrapper)],env=env,stdout=log,stderr=log)
            try:
                for _ in range(60):
                    if proc.poll() is not None:raise RuntimeError('local webhook exited')
                    try:
                        urllib.request.urlopen(URL,timeout=1)
                    except urllib.error.HTTPError as e:
                        if e.code==403:break
                    except OSError:pass
                    time.sleep(.5)
                else:raise RuntimeError('webhook startup failed')
                result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Webhook))
                if not result.wasSuccessful():raise SystemExit(1)
            finally:
                proc.terminate()
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
                print((dst/'edge.log').read_text()[-1500:])
