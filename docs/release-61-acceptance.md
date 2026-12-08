# Release gate — 61 items (A/B/D/E only)
Owner requested Production on 2026-12-08. This authorizes release after acceptance; does not waive safety, bank data authorization, or verification gates. PR #19 / all 14 Agent Command Center work explicitly excluded.
## Baseline
Production commit e9277a692117368c566ea85d904b1eaa7c702163; integrate PR #17 (97e3f9a) and PR #18 (6fedc14) only. Check main immediately before any release; do not include concurrent #19 without independent authorization.
## Gates
- A01–A20: shared semantic care, context, approved knowledge, safe public/private response, consent handoff/RBO, learning proposals, independent 200-case real-model evaluation >=95% per channel, budget atomicity and real delivery. Synthetic tests are not real-model acceptance. External customer-data authorization is not implied by release authorization.
- B01–B16: internal scheduling, atomic queue/reschedule, direct post at due time, verified result, legacy reconciliation/cancel, single retry-safe workflow, cron cadence, actual test page and QR recovery. Confirm no duplicate via other tools before recovery. Do not automatically republish a legacy unqueued post.
- D01–D07: Netlify SSO scope non-production only after access review; retain Supabase authorization, exact isolated QA origin, test iPhone standalone login, refresh and logout.
- E01–E18: preserve Marketing Studio 1.3 and Customer Service & Sales 1.0, original images, roles, draft/edit/review/lifecycle, plan/calendar/analytics, mobile swipe, safe messaging, costs, data, rollback. Do not introduce FAIL bypass.
## Current candidate
Combined source of PR17+18, new scheduler version handshake, retained local read-only diagnostics, updated browser regression to exercise new scheduling behavior. No deployment or production config changes. CI and isolated database/Meta test still required. Scheduler actual server rollout must be coordinated with frontend and cron; old queued/remote jobs must remain distinguishable. No automatic release on CI alone.

## Concurrent Production update
Production advanced to c96a440 at 19:11:36 VN due to independent PR19 work. The current release candidate starts from that commit and preserves its existing files; no new Agent Center requirements are part of this scope. PR20 is superseded due to its outdated baseline.
