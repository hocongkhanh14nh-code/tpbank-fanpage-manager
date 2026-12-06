BEGIN;
CREATE TABLE fanpage_v51_preview.shared_ai_jobs(
 owner_id uuid NOT NULL,
 job_key text NOT NULL CHECK(job_key ~ '^[a-f0-9]{64}$'),
 request_id uuid NOT NULL UNIQUE REFERENCES fanpage_care_v1.reservations(request_id),
 purpose text NOT NULL CHECK(purpose IN ('marketing_review','kb_answer')),
 item_id uuid REFERENCES fanpage_v51_preview.items(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','complete','uncertain')),
 ceiling_vnd bigint NOT NULL CHECK(ceiling_vnd>0 AND ceiling_vnd<=150000),
 result jsonb CHECK(result IS NULL OR (jsonb_typeof(result)='object' AND octet_length(result::text)<=12000)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finished_at timestamptz,
 PRIMARY KEY(owner_id,job_key),
 CHECK((state='complete')=(result IS NOT NULL)),
 CHECK((purpose='marketing_review')=(item_id IS NOT NULL))
);
ALTER TABLE fanpage_v51_preview.shared_ai_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fanpage_v51_preview.shared_ai_jobs FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX v51_ai_jobs_daily ON fanpage_v51_preview.shared_ai_jobs(owner_id,created_at);
COMMIT;