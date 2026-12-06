-- Review evidence only; never feeds policy_cards, RAG or dispatch.
create table fanpage_care_v1.pdf_cell_reviews (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null references fanpage_care_v1.documents(id),
 original_sha text not null check(original_sha ~ '^[a-f0-9]{64}$'),
 evidence_hash text not null check(evidence_hash ~ '^[a-f0-9]{64}$'),
 page_no integer not null check(page_no between 1 and 10),
 evidence jsonb not null check(jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=24000),
 review_state text not null default 'pending_source' check(review_state='pending_source'),
 reviewed_by uuid not null, created_at timestamptz not null default now(),
 unique(document_id,evidence_hash)
);
alter table fanpage_care_v1.pdf_cell_reviews enable row level security;
revoke all on table fanpage_care_v1.pdf_cell_reviews from public,anon,authenticated,service_role;
