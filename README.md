# Fanpage Manager – TPBank Phú Quốc (PWA, STAGING)

Ứng dụng web cài được lên điện thoại để **đọc và duyệt bài fanpage** do Claude soạn. Bài chỉ được đăng sau khi người duyệt đồng ý.

- Nối vào Edge Function `fanpage-ai` trên Supabase **KHCN-TASK-STAGING**. Không đụng tới KHCN TASK Production.
- Mọi quyền và chốt chặn do máy chủ quyết định: không tự duyệt bài mình tạo/sửa/gửi, không duyệt bài FAIL, bài WARNING phải có ghi chú ≥ 10 ký tự.
- Giao diện chặn thêm: không duyệt bài chưa có kết quả tuân thủ; từ chối phải ghi lý do ≥ 10 ký tự.

## Màn "Lịch đăng"

- Xem bài theo tuần (3 tuần, bấm Tuần trước/sau), có khay "Chưa hẹn ngày" và bộ đếm số bài/tuần so với mục tiêu (`weeklyTarget` trong `config.js`).
- **Kéo thẻ bài sang ngày khác** để đổi ngày đăng dự kiến (giữ giờ cũ; bài chưa có giờ lấy 19:30). Trên điện thoại dùng nút "← 1 ngày / 1 ngày →". Có nút Hoàn tác sau mỗi lần đổi.
- **Bấm vào bài** để sửa tiêu đề/nội dung/ngày giờ, hoặc Lưu trữ (Bỏ bài) / Khôi phục. Chỉ đổi ngày giờ thì trạng thái duyệt và kết quả tuân thủ giữ nguyên. Sửa chữ thì bài về **Nháp**, mất phê duyệt, tuân thủ bị đánh dấu "cần kiểm tra lại" (giao diện hỏi xác nhận trước khi lưu).
- Ngày giờ chỉ là **dự kiến**. Bài đã hẹn giờ trên Facebook, đã đăng hoặc đã lưu trữ bị khoá không đổi lịch. Không đặt ngày trong quá khứ. Vai trò chỉ duyệt/xem (Approver, Analyst) chỉ xem được lịch.
- Máy chủ cần bản `fanpage-ai` v9 (thêm `reschedule_content`, `archive_content`, `restore_content`). Việc đổi lịch được ghi trong `metadata.schedule_log` của bài.

## Bảo mật

- Không có mật khẩu, khoá bí mật hay dữ liệu khách hàng trong mã nguồn. `config.js` chỉ chứa địa chỉ Supabase và khoá *publishable* (khoá công khai, được thiết kế để nằm trong ứng dụng trình duyệt).
- Mật khẩu chỉ gửi thẳng tới Supabase Auth, không lưu trong ứng dụng.
- Service worker chỉ lưu khung ứng dụng (HTML/CSS/JS/biểu tượng), không lưu bài viết, phiên đăng nhập hay phản hồi máy chủ.
- Chính sách CSP chỉ cho phép kết nối tới chính trang và máy chủ Supabase STAGING; mọi dữ liệu hiển thị bằng `textContent` (không chèn HTML).
- Tự đăng xuất sau 60 phút không dùng (đổi trong `config.js`).

## Đưa lên GitHub Pages

1. Đẩy toàn bộ thư mục này lên nhánh `main` của repo.
2. Repo → Settings → Pages → Source: *Deploy from a branch*, nhánh `main`, thư mục `/ (root)`.
3. Thêm `https://<tên-tài-khoản>.github.io` vào danh sách `allowedOrigins` của Edge Function (bản v8 trở lên).

## Kiểm thử

Bộ kiểm thử giao diện (25 hạng mục màn Duyệt bài + 28 hạng mục màn Lịch đăng) chạy với máy chủ giả lập API v9: đăng nhập, phân quyền, chặn tự duyệt, FAIL/WARNING, gửi duyệt lại, chống chèn mã, đăng xuất, tự gia hạn phiên, tự đăng xuất khi không dùng, ngoại tuyến, cài đặt PWA, giao diện điện thoại.

Màu và biểu tượng hiện là bản tạm; thay bằng nhận diện chính thức khi Hội sở cung cấp.


## Brand and marketing baseline (proposed on feature branch)

- The header uses the original TPBank logo image served from the official `tpb.vn` website; the logo artwork itself is not redrawn or approximated.
- The Content Security Policy permits images from `https://tpb.vn` solely to load that official logo asset.
- Initial editorial mix: 35% merchant payments (POS, SoftPOS, QR Vạn Năng), 25% business banking (HKD/DN accounts and tax-payment education; corporate payroll only unless HKD eligibility is internally confirmed), 25% lending (auto, resettlement plot, home construction/renovation; the latter two require current internal product-policy confirmation before publication), and 15% trust, financial education and local community content.
- Initial calendar planning target: 4 content items per week. This is a provisional operating baseline, not a performance KPI or a promise of reach/leads/sales. Review after 4 weeks of real operating data.
- This is not a complete TPBank brand guideline. Exact typography, clear space, background variants, co-branding and campaign artwork still require an approved internal brand kit.
