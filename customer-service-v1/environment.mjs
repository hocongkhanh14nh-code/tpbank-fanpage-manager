// Exact supported origins, separate authenticated production endpoint set.
export const PREVIEW_ORIGIN='https://deploy-preview-5--tpbank-ai-fanpage-manager.netlify.app';
export const INTEGRATED_ORIGIN='https://deploy-preview-9--tpbank-ai-fanpage-manager.netlify.app';
export const PRODUCTION_ORIGIN='https://tpbank-ai-fanpage-manager.netlify.app';
export function allowedOrigin(origin){return origin===PREVIEW_ORIGIN||origin===PRODUCTION_ORIGIN||origin===INTEGRATED_ORIGIN;}
export function isProduction(origin=location.origin){return origin===PRODUCTION_ORIGIN;}
export function isIntegratedPreview(origin=location.origin){return origin===INTEGRATED_ORIGIN;}
export function endpoint(name,origin=location.origin){if(!allowedOrigin(origin)||!['status','knowledge','operations','provider','meta-test'].includes(name))throw Error('Môi trường không được hỗ trợ.');if(isIntegratedPreview(origin)){if(name==='meta-test')throw Error('Preview #9 chỉ mô phỏng; không có endpoint gửi Meta.');return 'fanpage-care-v52-'+name;}if(isProduction(origin)&&name==='meta-test')throw Error('Meta thử nghiệm chỉ hoạt động trên trang thử riêng.');return 'fanpage-care-v1-'+(isProduction(origin)?'prod-':'')+name;}
export function renderEnvironment(){const label=document.querySelector('header > span');if(label&&isIntegratedPreview())label.textContent='V5.2 · KIỂM THỬ CÔ LẬP · KHÔNG GỬI TIN';else if(label&&isProduction())label.textContent='V1.0 · VẬN HÀNH CÓ KIỂM SOÁT · KHÔNG GỬI TIN';}
