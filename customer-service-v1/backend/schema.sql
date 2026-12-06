-- Additive, isolated backend. No updates to existing Fanpage schemas.
create schema fanpage_care_v1;
revoke all on schema fanpage_care_v1 from public, anon, authenticated, service_role;
create table fanpage_care_v1.controls (
 id boolean primary key default true check(id), live_enabled boolean not null default false,
 external_data_authorized boolean not null default false, messenger boolean not null default true, comment boolean not null default true,
 cross_sell boolean not null default true, verify_online boolean not null default true, learning boolean not null default true,
 allow_fallback boolean not null default true, cap_vnd bigint not null default 150000 check(cap_vnd between 0 and 150000),
 revision bigint not null default 1, updated_at timestamptz not null default now()
);
insert into fanpage_care_v1.controls(id) values(true);
create table fanpage_care_v1.knowledge (
 id uuid primary key default gen_random_uuid(), family_id uuid not null, version integer not null check(version>0),
 category text not null check(category in ('faq','product','loan_duration','loan_rate','deposit_rate','promo_rate','installment','fee','service')),
 visibility text not null check(visibility in ('public','internal','restricted')),
 question text not null check(length(question) between 1 and 1000),
 answer text not null check(length(answer) between 1 and 12000),
 source_url text not null check(length(source_url) between 1 and 2000), source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 scope jsonb not null check(jsonb_typeof(scope)='object'), valid_from timestamptz not null, valid_until timestamptz not null,
 status text not null default 'pending' check(status in ('pending','approved','revoked','rejected')),
 created_by uuid not null, approved_by uuid, approved_at timestamptz, created_at timestamptz not null default now(),
 unique(family_id,version), check(valid_from<valid_until),
 check(status<>'approved' or (approved_by is not null and approved_at is not null))
);
create index care_knowledge_lookup on fanpage_care_v1.knowledge(category,status,visibility,valid_until);
create index care_knowledge_fts on fanpage_care_v1.knowledge using gin(to_tsvector('simple'::regconfig,question||' '||answer));
create table fanpage_care_v1.providers (
 provider text not null, model text not null, enabled boolean not null default false,
 data_authorized boolean not null default false, approved_by uuid, approved_at timestamptz,
 price_valid_until timestamptz, price_bound jsonb not null default '{}' check(jsonb_typeof(price_bound)='object'),
 primary key(provider,model), check(not enabled or (data_authorized and approved_by is not null and approved_at is not null and price_valid_until is not null))
);
create table fanpage_care_v1.monthly_budget (
 month_start date primary key, cap_vnd bigint not null check(cap_vnd between 0 and 150000),
 spent_vnd bigint not null default 0 check(spent_vnd>=0),
 reserved_vnd bigint not null default 0 check(reserved_vnd>=0),
 check(spent_vnd+reserved_vnd<=cap_vnd)
);
create table fanpage_care_v1.reservations (
 request_id uuid primary key, month_start date not null references fanpage_care_v1.monthly_budget,
 provider text not null, model text not null, ceiling_vnd bigint not null check(ceiling_vnd>0),
 state text not null default 'reserved' check(state in ('reserved','uncertain','settled','released')),
 actual_vnd bigint check(actual_vnd>=0 and actual_vnd<=ceiling_vnd),
 created_at timestamptz not null default now(), settled_at timestamptz,
 foreign key(provider,model) references fanpage_care_v1.providers
);
create table fanpage_care_v1.learning_proposals (
 id uuid primary key default gen_random_uuid(), category text not null, source_id uuid references fanpage_care_v1.knowledge,
 reason_code text not null check(length(reason_code)<=100), status text not null default 'pending' check(status in ('pending','approved','rejected')),
 proposed_at timestamptz not null default now(), reviewed_by uuid, reviewed_at timestamptz
);
create table fanpage_care_v1.audit (
 id bigint generated always as identity primary key, action text not null check(length(action)<=100),
 actor uuid, entity uuid, reason_code text check(length(reason_code)<=100),
 created_at timestamptz not null default now()
);
create function fanpage_care_v1.reserve_cost(p_id uuid,p_provider text,p_model text,p_ceiling bigint,p_fallback boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare c fanpage_care_v1.controls%rowtype; m date; b fanpage_care_v1.monthly_budget%rowtype;
begin
 if p_id is null or p_ceiling is null or p_ceiling<=0 or p_fallback is null then return false; end if;
 select * into c from fanpage_care_v1.controls where id for update;
 if not found or not c.external_data_authorized or (p_fallback and not c.allow_fallback) or p_ceiling>c.cap_vnd then return false; end if;
 if not exists(select 1 from fanpage_care_v1.providers where provider=p_provider and model=p_model and enabled and data_authorized and approved_by is not null and price_valid_until>clock_timestamp()) then return false; end if;
 m:=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 insert into fanpage_care_v1.monthly_budget(month_start,cap_vnd) values(m,c.cap_vnd) on conflict do nothing;
 select * into b from fanpage_care_v1.monthly_budget where month_start=m for update;
 if exists(select 1 from fanpage_care_v1.reservations where request_id=p_id) then return false; end if;
 if p_ceiling>least(c.cap_vnd,b.cap_vnd)-b.spent_vnd-b.reserved_vnd then return false; end if;
 insert into fanpage_care_v1.reservations(request_id,month_start,provider,model,ceiling_vnd) values(p_id,m,p_provider,p_model,p_ceiling);
 update fanpage_care_v1.monthly_budget set reserved_vnd=reserved_vnd+p_ceiling where month_start=m;
 return true;
end $$;
-- Settling with NULL retains the full reservation until usage is independently reconciled.
create function fanpage_care_v1.settle_cost(p_id uuid,p_actual bigint,p_confirmed boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare r fanpage_care_v1.reservations%rowtype;
begin
 perform 1 from fanpage_care_v1.controls where id for update;
 select * into r from fanpage_care_v1.reservations where request_id=p_id for update;
 if not found or r.state not in ('reserved','uncertain') then return false; end if;
 if p_confirmed is distinct from true or p_actual is null or p_actual<0 or p_actual>r.ceiling_vnd then
  update fanpage_care_v1.reservations set state='uncertain' where request_id=p_id;
  if p_actual>r.ceiling_vnd then update fanpage_care_v1.controls set external_data_authorized=false,live_enabled=false,revision=revision+1,updated_at=now() where id; end if;
  return false;
 end if;
 update fanpage_care_v1.monthly_budget set reserved_vnd=reserved_vnd-r.ceiling_vnd,spent_vnd=spent_vnd+p_actual where month_start=r.month_start;
 update fanpage_care_v1.reservations set state='settled',actual_vnd=p_actual,settled_at=now() where request_id=p_id;
 return true;
end $$;
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='fanpage_care_v1' loop
 execute format('alter table fanpage_care_v1.%I enable row level security',t.tablename);
 end loop;
end $$;
revoke all on all tables in schema fanpage_care_v1 from public,anon,authenticated,service_role;
revoke all on all sequences in schema fanpage_care_v1 from public,anon,authenticated,service_role;
revoke all on all functions in schema fanpage_care_v1 from public,anon,authenticated,service_role;
alter default privileges in schema fanpage_care_v1 revoke execute on functions from public;
