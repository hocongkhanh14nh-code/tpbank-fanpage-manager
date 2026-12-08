-- Apply with the Metricool handoff-capable Edge Functions.
-- Existing posts, media and publishing jobs need no data migration.
create table fanpage_publish_v45.metricool_handoffs (
  id uuid primary key,
  content_id uuid not null references fanpage.content_items(id) on delete restrict,
  approval_id uuid not null references fanpage.approval_events(id) on delete restrict,
  claimed_by uuid not null,
  claimed_at timestamptz not null default now(),
  released_by uuid,
  released_at timestamptz,
  check ((released_at is null) = (released_by is null))
);

create unique index metricool_handoffs_one_active_per_post
  on fanpage_publish_v45.metricool_handoffs (content_id) where released_at is null;
create index metricool_handoffs_content_history
  on fanpage_publish_v45.metricool_handoffs (content_id, claimed_at desc);

alter table fanpage_publish_v45.metricool_handoffs enable row level security;
revoke all on fanpage_publish_v45.metricool_handoffs from public, anon, authenticated;

-- Keep this guard at database level so existing content and scheduling APIs
-- cannot change the approved package while the external handoff is active.
create function fanpage_publish_v45.guard_metricool_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (new.status is distinct from old.status
      or new.published_at is distinct from old.published_at
      or fanpage_publish_v45.snapshot(new) is distinct from fanpage_publish_v45.snapshot(old))
    and exists (
      select 1
      from fanpage_publish_v45.metricool_handoffs
      where content_id = old.id and released_at is null
    )
  then
    raise exception 'METRICOOL_HANDOFF_ACTIVE' using errcode = 'check_violation';
  end if;
  return new;
end;
$fn$;

revoke all on function fanpage_publish_v45.guard_metricool_content() from public, anon, authenticated;
create trigger fanpage_metricool_guard_content
  before update on fanpage.content_items
  for each row execute function fanpage_publish_v45.guard_metricool_content();
