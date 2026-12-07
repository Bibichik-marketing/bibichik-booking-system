import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
const migration=readFileSync('supabase/migrations/202612070001_arrival_expiry_admin_delete.sql','utf8');
const admin='00000000-0000-4000-8000-000000000101',staff='00000000-0000-4000-8000-000000000102';
async function setup(apply=true){
 const db=new PGlite({extensions:{btree_gist}});
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 for(const p of ['supabase/reservations.sql','supabase/staff.sql',...['202611120001_booking_v2.sql','202611130001_reservation_archive.sql','202611250001_rejected_reconfirmation.sql','202611260001_rejection_reasons.sql','202611270001_large_party_booking.sql'].map(n=>'supabase/migrations/'+n)])await db.exec(readFileSync(p,'utf8'));
 await db.exec(`insert into auth.users values('${admin}'),('${staff}');insert into public.staff_members values('${admin}','admin',null,true),('${staff}','outlet_staff','bibichik-ss2',true);update booking_private.outlets set booking_enabled=true;select set_config('request.jwt.claim.sub','${admin}',false);`);
 if(apply)await db.exec(migration);return db;
}
function payload(outlet='bibichik-ss2'){
 const d=new Date();d.setUTCDate(d.getUTCDate()+3);while(d.getUTCDay()===2)d.setUTCDate(d.getUTCDate()+1);
 return {id:randomUUID(),outletId:outlet,date:d.toISOString().slice(0,10),time:'19:00',guests:10,name:'Synthetic arrival test',phone:'0123456789',requests:'',consent:true};
}
async function create(db,p=payload()){
 await db.query('select public.booking_create_v2($1,$2)',[JSON.stringify(p),p.id.replaceAll('-','').repeat(2)]);
 return row(db,p.id);
}
const row=async(db,id)=>(await db.query('select * from public.reservations where id=$1',[id])).rows[0];
const del=(db,r)=>db.query('select public.staff_archive_reservation_v2($1,$2,$3)',[r.id,r.row_version,r.reference]);
test('new Pending expiry is the Malaysia arrival instant, survives old review cutoff, and expires exactly at arrival',async()=>{const db=await setup();try{
 for(const outlet of ['bibichik-ss2','bibichik-sunway-163']){
  const p=payload(outlet);const r=await create(db,p);
  assert.equal(+r.pending_expires_at,+r.scheduled_start_at);assert.equal(new Date(r.pending_expires_at).toISOString(),p.date+'T11:00:00.000Z');
  await db.query('select booking_private.expire($1,$2)',[outlet,new Date(+r.scheduled_start_at-1)]);assert.equal((await row(db,r.id)).status,'Pending');
  await db.query('select booking_private.expire($1,$2)',[outlet,r.scheduled_start_at]);const expired=await row(db,r.id);assert.equal(expired.status,'Expired');assert.equal(+expired.released_at,+r.scheduled_start_at);
 }
}finally{await db.close()}});
test('rescheduling Pending uses new arrival, while Confirmed never auto-expires and its deadlines are unchanged',async()=>{const db=await setup();try{
 const p=payload();let r=await create(db,p);
 await db.query('select public.staff_edit_v2($1,$2,$3)',[r.id,r.row_version,JSON.stringify({time:'19:30'})]);r=await row(db,r.id);assert.equal(+r.pending_expires_at,+r.scheduled_start_at);assert.equal(new Date(r.pending_expires_at).toISOString(),p.date+'T11:30:00.000Z');
 await db.query('select public.staff_edit_v2($1,$2,$3)',[r.id,r.row_version,JSON.stringify({guests:9})]);r=await row(db,r.id);assert.equal(+r.pending_expires_at,+r.scheduled_start_at);
 await db.query("update public.reservations set status='Confirmed' where id=$1",[r.id]);await db.query('select booking_private.expire($1,$2)',[r.outlet_id,new Date(+r.scheduled_end_at+1)]);assert.equal((await row(db,r.id)).status,'Confirmed');
}finally{await db.close()}});
test('backfill changes only unexpired future Pending, preserves tokens/settings/statuses, increments version and audits once; reruns fail closed',async()=>{const db=await setup(false);try{
 const live=await create(db);const past=await create(db,payload('bibichik-sunway-163'));
 await db.query("update public.reservations set pending_expires_at=clock_timestamp()-interval '1 minute' where id=$1",[past.id]);
 const confirmedPayload=payload();confirmedPayload.time='20:00';const confirmed=await create(db,confirmedPayload);await db.query("update public.reservations set status='Confirmed' where id=$1",[confirmed.id]);
 const expiredBefore=await row(db,past.id),confirmedBefore=await row(db,confirmed.id);
 const snapshot=async()=>(await db.query('select to_jsonb(o) o from booking_private.outlets o order by id')).rows;
 const settings=await snapshot();const tokens=(await db.query('select * from booking_private.status_tokens order by reservation_id')).rows;
 await db.exec(migration);const updated=await row(db,live.id);assert.equal(+updated.pending_expires_at,+updated.scheduled_start_at);assert.equal(updated.row_version,live.row_version+1);
 assert.deepEqual(await row(db,past.id),expiredBefore);assert.deepEqual(await row(db,confirmed.id),confirmedBefore);assert.deepEqual(await snapshot(),settings);assert.deepEqual((await db.query('select * from booking_private.status_tokens order by reservation_id')).rows,tokens);
 assert.equal((await db.query("select count(*)::int n from booking_private.events where event='PendingDeadlineChanged'")).rows[0].n,1);
 await assert.rejects(db.exec(migration),/Unreviewed dependency/);await db.exec('rollback');
}finally{await db.close()}});
test('Admin can delete every supported status; active reservations cancel and release capacity, terminal rows and audit history are retained',async()=>{const db=await setup();try{
 for(const status of ['Pending','Confirmed','Seated','Completed','Cancelled','Declined','Rejected','Expired','No-show']){
  const p=payload();p.time=status==='Pending'?'19:00':'20:00';let r=await create(db,p);
  await db.query('update public.reservations set status=$2 where id=$1',[r.id,status]);r=await row(db,r.id);
  await del(db,r);const after=await row(db,r.id);const active=['Pending','Confirmed','Seated'].includes(status);
  assert.equal(after.status,active?'Cancelled':status);assert.equal(after.customer_name,r.customer_name);assert.equal(after.guests,r.guests);
  if(active){assert.ok(after.released_at);assert.equal(after.row_version,r.row_version+1);}else assert.deepEqual(after,r);
  assert.equal((await db.query('select count(*)::int n from booking_private.reservation_archives where reservation_id=$1',[r.id])).rows[0].n,1);
  assert.equal((await db.query('select revoked_at is not null ok from booking_private.status_tokens where reservation_id=$1',[r.id])).rows[0].ok,true);
  const visible=(await db.query('select public.staff_reservations() r')).rows[0].r;assert.ok(!visible.some(b=>b.id===r.id));await assert.rejects(del(db,after),/Already archived/);
  // Remove only synthetic retained commitment in this isolated test fixture before the next case.
  await db.query('update public.reservations set released_at=clock_timestamp() where id=$1',[r.id]);
 }
 assert.equal((await db.query('select count(*)::int n from public.reservations')).rows[0].n,9);
 const r=await create(db);await db.query("update public.reservations set pending_expires_at=clock_timestamp()-interval '1 minute' where id=$1",[r.id]);await del(db,r);assert.equal((await row(db,r.id)).status,'Expired');
}finally{await db.close()}});
test('active deletion frees the actual quota and ordinary Staff/anonymous/service roles remain unable to delete',async()=>{const db=await setup();try{
 const p=payload();p.guests=35;const r=await create(db,p);
 const capacity=async()=>(await db.query('select booking_private.capacity($1,$2,1,clock_timestamp()) ok',[r.outlet_id,r.scheduled_start_at])).rows[0].ok;
 assert.equal(await capacity(),false);
 for(const role of ['anon','service_role']){await db.exec('set role '+role);await assert.rejects(del(db,r),/permission denied/);await db.exec('reset role');}
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[staff]);await db.exec('set role authenticated');await assert.rejects(del(db,r),/Forbidden/);await db.exec('reset role');
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);await assert.rejects(del(db,{...r,row_version:r.row_version+1}),/Booking changed/);await assert.rejects(del(db,{...r,reference:'WRONG'}),/Booking changed/);
 await db.exec('set role authenticated');await del(db,r);await db.exec('reset role');assert.equal(await capacity(),true);
}finally{await db.close()}});
test('audit failure atomically rolls back cancellation, released capacity, token revocation and archive',async()=>{const db=await setup();try{
 const r=await create(db);await db.exec(`create function public.reject_delete_audit() returns trigger language plpgsql as $$ begin if new.event='Archived' then raise exception 'Synthetic archive audit failure';end if;return new;end $$;create trigger reject_delete_audit before insert on booking_private.events for each row execute function public.reject_delete_audit();`);
 await assert.rejects(del(db,r),/Synthetic archive audit failure/);assert.deepEqual(await row(db,r.id),r);assert.equal((await db.query('select count(*)::int n from booking_private.reservation_archives')).rows[0].n,0);assert.equal((await db.query('select revoked_at from booking_private.status_tokens where reservation_id=$1',[r.id])).rows[0].revoked_at,null);assert.equal((await db.query("select count(*)::int n from booking_private.events where event='Cancelled'")).rows[0].n,0);
}finally{await db.close()}});
