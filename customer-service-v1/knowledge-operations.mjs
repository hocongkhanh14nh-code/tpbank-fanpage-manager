// Knowledge Hub operational helpers. No external dependencies or writes.
export function snapshotKey(rows,sources){
 return JSON.stringify([rows.map(r=>[r.id,r.version,r.status,r.source_hash,r.draft_eligible,r.is_latest,r.valid_until,r.question,r.answer,r.source_url]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),sources.map(s=>[s.id,s.url,s.question]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
}
export function buildResearchQueue(sources,rows,now=Date.now()){
 const result=[];const seen=new Set();
 for(const s of sources){if(seen.has(s.id)||!/^https:\/\/(?:www\.)?tpb\.vn\//.test(s.url))continue;seen.add(s.id);
  const related=rows.filter(r=>r.source_url===s.url&&r.question===s.question);
  const current=related.filter(r=>r.is_latest!==false);
  const approved=related.filter(r=>r.status==='approved'&&r.draft_eligible===true&&Date.parse(r.valid_until)>now);
  const reason=current.some(r=>r.status==='pending')?'awaiting_review':!approved.length?'knowledge_gap':approved.some(r=>Date.parse(r.valid_until)-now<=7*86400000)?'review_due':'covered';
  result.push({source_id:s.id,question:s.question,reason});
 }
 return result;
}
export function safeJournalEntry(action,body,result,now=new Date()){
 const labels={propose:'Tạo đề xuất',approve:'Phê duyệt',reject:'Từ chối',revoke:'Thu hồi',batch_approve:'Phê duyệt hàng loạt',feedback:'Đánh giá nghiệp vụ',research_scan:'Rà soát nguồn mô phỏng'};
 if(!labels[action])return null;
 const confirmed=result?.sent===false&&(action==='propose'?typeof result.id==='string':action==='batch_approve'?Array.isArray(body.items)&&result.count===body.items.length:action==='feedback'?result.saved===true&&result.external_calls===0:action==='research_scan'?result.external_calls===0&&result.review_required===true:result.success===true);
 if(!confirmed)return null;
 return {time:now.toISOString(),action:labels[action],count:action==='batch_approve'?result.count:action==='research_scan'?Number(result.count)||0:1};
}
export function canRefresh({signed,online,visible,busy,editing}){return !!signed&&!!online&&!!visible&&!busy&&!editing;}
