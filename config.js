// Cấu hình Fanpage Manager – môi trường STAGING (KHCN-TASK-STAGING).
// Khoá publishable dưới đây là khoá công khai của Supabase, được thiết kế để nằm trong ứng dụng trình duyệt.
// Mọi quyền thật do Edge Function fanpage-ai kiểm tra (đăng nhập + bảng fanpage.members). Không đặt khoá bí mật ở đây.
export const CONFIG = Object.freeze({
  environment: "STAGING",
  supabaseUrl: "https://dxoxpgudpuespexthacv.supabase.co",
  publishableKey: "sb_publishable_enRGwpBkDHsGnWuizxTb0w_Tpw0g52m",
  functionName: "fanpage-ai",
  // Tự đăng xuất khi không dùng quá số phút này (giả định, có thể đổi).
  idleMinutes: 60,
  timeZone: "Asia/Ho_Chi_Minh",
  utcOffset: "+07:00",   // Việt Nam không đổi giờ mùa hè
  weeklyTarget: 5,       // mục tiêu số bài mỗi tuần, hiện cảnh báo khi vượt
});
