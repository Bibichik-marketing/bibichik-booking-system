-- REVIEW ONLY. No Production execution, activation or scheduler creation authorized.
-- Additive; all notifications disabled until BOTH DB and server rollout gates are approved.
begin;
set local lock_timeout='5s';
do $$ begin if current_user<>'postgres' then raise exception 'Requires postgres';end if;end $$;
create schema staff_push_private authorization postgres;
revoke all on schema staff_push_private from public,anon,authenticated,service_role;
create table staff_push_private.config(id boolean primary key default true check(id),enabled boolean not null default false,enabled_since timestamptz);
insert into staff_push_private.config values(true,false,null);
create table staff_push_private.subscriptions(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,session_id uuid not null references auth.sessions(id) on delete cascade,endpoint text not null unique,keys jsonb not null,language text not null check(language in ('en','zh','ms')),updated_at timestamptz not null default clock_timestamp());
create index on staff_push_private.subscriptions(user_id,updated_at desc);
create table staff_push_private.events(id uuid primary key default gen_random_uuid(),reservation_id uuid unique references public.reservations(id) on delete cascade,outlet_id text,owner_user_id uuid references auth.users(id) on delete cascade,created_at timestamptz not null default clock_timestamp(),ack_at timestamptz,ack_by uuid references auth.users(id) on delete set null,check((reservation_id is not null and outlet_id is not null and owner_user_id is null) or(reservation_id is null and owner_user_id is not null)));
create index on staff_push_private.events(created_at) where ack_at is null;
create table staff_push_private.deliveries(id uuid primary key default gen_random_uuid(),event_id uuid not null references staff_push_private.events(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,subscription_id uuid references staff_push_private.subscriptions(id) on delete set null,kind text not null check(kind in ('new','escalation','test')),state text not null default 'pending' check(state in ('pending','leased','sent','dropped')),attempts integer not null default 0,lease uuid,lease_until timestamptz,unique(event_id,user_id,kind));
create index on staff_push_private.deliveries(state,lease_until);
create function staff_push_private.actor() returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();sid uuid:=nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id';
begin
 if actor is null or not exists(select 1 from public.staff_members where user_id=actor and active) or not exists(select 1 from auth.sessions where id=sid and user_id=actor and (not_after is null or not_after>clock_timestamp())) then raise exception 'Forbidden';end if;
 return actor;
end $$;
create function staff_push_private.capture() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.v2 and new.status='Pending' and new.source in ('Online','Phone') and exists(select 1 from staff_push_private.config where enabled and enabled_since is not null and new.created_at>=enabled_since) then
 insert into staff_push_private.events(reservation_id,outlet_id,created_at) values(new.id,new.outlet_id,clock_timestamp()) on conflict(reservation_id) do nothing;
 end if;return new;
end $$;
create trigger staff_push_pending_insert after insert on public.reservations for each row execute function staff_push_private.capture();
create function public.staff_push_state_v1() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=staff_push_private.actor();
begin return jsonb_build_object('subscribed',exists(select 1 from staff_push_private.subscriptions where user_id=actor and session_id=(current_setting('request.jwt.claims',true)::jsonb->>'session_id')::uuid),'enabled',coalesce((select enabled and enabled_since is not null from staff_push_private.config),false),'acknowledgedIds',coalesce((select jsonb_agg(e.reservation_id) from staff_push_private.events e join public.reservations r on r.id=e.reservation_id and r.status='Pending' and r.pending_expires_at>clock_timestamp() join public.staff_members m on m.user_id=actor and m.active where e.ack_at is not null and (m.role='admin' or m.outlet_id=e.outlet_id)),'[]'::jsonb));end $$;
create function public.staff_push_subscribe_v1(subscription jsonb,language text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=staff_push_private.actor();sid uuid:=(current_setting('request.jwt.claims',true)::jsonb->>'session_id')::uuid;ep text:=subscription->>'endpoint';
begin
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null) then raise exception 'Push disabled';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('staff-push-sub:'||actor::text,0));
 if pg_catalog.pg_column_size(subscription)>4096 or subscription-'endpoint'-'keys'<>'{}'::jsonb or (subscription->'keys')-'p256dh'-'auth'<>'{}'::jsonb then raise exception 'Invalid subscription';end if;
 if language not in ('en','zh','ms') or length(ep)>2048 or ep !~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|web[.]push[.]apple[.]com)/[^[:space:]]+$' or coalesce(subscription->'keys'->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(subscription->'keys'->>'auth','') !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Invalid subscription';end if;
 if exists(select 1 from staff_push_private.subscriptions where endpoint=ep and user_id<>actor) then raise exception 'Subscription belongs to another account';end if;
 if (select count(*) from staff_push_private.subscriptions where user_id=actor and endpoint<>ep)>=5 then raise exception 'Device limit';end if;
 insert into staff_push_private.subscriptions(user_id,session_id,endpoint,keys,language) values(actor,sid,ep,subscription->'keys',language) on conflict(endpoint) do update set session_id=excluded.session_id,keys=excluded.keys,language=excluded.language,updated_at=clock_timestamp() where staff_push_private.subscriptions.user_id=actor;
 if not found then raise exception 'Forbidden';end if;
end $$;
create function public.staff_push_unsubscribe_v1(endpoint text) returns void language plpgsql security definer set search_path='' as $$
begin delete from staff_push_private.subscriptions s where s.endpoint=staff_push_unsubscribe_v1.endpoint and user_id=auth.uid();end $$;
create function public.staff_push_logout_v1() returns void language plpgsql security definer set search_path='' as $$
begin delete from staff_push_private.subscriptions where user_id=auth.uid() and session_id=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')::uuid;end $$;
create function public.staff_push_ack_v1(booking_ids uuid[]) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=staff_push_private.actor();eid uuid;outlet text;rid uuid;
begin
 if coalesce(cardinality(booking_ids),0) not between 1 and 100 then raise exception 'Invalid acknowledgement';end if;
 -- Authorize the complete request before touching any event. Never change booking status.
 for rid in select distinct unnest(booking_ids) loop select outlet_id into outlet from public.reservations where id=rid;if outlet is null then raise exception 'Forbidden';end if;perform booking_private.staff(outlet);end loop;
 for rid in select distinct unnest(booking_ids) loop
 update staff_push_private.events set ack_at=clock_timestamp(),ack_by=actor where reservation_id=rid and ack_at is null returning id into eid;
 if found then insert into booking_private.events(reservation_id,outlet_id,event,actor,details) select r.id,r.outlet_id,'Notification acknowledged',actor,'{}'::jsonb from public.reservations r where r.id=rid;end if;
 end loop;
end $$;
create function public.staff_push_test_v1(endpoint text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=staff_push_private.actor();sub uuid;eid uuid;
begin
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null) then raise exception 'Push disabled';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('staff-push-test:'||actor::text,0));
 if exists(select 1 from staff_push_private.events where owner_user_id=actor and created_at>clock_timestamp()-interval '1 minute') then raise exception 'Test rate limit';end if;
 select id into sub from staff_push_private.subscriptions s where s.endpoint=staff_push_test_v1.endpoint and user_id=actor and session_id=(current_setting('request.jwt.claims',true)::jsonb->>'session_id')::uuid;
 if sub is null then raise exception 'Forbidden';end if;
 insert into staff_push_private.events(owner_user_id) values(actor) returning id into eid;
 insert into staff_push_private.deliveries(event_id,user_id,subscription_id,kind) values(eid,actor,sub,'test');
end $$;
-- Called only by the external delivery worker. One chosen device per user/event/kind.
create function public.staff_push_claim_v1(batch_size integer default 5) returns jsonb language plpgsql security definer set search_path='' as $$
declare jobs jsonb;
begin
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null) then return '[]';end if;
 delete from staff_push_private.events where created_at<clock_timestamp()-interval '7 days';
 insert into staff_push_private.deliveries(event_id,user_id,kind)
 select distinct e.id,m.user_id,k.kind from staff_push_private.events e join public.reservations r on r.id=e.reservation_id join public.staff_members m on m.active and (m.role='admin' or m.outlet_id=e.outlet_id)
 cross join(values('new'),('escalation')) k(kind) where r.status='Pending' and r.pending_expires_at>clock_timestamp() and e.ack_at is null and e.created_at>=(select enabled_since from staff_push_private.config) and not exists(select 1 from booking_private.reservation_archives where reservation_id=r.id)
 and (k.kind='new' or (m.role='admin' and e.created_at<=clock_timestamp()-interval '2 minutes'))
 and exists(select 1 from staff_push_private.subscriptions s join auth.sessions a on a.id=s.session_id and a.user_id=s.user_id and (a.not_after is null or a.not_after>clock_timestamp()) where s.user_id=m.user_id)
 on conflict(event_id,user_id,kind) do nothing;
 with picked as(select d.id from staff_push_private.deliveries d join staff_push_private.events e on e.id=d.event_id where e.ack_at is null and e.created_at>=(select enabled_since from staff_push_private.config) and (d.state='pending' or(d.state='leased' and d.lease_until<clock_timestamp())) and d.attempts<3 order by e.created_at limit greatest(1,least(batch_size,5)) for update of d skip locked),leased as(update staff_push_private.deliveries d set state='leased',attempts=attempts+1,lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '60 seconds' from picked where d.id=picked.id returning d.id,d.lease)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease)),'[]') into jobs from leased;return jobs;
end $$;
create function public.staff_push_prepare_v1(delivery_id uuid,lease_token uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare d staff_push_private.deliveries%rowtype;e staff_push_private.events%rowtype;s staff_push_private.subscriptions%rowtype;
begin
 select * into d from staff_push_private.deliveries where id=delivery_id and lease=lease_token and state='leased' and lease_until>clock_timestamp();if not found then return null;end if;
 select * into e from staff_push_private.events where id=d.event_id;
 if not exists(select 1 from staff_push_private.config where enabled and enabled_since is not null and e.created_at>=enabled_since) or e.ack_at is not null then return null;end if;
 if not exists(select 1 from public.staff_members m where m.user_id=d.user_id and m.active and (e.owner_user_id=m.user_id or ((m.role='admin' or m.outlet_id=e.outlet_id) and (d.kind<>'escalation' or m.role='admin')))) then return null;end if;
 if e.reservation_id is not null and not exists(select 1 from public.reservations r where r.id=e.reservation_id and r.status='Pending' and r.pending_expires_at>clock_timestamp() and not exists(select 1 from booking_private.reservation_archives where reservation_id=r.id)) then return null;end if;
 select sub.* into s from staff_push_private.subscriptions sub join auth.sessions a on a.id=sub.session_id and a.user_id=sub.user_id and (a.not_after is null or a.not_after>clock_timestamp()) where sub.user_id=d.user_id and(d.subscription_id is null or sub.id=d.subscription_id) order by sub.updated_at desc,sub.id limit 1;
 if not found then return null;end if;
 update staff_push_private.deliveries set subscription_id=s.id where id=d.id;
 return jsonb_build_object('deliveryId',d.id,'eventId',e.id,'reservationId',e.reservation_id,'kind',d.kind,'language',s.language,'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys));
end $$;
create function public.staff_push_finish_v1(delivery_id uuid,lease_token uuid,result text) returns void language plpgsql security definer set search_path='' as $$
declare sub uuid;
begin
 if result not in ('sent','retry','gone','drop') then raise exception 'Invalid result';end if;
 update staff_push_private.deliveries set state=case when result='sent' then 'sent' when result in ('retry','gone') and attempts<3 then 'pending' else 'dropped' end,lease_until=null where id=delivery_id and lease=lease_token and state='leased' returning subscription_id into sub;
 if found and result='gone' then delete from staff_push_private.subscriptions where id=sub;end if;
end $$;
alter table staff_push_private.config enable row level security;
alter table staff_push_private.subscriptions enable row level security;
alter table staff_push_private.events enable row level security;
alter table staff_push_private.deliveries enable row level security;
revoke all on all tables in schema staff_push_private from public,anon,authenticated,service_role;
revoke all on all functions in schema staff_push_private from public,anon,authenticated,service_role;
revoke all on function public.staff_push_state_v1(),public.staff_push_subscribe_v1(jsonb,text),public.staff_push_unsubscribe_v1(text),public.staff_push_logout_v1(),public.staff_push_ack_v1(uuid[]),public.staff_push_test_v1(text),public.staff_push_claim_v1(integer),public.staff_push_prepare_v1(uuid,uuid),public.staff_push_finish_v1(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.staff_push_state_v1(),public.staff_push_subscribe_v1(jsonb,text),public.staff_push_unsubscribe_v1(text),public.staff_push_logout_v1(),public.staff_push_ack_v1(uuid[]),public.staff_push_test_v1(text) to authenticated;
grant execute on function public.staff_push_claim_v1(integer),public.staff_push_prepare_v1(uuid,uuid),public.staff_push_finish_v1(uuid,uuid,text) to service_role;
-- Every newly created object is owned by the guarded postgres creator. No default ACL changes.
commit;
