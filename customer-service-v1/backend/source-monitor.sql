-- Single allowlisted official-source daily monitoring. No customer data, AI call, or live sending.
create table fanpage_care_v1.source_checks (
 day_vn date primary key, request_id bigint not null unique,
 state text not null default 'requested' check(state in ('requested','baseline','unchanged','changed_review','unavailable')),
 http_status integer, content_hash text check(content_hash is null or content_hash ~ '^[a-f0-9]{64}$'),
 checked_at timestamptz, created_at timestamptz not null default now()
);
alter table fanpage_care_v1.source_checks enable row level security;
revoke all on table fanpage_care_v1.source_checks from public,anon,authenticated,service_role;
create function fanpage_care_v1.request_source_check() returns void language plpgsql security invoker set search_path='' as $$
declare d date:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date; rid bigint;
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found or exists(select 1 from fanpage_care_v1.source_checks where day_vn=d) then return;end if;
 rid:=net.http_get('https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','{}'::jsonb,'{"Accept":"text/html","Accept-Language":"vi-VN,vi;q=0.9"}'::jsonb,10000);
 insert into fanpage_care_v1.source_checks(day_vn,request_id) values(d,rid);
end $$;
create function fanpage_care_v1.collect_source_checks() returns void language plpgsql security invoker set search_path='' as $$
declare s record; r record; h text; prev text; next_state text; checked_source constant text:='https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang';
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found then return;end if;
 for s in select day_vn,request_id,created_at from fanpage_care_v1.source_checks where state='requested' order by day_vn limit 7 for update loop
  select status_code,content_type,content,timed_out,error_msg into r from net._http_response where id=s.request_id;
  if not found then
   if s.created_at<now()-interval '30 minutes' then update fanpage_care_v1.source_checks set state='unavailable',checked_at=now() where day_vn=s.day_vn;end if;
   continue;
  end if;
  h:=null;
  if r.status_code=200 and not coalesce(r.timed_out,false) and r.error_msg is null and coalesce(r.content_type,'') ilike '%text/html%' and octet_length(coalesce(r.content,'')) between 1 and 2000000 and (coalesce(r.content,'') ilike '%QR Vạn năng%' or coalesce(r.content,'') ilike '%QR V&#7841;n n&#259;ng%') then
   h:=encode(sha256(convert_to(r.content,'UTF8')),'hex');
   select content_hash into prev from fanpage_care_v1.source_checks where day_vn<s.day_vn and content_hash is not null order by day_vn desc limit 1;
   next_state:=case when prev is null then 'baseline' when prev=h then 'unchanged' else 'changed_review' end;
  else next_state:='unavailable';end if;
  update fanpage_care_v1.source_checks set state=next_state,http_status=r.status_code,content_hash=h,checked_at=now() where day_vn=s.day_vn;
  if next_state in ('changed_review','unavailable') then
   insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code)
   select k.category,k.id,case when next_state='changed_review' then 'source_snapshot_changed' else 'source_monitor_unavailable' end from fanpage_care_v1.knowledge k
   where k.source_url=checked_source and k.status='approved' and not exists(select 1 from fanpage_care_v1.learning_proposals l where l.source_id=k.id and l.status='pending' and l.reason_code=case when next_state='changed_review' then 'source_snapshot_changed' else 'source_monitor_unavailable' end);
  end if;
 end loop;
end $$;
revoke all on function fanpage_care_v1.request_source_check() from public,anon,authenticated,service_role;
revoke all on function fanpage_care_v1.collect_source_checks() from public,anon,authenticated,service_role;
