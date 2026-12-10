BEGIN;
UPDATE fanpage_care_v1.faq_live_controls
SET branch_reference_enabled=false,generation=generation+1 WHERE id AND branch_reference_enabled;
UPDATE fanpage_branch_care.controls
SET messenger=false,comment=false,library_enabled=false,learning=false,verify_online=false WHERE id;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname='fanpage-branch-library-sync';
COMMIT;
