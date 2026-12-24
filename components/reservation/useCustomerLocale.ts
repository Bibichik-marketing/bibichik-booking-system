"use client";
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {customerLocale,customerLanguageUrl,preferredCustomerLanguage,CUSTOMER_LANGUAGE_KEY} from '@/lib/customer-language';
import {reservationCopy} from '@/lib/reservation-copy';
import {statusCopy} from '@/lib/status-copy';
export function useCustomerLocale(initialLocale:string,embedded=false){
 useEffect(()=>{
  if(embedded)return;
  let saved=null;try{saved=window.localStorage?.getItem(CUSTOMER_LANGUAGE_KEY)??null}catch{/* Language detection works without storage. */}
  const next=preferredCustomerLanguage(saved,navigator.languages?.length?navigator.languages:[navigator.language]);
  if(customerLocale(window.location.pathname,initialLocale)!==next)window.history.replaceState(null,'',customerLanguageUrl(window.location.href,next));
 },[embedded,initialLocale]);
 const pathname=usePathname();const locale=embedded?initialLocale:customerLocale(pathname,initialLocale);
 useEffect(()=>{if(embedded)return;document.documentElement.lang=locale;document.title=`${pathname?.includes('/status')?statusCopy[locale][0]:reservationCopy[locale][0]} | BiBiChik Nyonya Restaurant`;},[locale,embedded,pathname]);
 function switchLocale(next:string){if(!embedded){const url=customerLanguageUrl(window.location.href,next);try{window.localStorage?.setItem(CUSTOMER_LANGUAGE_KEY,next)}catch{/* Manual switching still works without storage. */}window.history.replaceState(null,'',url);}}
 return {locale,switchLocale};
}
