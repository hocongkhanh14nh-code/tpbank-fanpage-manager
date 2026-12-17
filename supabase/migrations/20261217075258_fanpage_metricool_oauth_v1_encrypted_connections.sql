create table if not exists fanpage_metricool_oauth_v1.connections (
 actor_id uuid primary key, connection_id uuid not null unique,
 status text not null check(status in ('authorizing','connected','refreshing','reauth_required')),
 brand_id text not null default '8579822' check(brand_id='8579822'),
 page_id text not null default '103251161490806' check(page_id='103251161490806'),
 scope text not null default 'mcp:read' check(scope='mcp:read'),
 iv text, ciphertext text, expires_at timestamptz, lease_nonce uuid, lease_until timestamptz,
 consented_at timestamptz not null default now(), verified_at timestamptz, updated_at timestamptz not null default now(),
 check ((status='authorizing' and iv is null and ciphertext is null and expires_at is null and lease_nonce is null and lease_until is not null)
 or (status='connected' and iv is not null and ciphertext is not null and expires_at is not null and lease_nonce is null and lease_until is null)
 or (status='refreshing' and iv is not null and ciphertext is not null and expires_at is not null and lease_nonce is not null and lease_until is not null)
 or (status='reauth_required' and iv is null and ciphertext is null and expires_at is null and lease_nonce is null and lease_until is null))
);
alter table fanpage_metricool_oauth_v1.connections enable row level security;
revoke all on table fanpage_metricool_oauth_v1.connections from public,anon,authenticated,service_role;
do $$ begin if not exists(select 1 from vault.secrets where name='fanpage_metricool_oauth_v1_connection_key') then perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'fanpage_metricool_oauth_v1_connection_key','Dedicated AES-256-GCM key for isolated read-only Metricool OAuth connection'); end if; end $$;