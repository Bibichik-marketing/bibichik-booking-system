import * as webpush from 'web-push';
import {pushSubscriptionSchema,pushMessage} from './staff-push';
type Rpc=(name:string,args:unknown)=>Promise<unknown>;
type Lease={id:string;lease:string;channel?:'reminder'};type Job={eventId:string;kind:string;language:string;reservationId?:string|null;customerName?:string|null;subscription:unknown};
export async function deliverStaffPush(rpc:Rpc,env:Record<string,string|undefined>,send:typeof webpush.sendNotification=webpush.sendNotification){
 if(env.STAFF_PUSH_ENABLED!=='true'||!env.STAFF_PUSH_VAPID_PUBLIC_KEY||!env.STAFF_PUSH_VAPID_PRIVATE_KEY||!env.STAFF_PUSH_VAPID_SUBJECT)throw Error('Push disabled');
 const leases=await rpc('staff_push_claim_v1',{batch_size:5}) as Lease[];if(!Array.isArray(leases)||leases.length>5)throw Error('Invalid batch');let sent=0,failed=0;
 for(const lease of leases){const prepare=lease.channel==='reminder'?'staff_push_reminder_prepare_v1':'staff_push_prepare_v1';const finish=lease.channel==='reminder'?'staff_push_reminder_finish_v1':'staff_push_finish_v1';const job=await rpc(prepare,{delivery_id:lease.id,lease_token:lease.lease}) as Job|null;if(!job){await rpc(finish,{delivery_id:lease.id,lease_token:lease.lease,result:'drop'});continue;}
 const parsed=pushSubscriptionSchema.safeParse(job.subscription);if(!parsed.success){failed++;await rpc(finish,{delivery_id:lease.id,lease_token:lease.lease,result:'drop'});continue;}
 let result='sent';try{await send(parsed.data,JSON.stringify(pushMessage(job.kind,job.language,job.eventId,job.reservationId,job.customerName)),{TTL:60,urgency:'high',timeout:4000,vapidDetails:{subject:env.STAFF_PUSH_VAPID_SUBJECT,publicKey:env.STAFF_PUSH_VAPID_PUBLIC_KEY,privateKey:env.STAFF_PUSH_VAPID_PRIVATE_KEY}});sent++;}catch(error){const status=typeof error==='object'&&error!==null&&'statusCode' in error?Number(error.statusCode):0;result=[404,410].includes(status)?'gone':status>=400&&status<500&&status!==429?'drop':'retry';failed++;}
 await rpc(finish,{delivery_id:lease.id,lease_token:lease.lease,result});}
 return {sent,failed};
}
