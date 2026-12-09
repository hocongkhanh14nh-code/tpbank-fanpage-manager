BEGIN;
CREATE TEMP TABLE controls(id boolean,learning boolean,verify_online boolean,live_enabled boolean,simulation_master boolean);
INSERT INTO pg_temp.controls VALUES(true,true,true,false,true);
CREATE TEMP TABLE source_checks(day_vn date,source_id text,source_url text,request_id bigint);
CREATE FUNCTION pg_temp.monitored_sources() RETURNS TABLE(source_id text,source_url text) LANGUAGE sql AS $$ SELECT v,'https://tpb.vn/'||v FROM unnest(ARRAY['account-product','account-shopname','auto-product','business-product','card-product','deposit-product','home-product','qr-product','softpos-product']) v $$;
CREATE TEMP SEQUENCE mock_http_seq;
CREATE FUNCTION pg_temp.mock_get(a text,b jsonb,c jsonb,d integer) RETURNS bigint LANGUAGE sql AS $$ SELECT nextval('pg_temp.mock_http_seq') $$;
CREATE TABLE pg_temp.branch_source_attempts (
 day_vn date NOT NULL, topic text NOT NULL CHECK(topic IN ('account-product','account-shopname','auto-product','business-product','card-product','deposit-product','home-product','qr-product','softpos-product')),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(), state text NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','verified','unavailable')),
 finished_at timestamptz, reason text, transport_hash text, content_hash text, PRIMARY KEY(day_vn,topic)
);
CREATE TABLE pg_temp.branch_source_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),topic text NOT NULL,version int NOT NULL CHECK(version>0),
 source_url text NOT NULL CHECK(source_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),final_url text NOT NULL CHECK(final_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000), content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'), transport_hash text NOT NULL CHECK(transport_hash~'^[a-f0-9]{64}$'),
 checked_at timestamptz NOT NULL, fresh_until timestamptz NOT NULL CHECK(fresh_until>checked_at AND fresh_until<=checked_at+interval '36 hours'),
 current boolean NOT NULL DEFAULT true, held boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(topic,version)
);
CREATE UNIQUE INDEX branch_source_one_current ON pg_temp.branch_source_versions(topic) WHERE current;
CREATE TABLE pg_temp.branch_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),family_id uuid NOT NULL DEFAULT gen_random_uuid(),version int NOT NULL CHECK(version>0),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 180), format text NOT NULL CHECK(format IN ('docx','xlsx','pdf')), category text NOT NULL CHECK(category IN ('merchant','auto','home','business','deposit','card','account','service','other')),
 visibility text NOT NULL CHECK(visibility IN ('public_reference','internal_reference')),source_note text CHECK(char_length(source_note)<=500),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000),layout jsonb CHECK(layout IS NULL OR (jsonb_typeof(layout)='array' AND octet_length(layout::text)<=900000)),
 content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'),original_hash text NOT NULL CHECK(original_hash~'^[a-f0-9]{64}$'), extraction_origin text NOT NULL CHECK(extraction_origin IN ('client_office','server_pdf')),
 valid_from date NOT NULL, valid_until date NOT NULL CHECK(valid_until>=valid_from), state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','superseded','revoked')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(family_id,version)
);
CREATE UNIQUE INDEX branch_document_one_current ON pg_temp.branch_documents(family_id) WHERE state='active';
CREATE UNIQUE INDEX branch_document_duplicate ON pg_temp.branch_documents(content_hash,visibility,category) WHERE state='active';
ALTER TABLE pg_temp.branch_source_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE pg_temp.branch_source_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE pg_temp.branch_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pg_temp.branch_source_attempts,pg_temp.branch_source_versions,pg_temp.branch_documents FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION pg_temp.branch_claim_sources() RETURNS TABLE(topic text, claim_day date, claimed_at timestamptz) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; n integer;
BEGIN
 PERFORM 1 FROM pg_temp.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT count(*)::integer INTO n FROM (SELECT s.source_id FROM pg_temp.source_checks s WHERE s.day_vn=d UNION ALL SELECT a.topic FROM pg_temp.branch_source_attempts a WHERE a.day_vn=d) c;
 IF n>=9 THEN RETURN; END IF;
 RETURN QUERY INSERT INTO pg_temp.branch_source_attempts(day_vn,topic)
 SELECT d,m.source_id FROM pg_temp.monitored_sources() m
 WHERE NOT EXISTS(SELECT 1 FROM pg_temp.source_checks s WHERE s.day_vn=d AND s.source_id=m.source_id)
 AND NOT EXISTS(SELECT 1 FROM pg_temp.branch_source_attempts a WHERE a.day_vn=d AND a.topic=m.source_id)
 ORDER BY m.source_id LIMIT LEAST(3,9-n)
 RETURNING branch_source_attempts.topic,branch_source_attempts.day_vn,branch_source_attempts.started_at;
END $$;
-- Legacy monitor and new sync must share the same nine logical checks/day.
CREATE FUNCTION pg_temp.request_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; s record; rid bigint; n integer:=0; total integer;
BEGIN
 PERFORM 1 FROM pg_temp.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 SELECT count(*)::integer INTO total FROM (SELECT x.source_id FROM pg_temp.source_checks x WHERE x.day_vn=d UNION ALL SELECT a.topic FROM pg_temp.branch_source_attempts a WHERE a.day_vn=d) x;
 FOR s IN SELECT * FROM pg_temp.monitored_sources() LOOP
  EXIT WHEN total+n>=9;
  IF NOT EXISTS(SELECT 1 FROM pg_temp.source_checks x WHERE x.day_vn=d AND x.source_id=s.source_id) AND NOT EXISTS(SELECT 1 FROM pg_temp.branch_source_attempts a WHERE a.day_vn=d AND a.topic=s.source_id) THEN
   rid:=pg_temp.mock_get(s.source_url,'{}'::jsonb,'{"Accept":"text/html","Accept-Language":"vi-VN,vi;q=0.9"}'::jsonb,10000);
   INSERT INTO pg_temp.source_checks(day_vn,source_id,source_url,request_id) VALUES(d,s.source_id,s.source_url,rid);
   n:=n+1;
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION pg_temp.branch_claim_sources(),pg_temp.request_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE n int; BEGIN
 IF has_table_privilege('authenticated','pg_temp.branch_documents','select') OR has_table_privilege('anon','pg_temp.branch_source_versions','select') OR has_function_privilege('authenticated','pg_temp.branch_claim_sources()','execute') THEN RAISE EXCEPTION 'grant leak';END IF;
 SELECT count(*) INTO n FROM pg_temp.branch_claim_sources();IF n<>3 THEN RAISE EXCEPTION 'batch cap';END IF;
 IF pg_temp.request_source_checks_v3()<>6 THEN RAISE EXCEPTION 'combined cap';END IF;
 IF (SELECT count(*) FROM pg_temp.branch_claim_sources())<>0 OR pg_temp.request_source_checks_v3()<>0 THEN RAISE EXCEPTION 'daily duplicate';END IF;
 IF (SELECT count(*) FROM (SELECT topic FROM pg_temp.branch_source_attempts UNION SELECT source_id FROM pg_temp.source_checks) a)<>9 THEN RAISE EXCEPTION 'topic duplication';END IF;
 UPDATE pg_temp.controls SET live_enabled=true;
 IF pg_temp.request_source_checks_v3()<>0 OR (SELECT count(*) FROM pg_temp.branch_claim_sources())<>0 THEN RAISE EXCEPTION 'live lock';END IF;
END $$;
ROLLBACK;
SELECT 'PASS' AS result,6 AS grouped_checks;