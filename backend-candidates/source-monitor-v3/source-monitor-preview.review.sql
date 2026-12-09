-- CANDIDATE ONLY: apply only after disposable PostgreSQL regression and quota review.
-- Never apply to fanpage_care_v1 or enable cron automatically.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM fanpage_care_v52_preview.controls WHERE id AND learning AND verify_online AND NOT live_enabled AND simulation_master) THEN RAISE EXCEPTION 'preview_locked'; END IF;
END $$;
-- Old evidence has no recorded URL. Preserve it but do not attribute its hash to a new URL.
ALTER TABLE fanpage_care_v52_preview.source_checks ADD COLUMN IF NOT EXISTS source_url text CHECK(source_url IS NULL OR source_url LIKE 'https://tpb.vn/%');
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.monitored_sources()
RETURNS TABLE(source_id text,source_url text,marker text) LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 VALUES ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','So sánh sản phẩm tiết kiệm'),
 ('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','vay.*kinh doanh|vay vốn kinh doanh'),
 ('card-product','https://tpb.vn/khach-hang-ca-nhan/the','Thẻ tín dụng quốc tế TPBank'),
 ('account-product','https://tpb.vn/quy-dinh-su-dung','mở và sử dụng tài khoản thanh toán'),
 ('account-shopname','https://tpb.vn/tin-tuc/tin-tpbank/chon-tai-khoan-shop-name-tron-trieu-don','Shopname|SHOPNAME|Shop Name')
$$;
-- Explicit authorized invocation only: at most 9 GETs/day, with hardcoded official targets.
CREATE FUNCTION fanpage_care_v52_preview.request_source_checks_v3() RETURNS integer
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
-- Source evidence alone cannot approve knowledge. Match exact URL and content hash.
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
CREATE FUNCTION fanpage_care_v52_preview.collect_source_checks_v3() RETURNS integer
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
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.monitored_sources(),fanpage_care_v52_preview.refresh_research_queue(),fanpage_care_v52_preview.request_source_checks_v3(),fanpage_care_v52_preview.collect_source_checks_v3() FROM PUBLIC,anon,authenticated,service_role;
-- No runtime call, no backfill, no scheduled job, no automatic approval.
COMMIT;
