import {z} from 'zod';
import {staffToken,supabaseRequest} from '@/lib/staff';
import {sameOrigin,readJson,allowSubmission} from '@/lib/http-security';
import {staffPushEnabled,pushSubscriptionSchema} from '@/lib/staff-push';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
export async function GET(){try{const token=await staffToken();if(!staffPushEnabled(process.env))return Response.json({enabled:false,acknowledgedIds:[]},{headers});const state=await supabaseRequest('/rest/v1/rpc/staff_push_state_v1',token,{});const publicKey=process.env.STAFF_PUSH_VAPID_PUBLIC_KEY;return Response.json({...state,enabled:state.enabled===true&&!!publicKey,publicKey:state.enabled===true?publicKey:undefined},{headers})}catch{return Response.json({error:'Staff notifications unavailable'},{status:401,headers})}}
export async function POST(request:Request){if(!sameOrigin(request)||!allowSubmission(request,"staff-push"))return Response.json({error:'Request denied'},{status:403,headers});try{const token=await staffToken();if(!staffPushEnabled(process.env))return Response.json({enabled:false},{status:503,headers});const body=await readJson(request);const action=z.discriminatedUnion('action',[z.object({action:z.literal('subscribe'),subscription:pushSubscriptionSchema,language:z.enum(['en','zh','ms'])}).strict(),z.object({action:z.literal('unsubscribe'),endpoint:pushSubscriptionSchema.shape.endpoint}).strict(),z.object({action:z.literal('acknowledge'),ids:z.array(z.string().uuid()).min(1).max(100)}).strict(),z.object({action:z.literal('test'),endpoint:pushSubscriptionSchema.shape.endpoint}).strict()]).parse(body);
 if(action.action==='subscribe')await supabaseRequest('/rest/v1/rpc/staff_push_subscribe_v1',token,{subscription:action.subscription,language:action.language});
 if(action.action==='unsubscribe')await supabaseRequest('/rest/v1/rpc/staff_push_unsubscribe_v1',token,{endpoint:action.endpoint});
 if(action.action==='acknowledge')await supabaseRequest('/rest/v1/rpc/staff_push_ack_v1',token,{booking_ids:action.ids});
 if(action.action==='test')await supabaseRequest('/rest/v1/rpc/staff_push_test_v1',token,{endpoint:action.endpoint});
 return Response.json({ok:true},{headers});}catch{return Response.json({error:'Staff notification request denied'},{status:400,headers})}}
