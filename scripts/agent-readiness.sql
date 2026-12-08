-- Read-only aggregated operational readiness. No raw records, IDs, free text, secrets, URLs, or customer content.
-- Execute only against explicitly authorized database, using a read-only role with narrow view access.
-- No SQL migration, no mutation, no network request from this query.
WITH m AS (SELECT date_trunc('month',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS d)
SELECT
 (SELECT auto_enabled FROM fanpage_publish_v45.settings WHERE singleton) AS publishing_enabled,
 (SELECT last_tick IS NOT NULL AND last_tick>=now()-interval '5 minutes' FROM fanpage_publish_v45.settings WHERE singleton) AS worker_recent,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='queued' AND next_check_at<now()-interval '15 minutes') AS overdue_queued,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state IN ('reserved','sending','canceling') AND updated_at<now()-interval '5 minutes') AS stuck_jobs,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='uncertain') AS uncertain_jobs,
 (SELECT count(*) FROM fanpage_publish_v45.jobs WHERE state='scheduled') AS legacy_remote_scheduled,
 (SELECT count(*) FROM fanpage_publish_v45.metricool_handoffs WHERE released_at IS NULL) AS active_metricool_handoffs,
 (SELECT count(*) FROM (SELECT content_id FROM fanpage_publish_v45.jobs WHERE state NOT IN ('cancelled','blocked') GROUP BY content_id HAVING count(*)>1) d) AS duplicate_open_groups,
 (SELECT live_enabled FROM fanpage_care_v1.controls WHERE id) AS full_ai_enabled,
 (SELECT enabled FROM fanpage_care_v1.faq_live_controls WHERE id) AS faq_enabled,
 (SELECT cap_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS cap_vnd,
 (SELECT spent_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS spent_vnd,
 (SELECT reserved_vnd FROM fanpage_care_v1.monthly_budget,m WHERE month_start=m.d) AS reserved_vnd,
 (SELECT count(*) FROM fanpage_care_v1.providers WHERE enabled AND data_authorized AND price_valid_until>now() AND approved_by IS NOT NULL AND approved_at IS NOT NULL) AS eligible_providers,
 (SELECT count(*) FROM fanpage_care_v1.reservations,m WHERE month_start=m.d AND settled_at IS NULL) AS unsettled_reservations;
