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
