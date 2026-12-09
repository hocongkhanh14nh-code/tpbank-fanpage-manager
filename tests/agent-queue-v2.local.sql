\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA fanpage;
CREATE TABLE fanpage.members(user_id uuid,role text,is_active boolean);
CREATE SCHEMA fanpage_care_v52_preview;
CREATE TABLE fanpage_care_v52_preview.controls(id boolean,live_enabled boolean,simulation_master boolean);
INSERT INTO fanpage_care_v52_preview.controls VALUES(true,false,true);
CREATE TABLE fanpage_care_v52_preview.research_queue(reason text);
INSERT INTO fanpage_care_v52_preview.research_queue VALUES('awaiting_review'),('knowledge_gap'),('covered');
CREATE SCHEMA fanpage_care_v1;
CREATE TABLE fanpage_care_v1.controls(id boolean,live_enabled boolean);
INSERT INTO fanpage_care_v1.controls VALUES(true,false);
CREATE TABLE fanpage_care_v1.rbo_roster(member_user_id uuid,available boolean,capacity integer);
CREATE SCHEMA fanpage_publish_v45;
CREATE TABLE fanpage_publish_v45.jobs(content_id uuid,state text);
CREATE TABLE fanpage_publish_v45.settings(singleton boolean,last_tick timestamptz);
INSERT INTO fanpage_publish_v45.settings VALUES(true,now());
INSERT INTO fanpage_publish_v45.jobs VALUES(gen_random_uuid(),'scheduled');
\i /tmp/queue.sql
DO $test$
DECLARE a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); n integer;
BEGIN
 IF has_schema_privilege('anon','fanpage_agent_queue_v2_preview','USAGE') OR has_function_privilege('authenticated','fanpage_agent_queue_v2_preview.tick(uuid)','EXECUTE') THEN RAISE EXCEPTION 'privilege leak'; END IF;
 IF fanpage_agent_queue_v2_preview.enqueue(a,'system_preview_setup')<>a OR fanpage_agent_queue_v2_preview.enqueue(a,'system_preview_setup')<>a OR fanpage_agent_queue_v2_preview.enqueue(b,'owner_preview')<>a THEN RAISE EXCEPTION 'idempotency'; END IF;
 IF (SELECT count(*) FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=a)<>14 THEN RAISE EXCEPTION 'task count'; END IF;
 n:=fanpage_agent_queue_v2_preview.tick(a);IF n<>4 THEN RAISE EXCEPTION 'bound'; END IF;
 PERFORM fanpage_agent_queue_v2_preview.tick(a);PERFORM fanpage_agent_queue_v2_preview.tick(a);PERFORM fanpage_agent_queue_v2_preview.tick(a);
 IF fanpage_agent_queue_v2_preview.tick(a)<>0 THEN RAISE EXCEPTION 'replay'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=a AND agent='sales' AND state='blocked' AND result_code='RBO_MISSING') THEN RAISE EXCEPTION 'RBO guard'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=a AND agent='publisher' AND state='review_required' AND result_code='LEGACY_RECONCILIATION_REQUIRED') THEN RAISE EXCEPTION 'publisher guard'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=a AND agent='qa' AND state='review_required') THEN RAISE EXCEPTION 'QA guard'; END IF;
 IF fanpage_agent_queue_v2_preview.enqueue(c,'owner_preview')<>c OR fanpage_agent_queue_v2_preview.cancel(c)<>14 OR fanpage_agent_queue_v2_preview.cancel(c)<>0 THEN RAISE EXCEPTION 'cancel'; END IF;
 UPDATE fanpage_care_v52_preview.controls SET live_enabled=true;
 BEGIN PERFORM fanpage_agent_queue_v2_preview.enqueue(gen_random_uuid(),'owner_preview'); RAISE EXCEPTION 'unsafe enqueue'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'preview_locked' THEN RAISE; END IF; END;
 BEGIN PERFORM fanpage_agent_queue_v2_preview.tick(a); RAISE EXCEPTION 'unsafe tick'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'preview_locked' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM fanpage_publish_v45.jobs)<>1 OR (SELECT count(*) FROM fanpage_care_v52_preview.research_queue)<>3 THEN RAISE EXCEPTION 'source mutation'; END IF;
END $test$;
UPDATE fanpage_care_v52_preview.controls SET live_enabled=false;
CREATE SCHEMA fanpage_rbo_link_preview_v1;
CREATE TABLE fanpage_rbo_link_preview_v1.candidate(staff_code text primary key,state text,capacity integer);
CREATE TABLE fanpage_rbo_link_preview_v1.verified_link(staff_code text primary key,revoked_at timestamptz);
INSERT INTO fanpage_rbo_link_preview_v1.candidate VALUES('KHCN-RBO07','pending_link',5),('KHCN-RBO08','pending_link',5);
INSERT INTO fanpage_rbo_link_preview_v1.verified_link VALUES('KHCN-RBO07',null),('KHCN-RBO08',now());
\i /tmp/queue-rbo.sql
DO $test$ DECLARE r uuid:=gen_random_uuid(); BEGIN
 IF fanpage_agent_queue_v2_preview.enqueue(r,'system_preview_setup')<>r THEN RAISE EXCEPTION 'new run'; END IF;
 PERFORM fanpage_agent_queue_v2_preview.tick(r); PERFORM fanpage_agent_queue_v2_preview.tick(r);
 IF NOT EXISTS(SELECT 1 FROM fanpage_agent_queue_v2_preview.tasks WHERE run_id=r AND agent='sales' AND state='blocked' AND result_code='RBO_PREVIEW_VERIFIED_LIVE_BLOCKED' AND metric=1) THEN RAISE EXCEPTION 'incorrect preview roster evidence'; END IF;
 IF has_function_privilege('authenticated','fanpage_agent_queue_v2_preview.tick(uuid)','EXECUTE') THEN RAISE EXCEPTION 'privilege leak'; END IF;
 IF (SELECT count(*) FROM fanpage_rbo_link_preview_v1.verified_link)<>2 THEN RAISE EXCEPTION 'roster mutated'; END IF;
END $test$;
\i /tmp/queue-rbo-rollback.sql
\i /tmp/rollback.sql
DO $test$ BEGIN IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='fanpage_agent_queue_v2_preview') THEN RAISE EXCEPTION 'rollback failed'; END IF; END $test$;
