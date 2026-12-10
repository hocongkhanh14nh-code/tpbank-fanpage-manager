-- Run only in disposable PostgreSQL. No actual Supabase or customer records.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema fanpage;
create schema fanpage_care_v52_preview;
create schema fanpage_care_v1;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table fanpage.members(user_id uuid primary key,role text,is_active boolean);
create table fanpage_care_v52_preview.controls(id boolean primary key,live_enabled boolean);
create table fanpage_care_v52_preview.knowledge(id int);
create table fanpage_care_v52_preview.research_queue(id int);
create table fanpage_care_v1.controls(id boolean primary key,live_enabled boolean);
create table fanpage_care_v1.knowledge(id int);
create table fanpage_care_v1.research_queue(id int);
create table public.fixture_existing(id int primary key);
create publication supabase_realtime for table public.fixture_existing;
insert into fanpage.members values ('00000000-0000-4000-8000-000000000001','owner',true),('00000000-0000-4000-8000-000000000002','admin',true),('00000000-0000-4000-8000-000000000003','rbo',true),('00000000-0000-4000-8000-000000000004','owner',false);
insert into fanpage_care_v52_preview.controls values(true,false);
insert into fanpage_care_v1.controls values(true,false);
\i /tmp/signal-preview.review.sql
insert into fanpage_care_v52_preview.knowledge values(1),(2);
insert into fanpage_care_v52_preview.research_queue values(1);
insert into fanpage_care_v1.knowledge values(1);
do $$begin
 if (select revision from knowledge_hub_v2_preview_signal.change_signal where id=1)<>2 then raise exception 'statement signal';end if;
 if (select count(*) from pg_publication_tables where pubname='supabase_realtime')<>2 then raise exception 'publication scope';end if;
 if has_table_privilege('anon','knowledge_hub_v2_preview_signal.change_signal','SELECT') or has_table_privilege('authenticated','knowledge_hub_v2_preview_signal.change_signal','UPDATE') or has_table_privilege('authenticated','fanpage_care_v52_preview.knowledge','SELECT') then raise exception 'privilege leak';end if;
 if to_regnamespace('knowledge_hub_v2_prod_signal') is not null then raise exception 'production touched';end if;
end$$;
set role authenticated;
select set_config('test.uid','00000000-0000-4000-8000-000000000001',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>1 then raise exception 'owner read';end if;end$$;
select set_config('test.uid','00000000-0000-4000-8000-000000000002',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>1 then raise exception 'admin read';end if;end$$;
select set_config('test.uid','00000000-0000-4000-8000-000000000003',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>0 then raise exception 'RBO read';end if;end$$;
select set_config('test.uid','00000000-0000-4000-8000-000000000004',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>0 then raise exception 'inactive read';end if;end$$;
select set_config('test.uid','',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>0 then raise exception 'missing identity';end if;end$$;
reset role;
update fanpage_care_v52_preview.controls set live_enabled=true;
set role authenticated;
select set_config('test.uid','00000000-0000-4000-8000-000000000001',false);
do $$begin if (select count(*) from knowledge_hub_v2_preview_signal.change_signal)<>0 then raise exception 'locked control';end if;end$$;
reset role;
update fanpage_care_v52_preview.controls set live_enabled=false;
alter table knowledge_hub_v2_preview_signal.change_signal add constraint outage_fixture check(revision<3);
insert into fanpage_care_v52_preview.knowledge values(3);
do $$begin if (select count(*) from fanpage_care_v52_preview.knowledge)<>3 then raise exception 'signal outage blocks review';end if;end$$;
alter table knowledge_hub_v2_preview_signal.change_signal drop constraint outage_fixture;
\i /tmp/signal-production.review.sql
insert into fanpage_care_v1.knowledge values(2);
insert into fanpage_care_v1.research_queue values(1);
do $$begin if (select revision from knowledge_hub_v2_prod_signal.change_signal)<>2 or (select revision from knowledge_hub_v2_preview_signal.change_signal)<>2 then raise exception 'scope isolation';end if;if (select count(*) from pg_publication_tables where pubname='supabase_realtime')<>3 then raise exception 'unexpected publication members';end if;end$$;
\i /tmp/signal-production.rollback.sql
\i /tmp/signal-preview.rollback.sql
do $$begin if (select count(*) from pg_publication_tables where pubname='supabase_realtime')<>1 or not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='fixture_existing') then raise exception 'rollback publication';end if;if (select count(*) from fanpage_care_v1.knowledge)<>2 or (select count(*) from fanpage_care_v52_preview.knowledge)<>3 then raise exception 'rollback changed business data';end if;end$$;
select 'PASS: scoped signal, RLS, no direct knowledge grants, independent rollback and preserved publication' as result;
