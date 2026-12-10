SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'fanpage-branch-library-preview-sync';
