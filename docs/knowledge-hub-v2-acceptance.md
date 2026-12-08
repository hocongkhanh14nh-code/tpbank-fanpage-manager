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
