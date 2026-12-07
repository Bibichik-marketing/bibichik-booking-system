-- Prepare/review locally. Deploy separately after backup and approval; never from app startup.
-- Pending expires at its Malaysia arrival instant. Do not revive expired or archived bookings.
-- Admin Delete cancels active bookings and archives atomically; no physical deletes.
begin;
set local lock_timeout='5s';
do $$ begin
 if current_user<>'postgres' then raise exception 'Migration requires postgres';end if;
 if not exists(select 1 from pg_catalog.pg_proc where oid='booking_private.create_booking(jsonb,text,boolean,text)'::regprocedure and pg_catalog.pg_get_userbyid(proowner)='postgres' and prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc,'[[:space:]]+',' ','g')))='30e6a1bf2d45095057090f356fb9c09d') then raise exception 'Unreviewed dependency: booking_private.create_booking(jsonb,text,boolean,text)';end if;
 if not exists(select 1 from pg_catalog.pg_proc where oid='public.staff_edit_v2(uuid,bigint,jsonb)'::regprocedure and pg_catalog.pg_get_userbyid(proowner)='postgres' and prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc,'[[:space:]]+',' ','g')))='df1ced453d0934d2fd58bb23f72f993a') then raise exception 'Unreviewed dependency: public.staff_edit_v2(uuid,bigint,jsonb)';end if;
 if not exists(select 1 from pg_catalog.pg_proc where oid='public.staff_archive_reservation_v2(uuid,bigint,text)'::regprocedure and pg_catalog.pg_get_userbyid(proowner)='postgres' and prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc,'[[:space:]]+',' ','g')))='c3cbad9292a9eb38d94868573b8e4f91') then raise exception 'Unreviewed dependency: public.staff_archive_reservation_v2(uuid,bigint,text)';end if;
 if not exists(select 1 from pg_catalog.pg_proc where oid='public.staff_reservations()'::regprocedure and pg_catalog.pg_get_userbyid(proowner)='postgres' and prosecdef and proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(prosrc,'[[:space:]]+',' ','g')))='becdaf8b6b56fc4237b38a5050a18242') then raise exception 'Unreviewed dependency: public.staff_reservations()';end if;
end $$;
alter table booking_private.reservation_archives drop constraint reservation_archives_status_at_archive_check;
alter table booking_private.reservation_archives add constraint reservation_archives_status_at_archive_check check(status_at_archive in ('Completed','Cancelled','Rejected','Expired','No-show','Declined'));

create or replace function booking_private.create_booking(payload jsonb,channel text,confirm_now boolean,token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare outlet text:=payload->>'outletId';arrival timestamptz;r public.reservations%rowtype;decision timestamptz;cutoff timestamptz;actor uuid;slot uuid;expiry timestamptz;
begin
 if channel='Phone' then actor:=booking_private.staff(outlet);elsif channel<>'Online' then raise exception 'Invalid channel';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(payload->>'id',0));
 perform booking_private.lock_outlet(outlet);decision:=pg_catalog.clock_timestamp();
 select * into r from public.reservations where id=(payload->>'id')::uuid;
 if found then if r.request_payload<>payload then raise exception 'Conflicting retry';end if;return pg_catalog.jsonb_build_object('reference',r.reference,'status',r.status,'replayed',true);end if;
 if length(coalesce(payload->>'name','')) not between 2 and 100 or length(coalesce(payload->>'requests',''))>1000 or coalesce(payload->>'phone','') !~ '^(\+?60|0)1[0-9]{8,9}$' or coalesce((payload->>'consent')::boolean,false)=false then raise exception 'Invalid fields';end if;
 arrival:=((payload->>'date')::date+(payload->>'time')::time) at time zone 'Asia/Kuala_Lumpur';
 cutoff:=booking_private.validate_arrival(outlet,arrival,decision,channel);
 if not booking_private.capacity(outlet,arrival,(payload->>'guests')::integer,decision) then raise exception 'Capacity exceeded';end if;
 perform booking_private.expire(outlet,decision);
 -- Compatibility slot is DISABLED: V1 availability never exposes new overlapping arrivals.
 select id into slot from public.reservation_slots where outlet_id=outlet and starts_at=arrival;
 if slot is null then insert into public.reservation_slots(outlet_id,starts_at,ends_at,period,capacity,enabled) values(outlet,arrival,arrival+interval '120 minutes',case when (arrival at time zone 'Asia/Kuala_Lumpur')::time<time '16:30' then 'Lunch' else 'Dinner' end,1,false) returning id into slot;end if;
 expiry:=arrival;
 if not confirm_now and expiry<=decision then raise exception 'No Pending review time remains; explicit immediate phone confirmation required';end if;
 insert into public.reservations(id,slot_id,outlet_id,customer_name,customer_first_name,phone,email,reservation_date,reservation_time,guests,special_requests,status,request_payload,scheduled_start_at,scheduled_end_at,pending_expires_at,confirmation_before,created_by,confirmed_by,source,v2)
 values((payload->>'id')::uuid,slot,outlet,payload->>'name',nullif(payload->>'firstName',''),payload->>'phone',nullif(payload->>'email',''),(payload->>'date')::date,(payload->>'time')::time,(payload->>'guests')::integer,payload->>'requests',case when channel='Phone' and confirm_now then 'Confirmed' else 'Pending' end,payload,arrival,arrival+interval '120 minutes',expiry,cutoff,actor,case when confirm_now then actor end,channel,true) returning * into r;
 update public.reservations set recovery_phone_hash=encode(sha256(convert_to(r.phone,'UTF8')),'hex'),rules_version=(select rules_version from booking_private.outlets where id=outlet) where id=r.id;
 insert into booking_private.events(reservation_id,outlet_id,event,actor,details) values(r.id,outlet,r.status,actor,jsonb_build_object('rulesVersion',(select rules_version from booking_private.outlets where id=outlet)));
 if token_hash is not null then
 if token_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid token hash';end if;
 insert into booking_private.status_tokens values(r.id,token_hash,((r.reservation_date+1)+time '00:00') at time zone 'Asia/Kuala_Lumpur',null);end if;
 return pg_catalog.jsonb_build_object('reference',r.reference,'status',r.status,'id',r.id,'pendingExpiresAt',r.pending_expires_at);
end $$;

create or replace function public.staff_edit_v2(booking_id uuid,expected_version bigint,changes jsonb) returns void language plpgsql security definer set search_path='' as $$
declare r public.reservations%rowtype;actor uuid;decision timestamptz;arrival timestamptz;party integer;cutoff timestamptz;
begin
 select * into r from public.reservations where id=booking_id;
 actor:=booking_private.staff(r.outlet_id,changes?'phone');perform booking_private.lock_outlet(r.outlet_id);decision:=clock_timestamp();
 select * into r from public.reservations where id=booking_id for update;
 if not r.v2 or r.row_version<>expected_version or r.status not in ('Pending','Confirmed') or (r.status='Pending' and r.pending_expires_at<=decision) then raise exception 'Stale or terminal reservation';end if;
 if r.status='Confirmed' and decision>=r.scheduled_start_at and (changes?'date' or changes?'time' or changes?'guests') then raise exception 'Started commitment cannot be rescheduled or resized; create a separate booking';end if;
 if changes?'outletId' then raise exception 'Outlet transfer not supported';end if;
 arrival:=case when changes?'date' or changes?'time' then (coalesce(changes->>'date',r.reservation_date::text)::date+coalesce(changes->>'time',r.reservation_time::text)::time) at time zone 'Asia/Kuala_Lumpur' else r.scheduled_start_at end;
 party:=coalesce((changes->>'guests')::integer,r.guests);
 if changes?'date' or changes?'time' or changes?'guests' then
 cutoff:=booking_private.validate_arrival(r.outlet_id,arrival,decision,case when r.status='Confirmed' then 'Phone' else r.source end);
 else cutoff:=r.confirmation_before;end if;
 if not booking_private.capacity(r.outlet_id,arrival,party,decision,r.id) then raise exception 'Capacity exceeded';end if;
 if changes?'phone' and changes->>'phone' !~ '^(\+?60|0)1[0-9]{8,9}$' then raise exception 'Invalid phone';end if;
 update public.reservations set scheduled_start_at=arrival,scheduled_end_at=arrival+interval '120 minutes',reservation_date=(arrival at time zone 'Asia/Kuala_Lumpur')::date,reservation_time=(arrival at time zone 'Asia/Kuala_Lumpur')::time,guests=party,phone=coalesce(changes->>'phone',phone),confirmation_before=case when r.status='Pending' then least(r.confirmation_before,cutoff) else confirmation_before end,pending_expires_at=case when r.status='Pending' then arrival else pending_expires_at end,row_version=row_version+1 where id=r.id;
 update booking_private.status_tokens set expires_at=(((arrival at time zone 'Asia/Kuala_Lumpur')::date+1)+time '00:00') at time zone 'Asia/Kuala_Lumpur' where reservation_id=r.id and revoked_at is null and expires_at>decision;
 insert into booking_private.events(reservation_id,outlet_id,event,actor,details) values(r.id,r.outlet_id,'Edited',actor,jsonb_build_object('previousStart',r.scheduled_start_at,'previousGuests',r.guests,'contactChanged',changes?'phone'));
end $$;

create or replace function public.staff_archive_reservation_v2(booking_id uuid,expected_version bigint,expected_reference text) returns void language plpgsql security definer set search_path='' as $$
declare r public.reservations%rowtype;actor uuid;outlet text;decision timestamptz;effective_status text;
begin
 -- Verify the caller before looking up any reservation, then follow the shared outlet -> row lock order.
 if expected_version is null or expected_version<1 or expected_reference is null then raise exception 'Invalid archive request';end if;
 actor:=booking_private.staff(null,true);
 select outlet_id into outlet from public.reservations where id=booking_id;
 if not found then raise exception 'Reservation not found';end if;
 perform booking_private.lock_outlet(outlet);
 select * into r from public.reservations where id=booking_id for update;
 if not found then raise exception 'Reservation not found';end if;
 actor:=booking_private.staff(null,true);
 decision:=pg_catalog.clock_timestamp();
 if r.row_version<>expected_version or r.reference is distinct from expected_reference then raise exception 'Booking changed; refresh';end if;
 if exists(select 1 from booking_private.reservation_archives where reservation_id=booking_id) then raise exception 'Already archived';end if;
 effective_status:=r.status;
 if r.status='Pending' and r.pending_expires_at<=decision then
  effective_status:='Expired';
 elsif r.status in ('Pending','Confirmed','Seated') then
  effective_status:='Cancelled';
 end if;
 if effective_status not in ('Completed','Cancelled','Rejected','Expired','No-show','Declined') then raise exception 'Unsupported reservation status';end if;
 if effective_status is distinct from r.status then
  update public.reservations set status=effective_status,released_at=decision,row_version=row_version+1 where id=r.id;
  insert into booking_private.events(reservation_id,outlet_id,event,actor,at,details)
  values(r.id,r.outlet_id,effective_status,actor,decision,jsonb_build_object('previous',r.status,'operation','admin_delete','previousVersion',r.row_version));
 end if;
 insert into booking_private.reservation_archives(reservation_id,archived_by,archived_at,status_at_archive) values(r.id,actor,decision,effective_status);
 -- Cancellation/expiry and archive are atomic; preserve all reservation and audit rows.
 update booking_private.status_tokens set revoked_at=coalesce(revoked_at,decision) where reservation_id=r.id;
 insert into booking_private.events(reservation_id,outlet_id,event,actor,at,details)
 values(r.id,r.outlet_id,'Archived',actor,decision,jsonb_build_object('status',effective_status,'operation','soft_delete'));
end $$;

create or replace function public.staff_reservations() returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.staff_members%rowtype;result jsonb;
begin
 select * into m from public.staff_members where user_id=auth.uid() and active;if not found then raise exception 'Forbidden';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reference',r.reference,'created_at',r.created_at,'source',r.source,'outlet_id',r.outlet_id,'customer_name',r.customer_name,'phone',r.phone,'email',r.email,'reservation_date',r.reservation_date,'reservation_time',r.reservation_time,'guests',r.guests,'special_requests',r.special_requests,'status',case when r.v2 and r.status='Pending' and r.pending_expires_at<=clock_timestamp() then 'Expired' else r.status end,'pending_expires_at',r.pending_expires_at,'needs_attention',r.needs_attention,'row_version',r.row_version,'archive_eligible',true) order by r.reservation_date desc,r.reservation_time),'[]') into result from public.reservations r where (m.role='admin' or r.outlet_id=m.outlet_id) and not exists(select 1 from booking_private.reservation_archives a where a.reservation_id=r.id);
 return result;
end $$;

-- Serialize with booking/edit/delete operations using the existing outlet -> row lock order.
do $$
declare o record;r record;decision timestamptz;
begin
 for o in select id from booking_private.outlets order by id loop
  perform booking_private.lock_outlet(o.id);decision:=clock_timestamp();
  for r in select * from public.reservations where v2 and outlet_id=o.id and status='Pending'
   and pending_expires_at>decision and scheduled_start_at>decision
   and pending_expires_at is distinct from scheduled_start_at
   and not exists(select 1 from booking_private.reservation_archives a where a.reservation_id=reservations.id)
   order by id for update loop
   update public.reservations set pending_expires_at=r.scheduled_start_at,row_version=row_version+1 where id=r.id;
   insert into booking_private.events(reservation_id,outlet_id,event,at,details)
   values(r.id,r.outlet_id,'PendingDeadlineChanged',decision,jsonb_build_object('previousExpiry',r.pending_expires_at,'expiry',r.scheduled_start_at,'previousVersion',r.row_version,'operation','arrival_expiry_migration'));
  end loop;
 end loop;
end $$;
commit;
