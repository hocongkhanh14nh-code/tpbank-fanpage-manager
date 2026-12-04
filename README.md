# Fanpage Manager – TPBank Phú Quốc (PWA, STAGING)

Ứng dụng web cài được lên điện thoại để **đọc và duyệt bài fanpage** do Claude soạn. Bài chỉ được đăng sau khi người duyệt đồng ý.

- Nối vào Edge Function `fanpage-ai` trên Supabase **KHCN-TASK-STAGING**. Không đụng tới KHCN TASK Production.
- Mọi quyền và chốt chặn do máy chủ quyết định: không tự duyệt bài mình tạo/sửa/gửi, không duyệt bài FAIL, bài WARNING phải có ghi chú ≥ 10 ký tự.
- Giao diện chặn thêm: không duyệt bài chưa có kết quả tuân thủ; từ chối phải ghi lý do ≥ 10 ký tự.

## Bảo mật

- Không có mật khẩu, khoá bí mật hay dữ liệu khách hàng trong mã nguồn. `config.js` chỉ chứa địa chỉ Supabase và khoá *publishable* (khoá công khai, được thiết kế để nằm trong ứng dụng trình duyệt).
- Mật khẩu chỉ gửi thẳng tới Supabase Auth, không lưu trong ứng dụng.
- Service worker chỉ lưu khung ứng dụng (HTML/CSS/JS/biểu tượng), không lưu bài viết, phiên đăng nhập hay phản hồi máy chủ.
- Chính sách CSP chỉ cho phép kết nối tới chính trang và máy chủ Supabase STAGING; mọi dữ liệu hiển thị bằng `textContent` (không chèn HTML).
- Tự đăng xuất sau 60 phút không dùng (đổi trong `config.js`).

## Đưa lên GitHub Pages

1. Đẩy toàn bộ thư mục này lên nhánh `main` của repo.
2. Repo → Settings → Pages → Source: *Deploy from a branch*, nhánh `main`, thư mục `/ (root)`.
3. Thêm `https://<tên-tài-khoản>.github.io` vào danh sách `allowedOrigins` của Edge Function (bản v8).

## Kiểm thử

Bộ kiểm thử giao diện (25 hạng mục) chạy với máy chủ giả lập API v7: đăng nhập, phân quyền, chặn tự duyệt, FAIL/WARNING, gửi duyệt lại, chống chèn mã, đăng xuất, tự gia hạn phiên, tự đăng xuất khi không dùng, ngoại tuyến, cài đặt PWA, giao diện điện thoại.

Màu và biểu tượng hiện là bản tạm; thay bằng nhận diện chính thức khi Hội sở cung cấp.
