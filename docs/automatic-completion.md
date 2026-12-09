# Automatic reservation completion

Requested behavior: existing and future Confirmed/Seated reservations become Completed at Malaysia arrival time + 120 minutes. All other statuses and archived records remain unchanged. The job uses the stored reservation date/time with Asia/Kuala_Lumpur, including midnight crossings. It runs independently of Staff browsers.

## Install and activate

1. Back up the production database and verify restoration before applying SQL.
2. Apply only supabase/migrations/202612090001_automatic_completion.sql as postgres. This installs the private function without changing reservation records.
3. In a transaction, check the eligible count and review the backup before activation:
   SELECT count(*) FROM public.reservations r
   WHERE status IN ('Confirmed','Seated')
   AND ((reservation_date+reservation_time) AT TIME ZONE 'Asia/Kuala_Lumpur')+interval '2 hours'<=clock_timestamp()
   AND NOT EXISTS(SELECT 1 FROM booking_private.reservation_archives a WHERE a.reservation_id=r.id);
4. Apply supabase/operations/enable_automatic_completion.sql as postgres. This enables Supabase pg_cron, registers the named minute job, and catches up existing due records atomically. Re-running replaces the same named schedule. It does not alter existing push schedules.
5. Check cron.job for bibichik-automatic-completion, and cron.job_run_details for successful runs. Verify due count reaches zero, and booking_private.events contains operation=automatic_completion.

The function is private and revoked from public, anon, authenticated and service_role. No public endpoint, new credentials, or permissions are added. It locks outlets before rows, follows current edit/cancel/archive serialization, increments row_version, and writes an audit event with actor NULL. Repeated runs do not generate duplicate completion events. Capacity intervals, released_at and all customer data remain unchanged.

Cron checks each minute; updates normally occur within a minute after the two-hour threshold, with possible additional delay during database downtime. Existing Staff refresh then displays the persisted status. Deployment of the website alone does not install or activate this database job.

## Pause

SELECT cron.unschedule('bibichik-automatic-completion');

This stops future runs and leaves status history intact. Do not automatically revert Completed reservations: manual and automatic completions must be reviewed separately using the audit trail.

Reference: https://supabase.com/docs/guides/cron
