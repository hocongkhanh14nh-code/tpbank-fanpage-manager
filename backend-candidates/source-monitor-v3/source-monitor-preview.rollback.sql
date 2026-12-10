-- Candidate rollback. Stop any separately authorized scheduler before rollback.
-- Keep added column and historical snapshots; do not re-enable any held approval.
BEGIN;
DROP FUNCTION IF EXISTS fanpage_care_v52_preview.request_source_checks_v3();
DROP FUNCTION IF EXISTS fanpage_care_v52_preview.collect_source_checks_v3();
-- Restore the exact two pre-change function definitions captured in baseline.sql.
-- Run only with psql from this directory; baseline.sql is included in the release package.
\i baseline.sql
COMMIT;
