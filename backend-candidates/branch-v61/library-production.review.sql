BEGIN;

ALTER TABLE fanpage_care_v1.faq_live_controls
 ADD COLUMN branch_reference_enabled boolean NOT NULL DEFAULT false;

CREATE SCHEMA fanpage_branch_care;
REVOKE ALL ON SCHEMA fanpage_branch_care FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE fanpage_branch_care.controls (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 library_enabled boolean NOT NULL DEFAULT false,
 learning boolean NOT NULL DEFAULT false,
 verify_online boolean NOT NULL DEFAULT false,
 messenger boolean NOT NULL DEFAULT false,
 comment boolean NOT NULL DEFAULT false,
 CHECK (NOT (messenger OR comment) OR (library_enabled AND verify_online))
);
INSERT INTO fanpage_branch_care.controls DEFAULT VALUES;
ALTER TABLE fanpage_branch_care.controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fanpage_branch_care.controls FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE fanpage_branch_care.branch_source_attempts (
 day_vn date NOT NULL, topic text NOT NULL CHECK(topic IN ('account-product','account-shopname','auto-product','business-product','card-product','deposit-product','home-product','qr-product','softpos-product')),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(), state text NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','verified','unavailable')),
 finished_at timestamptz, reason text, transport_hash text, content_hash text, PRIMARY KEY(day_vn,topic)
);
CREATE TABLE fanpage_branch_care.branch_source_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),topic text NOT NULL,version int NOT NULL CHECK(version>0),
 source_url text NOT NULL CHECK(source_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),final_url text NOT NULL CHECK(final_url~'^https://(www[.])?tpb[.]vn/[^[:space:]]+$'),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000), content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'), transport_hash text NOT NULL CHECK(transport_hash~'^[a-f0-9]{64}$'),
 checked_at timestamptz NOT NULL, fresh_until timestamptz NOT NULL CHECK(fresh_until>checked_at AND fresh_until<=checked_at+interval '36 hours'),
 current boolean NOT NULL DEFAULT true, held boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(topic,version)
);
CREATE UNIQUE INDEX branch_source_one_current ON fanpage_branch_care.branch_source_versions(topic) WHERE current;
CREATE TABLE fanpage_branch_care.branch_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),family_id uuid NOT NULL DEFAULT gen_random_uuid(),version int NOT NULL CHECK(version>0),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 180), format text NOT NULL CHECK(format IN ('docx','xlsx','pdf')), category text NOT NULL CHECK(category IN ('merchant','auto','home','business','deposit','card','account','service','other')),
 visibility text NOT NULL CHECK(visibility IN ('public_reference','internal_reference')),source_note text CHECK(char_length(source_note)<=500),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000),layout jsonb CHECK(layout IS NULL OR (jsonb_typeof(layout)='array' AND octet_length(layout::text)<=900000)),
 content_hash text NOT NULL CHECK(content_hash~'^[a-f0-9]{64}$'),original_hash text NOT NULL CHECK(original_hash~'^[a-f0-9]{64}$'), extraction_origin text NOT NULL CHECK(extraction_origin IN ('client_office','server_pdf')),
 valid_from date NOT NULL, valid_until date NOT NULL CHECK(valid_until>=valid_from), state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','superseded','revoked')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(family_id,version)
);
CREATE UNIQUE INDEX branch_document_one_current ON fanpage_branch_care.branch_documents(family_id) WHERE state='active';
CREATE UNIQUE INDEX branch_document_duplicate ON fanpage_branch_care.branch_documents(content_hash,visibility,category) WHERE state='active';
ALTER TABLE fanpage_branch_care.branch_source_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_branch_care.branch_source_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_branch_care.branch_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fanpage_branch_care.branch_source_attempts,fanpage_branch_care.branch_source_versions,fanpage_branch_care.branch_documents FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION fanpage_branch_care.branch_claim_sources()
RETURNS TABLE(topic text, claim_day date, claimed_at timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
 PERFORM 1 FROM fanpage_branch_care.controls
 WHERE id AND library_enabled AND learning AND verify_online FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY INSERT INTO fanpage_branch_care.branch_source_attempts(day_vn,topic)
 SELECT d, item FROM unnest(ARRAY[
  'account-product','account-shopname','auto-product','business-product','card-product',
  'deposit-product','home-product','qr-product','softpos-product'
 ]) item
 WHERE NOT EXISTS (
  SELECT 1 FROM fanpage_branch_care.branch_source_attempts a WHERE a.day_vn=d AND a.topic=item
 )
 ORDER BY item LIMIT 3
 RETURNING branch_source_attempts.topic,branch_source_attempts.day_vn,branch_source_attempts.started_at;
END $$;
REVOKE ALL ON FUNCTION fanpage_branch_care.branch_claim_sources() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
