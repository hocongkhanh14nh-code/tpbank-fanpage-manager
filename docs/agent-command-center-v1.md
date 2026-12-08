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
