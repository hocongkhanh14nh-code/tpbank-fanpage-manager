-- Candidate release SQL. Apply ONLY after QA acceptance and explicit release gate.
-- Additive image storage; retain all current documents, policies, roles and data.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
alter table fanpage_care_v1.documents drop constraint documents_format_check,
 add constraint documents_format_check check(format in ('docx','xlsx','pdf','txt','csv','png','jpg','jpeg','webp')),
 add constraint documents_image_category_check check(format not in ('png','jpg','jpeg','webp') or category in ('product','faq','service'));
create table fanpage_care_v1.image_originals(
 document_id uuid primary key references fanpage_care_v1.documents(id),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 bytes bytea not null check(octet_length(bytes) between 12 and 2097152),
 constraint care_image_original_digest check(sha256=encode(sha256(bytes),'hex'))
);
alter table fanpage_care_v1.image_originals enable row level security;
revoke all on fanpage_care_v1.image_originals from public,anon,authenticated;
commit;
