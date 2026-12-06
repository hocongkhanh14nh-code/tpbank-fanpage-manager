# Recovery production release

Approved and tested source: c8a3a8e9109e94af65e3989d17de15b07a0fb3ef

CI: 47638431704 (3/3 E2E suites), 47638431713 (2/2 regression jobs).

Production database: additive image archive migration applied; previous 2 document records preserved, RLS enabled, direct anon/authenticated SELECT denied.

Edge Functions verified against release source: publish live v45 version 5; webhook v38 version 7; care operations version 2; marketing skill v13 version 1. Existing authentication modes preserved. No customer message or publish test.

Rollback baseline Git: cb81f074959ac0ced2583fbbb55a8e9c93853e69. Previous Netlify production deploy: 6b151e67da73002b5a5b85d5. Restore original Edge Function sources from baseline if needed. Do not remove image archive or existing records.

This release commit adds documentation only to the tested source tree. Final Netlify deployment and non-destructive production verification remain separate acceptance gates.
