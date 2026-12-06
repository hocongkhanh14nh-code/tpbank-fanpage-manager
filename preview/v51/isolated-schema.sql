-- Only provision in approved isolated Preview; never run against production schemas.
BEGIN;
CREATE SCHEMA fanpage_v51_preview;
REVOKE ALL ON SCHEMA fanpage_v51_preview FROM PUBLIC,anon,authenticated;
CREATE TABLE fanpage_v51_preview.skill_files(
 filename text PRIMARY KEY CHECK(filename IN ('SKILL.md','references/meta-qa-checklist.md','README.md')),
 version text NOT NULL CHECK(version='1.3'),
 content text NOT NULL CHECK(octet_length(content)<=50000),
 sha256 text NOT NULL CHECK(sha256=encode(sha256(convert_to(content,'UTF8')),'hex')),
 approved_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE fanpage_v51_preview.items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 200),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 8000),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_approval','approved','rejected','archived')),
 scheduled_at timestamptz, published_at timestamptz,
 content_type text NOT NULL DEFAULT 'post',
 platform text NOT NULL DEFAULT 'facebook',
 source_type text NOT NULL DEFAULT 'manual',
 source_notes text NOT NULL DEFAULT '',
 tags text[] NOT NULL DEFAULT '{}',
 metadata jsonb NOT NULL DEFAULT '{"requires_compliance_check":true}',
 media_assets jsonb NOT NULL DEFAULT '[]',
 created_by uuid NOT NULL, updated_by uuid NOT NULL, approved_by uuid,
 approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(published_at IS NULL),CHECK(jsonb_typeof(media_assets)='array')
);
CREATE INDEX v51_items_owner_schedule ON fanpage_v51_preview.items(owner_id,scheduled_at,created_at);
CREATE TABLE fanpage_v51_preview.documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL,
 original_name text NOT NULL, name text NOT NULL, description text NOT NULL DEFAULT '',
 product_group text NOT NULL, source text NOT NULL, classification text NOT NULL CHECK(classification IN ('public','internal')),
 content text NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 200000),
 sha256 text NOT NULL CHECK(sha256=encode(sha256(convert_to(content,'UTF8')),'hex')),
 version integer NOT NULL CHECK(version>=1), valid_from date NOT NULL, valid_until date NOT NULL,
 approved boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false,
 approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(valid_until>=valid_from), CHECK(NOT active OR (approved AND NOT archived)),
 UNIQUE(owner_id,sha256)
);
CREATE INDEX v51_docs_owner_active ON fanpage_v51_preview.documents(owner_id,classification,approved,active,valid_from,valid_until);
CREATE TABLE fanpage_v51_preview.audit_events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, owner_id uuid NOT NULL,
 action text NOT NULL, object_id uuid, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE fanpage_v51_preview.skill_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_v51_preview.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_v51_preview.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_v51_preview.audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA fanpage_v51_preview FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA fanpage_v51_preview FROM PUBLIC,anon,authenticated;
COMMIT;
