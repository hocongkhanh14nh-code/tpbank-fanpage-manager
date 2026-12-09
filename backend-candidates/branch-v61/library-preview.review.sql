BEGIN;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND NOT live_enabled AND simulation_master) THEN RAISE EXCEPTION 'preview_locked';END IF;END $$;
CREATE TABLE fanpage_care_v52_preview.branch_source_attempts (
 day_vn date NOT NULL, topic text NOT NULL CHECK(topic IN ('account-product','account-shopname','auto-product','business-product','card-product','deposit-product','home-product','qr-product','softpos-product')),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(), state text NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','verified','unavailable')),
 finished_at timestamptz, reason text, transport_hash text, content_hash text, PRIMARY KEY(day_vn,topic)
);
CREATE TABLE fanpage_care_v52_preview.branch_source_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),topic text NOT NULL,version int NOT NULL CHECK(version>0),
 source_url text NOT NULL CHECK(source_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),final_url text NOT NULL CHECK(final_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000), content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'), transport_hash text NOT NULL CHECK(transport_hash~'^[a-f0-9]{64}$'),
 checked_at timestamptz NOT NULL, fresh_until timestamptz NOT NULL CHECK(fresh_until>checked_at AND fresh_until<=checked_at+interval '36 hours'),
 current boolean NOT NULL DEFAULT true, held boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(topic,version)
);
CREATE UNIQUE INDEX branch_source_one_current ON fanpage_care_v52_preview.branch_source_versions(topic) WHERE current;
CREATE TABLE fanpage_care_v52_preview.branch_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),family_id uuid NOT NULL DEFAULT gen_random_uuid(),version int NOT NULL CHECK(version>0),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 180), format text NOT NULL CHECK(format IN ('docx','xlsx','pdf')), category text NOT NULL CHECK(category IN ('merchant','auto','home','business','deposit','card','account','service','other')),
 visibility text NOT NULL CHECK(visibility IN ('public_reference','internal_reference')),source_note text CHECK(char_length(source_note)<=500),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000),layout jsonb CHECK(layout IS NULL OR (jsonb_typeof(layout)='array' AND octet_length(layout::text)<=900000)),
 content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'),original_hash text NOT NULL CHECK(original_hash~'^[a-f0-9]{64}$'), extraction_origin text NOT NULL CHECK(extraction_origin IN ('client_office','server_pdf')),
 valid_from date NOT NULL, valid_until date NOT NULL CHECK(valid_until>=valid_from), state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','superseded','revoked')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(family_id,version)
);
CREATE UNIQUE INDEX branch_document_one_current ON fanpage_care_v52_preview.branch_documents(family_id) WHERE state='active';
CREATE UNIQUE INDEX branch_document_duplicate ON fanpage_care_v52_preview.branch_documents(content_hash,visibility,category) WHERE state='active';
ALTER TABLE fanpage_care_v52_preview.branch_source_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_care_v52_preview.branch_source_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_care_v52_preview.branch_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fanpage_care_v52_preview.branch_source_attempts,fanpage_care_v52_preview.branch_source_versions,fanpage_care_v52_preview.branch_documents FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION fanpage_care_v52_preview.branch_claim_sources() RETURNS TABLE(topic text, claim_day date, claimed_at timestamptz) LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; n integer;
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT count(*)::integer INTO n FROM (SELECT s.source_id FROM fanpage_care_v52_preview.source_checks s WHERE s.day_vn=d UNION ALL SELECT a.topic FROM fanpage_care_v52_preview.branch_source_attempts a WHERE a.day_vn=d) c;
 IF n>=9 THEN RETURN; END IF;
 RETURN QUERY INSERT INTO fanpage_care_v52_preview.branch_source_attempts(day_vn,topic)
 SELECT d,m.source_id FROM fanpage_care_v52_preview.monitored_sources() m
 WHERE NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.source_checks s WHERE s.day_vn=d AND s.source_id=m.source_id)
 AND NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.branch_source_attempts a WHERE a.day_vn=d AND a.topic=m.source_id)
 ORDER BY m.source_id LIMIT LEAST(3,9-n)
 RETURNING branch_source_attempts.topic,branch_source_attempts.day_vn,branch_source_attempts.started_at;
END $$;
-- Legacy monitor and new sync must share the same nine logical checks/day.
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.request_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; s record; rid bigint; n integer:=0; total integer;
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 SELECT count(*)::integer INTO total FROM (SELECT x.source_id FROM fanpage_care_v52_preview.source_checks x WHERE x.day_vn=d UNION ALL SELECT a.topic FROM fanpage_care_v52_preview.branch_source_attempts a WHERE a.day_vn=d) x;
 FOR s IN SELECT * FROM fanpage_care_v52_preview.monitored_sources() LOOP
  EXIT WHEN total+n>=9;
  IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.source_checks x WHERE x.day_vn=d AND x.source_id=s.source_id) AND NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.branch_source_attempts a WHERE a.day_vn=d AND a.topic=s.source_id) THEN
   rid:=net.http_get(s.source_url,'{}'::jsonb,'{"Accept":"text/html","Accept-Language":"vi-VN,vi;q=0.9"}'::jsonb,10000);
   INSERT INTO fanpage_care_v52_preview.source_checks(day_vn,source_id,source_url,request_id) VALUES(d,s.source_id,s.source_url,rid);
   n:=n+1;
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.branch_claim_sources(),fanpage_care_v52_preview.request_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
