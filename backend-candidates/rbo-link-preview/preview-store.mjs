// Only used by the dedicated Preview server with a private database connection.
export function createRboPreviewStore(db){
 const flag=rows=>rows[0]?.ok===true;
 return {
  async status(){return db.begin(async tx=>{
   await tx`set transaction isolation level repeatable read, read only`;
   return await tx`select c.staff_code,c.capacity,c.specialty,case when l.revoked_at is not null then 'revoked' when l.verified_at is not null then 'verified' else 'pending_link' end as state,coalesce(l.verified_at>=now()-interval '15 minutes',false) and l.revoked_at is null as recently_verified,(select count(*)::int from fanpage_rbo_link_preview_v1.fixture_queue q where q.staff_code=c.staff_code and q.state in ('assigned','accepted')) as fixture_load from fanpage_rbo_link_preview_v1.candidate c left join fanpage_rbo_link_preview_v1.verified_link l using(staff_code) order by c.staff_code`;
  });},
  async link(code){return flag(await db`select fanpage_rbo_link_preview_v1.register_link(${code}) as ok`);},
  async revoke(code){return flag(await db`select fanpage_rbo_link_preview_v1.revoke_link(${code}) as ok`);},
  async assignFixture(f){return flag(await db`select fanpage_rbo_link_preview_v1.assign_fixture(${f.id}::uuid,${f.staffCode},${f.product},${f.priority},${f.deadline}::timestamptz) as ok`);},
  async queue(code){return db.begin(async tx=>{
   if(!flag(await tx`select fanpage_rbo_link_preview_v1.touch_link(${code}) as ok`))return null;
   return await tx`select id,product,priority,deadline,state from fanpage_rbo_link_preview_v1.fixture_queue where staff_code=${code} and state in ('assigned','accepted') order by deadline,id limit 5`;
  });},
  async transition(code,id,action){return db.begin(async tx=>{
   if(!flag(await tx`select fanpage_rbo_link_preview_v1.touch_link(${code}) as ok`))return false;
   return flag(await tx`select fanpage_rbo_link_preview_v1.transition_fixture(${id}::uuid,${code},${action}) as ok`);
  });}
 };
}
