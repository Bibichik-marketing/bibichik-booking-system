export type SummaryBooking = {reservation_date:string;status:string;guests:number;pending_expires_at?:string};

// Uses only the already-authorized rows returned to the dashboard.
export function staffSummary(rows:readonly SummaryBooking[],view:string,now:Date){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const todaysRows=rows.filter(row=>row.reservation_date===today);
 const activePending=rows.filter(row=>row.status==='Pending'&&(!row.pending_expires_at||Date.parse(row.pending_expires_at)>now.getTime()));
 const todayView=view==="Today's reservations";
 return {
  bookings:(todayView?todaysRows.filter(row=>row.status!=='Cancelled'):todaysRows).length,
  guests:todaysRows.filter(row=>!['Declined','Cancelled','No-show'].includes(row.status)).reduce((total,row)=>total+row.guests,0),
  pending:(todayView?activePending.filter(row=>row.reservation_date===today):activePending).length,
  arrivedGuests:todaysRows.filter(row=>row.status==='Completed').reduce((total,row)=>total+row.guests,0),
  confirmed:(todayView?todaysRows:rows).filter(row=>row.status==='Confirmed').length,
 };
}
