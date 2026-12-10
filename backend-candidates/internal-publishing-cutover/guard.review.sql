-- Candidate only. Apply in an explicitly approved coordinated release.
-- No data backfill, no scheduler or provider writes.
BEGIN;
CREATE FUNCTION fanpage_publish_v45.require_internal_reschedule() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE i fanpage.content_items%ROWTYPE;
BEGIN
 SELECT * INTO i FROM fanpage.content_items WHERE id=NEW.id;
 IF NOT FOUND OR i.status<>'approved' OR i.platform<>'facebook' OR i.content_type<>'post' THEN
  RAISE EXCEPTION 'INTERNAL_RESCHEDULE_REQUIRED' USING ERRCODE='23514';
 END IF;
 IF i.scheduled_at IS NULL OR NOT EXISTS(
  SELECT 1 FROM fanpage_publish_v45.jobs j JOIN fanpage.approval_events a ON a.id=j.approval_id AND a.content_id=i.id
  WHERE j.content_id=i.id AND j.state='queued' AND j.reason='INTERNAL_QUEUE' AND j.attempts=0
   AND j.remote_id IS NULL AND j.photo_ids='[]'::jsonb AND j.next_check_at=i.scheduled_at
   AND j.snapshot=fanpage_publish_v45.snapshot(i) AND a.action='approved' AND a.reviewer_id=i.approved_by
   AND NOT EXISTS(SELECT 1 FROM fanpage.approval_events later WHERE later.content_id=i.id AND (later.created_at,later.id)>(a.created_at,a.id))
 ) OR EXISTS(SELECT 1 FROM fanpage_publish_v45.metricool_handoffs h WHERE h.content_id=i.id AND h.released_at IS NULL)
 THEN RAISE EXCEPTION 'INTERNAL_RESCHEDULE_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fanpage_publish_v45.require_internal_reschedule() FROM PUBLIC,anon,authenticated,service_role;
CREATE CONSTRAINT TRIGGER require_internal_reschedule AFTER UPDATE ON fanpage.content_items
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
 WHEN (OLD.status='approved' AND NEW.status='approved' AND OLD.platform='facebook' AND OLD.content_type='post' AND OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at)
 EXECUTE FUNCTION fanpage_publish_v45.require_internal_reschedule();
COMMIT;
