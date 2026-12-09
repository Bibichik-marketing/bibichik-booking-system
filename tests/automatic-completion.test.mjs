import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
async function setup(){
 const db=new PGlite({extensions:{btree_gist}});
 await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
 for(const file of ['supabase/reservations.sql','supabase/staff.sql','supabase/migrations/202611120001_booking_v2.sql','supabase/migrations/202611130001_reservation_archive.sql','supabase/migrations/202612090001_automatic_completion.sql'])await db.exec(readFileSync(file,'utf8'));
 const slot=randomUUID();
 await db.query("insert into public.reservation_slots(id,outlet_id,starts_at,ends_at,period,capacity) values($1,'bibichik-ss2','2030-01-01 10:00+08','2030-01-01 22:00+08','Lunch',35)",[slot]);
 return {db,slot};
}
async function add(db,slot,status,time='23:30',v2=true){
 const id=randomUUID();
 await db.query("insert into public.reservations(id,slot_id,outlet_id,customer_name,phone,reservation_date,reservation_time,guests,request_payload,status,v2,scheduled_start_at,scheduled_end_at,pending_expires_at) values($1,$2,'bibichik-ss2','Synthetic','0123456789','2030-01-01',$3::text::time,2,'{}',$4,$5,('2030-01-01 '||$3)::timestamp at time zone 'Asia/Kuala_Lumpur',(('2030-01-01 '||$3)::timestamp at time zone 'Asia/Kuala_Lumpur')+interval '2 hours','2030-01-03')",[id,slot,time,status,v2]);
 return id;
}
test('automatic completion respects Malaysia midnight and exact two-hour boundary, preserves other states/capacity and is idempotent',async()=>{
 const {db,slot}=await setup();
 try{
  const confirmed=await add(db,slot,'Confirmed'),seated=await add(db,slot,'Seated','23:30',false);
  const others=[];
  for(const status of ['Pending','Cancelled','Rejected','Expired','No-show','Completed','Declined'])others.push([await add(db,slot,status),status]);
  const later=await add(db,slot,'Confirmed','23:31');
  assert.equal((await db.query("select booking_private.complete_due_reservations('2030-01-02 01:29:59.999+08') n")).rows[0].n,0);
  const before=(await db.query('select * from public.reservations where id=$1',[confirmed])).rows[0];
  assert.equal((await db.query("select booking_private.complete_due_reservations('2030-01-02 01:30+08') n")).rows[0].n,2);
  const after=(await db.query('select * from public.reservations where id=$1',[confirmed])).rows[0];
  assert.equal(after.status,'Completed');assert.equal(Number(after.row_version),Number(before.row_version)+1);
  for(const key of Object.keys(before).filter(k=>!['status','row_version','updated_at'].includes(k)))assert.deepEqual(after[key],before[key],key);
  for(const [id,status] of [...others,[later,'Confirmed'],[seated,'Completed']])assert.equal((await db.query('select status from public.reservations where id=$1',[id])).rows[0].status,status);
  assert.equal((await db.query("select booking_private.complete_due_reservations('2030-01-02 01:30+08') n")).rows[0].n,0);
  const audit=(await db.query("select event,actor,details from booking_private.events where reservation_id=$1",[confirmed])).rows;
  assert.equal(audit.length,1);assert.equal(audit[0].actor,null);assert.equal(audit[0].event,'Completed');assert.equal(audit[0].details.operation,'automatic_completion');
  assert.equal((await db.query("select booking_private.complete_due_reservations('2030-01-02 01:31+08') n")).rows[0].n,1);
 }finally{await db.close()}
});
test('archived bookings are untouched and public/client/service roles cannot execute the completion worker',async()=>{
 const {db,slot}=await setup();
 try{
  const id=await add(db,slot,'Confirmed'),actor=randomUUID();
  await db.query('insert into auth.users values($1)',[actor]);
  await db.query("insert into booking_private.reservation_archives(reservation_id,archived_by,archived_at,status_at_archive) values($1,$2,clock_timestamp(),'Completed')",[id,actor]);
  assert.equal((await db.query("select booking_private.complete_due_reservations('2030-01-03 00:00+08') n")).rows[0].n,0);
  assert.equal((await db.query('select status from public.reservations where id=$1',[id])).rows[0].status,'Confirmed');
  for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_function_privilege($1,'booking_private.complete_due_reservations(timestamptz)','execute') allowed",[role])).rows[0].allowed,false);
 }finally{await db.close()}
});
