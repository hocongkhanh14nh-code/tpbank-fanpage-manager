-- REVIEW CANDIDATE ONLY. NOT A MIGRATION. Do not execute on a linked database.
-- Production candidate only; activation requires explicit production approval. No row payload or customer data.
-- Run local tests first and obtain explicit production approval.
begin;
create schema if not exists knowledge_hub_v2_prod_private;
revoke all on schema knowledge_hub_v2_prod_private from public,anon,authenticated;
grant usage on schema knowledge_hub_v2_prod_private to authenticated;
create function knowledge_hub_v2_prod_private.can_receive()
returns boolean language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(
  select 1 from fanpage.members m where m.user_id=auth.uid() and m.is_active is true and m.role in ('owner','admin')
 ) and exists(select 1 from fanpage_care_v1.controls c where c.id and c.live_enabled is false)
$$;
revoke all on function knowledge_hub_v2_prod_private.can_receive() from public,anon,authenticated;
grant execute on function knowledge_hub_v2_prod_private.can_receive() to authenticated;
-- Only this private topic. No client INSERT policy; no direct knowledge/audit grants.
create policy knowledge_hub_v2_production_receive on realtime.messages
for select to authenticated using (
 (select realtime.topic())='knowledge-hub-v2-production'
 and topic='knowledge-hub-v2-production'
 and extension='broadcast'
 and (select knowledge_hub_v2_prod_private.can_receive())
);
create function knowledge_hub_v2_prod_private.signal_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 -- Empty signal, statement-level to avoid one message per affected row.
 begin
  perform realtime.send('{}'::jsonb,'changed','knowledge-hub-v2-production',true);
 exception when others then
  -- Notification is advisory; never roll back a human review because Realtime is unavailable.
  null;
 end;
 return null;
end
$$;
revoke all on function knowledge_hub_v2_prod_private.signal_change() from public,anon,authenticated;
create trigger knowledge_hub_v2_signal after insert or update or delete on fanpage_care_v1.knowledge
for each statement execute function knowledge_hub_v2_prod_private.signal_change();
-- Research status changes also invalidate the snapshot.
create trigger knowledge_hub_v2_research_signal after insert or update or delete on fanpage_care_v1.research_queue
for each statement execute function knowledge_hub_v2_prod_private.signal_change();
commit;
-- Rollback (review and run only in isolated environment): drop triggers on the two production care tables,
-- drop the named SELECT policy on realtime.messages, drop the two functions, then the empty private schema.
