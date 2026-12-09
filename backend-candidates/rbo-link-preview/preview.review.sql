-- Isolated preview only. Does not edit candidate, fanpage.members, auth.users or live rosters.
begin;
create table fanpage_rbo_link_preview_v1.verified_link(
 staff_code text primary key references fanpage_rbo_link_preview_v1.candidate(staff_code),
 verified_at timestamptz not null default now(),
 revoked_at timestamptz
);
create table fanpage_rbo_link_preview_v1.fixture_queue(
 id uuid primary key,
 staff_code text not null references fanpage_rbo_link_preview_v1.verified_link(staff_code),
 product text not null check(product in ('merchant','auto','home','business','deposit','card','account','service')),
 priority text not null check(priority in ('HOT','WARM','SERVICE')),
 deadline timestamptz not null,
 state text not null default 'assigned' check(state in ('assigned','accepted','finished')),
 created_at timestamptz not null default now(),
 accepted_at timestamptz,
 finished_at timestamptz,
 check(deadline>=created_at),
 check((state='assigned' and accepted_at is null and finished_at is null) or
 (state='accepted' and accepted_at is not null and finished_at is null) or
 (state='finished' and accepted_at is not null and finished_at>=accepted_at))
);
alter table fanpage_rbo_link_preview_v1.verified_link enable row level security;
alter table fanpage_rbo_link_preview_v1.fixture_queue enable row level security;
revoke all on fanpage_rbo_link_preview_v1.verified_link,fanpage_rbo_link_preview_v1.fixture_queue from public,anon,authenticated,service_role;
-- Functions are private server adapters, never RPCs for browser roles. Caller must independently verify source token or Owner.
create function fanpage_rbo_link_preview_v1.register_link(p_code text) returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if not exists(select 1 from fanpage_rbo_link_preview_v1.candidate c where c.staff_code=p_code and c.state='pending_link' and c.available=false and c.capacity=5) then return false; end if;
 insert into fanpage_rbo_link_preview_v1.verified_link(staff_code) values(p_code)
 on conflict(staff_code) do update set verified_at=now() where verified_link.revoked_at is null;
 return found;
end $$;
create function fanpage_rbo_link_preview_v1.touch_link(p_code text) returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
begin
 update fanpage_rbo_link_preview_v1.verified_link set verified_at=now() where staff_code=p_code and revoked_at is null;
 return found;
end $$;
create function fanpage_rbo_link_preview_v1.revoke_link(p_code text) returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if not exists(select 1 from fanpage_rbo_link_preview_v1.candidate where staff_code=p_code) then return false; end if;
 insert into fanpage_rbo_link_preview_v1.verified_link(staff_code,revoked_at) values(p_code,now())
 on conflict(staff_code) do update set revoked_at=coalesce(verified_link.revoked_at,now());
 return true;
end $$;
create function fanpage_rbo_link_preview_v1.assign_fixture(p_id uuid,p_code text,p_product text,p_priority text,p_deadline timestamptz) returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
declare v_link fanpage_rbo_link_preview_v1.verified_link%rowtype; v_existing fanpage_rbo_link_preview_v1.fixture_queue%rowtype;
begin
 select * into v_link from fanpage_rbo_link_preview_v1.verified_link where staff_code=p_code for update;
 if not found or v_link.revoked_at is not null or v_link.verified_at<now()-interval '15 minutes' then return false; end if;
 if p_product not in ('merchant','auto','home','business','deposit','card','account','service') or p_priority not in ('HOT','WARM','SERVICE') or p_deadline is null or p_deadline<now() or p_deadline>now()+interval '366 days' then return false; end if;
 select * into v_existing from fanpage_rbo_link_preview_v1.fixture_queue where id=p_id;
 if found then return v_existing.staff_code=p_code and v_existing.product=p_product and v_existing.priority=p_priority; end if;
 if (select count(*) from fanpage_rbo_link_preview_v1.fixture_queue where staff_code=p_code and state in ('assigned','accepted'))>=5 then return false; end if;
 insert into fanpage_rbo_link_preview_v1.fixture_queue(id,staff_code,product,priority,deadline) values(p_id,p_code,p_product,p_priority,p_deadline) on conflict(id) do nothing;
 return found;
end $$;
create function fanpage_rbo_link_preview_v1.transition_fixture(p_id uuid,p_code text,p_action text) returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
begin
 perform 1 from fanpage_rbo_link_preview_v1.verified_link where staff_code=p_code and revoked_at is null for update;
 if not found then return false; end if;
 if p_action='accept' then
 update fanpage_rbo_link_preview_v1.fixture_queue set state='accepted',accepted_at=now() where id=p_id and staff_code=p_code and state='assigned';
 elsif p_action='finish' then
 update fanpage_rbo_link_preview_v1.fixture_queue set state='finished',finished_at=now() where id=p_id and staff_code=p_code and state='accepted';
 else return false;
 end if;
 return found;
end $$;
revoke all on function fanpage_rbo_link_preview_v1.register_link(text),fanpage_rbo_link_preview_v1.touch_link(text),fanpage_rbo_link_preview_v1.revoke_link(text),fanpage_rbo_link_preview_v1.assign_fixture(uuid,text,text,text,timestamptz),fanpage_rbo_link_preview_v1.transition_fixture(uuid,text,text) from public,anon,authenticated,service_role;
commit;
