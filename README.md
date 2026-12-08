# Fanpage Manager – TPBank Phú Quốc (PWA)

Ứng dụng web cài được lên điện thoại để **đọc và duyệt bài fanpage** do Claude soạn. Bài chỉ được đăng sau khi người duyệt đồng ý.

- Frontend Production trên Netlify dùng Supabase **KHCN-TASK-STAGING**. Một số Preview có endpoint và schema riêng trong cùng dự án. Xác minh origin, dự án, endpoint và phạm vi dữ liệu trước khi thử nghiệm.
- Máy chủ quyết định quyền và chốt chặn phê duyệt. Các ngoại lệ của Owner phụ thuộc quyền được backend cấp và phải qua xác nhận tương ứng trên giao diện.

## Màn "Lịch đăng"

- Xem bài theo tuần (3 tuần, bấm Tuần trước/sau), có khay "Chưa hẹn ngày" và bộ đếm số bài/tuần so với mục tiêu (`weeklyTarget` trong `config.js`).
- **Kéo thẻ bài sang ngày khác** để đổi ngày đăng dự kiến (giữ giờ cũ; bài chưa có giờ lấy 19:30). Trên điện thoại dùng nút "← 1 ngày / 1 ngày →". Có nút Hoàn tác sau mỗi lần đổi.
- **Bấm vào bài** để sửa tiêu đề/nội dung/ngày giờ, hoặc Lưu trữ (Bỏ bài) / Khôi phục. Chỉ đổi ngày giờ thì trạng thái duyệt và kết quả tuân thủ giữ nguyên. Sửa chữ thì bài về **Nháp**, mất phê duyệt, tuân thủ bị đánh dấu "cần kiểm tra lại" (giao diện hỏi xác nhận trước khi lưu).
- Ngày giờ chỉ là **dự kiến**. Bài đã hẹn giờ trên Facebook, đã đăng hoặc đã lưu trữ bị khoá không đổi lịch. Không đặt ngày trong quá khứ. Vai trò chỉ duyệt/xem (Approver, Analyst) chỉ xem được lịch.
- Các thao tác lịch dùng `reschedule_content`, `archive_content` và `restore_content`. Việc đổi lịch được ghi trong `metadata.schedule_log` của bài.

## Bảo mật

- Không có mật khẩu, khoá bí mật hay dữ liệu khách hàng trong mã nguồn. `config.js` chỉ chứa địa chỉ Supabase và khoá *publishable* (khoá công khai, được thiết kế để nằm trong ứng dụng trình duyệt).
- Mật khẩu chỉ gửi thẳng tới Supabase Auth, không lưu trong ứng dụng.
- Service worker chỉ lưu khung ứng dụng (HTML/CSS/JS/biểu tượng), không lưu bài viết, phiên đăng nhập hay phản hồi máy chủ.
- Chính sách CSP chỉ cho phép kết nối tới chính trang và máy chủ Supabase STAGING; mọi dữ liệu hiển thị bằng `textContent` (không chèn HTML).
- Tự đăng xuất sau 60 phút không dùng (đổi trong `config.js`).

## Phát hành

Netlify Production theo dõi nhánh `main`. Trước khi phát hành, đối chiếu commit đang phục vụ, phiên bản Edge Functions và migration có liên quan. Quyết định vận hành ban đầu yêu cầu một dự án Supabase riêng cho Production. Việc dùng chung dự án hiện tại cần được Owner đối soát trước khi thay đổi kiến trúc triển khai. Xem [điều kiện phát hành](OPERATING-DECISIONS.md) và [hồ sơ release](docs/releases/).

## Kiểm thử

- `node tests/meta_connect_server_test.mjs` chạy với Node 22.15+ và nạp Edge Function từ repo. Auth và PostgreSQL được giả lập trong tiến trình.
- `python tests/ui_meta_connect_test.py` dùng Playwright 1.57.0 và Chromium. Playwright phục vụ file local qua định tuyến giả lập, chặn mạng ngoài và mô phỏng OAuth, chọn Page, kiểm tra và ngắt kết nối.
- Xem [hướng dẫn QA E2E cô lập](tests/e2e/README.md) cho các bài cần Auth, Storage và PostgreSQL cục bộ.


## Brand and marketing baseline (proposed on feature branch)

- The header uses the original TPBank logo image served from the official `tpb.vn` website; the logo artwork itself is not redrawn or approximated.
- The Content Security Policy permits images from `https://tpb.vn` solely to load that official logo asset.
- Initial editorial mix: 35% merchant payments (POS, SoftPOS, QR Vạn Năng), 25% business banking (HKD/DN accounts and tax-payment education; corporate payroll only unless HKD eligibility is internally confirmed), 25% lending (auto, resettlement plot, home construction/renovation; the latter two require current internal product-policy confirmation before publication), and 15% trust, financial education and local community content.
- Initial calendar planning target: 4 content items per week. This is a provisional operating baseline, not a performance KPI or a promise of reach/leads/sales. Review after 4 weeks of real operating data.
- This is not a complete TPBank brand guideline. Exact typography, clear space, background variants, co-branding and campaign artwork still require an approved internal brand kit.
