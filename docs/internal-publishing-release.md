# Internal publishing candidate — release gate
This change is source-only until the separately approved server rollout. Do not point a Preview browser at production write endpoints.
- New approved scheduled Facebook posts: atomic queue entry; no separate handoff UI.
- Owner rescheduling of approved content: lock settings/content/job, verify approval and content snapshot, create or update only a never-attempted internal job. Existing remote/uncertain jobs remain locked.
- Worker: due-time direct publish, bounded 15-minute catch-up for queued jobs; older missed jobs block. No blind resend on ambiguous external result. Existing remotely scheduled jobs keep legacy reconciliation.
- Previously approved posts without jobs: explicit recovery, not global automatic backfill. Other tools may already have scheduled them. Confirm no duplicate and use actual approved content and images.
- Proposed cadence: every minute. Existing cron is five minutes; change only during approved coordinated rollout, after checking usage/quota and isolated integration. Verify job name and existing worker authentication; do not recreate secrets.
- Release gates: validate deployed fanpage-ai legacy reschedule route cannot bypass atomic path; validate actual approval warning and lifecycle cancellation; execute transaction and concurrency tests on isolated DB; check actual test-page delivery with original assets, scheduling collision, timeout, uncertain recovery and published verification. Run PWA on mobile with authenticated isolated backend. Verify legacy scheduled posts and Metricool handoffs before transition. Preserve existing IDs and do not requeue old posts blindly.
- Coordinate Edge Function and frontend deployment so new UI is never paired with old scheduling semantics. Keep production unchanged until explicit approval.
- Rollback: pause newly queued internal jobs first, reconcile any uncertain write before restarting, preserve remote IDs and audit trail. Do not roll back into a worker that would interpret internal queue entries as legacy remote scheduling jobs.

## Coordinated cutover guard (candidate)
- The new API advertises internal_v1 only when the deferred constraint is present and enabled. A missing guard blocks new queue writes and queued worker reservations. Existing remote reconciliation remains available.
- Changes to approved Facebook post dates require an internal queued job with matching final content snapshot, due time and latest approval. Draft edits remain available. No new Metricool handoff claims; historical claims remain readable and protected.
- Apply backend-candidates/internal-publishing-cutover/guard.review.sql only in a separately approved coordinated release after backup, worker quiescence, legacy reconciliation and actual test-page evidence. Never revert to the old worker with unresolved internal jobs. The rollback refuses removal if auto-publish is on or unresolved work exists.
- Current hosted Production remains unchanged. CI and device/test-page acceptance must refer to the exact final SHA. No real provider writes are performed in the new disposable tests.
