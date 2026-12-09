-- Before any V4 evidence only. Pause review operations and restore the V2 Edge in the same controlled window.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM fanpage_care_v52_preview.source_checks WHERE fingerprint_scheme='utf8-html-transport-v4')
 OR EXISTS(SELECT 1 FROM fanpage_care_v52_preview.research_queue WHERE fingerprint_scheme='utf8-html-transport-v4')
 OR EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge WHERE scope->>'source_fingerprint_scheme'='utf8-html-transport-v4')
 THEN RAISE EXCEPTION 'V4_EVIDENCE_EXISTS_DO_NOT_DOWNGRADE'; END IF;
END $$;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.refresh_research_queue() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO fanpage_care_v52_preview.research_queue(source_id,source_url,reason,checked_at,snapshot_hash)
 SELECT s.source_id,s.source_url,CASE
  WHEN e.checked_at IS NULL OR e.checked_at<now()-interval '36 hours' OR e.checked_at>now() OR e.content_hash IS NULL OR e.state='unavailable' THEN 'source_unavailable'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.status='approved' AND k.visibility='public' AND k.source_hash=e.content_hash AND k.approved_by IS NOT NULL AND k.valid_from<=now() AND k.valid_until>now() AND k.scope->>'general'='true' AND k.scope->>'conditions_verified'='true' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true') THEN 'covered'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.status='pending' AND k.visibility='public' AND k.source_hash=e.content_hash) THEN 'awaiting_review'
  WHEN EXISTS(SELECT 1 FROM fanpage_care_v52_preview.knowledge k WHERE k.source_url=s.source_url AND k.visibility='public' AND k.status IN ('approved','pending') AND k.source_hash IS DISTINCT FROM e.content_hash) THEN 'source_changed'
  ELSE 'knowledge_gap' END,e.checked_at,e.content_hash
 FROM fanpage_care_v52_preview.monitored_sources() s
 LEFT JOIN LATERAL (
  SELECT x.state,x.checked_at,x.content_hash FROM fanpage_care_v52_preview.source_checks x
  WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.checked_at IS NOT NULL AND x.state<>'requested'
  ORDER BY x.checked_at DESC LIMIT 1
 ) e ON true
 ON CONFLICT(source_id) DO UPDATE SET source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,refreshed_at=now();
 -- Stale/unavailable/mismatched evidence prevents approved Preview answers from being used.
 UPDATE fanpage_care_v52_preview.knowledge k SET scope=k.scope||'{"conditions_verified":false,"source_monitor_hold":true,"review_required":true}'::jsonb
 FROM fanpage_care_v52_preview.research_queue q WHERE k.source_url=q.source_url AND k.status='approved' AND k.visibility='public' AND k.scope->>'source_monitor_hold' IS DISTINCT FROM 'true'
 AND (q.reason='source_unavailable' OR k.source_hash IS DISTINCT FROM q.snapshot_hash);
END $$;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.collect_source_checks_v3() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s record; r record; h text; prior text; ns text; response_exists boolean; n integer:=0;
BEGIN
 PERFORM 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 FOR s IN SELECT x.day_vn,x.source_id,x.source_url,x.request_id,x.created_at,m.marker FROM fanpage_care_v52_preview.source_checks x JOIN fanpage_care_v52_preview.monitored_sources() m ON m.source_id=x.source_id AND m.source_url=x.source_url WHERE x.state='requested' ORDER BY x.day_vn,x.source_id LIMIT 27 FOR UPDATE OF x LOOP
  SELECT status_code,content_type,content,timed_out,error_msg INTO r FROM net._http_response WHERE id=s.request_id;
  response_exists:=FOUND;
  IF NOT response_exists AND s.created_at>=now()-interval '30 minutes' THEN CONTINUE; END IF;
  h:=NULL; prior:=NULL; ns:='unavailable';
  IF response_exists AND r.status_code=200 AND NOT coalesce(r.timed_out,false) AND r.error_msg IS NULL AND coalesce(r.content_type,'') ILIKE '%text/html%' AND octet_length(coalesce(r.content,'')) BETWEEN 1 AND 2000000 AND coalesce(r.content,'') ~* s.marker THEN
   h:=encode(sha256(convert_to(r.content,'UTF8')),'hex');
   SELECT x.content_hash INTO prior FROM fanpage_care_v52_preview.source_checks x WHERE x.source_id=s.source_id AND x.source_url=s.source_url AND x.day_vn<s.day_vn AND x.content_hash IS NOT NULL ORDER BY x.day_vn DESC LIMIT 1;
   ns:=CASE WHEN prior IS NULL THEN 'baseline' WHEN prior=h THEN 'unchanged' ELSE 'changed_review' END;
  END IF;
  UPDATE fanpage_care_v52_preview.source_checks SET state=ns,http_status=CASE WHEN response_exists THEN r.status_code ELSE NULL END,content_hash=h,checked_at=now() WHERE day_vn=s.day_vn AND source_id=s.source_id;
  n:=n+1;
 END LOOP;
 IF n>0 THEN PERFORM fanpage_care_v52_preview.refresh_research_queue(); END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.refresh_research_queue(),fanpage_care_v52_preview.collect_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
-- Retain additive columns and helper for safe history preservation.
COMMIT;
