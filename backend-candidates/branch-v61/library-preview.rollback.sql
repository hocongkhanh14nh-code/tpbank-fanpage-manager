BEGIN;
-- Keep shared daily cap and history; stop new branch source reservations. Disable the Edge/UI separately.
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.branch_claim_sources() RETURNS TABLE(topic text,claim_day date,claimed_at timestamptz) LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT NULL::text,NULL::date,NULL::timestamptz WHERE false $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.branch_claim_sources() FROM PUBLIC,anon,authenticated,service_role;
UPDATE fanpage_care_v52_preview.branch_source_versions SET held=true WHERE current;
COMMIT;