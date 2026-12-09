-- Run only after 202612090001_automatic_completion.sql and a verified backup.
-- Includes existing eligible bookings, as requested. Does not touch push jobs.
begin;
do $$ begin if current_user<>'postgres' then raise exception 'Activation must run as postgres';end if;end $$;
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('bibichik-automatic-completion','* * * * *','select booking_private.complete_due_reservations();');
-- Catch up existing due Confirmed/Seated bookings atomically with activation.
select booking_private.complete_due_reservations();
commit;
