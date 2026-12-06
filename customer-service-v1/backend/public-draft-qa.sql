-- One public-source QA attempt only. Not a production provider approval.
create table fanpage_care_v1.public_draft_qa (
 id boolean primary key default true check(id),
 knowledge_id uuid not null references fanpage_care_v1.knowledge(id),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 actor uuid not null,
 month_start date not null references fanpage_care_v1.monthly_budget(month_start),
 reserved_vnd bigint not null check(reserved_vnd=5000),
 state text not null default 'reserved' check(state in ('reserved','passed','failed','uncertain','source_changed')),
 http_status integer, draft text check(length(draft)<=1500),
 started_at timestamptz not null default now(), finished_at timestamptz,
 check((state='passed' and draft is not null) or (state<>'passed' and draft is null))
);
alter table fanpage_care_v1.public_draft_qa enable row level security;
revoke all on fanpage_care_v1.public_draft_qa from public,anon,authenticated,service_role;
