import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const uri=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const compile=path=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const summaryUrl=uri(compile('lib/staff-summary.ts'));
const {staffSummary}=await import(summaryUrl);
const imports={'@/lib/staff-summary':summaryUrl,'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'lucide-react':import.meta.resolve('lucide-react')};
const {default:Summary}=await import(uri(compile('components/reservation/StaffSummary.tsx').replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(imports[name]??name))));
const {translateStaff}=await import(uri(compile('lib/staff-copy.ts')));
const now=new Date('2026-12-06T16:00:00Z'); // Dec 7 midnight in Malaysia, still Dec 6 UTC.
const row=(status,date='2026-12-07',guests=2,extra={})=>({status,reservation_date:date,guests,...extra});
const rows=[row('Confirmed'),row('Confirmed','2026-12-06',9),row('Confirmed','2026-12-08',8),row('Cancelled',undefined,12),row('Pending',undefined,3,{pending_expires_at:'2026-12-06T17:00:00Z'}),row('Pending',undefined,4,{pending_expires_at:now.toISOString()}),row('Expired'),row('Rejected'),row('Completed')];
test("Today counts only today's Confirmed and excludes Cancelled bookings and guests",()=>{
 const totals=staffSummary(rows,"Today's reservations",now);
 assert.equal(totals.confirmed,1);assert.equal(totals.bookings,6);assert.equal(totals.guests,15);
 assert.deepEqual(staffSummary([row('Cancelled',undefined,40)],"Today's reservations",now),{pendingReservations:0,completedReservations:0,upcoming:0,totalGuestsToday:0,bookings:0,guests:0,pending:0,arrivedGuests:0,confirmed:0});
});
test('Malaysia midnight rolls the daily statistics without using the browser timezone or a fixed module date',()=>{
 assert.equal(staffSummary(rows,"Today's reservations",new Date('2026-12-06T15:59:59Z')).confirmed,1);
 assert.equal(staffSummary([row('Confirmed')],"Today's reservations",new Date('2026-12-06T15:59:59Z')).confirmed,0);
 assert.equal(staffSummary([row('Confirmed')],"Today's reservations",now).confirmed,1);
});
test('Awaiting Approval counts active Pending across authorized dates, excluding deadlines at or before now',()=>{
 const pending=[...rows,row('Pending','2026-12-08',2,{pending_expires_at:'2026-12-06T18:00:00Z'}),row('Pending','2026-12-06',2,{pending_expires_at:'2026-12-06T15:00:00Z'}),row('Pending',undefined,2,{pending_expires_at:'invalid'})];
 assert.equal(staffSummary(pending,'Pending approvals',now).pending,2);
 assert.equal(staffSummary([row('Pending')],'Pending approvals',now).pending,1,'Legacy/demo Pending without a deadline remains compatible');
});
test('Overview retains cancelled history and all-date Confirmed; statistics never mutate source records',()=>{
 const original=JSON.stringify(rows);const totals=staffSummary(rows,'Overview',now);
 assert.equal(totals.confirmed,3);assert.equal(totals.bookings,7);assert.equal(JSON.stringify(rows),original);
 assert.ok(rows.some(r=>r.status==='Cancelled'));
});
for(const language of ['en','zh','ms'])test('Pending Approval renders exactly one translated summary card: '+language,()=>{
 const html=renderToStaticMarkup(createElement(Summary,{rows,view:'Pending approvals',now,t:key=>translateStaff(language,key)}));
 assert.equal((html.match(/<article/g)||[]).length,1);assert.ok(html.includes(translateStaff(language,'Awaiting approval')));assert.ok(html.includes('01</strong>'));assert.ok(html.includes('staff-stats-single'));
 const daily=renderToStaticMarkup(createElement(Summary,{rows,view:"Today's reservations",now,t:key=>translateStaff(language,key)}));assert.equal((daily.match(/<article/g)||[]).length,4);
});
test('empty summaries are zero and single-card grid cannot create empty columns at responsive breakpoints',()=>{
 assert.deepEqual(staffSummary([],"Today's reservations",now),{pendingReservations:0,completedReservations:0,upcoming:0,totalGuestsToday:0,bookings:0,guests:0,pending:0,arrivedGuests:0,confirmed:0});
 const css=readFileSync('app/[locale]/reserve/reserve.css','utf8');assert.match(css,/\.staff-stats\.staff-stats-single\{grid-template-columns:minmax\(0,1fr\);width:100%;max-width:100%\}/);
});

test('Today cards separate unfinished and completed booking counts from guest totals',()=>{
 const fixture=[row('Completed',undefined,7),row('Completed',undefined,3),row('Completed','2026-12-06',20),row('Completed','2026-12-08',30),row('Confirmed',undefined,4),row('Pending',undefined,2,{pending_expires_at:'2026-12-06T18:00:00Z'}),row('Pending','2026-12-08',8,{pending_expires_at:'2026-12-07T18:00:00Z'}),row('Pending',undefined,2,{pending_expires_at:now.toISOString()}),row('Cancelled',undefined,40)];
 const totals=staffSummary(fixture,"Today's reservations",now);
 assert.equal(totals.arrivedGuests,10);assert.equal(totals.pending,1);assert.equal(totals.pendingReservations,2);assert.equal(totals.completedReservations,2);
 assert.equal(staffSummary(fixture,'Pending approvals',now).pending,2);
 for(const language of ['en','zh','ms']){
  const html=renderToStaticMarkup(createElement(Summary,{rows:fixture,view:"Today's reservations",now,t:key=>translateStaff(language,key)}));
  for(const key of ['Pending Reservations','Completed Reservations','Expected Guests','Pending Approval'])assert.ok(html.includes(translateStaff(language,key).replaceAll("'","&#x27;")),key);
  assert.equal((html.match(/<article/g)||[]).length,4);assert.ok(html.includes('02</strong>'));assert.ok(!html.includes('<p>'+translateStaff(language,'Guests Arrived')+'</p>'));assert.ok(!html.includes('<p>'+translateStaff(language,'Confirmed')+'</p>'));
 }
 assert.equal(staffSummary(fixture,"Today's reservations",new Date('2026-12-06T15:59:59Z')).arrivedGuests,20);
});

test('Overview upcoming reservations use Malaysia arrival instants and guests today exclude terminal/expired Pending',()=>{
 const fixture=[
 row('Confirmed',undefined,4,{reservation_time:'00:01'}),
 row('Confirmed',undefined,6,{reservation_time:'00:00'}),
 row('Pending',undefined,3,{reservation_time:'12:00',pending_expires_at:'2026-12-07T04:00:00Z'}),
 row('Pending','2026-12-08',8,{reservation_time:'12:00',pending_expires_at:'2026-12-08T04:00:00Z'}),
 row('Pending',undefined,10,{reservation_time:'12:00',pending_expires_at:now.toISOString()}),
 row('Completed',undefined,2),row('Seated',undefined,5),
 ...['Cancelled','Rejected','Expired','No-show','Declined'].map(status=>row(status,undefined,40,{reservation_time:'12:00'})),
 row('Confirmed','2026-12-06',50,{reservation_time:'23:59'})];
 const totals=staffSummary(fixture,'Overview',now);
 assert.equal(totals.upcoming,3);assert.equal(totals.totalGuestsToday,20);assert.equal(totals.pending,2);
 const original=JSON.stringify(fixture);
 for(const language of ['en','zh','ms']){
  const html=renderToStaticMarkup(createElement(Summary,{rows:fixture,view:'Overview',now,t:key=>translateStaff(language,key)}));
  const headings=[...html.matchAll(/<p>(.*?)<\/p>/g)].map(m=>m[1]);
  assert.deepEqual(headings,["Today's Reservations",'Upcoming Reservations','Pending Approval','Total Guests Today'].map(key=>translateStaff(language,key).replaceAll("'","&#x27;")));
  assert.ok(html.includes('03</strong>'));assert.ok(html.includes('20</strong>'));
 }
 assert.equal(JSON.stringify(fixture),original);
});

test('unfinished daily reservations exclude Completed, terminal statuses and expired Pending',()=>{
 const fixture=['Confirmed','Seated','Completed','Completed','Cancelled','Rejected','Declined','Expired','No-show'].map(s=>row(s,undefined,5));
 fixture.push(row('Pending',undefined,2,{pending_expires_at:'2026-12-06T18:00:00Z'}),row('Pending',undefined,3,{pending_expires_at:now.toISOString()}),row('Completed','2026-12-08',30),row('Confirmed','2026-12-06',4));
 const totals=staffSummary(fixture,"Today's reservations",now);assert.equal(totals.pendingReservations,3);assert.equal(totals.completedReservations,2);assert.equal(totals.pending,1);
 for(const language of ['en','zh','ms']){
  const html=renderToStaticMarkup(createElement(Summary,{rows:fixture,view:"Today's reservations",now,t:key=>translateStaff(language,key)}));
  assert.deepEqual([...html.matchAll(/<p>(.*?)<\/p>/g)].map(m=>m[1]),['Pending Reservations','Completed Reservations','Expected Guests','Pending Approval'].map(k=>translateStaff(language,k)));
 }
});
