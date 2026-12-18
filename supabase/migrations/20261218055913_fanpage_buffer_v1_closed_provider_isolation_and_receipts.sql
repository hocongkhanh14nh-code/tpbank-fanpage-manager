set local lock_timeout='3s';
alter table fanpage_publish_v45.jobs
 add column provider text not null default 'meta';
alter table fanpage_publish_v45.jobs
 add constraint publish_jobs_provider_domain check(provider in ('meta','buffer')),
 add constraint publish_jobs_buffer_admission_closed check(provider='meta');
create index publish_job_provider_queue on fanpage_publish_v45.jobs(provider,state,next_check_at);

create schema fanpage_buffer_v1;
revoke all on schema fanpage_buffer_v1 from public,anon,authenticated,service_role;
create table fanpage_buffer_v1.control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false check(enabled=false)
);
insert into fanpage_buffer_v1.control(singleton) values(true);
create table fanpage_buffer_v1.leases (
 job_id uuid primary key references fanpage_publish_v45.jobs(id) on delete restrict,
 nonce uuid not null unique, expires_at timestamptz not null,
 create_started boolean not null default false,
 assets jsonb not null default '[]'::jsonb check(jsonb_typeof(assets)='array')
);
create table fanpage_buffer_v1.api_requests (
 id bigint generated always as identity primary key,
 created_at timestamptz not null default now(),
 operation text not null check(operation in ('read','upload','create','cancel','reconcile'))
);
create index buffer_requests_time_idx on fanpage_buffer_v1.api_requests(created_at);
alter table fanpage_buffer_v1.control enable row level security;
alter table fanpage_buffer_v1.leases enable row level security;
alter table fanpage_buffer_v1.api_requests enable row level security;
revoke all on all tables in schema fanpage_buffer_v1 from public,anon,authenticated,service_role;
revoke all on all sequences in schema fanpage_buffer_v1 from public,anon,authenticated,service_role;

create function fanpage_buffer_v1.claim_job() returns table(job_id uuid,lease uuid)
language plpgsql security invoker set search_path='' as $body$
declare picked uuid; l uuid; old record;
begin
 if not coalesce((select auto_enabled from fanpage_publish_v45.settings where singleton for share),false) then return; end if;
 if not coalesce((select enabled from fanpage_buffer_v1.control where singleton for update),false) then return; end if;
 for old in
  update fanpage_publish_v45.jobs j
  set state=case when j.attempts=0 then 'blocked' else 'uncertain' end,
      reason='BUFFER_LEASE_EXPIRED',revision=j.revision+1,updated_at=now()
  from fanpage_buffer_v1.leases k
  where j.id=k.job_id and j.provider='buffer' and j.state in ('reserved','sending') and k.expires_at<=now()
  returning j.id,j.state
 loop
  insert into fanpage_publish_v45.events(job_id,state,reason) values(old.id,old.state,'BUFFER_LEASE_EXPIRED');
 end loop;
 if exists(select 1 from fanpage_publish_v45.jobs j where j.provider='buffer' and j.state in ('reserved','sending','uncertain')) then return; end if;
 select j.id into picked from fanpage_publish_v45.jobs j
 where j.provider='buffer' and j.state='queued' and j.attempts=0 and j.remote_id is null -- Buffer receives an approved schedule BEFORE its due time; no retry backoff is used.
 order by j.next_check_at,j.created_at limit 1 for update skip locked;
 if picked is null then return; end if;
 l:=gen_random_uuid();
 insert into fanpage_buffer_v1.leases(job_id,nonce,expires_at) values(picked,l,now()+interval '3 minutes');
 update fanpage_publish_v45.jobs j set state='reserved',revision=j.revision+1,updated_at=now() where j.id=picked and j.provider='buffer';
 insert into fanpage_publish_v45.events(job_id,state,reason) values(picked,'reserved','BUFFER_RESERVED');
 return query select picked,l;
end $body$;

create function fanpage_buffer_v1.reserve_request(op text) returns boolean
language plpgsql security invoker set search_path='' as $body$
declare q15 bigint; q24 bigint; q30 bigint;
begin
 if op is null or op not in ('read','upload','create','cancel','reconcile') then return false; end if;
 if not coalesce((select enabled from fanpage_buffer_v1.control where singleton for update),false) then return false; end if;
 select count(*) filter(where created_at>now()-interval '15 minutes'),
 count(*) filter(where created_at>now()-interval '24 hours'),count(*)
 into q15,q24,q30 from fanpage_buffer_v1.api_requests where created_at>now()-interval '30 days';
 if q15>=120 or q24>=480 or q30>=800 then return false; end if;
 insert into fanpage_buffer_v1.api_requests(operation) values(op);
 return true;
end $body$;

revoke all on function fanpage_buffer_v1.claim_job() from public,anon,authenticated,service_role;
revoke all on function fanpage_buffer_v1.reserve_request(text) from public,anon,authenticated,service_role;
-- Transactional receipt operations follow; the release gate remains closed.
-- Never remove control CHECK(enabled=false) or stage-1 admission CHECK in this candidate.

-- All callers remain private. Lock order: control -> content -> job -> lease.
-- Fail closed on an expired lease, changed approval, inactive owner, handoff or image manifest.
create function fanpage_buffer_v1.decoded(v jsonb) returns jsonb
language plpgsql immutable strict security invoker set search_path='' as $body$
begin
 for i in 1..2 loop
  exit when jsonb_typeof(v)<>'string';
  v:=(v#>>'{}')::jsonb;
 end loop;
 return v;
exception when invalid_text_representation then return null;
end $body$;

create function fanpage_buffer_v1.valid_context(p_id uuid,p_nonce uuid,p_state text)
returns boolean language plpgsql security invoker set search_path='' as $body$
declare j fanpage_publish_v45.jobs%rowtype; i fanpage.content_items%rowtype;
 a fanpage.approval_events%rowtype; k fanpage_buffer_v1.leases%rowtype;
 m fanpage.members%rowtype; c uuid; level text; v jsonb;
begin
 if not coalesce((select enabled from fanpage_buffer_v1.control where singleton for update),false) then return false; end if;
 select content_id into c from fanpage_publish_v45.jobs where id=p_id and provider='buffer';
 if c is null then return false; end if;
 select * into i from fanpage.content_items where id=c for update;
 select * into j from fanpage_publish_v45.jobs where id=p_id and provider='buffer' for update;
 select * into k from fanpage_buffer_v1.leases where job_id=p_id and nonce=p_nonce for update;
 if not coalesce((select auto_enabled from fanpage_publish_v45.settings where singleton),false) then return false; end if;
 if i.id is null or j.id is null or k.job_id is null or k.expires_at<=clock_timestamp()
  or j.state is distinct from p_state or j.attempts<>(case when p_state='reserved' then 0 else 1 end)
  or i.status<>'approved' or i.platform<>'facebook' or i.content_type<>'post'
  or i.scheduled_at is null or i.scheduled_at<clock_timestamp()+interval '15 minutes'
  or j.snapshot is distinct from fanpage_publish_v45.snapshot(i) then return false; end if;
 if exists(select 1 from fanpage_publish_v45.metricool_handoffs h where h.content_id=i.id and h.released_at is null) then return false; end if;
 select * into a from fanpage.approval_events where content_id=i.id order by created_at desc,id desc limit 1 for share;
 if a.id is distinct from j.approval_id or a.action is distinct from 'approved' or a.reviewer_id is distinct from i.approved_by then return false; end if;
 select * into m from fanpage.members where user_id=i.approved_by for share;
 if m.role is distinct from 'owner' or m.is_active is distinct from true then return false; end if;
 i.metadata:=fanpage_buffer_v1.decoded(i.metadata);
 i.media_assets:=fanpage_buffer_v1.decoded(i.media_assets);
 if jsonb_typeof(i.metadata) is distinct from 'object' or coalesce(i.metadata->>'requires_compliance_check','false')='true'
  or coalesce(i.metadata#>>'{compliance,stale_since}','')<>'' then return false; end if;
 level:=upper(coalesce(i.metadata#>>'{compliance,overall}',''));
 if level not in ('PASS','WARNING') then return false; end if;
 if level='WARNING' and (a.note is null or left(a.note,length('[OWNER_OVERRIDE WARNING] '))<>'[OWNER_OVERRIDE WARNING] '
 or length(btrim(regexp_replace(substr(a.note,length('[OWNER_OVERRIDE WARNING] ')+1),'^\[OWNER_RECONFIRMED_QUEUE\][[:space:]]*','')))<10) then return false; end if;
 if jsonb_typeof(i.media_assets) is distinct from 'array' then return false; end if;
 if jsonb_array_length(i.media_assets) not between 1 and 4 then return false; end if;
 for v in select value from jsonb_array_elements(i.media_assets) loop
  if v->>'type' is distinct from 'image' or coalesce(v->>'sha256','') !~ '^[a-f0-9]{64}$' or not coalesce(
    (v->>'bucket'='fanpage-originals-v39' and v->>'path'~('^'||(v->>'sha256')||'\.(png|jpg|webp)$'))
    or (v->>'bucket'='fanpage-draft-media' and v->>'path'=i.id::text||'/'||(v->>'sha256')||'.webp'),false)
    then return false; end if;
 end loop;
 return true;
end $body$;

create function fanpage_buffer_v1.load_job(p_id uuid,p_nonce uuid) returns jsonb
language plpgsql security invoker set search_path='' as $body$
declare result jsonb;
begin
 if not fanpage_buffer_v1.valid_context(p_id,p_nonce,'reserved') then return null; end if;
 select jsonb_build_object('id',j.id,'contentId',i.id,'provider',j.provider,'snapshot',j.snapshot,'approved',true,
 'snapshotCurrent',true,'ownerActive',true,'warningAck',true,'compliance',upper(fanpage_buffer_v1.decoded(i.metadata)#>>'{compliance,overall}'),
 'dueAt',extract(epoch from i.scheduled_at)*1000,'images',fanpage_buffer_v1.decoded(i.media_assets),'message',i.body)
 into result from fanpage_publish_v45.jobs j join fanpage.content_items i on i.id=j.content_id where j.id=p_id;
 return result;
end $body$;

create function fanpage_buffer_v1.start_write(p_id uuid,p_nonce uuid) returns boolean
language plpgsql security invoker set search_path='' as $body$
begin
 if not fanpage_buffer_v1.valid_context(p_id,p_nonce,'reserved') then return false; end if;
 update fanpage_publish_v45.jobs set state='sending',attempts=1,revision=revision+1,updated_at=now(),reason='BUFFER_SENDING' where id=p_id and provider='buffer';
 insert into fanpage_publish_v45.events(job_id,state,reason) values(p_id,'sending','BUFFER_SENDING');
 return true;
end $body$;

create function fanpage_buffer_v1.record_asset(p_id uuid,p_nonce uuid,p_asset text,p_hash text) returns boolean
language plpgsql security invoker set search_path='' as $body$
declare recorded jsonb; manifest jsonb; idx int;
begin
 if p_asset is null or length(p_asset) not between 1 and 256 or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then return false; end if;
 if not fanpage_buffer_v1.valid_context(p_id,p_nonce,'sending') then return false; end if;
 select assets into recorded from fanpage_buffer_v1.leases where job_id=p_id;
 select fanpage_buffer_v1.decoded(snapshot->'media_assets') into manifest from fanpage_publish_v45.jobs where id=p_id;
 idx:=jsonb_array_length(recorded);
 if idx>=jsonb_array_length(manifest) or (manifest->idx->>'sha256') is distinct from p_hash
   or exists(select 1 from jsonb_array_elements(recorded) x where x->>'id'=p_asset) then return false; end if;
 update fanpage_buffer_v1.leases set assets=assets||jsonb_build_array(jsonb_build_object('id',p_asset,'sha256',p_hash)) where job_id=p_id;
 return true;
end $body$;

create function fanpage_buffer_v1.before_schedule(p_id uuid,p_nonce uuid) returns boolean
language plpgsql security invoker set search_path='' as $body$
begin
 if not fanpage_buffer_v1.valid_context(p_id,p_nonce,'sending') then return false; end if;
 update fanpage_buffer_v1.leases k set create_started=true
 from fanpage_publish_v45.jobs j where k.job_id=p_id and j.id=k.job_id and k.nonce=p_nonce
 and k.create_started=false and j.remote_id is null
 and jsonb_array_length(k.assets)=jsonb_array_length(fanpage_buffer_v1.decoded(j.snapshot->'media_assets'));
 return found;
end $body$;

-- Receipt capture does NOT demand the enabled gate or unexpired lease: keep the ID
-- if the exact same attempt is uncertain. It never changes an uncertain job to scheduled.
create function fanpage_buffer_v1.record_remote(p_id uuid,p_nonce uuid,p_remote text) returns boolean
language plpgsql security invoker set search_path='' as $body$
declare j fanpage_publish_v45.jobs%rowtype;
begin
 if p_remote is null or length(p_remote) not between 1 and 256 then return false; end if;
 perform 1 from fanpage_buffer_v1.control where singleton for update;
 select * into j from fanpage_publish_v45.jobs where id=p_id and provider='buffer' for update;
 if j.id is null or j.attempts<>1 or j.state not in ('sending','uncertain')
 or not exists(select 1 from fanpage_buffer_v1.leases where job_id=p_id and nonce=p_nonce and create_started) then return false; end if;
 if j.remote_id is not null then return j.remote_id=p_remote; end if;
 update fanpage_publish_v45.jobs set remote_id=p_remote,revision=revision+1,updated_at=now() where id=p_id;
 insert into fanpage_publish_v45.events(job_id,state,reason) values(p_id,j.state,'BUFFER_REMOTE_RECEIPT');
 return true;
end $body$;

create function fanpage_buffer_v1.finish(p_id uuid,p_nonce uuid,p_state text,p_reason text) returns boolean
language plpgsql security invoker set search_path='' as $body$
declare j fanpage_publish_v45.jobs%rowtype; k fanpage_buffer_v1.leases%rowtype; c uuid; receipts jsonb;
begin
 if p_state is null or p_state not in ('blocked','uncertain','scheduled') or p_reason is null or p_reason !~ '^[A-Z_]{1,64}$' then return false; end if;
 perform 1 from fanpage_buffer_v1.control where singleton for update;
 select content_id into c from fanpage_publish_v45.jobs where id=p_id and provider='buffer';
 if c is null then return false; end if;
 perform 1 from fanpage.content_items where id=c for update;
 select * into j from fanpage_publish_v45.jobs where id=p_id and provider='buffer' for update;
 select * into k from fanpage_buffer_v1.leases where job_id=p_id and nonce=p_nonce for update;
 if j.id is null or k.job_id is null then return false; end if;
 if p_state='blocked' and (j.state<>'reserved' or j.attempts<>0 or j.remote_id is not null) then return false; end if;
 if p_state='uncertain' then
  if j.state='uncertain' and j.attempts=1 then return true; end if;
  if j.state<>'sending' or j.attempts<>1 then return false; end if;
 end if;
 if p_state='scheduled' then
  if j.remote_id is null or not k.create_started or p_reason<>'BUFFER_READBACK_VERIFIED' or not fanpage_buffer_v1.valid_context(p_id,p_nonce,'sending')
   or jsonb_array_length(k.assets)<>jsonb_array_length(fanpage_buffer_v1.decoded(j.snapshot->'media_assets')) then return false; end if;
  select coalesce(jsonb_agg(x.value->>'id' order by x.ord),'[]'::jsonb) into receipts from jsonb_array_elements(k.assets) with ordinality x(value,ord);
 elsif p_state='uncertain' and k.create_started then
  select coalesce(jsonb_agg(x.value->>'id' order by x.ord),'[]'::jsonb) into receipts from jsonb_array_elements(k.assets) with ordinality x(value,ord);
 else receipts:=j.photo_ids; end if;
 update fanpage_publish_v45.jobs set state=p_state,reason=p_reason,photo_ids=receipts,revision=revision+1,updated_at=now(),
 next_check_at=case when p_state='scheduled' then (j.snapshot->>'scheduled_at')::timestamptz else now() end where id=p_id;
 if p_state='scheduled' then
  update fanpage.content_items set status='scheduled',updated_at=now() where id=c and status='approved';
  if not found then raise exception 'BUFFER_CONTENT_TRANSITION_FAILED'; end if;
 end if;
 insert into fanpage_publish_v45.events(job_id,state,reason) values(p_id,p_state,p_reason);
 return true;
end $body$;

revoke all on all functions in schema fanpage_buffer_v1 from public,anon,authenticated,service_role;


do $verify$ begin
if exists(select 1 from fanpage_buffer_v1.claim_job()) or fanpage_buffer_v1.reserve_request('read') or exists(select 1 from fanpage_publish_v45.jobs where provider<>'meta') or fanpage_buffer_v1.decoded(to_jsonb('[1]'::text)) is distinct from '[1]'::jsonb then raise exception 'CLOSED_GATE_FAILED'; end if;
end $verify$;