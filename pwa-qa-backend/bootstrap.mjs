import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const candidate = 'a6679d595f75ae93050c39694283c4a84d4ac44c';
const root = fileURLToPath(new URL('../pwa-exact/', import.meta.url));
const migration = 'supabase/migrations/20261213133000_command_owner_review_queue.sql';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const answer = 'Nội dung giả lập để kiểm thử thao tác duyệt QR.';

export function buildQaMigration(project, ownerId, adminId) {
  if (!/^[a-z]{20}$/.test(project ?? '') || ['dxoxpgudpuespexthacv', 'viexnmacvbxfczdkswlj'].includes(project)) {
    throw new Error('Cần project Supabase QA riêng.');
  }
  if (!uuid.test(ownerId ?? '') || !uuid.test(adminId ?? '') || ownerId === adminId) {
    throw new Error('Cần hai ID Auth QA khác nhau cho Owner và Admin.');
  }
  const commandSql = execFileSync('git', ['show', `${candidate}:${migration}`], { cwd: root, encoding: 'utf8' });
  if (readFileSync(new URL(`../pwa-exact/${migration}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n') !== commandSql.replaceAll('\r\n', '\n')) {
    throw new Error('Migration ở checkout chưa khớp bản nghiệm thu.');
  }
  const sourceHash = createHash('sha256').update(answer).digest('hex');
  return `begin;
do $guard$
begin
  if to_regnamespace('fanpage') is not null or to_regnamespace('fanpage_care_v1') is not null
     or to_regnamespace('fanpage_command_review_v1') is not null then
    raise exception 'QA requires an empty isolated project';
  end if;
  if (select count(*) from auth.users) <> 2
     or not exists (select 1 from auth.users where id='${ownerId}')
     or not exists (select 1 from auth.users where id='${adminId}') then
    raise exception 'Provision only the two matching QA Auth accounts before applying';
  end if;
end $guard$;

create schema fanpage;
create schema fanpage_care_v1;
revoke all on schema fanpage, fanpage_care_v1 from public, anon, authenticated, service_role;
create table fanpage.members (user_id uuid primary key references auth.users(id), role text not null, is_active boolean not null);
alter table fanpage.members enable row level security;
insert into fanpage.members values ('${ownerId}', 'owner', true), ('${adminId}', 'admin', true);
create table fanpage_care_v1.controls (id boolean primary key check(id), live_enabled boolean not null check (not live_enabled));
alter table fanpage_care_v1.controls enable row level security;
insert into fanpage_care_v1.controls values (true, false);
create table fanpage_care_v1.knowledge (
  id uuid primary key, question text not null, answer text not null,
  visibility text not null, status text not null, valid_from timestamptz not null, valid_until timestamptz not null,
  source_url text not null, approved_by uuid not null, scope jsonb not null, version integer not null, source_hash text not null
);
alter table fanpage_care_v1.knowledge enable row level security;
insert into fanpage_care_v1.knowledge values (
  gen_random_uuid(), 'QR Vạn năng TPBank là gì?', '${answer}', 'public', 'approved', now(), now()+interval '7 days',
  'https://tpb.vn/cn-thanh-toan-cho-ho-kinh-doanh-qr-van-nang', '${ownerId}', '{"conditions_verified":true,"general":true}', 1, '${sourceHash}'
);
${commandSql.trim()}
update fanpage_command_review_v1.controls set enabled=true where singleton;
commit;
`;
}
