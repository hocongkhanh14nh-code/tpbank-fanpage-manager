// Derived implementation checklist for Marketing Studio V1.3. No unverified product benefit claims.
// A brief is not a poster, model inference, verified source, or completed Meta review.
const topics=Object.freeze({
 qr:["📲 Quán đông khách, anh/chị muốn thanh toán thuận tiện hơn?","Hộ kinh doanh, cửa hàng và dịch vụ du lịch","QR Vạn Năng","QRVanNang"],
 pos:["🛒 Anh/chị đang tìm cách phục vụ khách tại quầy thuận tiện hơn?","Cửa hàng và cơ sở dịch vụ","POS","POS"],
 softpos:["📲 Muốn tìm hiểu phương án thanh toán phù hợp khi bán hàng?","Hộ kinh doanh và cơ sở dịch vụ","SoftPOS","SoftPOS"],
 business_account:["🏪 Anh/chị muốn tìm hiểu cách quản lý dòng tiền kinh doanh?","Hộ kinh doanh và doanh nghiệp","Tài khoản hộ kinh doanh/doanh nghiệp","TaiKhoanKinhDoanh"],
 payroll:["💼 Anh/chị đang tìm giải pháp cho việc chi lương?","Doanh nghiệp và hộ kinh doanh đủ điều kiện","Giải pháp chi lương","ChiLuong"],
 auto_loan:["🚗 Đang lên kế hoạch mua ô tô cho gia đình hoặc công việc?","Khách có nhu cầu mua ô tô","Vay mua ô tô","VayMuaOTo"],
 financial_education:["🛡️ Anh/chị muốn tìm hiểu cách giao dịch tài chính an toàn?","Cộng đồng địa phương","Kiến thức tài chính","AnToanGiaoDich"]
});
export function marketingBrief(topic){
 if(!Object.hasOwn(topics,topic))return null;
 const [hook,audience,name,tag]=topics[topic];
 return {title:hook,body:"TPBank Phú Quốc sẵn sàng hỗ trợ anh/chị tìm hiểu "+name+".\n\n📩 Nhắn tin Fanpage để được hướng dẫn thêm. Điều kiện và phạm vi áp dụng cần xác minh theo chính sách hiện hành.\n\n#TPBank #TPBankPhuQuoc #"+tag,audience,objective:"qualified_inquiries",format:"organic",skillVersion:"1.3",reviewRequired:true,quality:"WARNING",evidenceChecklist:["Nguồn tpb.vn và Fanpage TPBank xác minh","Dữ liệu tương tác và bối cảnh địa phương","Đối chiếu từng quyền lợi và điều kiện","Meta hiện hành: organic hoặc quảng cáo","Poster: nhận diện, chữ và quyền sử dụng","CTA, hashtag, lịch đăng và phê duyệt Owner"],visualBrief:"Gợi ý bố cục 4:5; ưu tiên tài sản thương hiệu đã duyệt, không tự thay poster.",publish:false};
}
