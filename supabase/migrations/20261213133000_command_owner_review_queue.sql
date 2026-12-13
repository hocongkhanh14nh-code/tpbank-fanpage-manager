-- Owner-operated review queue. The feature starts disabled.
create schema fanpage_command_review_v1;
revoke all on schema fanpage_command_review_v1 from public, anon, authenticated, service_role;

create table fanpage_command_review_v1.controls (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into fanpage_command_review_v1.controls default values;

create table fanpage_command_review_v1.tasks (
  id uuid primary key,
  owner_id uuid not null,
  kind text not null check (kind in ('qr_lookup', 'qr_draft', 'branch_support')),
  state text not null default 'queued' check (state in ('queued', 'pending_review', 'accepted', 'returned', 'cancelled')),
  source_id uuid,
  source_hash text,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index command_review_owner_recent on fanpage_command_review_v1.tasks(owner_id, created_at desc);
alter table fanpage_command_review_v1.controls enable row level security;
alter table fanpage_command_review_v1.tasks enable row level security;
revoke all on all tables in schema fanpage_command_review_v1 from public, anon, authenticated, service_role;

create function fanpage_command_review_v1.request(
  p_actor uuid, p_action text, p_id uuid, p_kind text
) returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare
  task fanpage_command_review_v1.tasks%rowtype;
  source fanpage_care_v1.knowledge%rowtype;
  source_count integer;
  feature_enabled boolean;
  output jsonb;
begin
  perform 1 from fanpage.members where user_id=p_actor and role='owner' and is_active for share;
  if not found then return jsonb_build_object('error','forbidden'); end if;

  select enabled into feature_enabled from fanpage_command_review_v1.controls where singleton for share;
  if p_action='list' then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc,t.id),'[]'::jsonb) into output
    from (select id,kind,state,result,created_at,updated_at from fanpage_command_review_v1.tasks
      where owner_id=p_actor order by created_at desc,id limit 20) t;
    return jsonb_build_object('enabled',feature_enabled is true and
      exists(select 1 from fanpage_care_v1.controls where id and live_enabled=false),'tasks',output);
  end if;
  if p_id is null or p_action is null or p_action not in ('enqueue','process','accept','return','cancel') then
    return jsonb_build_object('error','invalid');
  end if;

  if p_action<>'cancel' and feature_enabled is not true then return jsonb_build_object('error','disabled'); end if;
  if p_action<>'cancel' then
    perform 1 from fanpage_care_v1.controls where id and live_enabled=false for share;
    if not found then return jsonb_build_object('error','live_locked'); end if;
  end if;

  if p_action='enqueue' then
    if p_kind is null or p_kind not in ('qr_lookup','qr_draft','branch_support') then
      return jsonb_build_object('error','invalid');
    end if;
    perform pg_advisory_xact_lock(225266,1);
  end if;
  select * into task from fanpage_command_review_v1.tasks where id=p_id and owner_id=p_actor for update;
  if p_action='enqueue' then
    if found then
      if task.kind<>p_kind then return jsonb_build_object('error','conflict'); end if;
    else
      if (select count(*) from fanpage_command_review_v1.tasks where owner_id=p_actor
         and created_at>=date_trunc('day',now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh')>=12 then
        return jsonb_build_object('error','daily_limit');
      end if;
      insert into fanpage_command_review_v1.tasks(id,owner_id,kind) values(p_id,p_actor,p_kind)
        on conflict(id) do nothing returning * into task;
      if not found then return jsonb_build_object('error','conflict'); end if;
    end if;
  elsif not found then return jsonb_build_object('error','not_found');
  elsif p_action='cancel' and task.state in ('queued','pending_review') then
    update fanpage_command_review_v1.tasks set state='cancelled',updated_at=clock_timestamp() where id=task.id returning * into task;
  elsif p_action='return' and task.state='pending_review' then
    update fanpage_command_review_v1.tasks set state='returned',updated_at=clock_timestamp() where id=task.id returning * into task;
  elsif (p_action='process' and task.state='queued') or (p_action='accept' and task.state='pending_review') then
    if task.kind in ('qr_lookup','qr_draft') then
      select count(*) into source_count from fanpage_care_v1.knowledge
        where question='QR Vạn năng TPBank là gì?' and visibility='public' and status='approved'
          and valid_from<=now() and valid_until>now();
      if source_count<>1 then return jsonb_build_object('error','source_unavailable'); end if;
      select k.* into source from fanpage_care_v1.knowledge k
        where k.question='QR Vạn năng TPBank là gì?' and k.visibility='public' and k.status='approved'
          and k.source_url='https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang'
          and k.approved_by is not null and k.valid_from<=now() and k.valid_until>now()
          and k.scope @> '{"conditions_verified":true,"general":true}'::jsonb
          and k.scope->>'source_monitor_hold' is distinct from 'true'
          and length(k.answer) between 1 and 1500 for share;
      if not found then return jsonb_build_object('error','source_unavailable'); end if;
      if p_action='accept' and (task.source_id is distinct from source.id
          or task.source_hash is distinct from source.source_hash or task.result->>'text' is distinct from source.answer) then
        return jsonb_build_object('error','source_changed');
      end if;
      output:=jsonb_build_object('text',source.answer,'sourceUrl',source.source_url,'version',source.version);
    else
      output:=jsonb_build_object('text','Đề xuất chuyển bộ phận hỗ trợ chung của chi nhánh để người phụ trách xử lý.');
    end if;
    update fanpage_command_review_v1.tasks
      set state=case when p_action='accept' then 'accepted' else 'pending_review' end,
        source_id=source.id,source_hash=source.source_hash,result=output,updated_at=clock_timestamp()
      where id=task.id returning * into task;
  elsif not ((p_action='process' and task.state in ('pending_review','accepted'))
      or (p_action='accept' and task.state='accepted') or (p_action='return' and task.state='returned')
      or (p_action='cancel' and task.state='cancelled')) then
    return jsonb_build_object('error','conflict');
  end if;
  return jsonb_build_object('task',jsonb_build_object('id',task.id,'kind',task.kind,'state',task.state,
    'result',task.result,'created_at',task.created_at,'updated_at',task.updated_at));
end;
$$;
revoke all on function fanpage_command_review_v1.request(uuid,text,uuid,text) from public, anon, authenticated, service_role;
