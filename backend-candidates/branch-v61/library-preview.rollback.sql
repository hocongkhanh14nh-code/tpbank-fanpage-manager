BEGIN;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.request_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d date:=(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date; s record; rid bigint; n integer:=0;
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 FOR s IN SELECT * FROM fanpage_care_v52_preview.monitored_sources() LOOP
  IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.source_checks x WHERE x.day_vn=d AND x.source_id=s.source_id) THEN
   rid:=net.http_get(s.source_url,'{}'::jsonb,'{"Accept":"text/html","Accept-Language":"vi-VN,vi;q=0.9"}'::jsonb,10000);
   INSERT INTO fanpage_care_v52_preview.source_checks(day_vn,source_id,source_url,request_id) VALUES(d,s.source_id,s.source_url,rid);
   n:=n+1;
  END IF;
 END LOOP;
 RETURN n;
END $$;

REVOKE ALL ON FUNCTION fanpage_care_v52_preview.request_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
-- Retain the new private tables and history. Disable future sync without deleting records.
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.branch_claim_sources() RETURNS TABLE(topic text) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT NULL::text WHERE false $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.branch_claim_sources() FROM PUBLIC,anon,authenticated,service_role;
COMMIT;