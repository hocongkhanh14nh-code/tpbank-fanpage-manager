-- RUN ONLY in a fresh disposable PostgreSQL 17 database. No real data or network.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA fanpage_care_v52_preview;
CREATE SCHEMA net;
CREATE TABLE fanpage_care_v52_preview.controls(id boolean primary key,learning boolean,verify_online boolean,live_enabled boolean,simulation_master boolean);
INSERT INTO fanpage_care_v52_preview.controls VALUES(true,true,true,false,true);
CREATE TABLE fanpage_care_v52_preview.source_checks(day_vn date,source_id text,request_id bigint unique,state text default 'requested',http_status int,content_hash text,checked_at timestamptz,created_at timestamptz default now(),primary key(day_vn,source_id));
CREATE TABLE fanpage_care_v52_preview.research_queue(source_id text primary key,source_url text,reason text,checked_at timestamptz,snapshot_hash text,refreshed_at timestamptz default now());
CREATE TABLE fanpage_care_v52_preview.knowledge(id uuid default gen_random_uuid() primary key,source_url text,status text,visibility text,source_hash text,approved_by uuid,valid_from timestamptz,valid_until timestamptz,scope jsonb);
CREATE TABLE net.requests(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,url text not null);
CREATE TABLE net._http_response(id bigint primary key,status_code int,content_type text,content text,timed_out boolean,error_msg text);
CREATE FUNCTION net.http_get(url text,params jsonb,headers jsonb,timeout_ms int) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.requests(url) VALUES(url) RETURNING id $$;
\i baseline.sql
-- Historic hash has no reliable URL; must not get reassigned to the corrected topic.
INSERT INTO fanpage_care_v52_preview.source_checks(day_vn,source_id,request_id,state,content_hash,checked_at) VALUES((now() at time zone 'Asia/Ho_Chi_Minh')::date-1,'account-product',-1,'baseline',repeat('a',64),now());
\i source-monitor-preview.review.sql
DO $$ DECLARE n integer; BEGIN
 IF (SELECT count(*) FROM fanpage_care_v52_preview.monitored_sources())<>9 THEN RAISE EXCEPTION 'catalog count'; END IF;
 IF (SELECT source_url FROM fanpage_care_v52_preview.monitored_sources() WHERE source_id='account-product')<>'https://tpb.vn/quy-dinh-su-dung' THEN RAISE EXCEPTION 'wrong account source'; END IF;
 IF (SELECT source_url FROM fanpage_care_v52_preview.source_checks WHERE request_id=-1) IS NOT NULL THEN RAISE EXCEPTION 'historic evidence overwritten'; END IF;
 IF has_function_privilege('authenticated','fanpage_care_v52_preview.request_source_checks_v3()','EXECUTE') THEN RAISE EXCEPTION 'client grant'; END IF;
 n:=fanpage_care_v52_preview.request_source_checks_v3();
 IF n<>9 THEN RAISE EXCEPTION 'request count'; END IF;
 n:=fanpage_care_v52_preview.request_source_checks_v3();
 IF n<>0 OR (SELECT count(*) FROM net.requests)<>9 THEN RAISE EXCEPTION 'duplicate request'; END IF;
 n:=fanpage_care_v52_preview.collect_source_checks_v3();
 IF n<>0 THEN RAISE EXCEPTION 'premature collect'; END IF;
END $$;
-- Synthetic official page bodies only. No internet requests.
INSERT INTO net._http_response SELECT id,200,'text/html','<html>mở và sử dụng tài khoản thanh toán</html>',false,NULL FROM net.requests WHERE url='https://tpb.vn/quy-dinh-su-dung';
INSERT INTO fanpage_care_v52_preview.knowledge(source_url,status,visibility,source_hash,approved_by,valid_from,valid_until,scope) VALUES
 ('https://tpb.vn/quy-dinh-su-dung','pending','public',encode(sha256(convert_to('<html>mở và sử dụng tài khoản thanh toán</html>','UTF8')),'hex'),NULL,now()-interval '1 day',now()+interval '1 day','{"conditions_verified":false}'),
 ('https://tpb.vn/quy-dinh-su-dung','approved','public',repeat('b',64),gen_random_uuid(),now()-interval '1 day',now()+interval '1 day','{"general":true,"conditions_verified":true}');
DO $$ DECLARE n integer; BEGIN
 n:=fanpage_care_v52_preview.collect_source_checks_v3();
 IF n<>1 THEN RAISE EXCEPTION 'collect'; END IF;
 IF (SELECT reason FROM fanpage_care_v52_preview.research_queue WHERE source_id='account-product')<>'awaiting_review' THEN RAISE EXCEPTION 'pending match'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge WHERE status='approved' AND scope->>'source_monitor_hold'='true' AND scope->>'conditions_verified'='false') THEN RAISE EXCEPTION 'unsafe old approval not held'; END IF;
 IF (SELECT count(*) FROM fanpage_care_v52_preview.knowledge WHERE status='pending')<>1 THEN RAISE EXCEPTION 'auto approval'; END IF;
END $$;
-- Separate function execution from reading its result; avoid stale statement snapshots.
INSERT INTO net._http_response SELECT id,200,'text/html','<html>unrelated</html>',false,NULL FROM net.requests WHERE url='https://tpb.vn/khach-hang-ca-nhan/the';
DO $$ DECLARE n integer; st text; h text; BEGIN
 n:=fanpage_care_v52_preview.collect_source_checks_v3();
 SELECT state,content_hash INTO st,h FROM fanpage_care_v52_preview.source_checks WHERE source_id='card-product';
 IF n<>1 OR st IS DISTINCT FROM 'unavailable' OR h IS NOT NULL THEN RAISE EXCEPTION 'invalid marker accepted'; END IF;
END $$;
UPDATE fanpage_care_v52_preview.source_checks SET checked_at=now()-interval '37 hours' WHERE source_url='https://tpb.vn/quy-dinh-su-dung';
SELECT fanpage_care_v52_preview.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM fanpage_care_v52_preview.research_queue WHERE source_id='account-product')<>'source_unavailable' THEN RAISE EXCEPTION 'stale evidence accepted'; END IF; END $$;
UPDATE fanpage_care_v52_preview.controls SET live_enabled=true;
DO $$ BEGIN IF fanpage_care_v52_preview.request_source_checks_v3()<>0 OR fanpage_care_v52_preview.collect_source_checks_v3()<>0 THEN RAISE EXCEPTION 'live lock'; END IF; END $$;
\i source-monitor-preview.rollback.sql
DO $$ BEGIN
 IF to_regprocedure('fanpage_care_v52_preview.request_source_checks_v3()') IS NOT NULL OR to_regprocedure('fanpage_care_v52_preview.collect_source_checks_v3()') IS NOT NULL THEN RAISE EXCEPTION 'rollback failed'; END IF;
 IF (SELECT source_url FROM fanpage_care_v52_preview.monitored_sources() WHERE source_id='account-product')<>'https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan' THEN RAISE EXCEPTION 'rollback baseline'; END IF;
 IF has_function_privilege('authenticated','fanpage_care_v52_preview.refresh_research_queue()','EXECUTE') THEN RAISE EXCEPTION 'rollback grants'; END IF;
 IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge WHERE status='approved' AND scope->>'source_monitor_hold'='true') THEN RAISE EXCEPTION 'rollback reactivated held knowledge'; END IF;
END $$;
