BEGIN;
-- A standalone disposable CI database may not yet have the Supabase role names.
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN;END IF;IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN;END IF;IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN;END IF;END $$;
-- Disposable PostgreSQL. No external calls or actual customer records.
CREATE TEMP TABLE controls(id boolean primary key,learning boolean,verify_online boolean,live_enabled boolean,simulation_master boolean) ON COMMIT DROP;
INSERT INTO pg_temp.controls VALUES(true,true,true,false,true);
CREATE TEMP TABLE source_checks(day_vn date,source_id text,source_url text,request_id bigint unique,state text default 'requested',http_status int,content_hash text,checked_at timestamptz,created_at timestamptz default now(),primary key(day_vn,source_id)) ON COMMIT DROP;
CREATE TEMP TABLE research_queue(source_id text primary key,source_url text,reason text,checked_at timestamptz,snapshot_hash text,refreshed_at timestamptz default now()) ON COMMIT DROP;
CREATE TEMP TABLE knowledge(id uuid default gen_random_uuid() primary key,family_id uuid,version integer,source_url text,status text,visibility text,source_hash text,approved_by uuid,valid_from timestamptz,valid_until timestamptz,scope jsonb) ON COMMIT DROP;
CREATE TEMP TABLE audit(action text,actor uuid,entity uuid,reason_code text) ON COMMIT DROP;
CREATE TEMP TABLE mock_http_response(id bigint primary key,status_code int,content_type text,content text,timed_out boolean,error_msg text,created timestamptz) ON COMMIT DROP;
CREATE FUNCTION pg_temp.monitored_sources() RETURNS TABLE(source_id text,source_url text,marker text) LANGUAGE sql AS $$ VALUES('deposit-product','https://tpb.vn/fixture','Tiết kiệm') $$;
-- Candidate only; coordinated activation with V4 Edge after disposable regression.

DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_temp.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master) THEN RAISE EXCEPTION 'preview_locked'; END IF; END $$;
ALTER TABLE pg_temp.source_checks
 ADD COLUMN fingerprint_scheme text NOT NULL DEFAULT 'legacy-raw-v3' CHECK(fingerprint_scheme IN ('legacy-raw-v3','utf8-html-transport-v4')),
 ADD COLUMN transport_hash text CHECK(transport_hash IS NULL OR transport_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN transport_kind text CHECK(transport_kind IS NULL OR transport_kind='decoded_utf8');
ALTER TABLE pg_temp.research_queue
 ADD COLUMN fingerprint_scheme text NOT NULL DEFAULT 'legacy-raw-v3' CHECK(fingerprint_scheme IN ('legacy-raw-v3','utf8-html-transport-v4')),
 ADD COLUMN transport_hash text CHECK(transport_hash IS NULL OR transport_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN transport_kind text CHECK(transport_kind IS NULL OR transport_kind IN ('decoded_utf8','http_bytes')),
 ADD COLUMN final_url text CHECK(final_url IS NULL OR final_url ~ '^https://(www[.])?tpb[.]vn/[^[:space:]]*$');
CREATE FUNCTION pg_temp.source_fingerprint_v4(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $$
 SELECT CASE WHEN n='' OR octet_length(value)>2000000 THEN NULL ELSE pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(n,'UTF8')),'hex') END FROM (SELECT replace(replace(CASE WHEN left(value,1)=chr(65279) THEN substr(value,2) ELSE value END,chr(13)||chr(10),chr(10)),chr(13),chr(10)) n) normalized
$$;
REVOKE ALL ON FUNCTION pg_temp.source_fingerprint_v4(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION pg_temp.refresh_research_queue() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM pg_temp.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO pg_temp.research_queue(source_id,source_url,reason,checked_at,snapshot_hash,fingerprint_scheme,transport_hash,transport_kind,final_url)
 SELECT s.source_id,s.source_url,CASE
  WHEN e.checked_at IS NULL OR e.checked_at<now()-interval '36 hours' OR e.checked_at>now() OR e.snapshot_hash IS NULL OR e.final_url IS NULL THEN 'source_unavailable'
  WHEN m.checked_at>=e.checked_at AND (m.content_hash IS NULL OR m.checked_at>now()) THEN 'source_unavailable'
  WHEN m.checked_at>=e.checked_at AND m.content_hash IS DISTINCT FROM e.snapshot_hash THEN 'source_changed'
  WHEN EXISTS(SELECT 1 FROM pg_temp.knowledge k WHERE k.source_url=s.source_url AND k.status='approved' AND k.visibility='public' AND k.source_hash=e.snapshot_hash AND k.scope->>'source_fingerprint_scheme'='utf8-html-transport-v4' AND k.scope->>'source_final_url'=e.final_url AND k.approved_by IS NOT NULL AND k.valid_from<=now() AND k.valid_until>now() AND k.scope->>'general'='true' AND k.scope->>'conditions_verified'='true' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true' AND k.scope->>'review_required' IS DISTINCT FROM 'true' AND NOT EXISTS(SELECT 1 FROM pg_temp.knowledge n WHERE n.family_id=k.family_id AND n.version>k.version)) THEN 'covered'
  WHEN EXISTS(SELECT 1 FROM pg_temp.knowledge k WHERE k.source_url=s.source_url AND k.status='pending' AND k.visibility='public' AND k.source_hash=e.snapshot_hash AND k.scope->>'source_fingerprint_scheme'='utf8-html-transport-v4' AND k.scope->>'source_final_url'=e.final_url AND NOT EXISTS(SELECT 1 FROM pg_temp.knowledge n WHERE n.family_id=k.family_id AND n.version>k.version)) THEN 'awaiting_review'
  WHEN EXISTS(SELECT 1 FROM pg_temp.knowledge k WHERE k.source_url=s.source_url AND k.visibility='public' AND k.status IN ('approved','pending')) THEN 'source_changed'
  ELSE 'knowledge_gap' END,e.checked_at,e.snapshot_hash,'utf8-html-transport-v4',e.transport_hash,e.transport_kind,e.final_url
 FROM pg_temp.monitored_sources() s
 LEFT JOIN pg_temp.research_queue e ON e.source_id=s.source_id AND e.source_url=s.source_url AND e.fingerprint_scheme='utf8-html-transport-v4' AND e.transport_kind='http_bytes' AND e.final_url IS NOT NULL
 LEFT JOIN LATERAL (
  SELECT x.checked_at,x.content_hash FROM pg_temp.source_checks x
  WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.fingerprint_scheme='utf8-html-transport-v4' AND x.checked_at IS NOT NULL AND x.state<>'requested'
  ORDER BY x.checked_at DESC,CASE WHEN x.content_hash IS NULL THEN 0 ELSE 1 END,x.request_id DESC LIMIT 1
 ) m ON true
 ON CONFLICT(source_id) DO UPDATE SET source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,fingerprint_scheme=excluded.fingerprint_scheme,transport_hash=excluded.transport_hash,transport_kind=excluded.transport_kind,final_url=excluded.final_url,refreshed_at=now();
 WITH held AS (
  UPDATE pg_temp.knowledge k SET scope=k.scope||'{"conditions_verified":false,"source_monitor_hold":true,"review_required":true}'::jsonb
  FROM pg_temp.research_queue q WHERE k.source_url=q.source_url AND k.status='approved' AND k.visibility='public' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true'
  AND (q.reason IN ('source_unavailable','source_changed') OR k.scope->>'source_fingerprint_scheme' IS DISTINCT FROM 'utf8-html-transport-v4' OR k.scope->>'source_final_url' IS DISTINCT FROM q.final_url OR k.source_hash IS DISTINCT FROM q.snapshot_hash) RETURNING k.id
 ) INSERT INTO pg_temp.audit(action,actor,entity,reason_code) SELECT 'knowledge_source_hold',NULL,id,'source_monitor_v4_evidence_mismatch' FROM held;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.collect_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s record; r record; h text; prior text; ns text; response_exists boolean; n integer:=0;
BEGIN
 PERFORM 1 FROM pg_temp.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 FOR s IN SELECT x.day_vn,x.source_id,x.source_url,x.request_id,x.created_at,m.marker FROM pg_temp.source_checks x JOIN pg_temp.monitored_sources() m ON m.source_id=x.source_id AND m.source_url=x.source_url WHERE x.state='requested' ORDER BY x.day_vn,x.source_id LIMIT 27 FOR UPDATE OF x LOOP
  SELECT status_code,content_type,content,timed_out,error_msg,created INTO r FROM pg_temp.mock_http_response WHERE id=s.request_id;
  response_exists:=FOUND;
  IF NOT response_exists AND s.created_at>=now()-interval '30 minutes' THEN CONTINUE; END IF;
  h:=NULL; prior:=NULL; ns:='unavailable';
  IF response_exists AND r.created>=s.created_at AND r.created<=now() AND r.status_code=200 AND NOT coalesce(r.timed_out,false) AND r.error_msg IS NULL AND coalesce(r.content_type,'') ILIKE '%text/html%' AND octet_length(coalesce(r.content,'')) BETWEEN 1 AND 2000000 AND coalesce(r.content,'') ~* s.marker THEN
   h:=pg_temp.source_fingerprint_v4(r.content);
   SELECT x.content_hash INTO prior FROM pg_temp.source_checks x WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.day_vn<s.day_vn AND x.fingerprint_scheme='utf8-html-transport-v4' AND x.content_hash IS NOT NULL ORDER BY x.day_vn DESC LIMIT 1;
   ns:=CASE WHEN h IS NULL THEN 'unavailable' WHEN prior IS NULL THEN 'baseline' WHEN prior=h THEN 'unchanged' ELSE 'changed_review' END;
  END IF;
  UPDATE pg_temp.source_checks SET state=ns,http_status=CASE WHEN response_exists THEN r.status_code ELSE NULL END,content_hash=h,checked_at=CASE WHEN response_exists AND r.created>=s.created_at AND r.created<=now() THEN r.created ELSE now() END,fingerprint_scheme='utf8-html-transport-v4',transport_hash=CASE WHEN h IS NULL THEN NULL ELSE encode(sha256(convert_to(r.content,'UTF8')),'hex') END,transport_kind=CASE WHEN h IS NULL THEN NULL ELSE 'decoded_utf8' END WHERE day_vn=s.day_vn AND source_id=s.source_id;
  n:=n+1;
 END LOOP;
 IF n>0 THEN PERFORM pg_temp.refresh_research_queue(); END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION pg_temp.refresh_research_queue(),pg_temp.collect_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
-- Existing request_source_checks_v3 and 9/day cap unchanged. No runtime call or cron.

DO $$ BEGIN
 IF has_function_privilege('authenticated','pg_temp.source_fingerprint_v4(text)','EXECUTE') THEN RAISE EXCEPTION 'public execute';END IF;
 IF pg_temp.source_fingerprint_v4(chr(65279)) IS NOT NULL THEN RAISE EXCEPTION 'empty canonical';END IF;
 IF pg_temp.source_fingerprint_v4('<html>Tiết kiệm'||chr(10)||'Lãi suất 5%</html>')<>'64a020ba171b8c0db203d8b01c8acf437c0a8b4d7a1e2a63ca8477f6119d883a' THEN RAISE EXCEPTION 'parity';END IF;
END $$;
INSERT INTO pg_temp.knowledge(family_id,version,source_url,status,visibility,source_hash,approved_by,valid_from,valid_until,scope) VALUES
 ('00000000-0000-4000-8000-000000000001',1,'https://tpb.vn/fixture','approved','public',repeat('a',64),gen_random_uuid(),now()-interval '1 day',now()+interval '1 day','{"general":true,"conditions_verified":true,"source_fingerprint_scheme":"utf8-html-transport-v4","source_final_url":"https://tpb.vn/fixture"}');
INSERT INTO pg_temp.source_checks(day_vn,source_id,source_url,request_id,state,content_hash,checked_at,fingerprint_scheme,transport_hash,transport_kind)
 VALUES(current_date,'deposit-product','https://tpb.vn/fixture',1,'unchanged',repeat('a',64),now()-interval '1 hour','utf8-html-transport-v4',repeat('b',64),'decoded_utf8');
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN
 IF (SELECT reason FROM pg_temp.research_queue)<>'source_unavailable' OR (SELECT scope->>'source_monitor_hold' FROM pg_temp.knowledge)<>'true' OR (SELECT count(*) FROM pg_temp.audit)<>1 THEN RAISE EXCEPTION 'monitor-only incorrectly trusted';END IF;
END $$;
UPDATE pg_temp.knowledge SET scope=scope-'source_monitor_hold'-'review_required'||'{"conditions_verified":true}'::jsonb;
UPDATE pg_temp.research_queue SET snapshot_hash=repeat('a',64),checked_at=now()-interval '2 hours',fingerprint_scheme='utf8-html-transport-v4',transport_kind='http_bytes',transport_hash=repeat('c',64),final_url='https://tpb.vn/fixture';
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'covered' OR (SELECT checked_at FROM pg_temp.research_queue)<>now()-interval '2 hours' THEN RAISE EXCEPTION 'same monitor extends age';END IF;END $$;
UPDATE pg_temp.source_checks SET content_hash=repeat('d',64);
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'source_changed' OR (SELECT scope->>'conditions_verified' FROM pg_temp.knowledge)<>'false' OR (SELECT snapshot_hash FROM pg_temp.research_queue)<>repeat('a',64) OR (SELECT count(*) FROM pg_temp.audit)<>2 THEN RAISE EXCEPTION 'newer drift not held';END IF;END $$;
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT count(*) FROM pg_temp.audit)<>2 THEN RAISE EXCEPTION 'duplicate audit';END IF;END $$;
UPDATE pg_temp.knowledge SET scope=scope-'source_monitor_hold'-'review_required'||'{"conditions_verified":true}'::jsonb;
UPDATE pg_temp.source_checks SET checked_at=now()-interval '3 hours';
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'covered' THEN RAISE EXCEPTION 'old monitor overwrote new edge';END IF;END $$;
UPDATE pg_temp.research_queue SET checked_at=now()-interval '37 hours';
UPDATE pg_temp.source_checks SET content_hash=repeat('a',64);
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'source_unavailable' THEN RAISE EXCEPTION 'stale edge extended';END IF;END $$;
UPDATE pg_temp.research_queue SET checked_at=now()-interval '2 hours';
UPDATE pg_temp.knowledge SET scope=scope-'source_monitor_hold'-'review_required'||'{"conditions_verified":true}'::jsonb;
INSERT INTO pg_temp.knowledge(family_id,version,source_url,status,visibility,source_hash,valid_from,valid_until,scope) SELECT family_id,2,source_url,'pending','public',source_hash,valid_from,valid_until,scope FROM pg_temp.knowledge WHERE version=1;
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'awaiting_review' OR (SELECT count(*) FROM pg_temp.knowledge WHERE status='pending')<>1 THEN RAISE EXCEPTION 'superseded version counted';END IF;END $$;
UPDATE pg_temp.research_queue SET final_url='https://tpb.vn/other';
SELECT pg_temp.refresh_research_queue();
DO $$ BEGIN IF (SELECT reason FROM pg_temp.research_queue)<>'source_changed' THEN RAISE EXCEPTION 'URL mismatch accepted';END IF;END $$;
INSERT INTO pg_temp.source_checks(day_vn,source_id,source_url,request_id,created_at) VALUES(current_date+1,'deposit-product','https://tpb.vn/fixture',2,now()-interval '50 minutes');
INSERT INTO pg_temp.mock_http_response VALUES(2,200,'text/html','<html>Tiết kiệm</html>',false,NULL,now()-interval '40 minutes');
DO $$ DECLARE n integer; BEGIN n:=pg_temp.collect_source_checks_v3();IF n<>1 OR (SELECT checked_at FROM pg_temp.source_checks WHERE request_id=2)<>now()-interval '40 minutes' THEN RAISE EXCEPTION 'response age lost';END IF;END $$;
UPDATE pg_temp.controls SET live_enabled=true;
DO $$ BEGIN IF pg_temp.collect_source_checks_v3()<>0 THEN RAISE EXCEPTION 'live lock';END IF;END $$;

ROLLBACK;
