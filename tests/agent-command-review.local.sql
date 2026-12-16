\set ON_ERROR_STOP on
BEGIN;
-- Disposable local PostgreSQL only. No actual user, customer, or bank data.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA fanpage;
CREATE TABLE fanpage.members(user_id uuid PRIMARY KEY, role text NOT NULL, is_active boolean NOT NULL);
CREATE SCHEMA fanpage_care_v1;
CREATE TABLE fanpage_care_v1.controls(id boolean PRIMARY KEY, live_enabled boolean NOT NULL);
CREATE TABLE fanpage_care_v1.knowledge(id uuid PRIMARY KEY,question text,visibility text,status text,valid_from timestamptz,valid_until timestamptz,source_url text,approved_by uuid,scope jsonb,answer text,source_hash text,version text);
INSERT INTO fanpage.members VALUES
 ('00000000-0000-4000-8000-000000000001','owner',true),
 ('00000000-0000-4000-8000-000000000002','owner',true),
 ('00000000-0000-4000-8000-000000000003','admin',true),
 ('00000000-0000-4000-8000-000000000004','owner',false);
INSERT INTO fanpage_care_v1.controls VALUES(true,false);
INSERT INTO fanpage_care_v1.knowledge VALUES
 ('00000000-0000-4000-8000-000000000010','QR Vạn năng TPBank là gì?','public','approved',now()-interval '1 day',now()+interval '1 day',
 'https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','00000000-0000-4000-8000-000000000001',
 '{"conditions_verified":true,"general":true}','Synthetic QR answer','fixture-v1','fixture-1');
\i /tmp/command-review.sql
DO $test$
DECLARE
 a constant uuid:='00000000-0000-4000-8000-000000000001';
 b constant uuid:='00000000-0000-4000-8000-000000000002';
 admin_id constant uuid:='00000000-0000-4000-8000-000000000003';
 inactive constant uuid:='00000000-0000-4000-8000-000000000004';
 task_id constant uuid:='00000000-0000-4000-8000-000000000020';
 support_id constant uuid:='00000000-0000-4000-8000-000000000021';
 other_id constant uuid:='00000000-0000-4000-8000-000000000022';
 r jsonb;
 i integer;
BEGIN
 IF has_schema_privilege('anon','fanpage_command_review_v1','USAGE')
 OR has_schema_privilege('authenticated','fanpage_command_review_v1','USAGE')
 OR has_schema_privilege('service_role','fanpage_command_review_v1','USAGE')
 OR has_function_privilege('authenticated','fanpage_command_review_v1.request(uuid,text,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','fanpage_command_review_v1.request(uuid,text,uuid,text)','EXECUTE')
 OR has_function_privilege('service_role','fanpage_command_review_v1.request(uuid,text,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'private schema grants'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='fanpage_command_review_v1' AND c.relname IN ('controls','tasks') AND c.relrowsecurity)<>2 THEN RAISE EXCEPTION 'RLS missing'; END IF;
 r:=fanpage_command_review_v1.request(a,'list',NULL,NULL);
 IF r->>'enabled' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'default off'; END IF;
 IF fanpage_command_review_v1.request(admin_id,'list',NULL,NULL)->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'admin denied'; END IF;
 IF fanpage_command_review_v1.request(inactive,'list',NULL,NULL)->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'inactive denied'; END IF;
 IF fanpage_command_review_v1.request(a,'enqueue',task_id,'qr_draft')->>'error' IS DISTINCT FROM 'disabled' THEN RAISE EXCEPTION 'disabled enqueue'; END IF;
 UPDATE fanpage_command_review_v1.controls SET enabled=true;
 UPDATE fanpage_care_v1.controls SET live_enabled=true;
 IF fanpage_command_review_v1.request(a,'list',NULL,NULL)->>'enabled' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'live lock list'; END IF;
 IF fanpage_command_review_v1.request(a,'enqueue',task_id,'qr_draft')->>'error' IS DISTINCT FROM 'live_locked' THEN RAISE EXCEPTION 'live lock write'; END IF;
 UPDATE fanpage_care_v1.controls SET live_enabled=false;
 IF fanpage_command_review_v1.request(a,'enqueue',task_id,'unknown')->>'error' IS DISTINCT FROM 'invalid' THEN RAISE EXCEPTION 'invalid kind'; END IF;
 r:=fanpage_command_review_v1.request(a,'enqueue',task_id,'qr_draft');
 IF r#>>'{task,state}' IS DISTINCT FROM 'queued' THEN RAISE EXCEPTION 'enqueue'; END IF;
 r:=fanpage_command_review_v1.request(a,'enqueue',task_id,'qr_draft');
 IF r#>>'{task,id}' IS DISTINCT FROM task_id::text OR (SELECT count(*) FROM fanpage_command_review_v1.tasks WHERE id=task_id)<>1 THEN RAISE EXCEPTION 'idempotency'; END IF;
 IF fanpage_command_review_v1.request(a,'enqueue',task_id,'qr_lookup')->>'error' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'kind conflict'; END IF;
 IF jsonb_array_length(fanpage_command_review_v1.request(b,'list',NULL,NULL)->'tasks')<>0 THEN RAISE EXCEPTION 'owner isolation'; END IF;
 IF fanpage_command_review_v1.request(b,'process',task_id,NULL)->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross owner process'; END IF;
 IF fanpage_command_review_v1.request(a,'accept',task_id,NULL)->>'error' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'approval before preparation'; END IF;
 r:=fanpage_command_review_v1.request(a,'process',task_id,NULL);
 IF r#>>'{task,state}' IS DISTINCT FROM 'pending_review' OR r#>>'{task,result,text}' IS DISTINCT FROM 'Synthetic QR answer' THEN RAISE EXCEPTION 'prepare'; END IF;
 UPDATE fanpage_care_v1.knowledge SET answer='Synthetic changed answer',source_hash='fixture-v2';
 IF fanpage_command_review_v1.request(a,'accept',task_id,NULL)->>'error' IS DISTINCT FROM 'source_changed' THEN RAISE EXCEPTION 'stale source acceptance'; END IF;
 UPDATE fanpage_care_v1.knowledge SET answer='Synthetic QR answer',source_hash='fixture-v1';
 IF fanpage_command_review_v1.request(a,'accept',task_id,NULL)#>>'{task,state}' IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'explicit accept'; END IF;
 r:=fanpage_command_review_v1.request(a,'enqueue',support_id,'branch_support');
 r:=fanpage_command_review_v1.request(a,'process',support_id,NULL);
 IF r#>>'{task,state}' IS DISTINCT FROM 'pending_review' THEN RAISE EXCEPTION 'support prepare'; END IF;
 IF fanpage_command_review_v1.request(a,'return',support_id,NULL)#>>'{task,state}' IS DISTINCT FROM 'returned' THEN RAISE EXCEPTION 'return'; END IF;
 r:=fanpage_command_review_v1.request(a,'enqueue',other_id,'qr_lookup');
 UPDATE fanpage_care_v1.knowledge SET scope=scope||'{"source_monitor_hold":true}'::jsonb;
 IF fanpage_command_review_v1.request(a,'process',other_id,NULL)->>'error' IS DISTINCT FROM 'source_unavailable' THEN RAISE EXCEPTION 'source hold'; END IF;
 UPDATE fanpage_command_review_v1.controls SET enabled=false;
 IF fanpage_command_review_v1.request(a,'cancel',other_id,NULL)#>>'{task,state}' IS DISTINCT FROM 'cancelled' THEN RAISE EXCEPTION 'cancel while disabled'; END IF;
 UPDATE fanpage_command_review_v1.controls SET enabled=true;
 FOR i IN 1..9 LOOP
  r:=fanpage_command_review_v1.request(a,'enqueue',gen_random_uuid(),'branch_support');
  IF r#>>'{task,state}' IS DISTINCT FROM 'queued' THEN RAISE EXCEPTION 'daily fixture setup'; END IF;
 END LOOP;
 IF fanpage_command_review_v1.request(a,'enqueue',gen_random_uuid(),'branch_support')->>'error' IS DISTINCT FROM 'daily_limit' THEN RAISE EXCEPTION 'daily limit'; END IF;
 RAISE NOTICE 'Director isolated SQL: role, grants, RLS, locks, source, state, idempotency, limit PASS';
END $test$;
ROLLBACK;
