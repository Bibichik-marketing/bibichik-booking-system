export function paginateStaff<T>(rows:readonly T[],requestedPage:number,pageSize:6|10){
 const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
 const page=Math.min(totalPages,Math.max(1,Math.floor(requestedPage)||1));
 const offset=(page-1)*pageSize;
 return {page,totalPages,items:rows.slice(offset,offset+pageSize),start:rows.length?offset+1:0,end:Math.min(offset+pageSize,rows.length)};
}


// Sort the full filtered list before slicing pages; never reorder shared API rows.
export function sortStaffReservations<T extends {id:string;created_at?:string;reservation_date:string;reservation_time:string}>(rows:readonly T[],view:string):T[]{
 const arrival=(a:T,b:T)=>a.reservation_date.localeCompare(b.reservation_date)||a.reservation_time.localeCompare(b.reservation_time)||a.id.localeCompare(b.id);
 const submitted=(row:T)=>{const value=Date.parse(row.created_at??'');return Number.isFinite(value)?value:0};
 return [...rows].sort((a,b)=>view==='Overview'?submitted(b)-submitted(a)||arrival(a,b):arrival(a,b));
}
