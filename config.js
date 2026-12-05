// Cấu hình Fanpage Manager – môi trường STAGING (KHCN-TASK-STAGING).
// Khoá publishable dưới đây là khoá công khai của Supabase, được thiết kế để nằm trong ứng dụng trình duyệt.
// Mọi quyền thật do Edge Function fanpage-ai kiểm tra (đăng nhập + bảng fanpage.members). Không đặt khoá bí mật ở đây.
export const CONFIG = Object.freeze({
  environment: "STAGING",
  supabaseUrl: "https://dxoxpgudpuespexthacv.supabase.co",
  publishableKey: "sb_publishable_enRGwpBkDHsGnWuizxTb0w_Tpw0g52m",
  functionName: "fanpage-ai",
  // Kết nối Facebook Page (Meta OAuth). App Secret và token chỉ nằm ở máy chủ.
  metaFunctionName: "meta-connect",
  // Tự đăng xuất khi không dùng quá số phút này (giả định, có thể đổi).
  idleMinutes: 60,
  timeZone: "Asia/Ho_Chi_Minh",
  utcOffset: "+07:00",   // Việt Nam không đổi giờ mùa hè
  // Mốc vận hành thử nghiệm, KHÔNG phải KPI hiệu quả đã được phê duyệt.
  weeklyTarget: 4,
  // Cơ cấu biên tập khởi điểm theo trọng tâm sản phẩm TPBank Phú Quốc; tổng 100%.
  // Chỉ dùng định hướng lập kế hoạch, không tự suy ra hiệu quả hoặc cam kết bán hàng.
  contentMix: Object.freeze({
    merchantPayments: 35, // POS, SoftPOS, QR Vạn Năng
    businessBanking: 25, // Tài khoản HKD/DN, nộp thuế; chi lương DN (HKD cần xác minh chính sách)
    lending: 25,         // Vay ô tô, nền tái định cư, xây/sửa nhà
    trustAndLocal: 15,   // Giáo dục tài chính, an toàn, cộng đồng Phú Quốc
  }),
});
