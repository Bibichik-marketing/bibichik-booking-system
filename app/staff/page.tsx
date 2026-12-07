import Staff from '@/components/reservation/Staff';
import '../[locale]/reserve/reserve.css';
// Render the current Staff shell instead of reusing a deployed prerender snapshot.
export const revalidate=0;
export const viewport={themeColor:'#c4dfe9',width:'device-width',initialScale:1,viewportFit:'cover'};
export const metadata={title:'Staff | BiBiChik Reservations',robots:{index:false,follow:false},manifest:'/staff/manifest.webmanifest',icons:{icon:'/staff/icon-192-9fb9161be7.png',apple:'/staff/apple-touch-icon-421136e024.png'},appleWebApp:{capable:true,title:'BiBiChik Staff',statusBarStyle:'default'}};
export default async function Page({searchParams}:{searchParams:Promise<{demo?:string}>}){const demo=process.env.NODE_ENV==='development'&&(await searchParams).demo==='1';return <Staff demo={demo}/>}
