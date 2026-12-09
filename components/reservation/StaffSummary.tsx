import {CalendarDays,Users,Clock,CheckCircle2} from 'lucide-react';
import {staffSummary,type SummaryBooking} from '@/lib/staff-summary';
export default function StaffSummary({rows,view,now,t}:{rows:readonly SummaryBooking[];view:string;now:Date;t:(key:string)=>string}){
 const totals=staffSummary(rows,view,now);
 const todayView=view==="Today's reservations";
 const cards=view==='Pending approvals'?[{Icon:Clock,label:'Awaiting approval',value:totals.pending}]:view==='Overview'?[
  {Icon:CalendarDays,label:"Today's Reservations",value:totals.bookings},
  {Icon:CalendarDays,label:'Upcoming Reservations',value:totals.upcoming},
  {Icon:Clock,label:'Pending Approval',value:totals.pending},
  {Icon:Users,label:'Total Guests Today',value:totals.totalGuestsToday},
 ]:todayView?[
  {Icon:CalendarDays,label:'Pending Reservations',value:totals.pendingReservations},
  {Icon:CheckCircle2,label:'Completed Reservations',value:totals.completedReservations},
  {Icon:Users,label:'Expected Guests',value:totals.guests},
  {Icon:Clock,label:'Pending Approval',value:totals.pending},
 ]:[
  {Icon:CalendarDays,label:"Today's bookings",value:totals.bookings},
  {Icon:Users,label:'Expected guests',value:totals.guests},
  {Icon:Clock,label:'Awaiting approval',value:totals.pending},
  {Icon:CheckCircle2,label:'Confirmed',value:totals.confirmed},
 ];
 return <section className={`staff-stats${view==='Pending approvals'?' staff-stats-single':''}`}>{cards.map(({Icon,label,value})=><article key={label}><Icon size={18}/><p>{t(label)}</p><strong>{String(value).padStart(2,'0')}</strong></article>)}</section>;
}
