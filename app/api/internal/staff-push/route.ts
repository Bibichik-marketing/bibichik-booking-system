import {timingSafeEqual} from 'node:crypto';
import {bookingRpc} from '@/lib/reservation-db';
import {deliverStaffPush} from '@/lib/staff-push-worker';
export const runtime='nodejs';export const maxDuration=25;
export async function POST(request:Request){const secret=process.env.STAFF_PUSH_WORKER_SECRET;const provided=request.headers.get('authorization')??'';if(process.env.STAFF_PUSH_ENABLED!=='true'||!secret||secret.length<32)return Response.json({error:'Disabled'},{status:503});const expected='Bearer '+secret;const received=Buffer.from(provided),known=Buffer.from(expected);if(received.length!==known.length||!timingSafeEqual(received,known))return Response.json({error:'Denied'},{status:401});try{return Response.json(await deliverStaffPush(bookingRpc,process.env),{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({error:'Delivery unavailable'},{status:503,headers:{'Cache-Control':'no-store'}})}}
