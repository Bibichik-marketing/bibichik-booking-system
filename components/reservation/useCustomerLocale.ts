"use client";
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {customerLocale,customerLanguageUrl,preferredCustomerLanguage} from '@/lib/customer-language';
import {reservationCopy} from '@/lib/reservation-copy';
import {statusCopy} from '@/lib/status-copy';
export function useCustomerLocale(initialLocale:string,embedded=false){
 const [selectedLocale,setSelectedLocale]=useState<string|null>(null);
 useEffect(()=>{
  if(embedded)return;
  const timer=setTimeout(()=>{
   const languages=[...(navigator.languages??[]),navigator.language].filter((value):value is string=>typeof value==='string'&&value.length>0);
   const next=preferredCustomerLanguage(null,languages);
   setSelectedLocale(next);
   if(customerLocale(window.location.pathname,initialLocale)!==next)window.history.replaceState(null,'',customerLanguageUrl(window.location.href,next));
  },0);
  return()=>clearTimeout(timer);
 },[embedded,initialLocale]);
 const pathname=usePathname();const locale=embedded?initialLocale:selectedLocale??customerLocale(pathname,initialLocale);
 useEffect(()=>{if(embedded)return;document.documentElement.lang=locale;document.title=`${pathname?.includes('/status')?statusCopy[locale][0]:reservationCopy[locale][0]} | BiBiChik Nyonya Restaurant`;},[locale,embedded,pathname]);
 function switchLocale(next:string){if(!embedded){const url=customerLanguageUrl(window.location.href,next);setSelectedLocale(next);window.history.replaceState(null,'',url);}}
 return {locale,switchLocale};
}
