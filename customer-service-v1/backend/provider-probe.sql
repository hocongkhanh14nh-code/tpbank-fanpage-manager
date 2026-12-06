-- One-time public-text connectivity probe; no customer data, no live activation.
create table fanpage_care_v1.provider_probe (
 id boolean primary key default true check(id), month_start date not null references fanpage_care_v1.monthly_budget(month_start),
 reserved_vnd bigint not null check(reserved_vnd=5000), actor uuid not null,
 state text not null default 'reserved' check(state in ('reserved','passed','failed','uncertain')),
 http_status integer, started_at timestamptz not null default now(), finished_at timestamptz
);
alter table fanpage_care_v1.provider_probe enable row level security;
revoke all on fanpage_care_v1.provider_probe from public,anon,authenticated,service_role;
