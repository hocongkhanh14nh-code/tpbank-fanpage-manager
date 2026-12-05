-- Live schema: explicitly authorized Owner action only; no automatic backfill.
-- Auto remains disabled on installation. No backfill of historic approvals.
BEGIN;
CREATE SCHEMA fanpage_publish_v45;
REVOKE ALL ON SCHEMA fanpage_publish_v45 FROM PUBLIC,anon,authenticated;
CREATE TABLE fanpage_publish_v45.settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 auto_enabled boolean NOT NULL DEFAULT false,
 enabled_at timestamptz,
 enabled_by uuid,
 last_tick timestamptz,
 last_tick_result text,
 CHECK(NOT auto_enabled OR (enabled_at IS NOT NULL AND enabled_by IS NOT NULL))
);
INSERT INTO fanpage_publish_v45.settings(singleton) VALUES(true);
CREATE FUNCTION fanpage_publish_v45.snapshot(i fanpage.content_items) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT jsonb_build_object('title',i.title,'body',i.body,'content_type',i.content_type,'platform',i.platform,'media_assets',i.media_assets,'metadata',i.metadata,'source_notes',i.source_notes,'tags',i.tags,'scheduled_at',i.scheduled_at,'approved_by',i.approved_by,'approved_at',i.approved_at);
$$;
CREATE TABLE fanpage_publish_v45.jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 content_id uuid NOT NULL REFERENCES fanpage.content_items(id) ON DELETE RESTRICT,
 approval_id uuid NOT NULL UNIQUE REFERENCES fanpage.approval_events(id) ON DELETE RESTRICT,
 snapshot jsonb NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','reserved','sending','scheduled','uncertain','published','cancel_requested','canceling','cancelled','blocked')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 1),
 remote_id text UNIQUE,
 photo_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
 reason text,
 next_check_at timestamptz NOT NULL DEFAULT now(),
 permalink text,
 verified_published_at timestamptz,
 revision bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(state NOT IN ('scheduled','published','cancel_requested','canceling') OR remote_id IS NOT NULL)
);
CREATE UNIQUE INDEX one_open_publish_job ON fanpage_publish_v45.jobs(content_id) WHERE state NOT IN ('cancelled','blocked');
CREATE INDEX publish_job_queue ON fanpage_publish_v45.jobs(state,created_at);
CREATE TABLE fanpage_publish_v45.events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id uuid NOT NULL REFERENCES fanpage_publish_v45.jobs(id) ON DELETE RESTRICT,
 state text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE fanpage_publish_v45.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_publish_v45.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fanpage_publish_v45.events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA fanpage_publish_v45 FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA fanpage_publish_v45 FROM PUBLIC,anon,authenticated;
-- Guard all old APIs via a database rule. Only verified publication state changes may
-- bypass the content freeze, and no title/body/media/schedule modification is allowed.
CREATE FUNCTION fanpage_publish_v45.guard_content() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j fanpage_publish_v45.jobs;
BEGIN
 SELECT * INTO j FROM fanpage_publish_v45.jobs WHERE content_id=OLD.id AND state NOT IN ('cancelled','blocked') ORDER BY created_at DESC LIMIT 1;
 IF j.id IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'PUBLISH_JOB_LOCKED'; END IF;
 IF fanpage_publish_v45.snapshot(NEW) IS DISTINCT FROM j.snapshot THEN RAISE EXCEPTION 'PUBLISH_JOB_LOCKED'; END IF;
 IF NOT ((OLD.status='approved' AND NEW.status='scheduled' AND j.state='scheduled' AND NEW.published_at IS NULL)
 OR (OLD.status IN ('approved','scheduled') AND NEW.status='published' AND j.state='published' AND NEW.published_at IS NOT NULL)
 OR (NEW.status=OLD.status AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at)) THEN RAISE EXCEPTION 'PUBLISH_STATE_LOCKED'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fanpage_publish_v45 FROM PUBLIC,anon,authenticated;
CREATE TRIGGER v45_guard_publishing_content BEFORE UPDATE OR DELETE ON fanpage.content_items FOR EACH ROW EXECUTE FUNCTION fanpage_publish_v45.guard_content();
COMMIT;
