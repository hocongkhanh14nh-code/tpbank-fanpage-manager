alter table fanpage_care_v1.source_checks drop constraint source_checks_source_id_check;
alter table fanpage_care_v1.source_checks add constraint source_checks_source_id_check check(source_id in ('qr-product','softpos-product','auto-product','home-product','deposit-product','business-product','card-product','account-product','account-shopname'));
create or replace function fanpage_care_v1.monitored_sources()
returns table(source_id text,source_url text,marker text) language sql immutable security invoker set search_path='' as $$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','tiết kiệm|Ti&#7871;t ki&#7879;m'),
 ('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','vay.*kinh doanh|vay vốn kinh doanh'),
 ('card-product','https://tpb.vn/khach-hang-ca-nhan/the','Thẻ tín dụng|th&#7867; t&#237;n d&#7909;ng'),
 ('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','Nickname/Shopname|Shopname/Nickname|Shopname'),
 ('account-shopname','https://tpb.vn/tin-tuc/tin-tpbank/chon-tai-khoan-shop-name-tron-trieu-don','Shopname|SHOPNAME|Shop Name')
$$;
revoke all on function fanpage_care_v1.monitored_sources() from public,anon,authenticated,service_role;
create or replace function fanpage_care_v1.research_catalog() returns table(source_id text,source_url text,question text,answer text,category text) language sql immutable security invoker set search_path='' as $$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng TPBank là gì?','QR Vạn năng là giải pháp giúp nhận thanh toán từ nhiều nền tảng và hỗ trợ thanh toán đa quốc gia qua một mã QR. Điều kiện và phạm vi sử dụng cần được đối chiếu với chính sách hiện hành.','product'),
('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','TPBank SoftPOS là gì?','TPBank SoftPOS hỗ trợ sử dụng điện thoại thông minh phù hợp để chấp nhận thanh toán thẻ mà không cần máy POS riêng. Điều kiện thiết bị, đăng ký dịch vụ và phí cần được đối chiếu với quy định hiện hành.','product'),
('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','TPBank có sản phẩm vay mua ô tô không?','TPBank có sản phẩm vay mua ô tô. Điều kiện cấp tín dụng và hồ sơ cần được xác minh theo quy định hiện hành và từng trường hợp cụ thể.','product'),
('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','TPBank có hỗ trợ vay mua nhà và xây sửa nhà không?','TPBank cung cấp sản phẩm vay mua nhà và xây sửa nhà. Việc cấp tín dụng phụ thuộc điều kiện sản phẩm, hồ sơ và quy định hiện hành.','product'),
('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','TPBank có các sản phẩm tiết kiệm không?','TPBank có các sản phẩm tiết kiệm với các đặc điểm khác nhau. Khách hàng cần đối chiếu thông tin từng sản phẩm và điều kiện áp dụng trước khi lựa chọn.','product'),
('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','TPBank có giải pháp vay vốn kinh doanh không?','TPBank cung cấp giải pháp vay thế chấp phục vụ nhu cầu vốn kinh doanh. Điều kiện cấp tín dụng, hồ sơ và phạm vi áp dụng cần được đối chiếu với quy định hiện hành.','product'),
('card-product','https://tpb.vn/khach-hang-ca-nhan/the','TPBank có thẻ tín dụng quốc tế không?','TPBank cung cấp các dòng thẻ tín dụng quốc tế. Quyền lợi, điều kiện mở và sử dụng phụ thuộc từng sản phẩm và quy định hiện hành.','product'),
('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','TPBank có tài khoản Shopname không?','TPBank cung cấp tài khoản Shopname phục vụ nhận tiền theo tên giao dịch. Phạm vi hỗ trợ và điều kiện sử dụng cần đối chiếu thông tin chính thức hiện hành.','product'),
 ('account-shopname','https://tpb.vn/tin-tuc/tin-tpbank/chon-tai-khoan-shop-name-tron-trieu-don','TPBank có tài khoản Shopname không?','TPBank có giải pháp tài khoản Shopname phục vụ nhu cầu nhận tiền theo tên giao dịch. Điều kiện và phạm vi sử dụng cần đối chiếu thông tin chính thức hiện hành.','product')
$$;
revoke all on function fanpage_care_v1.research_catalog() from public,anon,authenticated,service_role;
