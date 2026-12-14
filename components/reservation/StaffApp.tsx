"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
type InstallPrompt=Event & {prompt:()=>Promise<void>};
function applicationKey(value:string){const raw=atob(value.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
export default function StaffApp({signed,demo,t}:{signed:boolean;demo:boolean;t:(key:string)=>string}){
 const install=useRef<InstallPrompt|null>(null),config=useRef<{enabled:boolean;publicKey?:string}>({enabled:false}),epoch=useRef(0),automaticAttempt=useRef(false);
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[enabled,setEnabled]=useState(false),[subscribed,setSubscribed]=useState(false);
 const refresh=useCallback(async()=>{if(!signed||demo)return;const current=epoch.current;try{const response=await fetch('/api/staff/push',{cache:'no-store'});if(!response.ok)throw Error();const state=await response.json();if(current!==epoch.current)return;config.current=state;setEnabled(state.enabled===true);const registration=await navigator.serviceWorker?.getRegistration('/staff');let subscription=await registration?.pushManager?.getSubscription();
 if(state.enabled===true&&state.publicKey&&registration&&typeof Notification!=='undefined'&&Notification.permission==='granted'&&!automaticAttempt.current&&(!subscription||state.subscribed!==true)){
  automaticAttempt.current=true;
  if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey(state.publicKey)});
  if(current!==epoch.current)return;
  const response=await fetch('/api/staff/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'subscribe',subscription:{endpoint:subscription.endpoint,keys:subscription.toJSON().keys},language:document.querySelector('.staff-shell')?.getAttribute('lang')??'en'})});
  if(!response.ok)throw Error();state.subscribed=true;
 }
if(current===epoch.current)setSubscribed(!!subscription&&state.subscribed===true);}catch{if(current===epoch.current){config.current={enabled:false};setEnabled(false);setNotice('Notifications are unavailable. Contact your administrator.')}}},[signed,demo]);
 useEffect(()=>{
  if(demo)return;
  const installPrompt=(event:Event)=>{event.preventDefault();install.current=event as InstallPrompt};window.addEventListener('beforeinstallprompt',installPrompt);
  if('serviceWorker' in navigator&&window.isSecureContext)void navigator.serviceWorker.register('/staff/sw.js',{scope:'/staff',updateViaCache:'none'}).catch(()=>setNotice('Notifications are unavailable. Contact your administrator.'));
  return()=>window.removeEventListener('beforeinstallprompt',installPrompt);
 },[demo]);
 useEffect(()=>{const generation=++epoch.current;if(!signed||demo){config.current={enabled:false};automaticAttempt.current=false;return;}const initial=setTimeout(()=>void refresh(),0);const timer=setInterval(()=>void refresh(),15000);return()=>{epoch.current=generation+1;clearTimeout(initial);clearInterval(timer)}},[signed,demo,refresh]);
 async function setup(test=false){if(busy||!signed||demo)return;setBusy(true);setNotice('');try{
  if(!window.isSecureContext||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error();
  if(!config.current.enabled||!config.current.publicKey){setNotice('Push is not activated. Database, secrets and delivery worker require approval.');return;}
  const standalone=matchMedia('(display-mode: standalone)').matches||(navigator as Navigator & {standalone?:boolean}).standalone;const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(ios&&!standalone){setNotice('iPhone/iPad: Share → Add to Home Screen, then open the Staff App.');return;}
  // Request permission directly in the button gesture, before awaiting network or registration.
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();if(permission!=='granted'){setNotice('Notifications are blocked. Enable them in device settings.');return;}
  const registration=await navigator.serviceWorker.getRegistration('/staff');if(!registration)throw Error();let sub=await registration.pushManager.getSubscription();
  if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationKey(config.current.publicKey)});
  const locale=document.querySelector('.staff-shell')?.getAttribute('lang')??'en';const json=sub.toJSON();const body=test?{action:'test',endpoint:sub.endpoint}:{action:'subscribe',subscription:{endpoint:sub.endpoint,keys:json.keys},language:locale};
  const response=await fetch('/api/staff/push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw Error();setSubscribed(true);setNotice(test?'Test queued. Delivery requires the approved background worker.':'Notifications enabled for this device.');
 }catch{setNotice('Notifications are unavailable. Contact your administrator.')}finally{setBusy(false)}}
 async function installApp(){if(install.current){await install.current.prompt();install.current=null;}else setNotice('Install Staff App: use Share / browser menu → Add to Home Screen.');}

 if(demo)return null;
 return <details className="staff-app-setup"><summary>{t('Staff App and notifications')}</summary><p>{t('Install the Staff App for secure push notifications.')}</p><div className="staff-toolbar"><button type="button" onClick={()=>void installApp()}>{t('Install Staff App')}</button>{signed&&<>{!subscribed&&<button type="button" disabled={busy||!enabled} onClick={()=>void setup()}>{t('Enable Notifications')}</button>}<button type="button" disabled={busy||!enabled||!subscribed} onClick={()=>void setup(true)}>{t('Test Notification')}</button></>}</div>{signed&&!enabled&&<p>{t('Push is not activated. Database, secrets and delivery worker require approval.')}</p>}{notice&&<p role="status">{t(notice)}</p>}<small>{t('Staff notifications are enabled by default. Allow notifications on your device to receive them.')} {t('Push notifications follow your device settings. Acknowledgement never confirms a booking.')}</small></details>;
}
