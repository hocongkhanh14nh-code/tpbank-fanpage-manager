// Synthetic lab only: no authentication, external calls, storage or real writes.
export function createKnowledgeFixture(){
 const session={access_token:'synthetic-only'}, today=()=>new Date().toISOString(), future=()=>new Date(Date.now()+7*86400000).toISOString();
 const specs=[['qr-product','QR Vạn năng','approved'],['softpos-product','SoftPOS','pending'],['auto-product','Vay mua ô tô','approved'],['home-product','Vay mua nhà','approved'],['business-product','Vay vốn kinh doanh','pending'],['deposit-product','Tiết kiệm','approved'],['card-product','Thẻ tín dụng','rejected'],['account-shopname','Shopname','revoked'],['account-product','Shopname','pending']];
 const sources=specs.map(([id,q])=>({id,question:q+' (mô phỏng)',url:'https://tpb.vn/#synthetic-'+id}));
 let rows=specs.map(([id,q,status],i)=>({id:'fixture-'+i,question:q+' (mô phỏng)',answer:'Nội dung giả lập để kiểm thử giao diện. Không phải chính sách hoặc câu trả lời TPBank.',source_url:sources[i].url,source_hash:'synthetic-'+i,version:1,status,is_latest:true,draft_eligible:status==='approved',category:'faq',valid_until:future(),creation_origin:'system_research'}));
 rows.push({...rows[7],id:'fixture-history',is_latest:false,version:0,status:'revoked',draft_eligible:false});
 let signed=true,researchDone=false;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const response=(data,status=200)=>({ok:status<400,status,json:async()=>clone(data)});
 function find(p){return rows.find(r=>r.id===p.id&&r.source_hash===p.hash);}
 async function request(_url,opts){
  if(!signed)return response({error:'Phiên mô phỏng đã đăng xuất.'},401);
  const p=JSON.parse(opts.body); const r=find(p);
  switch(p.action){
   case 'list':return response({rows,sources});
   case 'propose':{const s=sources.find(x=>x.id===p.source);if(!s)return response({error:'Không tìm thấy nguồn mô phỏng.'},400);let row=rows.find(x=>x.source_url===s.url&&x.is_latest!==false);if(row?.status==='pending')return response({id:row.id,sent:false,unchanged:true});if(row)row.is_latest=false;let id='fixture-'+rows.length;rows.push({id,question:s.question,answer:'Nội dung giả lập, không sử dụng để tư vấn.',source_url:s.url,source_hash:'synthetic-'+id,version:(row?.version||0)+1,status:'pending',is_latest:true,draft_eligible:false,category:'faq',valid_until:future()});return response({id,sent:false});}
   case 'research_scan':{if(researchDone)return response({sent:false,external_calls:0,review_required:true,count:0});const original=rows.find(x=>x.id==='fixture-0');if(!original||original.status!=='approved'||!original.draft_eligible)return response({sent:false,external_calls:0,review_required:true,count:0});researchDone=true;original.is_latest=false;rows.push({...original,id:'fixture-research-qr',version:original.version+1,is_latest:true,status:'pending',draft_eligible:false,source_hash:'synthetic-research-qr-v2',answer:'Nguồn thay đổi mô phỏng, chưa được duyệt.'});return response({sent:false,external_calls:0,review_required:true,count:1});}
   case 'approve':case 'reject':case 'revoke':{if(!r||p.confirm!==true||p.action==='approve'&&(r.status!=='pending'||r.is_latest===false||!p.validUntil))return response({error:'Không đủ điều kiện mô phỏng.'},400);r.status={approve:'approved',reject:'rejected',revoke:'revoked'}[p.action];r.draft_eligible=p.action==='approve';if(p.validUntil)r.valid_until=p.validUntil;return response({success:true,sent:false});}
   case 'batch_approve':{const items=(p.items||[]).map(find);if(!p.confirm||!p.validUntil||!items.length||items.length>8||items.some(x=>!x||x.status!=='pending'||x.is_latest===false))return response({error:'Đợt mô phỏng không hợp lệ.'},400);for(const x of items){x.status='approved';x.draft_eligible=true;x.valid_until=p.validUntil;}return response({count:items.length,sent:false});}
   case 'retrieve':return response({rows:rows.filter(x=>x.draft_eligible&&x.question.toLocaleLowerCase('vi').includes(String(p.query).toLocaleLowerCase('vi')))});
   case 'route':return response({sent:false,external_calls:0,review_required:true,route:/mất tiền/i.test(p.query)?'urgent':/lãi suất|kỳ hạn|thời gian vay/i.test(p.query)?'policy_review':'review',reason:/mất tiền/i.test(p.query)?'official_support_handoff':/lãi suất|kỳ hạn|thời gian vay/i.test(p.query)?'mandatory_human_review':'knowledge_gap'});
   case 'readiness':return response({provider_approved:false,external_data_authorized:false,free_ready:false,connection:'disabled',model_available:false});
   case 'local_draft':case 'draft_history':if(!r?.draft_eligible)return response({error:'Không đủ điều kiện mô phỏng.'},400);return response({found:true,local_only:true,sent:false,review_required:true,draft:r.answer,source:{id:r.id,version:r.version},quality:'approved_source_fallback',cached:true,reserved_vnd:0});
   case 'feedback':return response({saved:true,sent:false,external_calls:0});
   default:return response({error:'Tác vụ bị khóa trong lab.'},403);
  }
 }
 return {request,getSession:()=>signed?session:null,requireSession:()=>{if(!signed)throw Error('Phiên mô phỏng đã đăng xuất.');return session;},clearSession:()=>{signed=false;},login:async()=>{signed=true;return session;}};
}
