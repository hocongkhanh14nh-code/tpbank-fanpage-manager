# AI Agent Command Center V1.0 — isolated foundation

This branch implements a deterministic registry and incident triage policy, with an offline lab; it is not a deployed multi-agent service. All agents are disabled for real actions. No customer data, keys, free text, network calls or production mutations are supported. Preserve Marketing Studio V1.3 and Customer Service & Sales V1.0.

## Required next gates before activation
- Bank-approved processing environment and data inventory; do not transmit raw customer messages, IDs, attachments, logs or secrets to third parties. Structured aggregate allowlist only; unknown payloads fail closed. A separate independently tested local privacy processor is needed for customer content.
- Server-side roles and default-off switches, kill switch, private audit events and atomic budget reservation with monthly VND cap; no client-only authorization. Existing STAGING is shared by Production; use isolated disposable QA, not shared live schema.
- Integrate analytics/plan/drafts with existing approved knowledge and publishing flows, no duplicate scheduler. Meta results must be verified before retry, atomic idempotency, bounded attempts and unknown outcomes held for reconciliation.
- Engineering: diagnostics without raw data, root cause evidence, isolated GitHub branch/PR, independent QA, human release approval, rollback plan. No auto merge or production deploy.
- Integrate local/in-bank semantic care and sales routing only after privacy, consent, Meta scopes and approved policies verified. Never send identifiable customer content to external LLM or GitHub. No autonomous policy changes.
- Verify Preview origin and authenticated backend isolation; existing origin allowlist must not be loosened. Run browser E2E and regression/security tests, cost checks and Owner acceptance before production.

Run `node tests/agent-command-policy.test.mjs`. Lab uses synthetic cases only.

## Production-safe engineering monitor
The release can enable a GitHub Actions schedule every four hours (public repository only, read-only permissions, no external AI billing). It validates the shell manifest and checks fixed public static routes using HEAD, without credentials, query strings, customer routes or response bodies. Transient probes retry at most once. It records only aggregate status and classifies incidents. Access protection is reported as unverified, never success. It does not monitor Meta, customer conversations, database, or automatically change production. Check actual scheduled execution in GitHub Actions; CI tests use mocked responses. All other agents remain inactive until their individual release gates are met.

## Integrated runtime Preview — release hold
- Owner confirmation is required for every exact release. Do not merge, publish Production, deploy Edge Functions, modify hosted schemas, or change schedules without a new explicit confirmation. The code always denies autonomous production release.
- This candidate incorporates PR #17 and #18 source; existing production-origin allowlist remains unchanged. Use the standalone lab with synthetic scenarios and isolated CI. Do not widen origin authorization to real endpoints.
- Deterministic orchestration covers all fourteen role IDs across marketing, care, and incident pipelines; outputs are review candidates, not real model predictions. Customer data never enters this gateway. Only closed synthetic structures are accepted.
- File ledger in disposable test workspace serializes reservations, retains uncertain charges, and deduplicates run IDs. This is not the shared hosted monthly VND ledger. No paid inference.
- Narrow self-repair candidate and separate verifier cover missing approved service-worker shell assets, not general code repair; no write to repository or automatic merge.
- Remaining gates: bank-approved local inference and customer processing environment, reviewed output filtering, independently verified Meta account/scopes/dispatch, hosted atomic budget ledger and price verification, isolated DB transaction/concurrency tests, durable KB and incident review with roles, actual patch runner and independent release QA, authenticated PWA E2E. Production remains unchanged.

## Safe engineering automation candidate
The scheduled draft-repair workflow is disabled unless the repository variable AGENT_SAFE_REPAIR_ENABLED is explicitly true on main after an approved release. It regenerates a narrow service-worker manifest repair in a disposable checkout, verifies a single-file diff and tests, and can push only a new auto-repair branch and open a draft PR. No auto-merge, Production, live database, customer information or paid inference. Unknown or missing source files are held for review. GitHub Actions bot PR permissions and independent CI still need verification before activation; a bot-created PR might not trigger further CI automatically. Do not enable without Owner acceptance.

Scheduler compatibility: the PWA negotiates the current server response; unknown versions block queue changes and stale confirmation is rechecked. The old UI remains available only for the recognized legacy response. The internal candidate requires an explicit expected mode from its frontend. The compatibility path is not permission to release an old/new mismatch. Preview login stays restricted, and actual hosted rollout remains blocked pending isolated DB tests, legacy remote reconciliation, and explicit approval.

## Additional safety checks
- The offline rule baseline is report-only; its synthetic corpus score is not model accuracy and does not authorize live use. Run `node tests/smart-ai/local-intent-benchmark.mjs --acceptance` for the explicit 95% per-channel gate. A failed gate holds activation. No actual model calls.
- `scripts/agent-readiness.sql` is a manual read-only aggregate query, not a migration or an installed API. `assessReadiness` consumes only exact count/boolean fields; any unknown state fails closed. A clean snapshot never authorizes live AI or releases. Do not ship real telemetry to GitHub or browser without a separately reviewed access boundary.
- Preview ledger rejects inconsistent persisted accounting before reserve, settle or journal updates. The real shared hosted budget remains unchanged and requires independent reconciliation.

## Private evidence import and explicit release hold
- Owner Preview review accepts the existing normalized aggregate JSON or a closed Metricool MCP numeric response envelope. No API token, post ID, content or customer data is accepted; processing stays in memory. Official Metricool HTTP API requires Advanced/Custom entitlement; do not upgrade automatically. Current import is not an automated backend connector.
- Independent conversation quality import accepts only synthetic case codes, labels, boolean checks, and candidate SHA. Six dimensions, minimum 100 cases/channel and 10/type, >=95% per channel, zero critical errors. A self-attested input is not independent proof or release authorization.
- RBO roster approval and SLA require private authorized records, real consent and handoff acceptance; no synthetic personnel can be promoted.
- Marketing source/Meta/creative review, exact-commit tests, security and rollback evidence remain required. A checklist is not evidence. Never send real customer data to GitHub or external LLMs.
- No live functions, database writes, schedules, new API usage, merges, or production release in this candidate.

## Follow-up review-only implementations
- Intent Review V3 separates intent from disposition, preserving a hold on sensitive, ambiguous, or personal financial requests. Candidate-only; no change to live webhook. Development comparison used a provisional synthetic corpus and intent labels only; it is not independent full-conversation QA.
- Marketing workflow models the ten V1.3 steps and three creative directions; links are research pointers, not verified current claims. Caption-only changes never create a replacement asset or draft.
- RBO lab ranks synthetic eligible staff by specialty, availability, capacity, then existing relationship and relative load. A 30-minute demonstration SLA is not approved live policy. Consent and duplicate checks are required. No real assignment.
- Repair refuses missing allowlisted source even if the manifest already references it. Disposable-workspace regression tests cover exact restoration; this is not a production rollback exercise.
- No provider inference, customer data, hosted DB writes, new schedules or production activation.

## Sửa AI V1.0 — Groq answer editing
Owner QA now applies a deterministic, allowlisted Vietnamese courtesy post-editor in the browser after a verified, noncached Groq review response. Original draft and complete approved source stay visible. The editor never makes another inference request, persists, changes facts/conditions intentionally, certifies semantic correctness or sends a message. Exact-source and fallback outputs remain unchanged. The source-only backend prompt enhancement is a candidate, not a deployed Edge Function; the current shared backend and live webhook remain untouched. All genuine customer replies still require the existing release gates.
