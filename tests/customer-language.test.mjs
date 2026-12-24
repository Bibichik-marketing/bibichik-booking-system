import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const uri=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const compile=path=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const languageUrl=uri(compile('lib/customer-language.ts'));
const {customerLanguages,customerLanguageUrl,customerLocale}=await import(languageUrl);
const imports={react:import.meta.resolve('react'),'react/jsx-runtime':import.meta.resolve('react/jsx-runtime'),'lucide-react':import.meta.resolve('lucide-react'),'@/lib/customer-language':languageUrl};
const js=compile('components/reservation/CustomerLanguageSelector.tsx').replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(imports[name]??name));
const {default:Selector}=await import(uri(js));
test('all five customer locales render native names and exactly one current checkmark with accessible disclosure',()=>{
 assert.deepEqual(customerLanguages.map(l=>l.name),['English','简体中文','Bahasa Melayu','한국어','日本語']);
 for(const current of customerLanguages){const html=renderToStaticMarkup(createElement(Selector,{locale:current.code,onSelect(){}}));assert.ok(html.includes('<summary'));assert.ok(html.includes('aria-label="'+current.label+': '+current.name+'"'));for(const language of customerLanguages)assert.ok(html.includes(language.name));assert.equal((html.match(/aria-current="true"/g)||[]).length,1);assert.ok(html.includes('lang="'+current.code+'" aria-current="true"'));assert.ok(html.includes(current.short));}
});
test('in-place language URLs preserve query flags and private status fragment without putting tokens into queries',()=>{
 for(const language of customerLanguages){assert.equal(customerLanguageUrl('https://example.invalid/en/reserve?demo=1',language.code),'/'+language.code+'/reserve?demo=1');assert.equal(customerLanguageUrl('https://example.invalid/zh/status#synthetic-private-fragment',language.code),'/'+language.code+'/status#synthetic-private-fragment');assert.equal(customerLocale('/'+language.code+'/reserve','en'),language.code);}
 assert.equal(customerLocale('/staff','ms'),'ms');assert.equal(customerLocale(null,'en'),'en');assert.throws(()=>customerLanguageUrl('https://example.invalid/en/reserve','xx'));assert.throws(()=>customerLanguageUrl('https://example.invalid/staff','en'));
});

test('Safari null-target blur cannot close disclosure before touch option click; keyboard outside blur still closes',async()=>{const map={...imports,react:uri('export const useEffect=()=>{};export const useRef=()=>({current:null})')};const {default:Component}=await import(uri(compile('components/reservation/CustomerLanguageSelector.tsx').replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(map[name]??name))));const selected=[];const tree=Component({locale:'en',onSelect:code=>selected.push(code)});const details={open:true,contains:target=>target==='inside'};tree.props.onBlur({currentTarget:details,relatedTarget:null});assert.equal(details.open,true);tree.props.onBlur({currentTarget:details,relatedTarget:'inside'});assert.equal(details.open,true);const list=tree.props.children[1];for(const item of list.props.children)item.props.children.props.onClick();assert.deepEqual(selected,['en','zh','ms','ko','ja']);tree.props.onBlur({currentTarget:details,relatedTarget:'outside'});assert.equal(details.open,false)});

test('customer default language follows saved preference, regional system languages, then English',async()=>{
 const {preferredCustomerLanguage}=await import(languageUrl);
 assert.equal(preferredCustomerLanguage('ms',['zh-CN']),'ms');
 for(const [language,expected] of [['zh-TW','zh'],['zh-Hans-MY','zh'],['ms-MY','ms'],['ko-KR','ko'],['ja-JP','ja'],['en-GB','en']])assert.equal(preferredCustomerLanguage(null,[language]),expected);
 assert.equal(preferredCustomerLanguage(null,['fr-FR','ja-JP']),'ja');
 assert.equal(preferredCustomerLanguage('invalid',['de-DE']),'en');
 assert.equal(preferredCustomerLanguage(null,[]),'en');
});

test('automatic locale selection preserves ad query flags and private fragments without reloading; embedded Staff is untouched',async()=>{
 const effects=[],reactUrl=uri('export const effects=[];let state=null;export const useState=()=>[state,v=>state=v];export const useEffect=f=>effects.push(f);');
 const react=await import(reactUrl),pathUrl=uri('export const usePathname=()=>"/en/reserve";');
 const map={react:reactUrl,'next/navigation':pathUrl,'@/lib/customer-language':languageUrl,'@/lib/reservation-copy':uri(compile('lib/reservation-copy.ts')),'@/lib/status-copy':uri(compile('lib/status-copy.ts'))};
 const {useCustomerLocale}=await import(uri(compile('components/reservation/useCustomerLocale.ts').replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(map[name]??name))));
 const keys=['window','navigator','document'],previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),saved=new Map(),calls=[];
 const location={href:'https://example.invalid/en/reserve?utm_source=facebook&fbclid=synthetic#fragment',pathname:'/en/reserve'};
 try{
  Object.defineProperty(globalThis,'window',{configurable:true,value:{location,localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},history:{replaceState(...args){calls.push(args)}}}});
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{languages:['zh-MY'],language:'zh-MY'}});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{},title:''}});
  useCustomerLocale('en');react.effects.splice(0).forEach(f=>f());await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(calls[0],[null,'','/zh/reserve?utm_source=facebook&fbclid=synthetic#fragment']);
  const detected=useCustomerLocale('en');react.effects.splice(0);
  assert.equal(detected.locale,'zh','visible copy must update even when the router pathname still reports /en/reserve');
  detected.switchLocale('ja');assert.equal(useCustomerLocale('en').locale,'ja');react.effects.splice(0);

  saved.set('bbc-customer-language','ms');
  calls.length=0;useCustomerLocale('en');react.effects.splice(0).forEach(f=>f());await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(calls[0][2],'/zh/reserve?utm_source=facebook&fbclid=synthetic#fragment');
  calls.length=0;useCustomerLocale('en',true);react.effects.splice(0).forEach(f=>f());assert.equal(calls.length,0);
  assert.deepEqual([...saved.keys()],['bbc-customer-language']);
 }finally{for(const k of keys){const descriptor=previous.get(k);if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k]}}
 assert.equal(effects.length,0);
});

test('customer pages retain manual language selectors alongside system default; embedded Staff locale stays explicit',()=>{
 for(const file of ['Reservation.tsx','BookingStatus.tsx'])assert.ok(readFileSync('components/reservation/'+file,'utf8').includes('CustomerLanguageSelector'));
 const hook=readFileSync('components/reservation/useCustomerLocale.ts','utf8');assert.ok(!hook.includes('localStorage'));assert.ok(hook.includes('switchLocale'));assert.ok(hook.includes('if(embedded)return'));
});

test('manual language selection changes only the locale URL and does not persist an override of the system default',async()=>{
 const pathnameUrl=uri('export const usePathname=()=>"/en/reserve";');
 const map={react:uri('export const useEffect=()=>{};export const useState=v=>[v,()=>{}]'),'next/navigation':pathnameUrl,'@/lib/customer-language':languageUrl,'@/lib/reservation-copy':uri(compile('lib/reservation-copy.ts')),'@/lib/status-copy':uri(compile('lib/status-copy.ts'))};
 const {useCustomerLocale}=await import(uri(compile('components/reservation/useCustomerLocale.ts').replace(/from (['"])(.*?)\1/g,(_a,_q,name)=>'from '+JSON.stringify(map[name]??name))));
 const previous=globalThis.window,calls=[];
 globalThis.window={location:{href:'https://example.invalid/en/reserve?utm_source=facebook#fragment'},history:{replaceState(...args){calls.push(args)}}};
 try{
  useCustomerLocale('en').switchLocale('ms');assert.deepEqual(calls,[[null,'','/ms/reserve?utm_source=facebook#fragment']]);
  useCustomerLocale('en',true).switchLocale('zh');assert.equal(calls.length,1);
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous}
});
