'use client';
import {usePathname} from 'next/navigation';
import {customerLocale} from '@/lib/customer-language';
import {useEffect,useState} from 'react';
import {META_CONSENT_KEY,META_LEAD_EVENT,reservationTrackingAllowed,startReservationPixel,trackReservationLead,revokeReservationPixel} from '@/lib/meta-reservation-pixel';
const copy:Record<string,string[]>={
 en:['Advertising measurement','Allow Meta Pixel to measure visits and successful reservation requests. Meta may receive your page URL, device/browser information and cookie identifiers. Booking works without it.','Allow','Decline','Privacy choices','Disable advertising measurement'],
 zh:['广告效果统计','允许 Meta Pixel 统计访问及成功提交的预约申请。Meta 可能接收页面网址、设备和浏览器信息及 Cookie 标识。拒绝不影响预约。','允许','拒绝','隐私选择','关闭广告统计'],
 ms:['Pengukuran iklan','Benarkan Meta Pixel mengukur lawatan dan permintaan tempahan berjaya. Meta mungkin menerima URL halaman, maklumat peranti/pelayar dan pengecam kuki. Tempahan tidak memerlukannya.','Benarkan','Tolak','Pilihan privasi','Matikan pengukuran iklan'],
 ja:['広告効果の測定','Meta Pixel による訪問と予約リクエストの測定を許可しますか。Meta にページURL、端末・ブラウザ情報、Cookie識別子が送信される場合があります。拒否しても予約できます。','許可','拒否','プライバシー設定','広告測定を無効にする'],
 ko:['광고 효과 측정','Meta Pixel의 방문 및 예약 신청 측정을 허용하시겠습니까? Meta에 페이지 URL, 기기·브라우저 정보 및 쿠키 식별자가 전송될 수 있습니다. 거부해도 예약할 수 있습니다.','허용','거부','개인정보 설정','광고 측정 끄기']
};
export default function ReservationPixel({locale}:{locale:string}){
 const [choice,setChoice]=useState<string|null>(null),[ready,setReady]=useState(false);
 const currentLocale=customerLocale(usePathname(),locale);const c=copy[currentLocale]??copy.en;
 useEffect(()=>{
  if(!reservationTrackingAllowed(window.location))return;
  const timer=setTimeout(()=>{let saved=null;try{saved=localStorage.getItem(META_CONSENT_KEY)}catch{/* Ask again when storage is unavailable. */}setChoice(saved);setReady(true);if(saved==='granted')startReservationPixel()},0);
  const lead=(event:Event)=>{const id=(event as CustomEvent).detail;if(typeof id==='string')trackReservationLead(id)};
  window.addEventListener(META_LEAD_EVENT,lead);
  return()=>{clearTimeout(timer);window.removeEventListener(META_LEAD_EVENT,lead)};
 },[]);
 function choose(value:string){try{localStorage.setItem(META_CONSENT_KEY,value)}catch{return;}setChoice(value);if(value==='granted')startReservationPixel();else revokeReservationPixel()}
 if(!ready)return null;
 return <aside className="reservation-privacy" aria-label={c[0]}>{choice===null?<><strong>{c[0]}</strong><p>{c[1]} <a href="https://www.facebook.com/privacy/policy/" target="_blank" rel="noopener noreferrer">Meta Privacy Policy</a></p><div><button type="button" onClick={()=>choose('granted')}>{c[2]}</button><button type="button" onClick={()=>choose('denied')}>{c[3]}</button></div></>:<details><summary>{c[4]}</summary><p>{c[1]}</p><button type="button" onClick={()=>choose(choice==='granted'?'denied':'granted')}>{choice==='granted'?c[5]:c[2]}</button></details>}</aside>;
}
