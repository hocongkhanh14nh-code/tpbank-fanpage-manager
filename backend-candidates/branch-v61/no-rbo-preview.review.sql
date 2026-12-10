BEGIN;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND simulation_master AND NOT live_enabled) THEN RAISE EXCEPTION 'preview_locked';END IF;END $$;
-- Disable individual assignments, preserve historical records.
CREATE FUNCTION fanpage_care_v52_preview.branch_no_rbo_lead() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.assigned_rbo IS NOT NULL OR NEW.suggested_rbo IS NOT NULL OR NEW.state IN ('assigned','accepted') THEN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.assigned_rbo IS DISTINCT FROM OLD.assigned_rbo AND NEW.assigned_rbo IS NOT NULL OR NEW.suggested_rbo IS DISTINCT FROM OLD.suggested_rbo AND NEW.suggested_rbo IS NOT NULL OR NEW.state IN ('assigned','accepted') THEN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION fanpage_care_v52_preview.branch_no_rbo_write() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$ BEGIN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.branch_no_rbo_lead(),fanpage_care_v52_preview.branch_no_rbo_write() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER branch_no_rbo_lead BEFORE INSERT OR UPDATE ON fanpage_care_v52_preview.lead_reviews FOR EACH ROW EXECUTE FUNCTION fanpage_care_v52_preview.branch_no_rbo_lead();
CREATE TRIGGER branch_no_rbo_roster BEFORE INSERT OR UPDATE ON fanpage_care_v52_preview.rbo_roster FOR EACH ROW EXECUTE FUNCTION fanpage_care_v52_preview.branch_no_rbo_write();
CREATE TRIGGER branch_no_rbo_link BEFORE INSERT OR UPDATE ON fanpage_rbo_link_preview_v1.verified_link FOR EACH ROW EXECUTE FUNCTION fanpage_care_v52_preview.branch_no_rbo_write();
CREATE TRIGGER branch_no_rbo_fixture BEFORE INSERT OR UPDATE ON fanpage_rbo_link_preview_v1.fixture_queue FOR EACH ROW EXECUTE FUNCTION fanpage_care_v52_preview.branch_no_rbo_write();
COMMIT;
