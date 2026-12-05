// Kế hoạch nội dung chỉ đọc. Không tự tạo bản ghi, lên lịch hay đăng bài.
const ideas = [
  ["Ngày 1","Tái kết nối","Fanpage trở lại, chia sẻ kiến thức tài chính hữu ích"],
  ["Ngày 3","QR Vạn Năng","Thanh toán QR tại điểm bán Phú Quốc"],
  ["Ngày 5","An toàn","Nhận diện tin nhắn giả mạo ngân hàng"],
  ["Ngày 8","POS/SoftPOS","Giải pháp thanh toán cho cửa hàng và dịch vụ du lịch"],
  ["Ngày 10","Tài khoản","Quản lý dòng tiền hộ kinh doanh"],
  ["Ngày 12","An toàn","5 thói quen bảo vệ tài khoản"],
  ["Ngày 15","QR","Checklist quầy thanh toán mùa cao điểm"],
  ["Ngày 17","Ngân hàng số","Câu hỏi thường gặp về ngân hàng số"],
  ["Ngày 19","Du lịch","Thanh toán không tiền mặt tại Phú Quốc"],
  ["Ngày 22","Giáo dục","Phân biệt tài khoản thanh toán và tiền gửi"],
  ["Ngày 24","An toàn","Cảnh giác đường link lạ và OTP"],
  ["Ngày 26","POS/SoftPOS","Checklist chọn giải pháp thanh toán"],
  ["Ngày 28","Cộng đồng","Hỏi đáp nhu cầu thanh toán hộ kinh doanh"],
  ["Ngày 30","Tổng kết","Tổng kết và khảo sát chủ đề tháng tiếp theo"],
];
const drafts = [
  ["D1 — Chào trở lại", "TPBank Phú Quốc xin chào! 🌿\n\nFanpage sẽ tiếp tục chia sẻ những thông tin hữu ích về thanh toán không tiền mặt, an toàn tài chính và các giải pháp ngân hàng dành cho người dân, hộ kinh doanh tại Phú Quốc.\n\nBạn muốn tìm hiểu chủ đề nào trước: thanh toán QR, POS/SoftPOS hay mẹo bảo vệ tài khoản? Hãy để lại ý kiến (không chia sẻ thông tin cá nhân hoặc tài khoản).\n\n#TPBank #PhuQuoc #ThanhToanKhongTienMat"],
  ["D2 — QR cho cửa hàng", "Khách hàng muốn thanh toán nhanh, cửa hàng muốn đối soát thuận tiện?\n\nThanh toán qua mã QR là một lựa chọn đáng tìm hiểu cho quán ăn, cửa hàng và dịch vụ du lịch tại Phú Quốc. Khi lựa chọn giải pháp, chủ cửa hàng nên kiểm tra tính tương thích, cách nhận thông báo giao dịch và quy trình đối soát.\n\nThông tin chi tiết về sản phẩm QR Vạn Năng và điều kiện áp dụng cần được xác nhận qua kênh chính thức của TPBank trước khi sử dụng.\n\n#QRVanNang #TPBankPhuQuoc"],
  ["D3 — Cảnh giác lừa đảo", "⚠️ Đừng cung cấp OTP hoặc mật khẩu cho bất kỳ ai, kể cả người tự xưng là nhân viên ngân hàng.\n\nKhông truy cập đường link lạ, không cài ứng dụng theo hướng dẫn từ cuộc gọi không rõ nguồn gốc. Khi nghi ngờ, hãy chủ động liên hệ TPBank qua kênh chính thức.\n\nMột phút kiểm tra có thể giúp bạn tránh nhiều rủi ro.\n\n#AnToanTaiChinh #TPBank"],
];
export function createRelaunchPanel({ el, toast }) {
  const root = el("section", { class: "card", "aria-label": "Kế hoạch 30 ngày" });
  const title = el("h2", { text: "Kế hoạch tái khởi động Fanpage — 30 ngày" });
  const note = el("p", { class: "alert", text: "BẢN NHÁP — chưa phê duyệt. Không tự đăng hoặc lên lịch. Các khung 07:30–08:30, 11:30–12:30 và 19:00–20:30 chỉ là giả thuyết thử nghiệm." });
  const table = el("div", { class: "list" }, ...ideas.map(([day, pillar, idea]) =>
    el("div", { class: "card" }, el("strong", { text: day + " · " + pillar }), el("p", { text: idea }))));
  const draftList = el("div", { class: "list" }, ...drafts.map(([name, body]) =>
    el("div", { class: "card" },
      el("h3", { text: name }), el("p", { style: "white-space:pre-line", text: body }),
      el("button", { class: "btn btn-ghost", type: "button", text: "Sao chép bản nháp",
        onclick: async () => {
          try { await navigator.clipboard.writeText(body); toast("Đã sao chép. Nội dung chưa được đăng."); }
          catch { toast("Không thể sao chép. Hãy chọn và sao chép nội dung thủ công."); }
        },
      }))));
  root.replaceChildren(title, note, el("h3", { text: "14 ý tưởng nội dung" }), table,
    el("h3", { text: "3 bài viết mẫu — cần duyệt trước khi sử dụng" }), draftList,
    el("p", { text: "Cổng duyệt: xác minh chính sách sản phẩm → duyệt nội dung và hình ảnh → duyệt ngày giờ → mới được phép đăng." }));
  return { mount: (host) => host.replaceChildren(root) };
}
