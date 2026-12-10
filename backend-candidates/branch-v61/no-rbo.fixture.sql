BEGIN;
CREATE TEMP TABLE lead_reviews(id int primary key,assigned_rbo uuid,suggested_rbo uuid,state text) ON COMMIT DROP;
CREATE TEMP TABLE rbo_roster(id int) ON COMMIT DROP;
CREATE TEMP TABLE verified_link(id int) ON COMMIT DROP;
CREATE TEMP TABLE fixture_queue(id int) ON COMMIT DROP;
INSERT INTO pg_temp.lead_reviews VALUES(1,'00000000-0000-4000-8000-000000000001',NULL,'assigned');
INSERT INTO pg_temp.verified_link VALUES(1);
INSERT INTO pg_temp.fixture_queue VALUES(1);
-- Disable individual assignments, preserve historical records.
CREATE FUNCTION pg_temp.branch_no_rbo_lead() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.assigned_rbo IS NOT NULL OR NEW.suggested_rbo IS NOT NULL OR NEW.state IN ('assigned','accepted') THEN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.assigned_rbo IS DISTINCT FROM OLD.assigned_rbo AND NEW.assigned_rbo IS NOT NULL OR NEW.suggested_rbo IS DISTINCT FROM OLD.suggested_rbo AND NEW.suggested_rbo IS NOT NULL OR NEW.state IN ('assigned','accepted') THEN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION pg_temp.branch_no_rbo_write() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$ BEGIN RAISE EXCEPTION 'BRANCH_RBO_DISABLED' USING ERRCODE='23514'; END $$;
REVOKE ALL ON FUNCTION pg_temp.branch_no_rbo_lead(),pg_temp.branch_no_rbo_write() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER branch_no_rbo_lead BEFORE INSERT OR UPDATE ON pg_temp.lead_reviews FOR EACH ROW EXECUTE FUNCTION pg_temp.branch_no_rbo_lead();
CREATE TRIGGER branch_no_rbo_roster BEFORE INSERT OR UPDATE ON pg_temp.rbo_roster FOR EACH ROW EXECUTE FUNCTION pg_temp.branch_no_rbo_write();
CREATE TRIGGER branch_no_rbo_link BEFORE INSERT OR UPDATE ON pg_temp.verified_link FOR EACH ROW EXECUTE FUNCTION pg_temp.branch_no_rbo_write();
CREATE TRIGGER branch_no_rbo_fixture BEFORE INSERT OR UPDATE ON pg_temp.fixture_queue FOR EACH ROW EXECUTE FUNCTION pg_temp.branch_no_rbo_write();

DO $$ BEGIN
 BEGIN INSERT INTO pg_temp.lead_reviews VALUES(2,'00000000-0000-4000-8000-000000000001',NULL,'assigned');RAISE EXCEPTION 'allowed new assignment';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN INSERT INTO pg_temp.lead_reviews VALUES(2,NULL,'00000000-0000-4000-8000-000000000001','pending');RAISE EXCEPTION 'allowed suggestion';EXCEPTION WHEN check_violation THEN NULL;END;
 INSERT INTO pg_temp.lead_reviews VALUES(2,NULL,NULL,'pending');
 BEGIN UPDATE pg_temp.lead_reviews SET assigned_rbo='00000000-0000-4000-8000-000000000001' WHERE id=2;RAISE EXCEPTION 'allowed update assignment';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE pg_temp.lead_reviews SET state='accepted' WHERE id=1;RAISE EXCEPTION 'allowed old assignment acceptance';EXCEPTION WHEN check_violation THEN NULL;END;
 UPDATE pg_temp.lead_reviews SET state='closed' WHERE id=1;
 IF (SELECT assigned_rbo IS NULL FROM pg_temp.lead_reviews WHERE id=1) THEN RAISE EXCEPTION 'history lost';END IF;
 BEGIN INSERT INTO pg_temp.rbo_roster VALUES(1);RAISE EXCEPTION 'allowed roster';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN INSERT INTO pg_temp.verified_link VALUES(2);RAISE EXCEPTION 'allowed link';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE pg_temp.verified_link SET id=2 WHERE id=1;RAISE EXCEPTION 'allowed relink';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN INSERT INTO pg_temp.fixture_queue VALUES(2);RAISE EXCEPTION 'allowed fixture';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE pg_temp.fixture_queue SET id=2 WHERE id=1;RAISE EXCEPTION 'allowed fixture transition';EXCEPTION WHEN check_violation THEN NULL;END;
 UPDATE pg_temp.lead_reviews SET state='closed' WHERE id=2;
END $$;
ROLLBACK;