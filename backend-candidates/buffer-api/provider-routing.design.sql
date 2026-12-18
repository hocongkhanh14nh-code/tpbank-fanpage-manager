-- DESIGN ONLY — DO NOT APPLY until coordinated worker release and verification.
-- Existing jobs retain Meta; no rows migrated to Buffer. Shared unique index one_open_publish_job stays intact.
alter table fanpage_publish_v45.jobs add column provider text not null default 'meta' check (provider in ('meta','buffer'));
create index publish_job_provider_queue on fanpage_publish_v45.jobs(provider,state,next_check_at);
-- A coordinated release must update ALL worker reserve, lease recovery, reconciliation, cancel,
-- status and approval paths before any Buffer insertion. The current deferred reschedule guard
-- must also be extended to accept verified Buffer route states. Not implemented in this SQL.
-- Rollback: stop new Buffer admission; reconcile existing Buffer jobs before reverting worker.
-- Do not drop provider column or release uncertain jobs while remote effects are unresolved.
