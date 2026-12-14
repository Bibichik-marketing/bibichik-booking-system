import test from 'node:test';import assert from 'node:assert/strict';import ts from 'typescript';import {readFileSync} from 'node:fs';import {renderToStaticMarkup} from 'react-dom/server';
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
async function scenario(permission,enabled=true){
 const hooks=uri("let i=0;const values=[],effects=[];export const begin=()=>i=0;export const useCallback=f=>f;export const useEffect=f=>effects.push(f);export const run=()=>effects.splice(0).forEach(f=>f());export function useRef(v){const k=i++;if(!(k in values))values[k]={current:v};return values[k]}export function useState(v){const k=i++;if(!(k in values))values[k]=v;return [values[k],v=>values[k]=v]}//"+Math.random());
 const h=await import(hooks),js=ts.transpileModule(readFileSync('components/reservation/StaffApp.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const {default:App}=await import(uri(js.replace(/from (['"])(.*?)\1/g,(_a,_q,n)=>'from '+JSON.stringify(n==='react'?hooks:import.meta.resolve(n)))));
 const keys=['window','navigator','document','Notification','fetch','setTimeout','clearTimeout','setInterval','clearInterval'],original=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const calls=[],timers=[];let subscriptions=0,prompts=0;
 const sub={endpoint:'https://web.push.apple.com/test',toJSON:()=>({keys:{p256dh:'B'.repeat(87),auth:'a'.repeat(22)}})};
 const registration={pushManager:{getSubscription:async()=>null,subscribe:async()=>{subscriptions++;return sub}}};
 const globals={window:{isSecureContext:true,addEventListener(){},removeEventListener(){}},navigator:{serviceWorker:{register:async()=>registration,getRegistration:async()=>registration}},document:{querySelector:()=>({getAttribute:()=> 'en'})},Notification:{permission,requestPermission:()=>{prompts++;return 'granted'}},fetch:async(url,options)=>{calls.push([url,options]);return {ok:true,json:async()=>({enabled,publicKey:'B'.repeat(87),subscribed:false})}},setTimeout:f=>{timers.push(f);return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){}};
 try{
  for(const [k,value] of Object.entries(globals))Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
  h.begin();App({signed:true,demo:false,t:k=>k});h.run();for(const f of timers)f();await new Promise(resolve=>setImmediate(resolve));
  h.begin();const html=renderToStaticMarkup(App({signed:true,demo:false,t:k=>k}));
  assert.ok(!html.includes('Disable Notifications'));
  assert.equal(prompts,0,'automatic setup must never request device permission without a gesture');
  assert.equal(subscriptions,permission==='granted'&&enabled?1:0);
  assert.equal(calls.filter(([,o])=>o?.method==='POST').length,permission==='granted'&&enabled?1:0);
  if(permission==='granted'&&enabled){assert.ok(!html.includes('Enable Notifications'));assert.equal(JSON.parse(calls.find(([,o])=>o?.method==='POST')[1].body).action,'subscribe');}
  else assert.ok(html.includes('Enable Notifications'));
 }finally{for(const key of keys){const descriptor=original.get(key);if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
}
test('already-authorized Staff devices subscribe by default without an in-app off switch',()=>scenario('granted'));
test('default/blocked permissions remain a user-controlled system setting',async()=>{await scenario('default');await scenario('denied');await scenario('granted',false)});
