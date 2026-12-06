-- Public approved-knowledge drafts, no customer conversations or live dispatch.
create table if not exists fanpage_care_v1.public_drafts (
 request_id uuid primary key references fanpage_care_v1.reservations(request_id),
 knowledge_id uuid not null references fanpage_care_v1.knowledge(id),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 model text not null,
 day_vn date not null,
 actor uuid not null,
 state text not null default 'reserved' check(state in ('reserved','complete','blocked','uncertain')),
 draft text check(length(draft)<=1500),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 unique(knowledge_id,source_hash,model,day_vn),
 check((state='complete' and draft is not null) or (state<>'complete' and draft is null))
);
alter table fanpage_care_v1.public_drafts enable row level security;
revoke all on fanpage_care_v1.public_drafts from public,anon,authenticated,service_role;
