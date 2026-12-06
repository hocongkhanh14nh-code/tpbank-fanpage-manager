# V5.1 isolated evaluation preview
DO NOT MERGE into main or deploy Production. No real Meta calls or real publication.
Verified code commit: d3c69665b1c533c53d58f16afef286ec6155ef4d.
CI: https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/runs/47597683318 (successful).
This documentation-only commit triggers the authorized Deploy Preview for PR #4.
Private preview tables contain no copied production articles or customer records. Skill bytes are private and hash-verified at runtime. A dedicated revision-only Realtime signal uses RLS; polling remains a fallback.
This is an evaluation build, not a full release. Automatic AI policy verification, multimedia analysis, PDF/OCR/legacy Office, semantic RAG and live authenticated device tests remain incomplete. Human-attested QA is not a Meta verdict. TXT/CSV and locally extracted DOCX/XLSX text are supported; original Office binaries are not stored. No unverified customer-facing responses.
Rollback: revert only preview commits, retain private data; do not merge, restore or publish main. Production baseline remains fd20b0afc198dee53831151fadf5cbe5828504ee.

## Shared AI integration
Tested code: 39b2d4f074665c245ce8213f3a29060d5817fbef; CI: https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/runs/47599038232 (successful). Shared Care monthly ledger; per-request public consent, approved source selection, no automatic external calls or publication. Provider approval/billing controls remain unchanged. No inference executed by V5.1. External AI, vision/OCR/PDF and semantic retrieval remain conditional or incomplete. This documentation commit triggers Preview only.

## Shared Groq Free-first Preview
Verified code commit: db5fa0fd9d644ecff6a4b6dff75065491289924e; CI https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager/actions/runs/47600431384. The owner must attest current Groq Free, dedicated key, retention and no-upgrade conditions in Preview 4; expiry is 12 hours and the server binds to the key fingerprint. No paid fallback; 429/provider errors trigger shared cooldown. The 150000 VND ledger retains a conservative 1000 VND reservation per accepted inference until independently reconciled, and the prior 5000 VND probe reservation is retained. This is not a provider hard-cap guarantee; plan changes outside the application invalidate the assumptions. No new inference or production release. This documentation commit triggers only the authorized Deploy Preview.

## Real inference smoke entry and source-preservation fix
Verified commit b5a661f5ed4ff76027f853a5ac8ae7c2bb49d685. CI 47602791359: 33 AI policy assertions, 19 legacy and 9 isolated mocked browser tests passed. Both sandbox APIs v10 preserve source conditions. Real V5.1 inference remains untested until an authenticated Owner clicks the synthetic smoke test. No real Facebook calls, no paid upgrade, no Production release.

## PDF reader and Vietnamese retrieval
Verified code commit 8f79647559d7e71ae89da14b71f4de0307725f8f. CI 47603940443: locked PDF.js 6.5.438, browser local PDF extraction fixtures, 15 Vietnamese retrieval and conflict assertions, legacy and isolated browser regression passed. PDF only extracts text (not scan/image content); requires manual comparison before approval. 8 MiB/50 pages/200 KB limits. Same-origin vendored assets, no external inference, no production data changes. OCR, true vector RAG and full multimedia checks remain incomplete. API sandbox v12, JWT retained. This documentation-only commit triggers PR 4 Deploy Preview.

## Local OCR, semantic advisory and saved-revision review
Verified code commit f5b14af116a1510eda57457e5dd8790e4d9a065d. CI 47605459235: 34 Playwright tests (19 existing + 15 isolated); actual local Vietnamese image, scanned PDF and 3-frame video OCR fixtures; 43 AI policy assertions; 15 retrieval assertions. OCR runtime and language assets SHA-512 locked, loaded only on demand, no runtime CDN or media upload to Groq. AI review on save requires explicit public consent for exact revision. Optional semantic source selection uses the existing Groq budget/model and at most five short full public sources; no vector embedding, no automatic customer reply. Source selection is advisory and still requires human validation. API sandbox v13 source verified, JWT retained. No new AI inference or Production changes. Full visual/audio analysis, live policy verification, true vector embeddings, original document archive, legacy DOC/XLS, actual device and real KB retrieval remain unverified or incomplete. Rollback: redeploy previous Preview commit d336d675bb3a51d229dec004cedd2532909ba67b and matching sandbox v12 code; do not change live deployment or schema. This documentation commit triggers PR 4 Deploy Preview only.

## Compact header
Verified code commit 930deff0d39ddbdc8584e212cbcca5e06d6b2d38. CI 47606446207: full regression passed, including five viewport header checks and mocked schedule synchronization with hidden status. Presentation only; Realtime module, database, API, offline warnings and production deployment unchanged. This documentation-only commit triggers PR 4 Deploy Preview. Rollback: previous Preview b4b6c87.

## Compact overview
Verified code commit 69a9e034e444d556d03fadf91380dbd280476a23. CI 47607753172 passed full regression. Isolated Preview only: dashboard heading no longer shows duplicate subtitle or Content Studio button, including loading state. Hero, metrics, navigation and other functionality retained; layout tested at 320/390/430/768/1280 px. Cache r12. No API, database or Production changes. Rollback: 91be308. Documentation-only commit triggers PR 4 Deploy Preview.
