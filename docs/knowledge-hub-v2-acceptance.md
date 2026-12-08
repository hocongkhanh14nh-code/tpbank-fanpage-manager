# Kho tri thức AI V2.0 — acceptance record
Baseline: c96a44093b16cf8b0e8b6e23f22bd26c06b46580 (Netlify production/main).
Scope: frontend, synthetic lab only, no merge, no migrations, no real writes, no paid AI.
Preview entry: customer-service-v1/knowledge-v2-preview.html. Only project deploy-preview origins; CSP connect-src 'none'; in-memory data resets on refresh. Do not enter real customer information. Authenticated knowledge.html keeps prior exact origin allowlist; a new preview backend is NOT authorized automatically.
| Module | Delivery | Outstanding |
|---|---|---|
| M01 overview | current count, coverage, review-due summary on refresh | live realtime transport not implemented |
| M02 library | four tabs, existing groups, accent-folded search/filters | device QA |
| M03 detail | collapsed content/source/version, history filter | full audit timeline depends on server |
| M04 approval | visible-only batch max 8, list confirmation, date bounds, existing id/hash API | real role and atomic transaction verification |
| M05 sources | grouped by question, distinct IDs retained, invalid domains blocked | backend source dedup not performed |
| M06 import | existing OCR/document center link; permissions retained | upload regression not run |
| M07 research | existing verify/propose retained, quality link | automatic research jobs not implemented |
| M08 retrieval | existing action retained, busy guard | live endpoint validation |
| M09 routing | existing no-send/no-external guards retained | test actual endpoint |
| M10 feedback | existing review actions in collapsible panel | test actual endpoint |
| M11 history | existing versions and draft history retained, operations link | dedicated audit-log viewer not implemented |
| M12 PWA/security | safe-area layout, network status, stale-session guard, strict lab isolation | real iOS, Android, browser cache and role tests |
Regression: tests/knowledge-hub-v2.mock.test.mjs reads actual files and runs with a mock DOM/transport; does not contact Supabase. Tested in isolated JS runtime; not a browser or full system CI.
Release: NO-GO until browser/real device and backend tests, SSO and origin review, billing check, and Owner approval. No production changes.

## Phase 2 — approved design retained
- M01: opt-in 60-second read-only foreground snapshot refresh, not Supabase Realtime push; skips hidden page, offline, busy, focused inputs and open review/selected items, and rechecks editing before applying results. Off by default. No background jobs.
- M07: queue from existing source/knowledge list, classifies pending, gap, due and covered. Synthetic lab can simulate a changed source once, keeping previously eligible version and new version pending. No live autonomous scheduler or external AI calls.
- M11: dedicated session-only confirmation journal in existing Tools tab; no actor identity, customer data or storage; clears at logout. Durable server audit remains outstanding.
- Corrected old browser tests to open approved disclosures and select review tab before asserting original behavior. Added browser test for synthetic research and journal with zero intercepted API calls.
- Isolated JS checks on source: 141 mock assertions per entry, 16 new operational checks. Browser CI status must be checked on final SHA.
- No migrations, real backend writes, merge or Production. Existing origin restrictions remain; live backend permission/transaction test and device QA are still required.

## Phase 3 — backend readiness, 2026-12-08
- Verified baseline CI #311 (run 48109250979) succeeded on 0b04498b, including original browser regressions.
- Read-only metadata inspection of existing shared Supabase STAGING project: production care schema fanpage_care_v1 and isolated fanpage_care_v52_preview. Both have knowledge/audit/research_queue/source_checks tables, RLS enabled and no direct SELECT/INSERT privileges for browser roles as checked (anon SELECT, authenticated SELECT/INSERT). No role, schema, data, migration or schedule was changed.
- Existing daily jobs on Dec 8 Vietnam time: source request 08:00, collect 08:10, research 08:20 and prepare drafts 08:25, all succeeded. Source checks: 5 changed_review, 3 unchanged, 1 unavailable. Queue: 5 source_changed, 2 awaiting_review, 1 knowledge_gap, 1 source_unavailable. Job success does not mean every source is verified. Existing prepare_research_drafts function creates public system proposals marked review_required, conditions_verified=false, and skips latest pending/rejected/revoked rows. Do not duplicate cron or auto-approve.
- Existing persistent audit: 64 total events in production care schema, 11 in isolated preview at inspection. 36 production events matched five allowlisted knowledge actions; not all audit entries concern knowledge. No individual audit records or actors fetched.
- E01: private signal-only Realtime SQL review candidate and client adapter in backend-candidates/knowledge-hub-v2. SQL not in migration directory and not applied. No raw row publication, no direct data grants. Need isolated local migration test, role revocation/reconnect, quota and CSP/client integration before enabling; do not assume actual Realtime is working.
- E02: existing daily research scheduler verified, no duplicate job created. Existing unavailable/changed sources remain for reviewer; do not approve without source evidence. UI still uses phase-2 lab.
- E03: existing persistent audit reused. New read-only endpoint candidate returns only allowlisted action/timestamp (max 100); authenticates via server auth and member role; fixed Preview schema and exact Preview origin; read-only transaction, no model or send. Not deployed; not connected to frontend.
- E04: executed 31 candidate JS tests (policy and mocked private signal transport); query shape for 32-char snapshot revision verified read-only against preview schema. Real endpoint/CORS/role, SQL trigger and iOS checks remain outstanding.
- E05: prior CI verified PASS; new commit requires own CI. Source tests: node tests/knowledge-hub-v2-backend-candidate.test.mjs.
- Decision: keep approved design and Production untouched. Candidates are review-only, not active backend; no additional cloud project, no migration or scheduler activation. Billing usage not available. Preview/backend release remains NO-GO until actual isolated environment and permission tests. 

## Phase 4 — final Preview integration and release gate
- The existing organization plan is Free; no new projects, branches, AI calls, or upgrades. Account usage/invoice is not exposed by connector.
- Deployed a separate read-only Edge Function fanpage-knowledge-hub-v2-preview (JWT required, fixed Preview #24 origin and isolated schema, no production endpoint changed). Added Owner/Admin authenticated read-only acceptance page: customer-service-v1/knowledge-backend-preview.html. Credentials and tokens are not persisted by this page; server authorizes on every read. API returns only bounded research source IDs/status and action/timestamp audit rows. No customer records.
- Realtime client wired to an opt-in private channel with pinned local SDK, no external runtime CDN, no row payload, stop on hide/offline/logout/expiry, foreground read fallback. SQL review candidate remains NOT APPLIED to shared Supabase project. Do not enable until exact SQL passes isolated PostgreSQL and authorized channel tests. The real authenticated Owner/Admin browser flow is not proven by intercept-only tests.
- Added dedicated isolated PostgreSQL workflow and browser tests (mocked auth/read-only calls, denied role, wrong origin). No production migration, no merge, no Production. 
- Release sequence (after verification and explicit authorization): verify baseline/main and final CI SHA, approve narrowly scoped preview signal policy/trigger only after DB tests, verify channel and roles in authenticated Preview, verify actual iOS/Android, prepare and review production-specific endpoint/schema/topic and UI route (no implicit promotion of Preview auth or data), confirm rollback and quota, then explicit Owner approval before merge/deploy.
- Remaining release blockers: local SQL workflow and new full regression results; actual authenticated Preview; actual realtime authorization; device acceptance; production adapter/migration review. If any blocker remains, status is NO-GO, not merely awaiting approval.

## Phase 5 — remaining technical gates (2026-12-09 Vietnam)
- Prior phase SQL acceptance: run 48114920009 PASS (disposable PostgreSQL). Prior full UI regression: run 48114920044 FAIL on wrong-origin pageshow message only; corrected message consistently, retained denied login.
- Strengthened preview and production candidate policies: both connection topic and message row topic must match; no client INSERT or data-table grants. Added two-scope SQL fixture with unrelated row and cross-topic assertions. Production uses a separate schema helper, topic, endpoint file and exact origin; no production activation.
- Production read-only backend panel and main library integration prepared on PR only. Private signal invalidates only; existing authorized list API reloads, skips review in progress, foreground only, 60-second fallback, stop on offline/hide/logout. Automated reads no longer refresh the user's idle timestamp; role denial on list clears session. 
- Preview read-only endpoint already deployed with JWT required; preview page fixed-origin and fixed endpoint. Production read-only endpoint candidate production.ts is not deployed. New mobile-browser-contract workflow runs actual Chromium and WebKit engines at mobile viewport with intercepted transport; not physical iPhone/Android or real Supabase Auth.
- Source regression run in isolated JS runtime: 144 assertions each for library and lab (288 total), 31 backend policy/adapter assertions; no real writes. Full CI for final commit still required. 
- Realtime SQL candidates are NOT automatically applied. Preview-only migration may be activated only after exact SQL tests, verified project scope, no global Realtime settings modification, explicit permitted Preview scope and rollback plan. Production migration is separate and always requires explicit Production authorization.
- Rollback SQL for each scope: drop trigger knowledge_hub_v2_signal from its corresponding care knowledge table; drop trigger knowledge_hub_v2_research_signal from corresponding research_queue table; drop exact knowledge_hub_v2_preview_receive or knowledge_hub_v2_production_receive policy from realtime.messages; drop signal_change() and can_receive() from matching private schema; drop empty matching schema (no CASCADE). Do not remove any business rows or other policies; use reviewed transaction. Roll back UI by revert of approved PR commits, not by restoring an unrelated deploy.
- Release order: verify CI/Netlify exact SHA, authenticated Preview (Owner/Admin read; RBO/anonymous denied; live private channel), actual mobile session, quota review; obtain explicit Owner release approval; deploy production-specific read-only endpoint and reviewed migration in controlled sequence; merge only with approval; smoke-test existing workflows and retain ability to revert. Existing cron jobs remain untouched.
