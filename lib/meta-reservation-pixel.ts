export const META_DATASET_ID='2421125865297745';
export const META_CONSENT_KEY='bbc-meta-consent-v1';
export const META_LEAD_EVENT='bbc-reservation-submitted';
type Pixel=(...args:unknown[])=>void;
type PixelWindow=Window & {fbq?:Pixel;_fbq?:Pixel;bbcMetaInitialized?:boolean;bbcMetaViews?:Set<string>;bbcMetaLeads?:Set<string>};
export function reservationTrackingAllowed(location:Pick<Location,'hostname'|'pathname'|'search'>){
 return location.hostname==='sc5jbn7m61.c39.airoapp.ai'&&/^\/(en|zh|ms|ja|ko)\/reserve\/?$/.test(location.pathname)&&!new URLSearchParams(location.search).has('demo');
}
export function startReservationPixel(){
 if(typeof window==='undefined'||!reservationTrackingAllowed(window.location))return;
 try{if(localStorage.getItem(META_CONSENT_KEY)!=='granted')return;}catch{return;}
 const w=window as PixelWindow;
 if(!w.fbq){
  type Queue=Pixel & {callMethod?:Pixel;queue:unknown[][];push?:Pixel;loaded:boolean;version:string};
  const queued=function(...args:unknown[]){if(queued.callMethod)queued.callMethod(...args);else queued.queue.push(args)} as Queue;
  queued.queue=[];queued.push=queued;queued.loaded=true;queued.version='2.0';w.fbq=queued;w._fbq=queued;
 }
 if(!w.bbcMetaInitialized){
  // Disable automatic form/button event collection. No advanced matching fields.
  w.fbq('set','autoConfig',false,META_DATASET_ID);
  w.fbq('init',META_DATASET_ID);w.bbcMetaInitialized=true;
 }
 w.fbq('consent','grant');
 if(!document.getElementById('bbc-meta-pixel')){
  const script=document.createElement('script');script.id='bbc-meta-pixel';script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(script);
 }
 const path=window.location.pathname;w.bbcMetaViews??=new Set();
 if(!w.bbcMetaViews.has(path)){w.bbcMetaViews.add(path);w.fbq('trackSingle',META_DATASET_ID,'PageView');}
}
export function trackReservationLead(id:string){
 if(typeof window==='undefined'||!reservationTrackingAllowed(window.location)||!/^[0-9a-f-]{36}$/i.test(id))return;
 try{if(localStorage.getItem(META_CONSENT_KEY)!=='granted')return;}catch{return;}
 try{
  startReservationPixel();const w=window as PixelWindow;if(!w.fbq)return;
  const key='bbc-meta-lead-'+id;w.bbcMetaLeads??=new Set();
  if(w.bbcMetaLeads.has(id))return;
  try{if(sessionStorage.getItem(key))return;}catch{/* In-memory deduplication remains available. */}
  w.fbq('trackSingle',META_DATASET_ID,'Lead',{content_name:'Reservation request'},{eventID:'reservation-'+id});
  w.bbcMetaLeads.add(id);try{sessionStorage.setItem(key,'1')}catch{/* Booking flow is independent of storage. */}
 }catch{/* Tracking failures must never affect a submitted booking. */}
}
export function revokeReservationPixel(){
 const w=window as PixelWindow;try{localStorage.setItem(META_CONSENT_KEY,'denied')}catch{/* Still revoke this page. */}
 w.fbq?.('consent','revoke');
}
