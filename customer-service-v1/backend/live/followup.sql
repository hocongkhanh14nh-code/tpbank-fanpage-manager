-- Followups require a real, confirmed prior bot message. Defaults remain locked.
alter table fanpage_care_v1.faq_live_controls add column contextual_followup boolean not null default false;
alter table fanpage_care_v1.faq_live_controls add column public_query_variants boolean not null default false;
alter table fanpage_care_v1.faq_live_dispatches add column outbound_hash text check(outbound_hash is null or (outbound_hash ~ '^[a-f0-9]{64}$' and channel='messenger' and state='sent'));
create index faq_live_dispatch_latest_actor on fanpage_care_v1.faq_live_dispatches(actor_hash,created_at desc,event_key);
