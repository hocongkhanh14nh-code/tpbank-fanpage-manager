create schema fanpage_buffer_probe_v1;
revoke all on schema fanpage_buffer_probe_v1 from public,anon,authenticated,service_role;
create table fanpage_buffer_probe_v1.challenge (digest text primary key check(digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz not null);
alter table fanpage_buffer_probe_v1.challenge enable row level security;
revoke all on table fanpage_buffer_probe_v1.challenge from public,anon,authenticated,service_role;
