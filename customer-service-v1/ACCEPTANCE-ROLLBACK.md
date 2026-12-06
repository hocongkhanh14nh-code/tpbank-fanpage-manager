# V1.0 Preview acceptance and rollback
Baseline: Production v45. All new resources are in the isolated fanpage_care_v1 schema and Preview branch. No live activation or production merge by this change.
## Deployed scope
- Operations workbench: public extracted document text (DOCX/XLSX/TXT/CSV locally; bounded text PDF in Supabase), separate document and exact policy review, public lexical + curated concept evidence, preview-only RBO assignment with consent recheck, actual daily quality ledger.
- Source monitor: one fixed TPBank QR URL daily 08:00 VN; collect 08:10; quality 08:15. Whole-page hash changes are review signals, not verified policy changes.
- Separate Meta QA endpoint: requires dedicated test app, page, token and allowlisted testers. Never route the existing live webhook here. Page cannot match any fanpage.publishing_accounts page. Human confirmation, exact source hash, daily test limit, no automatic retry. Missing configuration fails closed. The gateway JWT is off solely for signed Meta ingress; admin actions validate Supabase user and Owner membership.
## Unmet acceptance gates (do not merge)
- Dense multilingual embeddings, measured semantic retrieval accuracy and full hybrid RAG; current local concept retrieval is advisory only.
- Bank authorization for nonpublic data, original private file storage and extraction QA for scanned PDFs/images; current imports only authorized public text. Real document and policy inputs plus Owner acceptance.
- RBO roster, proof of specific handoff consent, actual staff notification/acceptance and full conversation-state/relationship integration. Preview writes no live lead record.
- Full source catalog, evidence-backed change detection, anonymized feedback and independent quality benchmarking. Current monitor detects only one source and expiry.
- Dedicated Meta test application/page credentials, signed events and actual send evidence for both channels. Real customer dispatch not integrated. Current channel permissions, applicable Meta policies and bank authorization must be reviewed before live rollout.
- Full authenticated browser acceptance, held-out business dataset, performance/security/regression against v45, approved backup and restore drill. Do not claim 100% acceptance from unit tests.
## Rollback
1. Do not merge PR #5; restore Preview to its last accepted commit if needed. Production v45 remains the release source.
2. Owner pauses Groq Free-first before changing provider plan or keys. Do not alter shared provider settings without checking Preview 4 dependency.
3. Disable only these isolated cron jobs via cron.unschedule(jobname): fanpage-care-v1-quality-daily, fanpage-care-v1-source-request, fanpage-care-v1-source-collect, fanpage-care-v1-meta-expire (if present).
4. Keep controls.live_enabled=false. Unsubscribe only the dedicated test app from the test page; never change current fanpage subscriptions. Remove dedicated CARE_META_TEST_* secrets only if no other dependent QA workflow.
5. Preserve source versions, audit and budget reservations. Do not delete or release reservations without independent reconciliation. No destructive DDL. Export authorized schema data and test restore before any production migration; not executed by this document.

## Technical extension — 2026-12-06
Eight allowlisted sources monitored; research_queue is metadata only, not an approved answer. Private public_pdf_archive retains exact official PDF bytes only after hash recheck; 2 MiB/file, 20 MiB total, no confidential uploads. Reusable exact reviewed local draft is not a second LLM, does not invoke API or alter reservations. Additional rollback job: fanpage-care-v1-research-daily. Dense multilingual embeddings, scanned document OCR, independent business validation and Meta send/receive remain gates. Do not merge or turn on live sending until all required acceptance evidence and restore drill are available.

## Research and backup follow-up
System research may create pending public catalog records with creation_origin=system_research and created_by=null. Never approves or overrides a human rejection. Six initial pending proposals were prepared; rerun returned zero. Reviewer feedback is enumerated, no customer text. A private knowledge-only snapshot was created and a transaction rollback restored seven sets into temporary tables and verified equality and SHA-256. Not a full database backup or independent recovery environment; do not use it to roll back auth, Meta, shared budget or production. Disable fanpage-care-v1-prepare-drafts during incident rollback. Full independent restore and multilingual dense inference remain open gates.
