alter table fanpage_metricool_oauth_v1.verification_receipts add column if not exists refresh_exchange_verified boolean not null default false;
