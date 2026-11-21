-- OPERATOR STEP: isolated test project first. Run only AFTER the stage-C migration.
-- Enable Supabase Cron (pg_cron) in Dashboard > Integrations > Cron first.
-- This file schedules cleanup; it never enables Community.
-- Same job name upserts for the same database operator; run as the SQL Editor owner.
select cron.schedule(
  'closure-community-retention',
  '17 * * * *',
  $$select public.community_retention_cleanup();$$
);
-- Confirm exactly one active job, owned by the intended database operator.
select jobid,jobname,schedule,active from cron.job where jobname='closure-community-retention';
