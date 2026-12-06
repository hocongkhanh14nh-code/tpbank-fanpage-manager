-- System-origin drafts may have no human creator; human drafts still require a creator.
alter table fanpage_care_v1.knowledge add column creation_origin text not null default 'human' check(creation_origin in ('human','system_research'));
alter table fanpage_care_v1.knowledge alter column created_by drop not null;
alter table fanpage_care_v1.knowledge add constraint knowledge_origin_actor_check check((creation_origin='human' and created_by is not null) or (creation_origin='system_research' and created_by is null));
create function fanpage_care_v1.research_catalog() returns table(source_id text,source_url text,question text,answer text,category text) language sql immutable security invoker set search_path='' as $$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng TPBank là gì?','QR Vạn năng là giải pháp giúp nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia qua một mã QR. Điều kiện và phạm vi sử dụng cần được đối chiếu với chính sách hiện hành.','product'),
('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','TPBank SoftPOS là gì?','TPBank SoftPOS hỗ trợ sử dụng điện thoại thông minh phù hợp để chấp nhận thanh toán thẻ mà không cần máy POS riêng. Điều kiện thiết bị, đăng ký dịch vụ và phí cần được đối chiếu với quy định hiện hành.','product'),
('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','TPBank có sản phẩm vay mua ô tô không?','TPBank có sản phẩm vay mua ô tô. Điều kiện cấp tín dụng và hồ sơ cần được xác minh theo quy định hiện hành và từng trường hợp cụ thể.','product'),
('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','TPBank có hỗ trợ vay mua nhà và xây sửa nhà không?','TPBank cung cấp sản phẩm vay mua nhà và xây sửa nhà. Việc cấp tín dụng phụ thuộc điều kiện sản phẩm, hồ sơ và quy định hiện hành.','product'),
('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','TPBank có các sản phẩm tiết kiệm không?','TPBank có các sản phẩm tiết kiệm với các đặc điểm khác nhau. Khách hàng cần đối chiếu thông tin từng sản phẩm và điều kiện áp dụng trước khi lựa chọn.','product'),
('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','TPBank có giải pháp vay vốn kinh doanh không?','TPBank cung cấp giải pháp vay thế chấp phục vụ nhu cầu vốn kinh doanh. Điều kiện cấp tín dụng, hồ sơ và phạm vi áp dụng cần được đối chiếu với quy định hiện hành.','product'),
('card-product','https://tpb.vn/khach-hang-ca-nhan/the','TPBank có thẻ tín dụng quốc tế không?','TPBank cung cấp các dòng thẻ tín dụng quốc tế. Quyền lợi, điều kiện mở và sử dụng phụ thuộc từng sản phẩm và quy định hiện hành.','product'),
('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','TPBank có tài khoản Shopname không?','TPBank cung cấp tài khoản Shopname phục vụ nhận tiền theo tên giao dịch. Phạm vi hỗ trợ và điều kiện sử dụng cần đối chiếu thông tin chính thức hiện hành.','product')
$$;
revoke all on function fanpage_care_v1.research_catalog() from public,anon,authenticated,service_role;
create function fanpage_care_v1.prepare_research_drafts() returns integer language plpgsql security invoker set search_path='' as $$
declare s record; k record; n integer:=0; new_id uuid;
begin
 perform 1 from fanpage_care_v1.controls where id and learning and verify_online and not live_enabled for update;
 if not found then return 0;end if;
 for s in select c.*,r.snapshot_hash,r.checked_at from fanpage_care_v1.research_catalog() c join fanpage_care_v1.research_queue r using(source_id,source_url) where r.reason in ('knowledge_gap','source_changed') and r.snapshot_hash is not null and r.checked_at>now()-interval '36 hours' loop
  select id,family_id,version,status,source_hash,scope,valid_until into k from fanpage_care_v1.knowledge x where x.source_url=s.source_url and x.question=s.question order by x.version desc limit 1;
  -- Never override a human rejection or existing pending proposal. Only re-open changed/held or expired approved material.
  if found and (k.status in ('pending','rejected','revoked') or (k.status='approved' and k.source_hash=s.snapshot_hash and k.valid_until>now() and k.scope->>'conditions_verified'='true')) then continue;end if;
  insert into fanpage_care_v1.knowledge(family_id,version,category,visibility,question,answer,source_url,source_hash,scope,valid_from,valid_until,created_by,creation_origin)
  values(coalesce(k.family_id,gen_random_uuid()),coalesce(k.version,0)+1,s.category,'public',s.question,s.answer,s.source_url,s.snapshot_hash,'{"source_kind":"public_web","review_required":true,"conditions_verified":false,"provisional_dates":true,"system_prepared":true}'::jsonb,now(),now()+interval '7 days',null,'system_research') returning id into new_id;
  insert into fanpage_care_v1.learning_proposals(category,source_id,reason_code) values(s.category,new_id,'public_source_review_required');
  insert into fanpage_care_v1.audit(action,actor,entity,reason_code) values('knowledge_proposed',null,new_id,'system_research_pending_human_review');
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function fanpage_care_v1.prepare_research_drafts() from public,anon,authenticated,service_role;
select cron.schedule('fanpage-care-v1-prepare-drafts','25 1 * * *','select fanpage_care_v1.prepare_research_drafts()');
-- Structured reviewer feedback only: no conversation text, customer identifiers or free-text.
create table fanpage_care_v1.quality_feedback (
 id uuid primary key default gen_random_uuid(),
 knowledge_id uuid not null references fanpage_care_v1.knowledge(id),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 reason text not null check(reason in ('correct','missing_condition','wrong_product','outdated_source','unclear','needs_human_review')),
 reviewed_by uuid not null, day_vn date not null, created_at timestamptz not null default now(),
 unique(knowledge_id,source_hash,reviewed_by,day_vn)
);
alter table fanpage_care_v1.quality_feedback enable row level security;
revoke all on table fanpage_care_v1.quality_feedback from public,anon,authenticated,service_role;
