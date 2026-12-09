-- Only in an approved maintenance window, with all writes paused.
-- Never revert to the legacy worker with unresolved internal or in-flight jobs.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM fanpage_publish_v45.jobs WHERE reason LIKE 'INTERNAL_%' AND state IN ('queued','reserved','sending','uncertain','scheduled','cancel_requested','canceling'))
 OR EXISTS(SELECT 1 FROM fanpage_publish_v45.jobs WHERE state IN ('reserved','sending','canceling','uncertain'))
 THEN RAISE EXCEPTION 'JOBS_REQUIRE_RECONCILIATION'; END IF;
 IF EXISTS(SELECT 1 FROM fanpage_publish_v45.settings WHERE singleton AND auto_enabled)
 THEN RAISE EXCEPTION 'PAUSE_PUBLISHING_BEFORE_ROLLBACK'; END IF;
END $$;
DROP TRIGGER IF EXISTS require_internal_reschedule ON fanpage.content_items;
DROP FUNCTION IF EXISTS fanpage_publish_v45.require_internal_reschedule();
COMMIT;
