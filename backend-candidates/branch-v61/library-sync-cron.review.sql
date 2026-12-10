BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM fanpage_care_v52_preview.controls
    WHERE id AND simulation_master AND NOT live_enabled
  ) THEN
    RAISE EXCEPTION 'preview_locked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'fanpage_branch_sync_secret' AND decrypted_secret ~ '^[a-f0-9]{64}$'
  ) OR NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'fanpage_branch_sync_anon_jwt'
      AND decrypted_secret ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'
  ) THEN
    RAISE EXCEPTION 'preview_sync_credentials_missing';
  END IF;
END
$$;

-- pg_cron uses UTC. Three batches of up to three sources begin at 07:05 VN.
-- Keep credential values in Vault and never include them in the cron command.
SELECT cron.schedule('fanpage-branch-library-preview-sync', '5,10,15 0 * * *', $job$
  SELECT net.http_post(
    url := 'https://dxoxpgudpuespexthacv.supabase.co/functions/v1/fanpage-branch-library-preview-v1/scheduled-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || jwt.decrypted_secret,
      'x-branch-sync-secret', sync.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )
  FROM vault.decrypted_secrets jwt, vault.decrypted_secrets sync
  WHERE jwt.name = 'fanpage_branch_sync_anon_jwt' AND sync.name = 'fanpage_branch_sync_secret'
    AND EXISTS (
      SELECT 1 FROM fanpage_care_v52_preview.controls
      WHERE id AND simulation_master AND NOT live_enabled AND learning AND verify_online
    );
$job$);

COMMIT;
