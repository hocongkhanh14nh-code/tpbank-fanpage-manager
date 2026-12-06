-- Isolated care workbench; never writes fanpage.* or calls Meta/Groq.
create table fanpage_care_v1.documents (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(name) between 1 and 160),
 format text not null check(format in ('docx','xlsx','pdf','txt','csv')),
 source_url text not null check(source_url ~ '^https://(www\.)?tpb\.vn/'),
 content text not null check(octet_length(content) between 1 and 200000),
 text_sha text not null check(text_sha=encode(sha256(convert_to(content,'UTF8')),'hex')),
 original_sha text not null check(original_sha ~ '^[a-f0-9]{64}$'),
 category text not null check(category in ('product','faq','service','loan_rate','loan_duration','deposit_rate','promo_rate','installment','fee')),
 valid_from date not null,valid_until date not null check(valid_until>=valid_from),
 status text not null default 'pending' check(status in ('pending','approved','revoked','rejected')),
 created_by uuid not null,approved_by uuid,approved_at timestamptz,created_at timestamptz not null default now(),
 check(status<>'approved' or (approved_by is not null and approved_at is not null)),
 unique(original_sha,text_sha,source_url,category,valid_from,valid_until)
);
create table fanpage_care_v1.policy_cards (
 id uuid primary key default gen_random_uuid(),document_id uuid not null references fanpage_care_v1.documents,
 category text not null check(category in ('loan_rate','loan_duration','deposit_rate','promo_rate','installment','fee')),
 exact_text text not null check(length(exact_text) between 1 and 3000),
 scope text not null check(length(scope) between 1 and 1000),
 valid_from date not null,valid_until date not null check(valid_until>=valid_from),
 content_hash text not null check(content_hash ~ '^[a-f0-9]{64}$'),
 status text not null default 'pending' check(status in ('pending','approved','rejected','revoked')),
 created_by uuid not null,approved_by uuid,approved_at timestamptz,created_at timestamptz not null default now(),
 check(status<>'approved' or (approved_by is not null and approved_at is not null)),
 unique(document_id,content_hash)
);
create table fanpage_care_v1.rbo_roster (
 id uuid primary key default gen_random_uuid(),staff_code text unique not null check(staff_code ~ '^[A-Z][A-Z0-9_-]{1,19}$'),
 specialty text[] not null check(cardinality(specialty) between 1 and 8 AND specialty <@ array['merchant','auto','home','business','deposit','card','account','service']::text[]),
 capacity integer not null check(capacity between 1 and 50),available boolean not null default true,
 updated_at timestamptz not null default now()
);
create table fanpage_care_v1.lead_reviews (
 id uuid primary key default gen_random_uuid(),source_lead_id uuid not null unique,
 product text not null check(product in ('merchant','auto','home','business','deposit','card','account','service')),
 priority text not null check(priority in ('HOT','WARM','COLD','SERVICE')),
 suggested_rbo uuid references fanpage_care_v1.rbo_roster,
 assigned_rbo uuid references fanpage_care_v1.rbo_roster,
 state text not null default 'pending' check(state in ('pending','assigned','accepted','closed','withdrawn')),
 follow_up_at timestamptz,created_by uuid not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check((product='service')=(priority='SERVICE')),
 check(state not in ('assigned','accepted') or assigned_rbo is not null)
);
create table fanpage_care_v1.quality_daily (
 day_vn date primary key,approved_knowledge integer not null,expired_knowledge integer not null,
 pending_proposals integer not null,completed_drafts integer not null,quality_findings integer not null,
 pending_leads integer not null,overdue_leads integer not null,cap_vnd bigint not null,spent_vnd bigint not null,reserved_vnd bigint not null,
 refreshed_at timestamptz not null default now()
);
create or replace function fanpage_care_v1.refresh_quality() returns void language plpgsql security invoker set search_path='' as $$
declare d date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform 1 from fanpage_care_v1.controls where id for update;
 -- No auto approval or policy edits. Existing retrieval already excludes expired knowledge.
 insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code)
 select k.category,k.id,'source_expired_review'
 from fanpage_care_v1.knowledge k where k.status='approved' and k.valid_until<=clock_timestamp()
 and not exists(select 1 from fanpage_care_v1.learning_proposals l where l.source_id=k.id and l.reason_code='source_expired_review');
 insert into fanpage_care_v1.quality_daily(day_vn,approved_knowledge,expired_knowledge,pending_proposals,completed_drafts,quality_findings,pending_leads,overdue_leads,cap_vnd,spent_vnd,reserved_vnd)
 select d,(select count(*) from fanpage_care_v1.knowledge where status='approved' and valid_from<=now() and valid_until>now()),
 (select count(*) from fanpage_care_v1.knowledge where status='approved' and valid_until<=now()),
 (select count(*) from fanpage_care_v1.learning_proposals where status='pending'),
 (select count(*) from fanpage_care_v1.public_drafts where state='complete' and day_vn=d),
 (select count(*) from fanpage_care_v1.audit where reason_code='approved_text_not_preserved' and (created_at at time zone 'Asia/Ho_Chi_Minh')::date=d),
 (select count(*) from fanpage_care_v1.lead_reviews where state='pending'),
 (select count(*) from fanpage_care_v1.lead_reviews where state in ('assigned','accepted') and follow_up_at<now()),
 c.cap_vnd,coalesce(b.spent_vnd,0),coalesce(b.reserved_vnd,0)
 from fanpage_care_v1.controls c left join fanpage_care_v1.monthly_budget b on b.month_start=date_trunc('month',d)::date where c.id
 on conflict(day_vn) do update set approved_knowledge=excluded.approved_knowledge,expired_knowledge=excluded.expired_knowledge,pending_proposals=excluded.pending_proposals,completed_drafts=excluded.completed_drafts,quality_findings=excluded.quality_findings,pending_leads=excluded.pending_leads,overdue_leads=excluded.overdue_leads,cap_vnd=excluded.cap_vnd,spent_vnd=excluded.spent_vnd,reserved_vnd=excluded.reserved_vnd,refreshed_at=now();
end $$;
do $$ declare t text; begin
 foreach t in array array['documents','policy_cards','rbo_roster','lead_reviews','quality_daily'] loop
 execute format('alter table fanpage_care_v1.%I enable row level security',t);
 execute format('revoke all on table fanpage_care_v1.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
revoke all on function fanpage_care_v1.refresh_quality() from public,anon,authenticated,service_role;
