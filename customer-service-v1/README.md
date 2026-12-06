# Customer service safety core — isolated development
This module is a candidate decision engine, NOT a live customer service integration. It must not be connected directly to an outbound API. No secrets, customer records or live rates belong in this public repository.

Run: `node --test customer-service-v1/policy-core.test.mjs`.

## Implemented foundations
- Fail-closed eligibility for exact approved public FAQ/policy text, version, effective period, channel and scope. No model-generated text is auto-sent.
- Checks for active conversation, takeover, duplicate/own event, verified channel/policy, messaging window and source conflict. All flags must come from trusted server-side state, never from client or model output.
- Risk triage, budget preflight including outstanding reservations, fallback approval, lead consent gate.
- Synthetic regression cases. Regex and exact matching are conservative foundations, not a full NLP or privacy classifier.

## Release blockers
- Server-side authorization, durable data model for approved policies and per-response approvals (approval bound to immutable text, recipient, version and validity); atomic recheck before sending.
- Transactional cost ledger with concurrent reservations, provider hard caps, exchange-rate/price uncertainty, reconciliation and monthly reset; configure the approved cap privately.
- Approved provider evaluation, RAG/document extraction, verified sources including approved official social sources, contextual routing, grounded drafting and independent safety checks; no customer data sent externally without bank authorization.
- Private/public knowledge segregation; knowledge ingestion, approval, expiry, version rollback, quality reports and human review.
- Inbox/comment context, lead assignment and lifecycle, consent records, approved data retention, staff access control, human takeover and Meta permissions.
- Outbound adapter with signed webhook verification, deduplication, durable outbox and no retry after uncertain delivery, verified channel constraints and incident escalation.
- Preview UI, end-to-end regression and staging isolation from live functions; no live sending until separately approved.
- KHCN-TASK integration explicitly deferred pending separate approval.
- No live deployment or API call has been performed by this module.

Do not expose operational documents or private settings via this repository. Existing live functions and publishing flow remain unchanged.
