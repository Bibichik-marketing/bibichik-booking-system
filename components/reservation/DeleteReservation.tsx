"use client";
type Props={canArchive:boolean;booking:{reference:string;status:string;row_version?:number;archive_eligible?:boolean};busy:boolean;t:(key:string)=>string;onArchive:()=>void};
export default function DeleteReservation({canArchive,booking,busy,t,onArchive}:Props){
 if(!canArchive)return null;
 return <button className="staff-delete-button" disabled={busy||!booking.row_version} onClick={()=>{if(confirm(`${t("Delete reservation")} ${booking.reference}?\n${t("This archives the reservation and preserves its audit history. Active reservations are cancelled and remaining capacity is released.")}`))onArchive()}}>{t("Delete")}</button>;
}
