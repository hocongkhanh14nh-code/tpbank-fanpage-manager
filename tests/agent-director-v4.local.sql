\set ON_ERROR_STOP on
BEGIN;
create role anon nologin;create role authenticated nologin;create role service_role nologin;
create schema fanpage;create table fanpage.members(user_id uuid primary key,role text,is_active boolean);
create table fanpage.content_items(platform text,content_type text,status text,published_at timestamptz,scheduled_at timestamptz);
create schema fanpage_care_v1;create table fanpage_care_v1.controls(id boolean primary key,live_enabled boolean);
insert into fanpage.members values('00000000-0000-4000-8000-000000000001','owner',true),('00000000-0000-4000-8000-000000000002','owner',true),('00000000-0000-4000-8000-000000000003','admin',true),('00000000-0000-4000-8000-000000000004','owner',false);
insert into fanpage_care_v1.controls values(true,false);
insert into fanpage.content_items values('facebook','post','published',now(),null),('facebook','post','pending_approval',null,null),('facebook','post','scheduled',null,now()-interval '1 day'),('instagram','post','published',now(),null);
\i /tmp/director-v4.sql
do $test$
declare a uuid:='00000000-0000-4000-8000-000000000001';b uuid:='00000000-0000-4000-8000-000000000002'; task_key uuid:='00000000-0000-4000-8000-000000000020';other uuid:='00000000-0000-4000-8000-000000000021';
 brief jsonb:=jsonb_build_object('goals',jsonb_build_array('research','engagement','calendar','caption','poster','care','sales','incident','audit'),'startDate',to_char((now() at time zone 'Asia/Ho_Chi_Minh')::date+7,'YYYY-MM-DD'),'days',7,'product','general');
 r jsonb; i integer;
begin
 if has_schema_privilege('authenticated','fanpage_director_v4','USAGE') or has_schema_privilege('anon','fanpage_director_v4','USAGE') or has_function_privilege('service_role','fanpage_director_v4.request(uuid,text,uuid,jsonb)','EXECUTE') then raise exception 'private privileges';end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='fanpage_director_v4' and c.relname in ('controls','tasks','events') and c.relrowsecurity)<>3 then raise exception 'RLS';end if;
 if fanpage_director_v4.request(a,'list',null,null)->>'enabled' is distinct from 'false' then raise exception 'default off';end if;
 if fanpage_director_v4.request(a,'prepare',task_key,brief)->>'error' is distinct from 'disabled' then raise exception 'disabled';end if;
 update fanpage_director_v4.controls set enabled=true;
 if fanpage_director_v4.request('00000000-0000-4000-8000-000000000003','list',null,null)->>'error' is distinct from 'forbidden' then raise exception 'admin forbidden';end if;
 if fanpage_director_v4.request('00000000-0000-4000-8000-000000000004','list',null,null)->>'error' is distinct from 'forbidden' then raise exception 'inactive forbidden';end if;
 update fanpage_care_v1.controls set live_enabled=true;
 if fanpage_director_v4.request(a,'prepare',task_key,brief)->>'error' is distinct from 'live_locked' then raise exception 'live lock';end if;
 update fanpage_care_v1.controls set live_enabled=false;
 if fanpage_director_v4.request(a,'prepare',task_key,brief||'{"raw":"unsafe"}')->>'error' is distinct from 'invalid' then raise exception 'extra fields';end if;
 if fanpage_director_v4.request(a,'prepare',task_key,brief||'{"days":31}')->>'error' is distinct from 'invalid' then raise exception 'duration';end if;
 if fanpage_director_v4.request(a,'prepare',task_key,brief||'{"startDate":"2026-02-30"}')->>'error' is distinct from 'invalid' then raise exception 'invalid date';end if;
 if fanpage_director_v4.request(a,'prepare',task_key,brief||'{"goals":["calendar","calendar"]}')->>'error' is distinct from 'invalid' then raise exception 'duplicate goals';end if;
 r:=fanpage_director_v4.request(a,'prepare',task_key,brief);
 if r#>>'{task,state}' is distinct from 'pending_review' or jsonb_array_length(r#>'{task,result,calendar}')<>7 or jsonb_array_length(r#>'{task,result,steps}')<>14 then raise exception 'prepare result %',r;end if;
 if r#>>'{task,result,facts,published30}' is distinct from '1' or r#>>'{task,result,facts,pending}' is distinct from '1' or r#>>'{task,result,facts,overdue}' is distinct from '1' then raise exception 'aggregate';end if;
 if fanpage_director_v4.request(a,'prepare',task_key,brief)#>>'{task,id}' is distinct from task_key::text or (select count(*) from fanpage_director_v4.events where task_id=task_key)<>1 then raise exception 'idempotency';end if;
 if fanpage_director_v4.request(a,'prepare',other,brief)->>'error' is distinct from 'duplicate_pending' then raise exception 'duplicate pending';end if;
 if jsonb_array_length(fanpage_director_v4.request(b,'list',null,null)->'tasks')<>0 or fanpage_director_v4.request(b,'accept',task_key,null)->>'error' is distinct from 'not_found' then raise exception 'owner isolation';end if;
 if fanpage_director_v4.request(a,'accept',task_key,null)#>>'{task,state}' is distinct from 'accepted' then raise exception 'accept';end if;
 if fanpage_director_v4.request(a,'accept',task_key,null)#>>'{task,state}' is distinct from 'accepted' or (select count(*) from fanpage_director_v4.events where task_id=task_key)<>2 then raise exception 'accept idempotency';end if;
 r:=fanpage_director_v4.request(a,'prepare',other,brief);
 update fanpage_director_v4.controls set enabled=false;
 if fanpage_director_v4.request(a,'cancel',other,null)#>>'{task,state}' is distinct from 'cancelled' then raise exception 'cancel while disabled';end if;
 if (select count(*) from fanpage.content_items)<>4 then raise exception 'content changed';end if;
 raise notice 'V4 SQL: isolation, flags, validation, actual aggregate, 14 role records, idempotency, explicit review, cancel PASS';
end $test$;
ROLLBACK;
