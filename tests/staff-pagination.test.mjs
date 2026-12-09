import test from 'node:test';import assert from 'node:assert/strict';import ts from 'typescript';import {readFileSync} from 'node:fs';
const source=ts.transpileModule(readFileSync('lib/staff-pagination.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {paginateStaff,sortStaffReservations}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('pagination handles empty results, exact page sizes, final partial pages and shrinking results without mutating source',()=>{
 for(const size of [6,10]){
  const rows=Array.from({length:23},(_,i)=>i);const before=[...rows];const first=paginateStaff(rows,1,size);assert.equal(first.items.length,size);assert.equal(first.start,1);assert.equal(first.end,size);
  const last=paginateStaff(rows,99,size);assert.equal(last.page,Math.ceil(23/size));assert.equal(last.end,23);assert.ok(last.items.length<=size);assert.deepEqual(rows,before);
  assert.deepEqual(paginateStaff([],3,size),{page:1,totalPages:1,items:[],start:0,end:0});assert.equal(paginateStaff(rows.slice(0,3),4,size).page,1);assert.equal(paginateStaff(rows,-2,size).page,1);assert.equal(paginateStaff(rows.slice(0,size),2,size).totalPages,1);
 }
});

test('Overview sorts submissions newest first while other views sort arrival date/time before pagination',()=>{
 const rows=[
 {id:'a',created_at:'2026-12-09T10:00:00+08:00',reservation_date:'2026-12-11',reservation_time:'12:00'},
 {id:'b',created_at:'2026-12-09T03:00:00Z',reservation_date:'2026-12-10',reservation_time:'19:00'},
 {id:'c',created_at:'2026-12-08T10:00:00Z',reservation_date:'2026-12-10',reservation_time:'12:00'},
 {id:'d',reservation_date:'2026-12-09',reservation_time:'18:00'}];
 const original=structuredClone(rows);
 assert.deepEqual(sortStaffReservations(rows,'Overview').map(r=>r.id),['b','a','c','d']);
 for(const view of ["Today's reservations",'Pending approvals','Availability timeline']){
  assert.deepEqual(sortStaffReservations(rows,view).map(r=>r.id),['d','c','b','a']);
 }
 assert.deepEqual(rows,original);
 assert.deepEqual(sortStaffReservations([],'Overview'),[]);
 assert.deepEqual(sortStaffReservations([rows[1],{...rows[1],id:'z'}],'Overview').map(r=>r.id),['b','z']);
 const many=Array.from({length:23},(_,i)=>({...rows[0],id:String(i),created_at:new Date(i*1000).toISOString()}));
 for(const size of [6,10])assert.equal(paginateStaff(sortStaffReservations(many,'Overview'),1,size).items[0].id,'22');
});
