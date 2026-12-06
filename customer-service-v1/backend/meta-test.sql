-- Real Meta test-only outbox. No production page token, no customer event payload.
create table fanpage_care_v1.meta_test_outbox (
 id uuid primary key default gen_random_uuid(),event_hash text unique not null check(event_hash ~ '^[a-f0-9]{64}$'),
 page_hash text not null check(page_hash ~ '^[a-f0-9]{64}$'),actor_hash text not null check(actor_hash ~ '^[a-f0-9]{64}$'),
 channel text not null check(channel in ('messenger','comment')),target text check(target is null or target ~ '^[0-9]{1,30}(_[0-9]{1,30})?$'),
 event_at timestamptz not null,knowledge_id uuid not null references fanpage_care_v1.knowledge,
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),answer_hash text not null check(answer_hash ~ '^[a-f0-9]{64}$'),
 state text not null default 'pending' check(state in ('pending','reserved','sent','failed','uncertain','blocked','expired')),
 owner_approved_by uuid,owner_approved_at timestamptz,meta_http_status integer,reason text,
 created_at timestamptz not null default now(),finished_at timestamptz,
 check(state not in ('reserved','sent','failed','uncertain') or (owner_approved_by is not null and owner_approved_at is not null)),
 check(state in ('pending','reserved') or target is null)
);
alter table fanpage_care_v1.meta_test_outbox enable row level security;
revoke all on fanpage_care_v1.meta_test_outbox from public,anon,authenticated,service_role;
create function fanpage_care_v1.expire_meta_tests() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from fanpage_care_v1.controls where id for update;
 update fanpage_care_v1.meta_test_outbox set state='expired',target=null,finished_at=now(),reason='test_window_expired' where state='pending' and event_at<now()-interval '10 minutes';
 update fanpage_care_v1.meta_test_outbox set state='uncertain',target=null,finished_at=now(),reason='interrupted_no_retry' where state='reserved' and owner_approved_at<now()-interval '2 minutes';
 delete from fanpage_care_v1.meta_test_outbox where created_at<now()-interval '30 days' and state not in ('pending','reserved');
end $$;
revoke all on function fanpage_care_v1.expire_meta_tests() from public,anon,authenticated,service_role;
