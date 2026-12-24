import { notFound } from 'next/navigation';
import ReservationPixel from '@/components/reservation/ReservationPixel';
import Reservation from '@/components/reservation/Reservation';
import { locales,reservationCopy } from '@/lib/reservation-copy';
import './reserve.css';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}) {const {locale}=await params;if(!reservationCopy[locale])notFound();const base=process.env.SITE_URL || 'http://localhost:3000';return {title:`${reservationCopy[locale][0]} | BiBiChik Nyonya Restaurant`,description:reservationCopy[locale][1],alternates:{canonical:`${base}/${locale}/reserve`,languages:Object.fromEntries(locales.map(l=>[l,`${base}/${l}/reserve`]))}};}
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{demo?:string}>}) {const {locale}=await params;if(!reservationCopy[locale])notFound();const demo=process.env.NODE_ENV==='development'&&(await searchParams).demo==='1';return <><Reservation locale={locale} demo={demo} expandedGuests={demo||process.env.CUSTOMER_LARGE_PARTIES_ENABLED==='true'}/>{!demo&&process.env.NODE_ENV==='production'&&<ReservationPixel locale={locale}/>}</>}
