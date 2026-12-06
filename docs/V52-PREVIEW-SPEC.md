# MASTER SYSTEM SPECIFICATION — TPBank AI Fanpage Manager V5.2
**Scope:** PR #9 acceptance Preview only, 06/12/2026. Current deployed Production baseline verified at Netlify: 637c79d02d6bdfe0d6612af8a2a244d543e4430f. Integrates prior PR #7 changes; does not merge or publish to main. Customer Service V1.0 source retained, including latest mobile knowledge approval feedback and bulk refresh fixes.

## 1. Architecture and data boundaries
- Static PWA (ES modules, service worker, mobile navigation) on Netlify; GitHub PR preview. Exact origin https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app.
- Supabase Auth verifies bearer token and active membership on every privileged request. Owner, Admin, Editor, Approver, Analyst, Lead Manager roles. Frontend controls guide but do not grant rights.
- Editorial API: fanpage-v52-preview; schema fanpage_v52_preview, private bucket fanpage-v52-preview-media. Seeded three synthetic records only; separate from fanpage.content_items and PR #7. Auth membership read-only; no live data copied.
- Care APIs: fanpage-care-v52-status/knowledge/operations/provider; schema fanpage_care_v52_preview. All business mutations limited to this schema, synthetic lead table and private image originals. Preview has no Meta send endpoint; providers have no external model calls. DB check locks live_enabled and external_data_authorized false.
- Marketing V1.3 source: approved three files in fanpage_v51_preview.skill_files read-only, exact version and SHA-256 verified server and browser. No private Skill bytes in public Git or static assets. Only authorized editors retrieve; do not fall back to short prompt on failure. User initiates ChatGPT copy/import; no API inference or publishing.
- Service worker retains production root-only fallback and does not cache care subpages, auth requests, content or signed URLs.

## 2. Editorial modules and state machine
| Module | Expected behavior |
|---|---|
| Login, settings | Auth, active role check, expiry, visible permission errors/retry. Same-origin care handoff uses short sessionStorage access token only. |
| Dashboard | Counts, navigation to status filters; no fake posted status. |
| Quản lý nội dung | Unified creation, search, status filters, editing and review; pending first. Draft → pending_approval → approved/rejected; edit → draft, invalidate QA. Owner direct approval only for PASS and image requirements; server row lock/revision/transaction/audit. Review exception acknowledged, existing controlled policy remains. |
| Images | V39 original import and SHA validation, signed private view, image removal only from draft; detach reference, retain bytes, invalidate compliance, stale version rejected. |
| Calendar | Planned date/time Asia/Ho_Chi_Minh, revision check on isolated updates. No live publishing in Preview. |
| Bài đăng/lifecycle | Approved/archive/restore and cancellation of internal planned date; no real Meta schedule mutation. |
| Facebook | Production code preserved; blocked in isolated Preview. |
| AI Agent | Skill V1.3 + user brief and existing JSON handoff; metadata verified. |
| Kế hoạch 30 ngày | Existing static plan retained; realtime dynamic plan not part of selected 12. |
| UI/cache | Remove STAGING/release/version labels, null-safe display, shared status counts, periodic refresh when list idle. |

## 3. Customer Service & Sales V1.0
- Navigation via Chăm sóc KH AI: Điều khiển & ngân sách, Kho tri thức, Trung tâm nghiệp vụ; existing pages and production endpoints retained, exact PR #9 endpoint routing. RBO queue/roster uses synthetic leads and existing authorized membership only.
- Status: owner-only switch master/Messenger/comment/fallback; atomic revision check, audit, default all simulation channels off. Admin can view. Fixed QA scenarios FAQ, policy/rates, urgent loss, sensitive OTP, lead and unknown. Safe route requires verified public approved source; unknown/urgent/policy → human review; no actual sends, no raw customer messages persisted. Simulation results and history explicitly tagged.
- Knowledge: public official TPBank sources, source snapshot, version and hash, individual/bulk review, approval/revoke, evidence retrieval, feedback proposal, no invented rates. Source refresh is manual authorized public GET; no external AI or customer data. Fallback is exact approved text only, requires source and expiry and allowed fallback.
- Document operations: modern DOCX/XLSX and TXT/CSV client extraction, text PDF up to 2 MiB/30 pages server extraction, no silent OCR. Images PNG/JPEG/WebP up to 2 MiB: exact bytes verified/stored in private table, human transcript and human approval before evidence use. Images of sensitive financial policy blocked. Image OCR/automatic multimodal learning remains a blocker; original shown for review. Old DOC/XLS and scanned PDF unsupported. Only public authorized data.
- Policy cards: exact approved source excerpt, verified expiry/scope, structured rate PDF requires human cell-level verification. Knowledge/evidence is retrieval, not training or autonomous update.
- Reports: quality, expiry findings, feedback, proposals, lead review, research queue and budget alerts at thresholds; report refresh scoped to Preview. No automatic source monitoring cron or paid external provider in this Preview.
- Budget: hard DB cap <= 150000 VND; nonnegative spent/reserved and sum <= cap, transaction reserve/settle functions cloned for isolation, actual provider authorizations forbidden. V52 spent and reserved initially 0. Paid fallback deliberately not activated; local exact-text fallback controlled independently. No external model API call or purchase authorized.

## 4. Recruitment audit C05
Read-only. Target UUID e712adc0-e4c4-4f16-bd42-a0960f23425d. Status approved. One PNG (1,955,553 bytes, 1122x1402). Original library file SHA-256 054449275635f12d13e1db6516af720e5ac4652132a60c1362d33830f5a4628e matches attached metadata/path; storage object exists private. Poster and caption match role, location and CTA. No content mutation or publication.

## 5. Acceptance, safety and rollback
- CI: syntax, policy tests, existing workspace/browser tests, controlled care browser tests, new isolated origin & skill tests. All network intercepted by fixtures; actual authenticated end-to-end acceptance is separate.
- Test Owner actual device: open #9; login; inspect three synthetic posts; edit and approve, upload/delete test image, reload and verify states. Verify approver cannot self approve. In AI tab verify all 3 Skill files loaded; copy only if hash verifies. In Care enable simulation switch and test both channels, sensitive/urgent/unknown routes, budget stays zero. Upload public synthetic doc and image transcript, review, retrieve evidence, verify reports. Do not enter real customer data.
- Release blockers: latest CI pass, signed-in Owner test, automated document OCR if required, independently approved live Meta dispatch and provider authorization if future scope allows. Never send live messages or publish from this Preview. Do not claim a successful post or customer answer based on internal status.
- Rollback: keep PR #9 draft; close/unpublish Preview if needed; Production unchanged. New functions only serve exact #9 origin. No migration on live tables; no deletion of live rows, media, memberships or tokens.


## Cập nhật Production đồng thời
Tại thời điểm kiểm tra cuối, Production đã cập nhật đến `f7517ff2705b20a253184dead5233d2a96682cb9` (kho tri thức tìm kiếm, nhóm sản phẩm và trạng thái duyệt). Đã tích hợp toàn bộ 7 tệp thay đổi từ mốc mới, giữ nguyên khóa an toàn Preview và bổ sung kiểm thử tương ứng.

## QA closure update — 06/12/2026
- Read-only import of actual public source monitoring metadata from existing monitor, preserving checked_at and digest. No changes to Production source checks. Eight groups verified, FAQ alternative source unavailable; research queue retains all nine. Owner report refresh repeats sync and creates daily public-only SHA backup. No new cron.
- Exact local draft save now explicit Owner action (no model, no reservation); read-only local_draft remains available for acceptance. Historical draft record seeded from Owner-approved QR answer and audit marked automated QA. Scope hold rejects fallback.
- Owner QA roster and one assigned synthetic lead seeded only in Preview; real acceptance requires authenticated Owner tap on RBO queue; no customer consent or real staff role claimed.
- Existing structured PDF cell selection and approval restrictions preserved. Real PDF evidence and actual policy approval remain separate human review tasks; no auto-approval or inferred rates. Meta simulated urgent decisions on both channels counted separately from live delivery, which remains locked.

## Image OCR intake — Preview
Bilingual Tesseract.js WASM, version-pinned same-origin assets from build, local decode, 2 MiB/12 MP bound, explicit public-image consent, cancellable 120s job, layout presets, confidence and low-confidence lines, editable transcript with explicit comparison. Original existing image upload API and SHA/Owner approval remain unchanged; approved documents are evidence search, not automatic live customer answers. Sensitive rates/fees remain excluded. No third-party image upload, paid inference, automatic approval or Production update. Chromium actual bilingual fixture and unit tests added. iPhone real-device compatibility remains to verify.
