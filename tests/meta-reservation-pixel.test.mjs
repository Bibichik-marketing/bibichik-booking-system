import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const source=ts.transpileModule(readFileSync('lib/meta-reservation-pixel.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const pixel=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const id='00000000-0000-4000-8000-000000000001';
test('production reservation scope excludes staff, private status, previews, localhost and demo flags',()=>{
 const location={hostname:'sc5jbn7m61.c39.airoapp.ai',pathname:'/en/reserve',search:''};
 assert.equal(pixel.META_DATASET_ID,'2421125865297745');assert.equal(pixel.reservationTrackingAllowed(location),true);
 for(const pathname of ['/staff','/en/status','/api/reservations'])assert.equal(pixel.reservationTrackingAllowed({...location,pathname}),false);
 for(const hostname of ['localhost','sc5jbn7m61.preview.c39.airoapp.ai','evil.invalid'])assert.equal(pixel.reservationTrackingAllowed({...location,hostname}),false);
 assert.equal(pixel.reservationTrackingAllowed({...location,search:'?demo=1'}),false);
});
test('saved opt-out blocks Meta; default PageView and successful Leads deduplicate and revoke stops sending',()=>{
 const keys=['window','document','localStorage','sessionStorage'],original=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const stored=new Map(),session=new Map(),calls=[],scripts=[];
 const local={getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
 const w={location:{hostname:'sc5jbn7m61.c39.airoapp.ai',pathname:'/en/reserve',search:''},fbq:(...args)=>calls.push(args)};
 try{
  for(const [k,value] of Object.entries({window:w,localStorage:local,sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v)},document:{getElementById:k=>scripts.find(s=>s.id===k),createElement:()=>({}),head:{appendChild:s=>scripts.push(s)}}}))Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
  stored.set(pixel.META_CONSENT_KEY,'denied');pixel.startReservationPixel();pixel.trackReservationLead(id);assert.equal(calls.length,0);assert.equal(scripts.length,0);
  stored.delete(pixel.META_CONSENT_KEY);pixel.startReservationPixel();pixel.startReservationPixel();
  assert.equal(scripts.length,1);assert.equal(calls.filter(c=>c[2]==='PageView').length,1);
  pixel.trackReservationLead(id);pixel.trackReservationLead(id);pixel.trackReservationLead('bad');
  const leads=calls.filter(c=>c[2]==='Lead');assert.equal(leads.length,1);assert.deepEqual(leads[0],['trackSingle','2421125865297745','Lead',{content_name:'Reservation request'},{eventID:'reservation-'+id}]);
  pixel.revokeReservationPixel();const count=calls.length;pixel.trackReservationLead('00000000-0000-4000-8000-000000000002');assert.equal(calls.length,count);
  assert.equal(calls.at(-1)[1],'revoke');
 }finally{for(const k of keys){const descriptor=original.get(k);if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k]}}
});
test('booking success alone emits the tracking signal and customer page owns the pixel boundary',()=>{
 const booking=readFileSync('components/reservation/Reservation.tsx','utf8'),page=readFileSync('app/[locale]/reserve/page.tsx','utf8');
 assert.ok(booking.indexOf("window.dispatchEvent(new CustomEvent('bbc-reservation-submitted'")>booking.indexOf('if(!data.booking?.reference)throw Error()'));
 assert.ok(booking.includes('setStep(3);if(!staffSource)'));
 assert.ok(page.includes("!demo&&process.env.NODE_ENV==='production'&&<ReservationPixel"));
 assert.ok(!readFileSync('app/layout.tsx','utf8').includes('ReservationPixel'));
});
