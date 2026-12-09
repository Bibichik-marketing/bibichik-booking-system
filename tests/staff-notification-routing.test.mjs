import test from 'node:test';import assert from 'node:assert/strict';import ts from 'typescript';import {readFileSync} from 'node:fs';
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');const source=ts.transpileModule(readFileSync('components/reservation/Staff.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const ss2={id:'00000000-0000-4000-8000-000000000001',reference:'SYNTHETIC-SS2',outlet_id:'bibichik-ss2',customer_name:'Synthetic SS2',phone:'0123456789',email:'',guests:2,special_requests:'',status:'Pending',reservation_date:'2099-01-01',reservation_time:'19:00',row_version:1};const sunway={...ss2,id:'00000000-0000-4000-8000-000000000002',outlet_id:'bibichik-sunway-163',customer_name:'Synthetic Sunway'};
function nodes(tree){const all=[];function walk(n){if(Array.isArray(n))return n.forEach(walk);if(n&&typeof n==='object'&&n.props){all.push(n);walk(n.props.children)}}walk(tree);return all;}
async function scenario({role='ss2',requested=ss2.id,signed=true,phone=false,rowsOverride},work){const hooks=uri(`let n=0;const state=new Map(),effects=[];export const begin=()=>n=0;export const useCallback=f=>f;export function useState(v){const i=n++;if(!state.has(i))state.set(i,v);return [state.get(i),next=>state.set(i,typeof next==='function'?next(state.get(i)):next)]}export function useRef(v){const i=n++;if(!state.has(i))state.set(i,{current:v});return state.get(i)}export const useEffect=f=>effects.push(f);export const run=()=>effects.splice(0).forEach(f=>f());//${Math.random()}`);const h=await import(hooks);const stub=uri('export default function Surface(){return null}');const map={react:hooks,'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'lucide-react':import.meta.resolve('lucide-react'),'@/lib/confirmation-handoff':uri('export const finishConfirmationHandoff=()=>null'),'@/components/reservation/useStaffLanguage':uri('export const useStaffLanguage=()=>({language:"en",setLanguage(){}})'),'@/lib/staff-copy':uri('export const translateStaff=(_language,key)=>key'),'@/lib/reservations':uri('export const malaysiaToday=()=>"2099-01-01"'),'@/lib/staff-pagination':uri(ts.transpileModule(readFileSync('lib/staff-pagination.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText),'@/lib/staff-navigation':uri('export const staffNavigation=()=>["Overview","Today\'s reservations","Pending approvals"]')};for(const name of ['Reservation','StaffV2Tools','StaffDateInput','StaffApp','StaffSummary','StaffCalendar','StaffPushAcknowledgement','DeleteReservation','WhatsAppConfirmation','ReservationActionDialog','RejectionHistory'])map['./'+name]=stub;const {default:Staff}=await import(uri(source.replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(map[name]??name))));const old={window:globalThis.window,fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};const timers=[],calls=[];const location={href:'https://example.invalid/staff?reservation='+encodeURIComponent(requested)};const media={matches:phone,listener:null,addEventListener(_event,listener){this.listener=listener},removeEventListener(){}};globalThis.window={location,matchMedia:()=>media,history:{replaceState(_state,_title,path){location.href=new URL(path,location.href).href}}};globalThis.setTimeout=f=>{timers.push(f);return 1};globalThis.setInterval=()=>1;globalThis.clearTimeout=()=>{};globalThis.clearInterval=()=>{};globalThis.fetch=async(url,options)=>{calls.push([url,options]);const data=url.includes('profile=1')?{isAdmin:role==='admin',canArchive:role==='admin',outlets:role==='admin'?['bibichik-ss2','bibichik-sunway-163']:[role==='ss2'?'bibichik-ss2':'bibichik-sunway-163']}:url.includes('capabilities=')?{enabled:false}:rowsOverride??(role==='admin'?[ss2,sunway]:role==='ss2'?[ss2]:[sunway]);return {status:signed?200:401,ok:signed,json:async()=>data,headers:new Headers()}};try{h.begin();Staff({});h.run();timers.splice(0).forEach(f=>f());await new Promise(resolve=>setImmediate(resolve));h.begin();await work({tree:Staff({}),calls,location,media,render(){h.begin();return Staff({})}});}finally{Object.assign(globalThis,old)}}
test('a notification opens an authorized reservation for Admin or the matching outlet Staff and consumes its URL identifier',async()=>{for(const [role,row] of [['admin',sunway],['ss2',ss2],['sunway',sunway]])await scenario({role,requested:row.id},async({tree,calls,location})=>{assert.ok(nodes(tree).some(n=>n.type==='dialog'));assert.ok(nodes(tree).some(n=>n.type==='h2'&&n.props.children===row.customer_name));assert.equal(new URL(location.href).searchParams.has('reservation'),false);assert.ok(calls.every(([,options])=>!options?.method||options.method==='GET'),'opening never acknowledges or mutates');});});
test('notification IDs never grant access across outlets, and logged-out users must authenticate first',async()=>{for(const [role,requested] of [['ss2',sunway.id],['sunway',ss2.id]])await scenario({role,requested},async({tree,location})=>{assert.ok(!nodes(tree).some(n=>n.type==='dialog'));assert.ok(nodes(tree).some(n=>n.props.children==='Reservation unavailable or you do not have access.'));assert.equal(new URL(location.href).searchParams.has('reservation'),false)});await scenario({signed:false},async({tree,calls,location})=>{assert.ok(!nodes(tree).some(n=>n.type==='dialog'));assert.ok(nodes(tree).some(n=>n.props.type==='password'));assert.equal(calls.length,1);assert.equal(new URL(location.href).searchParams.get('reservation'),ss2.id,'keep target for successful login');});});

test('Overview shows booking facts without references, retains status and shows outlet only to Admin',async()=>{
 for(const role of ['admin','ss2','sunway'])await scenario({role,requested:''},({tree})=>{
  const table=nodes(tree).find(n=>n.type==='table');assert.ok(table);
  const all=nodes(table),headers=all.filter(n=>n.type==='th').map(n=>n.props.children);
  assert.deepEqual(headers,role==='admin'?['Guest','Date & time','Outlet','Party','Status']:['Guest','Date & time','Party','Status']);
  assert.ok(!all.some(n=>n.props.children===ss2.reference||n.props.children===sunway.reference));
  assert.ok(all.some(n=>n.props.className==='reservation-guest'));
  assert.ok(all.some(n=>n.props.className==='reservation-date'));
  assert.ok(all.some(n=>n.props.className==='reservation-guests'));
  assert.equal(all.some(n=>n.props.className==='reservation-outlet'),role==='admin');
 });
});


test('reservation pagination uses 10 desktop / 6 phone rows, navigates without requests and resets for filters and breakpoint changes',async()=>{
 const rows=Array.from({length:23},(_,i)=>({...ss2,id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,customer_name:'Booking '+i,status:i%2?'Pending':'Confirmed'}));
 const bookings=tree=>nodes(tree).filter(n=>n.type==='button'&&n.props.className==='guest-link');
 for(const phone of [false,true])await scenario({role:'ss2',requested:'',phone,rowsOverride:rows},({tree,render,calls,media})=>{
  const size=phone?6:10;assert.equal(bookings(tree).length,size);const requests=calls.length;
  nodes(tree).find(n=>n.type==='button'&&n.props.children==='Next').props.onClick();tree=render();assert.equal(bookings(tree)[0].props.children,'Booking '+size);assert.equal(calls.length,requests);
  nodes(tree).find(n=>n.type==='button'&&n.props.children==='Previous').props.onClick();tree=render();assert.equal(bookings(tree)[0].props.children,'Booking 0');
  nodes(tree).find(n=>n.type==='button'&&n.props.children==='Next').props.onClick();tree=render();
  const status=nodes(tree).find(n=>n.type==='select'&&nodes(n).some(o=>o.type==='option'&&o.props.value==='Confirmed'));status.props.onChange({target:{value:'Confirmed'}});tree=render();assert.equal(bookings(tree)[0].props.children,'Booking 0');assert.equal(bookings(tree).length,size);
  media.matches=!phone;media.listener();tree=render();assert.equal(bookings(tree)[0].props.children,'Booking 0');assert.equal(bookings(tree).length,phone?10:6);assert.equal(calls.length,requests);
 });
});

test('Today and Pending Approval reuse Overview card facts without references and retain Admin-only outlet cells',async()=>{
 for(const role of ['admin','ss2'])await scenario({role,requested:''},({tree,render})=>{
  for(const view of ["Today's reservations",'Pending approvals']){
   nodes(tree).find(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes(view)).props.onClick();tree=render();
   const list=nodes(tree).find(n=>n.props.className==='reservation-table');assert.equal(list.props['data-booking-card'],true);
   const cells=nodes(list);assert.ok(!cells.some(n=>n.type==='small'&&[ss2.reference,sunway.reference].includes(n.props.children)));
   for(const field of ['reservation-guest','reservation-guests','reservation-date','reservation-status'])assert.ok(cells.some(n=>n.props.className===field));
   assert.equal(cells.some(n=>n.props.className==='reservation-outlet'),role==='admin');
   const date=cells.find(n=>n.props.className==='reservation-date');assert.ok(nodes(date).some(n=>n.type==='span'&&n.props.children==='2099-01-01'));assert.ok(nodes(date).some(n=>n.type==='strong'&&n.props.children==='19:00'));
  }
 });
});

test('Admin starts on Overview; both outlet Staff start on Today and can still navigate explicitly',async()=>{
 for(const role of ['admin','ss2','sunway'])await scenario({role,requested:''},({tree,render,calls})=>{
  const heading=t=>nodes(t).find(n=>n.type==='h1')?.props.children;
  assert.equal(heading(tree),role==='admin'?'Overview':"Today's reservations");
  const requests=calls.length;
  nodes(tree).find(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes('Overview')).props.onClick();
  tree=render();assert.equal(heading(tree),'Overview');
  assert.equal(heading(render()),'Overview','a later render must not overwrite Staff navigation');
  assert.equal(calls.length,requests);
 });
});

test('Today hides the date picker and ignores a date selected on Overview without losing other views date filters',async()=>{
 for(const role of ['admin','ss2'])await scenario({role,requested:''},({tree,render})=>{
  const navigate=view=>{nodes(tree).find(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes(view)).props.onClick();tree=render()};
  const picker=()=>nodes(tree).find(n=>n.props.placeholder==='Select a date');
  navigate('Overview');assert.ok(picker());
  picker().props.onChange({target:{value:'2099-02-01'}});tree=render();
  assert.equal(nodes(tree).filter(n=>n.type==='button'&&n.props.className==='guest-link').length,0);
  navigate("Today's reservations");assert.equal(picker(),undefined);
  assert.equal(nodes(tree).filter(n=>n.type==='button'&&n.props.className==='guest-link').length,role==='admin'?2:1);
  navigate('Overview');assert.equal(picker().props.value,'2099-02-01');
 });
});

test('phone profile menu retains customer link and sends logout through existing auth action',async()=>{
 for(const role of ['admin','ss2'])await scenario({role,requested:'',phone:true},async({tree,render,calls})=>{
  const menu=nodes(tree).find(n=>n.type==='details'&&n.props.className==='staff-profile');
  const link=nodes(menu).find(n=>n.type==='a');assert.equal(link.props.href,'/en/reserve');
  const logout=nodes(menu).find(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes('Sign out'));assert.ok(logout);assert.equal(logout.props.disabled,false);
  const target={open:true,contains:()=>false};menu.props.onBlur({currentTarget:target,relatedTarget:null});assert.equal(target.open,true,'touch blur without a focus target must not prematurely hide links');
  menu.props.onBlur({currentTarget:target,relatedTarget:{}});assert.equal(target.open,false);
  logout.props.onClick();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.filter(([,options])=>options?.method==='POST'&&JSON.parse(options.body).action==='logout').length,1);
  tree=render();assert.ok(nodes(tree).some(n=>n.props.type==='password'));assert.ok(!nodes(tree).some(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes('Sign out')));
 });
});
