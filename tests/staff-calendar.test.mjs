import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const compile=p=>ts.transpileModule(readFileSync(p,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const logicUrl=uri(compile('lib/staff-calendar.ts'));const {calendarDays,weekStart,shiftDay,shiftMonth,calendarRows,groupCalendar,calendarCount}=await import(logicUrl);
const {staffNavigation}=await import(uri(compile('lib/staff-navigation.ts')));
const {translateStaff}=await import(uri(compile('lib/staff-copy.ts')));
const ss2='bibichik-ss2',sunway='bibichik-sunway-163';
const row=(id,status='Confirmed',outlet=ss2,date='2026-12-08',time='19:00')=>({id,status,outlet_id:outlet,reservation_date:date,reservation_time:time,customer_name:'Guest '+id,guests:3});
test('month and Monday week ranges handle leap days, month/year boundaries, and date-only arithmetic without local timezone drift',()=>{
 assert.equal(weekStart('2027-01-03'),'2026-12-28');assert.deepEqual(calendarDays('2027-01-03','week'),['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
 const leap=calendarDays('2028-02-20','month');assert.ok(leap.includes('2028-02-29'));assert.equal(leap.length%7,0);assert.equal(shiftMonth('2026-12-31',1),'2027-01-01');assert.equal(shiftDay('2028-02-29',1),'2028-03-01');
 assert.equal(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date('2026-12-31T16:01:00Z')),'2027-01-01');
});
test('role scope and archive exclusion precede date grouping; counts omit cancellation/rejection while day history stays available',()=>{
 const rows=[row('one'),row('two','Cancelled'),row('three','Rejected'),row('four','Declined'),row('five','Pending',sunway),{...row('six'),archived_at:'2026-12-01'},{...row('seven'),archived:true},row('eight','Confirmed',ss2,'2026-12-08','12:00')];
 const scoped=calendarRows(rows,[ss2],'');assert.equal(scoped.length,5);assert.ok(scoped.every(r=>r.outlet_id===ss2));assert.equal(calendarRows(rows,[ss2],sunway).length,0);
 const grouped=groupCalendar(scoped);assert.equal(grouped.get('2026-12-08')[0].id,'eight');assert.equal(calendarCount(scoped),2);assert.equal(calendarCount(calendarRows(rows,[ss2,sunway],'')),3);assert.equal(rows[0].id,'one');
});
test('Calendar navigation is available to Admin and Staff alongside their original permitted views',()=>{
 assert.deepEqual(staffNavigation(false),['Overview',"Today's reservations",'Pending approvals','Calendar']);assert.ok(staffNavigation(true).includes('Outlet settings'));assert.ok(staffNavigation(true).includes('Availability timeline'));
});
async function calendarScenario(props,work){
 const hooks=uri(`let i=0;const states=[];export const begin=()=>i=0;export function useState(v){const k=i++;if(!(k in states))states[k]=v;return [states[k],n=>states[k]=n]}export const useMemo=f=>f();//${Math.random()}`);const h=await import(hooks);
 const imports={react:hooks,'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'lucide-react':import.meta.resolve('lucide-react'),'@/lib/staff-calendar':logicUrl};
 const {default:Calendar}=await import(uri(compile('components/reservation/StaffCalendar.tsx').replace(/from (['"])(.*?)\1/g,(_a,_q,n)=>'from '+JSON.stringify(imports[n]??n))));
 let selected;const render=()=>{h.begin();const tree=Calendar({rows:[row('one'),row('two','Cancelled'),row('three','Confirmed',sunway)],today:'2026-12-08',language:'en',isAdmin:true,allowedOutlets:[ss2,sunway],t:k=>k,onSelect:r=>selected=r,...props});const nodes=[];const walk=n=>{if(Array.isArray(n))n.forEach(walk);else if(n?.props){nodes.push(n);walk(n.props.children)}};walk(tree);return nodes};
 await work({render,selected:()=>selected});
}
test('month/week navigation, Today, outlet filtering and existing booking selection work without fetching',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=()=>{calls++;throw Error('Calendar must not fetch')};try{await calendarScenario({},({render,selected})=>{
 let nodes=render();assert.ok(nodes.some(n=>n.props.className==='calendar-date-count'));nodes.find(n=>n.props.children==='Week').props.onClick();nodes=render();assert.equal(nodes.filter(n=>n.props.className?.startsWith('calendar-date')&&n.type==='button').length,7);
 nodes.find(n=>n.props['aria-label']==='Next week').props.onClick();nodes=render();assert.ok(nodes.some(n=>n.props.children==='No reservations for this date.'));nodes.find(n=>n.props.children==='Today').props.onClick();nodes=render();assert.equal(nodes.filter(n=>n.props.className==='calendar-booking').length,3);
 nodes.find(n=>n.type==='select').props.onChange({target:{value:sunway}});nodes=render();const booking=nodes.find(n=>n.props.className==='calendar-booking');booking.props.onClick();assert.equal(selected().id,'three');assert.equal(nodes.filter(n=>n.props.className==='calendar-booking').length,1);
 });assert.equal(calls,0);}finally{globalThis.fetch=old}
});
test('assigned-outlet Staff cannot see an outlet selector or another outlet booking; all Calendar copy is translated',async()=>{
 for(const language of ['en','zh','ms'])await calendarScenario({isAdmin:false,allowedOutlets:[ss2],language,t:k=>translateStaff(language,k)},({render})=>{
 const nodes=render();assert.ok(!nodes.some(n=>n.type==='select'));assert.ok(!nodes.some(n=>n.props.className==='calendar-booking-outlet'));assert.equal(nodes.filter(n=>n.props.className==='calendar-booking').length,2);assert.ok(nodes.some(n=>n.props.children===translateStaff(language,'Month')));assert.ok(nodes.some(n=>n.props.children===translateStaff(language,'Booking counts exclude Cancelled and Rejected reservations.')));
 });
});

test('Admin calendar cards show each outlet while the existing outlet filter remains available',async()=>{
 for(const language of ['en','zh','ms'])await calendarScenario({language,t:k=>translateStaff(language,k)},({render})=>{
  const nodes=render(),outlets=nodes.filter(n=>n.props.className==='calendar-booking-outlet').map(n=>n.props.children);
  assert.deepEqual(outlets,['SS2','Sunway 163','SS2'].map(k=>translateStaff(language,k)));
  assert.ok(nodes.some(n=>n.type==='select'));
 });
});
