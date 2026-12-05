-- Kết nối Meta (Facebook Page) cho TPBANK AI FANPAGE MANAGER – áp dụng trên STAGING trước.
-- Token KHÔNG lưu dạng rõ trong bảng: chỉ lưu trong Supabase Vault (mã hoá), bảng giữ token_vault_id.
-- Trình duyệt không truy cập trực tiếp schema fanpage (anon/authenticated không có USAGE); mọi thao tác qua Edge Function.

-- 1) Trạng thái OAuth: chống CSRF, dùng một lần, hết hạn sau 10 phút. Chỉ lưu băm SHA-256 của state.
create table if not exists fanpage.meta_oauth_states (
  state_hash text primary key,
  user_id uuid not null,
  return_origin text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz,
  -- Sau callback: token người dùng (long-lived) tạm giữ trong Vault để chọn Fanpage, xoá ngay khi chọn xong/hết hạn.
  user_token_vault_id uuid,
  fb_user_id text,
  granted_scopes text[],
  declined_scopes text[],
  result text check (result in ('pending', 'authorized', 'error', 'consumed')) default 'pending',
  error_code text
);
alter table fanpage.meta_oauth_states enable row level security;
create index if not exists meta_oauth_states_user_idx on fanpage.meta_oauth_states (user_id, created_at desc);

-- 2) Bổ sung thông tin kết nối (không chứa token).
alter table fanpage.publishing_accounts
  add column if not exists connected_by uuid,
  add column if not exists fb_user_id text,
  add column if not exists granted_scopes text[],
  add column if not exists page_tasks text[],
  add column if not exists last_error text,
  add column if not exists connected_at timestamptz,
  add column if not exists disconnected_at timestamptz;

-- 3) Hàm Vault nội bộ (security definer). Chỉ role máy chủ dùng; thu hồi với public/anon/authenticated.
create or replace function fanpage.vault_put(p_secret text, p_name text, p_description text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  return vault.create_secret(p_secret, p_name, coalesce(p_description, 'fanpage meta token'));
end $$;

create or replace function fanpage.vault_get(p_id uuid)
returns text language sql security definer stable set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where id = p_id
$$;

create or replace function fanpage.vault_del(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from vault.secrets where id = p_id
$$;

revoke all on function fanpage.vault_put(text, text, text) from public, anon, authenticated;
revoke all on function fanpage.vault_get(uuid) from public, anon, authenticated;
revoke all on function fanpage.vault_del(uuid) from public, anon, authenticated;
revoke all on table fanpage.meta_oauth_states from anon, authenticated;
