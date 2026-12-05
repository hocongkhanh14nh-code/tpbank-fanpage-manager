CREATE SCHEMA fanpage_preview_v44;
REVOKE ALL ON SCHEMA fanpage_preview_v44 FROM PUBLIC,anon,authenticated;
CREATE TABLE fanpage_preview_v44.jobs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','sending','scheduled','uncertain','published','canceling','cancelled','blocked')),
 revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
 scheduled_at timestamptz NOT NULL,
 scenario text NOT NULL CHECK(scenario IN ('normal','lost_response','rejected')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 1),
 remote_id text UNIQUE,
 reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_owner_idx ON fanpage_preview_v44.jobs(owner_id,created_at DESC);
CREATE TABLE fanpage_preview_v44.events(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id uuid NOT NULL REFERENCES fanpage_preview_v44.jobs(id) ON DELETE CASCADE,
 state text NOT NULL,
 detail text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_job_idx ON fanpage_preview_v44.events(job_id,id);
CREATE TABLE fanpage_preview_v44.mock_meta(
 job_id uuid PRIMARY KEY REFERENCES fanpage_preview_v44.jobs(id) ON DELETE CASCADE,
 remote_id text NOT NULL UNIQUE CHECK(remote_id LIKE 'QA-%'),
 status text NOT NULL CHECK(status IN ('scheduled','published','cancelled')),
 scheduled_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE fanpage_preview_v44.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_preview_v44.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_preview_v44.mock_meta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA fanpage_preview_v44 FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA fanpage_preview_v44 FROM PUBLIC,anon,authenticated;
