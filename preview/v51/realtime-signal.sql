BEGIN;
-- Only a minimal change counter is published. No post contents or KB text leave the private schema.
CREATE SCHEMA fanpage_v51_sync;
REVOKE ALL ON SCHEMA fanpage_v51_sync FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA fanpage_v51_sync TO authenticated;
CREATE TABLE fanpage_v51_sync.signals(owner_id uuid PRIMARY KEY,revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),changed_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE fanpage_v51_sync.signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fanpage_v51_sync.signals FROM PUBLIC,anon,authenticated;
GRANT SELECT ON fanpage_v51_sync.signals TO authenticated;
CREATE POLICY v51_own_signal ON fanpage_v51_sync.signals FOR SELECT TO authenticated USING(owner_id=(select auth.uid()));
CREATE FUNCTION fanpage_v51_preview.signal_item_change() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE uid uuid;
BEGIN
 uid=CASE WHEN TG_OP='DELETE' THEN OLD.owner_id ELSE NEW.owner_id END;
 INSERT INTO fanpage_v51_sync.signals AS s(owner_id) VALUES(uid)
 ON CONFLICT(owner_id) DO UPDATE SET revision=s.revision+1,changed_at=clock_timestamp();
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION fanpage_v51_preview.signal_item_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER v51_signal_item_change AFTER INSERT OR UPDATE OR DELETE ON fanpage_v51_preview.items FOR EACH ROW EXECUTE FUNCTION fanpage_v51_preview.signal_item_change();
ALTER PUBLICATION supabase_realtime ADD TABLE fanpage_v51_sync.signals;
COMMIT;
