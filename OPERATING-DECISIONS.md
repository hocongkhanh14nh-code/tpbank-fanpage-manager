# Quyết định vận hành đề xuất – 04/12/2026

## 1. Hosting và môi trường

**Lựa chọn:** Netlify cho frontend, Supabase cho backend; dùng Netlify site hiện có `tpbank-ai-fanpage-manager` dành cho dự án Fanpage, sau khi kết nối đúng repository.

- Đã tìm thấy Netlify site `tpbank-ai-fanpage-manager`; hiện site yêu cầu SSO cho tất cả deploy, chưa có deployment nào và chưa có environment variables. Không nhầm site này với Netlify/Supabase của KHCN-TASK.
- `main` là nhánh Production; mọi pull request/feature branch chạy Deploy Preview.
- Netlify Deploy Contexts phải có biến riêng cho Production và Deploy Preview. Netlify hỗ trợ tách giá trị biến theo Production, Deploy Previews và Branch deploys.
- Deploy Preview kết nối Supabase Staging hiện có; Production chỉ được bật sau khi có Supabase project riêng cho Fanpage Production và migration đã được rà soát.
- Không kết nối Fanpage Production vào database KHCN-TASK chỉ vì dùng chung tổ chức/người dùng.
- Frontend chỉ được chứa Supabase publishable key; mọi API key, token và thông tin xác thực phải ở server-side secrets.
- Preview chứa dữ liệu nghiệp vụ phải được bảo vệ bằng SSO/password; không mở công khai nếu chưa đánh giá dữ liệu và quyền truy cập.

**Điều kiện còn thiếu:** Netlify connector hiện không có thao tác liên kết Git repository với site hoặc tạo deploy từ repository; cần kết nối repository `hocongkhanh14nh-code/tpbank-fanpage-manager` trong Netlify UI, chọn `main` là Production branch và bật Deploy Previews. Sau đó mới cấu hình biến riêng cho Preview/Production. Supabase Production project và secrets cũng chưa được tạo/cấu hình. Vì vậy hiện chưa có Preview deployment hoặc Production deployment được xác minh.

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
