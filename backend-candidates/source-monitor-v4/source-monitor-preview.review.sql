-- Candidate only; coordinated activation with V4 Edge after disposable regression.
BEGIN;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master) THEN RAISE EXCEPTION 'preview_locked'; END IF; END $$;
ALTER TABLE fanpage_care_v52_preview.source_checks
 ADD COLUMN fingerprint_scheme text NOT NULL DEFAULT 'legacy-raw-v3' CHECK(fingerprint_scheme IN ('legacy-raw-v3','utf8-html-transport-v4')),
 ADD COLUMN transport_hash text CHECK(transport_hash IS NULL OR transport_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN transport_kind text CHECK(transport_kind IS NULL OR transport_kind='decoded_utf8');
ALTER TABLE fanpage_care_v52_preview.research_queue
 ADD COLUMN fingerprint_scheme text NOT NULL DEFAULT 'legacy-raw-v3' CHECK(fingerprint_scheme IN ('legacy-raw-v3','utf8-html-transport-v4')),
 ADD COLUMN transport_hash text CHECK(transport_hash IS NULL OR transport_hash ~ '^[a-f0-9]{64}$'),
 ADD COLUMN transport_kind text CHECK(transport_kind IS NULL OR transport_kind IN ('decoded_utf8','http_bytes')),
 ADD COLUMN final_url text CHECK(final_url IS NULL OR final_url ~ '^https://(www[.])?tpb[.]vn/[^[:space:]]*$');
CREATE FUNCTION fanpage_care_v52_preview.source_fingerprint_v4(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $$
 SELECT CASE WHEN n='' OR octet_length(value)>2000000 THEN NULL ELSE pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(n,'UTF8')),'hex') END FROM (SELECT replace(replace(CASE WHEN left(value,1)=chr(65279) THEN substr(value,2) ELSE value END,chr(13)||chr(10),chr(10)),chr(13),chr(10)) n) normalized
$$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.source_fingerprint_v4(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.refresh_research_queue() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO fanpage_care_v52_preview.research_queue(source_id,source_url,reason,checked_at,snapshot_hash,fingerprint_scheme,transport_hash,transport_kind,final_url)
 SELECT s.source_id,s.source_url,CASE
  WHEN e.checked_at IS NULL OR e.checked_at<now()-interval '36 hours' OR e.checked_at>now() OR e.snapshot_hash IS NULL OR e.final_url IS NULL THEN 'source_unavailable'
  WHEN m.checked_at>=e.checked_at AND (m.content_hash IS NULL OR m.checked_at>now()) THEN 'source_unavailable'
  WHEN m.checked_at>=e.checked_at AND m.content_hash IS DISTINCT FROM e.snapshot_hash THEN 'source_changed'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.status='approved' AND k.visibility='public' AND k.source_hash=e.snapshot_hash AND k.scope->>'source_fingerprint_scheme'='utf8-html-transport-v4' AND k.scope->>'source_final_url'=e.final_url AND k.approved_by IS NOT NULL AND k.valid_from<=now() AND k.valid_until>now() AND k.scope->>'general'='true' AND k.scope->>'conditions_verified'='true' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true' AND k.scope->>'review_required' IS DISTINCT FROM 'true' AND NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge n WHERE n.family_id=k.family_id AND n.version>k.version)) THEN 'covered'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.status='pending' AND k.visibility='public' AND k.source_hash=e.snapshot_hash AND k.scope->>'source_fingerprint_scheme'='utf8-html-transport-v4' AND k.scope->>'source_final_url'=e.final_url AND NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge n WHERE n.family_id=k.family_id AND n.version>k.version)) THEN 'awaiting_review'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.visibility='public' AND k.status IN ('approved','pending')) THEN 'source_changed'
  ELSE 'knowledge_gap' END,e.checked_at,e.snapshot_hash,'utf8-html-transport-v4',e.transport_hash,e.transport_kind,e.final_url
 FROM fanpage_care_v52_preview.monitored_sources() s
 LEFT JOIN fanpage_care_v52_preview.research_queue e ON e.source_id=s.source_id AND e.source_url=s.source_url AND e.fingerprint_scheme='utf8-html-transport-v4' AND e.transport_kind='http_bytes' AND e.final_url IS NOT NULL
 LEFT JOIN LATERAL (
  SELECT x.checked_at,x.content_hash FROM fanpage_care_v52_preview.source_checks x
  WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.fingerprint_scheme='utf8-html-transport-v4' AND x.checked_at IS NOT NULL AND x.state<>'requested'
  ORDER BY x.checked_at DESC,CASE WHEN x.content_hash IS NULL THEN 0 ELSE 1 END,x.request_id DESC LIMIT 1
 ) m ON true
 ON CONFLICT(source_id) DO UPDATE SET source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,fingerprint_scheme=excluded.fingerprint_scheme,transport_hash=excluded.transport_hash,transport_kind=excluded.transport_kind,final_url=excluded.final_url,refreshed_at=now();
 WITH held AS (
  UPDATE fanpage_care_v52_preview.knowledge k SET scope=k.scope||'{"conditions_verified":false,"source_monitor_hold":true,"review_required":true}'::jsonb
  FROM fanpage_care_v52_preview.research_queue q WHERE k.source_url=q.source_url AND k.status='approved' AND k.visibility='public' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true'
  AND (q.reason IN ('source_unavailable','source_changed') OR k.scope->>'source_fingerprint_scheme' IS DISTINCT FROM 'utf8-html-transport-v4' OR k.scope->>'source_final_url' IS DISTINCT FROM q.final_url OR k.source_hash IS DISTINCT FROM q.snapshot_hash) RETURNING k.id
 ) INSERT INTO fanpage_care_v52_preview.audit(action,actor,entity,reason_code) SELECT 'knowledge_source_hold',NULL,id,'source_monitor_v4_evidence_mismatch' FROM held;
END $$;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.collect_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s record; r record; h text; prior text; ns text; response_exists boolean; n integer:=0;
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 FOR s IN SELECT x.day_vn,x.source_id,x.source_url,x.request_id,x.created_at,m.marker FROM fanpage_care_v52_preview.source_checks x JOIN fanpage_care_v52_preview.monitored_sources() m ON m.source_id=x.source_id AND m.source_url=x.source_url WHERE x.state='requested' ORDER BY x.day_vn,x.source_id LIMIT 27 FOR UPDATE OF x LOOP
  SELECT status_code,content_type,content,timed_out,error_msg,created INTO r FROM net._http_response WHERE id=s.request_id;
  response_exists:=FOUND;
  IF NOT response_exists AND s.created_at>=now()-interval '30 minutes' THEN CONTINUE; END IF;
  h:=NULL; prior:=NULL; ns:='unavailable';
  IF response_exists AND r.created>=s.created_at AND r.created<=now() AND r.status_code=200 AND NOT coalesce(r.timed_out,false) AND r.error_msg IS NULL AND coalesce(r.content_type,'') ILIKE '%text/html%' AND octet_length(coalesce(r.content,'')) BETWEEN 1 AND 2000000 AND coalesce(r.content,'') ~* s.marker THEN
   h:=fanpage_care_v52_preview.source_fingerprint_v4(r.content);
   SELECT x.content_hash INTO prior FROM fanpage_care_v52_preview.source_checks x WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.day_vn<s.day_vn AND x.fingerprint_scheme='utf8-html-transport-v4' AND x.content_hash IS NOT NULL ORDER BY x.day_vn DESC LIMIT 1;
   ns:=CASE WHEN h IS NULL THEN 'unavailable' WHEN prior IS NULL THEN 'baseline' WHEN prior=h THEN 'unchanged' ELSE 'changed_review' END;
  END IF;
  UPDATE fanpage_care_v52_preview.source_checks SET state=ns,http_status=CASE WHEN response_exists THEN r.status_code ELSE NULL END,content_hash=h,checked_at=CASE WHEN response_exists AND r.created>=s.created_at AND r.created<=now() THEN r.created ELSE now() END,fingerprint_scheme='utf8-html-transport-v4',transport_hash=CASE WHEN h IS NULL THEN NULL ELSE encode(sha256(convert_to(r.content,'UTF8')),'hex') END,transport_kind=CASE WHEN h IS NULL THEN NULL ELSE 'decoded_utf8' END WHERE day_vn=s.day_vn AND source_id=s.source_id;
  n:=n+1;
 END LOOP;
 IF n>0 THEN PERFORM fanpage_care_v52_preview.refresh_research_queue(); END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.refresh_research_queue(),fanpage_care_v52_preview.collect_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
-- Existing request_source_checks_v3 and 9/day cap unchanged. No runtime call or cron.
COMMIT;
