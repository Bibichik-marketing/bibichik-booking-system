-- Confirmed/Seated become Completed two hours after their Malaysia arrival.
-- Apply after a verified backup. Scheduling is a separate, explicit activation.
begin;
do $$ begin if current_user<>'postgres' then raise exception 'Migration must run as reviewed postgres owner';end if;end $$;
create or replace function booking_private.complete_due_reservations(decision timestamptz default pg_catalog.clock_timestamp())
returns integer language plpgsql security definer set search_path='' as $$
declare o record;r record;completed integer:=0;
begin
 if decision is null then raise exception 'Decision time required';end if;
 -- Use the same outlet -> reservation lock order as edit/cancel/archive.
 for o in select id from booking_private.outlets order by id loop
  perform booking_private.lock_outlet(o.id);
  for r in select b.id,b.status,b.row_version from public.reservations b
   where b.outlet_id=o.id and b.status in ('Confirmed','Seated')
   and ((b.reservation_date+b.reservation_time) at time zone 'Asia/Kuala_Lumpur')+interval '2 hours'<=decision
   and not exists(select 1 from booking_private.reservation_archives a where a.reservation_id=b.id)
   order by b.id for update of b
  loop
   update public.reservations set status='Completed',row_version=row_version+1 where id=r.id;
   insert into booking_private.events(reservation_id,outlet_id,event,actor,at,details)
   values(r.id,o.id,'Completed',null,decision,jsonb_build_object('previous',r.status,'previousVersion',r.row_version,'operation','automatic_completion','afterMinutes',120));
   completed:=completed+1;
  end loop;
 end loop;
 return completed;
end $$;
revoke all on function booking_private.complete_due_reservations(timestamptz) from public,anon,authenticated,service_role;
commit;
