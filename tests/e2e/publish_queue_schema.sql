-- Production structure only, for disposable local QA; never apply to hosted DB.
create schema fanpage;
create schema fanpage_publish_v45;
create table fanpage.approval_events (id uuid DEFAULT gen_random_uuid() NOT NULL, content_id uuid NOT NULL, action text NOT NULL, reviewer_id uuid, note text, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage.approval_events enable row level security;
create table fanpage.content_items (id uuid DEFAULT gen_random_uuid() NOT NULL, title text NOT NULL, body text DEFAULT ''::text NOT NULL, content_type text DEFAULT 'post'::text NOT NULL, platform text DEFAULT 'facebook'::text NOT NULL, status text DEFAULT 'draft'::text NOT NULL, scheduled_at timestamp with time zone, published_at timestamp with time zone, source_type text DEFAULT 'manual'::text NOT NULL, source_notes text, media_assets jsonb DEFAULT '[]'::jsonb NOT NULL, tags text[] DEFAULT '{}'::text[] NOT NULL, metadata jsonb DEFAULT '{}'::jsonb NOT NULL, created_by uuid, updated_by uuid, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage.content_items enable row level security;
create table fanpage.members (user_id uuid NOT NULL, role text DEFAULT 'editor'::text NOT NULL, is_active boolean DEFAULT true NOT NULL, display_name text, created_by uuid, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage.members enable row level security;
create table fanpage.publishing_accounts (id uuid DEFAULT gen_random_uuid() NOT NULL, platform text NOT NULL, external_page_id text, page_name text, connection_status text DEFAULT 'not_connected'::text NOT NULL, token_vault_id uuid, last_checked_at timestamp with time zone, metadata jsonb DEFAULT '{}'::jsonb NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, connected_by uuid, fb_user_id text, granted_scopes text[], page_tasks text[], last_error text, connected_at timestamp with time zone, disconnected_at timestamp with time zone);
alter table fanpage.publishing_accounts enable row level security;
create table fanpage_publish_v45.events (id bigint GENERATED ALWAYS AS IDENTITY NOT NULL, job_id uuid NOT NULL, state text NOT NULL, reason text, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_publish_v45.events enable row level security;
create table fanpage_publish_v45.jobs (id uuid DEFAULT gen_random_uuid() NOT NULL, content_id uuid NOT NULL, approval_id uuid NOT NULL, snapshot jsonb NOT NULL, state text DEFAULT 'queued'::text NOT NULL, attempts integer DEFAULT 0 NOT NULL, remote_id text, photo_ids jsonb DEFAULT '[]'::jsonb NOT NULL, reason text, next_check_at timestamp with time zone DEFAULT now() NOT NULL, permalink text, verified_published_at timestamp with time zone, revision bigint DEFAULT 0 NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_publish_v45.jobs enable row level security;
create table fanpage_publish_v45.settings (singleton boolean DEFAULT true NOT NULL, auto_enabled boolean DEFAULT false NOT NULL, enabled_at timestamp with time zone, enabled_by uuid, last_tick timestamp with time zone, last_tick_result text);
alter table fanpage_publish_v45.settings enable row level security;
create table fanpage_publish_v45.worker_nonces (nonce uuid NOT NULL, expires_at timestamp with time zone NOT NULL);
alter table fanpage_publish_v45.worker_nonces enable row level security;
alter table fanpage.approval_events add constraint "approval_events_action_check" CHECK ((action = ANY (ARRAY['submitted'::text, 'approved'::text, 'rejected'::text, 'recalled'::text])));
alter table fanpage.approval_events add constraint "approval_events_pkey" PRIMARY KEY (id);
alter table fanpage.content_items add constraint "content_items_content_type_check" CHECK ((content_type = ANY (ARRAY['post'::text, 'story'::text, 'reel_script'::text, 'campaign'::text, 'reply_template'::text])));
alter table fanpage.content_items add constraint "content_items_pkey" PRIMARY KEY (id);
alter table fanpage.content_items add constraint "content_items_platform_check" CHECK ((platform = ANY (ARRAY['facebook'::text, 'instagram'::text, 'other'::text])));
alter table fanpage.content_items add constraint "content_items_source_type_check" CHECK ((source_type = ANY (ARRAY['manual'::text, 'ai_generated'::text, 'imported'::text])));
alter table fanpage.content_items add constraint "content_items_status_check" CHECK ((status = ANY (ARRAY['idea'::text, 'draft'::text, 'pending_approval'::text, 'approved'::text, 'scheduled'::text, 'published'::text, 'rejected'::text, 'archived'::text])));
alter table fanpage.members add constraint "members_pkey" PRIMARY KEY (user_id);
alter table fanpage.members add constraint "members_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'editor'::text, 'approver'::text, 'lead_manager'::text, 'analyst'::text])));
alter table fanpage.publishing_accounts add constraint "publishing_accounts_connection_status_check" CHECK ((connection_status = ANY (ARRAY['not_connected'::text, 'connected'::text, 'expired'::text, 'error'::text])));
alter table fanpage.publishing_accounts add constraint "publishing_accounts_pkey" PRIMARY KEY (id);
alter table fanpage.publishing_accounts add constraint "publishing_accounts_platform_check" CHECK ((platform = ANY (ARRAY['facebook'::text, 'instagram'::text])));
alter table fanpage.publishing_accounts add constraint "publishing_accounts_platform_external_page_id_key" UNIQUE (platform, external_page_id);
alter table fanpage_publish_v45.events add constraint "events_pkey" PRIMARY KEY (id);
alter table fanpage_publish_v45.jobs add constraint "jobs_approval_id_key" UNIQUE (approval_id);
alter table fanpage_publish_v45.jobs add constraint "jobs_attempts_check" CHECK (((attempts >= 0) AND (attempts <= 1)));
alter table fanpage_publish_v45.jobs add constraint "jobs_check" CHECK (((state <> ALL (ARRAY['scheduled'::text, 'published'::text, 'cancel_requested'::text, 'canceling'::text])) OR (remote_id IS NOT NULL)));
alter table fanpage_publish_v45.jobs add constraint "jobs_pkey" PRIMARY KEY (id);
alter table fanpage_publish_v45.jobs add constraint "jobs_remote_id_key" UNIQUE (remote_id);
alter table fanpage_publish_v45.jobs add constraint "jobs_state_check" CHECK ((state = ANY (ARRAY['queued'::text, 'reserved'::text, 'sending'::text, 'scheduled'::text, 'uncertain'::text, 'published'::text, 'cancel_requested'::text, 'canceling'::text, 'cancelled'::text, 'blocked'::text])));
alter table fanpage_publish_v45.settings add constraint "settings_check" CHECK (((NOT auto_enabled) OR ((enabled_at IS NOT NULL) AND (enabled_by IS NOT NULL))));
alter table fanpage_publish_v45.settings add constraint "settings_pkey" PRIMARY KEY (singleton);
alter table fanpage_publish_v45.settings add constraint "settings_singleton_check" CHECK (singleton);
alter table fanpage_publish_v45.worker_nonces add constraint "worker_nonces_pkey" PRIMARY KEY (nonce);
alter table fanpage.approval_events add constraint "approval_events_content_id_fkey" FOREIGN KEY (content_id) REFERENCES fanpage.content_items(id) ON DELETE CASCADE;
alter table fanpage.members add constraint "members_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table fanpage.members add constraint "members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table fanpage_publish_v45.events add constraint "events_job_id_fkey" FOREIGN KEY (job_id) REFERENCES fanpage_publish_v45.jobs(id) ON DELETE RESTRICT;
alter table fanpage_publish_v45.jobs add constraint "jobs_approval_id_fkey" FOREIGN KEY (approval_id) REFERENCES fanpage.approval_events(id) ON DELETE RESTRICT;
alter table fanpage_publish_v45.jobs add constraint "jobs_content_id_fkey" FOREIGN KEY (content_id) REFERENCES fanpage.content_items(id) ON DELETE RESTRICT;
CREATE OR REPLACE FUNCTION fanpage_publish_v45.snapshot(i fanpage.content_items)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('title',i.title,'body',i.body,'content_type',i.content_type,'platform',i.platform,'media_assets',i.media_assets,'metadata',i.metadata,'source_notes',i.source_notes,'tags',i.tags,'scheduled_at',i.scheduled_at,'approved_by',i.approved_by,'approved_at',i.approved_at);
$function$
;
CREATE OR REPLACE FUNCTION fanpage.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION fanpage_publish_v45.guard_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j fanpage_publish_v45.jobs;
BEGIN
 SELECT * INTO j FROM fanpage_publish_v45.jobs WHERE content_id=OLD.id AND state NOT IN ('cancelled','blocked') ORDER BY created_at DESC LIMIT 1;
 IF j.id IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'PUBLISH_JOB_LOCKED'; END IF;
 IF fanpage_publish_v45.snapshot(NEW) IS DISTINCT FROM j.snapshot THEN RAISE EXCEPTION 'PUBLISH_JOB_LOCKED'; END IF;
 IF NOT ((OLD.status='approved' AND NEW.status='scheduled' AND j.state='scheduled' AND NEW.published_at IS NULL)
 OR (OLD.status IN ('approved','scheduled') AND NEW.status='published' AND j.state='published' AND NEW.published_at IS NOT NULL)
 OR (NEW.status=OLD.status AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at)) THEN RAISE EXCEPTION 'PUBLISH_STATE_LOCKED'; END IF;
 RETURN NEW;
END $function$
;
CREATE UNIQUE INDEX one_open_publish_job ON fanpage_publish_v45.jobs USING btree (content_id) WHERE (state <> ALL (ARRAY['cancelled'::text, 'blocked'::text]));
create trigger content_items_updated_at before update on fanpage.content_items for each row execute function fanpage.set_updated_at();
create trigger v45_guard_publishing_content before delete or update on fanpage.content_items for each row execute function fanpage_publish_v45.guard_content();
revoke all on schema fanpage,fanpage_publish_v45 from public,anon,authenticated;
