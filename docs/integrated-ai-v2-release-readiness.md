# Integrated AI V2 release candidate — NO-GO until evidence
Baseline main c96a44093b16cf8b0e8b6e23f22bd26c06b46580. Inputs PR22 018f3fb3e0c674b1e9479770bdb1fb67c61416b2, PR25 3194ab7d08551253501fb9c00e4ff224ddd6b5d6, PR24 4557f387f93b9e8c925db796443e8e4fd0d075e8.
Preserve latest PR22 runtime, RBO, Marketing V1.3, Groq Sửa AI, origin guards and existing scheduler. Wrap in PR25 five-panel UI; import 31 disjoint knowledge-hub changes; retain original branches. No widening of backend access. Preview24 Owner/Admin backend remains on its authorized origin; synthetic hub is available on the combined Preview. Production-specific adapters are source candidates only.
Prior CI: PR22 5 success; PR25 4 success/1 skipped; PR24 2 success. These do not certify this SHA.
## Mandatory gates
1. Exact integrated SHA CI, Netlify and mobile acceptance; verify current main/published deploy parity. Physical iPhone/Android and SSO remain unverified.
2. Knowledge Hub 12 modules, permissions, source/version/expiry, audit and actual authenticated Realtime; PR24 preview signal migration recorded applied. Production migration/adapter not activated.
3. Independent conversation QA >=95% each channel, >=100 cases per channel and zero critical safety error; development scores not independent reply QA. Groq browser courtesy editor active in Preview; backend prompt source candidate only. Keep budget and provider guards.
4. Real RBO roster and SLA/consent, verified Marketing source/assets/Meta policy, analytics entitlement or explicit accepted import alternative, bounded repair/rollback with actual proof.
5. Reconcile Meta scheduled jobs without replaying unknown outcomes, exact release/rollback plan and explicit Owner authorization. Never mark 14 live agents operational from simulation. No merge to main, Production, paid API, customer data transfers or hosted production writes.
