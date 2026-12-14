import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
const migration=readFileSync('supabase/migrations/202611250001_rejected_reconfirmation.sql','utf8');const admin='00000000-0000-4000-8000-000000000100',ss2='00000000-0000-4000-8000-000000000101',sunway='00000000-0000-4000-8000-000000000102';
async function setup(applyReason=true,applyLarge=true){const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);await db.exec(readFileSync('supabase/reservations.sql','utf8'));await db.exec(readFileSync('supabase/staff.sql','utf8').replace('create extension if not exists btree_gist with schema extensions;','').replace(/alter table public.reservation_slots add constraint no_overlapping_enabled_slots[\s\S]*?where \(enabled\);/,''));for(const file of ['202611120001_booking_v2.sql','202611130001_reservation_archive.sql'])await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 await db.exec(`insert into auth.users values('${admin}'),('${ss2}'),('${sunway}');insert into public.staff_members values('${admin}','admin',null,true),('${ss2}','outlet_staff','bibichik-ss2',true),('${sunway}','outlet_staff','bibichik-sunway-163',true);select set_config('request.jwt.claim.sub','${admin}',false);`);
 const before=(await db.query('select to_jsonb(o) row from booking_private.outlets o order by id')).rows;const originalTransition=(await db.query("select pg_get_functiondef('booking_private.transition(uuid,text,text,boolean)'::regprocedure) def")).rows[0].def;await db.exec(migration);assert.equal((await db.query("select pg_get_functiondef('booking_private.transition(uuid,text,text,boolean)'::regprocedure) def")).rows[0].def,originalTransition);assert.deepEqual((await db.query('select to_jsonb(o) row from booking_private.outlets o order by id')).rows,before);await db.exec('update booking_private.outlets set booking_enabled=true');if(applyReason)await db.exec(readFileSync('supabase/migrations/202611260001_rejection_reasons.sql','utf8'));if(applyLarge)await db.exec(readFileSync('supabase/migrations/202611270001_large_party_booking.sql','utf8'));await db.exec("create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz)");for(const [user,sid] of [[admin,'10000000-0000-4000-8000-000000000100'],[ss2,'10000000-0000-4000-8000-000000000101'],[sunway,'10000000-0000-4000-8000-000000000102']])await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid,user]);await db.exec(readFileSync('supabase/migrations/202612060001_staff_push.sql','utf8'));await db.exec(readFileSync('supabase/migrations/202612140001_staff_push_reminders.sql','utf8'));return db;}


const session=user=>user.replace(/^00000000/,'10000000');
async function actor(db,user){await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user,JSON.stringify({sub:user,session_id:session(user)})]);}
const subscription=n=>({endpoint:'https://web.push.apple.com/test-'+n,keys:{p256dh:'B'.repeat(87),auth:'a'.repeat(22)}});
async function enable(db){await db.exec("update staff_push_private.config set enabled=true,enabled_since=clock_timestamp()-interval '1 hour'");for(const [n,user] of [admin,ss2,sunway].entries()){await actor(db,user);await db.query("select public.staff_push_subscribe_v1($1,'en')",[JSON.stringify(subscription(n))]);}}
async function booking(db,n=1,outlet='bibichik-ss2'){await actor(db,admin);let d=new Date();d.setUTCDate(d.getUTCDate()+3);while(d.getUTCDay()===2)d.setUTCDate(d.getUTCDate()+1);const id=`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;await db.query('select public.booking_create_v2($1,$2)',[JSON.stringify({id,outletId:outlet,date:d.toISOString().slice(0,10),time:'19:00',guests:2,name:'Synthetic Push',phone:'0123456789',email:'',requests:'',consent:true}),String(n).padStart(64,'a')]);return id;}
const claim=async db=>(await db.query('select public.staff_push_claim_v1(5) jobs')).rows[0].jobs;

async function due(db,n=1,outlet='bibichik-ss2',minutes=29,status='Confirmed'){
 const id=await booking(db,n,outlet);
 await db.query("update public.reservations set status=$2,scheduled_start_at=clock_timestamp()+make_interval(mins=>$3),scheduled_end_at=clock_timestamp()+make_interval(mins=>$3)+interval '120 minutes',reservation_date=((clock_timestamp()+make_interval(mins=>$3)) at time zone 'Asia/Kuala_Lumpur')::date,reservation_time=((clock_timestamp()+make_interval(mins=>$3)) at time zone 'Asia/Kuala_Lumpur')::time where id=$1",[id,status,minutes]);
 return id;
}
const prepareReminder=async(db,job)=>(await db.query('select public.staff_push_reminder_prepare_v1($1,$2) job',[job.id,job.lease])).rows[0].job;
const finish=async(db,job,result='sent')=>db.query('select public.staff_push_reminder_finish_v1($1,$2,$3)',[job.id,job.lease,result]);
test('reminder migration remains off until compatible deployment and grants no client/private table access',async()=>{
 const db=await setup();try{
  await enable(db);await due(db);
  assert.equal((await db.query('select enabled from staff_push_private.reminder_config')).rows[0].enabled,false);
  assert.deepEqual(await claim(db),[]);
  for(const role of ['anon','authenticated'])for(const name of ['staff_push_reminder_claim_v1(integer)','staff_push_reminder_prepare_v1(uuid,uuid)','staff_push_reminder_finish_v1(uuid,uuid,text)'])assert.equal((await db.query("select has_function_privilege($1,$2,'execute') allowed",[role,'public.'+name])).rows[0].allowed,false);
  for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_table_privilege($1,'staff_push_private.reminders','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') allowed",[role])).rows[0].allowed,false);
 }finally{await db.close()}
});
test('30-minute reminders respect roles, names, acknowledgement independence and one delivery per user/arrival',async()=>{
 const db=await setup();try{
  await enable(db);await db.exec('update staff_push_private.reminder_config set enabled=true');
  const id=await due(db);await db.query("update staff_push_private.events set ack_at=clock_timestamp() where reservation_id=$1",[id]);
  const before=(await db.query('select to_jsonb(r) r from public.reservations r where id=$1',[id])).rows[0].r;
  const jobs=await claim(db);assert.equal(jobs.length,2);const targets=[];
  for(const job of jobs){assert.equal(job.channel,'reminder');const p=await prepareReminder(db,job);assert.equal(p.customerName,'Synthetic Push');assert.equal(p.reservationId,id);targets.push(p.subscription.endpoint);await finish(db,job);}
  assert.deepEqual(targets.sort(),[subscription(0).endpoint,subscription(1).endpoint]);assert.deepEqual(await claim(db),[]);
  assert.deepEqual((await db.query('select to_jsonb(r) r from public.reservations r where id=$1',[id])).rows[0].r,before);
 }finally{await db.close()}
});
test('reminders exclude >30 minutes, past arrival and nonconfirmed states; revalidate cancellation, rescheduling and logout before send',async()=>{
 const db=await setup();try{
  await enable(db);await db.exec('update staff_push_private.reminder_config set enabled=true');
  await due(db,1,'bibichik-ss2',31);await due(db,2,'bibichik-ss2',-1);await due(db,3,'bibichik-ss2',29,'Completed');
  await due(db,4,'bibichik-ss2',29,'Cancelled');await due(db,5,'bibichik-ss2',29,'Rejected');
  assert.deepEqual(await claim(db),[]);
  const id=await due(db,6,'bibichik-sunway-163');let jobs=await claim(db);assert.equal(jobs.length,2);
  await db.query("update public.reservations set status='Cancelled' where id=$1",[id]);
  for(const job of jobs){assert.equal(await prepareReminder(db,job),null);await finish(db,job,'drop');}
  const moved=await due(db,7);jobs=await claim(db);
  await db.query("update public.reservations set reservation_time=reservation_time+interval '1 hour',scheduled_start_at=scheduled_start_at+interval '1 hour',scheduled_end_at=scheduled_end_at+interval '1 hour' where id=$1",[moved]);
  for(const job of jobs){assert.equal(await prepareReminder(db,job),null);await finish(db,job,'drop');}
  const loggedOut=await due(db,8);jobs=await claim(db);assert.equal(jobs.length,2);
  await db.exec("update auth.sessions set not_after=clock_timestamp()-interval '1 second'");
  for(const job of jobs)assert.equal(await prepareReminder(db,job),null);
  assert.ok(loggedOut);
 }finally{await db.close()}
});
test('combined claims remain bounded, leases deduplicate workers and retries preserve reminder identity',async()=>{
 const db=await setup();try{
  await enable(db);await db.exec('update staff_push_private.reminder_config set enabled=true');
  for(let n=1;n<=4;n++)await due(db,n);
  const a=await claim(db),b=await claim(db);assert.equal(a.length,5);assert.equal(b.length,3);assert.equal(new Set([...a,...b].map(j=>j.id)).size,8);
  const original=await prepareReminder(db,a[0]);await finish(db,a[0],'retry');
  const retry=(await claim(db))[0];assert.equal(retry.id,a[0].id);assert.notEqual(retry.lease,a[0].lease);assert.equal(await prepareReminder(db,a[0]),null);assert.equal((await prepareReminder(db,retry)).eventId,original.eventId);
 }finally{await db.close()}
});
test('adding reminders preserves new-booking and escalation delivery behavior',async()=>{
 const db=await setup();try{
  await enable(db);await db.exec('update staff_push_private.reminder_config set enabled=true');
  await booking(db);const jobs=await claim(db);assert.equal(jobs.length,2);
  for(const job of jobs){assert.equal(job.channel,undefined);const p=(await db.query('select public.staff_push_prepare_v1($1,$2) job',[job.id,job.lease])).rows[0].job;assert.equal(p.kind,'new');await db.query("select public.staff_push_finish_v1($1,$2,'sent')",[job.id,job.lease]);}
  assert.deepEqual(await claim(db),[]);
 }finally{await db.close()}
});
test('archived bookings, inactive memberships and stale subscriptions cannot receive reminders',async()=>{
 const db=await setup();try{
  await enable(db);await db.exec('update staff_push_private.reminder_config set enabled=true');
  const id=await due(db);await db.query("insert into booking_private.reservation_archives(reservation_id,archived_by,archived_at,status_at_archive) values($1,$2,clock_timestamp(),'Completed')",[id,admin]);assert.deepEqual(await claim(db),[]);
  await due(db,2);const jobs=await claim(db);assert.equal(jobs.length,2);
  await db.exec('update public.staff_members set active=false');
  for(const job of jobs)assert.equal(await prepareReminder(db,job),null);
 }finally{await db.close()}
});
