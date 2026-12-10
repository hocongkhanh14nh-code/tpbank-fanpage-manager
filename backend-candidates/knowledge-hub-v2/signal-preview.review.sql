-- Reviewed Postgres Changes candidate: publish ONLY a fixed singleton signal, never knowledge/customer tables.
-- PREVIEW scope. Separate migration and explicit release authorization required for Production.
begin;
create schema knowledge_hub_v2_preview_signal;
revoke all on schema knowledge_hub_v2_preview_signal from public,anon,authenticated;
grant usage on schema knowledge_hub_v2_preview_signal to authenticated;
create function knowledge_hub_v2_preview_signal.can_receive()
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
   select 1 from fanpage.members m where m.user_id=auth.uid() and m.is_active is true and m.role in ('owner','admin')
 ) and exists(select 1 from fanpage_care_v52_preview.controls c where c.id and c.live_enabled is false)
$$;
revoke all on function knowledge_hub_v2_preview_signal.can_receive() from public,anon,authenticated;
grant execute on function knowledge_hub_v2_preview_signal.can_receive() to authenticated;
create table knowledge_hub_v2_preview_signal.change_signal(
 id smallint primary key check (id=1),
 revision bigint not null default 0 check(revision>=0)
);
insert into knowledge_hub_v2_preview_signal.change_signal(id) values(1);
alter table knowledge_hub_v2_preview_signal.change_signal enable row level security;
revoke all on knowledge_hub_v2_preview_signal.change_signal from public,anon,authenticated;
grant select on knowledge_hub_v2_preview_signal.change_signal to authenticated;
create policy hub_signal_read on knowledge_hub_v2_preview_signal.change_signal for select to authenticated
 using ((select knowledge_hub_v2_preview_signal.can_receive()));
create function knowledge_hub_v2_preview_signal.signal_change() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 begin
  update knowledge_hub_v2_preview_signal.change_signal set revision=revision+1 where id=1;
 exception when others then
  -- Advisory signal: never roll back a human decision; foreground polling remains available.
  null;
 end;
 return null;
end
$$;
revoke all on function knowledge_hub_v2_preview_signal.signal_change() from public,anon,authenticated;
create trigger knowledge_hub_v2_signal after insert or update or delete on fanpage_care_v52_preview.knowledge
 for each statement execute function knowledge_hub_v2_preview_signal.signal_change();
create trigger knowledge_hub_v2_research_signal after insert or update or delete on fanpage_care_v52_preview.research_queue
 for each statement execute function knowledge_hub_v2_preview_signal.signal_change();
alter publication supabase_realtime add table knowledge_hub_v2_preview_signal.change_signal;
commit;
