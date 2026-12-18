// Only a cancellation already requested by an authenticated owner may cause a remote write.
export async function reconcileOne(sql,provider){
 const job=await sql.begin(async tx=>{
  const [gate]=await tx`select enabled from fanpage_buffer_v1.control where singleton for update`;
  if(!gate?.enabled)return null;
  const stale=await tx`update fanpage_publish_v45.jobs set state='uncertain',reason='BUFFER_CANCEL_INTERRUPTED',updated_at=now(),revision=revision+1 where provider='buffer' and state='canceling' and updated_at<now()-interval '5 minutes' returning id`;
  for(const j of stale)await tx`insert into fanpage_publish_v45.events(job_id,state,reason) values(${j.id},'uncertain','BUFFER_CANCEL_INTERRUPTED')`;
  const [j]=await tx`select * from fanpage_publish_v45.jobs where provider='buffer' and remote_id is not null and state in ('scheduled','cancel_requested','uncertain') and next_check_at<=now() order by (state='cancel_requested') desc,next_check_at limit 1 for update skip locked`;
  if(!j)return null;
  const [reserved]=await tx`update fanpage_publish_v45.jobs set state=case when state='cancel_requested' then 'canceling' else state end,revision=revision+1,next_check_at=now()+interval '15 minutes',updated_at=now() where id=${j.id} and provider='buffer' returning *`;
  return reserved;
 });
 if(!job)return null;
 let result;
 try{result=await provider.inspect(job)}catch{result={state:'uncertain'}}
 return sql.begin(async tx=>{
  const [content]=await tx`select status from fanpage.content_items where id=${job.content_id} for update`;
  const [cur]=await tx`select * from fanpage_publish_v45.jobs where provider='buffer' and id=${job.id} and revision=${job.revision} and state=${job.state} for update`;
  if(!cur||!content)return 'conflict';
  const state=result.state;
  if(state==='cancelled'&&job.state!=='canceling')throw Error('CANCEL_NOT_REQUESTED');
  const reason='BUFFER_'+state.toUpperCase();
  await tx`update fanpage_publish_v45.jobs set state=${state},reason=${reason},revision=revision+1,updated_at=now(),next_check_at=case when ${state}::text='uncertain' then now()+interval '6 hours' else greatest(now()+interval '15 minutes',(snapshot->>'scheduled_at')::timestamptz) end,permalink=coalesce(${result.url??null},permalink),verified_published_at=coalesce(${result.at??null}::timestamptz,verified_published_at) where provider='buffer' and id=${job.id}`;
  if(state==='published')await tx`update fanpage.content_items set status='published',published_at=${result.at} where id=${job.content_id} and status in ('scheduled','approved')`;
  if(state==='scheduled'&&content.status==='approved')await tx`update fanpage.content_items set status='scheduled' where id=${job.content_id}`;
  if(state==='cancelled'&&content.status==='scheduled')await tx`update fanpage.content_items set status='approved' where id=${job.content_id}`;
  await tx`insert into fanpage_publish_v45.events(job_id,state,reason) values(${job.id},${state},${reason})`;
  return state;
 });
}
