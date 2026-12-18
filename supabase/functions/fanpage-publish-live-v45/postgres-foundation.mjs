// Candidate only: no network or live release wiring. The database verifies the lease.
export function createPostgresStore(sql){
 if(typeof sql?.unsafe!=='function')throw Error('POSTGRES_REQUIRED');
 const call=async(name,types,args)=>{
  const query='select fanpage_buffer_v1.'+name+'('+types.map((t,i)=>'$'+(i+1)+'::'+t).join(',')+') as result';
  const rows=await sql.unsafe(query,args);return rows[0]?.result;
 };
 const args=c=>[c?.id,c?.lease];
 const lease=['uuid','uuid'];
 const check=async(name,c,types=[],values=[])=>(await call(name,[...lease,...types],[...args(c),...values]))===true;
 return Object.freeze({
  kind:'postgres',
  async claim(){const rows=await sql.unsafe('select job_id::text as id,lease::text as lease from fanpage_buffer_v1.claim_job()');return rows[0]??null},
  async reserveRequest(operation){
    return ['read','upload','create','cancel','reconcile'].includes(operation)&&await call('reserve_request',['text'],[operation])===true
  },
  async load(c){const r=await call('load_job',lease,args(c));return r&&{...r,dueAt:Number(r.dueAt)}},
  startWrite:c=>check('start_write',c),
  recordAsset:(c,id,hash)=>check('record_asset',c,['text','text'],[id,hash]),
  beforeSchedule:c=>check('before_schedule',c),
  recordRemote:(c,id)=>check('record_remote',c,['text'],[id]),
  finish:(c,state,reason)=>check('finish',c,['text','text'],[state,reason])
 });
}

