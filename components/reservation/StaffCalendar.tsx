"use client";
import {useMemo,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {calendarDate,calendarDays,calendarRows,groupCalendar,calendarCount,shiftDay,shiftMonth,type CalendarBooking} from '@/lib/staff-calendar';
import type {StaffLanguage} from '@/lib/staff-copy';
type Props<T extends CalendarBooking>={rows:readonly T[];today:string;language:StaffLanguage;isAdmin:boolean;allowedOutlets:readonly string[];t:(key:string)=>string;onSelect:(booking:T)=>void};
export default function StaffCalendar<T extends CalendarBooking>({rows,today,language,isAdmin,allowedOutlets,t,onSelect}:Props<T>){
 const [mode,setMode]=useState<'month'|'week'>('month');const [selected,setSelected]=useState(today);const [anchor,setAnchor]=useState(today);const [requestedOutlet,setOutlet]=useState('');
 const outlet=isAdmin&&allowedOutlets.includes(requestedOutlet)?requestedOutlet:'';
 const grouped=useMemo(()=>groupCalendar(calendarRows(rows,allowedOutlets,outlet)),[rows,allowedOutlets,outlet]);
 const days=calendarDays(anchor,mode),dayRows=grouped.get(selected)??[];
 const locale=language==='zh'?'zh-CN':language==='ms'?'ms-MY':'en-MY';
 const format=(key:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(locale,{...options,timeZone:'Asia/Kuala_Lumpur'}).format(calendarDate(key));
 const period=mode==='month'?format(anchor,{month:'long',year:'numeric'}):`${format(days[0],{day:'numeric',month:'short',year:'numeric'})} – ${format(days[6],{day:'numeric',month:'short',year:'numeric'})}`;
 function move(direction:number){const next=mode==='month'?shiftMonth(anchor,direction):shiftDay(anchor,direction*7);setAnchor(next);setSelected(next)}
 function select(key:string){setSelected(key);setAnchor(key)}
 const outletName=(id:string)=>t(id==='bibichik-ss2'?'SS2':'Sunway 163');
 return <section className="staff-calendar" aria-label={t('Calendar')}>
  <div className="calendar-controls"><div className="calendar-view-toggle" role="group" aria-label={t('Calendar view')}><button type="button" aria-pressed={mode==='month'} onClick={()=>{setMode('month');setAnchor(selected)}}>{t('Month')}</button><button type="button" aria-pressed={mode==='week'} onClick={()=>{setMode('week');setAnchor(selected)}}>{t('Week')}</button></div>
  <label>{t('Outlet')}{isAdmin?<select value={outlet} onChange={e=>setOutlet(e.target.value)}><option value="">{t('All Outlets')}</option>{allowedOutlets.map(id=><option key={id} value={id}>{outletName(id)}</option>)}</select>:<span className="calendar-assigned-outlet">{allowedOutlets.map(outletName).join(' / ')}</span>}</label></div>
  <div className="calendar-period"><h2 aria-live="polite">{period}</h2><div><button type="button" aria-label={t(mode==='month'?'Previous month':'Previous week')} onClick={()=>move(-1)}><ChevronLeft size={18}/></button><button type="button" onClick={()=>select(today)}>{t('Today')}</button><button type="button" aria-label={t(mode==='month'?'Next month':'Next week')} onClick={()=>move(1)}><ChevronRight size={18}/></button></div></div>
  <p className="calendar-count-note">{t('Booking counts exclude Cancelled and Rejected reservations.')}</p>
  <div className="calendar-grid-scroll"><div className="calendar-weekdays" aria-hidden="true">{days.slice(0,7).map(day=><span key={day}>{format(day,{weekday:'short'})}</span>)}</div>
  <div className={`calendar-date-grid calendar-${mode}`} role="group" aria-label={t('Choose a reservation date')}>{days.map(day=>{const bookings=grouped.get(day)??[],count=calendarCount(bookings);return <button type="button" key={day} className={`calendar-date${day.slice(0,7)!==anchor.slice(0,7)&&mode==='month'?' calendar-outside':''}`} aria-label={`${format(day,{dateStyle:'full'})}: ${count} ${t('reservations')}`} aria-pressed={selected===day} aria-current={day===today?'date':undefined} onClick={()=>select(day)}>{mode==='week'&&<span className="calendar-date-weekday">{format(day,{weekday:'short'})}</span>}<span className="calendar-date-number">{Number(day.slice(-2))}</span><span className="calendar-date-count">{count}<span> {t('bookings')}</span></span>{mode==='week'&&<span className="calendar-date-preview">{bookings.slice(0,2).map(r=><span key={r.id}>{r.reservation_time.slice(0,5)} <span>{r.customer_name}</span></span>)}</span>}</button>})}</div></div>
  <section className="calendar-day-reservations" aria-label={t('Reservations for selected date')}><div className="section-heading"><h3>{format(selected,{dateStyle:'full'})}</h3><span>{dayRows.length} {t('reservations')}</span></div>{dayRows.length?<ul>{dayRows.map(r=><li key={r.id}><button type="button" className="calendar-booking" onClick={()=>onSelect(r)}><time dateTime={`${r.reservation_date}T${r.reservation_time.slice(0,5)}:00+08:00`}><span className="calendar-booking-date">{r.reservation_date}{' '}</span>{r.reservation_time.slice(0,5)}</time><span className="calendar-booking-name">{r.customer_name}</span><span className="calendar-booking-guests">{r.guests} {t('guests')}</span>{isAdmin&&<span className="calendar-booking-outlet">{outletName(r.outlet_id)}</span>}<span className={`status status-${r.status.toLowerCase()}`}>{t(r.status)}</span><span className="sr-only">{t('View ↗')}</span></button></li>)}</ul>:<p className="calendar-empty" role="status">{t('No reservations for this date.')}</p>}</section>
 </section>;
}
