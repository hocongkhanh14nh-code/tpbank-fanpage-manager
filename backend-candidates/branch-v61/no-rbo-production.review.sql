BEGIN;

CREATE FUNCTION fanpage_branch_care.block_rbo_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.state IN ('assigned','accepted') THEN
  RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514';
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.assigned_rbo IS NOT NULL OR NEW.suggested_rbo IS NOT NULL THEN
   RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.assigned_rbo IS DISTINCT FROM OLD.assigned_rbo
    OR NEW.suggested_rbo IS DISTINCT FROM OLD.suggested_rbo THEN
  RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION fanpage_branch_care.block_rbo_roster()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514';
END $$;

CREATE TRIGGER branch_no_rbo_lead BEFORE INSERT OR UPDATE ON fanpage_care_v1.lead_reviews
FOR EACH ROW EXECUTE FUNCTION fanpage_branch_care.block_rbo_assignment();
CREATE TRIGGER branch_no_rbo_roster BEFORE INSERT OR UPDATE ON fanpage_care_v1.rbo_roster
FOR EACH ROW EXECUTE FUNCTION fanpage_branch_care.block_rbo_roster();
REVOKE ALL ON FUNCTION fanpage_branch_care.block_rbo_assignment(),fanpage_branch_care.block_rbo_roster()
FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
