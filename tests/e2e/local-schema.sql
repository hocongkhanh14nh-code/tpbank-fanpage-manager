-- QA-only snapshot of Preview table definitions. NO data, credentials, real memberships or production settings.
-- Apply exclusively to disposable local PostgreSQL at 127.0.0.1.
create schema fanpage;
create schema fanpage_v52_preview;
create schema fanpage_care_v52_preview;
create schema fanpage_v51_preview;
create schema fanpage_care_v1;
create table fanpage.members(user_id uuid primary key, role text not null check(role in ('owner','admin','editor','approver','analyst','lead_manager')),is_active boolean not null default true,display_name text not null);
create table fanpage_v51_preview.skill_files(filename text primary key, version text not null, content text not null, sha256 text not null);
create table fanpage_care_v52_preview.audit (id bigint GENERATED ALWAYS AS IDENTITY NOT NULL, action text NOT NULL, actor uuid, entity uuid, reason_code text, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.audit enable row level security;
create table fanpage_care_v52_preview.controls (id boolean DEFAULT true NOT NULL, live_enabled boolean DEFAULT false NOT NULL, external_data_authorized boolean DEFAULT false NOT NULL, messenger boolean DEFAULT true NOT NULL, comment boolean DEFAULT true NOT NULL, cross_sell boolean DEFAULT true NOT NULL, verify_online boolean DEFAULT true NOT NULL, learning boolean DEFAULT true NOT NULL, allow_fallback boolean DEFAULT true NOT NULL, cap_vnd bigint DEFAULT 150000 NOT NULL, revision bigint DEFAULT 1 NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, simulation_master boolean DEFAULT false NOT NULL);
alter table fanpage_care_v52_preview.controls enable row level security;
create table fanpage_care_v52_preview.dispatches (channel text, state text);
alter table fanpage_care_v52_preview.dispatches enable row level security;
create table fanpage_care_v52_preview.documents (id uuid DEFAULT gen_random_uuid() NOT NULL, name text NOT NULL, format text NOT NULL, source_url text NOT NULL, content text NOT NULL, text_sha text NOT NULL, original_sha text NOT NULL, category text NOT NULL, valid_from date NOT NULL, valid_until date NOT NULL, status text DEFAULT 'pending'::text NOT NULL, created_by uuid NOT NULL, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.documents enable row level security;
create table fanpage_care_v52_preview.image_originals (document_id uuid NOT NULL, sha256 text NOT NULL, bytes bytea NOT NULL);
alter table fanpage_care_v52_preview.image_originals enable row level security;
create table fanpage_care_v52_preview.knowledge (id uuid DEFAULT gen_random_uuid() NOT NULL, family_id uuid NOT NULL, version integer NOT NULL, category text NOT NULL, visibility text NOT NULL, question text NOT NULL, answer text NOT NULL, source_url text NOT NULL, source_hash text NOT NULL, scope jsonb NOT NULL, valid_from timestamp with time zone NOT NULL, valid_until timestamp with time zone NOT NULL, status text DEFAULT 'pending'::text NOT NULL, created_by uuid, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, creation_origin text DEFAULT 'human'::text NOT NULL);
alter table fanpage_care_v52_preview.knowledge enable row level security;
create table fanpage_care_v52_preview.knowledge_backups (id uuid DEFAULT gen_random_uuid() NOT NULL, day_vn date NOT NULL, payload jsonb NOT NULL, payload_sha text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.knowledge_backups enable row level security;
create table fanpage_care_v52_preview.lead_reviews (id uuid DEFAULT gen_random_uuid() NOT NULL, source_lead_id uuid NOT NULL, product text NOT NULL, priority text NOT NULL, suggested_rbo uuid, assigned_rbo uuid, state text DEFAULT 'pending'::text NOT NULL, follow_up_at timestamp with time zone, created_by uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, handoff_verified_by uuid, handoff_verified_at timestamp with time zone, accepted_at timestamp with time zone);
alter table fanpage_care_v52_preview.lead_reviews enable row level security;
create table fanpage_care_v52_preview.learning_proposals (id uuid DEFAULT gen_random_uuid() NOT NULL, category text NOT NULL, source_id uuid, reason_code text NOT NULL, status text DEFAULT 'pending'::text NOT NULL, proposed_at timestamp with time zone DEFAULT now() NOT NULL, reviewed_by uuid, reviewed_at timestamp with time zone);
alter table fanpage_care_v52_preview.learning_proposals enable row level security;
create table fanpage_care_v52_preview.meta_test_outbox (id uuid DEFAULT gen_random_uuid() NOT NULL, event_hash text NOT NULL, page_hash text NOT NULL, actor_hash text NOT NULL, channel text NOT NULL, target text, event_at timestamp with time zone NOT NULL, knowledge_id uuid NOT NULL, source_hash text NOT NULL, answer_hash text NOT NULL, state text DEFAULT 'pending'::text NOT NULL, owner_approved_by uuid, owner_approved_at timestamp with time zone, meta_http_status integer, reason text, created_at timestamp with time zone DEFAULT now() NOT NULL, finished_at timestamp with time zone);
alter table fanpage_care_v52_preview.meta_test_outbox enable row level security;
create table fanpage_care_v52_preview.monthly_budget (month_start date NOT NULL, cap_vnd bigint NOT NULL, spent_vnd bigint DEFAULT 0 NOT NULL, reserved_vnd bigint DEFAULT 0 NOT NULL);
alter table fanpage_care_v52_preview.monthly_budget enable row level security;
create table fanpage_care_v52_preview.pdf_cell_reviews (id uuid DEFAULT gen_random_uuid() NOT NULL, document_id uuid NOT NULL, original_sha text NOT NULL, evidence_hash text NOT NULL, page_no integer NOT NULL, evidence jsonb NOT NULL, review_state text DEFAULT 'pending_source'::text NOT NULL, reviewed_by uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.pdf_cell_reviews enable row level security;
create table fanpage_care_v52_preview.policy_cards (id uuid DEFAULT gen_random_uuid() NOT NULL, document_id uuid NOT NULL, category text NOT NULL, exact_text text NOT NULL, scope text NOT NULL, valid_from date NOT NULL, valid_until date NOT NULL, content_hash text NOT NULL, status text DEFAULT 'pending'::text NOT NULL, created_by uuid NOT NULL, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.policy_cards enable row level security;
create table fanpage_care_v52_preview.provider_probe (id boolean DEFAULT true NOT NULL, month_start date NOT NULL, reserved_vnd bigint NOT NULL, actor uuid NOT NULL, state text DEFAULT 'reserved'::text NOT NULL, http_status integer, started_at timestamp with time zone DEFAULT now() NOT NULL, finished_at timestamp with time zone);
alter table fanpage_care_v52_preview.provider_probe enable row level security;
create table fanpage_care_v52_preview.providers (provider text NOT NULL, model text NOT NULL, enabled boolean DEFAULT false NOT NULL, data_authorized boolean DEFAULT false NOT NULL, approved_by uuid, approved_at timestamp with time zone, price_valid_until timestamp with time zone, price_bound jsonb DEFAULT '{}'::jsonb NOT NULL);
alter table fanpage_care_v52_preview.providers enable row level security;
create table fanpage_care_v52_preview.public_draft_qa (id boolean DEFAULT true NOT NULL, knowledge_id uuid NOT NULL, source_hash text NOT NULL, actor uuid NOT NULL, month_start date NOT NULL, reserved_vnd bigint NOT NULL, state text DEFAULT 'reserved'::text NOT NULL, http_status integer, draft text, started_at timestamp with time zone DEFAULT now() NOT NULL, finished_at timestamp with time zone);
alter table fanpage_care_v52_preview.public_draft_qa enable row level security;
create table fanpage_care_v52_preview.public_drafts (request_id uuid NOT NULL, knowledge_id uuid NOT NULL, source_hash text NOT NULL, model text NOT NULL, day_vn date NOT NULL, actor uuid NOT NULL, state text DEFAULT 'reserved'::text NOT NULL, draft text, created_at timestamp with time zone DEFAULT now() NOT NULL, finished_at timestamp with time zone);
alter table fanpage_care_v52_preview.public_drafts enable row level security;
create table fanpage_care_v52_preview.public_pdf_archive (original_sha text NOT NULL, source_url text NOT NULL, bytes bytea NOT NULL, created_by uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.public_pdf_archive enable row level security;
create table fanpage_care_v52_preview.quality_daily (day_vn date NOT NULL, approved_knowledge integer NOT NULL, expired_knowledge integer NOT NULL, pending_proposals integer NOT NULL, completed_drafts integer NOT NULL, quality_findings integer NOT NULL, pending_leads integer NOT NULL, overdue_leads integer NOT NULL, cap_vnd bigint NOT NULL, spent_vnd bigint NOT NULL, reserved_vnd bigint NOT NULL, refreshed_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.quality_daily enable row level security;
create table fanpage_care_v52_preview.quality_feedback (id uuid DEFAULT gen_random_uuid() NOT NULL, knowledge_id uuid NOT NULL, source_hash text NOT NULL, reason text NOT NULL, reviewed_by uuid NOT NULL, day_vn date NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.quality_feedback enable row level security;
create table fanpage_care_v52_preview.rbo_roster (id uuid DEFAULT gen_random_uuid() NOT NULL, staff_code text NOT NULL, specialty text[] NOT NULL, capacity integer NOT NULL, available boolean DEFAULT true NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, member_user_id uuid);
alter table fanpage_care_v52_preview.rbo_roster enable row level security;
create table fanpage_care_v52_preview.research_queue (source_id text NOT NULL, source_url text NOT NULL, reason text NOT NULL, checked_at timestamp with time zone NOT NULL, snapshot_hash text, refreshed_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.research_queue enable row level security;
create table fanpage_care_v52_preview.reservations (request_id uuid NOT NULL, month_start date NOT NULL, provider text NOT NULL, model text NOT NULL, ceiling_vnd bigint NOT NULL, state text DEFAULT 'reserved'::text NOT NULL, actual_vnd bigint, created_at timestamp with time zone DEFAULT now() NOT NULL, settled_at timestamp with time zone);
alter table fanpage_care_v52_preview.reservations enable row level security;
create table fanpage_care_v52_preview.simulations (id uuid DEFAULT gen_random_uuid() NOT NULL, actor uuid NOT NULL, channel text NOT NULL, scenario text NOT NULL, decision text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.simulations enable row level security;
create table fanpage_care_v52_preview.source_checks (day_vn date NOT NULL, request_id bigint NOT NULL, state text DEFAULT 'requested'::text NOT NULL, http_status integer, content_hash text, checked_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, source_id text DEFAULT 'qr-product'::text NOT NULL);
alter table fanpage_care_v52_preview.source_checks enable row level security;
create table fanpage_care_v52_preview.synthetic_leads (id uuid DEFAULT gen_random_uuid() NOT NULL, status text DEFAULT 'new'::text NOT NULL, consent_status text DEFAULT 'consented'::text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_care_v52_preview.synthetic_leads enable row level security;
create table fanpage_care_v52_preview.webhook_checks (id boolean NOT NULL, verified_at timestamp with time zone);
alter table fanpage_care_v52_preview.webhook_checks enable row level security;
create table fanpage_v52_preview.audit_events (id bigint GENERATED ALWAYS AS IDENTITY NOT NULL, owner_id uuid NOT NULL, action text NOT NULL, object_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_v52_preview.audit_events enable row level security;
create table fanpage_v52_preview.items (id uuid DEFAULT gen_random_uuid() NOT NULL, owner_id uuid NOT NULL, title text NOT NULL, body text NOT NULL, status text DEFAULT 'draft'::text NOT NULL, scheduled_at timestamp with time zone, published_at timestamp with time zone, content_type text DEFAULT 'post'::text NOT NULL, platform text DEFAULT 'facebook'::text NOT NULL, source_type text DEFAULT 'manual'::text NOT NULL, source_notes text DEFAULT ''::text NOT NULL, tags text[] DEFAULT '{}'::text[] NOT NULL, metadata jsonb DEFAULT '{"requires_compliance_check": true}'::jsonb NOT NULL, media_assets jsonb DEFAULT '[]'::jsonb NOT NULL, created_by uuid NOT NULL, updated_by uuid NOT NULL, approved_by uuid, approved_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
alter table fanpage_v52_preview.items enable row level security;
alter table fanpage_care_v52_preview.audit add constraint "audit_action_check" CHECK ((length(action) <= 100));
alter table fanpage_care_v52_preview.audit add constraint "audit_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.audit add constraint "audit_reason_code_check" CHECK ((length(reason_code) <= 100));
alter table fanpage_care_v52_preview.controls add constraint "controls_cap_vnd_check" CHECK (((cap_vnd >= 0) AND (cap_vnd <= 150000)));
alter table fanpage_care_v52_preview.controls add constraint "controls_id_check" CHECK (id);
alter table fanpage_care_v52_preview.controls add constraint "controls_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.controls add constraint "v52_no_live" CHECK (((NOT live_enabled) AND (NOT external_data_authorized)));
alter table fanpage_care_v52_preview.documents add constraint "documents_category_check" CHECK ((category = ANY (ARRAY['product'::text, 'faq'::text, 'service'::text, 'loan_rate'::text, 'loan_duration'::text, 'deposit_rate'::text, 'promo_rate'::text, 'installment'::text, 'fee'::text])));
alter table fanpage_care_v52_preview.documents add constraint "documents_check" CHECK ((text_sha = encode(sha256(convert_to(content, 'UTF8'::name)), 'hex'::text)));
alter table fanpage_care_v52_preview.documents add constraint "documents_check1" CHECK ((valid_until >= valid_from));
alter table fanpage_care_v52_preview.documents add constraint "documents_check2" CHECK (((status <> 'approved'::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))));
alter table fanpage_care_v52_preview.documents add constraint "documents_content_check" CHECK (((octet_length(content) >= 1) AND (octet_length(content) <= 200000)));
alter table fanpage_care_v52_preview.documents add constraint "documents_format_check" CHECK ((format = ANY (ARRAY['docx'::text, 'xlsx'::text, 'pdf'::text, 'txt'::text, 'csv'::text, 'png'::text, 'jpg'::text, 'jpeg'::text, 'webp'::text])));
alter table fanpage_care_v52_preview.documents add constraint "documents_name_check" CHECK (((length(name) >= 1) AND (length(name) <= 160)));
alter table fanpage_care_v52_preview.documents add constraint "documents_original_sha_check" CHECK ((original_sha ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.documents add constraint "documents_original_sha_text_sha_source_url_category_valid_f_key" UNIQUE (original_sha, text_sha, source_url, category, valid_from, valid_until);
alter table fanpage_care_v52_preview.documents add constraint "documents_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.documents add constraint "documents_source_url_check" CHECK ((source_url ~ '^https://(www\.)?tpb\.vn/'::text));
alter table fanpage_care_v52_preview.documents add constraint "documents_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'revoked'::text, 'rejected'::text])));
alter table fanpage_care_v52_preview.image_originals add constraint "image_originals_bytes_check" CHECK ((octet_length(bytes) <= 2097152));
alter table fanpage_care_v52_preview.image_originals add constraint "image_originals_pkey" PRIMARY KEY (document_id);
alter table fanpage_care_v52_preview.image_originals add constraint "v52_original_digest" CHECK ((sha256 = encode(sha256(bytes), 'hex'::text)));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_answer_check" CHECK (((length(answer) >= 1) AND (length(answer) <= 12000)));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_category_check" CHECK ((category = ANY (ARRAY['faq'::text, 'product'::text, 'loan_duration'::text, 'loan_rate'::text, 'deposit_rate'::text, 'promo_rate'::text, 'installment'::text, 'fee'::text, 'service'::text])));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_check" CHECK ((valid_from < valid_until));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_check1" CHECK (((status <> 'approved'::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_creation_origin_check" CHECK ((creation_origin = ANY (ARRAY['human'::text, 'system_research'::text])));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_family_id_version_key" UNIQUE (family_id, version);
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_origin_actor_check" CHECK ((((creation_origin = 'human'::text) AND (created_by IS NOT NULL)) OR ((creation_origin = 'system_research'::text) AND (created_by IS NULL))));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_question_check" CHECK (((length(question) >= 1) AND (length(question) <= 1000)));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_scope_check" CHECK ((jsonb_typeof(scope) = 'object'::text));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_source_hash_check" CHECK ((source_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_source_url_check" CHECK (((length(source_url) >= 1) AND (length(source_url) <= 2000)));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'revoked'::text, 'rejected'::text])));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_version_check" CHECK ((version > 0));
alter table fanpage_care_v52_preview.knowledge add constraint "knowledge_visibility_check" CHECK ((visibility = ANY (ARRAY['public'::text, 'internal'::text, 'restricted'::text])));
alter table fanpage_care_v52_preview.knowledge_backups add constraint "knowledge_backups_check" CHECK (((payload_sha ~ '^[a-f0-9]{64}$'::text) AND (payload_sha = encode(sha256(convert_to((payload)::text, 'UTF8'::name)), 'hex'::text))));
alter table fanpage_care_v52_preview.knowledge_backups add constraint "knowledge_backups_day_vn_key" UNIQUE (day_vn);
alter table fanpage_care_v52_preview.knowledge_backups add constraint "knowledge_backups_payload_check" CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 26214400)));
alter table fanpage_care_v52_preview.knowledge_backups add constraint "knowledge_backups_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_handoff_evidence_pair" CHECK (((handoff_verified_by IS NULL) = (handoff_verified_at IS NULL)));
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_check" CHECK (((product = 'service'::text) = (priority = 'SERVICE'::text)));
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_check1" CHECK (((state <> ALL (ARRAY['assigned'::text, 'accepted'::text])) OR (assigned_rbo IS NOT NULL)));
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_priority_check" CHECK ((priority = ANY (ARRAY['HOT'::text, 'WARM'::text, 'COLD'::text, 'SERVICE'::text])));
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_product_check" CHECK ((product = ANY (ARRAY['merchant'::text, 'auto'::text, 'home'::text, 'business'::text, 'deposit'::text, 'card'::text, 'account'::text, 'service'::text])));
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_source_lead_id_key" UNIQUE (source_lead_id);
alter table fanpage_care_v52_preview.lead_reviews add constraint "lead_reviews_state_check" CHECK ((state = ANY (ARRAY['pending'::text, 'assigned'::text, 'accepted'::text, 'closed'::text, 'withdrawn'::text])));
alter table fanpage_care_v52_preview.learning_proposals add constraint "learning_proposals_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.learning_proposals add constraint "learning_proposals_reason_code_check" CHECK ((length(reason_code) <= 100));
alter table fanpage_care_v52_preview.learning_proposals add constraint "learning_proposals_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_actor_hash_check" CHECK ((actor_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_answer_hash_check" CHECK ((answer_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_channel_check" CHECK ((channel = ANY (ARRAY['messenger'::text, 'comment'::text])));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_check" CHECK (((state <> ALL (ARRAY['reserved'::text, 'sent'::text, 'failed'::text, 'uncertain'::text])) OR ((owner_approved_by IS NOT NULL) AND (owner_approved_at IS NOT NULL))));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_check1" CHECK (((state = ANY (ARRAY['pending'::text, 'reserved'::text])) OR (target IS NULL)));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_event_hash_check" CHECK ((event_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_event_hash_key" UNIQUE (event_hash);
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_page_hash_check" CHECK ((page_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_source_hash_check" CHECK ((source_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_state_check" CHECK ((state = ANY (ARRAY['pending'::text, 'reserved'::text, 'sent'::text, 'failed'::text, 'uncertain'::text, 'blocked'::text, 'expired'::text])));
alter table fanpage_care_v52_preview.meta_test_outbox add constraint "meta_test_outbox_target_check" CHECK (((target IS NULL) OR (target ~ '^[0-9]{1,30}(_[0-9]{1,30})?$'::text)));
alter table fanpage_care_v52_preview.monthly_budget add constraint "monthly_budget_cap_vnd_check" CHECK (((cap_vnd >= 0) AND (cap_vnd <= 150000)));
alter table fanpage_care_v52_preview.monthly_budget add constraint "monthly_budget_check" CHECK (((spent_vnd + reserved_vnd) <= cap_vnd));
alter table fanpage_care_v52_preview.monthly_budget add constraint "monthly_budget_pkey" PRIMARY KEY (month_start);
alter table fanpage_care_v52_preview.monthly_budget add constraint "monthly_budget_reserved_vnd_check" CHECK ((reserved_vnd >= 0));
alter table fanpage_care_v52_preview.monthly_budget add constraint "monthly_budget_spent_vnd_check" CHECK ((spent_vnd >= 0));
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_document_id_evidence_hash_key" UNIQUE (document_id, evidence_hash);
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_evidence_check" CHECK (((jsonb_typeof(evidence) = 'object'::text) AND (octet_length((evidence)::text) <= 24000)));
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_evidence_hash_check" CHECK ((evidence_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_original_sha_check" CHECK ((original_sha ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_page_no_check" CHECK (((page_no >= 1) AND (page_no <= 10)));
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.pdf_cell_reviews add constraint "pdf_cell_reviews_review_state_check" CHECK ((review_state = 'pending_source'::text));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_category_check" CHECK ((category = ANY (ARRAY['loan_rate'::text, 'loan_duration'::text, 'deposit_rate'::text, 'promo_rate'::text, 'installment'::text, 'fee'::text])));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_check" CHECK ((valid_until >= valid_from));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_check1" CHECK (((status <> 'approved'::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_content_hash_check" CHECK ((content_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_document_id_content_hash_key" UNIQUE (document_id, content_hash);
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_exact_text_check" CHECK (((length(exact_text) >= 1) AND (length(exact_text) <= 3000)));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_scope_check" CHECK (((length(scope) >= 1) AND (length(scope) <= 1000)));
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'revoked'::text])));
alter table fanpage_care_v52_preview.provider_probe add constraint "provider_probe_id_check" CHECK (id);
alter table fanpage_care_v52_preview.provider_probe add constraint "provider_probe_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.provider_probe add constraint "provider_probe_reserved_vnd_check" CHECK ((reserved_vnd = 5000));
alter table fanpage_care_v52_preview.provider_probe add constraint "provider_probe_state_check" CHECK ((state = ANY (ARRAY['reserved'::text, 'passed'::text, 'failed'::text, 'uncertain'::text])));
alter table fanpage_care_v52_preview.providers add constraint "providers_check" CHECK (((NOT enabled) OR (data_authorized AND (approved_by IS NOT NULL) AND (approved_at IS NOT NULL) AND (price_valid_until IS NOT NULL))));
alter table fanpage_care_v52_preview.providers add constraint "providers_pkey" PRIMARY KEY (provider, model);
alter table fanpage_care_v52_preview.providers add constraint "providers_price_bound_check" CHECK ((jsonb_typeof(price_bound) = 'object'::text));
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_check" CHECK ((((state = 'passed'::text) AND (draft IS NOT NULL)) OR ((state <> 'passed'::text) AND (draft IS NULL))));
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_draft_check" CHECK ((length(draft) <= 1500));
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_id_check" CHECK (id);
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_reserved_vnd_check" CHECK ((reserved_vnd = 5000));
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_source_hash_check" CHECK ((source_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.public_draft_qa add constraint "public_draft_qa_state_check" CHECK ((state = ANY (ARRAY['reserved'::text, 'passed'::text, 'failed'::text, 'uncertain'::text, 'source_changed'::text])));
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_check" CHECK ((((state = 'complete'::text) AND (draft IS NOT NULL)) OR ((state <> 'complete'::text) AND (draft IS NULL))));
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_draft_check" CHECK ((length(draft) <= 1500));
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_knowledge_id_source_hash_model_day_vn_key" UNIQUE (knowledge_id, source_hash, model, day_vn);
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_pkey" PRIMARY KEY (request_id);
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_source_hash_check" CHECK ((source_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.public_drafts add constraint "public_drafts_state_check" CHECK ((state = ANY (ARRAY['reserved'::text, 'complete'::text, 'blocked'::text, 'uncertain'::text])));
alter table fanpage_care_v52_preview.public_pdf_archive add constraint "public_pdf_archive_check" CHECK ((((octet_length(bytes) >= 5) AND (octet_length(bytes) <= 2097152)) AND (SUBSTRING(bytes FROM 1 FOR 5) = convert_to('%PDF-'::text, 'UTF8'::name)) AND (encode(sha256(bytes), 'hex'::text) = original_sha)));
alter table fanpage_care_v52_preview.public_pdf_archive add constraint "public_pdf_archive_original_sha_check" CHECK ((original_sha ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.public_pdf_archive add constraint "public_pdf_archive_pkey" PRIMARY KEY (original_sha);
alter table fanpage_care_v52_preview.public_pdf_archive add constraint "public_pdf_archive_source_url_check" CHECK ((source_url ~~ 'https://tpb.vn/%'::text));
alter table fanpage_care_v52_preview.quality_daily add constraint "quality_daily_pkey" PRIMARY KEY (day_vn);
alter table fanpage_care_v52_preview.quality_feedback add constraint "quality_feedback_knowledge_id_source_hash_reviewed_by_day_v_key" UNIQUE (knowledge_id, source_hash, reviewed_by, day_vn);
alter table fanpage_care_v52_preview.quality_feedback add constraint "quality_feedback_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.quality_feedback add constraint "quality_feedback_reason_check" CHECK ((reason = ANY (ARRAY['correct'::text, 'missing_condition'::text, 'wrong_product'::text, 'outdated_source'::text, 'unclear'::text, 'needs_human_review'::text])));
alter table fanpage_care_v52_preview.quality_feedback add constraint "quality_feedback_source_hash_check" CHECK ((source_hash ~ '^[a-f0-9]{64}$'::text));
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_capacity_check" CHECK (((capacity >= 1) AND (capacity <= 50)));
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_member_user_id_key" UNIQUE (member_user_id);
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_specialty_check" CHECK ((((cardinality(specialty) >= 1) AND (cardinality(specialty) <= 8)) AND (specialty <@ ARRAY['merchant'::text, 'auto'::text, 'home'::text, 'business'::text, 'deposit'::text, 'card'::text, 'account'::text, 'service'::text])));
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_staff_code_check" CHECK ((staff_code ~ '^[A-Z][A-Z0-9_-]{1,19}$'::text));
alter table fanpage_care_v52_preview.rbo_roster add constraint "rbo_roster_staff_code_key" UNIQUE (staff_code);
alter table fanpage_care_v52_preview.research_queue add constraint "research_queue_pkey" PRIMARY KEY (source_id);
alter table fanpage_care_v52_preview.research_queue add constraint "research_queue_reason_check" CHECK ((reason = ANY (ARRAY['knowledge_gap'::text, 'source_changed'::text, 'source_unavailable'::text, 'awaiting_review'::text, 'covered'::text])));
alter table fanpage_care_v52_preview.research_queue add constraint "research_queue_snapshot_hash_check" CHECK (((snapshot_hash IS NULL) OR (snapshot_hash ~ '^[a-f0-9]{64}$'::text)));
alter table fanpage_care_v52_preview.research_queue add constraint "research_queue_source_url_check" CHECK ((source_url ~~ 'https://tpb.vn/%'::text));
alter table fanpage_care_v52_preview.reservations add constraint "reservations_ceiling_vnd_check" CHECK ((ceiling_vnd > 0));
alter table fanpage_care_v52_preview.reservations add constraint "reservations_check" CHECK (((actual_vnd >= 0) AND (actual_vnd <= ceiling_vnd)));
alter table fanpage_care_v52_preview.reservations add constraint "reservations_pkey" PRIMARY KEY (request_id);
alter table fanpage_care_v52_preview.reservations add constraint "reservations_state_check" CHECK ((state = ANY (ARRAY['reserved'::text, 'uncertain'::text, 'settled'::text, 'released'::text])));
alter table fanpage_care_v52_preview.simulations add constraint "simulations_channel_check" CHECK ((channel = ANY (ARRAY['messenger'::text, 'comment'::text])));
alter table fanpage_care_v52_preview.simulations add constraint "simulations_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.source_checks add constraint "source_checks_content_hash_check" CHECK (((content_hash IS NULL) OR (content_hash ~ '^[a-f0-9]{64}$'::text)));
alter table fanpage_care_v52_preview.source_checks add constraint "source_checks_pkey" PRIMARY KEY (day_vn, source_id);
alter table fanpage_care_v52_preview.source_checks add constraint "source_checks_request_id_key" UNIQUE (request_id);
alter table fanpage_care_v52_preview.source_checks add constraint "source_checks_source_id_check" CHECK ((source_id = ANY (ARRAY['qr-product'::text, 'softpos-product'::text, 'auto-product'::text, 'home-product'::text, 'deposit-product'::text, 'business-product'::text, 'card-product'::text, 'account-product'::text, 'account-shopname'::text])));
alter table fanpage_care_v52_preview.source_checks add constraint "source_checks_state_check" CHECK ((state = ANY (ARRAY['requested'::text, 'baseline'::text, 'unchanged'::text, 'changed_review'::text, 'unavailable'::text])));
alter table fanpage_care_v52_preview.synthetic_leads add constraint "synthetic_leads_pkey" PRIMARY KEY (id);
alter table fanpage_care_v52_preview.webhook_checks add constraint "webhook_checks_pkey" PRIMARY KEY (id);
alter table fanpage_v52_preview.audit_events add constraint "audit_events_pkey" PRIMARY KEY (id);
alter table fanpage_v52_preview.items add constraint "items_body_check" CHECK (((char_length(body) >= 1) AND (char_length(body) <= 8000)));
alter table fanpage_v52_preview.items add constraint "items_media_assets_check" CHECK ((jsonb_typeof(media_assets) = 'array'::text));
alter table fanpage_v52_preview.items add constraint "items_pkey" PRIMARY KEY (id);
alter table fanpage_v52_preview.items add constraint "items_published_at_check" CHECK ((published_at IS NULL));
alter table fanpage_v52_preview.items add constraint "items_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'pending_approval'::text, 'approved'::text, 'rejected'::text, 'archived'::text])));
alter table fanpage_v52_preview.items add constraint "items_title_check" CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200)));
alter table fanpage_care_v52_preview.image_originals add constraint "image_originals_document_id_fkey" FOREIGN KEY (document_id) REFERENCES fanpage_care_v52_preview.documents(id);
alter table fanpage_care_v52_preview.learning_proposals add constraint "learning_proposals_source_id_fkey" FOREIGN KEY (source_id) REFERENCES fanpage_care_v52_preview.knowledge(id);
alter table fanpage_care_v52_preview.policy_cards add constraint "policy_cards_document_id_fkey" FOREIGN KEY (document_id) REFERENCES fanpage_care_v52_preview.documents(id);
create table fanpage_care_v1.source_checks (like fanpage_care_v52_preview.source_checks including all);
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.monitored_sources()
 RETURNS TABLE(source_id text, source_url text, marker text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 values ('qr-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang','QR Vạn năng|QR V&#7841;n n&#259;ng'),
 ('softpos-product','https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-tpbank-softpos','SoftPOS'),
 ('auto-product','https://tpb.vn/khach-hang-ca-nhan/vay-the-chap/vay-mua-o-to','vay mua ô tô|vay mua oto'),
 ('home-product','https://tpb.vn/vay-mua-nha-va-xay-sua-nha','vay mua nhà|xây sửa nhà'),
 ('deposit-product','https://tpb.vn/so-sanh-san-pham/tiet-kiem','tiết kiệm|Ti&#7871;t ki&#7879;m'),
 ('business-product','https://tpb.vn/cn-vay-the-chap-vay-kinh-doanh','vay.*kinh doanh|vay vốn kinh doanh'),
 ('card-product','https://tpb.vn/khach-hang-ca-nhan/the','Thẻ tín dụng|th&#7867; t&#237;n d&#7909;ng'),
 ('account-product','https://tpb.vn/wps/portal/vni/faqs/ngan-hang-ca-nhan','Nickname/Shopname|Shopname/Nickname|Shopname'),
 ('account-shopname','https://tpb.vn/tin-tuc/tin-tpbank/chon-tai-khoan-shop-name-tron-trieu-don','Shopname|SHOPNAME|Shop Name')
$function$
;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.refresh_quality()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare d date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform 1 from fanpage_care_v52_preview.controls where id for update;
 -- No auto approval or policy edits. Existing retrieval already excludes expired knowledge.
 insert into fanpage_care_v52_preview.learning_proposals(category,source_id,reason_code)
 select k.category,k.id,'source_expired_review'
 from fanpage_care_v52_preview.knowledge k where k.status='approved' and k.valid_until<=clock_timestamp()
 and not exists(select 1 from fanpage_care_v52_preview.learning_proposals l where l.source_id=k.id and l.reason_code='source_expired_review');
 insert into fanpage_care_v52_preview.quality_daily(day_vn,approved_knowledge,expired_knowledge,pending_proposals,completed_drafts,quality_findings,pending_leads,overdue_leads,cap_vnd,spent_vnd,reserved_vnd)
 select d,(select count(*) from fanpage_care_v52_preview.knowledge where status='approved' and valid_from<=now() and valid_until>now()),
 (select count(*) from fanpage_care_v52_preview.knowledge where status='approved' and valid_until<=now()),
 (select count(*) from fanpage_care_v52_preview.learning_proposals where status='pending'),
 (select count(*) from fanpage_care_v52_preview.public_drafts where state='complete' and day_vn=d),
 (select count(*) from fanpage_care_v52_preview.audit where reason_code='approved_text_not_preserved' and (created_at at time zone 'Asia/Ho_Chi_Minh')::date=d),
 (select count(*) from fanpage_care_v52_preview.lead_reviews where state='pending'),
 (select count(*) from fanpage_care_v52_preview.lead_reviews where state in ('assigned','accepted') and follow_up_at<now()),
 c.cap_vnd,coalesce(b.spent_vnd,0),coalesce(b.reserved_vnd,0)
 from fanpage_care_v52_preview.controls c left join fanpage_care_v52_preview.monthly_budget b on b.month_start=date_trunc('month',d)::date where c.id
 on conflict(day_vn) do update set approved_knowledge=excluded.approved_knowledge,expired_knowledge=excluded.expired_knowledge,pending_proposals=excluded.pending_proposals,completed_drafts=excluded.completed_drafts,quality_findings=excluded.quality_findings,pending_leads=excluded.pending_leads,overdue_leads=excluded.overdue_leads,cap_vnd=excluded.cap_vnd,spent_vnd=excluded.spent_vnd,reserved_vnd=excluded.reserved_vnd,refreshed_at=now();
end $function$
;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.refresh_research_queue()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform 1 from fanpage_care_v52_preview.controls where id and learning and not live_enabled for update;
 if not found then return;end if;
 insert into fanpage_care_v52_preview.research_queue(source_id,source_url,reason,checked_at,snapshot_hash)
 select s.source_id,s.source_url,case
 when c.state='unavailable' or c.checked_at<now()-interval '36 hours' then 'source_unavailable'
 when c.state='changed_review' then 'source_changed'
 when exists(select 1 from fanpage_care_v52_preview.knowledge k where k.source_url=s.source_url and k.status='approved' and k.visibility='public' and k.valid_from<=now() and k.valid_until>now() and k.scope->>'general'='true' and k.scope->>'conditions_verified'='true') then 'covered'
 when exists(select 1 from fanpage_care_v52_preview.knowledge k where k.source_url=s.source_url and k.status='pending') then 'awaiting_review'
 else 'knowledge_gap' end,c.checked_at,c.content_hash
 from fanpage_care_v52_preview.monitored_sources() s join lateral(select x.state,x.checked_at,x.content_hash from fanpage_care_v52_preview.source_checks x where x.source_id=s.source_id and x.checked_at is not null order by x.day_vn desc limit 1)c on true
 on conflict(source_id) do update set source_url=excluded.source_url,reason=excluded.reason,checked_at=excluded.checked_at,snapshot_hash=excluded.snapshot_hash,refreshed_at=now();
end $function$
;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.reserve_cost(p_id uuid, p_provider text, p_model text, p_ceiling bigint, p_fallback boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare c fanpage_care_v52_preview.controls%rowtype; m date; b fanpage_care_v52_preview.monthly_budget%rowtype;
begin
 if p_id is null or p_ceiling is null or p_ceiling<=0 or p_fallback is null then return false; end if;
 select * into c from fanpage_care_v52_preview.controls where id for update;
 if not found or not c.external_data_authorized or (p_fallback and not c.allow_fallback) or p_ceiling>c.cap_vnd then return false; end if;
 if not exists(select 1 from fanpage_care_v52_preview.providers where provider=p_provider and model=p_model and enabled and data_authorized and approved_by is not null and price_valid_until>clock_timestamp()) then return false; end if;
 m:=date_trunc('month',clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 insert into fanpage_care_v52_preview.monthly_budget(month_start,cap_vnd) values(m,c.cap_vnd) on conflict do nothing;
 select * into b from fanpage_care_v52_preview.monthly_budget where month_start=m for update;
 if exists(select 1 from fanpage_care_v52_preview.reservations where request_id=p_id) then return false; end if;
 if p_ceiling>least(c.cap_vnd,b.cap_vnd)-b.spent_vnd-b.reserved_vnd then return false; end if;
 insert into fanpage_care_v52_preview.reservations(request_id,month_start,provider,model,ceiling_vnd) values(p_id,m,p_provider,p_model,p_ceiling);
 update fanpage_care_v52_preview.monthly_budget set reserved_vnd=reserved_vnd+p_ceiling where month_start=m;
 return true;
end $function$
;
CREATE OR REPLACE FUNCTION fanpage_care_v52_preview.settle_cost(p_id uuid, p_actual bigint, p_confirmed boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r fanpage_care_v52_preview.reservations%rowtype;
begin
 perform 1 from fanpage_care_v52_preview.controls where id for update;
 select * into r from fanpage_care_v52_preview.reservations where request_id=p_id for update;
 if not found or r.state not in ('reserved','uncertain') then return false; end if;
 if p_confirmed is distinct from true or p_actual is null or p_actual<0 or p_actual>r.ceiling_vnd then
  update fanpage_care_v52_preview.reservations set state='uncertain' where request_id=p_id;
  if p_actual>r.ceiling_vnd then update fanpage_care_v52_preview.controls set external_data_authorized=false,live_enabled=false,revision=revision+1,updated_at=now() where id; end if;
  return false;
 end if;
 update fanpage_care_v52_preview.monthly_budget set reserved_vnd=reserved_vnd-r.ceiling_vnd,spent_vnd=spent_vnd+p_actual where month_start=r.month_start;
 update fanpage_care_v52_preview.reservations set state='settled',actual_vnd=p_actual,settled_at=now() where request_id=p_id;
 return true;
end $function$
;
revoke all on schema fanpage from public,anon,authenticated;
revoke all on all tables in schema fanpage from public,anon,authenticated;
revoke all on all functions in schema fanpage from public,anon,authenticated;
revoke all on schema fanpage_v52_preview from public,anon,authenticated;
revoke all on all tables in schema fanpage_v52_preview from public,anon,authenticated;
revoke all on all functions in schema fanpage_v52_preview from public,anon,authenticated;
revoke all on schema fanpage_care_v52_preview from public,anon,authenticated;
revoke all on all tables in schema fanpage_care_v52_preview from public,anon,authenticated;
revoke all on all functions in schema fanpage_care_v52_preview from public,anon,authenticated;
revoke all on schema fanpage_v51_preview from public,anon,authenticated;
revoke all on all tables in schema fanpage_v51_preview from public,anon,authenticated;
revoke all on all functions in schema fanpage_v51_preview from public,anon,authenticated;
revoke all on schema fanpage_care_v1 from public,anon,authenticated;
revoke all on all tables in schema fanpage_care_v1 from public,anon,authenticated;
revoke all on all functions in schema fanpage_care_v1 from public,anon,authenticated;
