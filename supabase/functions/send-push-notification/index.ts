import { GoogleAuth } from 'npm:google-auth-library@9';
import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async req => {
 const reply=(body:unknown,status=200)=>Response.json(body,{status});
 const secret=Deno.env.get('HC_PUSH_SECRET');
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 if(!secret||req.headers.get('x-hc-push-secret')!==secret)return reply({error:'Unauthorized'},401);
 try {
 const credentials=JSON.parse(Deno.env.get('FIREBASE_SERVICE_ACCOUNT')!);
 const auth=new GoogleAuth({credentials,scopes:['https://www.googleapis.com/auth/firebase.messaging']});
 const access=(await (await auth.getClient()).getAccessToken()).token;
 if(!access)throw Error('Authentication failed');
 const body=await req.json();
 if(body.test===true)return reply({success:true,message:'Firebase authentication successful'});
 if(body.dispatch!==true)return reply({error:'Invalid operation'},400);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const check=(r:any)=>{if(r.error)throw Error(r.error.message);return r.data;};
 const jobs=check(await db.rpc('hc53_claim'));
 let sent=0,failed=0;
 for(const job of jobs){try{
 const n=check(await db.from('hc_notifications').select('user_id').eq('id',job.notification_id).single());
 const blocked=check(await db.from('hc_account_status').select('user_id').eq('user_id',n.user_id).eq('status','blocked').maybeSingle());
 const devices=blocked?[]:check(await db.from('hc_push_devices').select('token').eq('user_id',n.user_id));
 let retry=false;
 for(const d of devices){
 const res=await fetch(`https://fcm.googleapis.com/v1/projects/${credentials.project_id}/messages:send`,{method:'POST',headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json'},body:JSON.stringify({message:{token:d.token,data:{notification_id:job.notification_id},webpush:{headers:{TTL:'3600'}},android:{priority:'high'}}}),signal:AbortSignal.timeout(10000)});
 if(res.ok){sent++;continue;}
 const err=await res.json().catch(()=>({}));
 if(err.error?.details?.some((x:any)=>x.errorCode==='UNREGISTERED'))check(await db.from('hc_push_devices').delete().eq('token',d.token).eq('user_id',n.user_id));else retry=true;
 }
 if(retry){failed++;continue;}
 check(await db.from('hc53_push_queue').update({completed_at:new Date().toISOString()}).eq('notification_id',job.notification_id));
 }catch{failed++;}}
 return reply({success:true,claimed:jobs.length,sent,failed});
 }catch{return reply({error:'Dispatcher failed'},500);}
});
