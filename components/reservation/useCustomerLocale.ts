"use client";
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {customerLocale,customerLanguageUrl,preferredCustomerLanguage} from '@/lib/customer-language';
import {reservationCopy} from '@/lib/reservation-copy';
import {statusCopy} from '@/lib/status-copy';
export function useCustomerLocale(initialLocale:string,embedded=false){
 useEffect(()=>{
  if(embedded)return;
  const next=preferredCustomerLanguage(null,navigator.languages?.length?navigator.languages:[navigator.language]);
  if(customerLocale(window.location.pathname,initialLocale)!==next)window.history.replaceState(null,'',customerLanguageUrl(window.location.href,next));
 },[embedded,initialLocale]);
 const pathname=usePathname();const locale=embedded?initialLocale:customerLocale(pathname,initialLocale);
 useEffect(()=>{if(embedded)return;document.documentElement.lang=locale;document.title=`${pathname?.includes('/status')?statusCopy[locale][0]:reservationCopy[locale][0]} | BiBiChik Nyonya Restaurant`;},[locale,embedded,pathname]);
 function switchLocale(next:string){if(!embedded)window.history.replaceState(null,'',customerLanguageUrl(window.location.href,next));}
 return {locale,switchLocale};
}
