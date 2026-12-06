-- Extend existing daily checks without discarding history or increasing AI usage.
alter table fanpage_care_v1.source_checks add column source_id text not null default 'qr-product' check(source_id in ('qr-product','softpos-product','auto-product','home-product','deposit-product'));
alter table fanpage_care_v1.source_checks drop constraint source_checks_pkey, add primary key(day_vn,source_id);
create or replace function fanpage_care_v1.monitored_sources()
returns table(source_id text,source_url text,marker text) language sql immutable security invoker set search_path='' as $$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','tiết kiệm|Ti&#7871;t ki&#7879;m')
$$;
revoke all on function fanpage_care_v1.monitored_sources() from public,anon,authenticated,service_role;
create or replace function fanpage_care_v1.request_source_check() returns void language plpgsql security invoker set search_path='' as $$
declare d date:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date; rid bigint; s record;
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found then return;end if;
 for s in select * from fanpage_care_v1.monitored_sources() loop
  if not exists(select 1 from fanpage_care_v1.source_checks x where x.day_vn=d and x.source_id=s.source_id) then
   rid:=net.http_get(s.source_url,'{}'::jsonb,'{"Accept":"text/html","Accept-Language":"vi-VN,vi;q=0.9"}'::jsonb,10000);
   insert into fanpage_care_v1.source_checks(day_vn,source_id,request_id) values(d,s.source_id,rid);
  end if;
 end loop;
end $$;
create or replace function fanpage_care_v1.collect_source_checks() returns void language plpgsql security invoker set search_path='' as $$
declare s record; r record; h text; prev text; next_state text; reason text; have_response boolean;
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found then return;end if;
 for s in select x.day_vn,x.source_id,x.request_id,x.created_at,m.source_url,m.marker from fanpage_care_v1.source_checks x join fanpage_care_v1.monitored_sources() m using(source_id) where x.state='requested' order by x.day_vn,x.source_id limit 35 for update of x loop
  select status_code,content_type,content,timed_out,error_msg into r from net._http_response where id=s.request_id;
  have_response:=found;
  if not have_response and s.created_at>=now()-interval '30 minutes' then continue;end if;
  h:=null;prev:=null;
  if have_response and r.status_code=200 and not coalesce(r.timed_out,false) and r.error_msg is null and coalesce(r.content_type,'') ilike '%text/html%' and octet_length(coalesce(r.content,'')) between 1 and 2000000 and coalesce(r.content,'') ~* s.marker then
   h:=encode(sha256(convert_to(r.content,'UTF8')),'hex');
   select content_hash into prev from fanpage_care_v1.source_checks where day_vn<s.day_vn and source_id=s.source_id and content_hash is not null order by day_vn desc limit 1;
   next_state:=case when prev is null then 'baseline' when prev=h then 'unchanged' else 'changed_review' end;
  else next_state:='unavailable';end if;
  update fanpage_care_v1.source_checks set state=next_state,http_status=case when have_response then r.status_code else null end,content_hash=h,checked_at=now() where day_vn=s.day_vn and source_id=s.source_id;
  if next_state in ('changed_review','unavailable') then
   reason:=case when next_state='changed_review' then 'source_snapshot_changed' else 'source_monitor_unavailable' end;
   insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code)
   select k.category,k.id,reason from fanpage_care_v1.knowledge k
   where k.source_url=s.source_url and k.status='approved' and not exists(select 1 from fanpage_care_v1.learning_proposals l where l.source_id=k.id and l.status='pending' and l.reason_code=reason);
   -- Do not alter answer, version or human approval. Hold existing answers until new version reviewed.
   update fanpage_care_v1.knowledge set scope=scope||jsonb_build_object('conditions_verified',false,'source_monitor_hold',true,'review_required',true)
   where source_url=s.source_url and status='approved' and scope->>'source_monitor_hold' is distinct from 'true';
  end if;
 end loop;
end $$;
revoke all on function fanpage_care_v1.request_source_check() from public,anon,authenticated,service_role;
revoke all on function fanpage_care_v1.collect_source_checks() from public,anon,authenticated,service_role;