"""Actual queue handler + local Supabase Auth and PostgreSQL. No worker tick or Meta call."""
import datetime,json,os,pathlib,re,secrets,shutil,subprocess,tempfile,time,unittest,uuid
from concurrent.futures import ThreadPoolExecutor
import local_stack as qa
ROOT=pathlib.Path(__file__).resolve().parents[2]
ORIGIN='https://tpbank-ai-fanpage-manager.netlify.app'
EDGE='http://127.0.0.1:8810'
S='fanpage_publish_v45'
USERS={};TOKENS={}
def api(role,action,expected=200,**b):
    status,d=qa.request(EDGE,{'action':action,**b},{'Origin':ORIGIN,'Authorization':'Bearer '+TOKENS[role],'apikey':qa.ENV['ANON_KEY']})
    if status!=expected:raise AssertionError(f'{role} {action}: {status} != {expected}; {d.get("code","")}')
    return d
def seed():
    assert qa.sql("select count(*) from pg_namespace where nspname in ('fanpage','fanpage_publish_v45');")=='0'
    qa.sql((ROOT/'tests/e2e/publish_queue_schema.sql').read_text())
    qa.sql((ROOT/'supabase/migrations/20261208081500_metricool_handoff_guard.sql').read_text())
    qa.sql((ROOT/'backend-candidates/internal-publishing-cutover/guard.review.sql').read_text())
    for role in ('owner','approver','unassigned'):
        email='qa-'+role+'@example.com';pw=secrets.token_urlsafe(24)
        c,u=qa.request(qa.API+'/auth/v1/admin/users',{'email':email,'password':pw,'email_confirm':True},{'Authorization':'Bearer '+qa.ENV['SERVICE_ROLE_KEY'],'apikey':qa.ENV['SERVICE_ROLE_KEY']})
        assert c in (200,201);uid=u['id'];USERS[role]=uid
        c,t=qa.request(qa.API+'/auth/v1/token?grant_type=password',{'email':email,'password':pw},{'apikey':qa.ENV['ANON_KEY']});assert c==200;TOKENS[role]=t['access_token']
        if role!='unassigned':qa.sql(f"insert into fanpage.members(user_id,role,is_active) values('{uid}','{role}',true);")
    qa.sql(f"insert into {S}.settings(singleton,auto_enabled,enabled_at,enabled_by) values(true,true,now(),'{USERS['owner']}');")
    qa.sql("insert into fanpage.publishing_accounts(platform,external_page_id,connection_status,token_vault_id,granted_scopes,page_tasks) values('facebook','103251161490806','connected',gen_random_uuid(),array['pages_manage_posts','pages_read_engagement'],array['CREATE_CONTENT']);")
def item(status='pending_approval',level='PASS',date="now()+interval '2 hours'"):
    id=str(uuid.uuid4());sha='a'*64
    media=json.dumps([{'type':'image','bucket':'fanpage-originals-v39','path':sha+'.png','sha256':sha}]);meta=json.dumps({'compliance':{'overall':level}})
    owner=USERS['owner'];approved=f"'{owner}',now()" if status=='approved' else 'null,null'
    qa.sql(f"insert into fanpage.content_items(id,title,body,status,scheduled_at,media_assets,metadata,approved_by,approved_at) values('{id}','QA article','Synthetic text only','{status}',{date},'{media}'::jsonb,'{meta}'::jsonb,{approved});")
    if status=='approved':qa.sql(f"insert into fanpage.approval_events(content_id,action,reviewer_id,note) values('{id}','approved','{owner}','QA initial approval');")
    version=qa.sql(f"select to_char(updated_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') from fanpage.content_items where id='{id}';")
    return dict(id=id,expected_updated_at=version,note='QA confirmation',acknowledge_override=True,confirm=True,expected_scheduler_mode='internal_v1')
class Queue(unittest.TestCase):
    def test_00_missing_guard_blocks_new_queue(self):
        qa.sql("alter table fanpage.content_items disable trigger require_internal_reschedule;")
        try:
            d=item()
            self.assertEqual(api('owner','status')['scheduler_mode'],'internal_blocked')
            self.assertEqual(api('owner','approve_queue',409,**d)['code'],'CUTOVER_BLOCKED')
            self.assertEqual(api('owner','set_enabled',409,enabled=True,confirm=True)['code'],'CUTOVER_BLOCKED')
            self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}';"),'0')
        finally:
            qa.sql("alter table fanpage.content_items enable trigger require_internal_reschedule;")
    def test_01_future_approval_atomic_and_single_job(self):
        d=item();id=d['id'];r=api('owner','approve_queue',**d)
        self.assertEqual(r['job']['state'],'queued')
        self.assertEqual(qa.sql(f"select status from fanpage.content_items where id='{id}';"),'approved')
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{id}';"),'1')
        api('owner','approve_queue',409,**d);api('owner','queue_approved',409,**d)
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{id}';"),'1')
    def test_02_missing_queue_recovery_explicit_and_no_retry(self):
        d=item('approved');id=d['id']
        r=api('owner','status',content_id=id);self.assertEqual([x['id'] for x in r['unqueued']],[id]);self.assertEqual(r['items'],[])
        api('approver','queue_approved',403,**d);api('owner','queue_approved',400,**{**d,'confirm':False})
        api('owner','queue_approved',409,**{**d,'expected_updated_at':'2000-01-01T00:00:00Z'})
        r=api('owner','queue_approved',**d);j=r['job'];self.assertEqual(j['state'],'queued')
        self.assertEqual(qa.sql(f"select count(*) from fanpage.approval_events where content_id='{id}';"),'2')
        self.assertEqual(api('owner','status',content_id=id)['unqueued'],[])
        api('owner','cancel',id=j['id'],revision=j['revision'],confirm=True)
        d['expected_updated_at']=qa.sql(f"select to_char(updated_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') from fanpage.content_items where id='{id}';")
        api('owner','queue_approved',409,**d)
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{id}';"),'1')
    def test_03_disabled_expired_and_roles_fail_closed(self):
        d=item();id=d['id'];api('unassigned','approve_queue',403,**d);api('approver','approve_queue',403,**d)
        api('owner','set_enabled',enabled=False,confirm=True)
        api('owner','approve_queue',409,**d)
        self.assertEqual(qa.sql(f"select status from fanpage.content_items where id='{id}';"),'pending_approval')
        api('owner','set_enabled',enabled=True,confirm=True)
        old=item('approved',date="now()-interval '5 minutes'");api('owner','queue_approved',409,**old)
        soon=item('approved',date="now()+interval '5 minutes'");self.assertEqual(api('owner','queue_approved',**soon)['job']['state'],'queued')
        warn=item('approved','WARNING');api('owner','queue_approved',400,**{**warn,'acknowledge_override':False})
        self.assertEqual(qa.sql(f"select coalesce(sum(attempts),0) from {S}.jobs;"),'0')
    def test_04_two_distinct_posts_queue_independently(self):
        a=item();b=item()
        ja=api('owner','approve_queue',**a)['job'];jb=api('owner','approve_queue',**b)['job']
        self.assertNotEqual(ja['id'],jb['id'])
        for d,j in ((a,ja),(b,jb)):
            self.assertEqual(j['state'],'queued')
            r=api('owner','status',content_id=d['id'])
            self.assertEqual([x['id'] for x in r['items']],[j['id']])
            self.assertEqual(r['unqueued'],[])
            api('owner','approve_queue',409,**d)
            self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}';"),'1')
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id in ('{a['id']}','{b['id']}') and state='queued';"),'2')
    def test_05_legacy_handoff_closed_existing_handoff_stays_locked(self):
        post=item('approved')
        content_id=post['id']
        handoff_id=str(uuid.uuid4())
        claim={**post,'handoff_id':handoff_id}
        api('approver','claim_metricool_handoff',403,**claim)
        self.assertEqual(api('owner','claim_metricool_handoff',409,**claim)['code'],'LEGACY_HANDOFF_CLOSED')
        self.assertEqual(qa.sql(f"select count(*) from {S}.metricool_handoffs where content_id='{content_id}';"),'0')
        # Historical claim seeded only in disposable QA, never through the retired API.
        qa.sql(f"insert into {S}.metricool_handoffs(id,content_id,approval_id,claimed_by) select '{handoff_id}',content_id,id,reviewer_id from fanpage.approval_events where content_id='{content_id}' and action='approved';")
        self.assertEqual(api('owner','claim_metricool_handoff',409,**claim)['code'],'LEGACY_HANDOFF_CLOSED')
        self.assertEqual(api('owner','queue_approved',409,**post)['code'],'METRICOOL_HANDOFF_ACTIVE')
        current=api('owner','status',content_id=content_id)
        self.assertEqual(current['unqueued'],[])
        self.assertEqual(current['metricool_handoff']['id'],handoff_id)
        qa.sql(f"""do $$ begin
          update fanpage.content_items set scheduled_at=scheduled_at+interval '1 day' where id='{content_id}';
          raise exception 'Expected Metricool handoff lock';
        exception when check_violation then
          if sqlerrm <> 'METRICOOL_HANDOFF_ACTIVE' then raise; end if;
        end $$;""")
    def test_06_only_internal_channel_can_claim_an_approved_post(self):
        post=item('approved')
        content_id=post['id']
        def request(action,extra):
            return qa.request(EDGE,{'action':action,**post,**extra},
                {'Origin':ORIGIN,'Authorization':'Bearer '+TOKENS['owner'],'apikey':qa.ENV['ANON_KEY']})[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            metricool=pool.submit(request,'claim_metricool_handoff',{'handoff_id':str(uuid.uuid4())})
            meta=pool.submit(request,'queue_approved',{})
            self.assertEqual([metricool.result(),meta.result()],[409,200])
        self.assertEqual(qa.sql(f"""select
            (select count(*) from {S}.jobs where content_id='{content_id}')+
            (select count(*) from {S}.metricool_handoffs where content_id='{content_id}' and released_at is null);
        """),'1')
    def test_07_mode_required_no_partial_write(self):
        d=item()
        self.assertEqual(api('owner','status')['scheduler_mode'],'internal_v1')
        missing={k:v for k,v in d.items() if k!='expected_scheduler_mode'}
        api('owner','approve_queue',400,**missing)
        api('owner','approve_queue',400,**{**d,'expected_scheduler_mode':'legacy'})
        self.assertEqual(qa.sql(f"select status from fanpage.content_items where id='{d['id']}';"),'pending_approval')
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}';"),'0')
    def test_08_reschedule_transaction_preserves_job_identity(self):
        d=item('approved')
        at=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=3)).isoformat()
        first=api('owner','reschedule_queue',**{**d,'scheduled_at':at})
        self.assertEqual(first['job']['state'],'queued')
        self.assertEqual(first['job']['reason'],'INTERNAL_QUEUE')
        api('owner','reschedule_queue',409,**{**d,'scheduled_at':at})
        new_version=qa.sql(f"""select to_char(updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from fanpage.content_items where id='{d['id']}';""")
        later=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=4)).isoformat()
        second=api('owner','reschedule_queue',**{**d,'expected_updated_at':new_version,'scheduled_at':later})
        self.assertEqual(first['job']['id'],second['job']['id'])
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs j join fanpage.content_items i on i.id=j.content_id where i.id='{d['id']}' and j.snapshot={S}.snapshot(i);"),'1')
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}';"),'1')
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}' and attempts=0 and next_check_at=(select scheduled_at from fanpage.content_items where id='{d['id']}');"),'1')
    def test_09_legacy_direct_reschedule_rejected_draft_edit_allowed(self):
        post=item('approved')
        id=post['id']
        qa.sql(f"""do $$ begin
          update fanpage.content_items set scheduled_at=scheduled_at+interval '1 day' where id='{id}';
          set constraints all immediate;
          raise exception 'Expected internal reschedule lock';
        exception when check_violation then
          if sqlerrm <> 'INTERNAL_RESCHEDULE_REQUIRED' then raise; end if;
        end $$;""")
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{id}';"),'0')
        draft=item('draft')
        qa.sql(f"update fanpage.content_items set scheduled_at=scheduled_at+interval '1 day' where id='{draft['id']}';")
        self.assertEqual(qa.sql(f"select status from fanpage.content_items where id='{draft['id']}';"),'draft')
    def test_10_simultaneous_approvals_only_one_job(self):
        d=item()
        def request():
            return qa.request(EDGE,{'action':'approve_queue',**d},{'Origin':ORIGIN,'Authorization':'Bearer '+TOKENS['owner'],'apikey':qa.ENV['ANON_KEY']})[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            a=pool.submit(request);b=pool.submit(request)
            self.assertEqual(sorted([a.result(),b.result()]),[200,409])
        self.assertEqual(qa.sql(f"select count(*) from {S}.jobs where content_id='{d['id']}';"),'1')
if __name__=='__main__':
    qa.ENV=qa.status_env(os.environ['QA_SUPABASE_DIR']);seed()
    with tempfile.TemporaryDirectory(prefix='publish-queue-local-') as tmp:
        dst=pathlib.Path(tmp);shutil.copytree(ROOT/'supabase/functions/fanpage-publish-live-v45',dst,dirs_exist_ok=True)
        f=dst/'index.ts';s=f.read_text().replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";','').replace('ssl:"require"','ssl:false')
        s,n=re.subn(r'Deno\.serve\(','Deno.serve({hostname:"127.0.0.1",port:8810},',s,count=1);assert n==1;f.write_text(s)
        env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','DENO_DIR','TMPDIR','SSL_CERT_FILE')}
        env.update(SUPABASE_URL=qa.API,SUPABASE_DB_URL=qa.ENV['DB_URL'],SUPABASE_ANON_KEY=qa.ENV['ANON_KEY'])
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
                result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Queue))
                if not result.wasSuccessful():raise SystemExit(1)
            finally:
                proc.terminate()
                try:proc.wait(timeout=5)
                except subprocess.TimeoutExpired:proc.kill();proc.wait()
                print((dst/'edge.log').read_text()[-1500:])
