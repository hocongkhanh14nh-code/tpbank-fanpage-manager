import {planRows,vnDay,fold} from "./v51-tools.js";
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
export function createRelaunchPanel({ el, toast,api,openItem,fmtDate,statusLabels }) {
  const root = el("section", { class: "card", "aria-label": "Kế hoạch 30 ngày" });
  const title = el("h2", { text: "Kế hoạch 30 ngày" });
  const planStatus=el("p",{role:"status",class:"hint",text:"Chưa tải lịch thực tế."}),plan=el("div",{class:"list",id:"v51-actual-plan"});let seq=0,lastKey="";
  async function load(){const revision=++seq;try{const response=await api("list_content",{});if(revision!==seq||!root.isConnected)return;const all=Array.isArray(response.items)?response.items:[],rows=planRows(all),counts=new Map();for(const row of rows){const key=Date.parse(row.scheduled_at);counts.set(key,(counts.get(key)||0)+1);}const key=JSON.stringify(rows.map(x=>[x.id,x.title,x.status,x.scheduled_at,x.updated_at]));planStatus.textContent=rows.length+" bài · Lịch hệ thống (giờ Việt Nam) · "+(all.length>=200?"Danh sách có thể chưa đầy đủ (giới hạn 200 bài). ":"")+"Cập nhật gần nhất: "+new Date().toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"});if(key===lastKey&&plan.childNodes.length)return;lastKey=key;plan.replaceChildren(...(rows.length?rows.map(x=>el("button",{class:"workspace-row",type:"button",onclick:()=>openItem(x.id)},el("div",{class:"workspace-grow"},el("strong",{text:x.title||"(Chưa có tiêu đề)"}),el("small",{text:fmtDate(x.scheduled_at)}),counts.get(Date.parse(x.scheduled_at))>1?el("small",{class:"note note-WARNING",text:"Trùng giờ — cần kiểm tra"}):null),el("span",{class:"badge st-"+x.status,text:statusLabels[x.status]||x.status}))):[el("p",{class:"empty",text:"Chưa có bài trong 30 ngày tới."})]));}catch(e){if(revision!==seq||!root.isConnected)return;planStatus.textContent="Không thể cập nhật lịch. Dữ liệu đang hiển thị có thể đã cũ: "+e.message;}}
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
  root.replaceChildren(title,planStatus,plan,fold(el,"Ý tưởng và bài mẫu (không phải lịch thực tế)",el("div",{},note,el("h3",{text:"14 ý tưởng nội dung"}),table,el("h3",{text:"3 bài viết mẫu — cần duyệt trước khi sử dụng"}),draftList,el("p",{text:"Cổng duyệt: xác minh chính sách sản phẩm → duyệt nội dung và hình ảnh → duyệt ngày giờ → mới được phép đăng."}))));
  return {mount:host=>host.replaceChildren(root),load,reset(){seq++;lastKey="";plan.replaceChildren();planStatus.textContent="Chưa tải lịch thực tế.";}};
}
