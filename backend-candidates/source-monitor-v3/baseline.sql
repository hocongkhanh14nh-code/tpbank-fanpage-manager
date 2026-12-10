CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.monitored_sources()
 RETURNS TABLE(source_id text, source_url text, marker text)
 LANGUAGE sql IMMUTABLE SET search_path TO '' AS $function$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','tiết kiệm|Ti&#7871;t ki&#7879;m'),
 ('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','vay.*kinh doanh|vay vốn kinh doanh'),
 ('card-product','https://tpb.vn/khach-hang-ca-nhan/the','Thẻ tín dụng|th&#7867; t&#237;n d&#7909;ng'),
 ('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','Nickname/Shopname|Shopname/Nickname|Shopname'),
 ('account-shopname','https://tpb.vn/tin-tuc/tin-tpbank/chon-tai-khoan-shop-name-tron-trieu-don','Shopname|SHOPNAME|Shop Name')
$function$;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.refresh_research_queue()
 RETURNS void LANGUAGE plpgsql SET search_path TO '' AS $function$
begin
 perform 1 from fanpage_care_v52_preview.controls where id and learning and not live_enabled for update;
 if not found then return;end if;
 insert into fanpage_care_v52_preview.research_queue(source_id,source_url,reason,checked_at,snapshot_hash)
 select s.source_id,s.source_url,case
 when c.state='unavailable' or c.checked_at<now()-interval '36 hours' then 'source_unavailable'
 when c.state='changed_review' then 'source_changed'
 when exists(select 1 from fanpage_care_v52_preview.knowledge k where k.source_url=s.source_url and k.status='approved' and k.visibility='public' and k.valid_from<=now() and k.valid_until>now() and k.scope->>'general'='true' and k.scope->>'conditions_verified'='true') then 'covered'
 when exists(select 1 from fanpage_care_v52_preview.knowledge k where k.source_url=s.source_url and k.status='pending') then 'awaiting_review'
 else 'knowledge_gap' end,c.checked_at,c.content_hash
 from fanpage_care_v52_preview.monitored_sources() s join lateral(select x.state,x.checked_at,x.content_hash from fanpage_care_v52_preview.source_checks x where x.source_id=s.source_id and x.checked_at is not null order by x.day_vn desc limit 1)c on true
 on conflict(source_id) do update set source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,refreshed_at=now();
end $function$;
REVOKE ALL ON FUNCTION fanpage_care_v52_preview.monitored_sources(),fanpage_care_v52_preview.refresh_research_queue() FROM PUBLIC,anon,authenticated,service_role;
