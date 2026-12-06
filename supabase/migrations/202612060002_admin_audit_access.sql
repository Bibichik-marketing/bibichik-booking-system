-- REVIEW REQUIRED. Separate hardening only; no remote execution authorized.
-- No reservation, audit, Auth, staff, booking-setting or original migration changes.
begin;
set local lock_timeout='5s';
do $$ begin
 if current_user<>'postgres' then raise exception 'Migration requires postgres';end if;
 if not exists(select 1 from pg_catalog.pg_proc p where p.oid=pg_catalog.to_regprocedure('public.staff_audit_v2(uuid)') and pg_catalog.pg_get_userbyid(p.proowner)='postgres' and p.prosecdef and p.prorettype='jsonb'::pg_catalog.regtype and p.proconfig @> array['search_path=""'] and pg_catalog.md5(pg_catalog.btrim(pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+',' ','g')))='ce8c7fce5f785565366cb678c5876b82') then raise exception 'Unreviewed audit RPC dependency';end if;
end $$;
create or replace function public.staff_audit_v2(booking_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 -- Authorize before reading any booking/audit record. Outlet Staff are rejected here.
 perform booking_private.staff(null,true);
 return (select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]'::jsonb) from booking_private.events e where e.reservation_id=booking_id);
end $$;
alter function public.staff_audit_v2(uuid) owner to postgres;
revoke all on function public.staff_audit_v2(uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_audit_v2(uuid) to authenticated;
commit;
