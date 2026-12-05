# Publishing V4.3 — release gate (not live)
## Verified findings
- fanpage-ai v15 approval only changes internal status. No Graph publish action.
- meta-connect v8 reads account and posts. No publish action.
- fanpage-care-v37 v4 exposes owner-only read-only schedule_diagnostics. No automatic scheduling.
- Current save_content rejects published/archived but not scheduled: must fix before enabling real publishing.
- Historic approved rows do not establish a confirmed external schedule. Never backfill them automatically.
## Source-only implementation
- publishing-v43.js: read-only comparison of scheduled time. An equal time is a candidate, not identity.
- fanpage-publish-v43/policy.js and transport.js: candidate provider layer; no deployed endpoint, no credentials, no actual writes.
- Provider contract: temporary unpublished photos, scheduled feed published=false, verify Page post ID, exact message and time via GET. Unknown results stop, never retry.
## Required integration before live
1. Private publishing jobs with unique content ID / snapshot hash, RLS, no client grants; durable reserve before any outbound writes. Lock content + account, validate latest approval event and approved snapshot, verify storage bytes SHA-256, reject stale revision or missing image. No raw token in logs.
2. Guard all existing save/reschedule/archive/review paths while job is reserved, uncertain, scheduled or published. Explicit cancellation uses known external ID and confirmed remote state. Record all transitions, including photo IDs, errors, post ID, cancellation. Uncertain results require read-only reconciliation, never automatic replay.
3. Owner explicit authorization for scheduled post (exact content + image + Vietnam time), separate from historical approval; optional future auto-schedule policy only after approved opt-in. Do not send in Preview. No immediate publish fallback. Verify Meta permission and direct scheduled/published lists, check Metricool separately for duplicates.
4. Confirm Meta accepted exact schedule and post ID; only then mark scheduled. Confirm actual published status and permalink before published. Provide retry/reconciliation without duplicate send; handle partial photo uploads, expired token, remote cancellation, stale versions and duplicate user clicks.
5. Test via isolated non-production Page and real device before live, verify credit budget, rollback, owner signoff. No live migration or deploy authorized by this branch alone.
## Rollback
Production unchanged. Leave current main untouched. Revert candidate branch if needed; no data migration or provider mutation occurred.
