create table if not exists fanpage_metricool_oauth_v1.verification_receipts (
 actor_id uuid primary key,
 session_id uuid not null,
 brand_id text not null check(brand_id='8579822'),
 page_id text not null check(page_id='103251161490806'),
 timezone text not null check(timezone='Asia/Ho_Chi_Minh'),
 tool_count integer not null check(tool_count>0 and tool_count<=1000),
 read_scope_explicit boolean not null,
 refresh_token_provided boolean not null,
 expiry_verified boolean not null,
 eligible_for_persistence_design boolean not null,
 verified_at timestamptz not null default now()
);
alter table fanpage_metricool_oauth_v1.verification_receipts enable row level security;
revoke all on table fanpage_metricool_oauth_v1.verification_receipts from public,anon,authenticated,service_role;
