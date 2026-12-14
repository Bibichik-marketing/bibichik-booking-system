-- Additive reminder queue; enable only after the compatible delivery worker is published.
begin;
set local lock_timeout='5s';
do $$ begin if current_user<>'postgres' then raise exception 'Requires postgres';end if;end $$;
create table staff_push_private.reminder_config(id boolean primary key default true check(id),enabled boolean not null default false);
insert into staff_push_private.reminder_config values(true,false);
create table staff_push_private.reminders(
 id uuid primary key default gen_random_uuid(),reservation_id uuid not null references public.reservations(id) on delete cascade,
 arrival_at timestamptz not null,user_id uuid not null references auth.users(id) on delete cascade,
 subscription_id uuid references staff_push_private.subscriptions(id) on delete set null,
 state text not null default 'pending' check(state in ('pending','leased','sent','dropped')),
 attempts integer not null default 0,lease uuid,lease_until timestamptz,
 unique(reservation_id,arrival_at,user_id)
);
create index on staff_push_private.reminders(state,lease_until);
alter table staff_push_private.reminder_config enable row level security;
alter table staff_push_private.reminders enable row level security;
revoke all on staff_push_private.reminder_config,staff_push_private.reminders from public,anon,authenticated,service_role;

create function public.staff_push_reminder_claim_v1(batch_size integer default 5) returns jsonb language plpgsql security definer set search_path='' as $$
declare jobs jsonb;decision timestamptz:=clock_timestamp();
begin
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null)
 or not exists(select 1 from staff_push_private.reminder_config where enabled) then return '[]';end if;
 -- Acknowledging the new-booking alert never suppresses an arrival reminder.
 insert into staff_push_private.reminders(reservation_id,arrival_at,user_id)
 select r.id,(r.reservation_date+r.reservation_time) at time zone 'Asia/Kuala_Lumpur',m.user_id
 from public.reservations r join public.staff_members m on m.active and (m.role='admin' or m.outlet_id=r.outlet_id)
 where r.status='Confirmed'
 and ((r.reservation_date+r.reservation_time) at time zone 'Asia/Kuala_Lumpur')>decision
 and ((r.reservation_date+r.reservation_time) at time zone 'Asia/Kuala_Lumpur')<=decision+interval '30 minutes'
 and not exists(select 1 from booking_private.reservation_archives a where a.reservation_id=r.id)
 and exists(select 1 from staff_push_private.subscriptions s join auth.sessions a on a.id=s.session_id and a.user_id=s.user_id and (a.not_after is null or a.not_after>decision) where s.user_id=m.user_id)
 on conflict(reservation_id,arrival_at,user_id) do nothing;
 with picked as(
 select d.id from staff_push_private.reminders d join public.reservations r on r.id=d.reservation_id
 where d.arrival_at>decision and d.arrival_at<=decision+interval '30 minutes'
 and r.status='Confirmed' and d.arrival_at=((r.reservation_date+r.reservation_time) at time zone 'Asia/Kuala_Lumpur')
 and not exists(select 1 from booking_private.reservation_archives a where a.reservation_id=r.id)
 and (d.state='pending' or(d.state='leased' and d.lease_until<decision)) and d.attempts<3
 order by d.arrival_at,d.id limit greatest(0,least(coalesce(batch_size,5),5)) for update of d skip locked
 ),leased as(update staff_push_private.reminders d set state='leased',attempts=attempts+1,lease=gen_random_uuid(),lease_until=decision+interval '60 seconds' from picked where d.id=picked.id returning d.id,d.lease)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease,'channel','reminder')),'[]') into jobs from leased;
 return jobs;
end $$;
create function public.staff_push_reminder_prepare_v1(delivery_id uuid,lease_token uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare d staff_push_private.reminders%rowtype;r public.reservations%rowtype;s staff_push_private.subscriptions%rowtype;decision timestamptz:=clock_timestamp();
begin
 select * into d from staff_push_private.reminders where id=delivery_id and lease=lease_token and state='leased' and lease_until>decision;if not found then return null;end if;
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null)
 or not exists(select 1 from staff_push_private.reminder_config where enabled) then return null;end if;
 select * into r from public.reservations where id=d.reservation_id;
 if not found or r.status<>'Confirmed' or d.arrival_at<=decision or d.arrival_at>decision+interval '30 minutes'
 or d.arrival_at is distinct from ((r.reservation_date+r.reservation_time) at time zone 'Asia/Kuala_Lumpur')
 or exists(select 1 from booking_private.reservation_archives a where a.reservation_id=r.id) then return null;end if;
 if not exists(select 1 from public.staff_members m where m.user_id=d.user_id and m.active and (m.role='admin' or m.outlet_id=r.outlet_id)) then return null;end if;
 select sub.* into s from staff_push_private.subscriptions sub join auth.sessions a on a.id=sub.session_id and a.user_id=sub.user_id and (a.not_after is null or a.not_after>decision)
 where sub.user_id=d.user_id order by sub.updated_at desc,sub.id limit 1;if not found then return null;end if;
 update staff_push_private.reminders set subscription_id=s.id where id=d.id;
 return jsonb_build_object('eventId',d.id,'reservationId',r.id,'kind','reminder','customerName',r.customer_name,'language',s.language,'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys));
end $$;
create function public.staff_push_reminder_finish_v1(delivery_id uuid,lease_token uuid,result text) returns void language plpgsql security definer set search_path='' as $$
declare sub uuid;
begin
 if result not in ('sent','retry','gone','drop') then raise exception 'Invalid result';end if;
 update staff_push_private.reminders set state=case when result='sent' then 'sent' when result in ('retry','gone') and attempts<3 then 'pending' else 'dropped' end,lease_until=null
 where id=delivery_id and lease=lease_token and state='leased' returning subscription_id into sub;
 if found and result='gone' then delete from staff_push_private.subscriptions where id=sub;end if;
end $$;
revoke all on function public.staff_push_reminder_claim_v1(integer),public.staff_push_reminder_prepare_v1(uuid,uuid),public.staff_push_reminder_finish_v1(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.staff_push_reminder_claim_v1(integer),public.staff_push_reminder_prepare_v1(uuid,uuid),public.staff_push_reminder_finish_v1(uuid,uuid,text) to service_role;
create or replace function public.staff_push_claim_v1(batch_size integer default 5) returns jsonb language plpgsql security definer set search_path='' as $$
declare jobs jsonb;reminder_jobs jsonb;
begin
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null) then return '[]';end if;
 reminder_jobs:=public.staff_push_reminder_claim_v1(greatest(1,least(coalesce(batch_size,5),5)));
 delete from staff_push_private.events where created_at<clock_timestamp()-interval '7 days';
 insert into staff_push_private.deliveries(event_id,user_id,kind)
 select distinct e.id,m.user_id,k.kind from staff_push_private.events e join public.reservations r on r.id=e.reservation_id join public.staff_members m on m.active and (m.role='admin' or m.outlet_id=e.outlet_id)
 cross join(values('new'),('escalation')) k(kind) where r.status='Pending' and r.pending_expires_at>clock_timestamp() and e.ack_at is null and e.created_at>=(select enabled_since from staff_push_private.config) and not exists(select 1 from booking_private.reservation_archives where reservation_id=r.id)
 and (k.kind='new' or (m.role='admin' and e.created_at<=clock_timestamp()-interval '2 minutes'))
 and exists(select 1 from staff_push_private.subscriptions s join auth.sessions a on a.id=s.session_id and a.user_id=s.user_id and (a.not_after is null or a.not_after>clock_timestamp()) where s.user_id=m.user_id)
 on conflict(event_id,user_id,kind) do nothing;
 with picked as(select d.id from staff_push_private.deliveries d join staff_push_private.events e on e.id=d.event_id where e.ack_at is null and e.created_at>=(select enabled_since from staff_push_private.config) and (d.state='pending' or(d.state='leased' and d.lease_until<clock_timestamp())) and d.attempts<3 order by e.created_at limit greatest(0,greatest(1,least(coalesce(batch_size,5),5))-jsonb_array_length(reminder_jobs)) for update of d skip locked),leased as(update staff_push_private.deliveries d set state='leased',attempts=attempts+1,lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '60 seconds' from picked where d.id=picked.id returning d.id,d.lease)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease)),'[]') into jobs from leased;return reminder_jobs||jobs;
end $$;

commit;
