-- Care Preview only: bounded exact-byte public PDF archive + proactive review queue.
alter table fanpage_care_v1.source_checks drop constraint source_checks_source_id_check;
alter table fanpage_care_v1.source_checks add constraint source_checks_source_id_check check(source_id in ('qr-product','softpos-product','auto-product','home-product','deposit-product','business-product','card-product','account-product'));
create or replace function fanpage_care_v1.monitored_sources()
returns table(source_id text,source_url text,marker text) language sql immutable security invoker set search_path='' as $$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','tiết kiệm|Ti&#7871;t ki&#7879;m'),
 ('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','vay.*kinh doanh|vay vốn kinh doanh'),
 ('card-product','https://tpb.vn/khach-hang-ca-nhan/the','Thẻ tín dụng|th&#7867; t&#237;n d&#7909;ng'),
 ('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','Nickname/Shopname|Shopname/Nickname|Shopname')
$$;
revoke all on function fanpage_care_v1.monitored_sources() from public,anon,authenticated,service_role;
create table fanpage_care_v1.public_pdf_archive (
 original_sha text primary key check(original_sha ~ '^[a-f0-9]{64}$'),
 source_url text not null check(source_url like 'https://tpb.vn/%'),
 bytes bytea not null check(octet_length(bytes) between 5 and 2097152 and substring(bytes from 1 for 5)=convert_to('%PDF-','UTF8') and encode(sha256(bytes),'hex')=original_sha),
 created_by uuid not null, created_at timestamptz not null default now()
);
alter table fanpage_care_v1.public_pdf_archive enable row level security;
revoke all on fanpage_care_v1.public_pdf_archive from public,anon,authenticated,service_role;
create table fanpage_care_v1.research_queue (
 source_id text primary key, source_url text not null check(source_url like 'https://tpb.vn/%'),
 reason text not null check(reason in ('knowledge_gap','source_changed','source_unavailable','awaiting_review','covered')),
 checked_at timestamptz not null, snapshot_hash text check(snapshot_hash is null or snapshot_hash ~ '^[a-f0-9]{64}$'),
 refreshed_at timestamptz not null default now()
);
alter table fanpage_care_v1.research_queue enable row level security;
revoke all on fanpage_care_v1.research_queue from public,anon,authenticated,service_role;
create function fanpage_care_v1.refresh_research_queue() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from fanpage_care_v1.controls where id and learning and not live_enabled for update;
 if not found then return;end if;
 insert into fanpage_care_v1.research_queue(source_id,source_url,reason,checked_at,snapshot_hash)
 select s.source_id,s.source_url,case
 when c.state='unavailable' or c.checked_at<now()-interval '36 hours' then 'source_unavailable'
 when c.state='changed_review' then 'source_changed'
 when exists(select 1 from fanpage_care_v1.knowledge k where k.source_url=s.source_url and k.status='approved' and k.visibility='public' and k.valid_from<=now() and k.valid_until>now() and k.scope->>'general'='true' and k.scope->>'conditions_verified'='true') then 'covered'
 when exists(select 1 from fanpage_care_v1.knowledge k where k.source_url=s.source_url and k.status='pending') then 'awaiting_review'
 else 'knowledge_gap' end,c.checked_at,c.content_hash
 from fanpage_care_v1.monitored_sources() s join lateral(select x.state,x.checked_at,x.content_hash from fanpage_care_v1.source_checks x where x.source_id=s.source_id and x.checked_at is not null order by x.day_vn desc limit 1)c on true
 on conflict(source_id) do update set source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,refreshed_at=now();
end $$;
revoke all on function fanpage_care_v1.refresh_research_queue() from public,anon,authenticated,service_role;
select cron.schedule('fanpage-care-v1-research-daily','20 1 * * *','select fanpage_care_v1.refresh_research_queue()');
