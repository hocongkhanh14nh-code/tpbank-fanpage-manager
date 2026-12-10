import {marketingBrief} from './agent-marketing-brief.mjs';
// Public research pointers only; not proof of current claims, a live source check or permission to publish.
const guide=Object.freeze({
 qr:'https://tpb.vn/tin-tuc/tin-tpbank/tpbank-dot-pha-voi-giai-phap-thanh-toan-qr-xuyen-bien-gioi',
 pos:'https://tpb.vn/tin-tuc/tin-tpbank/tu-ho-kinh-doanh-len-doanh-nghiep-bai-toan-va-loi-giai-tu-tpbank',
 softpos:'https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos',
 business_account:'https://tpb.vn/tin-tuc/tin-tpbank/tu-ho-kinh-doanh-len-doanh-nghiep-bai-toan-va-loi-giai-tu-tpbank',
 payroll:'https://tpb.vn/quy-dinh-su-dung',
 auto_loan:'https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to',
 financial_education:'https://tpb.vn/tin-tuc/tin-tpbank/tpbank-khuyen-cao-cac-bien-phap-giao-dich-an-toan'
});
export function prepareMarketingWorkflow(topic,editMode='new'){
 const b=marketingBrief(topic);if(!b||!['new','caption_only'].includes(editMode))return null;
 const steps=[
 ['01','Brief, đối tượng, mục tiêu','DRAFT'],
 ['02','TPBank chính thức và bài Fanpage xác minh','HOLD'],
 ['03','Nghiên cứu Phú Quốc, tương tác thực tế, bài tham khảo','HOLD'],
 ['04','Chính sách Meta trước sáng tạo; phân biệt organic/ads','HOLD'],
 ['05','Caption customer-first, CTA, icon, hashtag','DRAFT'],
 ['06','Thiết kế và kiểm tra tài sản thương hiệu','HOLD'],
 ['07','Đối chiếu từng tuyên bố với nguồn còn hiệu lực','HOLD'],
 ['08','Kiểm tra Meta lần cuối, QA nội dung và hình ảnh','HOLD'],
 ['09','Trình Owner duyệt nội dung, tài sản, thời gian','HOLD'],
 ['10','Theo dõi kết quả đăng đã xác minh và tối ưu','HOLD']
 ].map(([id,label,status])=>({id,label,status}));
 const concepts=editMode==='caption_only'?[]:[
 {id:'customer_need',label:'Tình huống nhu cầu khách hàng',layout:'Ảnh tình huống có quyền sử dụng, tiêu đề ngắn, CTA'},
 {id:'product_explainer',label:'Giải thích sản phẩm',layout:'Hình minh họa sản phẩm được phép, tối đa ba ý đã kiểm chứng'},
 {id:'local_business',label:'Bối cảnh Phú Quốc',layout:'Tài sản địa phương phù hợp, ưu tiên khung 4:5, kiểm tra quyền sử dụng'}
 ];
 return {skillVersion:'1.3',brief:b,steps,concepts,sourcePointers:[guide[topic],'https://www.facebook.com/TPBank','https://transparency.meta.com/policies/'],sourceVerification:'REQUIRED',quality:'WARNING',preserveMedia:editMode==='caption_only',createNewDraft:editMode==='new',requiresApproval:true,publish:false,schedule:false};
}
