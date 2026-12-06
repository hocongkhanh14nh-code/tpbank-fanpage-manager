-- Restricted exact FAQ production release. Never enables the broad AI model.
create table fanpage_care_v1.faq_live_controls (
 id boolean primary key default true check(id),
 enabled boolean not null default false, messenger boolean not null default false, comment boolean not null default false,
 generation integer not null default 1 check(generation>0),
 enabled_at timestamptz, updated_at timestamptz not null default now(),
 stop_reason text not null default 'initial_lock' check(length(stop_reason)<=80),
 check(not enabled or (enabled_at is not null and (messenger or comment)))
);
insert into fanpage_care_v1.faq_live_controls(id) values(true);
create table fanpage_care_v1.faq_live_dispatches (
 event_key text primary key check(event_key ~ '^[a-f0-9]{64}$'),
 actor_hash text not null check(actor_hash ~ '^[a-f0-9]{64}$'),
 channel text not null check(channel in ('messenger','comment')),
 knowledge_id uuid references fanpage_care_v1.knowledge(id),
 state text not null check(state in ('reserved','sent','handoff','cancelled','failed','uncertain','rate_limited')),
 reason text not null check(length(reason)<=80),
 generation integer not null, legacy_revision integer not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 meta_code integer
);
create index faq_live_dispatches_actor_recent on fanpage_care_v1.faq_live_dispatches(actor_hash,created_at desc);
create index faq_live_dispatches_state_recent on fanpage_care_v1.faq_live_dispatches(state,created_at desc);
alter table fanpage_care_v1.faq_live_controls enable row level security;
alter table fanpage_care_v1.faq_live_dispatches enable row level security;
revoke all on fanpage_care_v1.faq_live_controls,fanpage_care_v1.faq_live_dispatches from public,anon,authenticated,service_role;
create function fanpage_care_v1.expire_faq_live_dispatches() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from fanpage_care_v1.faq_live_controls where id for update;
 update fanpage_care_v1.faq_live_controls set enabled=false,generation=generation+1,updated_at=now(),stop_reason='interrupted_dispatch_no_retry' where id and enabled and exists(select 1 from fanpage_care_v1.faq_live_dispatches where state='reserved' and created_at<now()-interval '2 minutes');
 update fanpage_care_v1.faq_live_dispatches set state='uncertain',reason='interrupted_no_retry',updated_at=now() where state='reserved' and created_at<now()-interval '2 minutes';
 delete from fanpage_care_v1.faq_live_dispatches where created_at<now()-interval '7 days';
end $$;
revoke all on function fanpage_care_v1.expire_faq_live_dispatches() from public,anon,authenticated,service_role;
select cron.schedule('fanpage-care-faq-live-cleanup','*/10 * * * *','select fanpage_care_v1.expire_faq_live_dispatches()');
