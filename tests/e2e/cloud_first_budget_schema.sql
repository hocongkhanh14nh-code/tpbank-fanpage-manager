-- Isolated fixture of relevant hosted constraints; never a migration.
create schema fanpage;
create schema fanpage_care_v1;
create table fanpage.members(user_id uuid primary key,role text not null,is_active boolean not null);
create table fanpage_care_v1.controls(id boolean primary key check(id),external_data_authorized boolean not null default false,allow_fallback boolean not null default true,cap_vnd bigint not null check(cap_vnd between 0 and 150000));
create table fanpage_care_v1.monthly_budget(month_start date primary key,cap_vnd bigint not null check(cap_vnd between 0 and 150000),spent_vnd bigint not null default 0 check(spent_vnd>=0),reserved_vnd bigint not null default 0 check(reserved_vnd>=0),check(spent_vnd+reserved_vnd<=cap_vnd));
create table fanpage_care_v1.providers(provider text not null,model text not null,enabled boolean not null default false,data_authorized boolean not null default false,approved_by uuid,approved_at timestamptz,price_valid_until timestamptz,price_bound jsonb not null default '{}',primary key(provider,model),check(not enabled or (data_authorized and approved_by is not null and approved_at is not null and price_valid_until is not null)),check(jsonb_typeof(price_bound)='object'));
create table fanpage_care_v1.reservations(request_id uuid primary key,month_start date references fanpage_care_v1.monthly_budget(month_start) not null,provider text not null,model text not null,ceiling_vnd bigint not null check(ceiling_vnd>0),state text not null default 'reserved' check(state in ('reserved','uncertain','settled','released')),actual_vnd bigint,created_at timestamptz not null default now(),settled_at timestamptz,foreign key(provider,model) references fanpage_care_v1.providers(provider,model),check(actual_vnd>=0 and actual_vnd<=ceiling_vnd));
alter table fanpage.members enable row level security;
alter table fanpage_care_v1.controls enable row level security;
alter table fanpage_care_v1.monthly_budget enable row level security;
alter table fanpage_care_v1.providers enable row level security;
alter table fanpage_care_v1.reservations enable row level security;
revoke all on schema fanpage,fanpage_care_v1 from public,anon,authenticated;
