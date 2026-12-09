export type CalendarBooking={id:string;reservation_date:string;reservation_time:string;customer_name:string;guests:number;outlet_id:string;status:string;archived_at?:string|null;archived?:boolean};
// reservation_date is already the Malaysia calendar date supplied by the authenticated API.
// Use UTC only for arithmetic on these date-only keys, never the browser's local timezone.
export function calendarDate(key:string){return new Date(`${key}T12:00:00Z`)}
export function shiftDay(key:string,days:number){const d=calendarDate(key);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export function shiftMonth(key:string,months:number){const d=calendarDate(key);d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);return d.toISOString().slice(0,10)}
export function weekStart(key:string){return shiftDay(key,-((calendarDate(key).getUTCDay()+6)%7))}
export function calendarDays(key:string,mode:'month'|'week'){
 if(mode==='week'){const start=weekStart(key);return Array.from({length:7},(_,i)=>shiftDay(start,i))}
 const first=key.slice(0,7)+'-01',start=weekStart(first),next=shiftMonth(first,1);
 const days=(calendarDate(next).getTime()-calendarDate(start).getTime())/86400000;
 return Array.from({length:Math.ceil(days/7)*7},(_,i)=>shiftDay(start,i));
}
export function calendarRows<T extends CalendarBooking>(rows:readonly T[],allowedOutlets:readonly string[],outlet:string){
 return rows.filter(r=>allowedOutlets.includes(r.outlet_id)&&(!outlet||r.outlet_id===outlet)&&!r.archived_at&&r.archived!==true);
}
export function groupCalendar<T extends CalendarBooking>(rows:readonly T[]){
 const groups=new Map<string,T[]>();
 for(const row of rows){const day=groups.get(row.reservation_date)??[];day.push(row);groups.set(row.reservation_date,day)}
 for(const day of groups.values())day.sort((a,b)=>a.reservation_time.localeCompare(b.reservation_time)||a.customer_name.localeCompare(b.customer_name)||a.id.localeCompare(b.id));
 return groups;
}
export function calendarCount(rows:readonly CalendarBooking[]){return rows.filter(r=>!['Cancelled','Rejected','Declined'].includes(r.status)&&!r.archived_at&&r.archived!==true).length}
