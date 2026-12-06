# Total recovery: unified release candidate
Production baseline cb81f074959ac0ced2583fbbb55a8e9c93853e69. Consolidated publishing 433ddfea, care 617c7a5e, OCR 9164d24f. The existing release branch is reused; no live mutations in this commit. No full Preview merge, no QA schema routed to Production.
- P01: local real Auth/DB E2E 3/3 and browser regression PASS on publishing branch run 47635485143, 47635485085; changes transferred intact.
- P02: regression PASS run 47636491205; prior E2E failed to load missing knowledge-router.mjs; exact v6 hosted dependencies now included. Source byte verification and human takeover guards unchanged. No live comment evidence yet.
- P03: real WASM OCR Chromium/WebKit PASS (47633757842); previous local E2E failed in Docker host-port binding before tests; disable inbucket in disposable CLI config. Local baseline is live table DDL only. External FK references omitted: none.
- P04: full autonomous live send remains locked; bounded fallback only. Actual product policy approval, consented RBO acceptance, push notifications and further customer-service acceptance not certified.
- P05: private Skill V1.3 retained in restricted storage; no contents in public repository; full integration from isolated PR #9 still requires production implementation. Recruitment: preserve approved content and no auto-enqueue old post.
- P06: actual spend 0, outstanding reservation 7000 VND; not settled without ledger evidence. No new AI/provider calls.
- P07: one branch, consolidated regression, dedicated isolated E2E in one workflow. Public standard runners only; no hosted DB or Meta writes. No real iPhone proof.
- P08: KHCN-TASK separate private repo; no deployment, no paid runner. QA remains blocked on complete baseline and free runner availability.
Release requires green final gates, exact main/hosted function versions, verified Netlify allowance, rollback evidence, post-deploy read-only verification. Do not treat mocked Meta or browser emulation as live proof.
- P05: integrated restricted read-only V1.3 skill endpoint and Production UI with mandatory three pinned SHA-256 hashes, active Owner/Admin/Editor membership, fail-closed copy. No private Skill contents in Git. Source storage currently fanpage_v51_preview.skill_files (approved immutable bytes); not yet deployed or accepted.

- The older control module mirror lacked two already-deployed additive webhook fields (comment post/parent IDs and confirmed Messenger message ID). Synchronized it to the exact deployed v6 shared module; do not change deployed control endpoint automatically. Full regression remains mandatory.
