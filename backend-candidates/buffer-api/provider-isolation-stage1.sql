-- STAGE 1 ONLY: additive schema change; no Buffer jobs allowed until separate reviewed release.
-- Apply before the matching Meta worker update. This preserves all existing rows and old worker behavior.
alter table fanpage_publish_v45.jobs
 add column provider text not null default 'meta';
alter table fanpage_publish_v45.jobs
 add constraint publish_jobs_provider_domain check(provider in ('meta','buffer')),
 add constraint publish_jobs_buffer_admission_closed check(provider='meta');
create index publish_job_provider_queue on fanpage_publish_v45.jobs(provider,state,next_check_at);
-- Do not remove publish_jobs_buffer_admission_closed in this stage.
-- Rollback order: keep admission closed, revert worker before removing provider column.
