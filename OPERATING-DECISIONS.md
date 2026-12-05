# Quyết định vận hành đề xuất – 04/12/2026

## 1. Hosting và môi trường

**Lựa chọn:** Netlify cho frontend, Supabase cho backend; dùng Netlify site hiện có `tpbank-ai-fanpage-manager` dành cho dự án Fanpage, sau khi kết nối đúng repository.

- Đã kết nối Netlify site `tpbank-ai-fanpage-manager` với repository `hocongkhanh14nh-code/tpbank-fanpage-manager`.
- `main` là nhánh Production. Deployment đầu tiên từ `main` đã hoàn tất ở trạng thái Ready.
- Netlify Branch deploys được đặt ở chế độ chỉ deploy Production branch; Deploy Previews đã bật cho mọi Pull Request hướng vào Production branch/branch deploy branches.
- GitHub Netlify App được giới hạn theo repository và hiện có quyền với `tpbank-fanpage-manager` (cùng `KHCN-TASK` đã được cấp trước đó).
- Deploy Preview dự kiến kết nối Supabase Staging hiện có; Production chỉ được bật sau khi có Supabase project riêng cho Fanpage Production và migration đã được rà soát.
- Netlify Deploy Contexts phải có biến riêng cho Production và Deploy Preview. Netlify hỗ trợ tách giá trị biến theo Production, Deploy Previews và Branch deploys.
- Không kết nối Fanpage Production vào database KHCN-TASK chỉ vì dùng chung tổ chức/người dùng.
- Frontend chỉ được chứa Supabase publishable key; mọi API key, token và thông tin xác thực phải ở server-side secrets.
- Preview chứa dữ liệu nghiệp vụ phải được bảo vệ bằng SSO/password; không mở công khai nếu chưa đánh giá dữ liệu và quyền truy cập.

**Trạng thái Preview:** PR #1 đã chuyển sang Ready for review và Netlify tạo Deploy Preview #1 ở trạng thái Ready. Khi kiểm thử đăng nhập trên iPhone, Supabase `fanpage-ai` trả 403 do allowlist CORS chưa có domain Netlify. Đã cập nhật Edge Function `fanpage-ai` trên Supabase STAGING lên version 10, bổ sung origin site Netlify và Deploy Preview #1. Chưa thay đổi Production và chưa merge PR. Cần người dùng tải lại Preview, đăng nhập và xác nhận luồng danh sách bài/lịch hoạt động; sau đó kiểm tra log mới để xác nhận request không còn 403.

**Điều kiện còn thiếu:** chưa có Supabase Production project riêng cho Fanpage và chưa cấu hình đầy đủ Environment Variables theo từng deploy context. Không thêm API key AI ở giai đoạn này.

## 2. Gemini

**Lựa chọn:** tích hợp Gemini vào Edge Function `fanpage-ai` hiện hữu, không dùng `gemini-assistant` cũ của KHCN-TASK làm backend Fanpage.

Lý do:
- `fanpage-ai` hiện xác thực user và kiểm tra `fanpage.members`/role trước các action.
- `gemini-assistant` cũ xác minh token ở Auth Production nhưng không kiểm tra membership/role Fanpage; `verify_jwt=false`. Không nên tái sử dụng cho dữ liệu và nghiệp vụ Fanpage.
- Gemini API key phải được giữ trong Supabase Edge Function Secrets, không đưa vào `config.js`, HTML, trình duyệt hoặc Git.
- Theo tài liệu Google AI for Developers hiện tại, Interactions API là giao diện mặc định được khuyến nghị cho phát triển mới từ tháng 06/2026. Model khởi điểm đề xuất: `gemini-3.8-flash`; cần thử nghiệm tiếng Việt, tuân thủ, độ trễ và chi phí trước khi mở cho người dùng.
- AI chỉ hỗ trợ nghiên cứu/soạn thảo/đề xuất; không được tự phê duyệt, tự đăng, trả lời khách hàng hoặc đưa ra cam kết sản phẩm.
- Chốt chặn tuân thủ phải là quy tắc server-side độc lập, không dựa riêng vào kết luận của mô hình.

**Điều kiện còn thiếu:** chưa có GEMINI_API_KEY do chủ tài khoản tạo trong Google AI Studio/Google Cloud; chưa có thông tin ngân sách/hạn mức. Vì vậy để AI external calls ở trạng thái khóa cho tới khi cấu hình secret, hạn mức và test xong. Không yêu cầu gửi key qua chat.

## 3. Logo và nhận diện

- Dùng trực tiếp asset logo TPBank được trang chủ chính thức tpb.vn tham chiếu: https://tpb.vn/wps/wcm/connect/a85b875d-ad73-4591-8fd5-e8417a69c316/logo-tpb.png?CACHEID=ROOTWORKSPACE-a85b875d-ad73-4591-8fd5-e8417a69c316-pjudclH&MOD=AJPERES
- Không vẽ lại, không gõ chữ thay logo, không đổi màu hoặc bóp méo tỷ lệ logo.
- Việc dùng đúng file logo không đồng nghĩa đã xác minh toàn bộ brand guideline. Font, khoảng trống an toàn, biến thể nền, đồng thương hiệu và mẫu quảng cáo vẫn cần tài liệu nội bộ được duyệt.

## 4. Định hướng nội dung khởi điểm

Cơ cấu biên tập đề xuất (không phải KPI kinh doanh):
- 35%: thanh toán cho HKD/đơn vị chấp nhận thẻ – POS, SoftPOS, QR Vạn Năng.
- 25%: tài khoản HKD/DN, nội dung hỗ trợ nộp thuế; chi hộ lương cho doanh nghiệp. Không quảng bá dịch vụ chi lương cho HKD nếu chưa có xác nhận sản phẩm nội bộ.
- 25%: cho vay mua ô tô, mua nền tái định cư, xây/sửa nhà. Với nền tái định cư và xây/sửa nhà, chỉ đưa vào lịch nội dung sau khi có tài liệu sản phẩm/chính sách nội bộ xác nhận phạm vi tài trợ và điều kiện áp dụng.
- 15%: giáo dục tài chính, an toàn giao dịch, thương hiệu và cộng đồng địa phương.

Mục tiêu lịch khởi điểm: 4 nội dung/tuần. Đây là mức thử nghiệm để tránh chạy theo số lượng; đánh giá lại sau 4 tuần bằng reach, engagement, qualified inquiries, conversion/lead handoff và thời gian xử lý thực tế. Không đặt KPI reach, lead, chi phí hay dư nợ khi chưa có baseline và phê duyệt.

Mọi nội dung sản phẩm phải tham chiếu tài liệu/điều khoản TPBank còn hiệu lực tại thời điểm đăng. Trang TPBank hiện công bố dịch vụ chi hộ lương dành cho khách hàng tổ chức; không tự suy rộng dịch vụ này sang hộ kinh doanh nếu chưa có xác nhận nội bộ. Không đưa lãi suất, phí, điều kiện, tỷ lệ tài trợ, ưu đãi hoặc cam kết từ bài viết cũ vào nội dung mới nếu chưa kiểm tra lại.

## 5. Điều kiện đưa vào Production

1. Có Supabase Production riêng cho Fanpage.
2. Hoàn tất rà soát bảo mật Edge Functions, đặc biệt chốt chặn compliance ở server.
3. Có test tự động và kiểm thử quyền theo vai trò.
4. Preview được nghiệm thu trên iPhone, Android và desktop.
5. Có backup/restore và phương án rollback.
6. Chủ dự án xác nhận trước khi merge/deploy Production.


## 6. Bổ sung chốt chặn tuân thủ phía máy chủ – STAGING

Trong bước rà soát sau khi người dùng xác nhận luồng duyệt hoạt động, phát hiện Edge Function trước đó chỉ chặn `FAIL` và yêu cầu ghi chú cho `WARNING`; trường hợp không có kết quả tuân thủ hợp lệ có thể không bị chặn ở backend, và xác nhận checkbox WARNING mới chỉ được kiểm tra ở giao diện.

Đã cập nhật `fanpage-ai` trên Supabase STAGING lên version 11:
- Chỉ chấp nhận phê duyệt khi kết quả tuân thủ là `PASS` hoặc `WARNING`.
- `FAIL` bị từ chối.
- `WARNING` yêu cầu cả `acknowledge_warning=true` và ghi chú tối thiểu 10 ký tự.
- Frontend gửi xác nhận WARNING rõ ràng tới máy chủ.
- Không thay đổi Production, schema hoặc dữ liệu bài viết.

Cập nhật nhánh PR để đồng bộ giao diện; cần đợi Netlify tạo lại Deploy Preview và kiểm thử lại các tình huống PASS/WARNING/FAIL/NONE. Chưa coi kiểm thử hồi quy tuân thủ hoàn tất cho tới khi có xác nhận từ Preview.

## 7. Kết nối Meta (Facebook Page) – STAGING, 05/12/2026

**Đã triển khai trên Supabase STAGING (chưa đụng Production):**
- Migration `supabase/migrations/20261205010000_meta_connect.sql`: bảng `fanpage.meta_oauth_states` (state chống CSRF, chỉ lưu băm SHA-256, dùng một lần, hết hạn 10 phút), bổ sung cột cho `fanpage.publishing_accounts`, hàm `fanpage.vault_put/get/del` (security definer, đã thu hồi quyền với anon/authenticated).
- Edge Function `meta-connect` v1 (`supabase/functions/meta-connect/index.ts`): bắt đầu OAuth → callback đổi code lấy token bằng App Secret ở máy chủ → token dài hạn → danh sách Page → chọn Page → lưu Page token trong Supabase Vault (mã hoá) → kiểm tra / làm mới / ngắt kết nối (xoá token). Có Deauthorize và Data Deletion callback xác thực `signed_request`.
- PWA: tab **Facebook** (`facebook.js`). Trình duyệt không bao giờ nhận token; không lưu gì về Meta trong localStorage.
- `fanpage-ai` không thay đổi (vẫn v11).

**Quyền Meta yêu cầu (tối thiểu):** `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Chưa xin `pages_read_user_content`, `pages_manage_engagement` (quản lý bình luận), `read_insights` (thống kê) và **không** xin `business_management` cho tới khi có yêu cầu nghiệp vụ. Có thể đổi qua secret `META_SCOPES` mà không cần sửa code.

**Ba URL cấu hình trong Meta App – không được nhầm lẫn:**
| Mục trong Meta App | URL |
|---|---|
| Facebook Login → Valid OAuth Redirect URIs | `https://dxoxpgudpuespexthacv.supabase.co/functions/v1/meta-connect/callback` |
| Deauthorize Callback URL | `https://dxoxpgudpuespexthacv.supabase.co/functions/v1/meta-connect/deauthorize` |
| Data Deletion Request URL | `https://dxoxpgudpuespexthacv.supabase.co/functions/v1/meta-connect/data-deletion` |

**Secrets cần trong Supabase STAGING → Edge Functions → Secrets:** `META_APP_SECRET` (bắt buộc, chủ dự án tự nhập, không gửi qua chat). Tuỳ chọn: `META_GRAPH_VERSION` (mặc định `v26.0`), `META_LOGIN_CONFIG_ID` (nếu App dùng Facebook Login for Business), `META_SCOPES`.

**Điều kiện để tài khoản kết nối được khi App ở chế độ Development:** người đăng nhập phải có vai trò trong App (Admin/Developer/Tester) và có quyền quản lý Fanpage (task CREATE_CONTENT hoặc MANAGE). Khi đó không cần App Review cho dùng nội bộ.

**Kiểm thử:** `tests/meta_connect_server_test.mjs` (13/13 PASS – CORS, xác thực, callback state giả, chữ ký signed_request), `tests/ui_meta_connect_test.py` (24/24 PASS trên khung iPhone 390px và desktop, gồm hồi quy Duyệt bài/Lịch đăng). Chưa kiểm thử với Meta thật vì chưa có `META_APP_SECRET` và chưa khai báo Redirect URI.

**Chưa làm (giai đoạn sau khi kết nối thật thành công):** đăng bài đã duyệt qua API, đọc Insights, quản lý bình luận, báo cáo.
