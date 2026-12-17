create schema if not exists fanpage_metricool_oauth_v1;
revoke all on schema fanpage_metricool_oauth_v1 from public, anon, authenticated, service_role;
create table if not exists fanpage_metricool_oauth_v1.pending (
 state_hash text primary key check (state_hash ~ '^[A-Za-z0-9_-]{43}$'),
 actor_id uuid not null, session_id uuid not null,
 iv text not null, ciphertext text not null,
 expires_at timestamptz not null,
 unique(actor_id,session_id)
);
alter table fanpage_metricool_oauth_v1.pending enable row level security;
revoke all on table fanpage_metricool_oauth_v1.pending from public, anon, authenticated, service_role;
create index if not exists pending_expiry_idx on fanpage_metricool_oauth_v1.pending(expires_at);
do $$ begin
 if not exists(select 1 from vault.secrets where name='fanpage_metricool_oauth_v1_state_key') then
 perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'fanpage_metricool_oauth_v1_state_key','Dedicated key for encrypted short-lived Metricool OAuth state; no provider token');
 end if;
end $$;
