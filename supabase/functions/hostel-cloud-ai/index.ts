import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const respond = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {status, headers: cors});
const roles = ["admin","principal","warden","student","parent","worker"];
const staff = ["admin","principal","warden"];
const families = ["student","parent"];
const day = () => new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const array = (v: unknown): any[] => { if (!Array.isArray(v)) throw new Error("Unexpected records"); return v; };
const fail = (status: number) => { throw Object.assign(new Error("Request denied"), {status}); };

export async function answer(role: string, intent: string, ml: boolean, rpc: (name:string,args?:Record<string,unknown>)=>Promise<any>, permissions: Record<string,boolean>, now=day()):Promise<string> {
  const t = (en:string, mal:string) => ml ? mal : en;
  const allow = (list:string[]) => { if(!list.includes(role)) fail(403); };
  const permit = (name:string) => { if(role==="warden" && permissions[name]!==true) fail(403); };
  switch(intent) {
    case "help":
      return t("Use the suggested questions to check your authorized hostel records. To make changes, use the appropriate dashboard section. Contact Hostel Administration for account assistance.", "അനുവദിച്ച ഹോസ്റ്റൽ വിവരങ്ങൾ അറിയാൻ നിർദ്ദേശിച്ച ചോദ്യങ്ങൾ ഉപയോഗിക്കുക. മാറ്റങ്ങൾക്കായി ഡാഷ്‌ബോർഡിലെ ബന്ധപ്പെട്ട വിഭാഗം ഉപയോഗിക്കുക. അക്കൗണ്ട് സഹായത്തിന് ഹോസ്റ്റൽ അധികൃതരെ സമീപിക്കുക.");
    case "leave_help":
      allow(["student"]);
      return t("Open Leave Management, enter the dates, destination and reason, and submit the request. Follow its approval status there. The chatbot cannot approve leave.", "Leave Management തുറന്ന് തീയതികൾ, സ്ഥലം, കാരണം എന്നിവ നൽകി അപേക്ഷ സമർപ്പിക്കുക. അംഗീകാര നില അവിടെ പരിശോധിക്കാം. ചാറ്റ്ബോട്ടിന് ലീവ് അനുവദിക്കാനാവില്ല.");
    case "room_help":
      allow(["student"]);
      return t("Open My Room to see your allocation and request a new room when the option is available.", "My Room തുറന്ന് അനുവദിച്ച മുറി പരിശോധിക്കുക. ഓപ്ഷൻ ലഭ്യമാണെങ്കിൽ മുറി മാറ്റത്തിന് അപേക്ഷിക്കാം.");
    case "attendance": {
      allow(families);
      const [people, logs] = (await Promise.all([rpc("hc_my_linked_student_details"),rpc("hc_family_attendance")])).map(array);
      if(!people.length) return t("No linked student record. Ask Master to verify the account or guardian link.","വിദ്യാർത്ഥിയുടെ ലിങ്ക് ചെയ്ത വിവരങ്ങൾ ലഭ്യമല്ല. Master-നെ സമീപിക്കുക.");
      return people.map(p=>{
        const rows=logs.filter(r=>r.student_id===p.student_id);
        const present=rows.filter(r=>r.attendance_status==="present").length;
        const absent=rows.filter(r=>r.attendance_status==="absent").length;
        const name=role==="parent" ? String(p.full_name||t("Linked student","വിദ്യാർത്ഥി"))+"\n" : "";
        return name+t("Finalized days: "+rows.length+"\nPresent: "+present+" · Absent: "+absent+"\nAttendance: "+(rows.length?Math.round(present/rows.length*100)+"%":"Not available")+"\nApproved leave is not excluded.", "അന്തിമമാക്കിയ ദിവസങ്ങൾ: "+rows.length+"\nഹാജർ: "+present+" · അഭാവം: "+absent+"\nഹാജർ ശതമാനം: "+(rows.length?Math.round(present/rows.length*100)+"%":"ലഭ്യമല്ല")+"\nഅംഗീകരിച്ച ലീവ് ഒഴിവാക്കിയിട്ടില്ല.");
      }).join("\n\n");
    }
    case "room": {
      allow(families);
      if(role==="student"){
        const r=await rpc("hc_stage33_my_room");
        if(!r?.linked) return t("No linked student record. Contact Master.","വിദ്യാർത്ഥിയുടെ വിവരങ്ങൾ ലിങ്ക് ചെയ്തിട്ടില്ല. Master-നെ സമീപിക്കുക.");
        return t("Current room: "+(r.room||"Not assigned")+"\n"+(r.verified?"Verified":"Pending verification"),"നിലവിലെ മുറി: "+(r.room||"അനുവദിച്ചിട്ടില്ല")+"\n"+(r.verified?"സ്ഥിരീകരിച്ചു":"സ്ഥിരീകരണം ബാക്കി"))+(r.pending?"\n"+t("Room change requested: ","മുറി മാറ്റത്തിന് അപേക്ഷിച്ചത്: ")+String(r.pending.room||"—"):"");
      }
      const people=array(await rpc("hc_my_linked_student_details"));
      return people.length?people.map(p=>String(p.full_name||t("Linked student","വിദ്യാർത്ഥി"))+": "+String(p.room_number||t("Not assigned","അനുവദിച്ചിട്ടില്ല"))).join("\n"):t("No linked student record.","ലിങ്ക് ചെയ്ത വിദ്യാർത്ഥി വിവരങ്ങളില്ല.");
    }
    case "leaves": {
      allow([...families,...staff]);
      const rows=array(await rpc("hc_stage4_list_leaves"));
      const count=(s:string)=>rows.filter(r=>r.status===s).length;
      return t("Leave requests visible to your account: "+rows.length+"\nAwaiting parent: "+count("pending_parent")+"\nAwaiting final approval: "+count("pending_final")+"\nApproved: "+count("approved")+"\nRejected: "+(count("rejected_parent")+count("rejected_final"))+"\nOpen Leave Management for individual requests.", "നിങ്ങളുടെ അക്കൗണ്ടിൽ ലഭ്യമായ ലീവ് അപേക്ഷകൾ: "+rows.length+"\nരക്ഷിതാവിന്റെ അംഗീകാരം ബാക്കി: "+count("pending_parent")+"\nഅന്തിമ അംഗീകാരം ബാക്കി: "+count("pending_final")+"\nഅംഗീകരിച്ചത്: "+count("approved")+"\nനിരസിച്ചത്: "+(count("rejected_parent")+count("rejected_final"))+"\nവിശദാംശങ്ങൾക്ക് Leave Management തുറക്കുക.");
    }
    case "students": {
      allow(staff); permit("students_view");
      const n=role==="principal"?await rpc("hc_stage47_principal_student_count"):array(await rpc("hc_stage3_list_students")).length;
      if(n===null||n===""||!Number.isSafeInteger(Number(n))||Number(n)<0)throw Error("Count unavailable");
      return t("Student count: "+Number(n),"വിദ്യാർത്ഥികളുടെ എണ്ണം: "+Number(n));
    }
    case "today": {
      allow(staff); permit("students_view");
      if(role==="warden"&&!permissions.attendance_manage&&!permissions.attendance_correct)fail(403);
      if(role==="principal"){
        const data=await rpc("hc_principal_present_today");
        const n=Array.isArray(data)?data[0]:data;
        if(n==null)return t("Attendance has not been finalized today ("+now+").","ഇന്നത്തെ ഹാജർ അന്തിമമാക്കിയിട്ടില്ല ("+now+").");
        if(n===""||!Number.isSafeInteger(Number(n))||Number(n)<0)throw Error("Count unavailable");
        return t("Present today ("+now+"): "+Number(n),"ഇന്നത്തെ ഹാജർ ("+now+"): "+Number(n));
      }
      const session=array(await rpc("hc_stage32_get_session",{p_date:now}));
      if(!session.length)return t("Attendance has not been finalized today ("+now+").","ഇന്നത്തെ ഹാജർ അന്തിമമാക്കിയിട്ടില്ല ("+now+").");
      const rows=array(await rpc("hc_stage3_get_attendance",{p_date:now}));
      return t("Finalized attendance ("+now+")\nPresent: "+rows.filter(r=>r.status==="present").length+"\nAbsent: "+rows.filter(r=>r.status==="absent").length+"\nRecorded entries: "+rows.length,"അന്തിമ ഹാജർ ("+now+")\nഹാജർ: "+rows.filter(r=>r.status==="present").length+"\nഅഭാവം: "+rows.filter(r=>r.status==="absent").length+"\nരേഖകൾ: "+rows.length);
    }
    case "beds": {
      allow(["admin","warden"]); permit("students_view"); if(role==="warden"&&!permissions.room_verify&&!permissions.room_change_approve)fail(403);
      const [catalog, directory]=await Promise.all([rpc("hc45_rooms"),rpc("hc_stage3_list_students")]);
      const rooms=array(catalog?.rooms), students=array(catalog?.students), active=array(directory);
      const ids=new Set(active.map(s=>String(s.id)));
      let vacant=0;
      for(const r of rooms){
        if(!r.available)continue;
        const capacity=Number(r.capacity);
        if(!Number.isFinite(capacity)||capacity<0)throw Error("Capacity unavailable");
        const occupancy=active.filter(s=>s.room_number===r.label).length+students.filter(s=>!ids.has(String(s.id))&&s.room===r.label).length+Math.max(0,Number(r.reserved_occupants)||0);
        vacant+=Math.max(0,capacity-occupancy);
      }
      return t("Rooms: "+rooms.length+"\nAvailable beds: "+vacant+"\nIncludes reserved and inactive allocations in occupancy.","മുറികൾ: "+rooms.length+"\nലഭ്യമായ കിടക്കകൾ: "+vacant+"\nറിസർവ് ചെയ്തതും നിഷ്ക്രിയ അക്കൗണ്ടുകൾക്ക് അനുവദിച്ചതും കണക്കിലെടുത്തിട്ടുണ്ട്.");
    }
    case "approvals": {
      allow(["admin"]);
      const rows=array(await rpc("hc_master_users"));
      // Do not infer pending registrations from user-account status; use the existing review page.
      return t("Registered accounts visible to Master: "+rows.length+"\nOpen Registration approvals to review pending applications.","Master-ന് ലഭ്യമായ രജിസ്റ്റർ ചെയ്ത അക്കൗണ്ടുകൾ: "+rows.length+"\nബാക്കിയുള്ള അപേക്ഷകൾക്ക് Registration approvals തുറക്കുക.");
    }
    case "late": {
      allow([...families,...staff]);
      const rows=array(await rpc("hc_late_list_v39",{p_date:now}));
      return t("Late-entry records visible to your account for "+now+": "+rows.length+"\nOpen Late Entry for details.","നിങ്ങളുടെ അക്കൗണ്ടിൽ "+now+" തീയതിയിലെ ലഭ്യമായ വൈകിയെത്തൽ രേഖകൾ: "+rows.length+"\nവിശദാംശങ്ങൾക്ക് Late Entry തുറക്കുക.");
    }
    default: fail(400); return "";
  }
}

const intents = new Set(["help","leave_help","room_help","attendance","room","leaves","students","today","beds","approvals","late","ai_tips","general"]);
const tips = {en:"Keep a regular study routine, organize your materials, and ask your hostel staff for official guidance.",ml:"പഠനത്തിന് ഒരു ക്രമം പാലിക്കുക, പഠനസാമഗ്രികൾ ക്രമീകരിക്കുക, ഔദ്യോഗിക നിർദ്ദേശങ്ങൾക്ക് ഹോസ്റ്റൽ അധികൃതരെ സമീപിക്കുക."};

// Public chat is an explicit, separate mode. No hostel records are queried or
// appended to its prompt. This screen catches common identifiers, not every
// possible name or confidential detail; the user must use non-confidential text.
export function publicTextOk(text:unknown, max=600):text is string {
  if(typeof text!=="string"||!text.trim()||text.length>max)return false;
  const n=text.normalize("NFKC");
  return !/(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|\b(?:\d[ .()-]*){7,}\b|\beyJ[\w-]{12,}\.|\b(?:AIza|sb_secret_|sb_publishable_|gsk_|sk-)[\w-]{10,}|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:password|passcode|otp|access token|api key|student id|admission number|aadhar|aadhaar|phone number|email address|my name is|his name is|her name is|named student|private record)\b|പാസ്‌വേഡ്|ഫോൺ നമ്പർ|അഡ്മിഷൻ നമ്പർ)/iu.test(n);
}
export function validBody(body:any):boolean {
  if(!body||typeof body!=="object"||Array.isArray(body)||!intents.has(body.intent)||!["en","ml"].includes(body.language))return false;
  if(body.intent!=="general")return Object.keys(body).every(x=>["intent","language"].includes(x));
  if(Object.keys(body).some(x=>!["intent","language","message","history","publicOnly"].includes(x))||body.publicOnly!==true||!publicTextOk(body.message))return false;
  if(!Array.isArray(body.history)||body.history.length>4||body.history.length%2!==0)return false;
  return body.history.every((h:any,i:number)=>h&&Object.keys(h).every(k=>["role","text"].includes(k))&&h.role===(i%2===0?"user":"model")&&publicTextOk(h.text,i%2===0?600:1200));
}
if(import.meta.main) Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return respond({error:"Method not allowed"},405);
  const auth=req.headers.get("Authorization");
  if(!auth?.startsWith("Bearer "))return respond({error:"Sign in again"},401);
  try{
    const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_ANON_KEY");
    if(!url||!key)return respond({error:"Server configuration missing"},503);
    const client=createClient(url,key,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:{user},error}=await client.auth.getUser(auth.slice(7));
    if(error||!user) return respond({error:"Invalid session"},401);
    if(Number(req.headers.get("Content-Length")||"0")>18000)return respond({error:"Request too long"},400);
    const text=await req.text();
    if(text.length>6500)return respond({error:"Request too long"},400);
    let body;try{body=JSON.parse(text)}catch{return respond({error:"Invalid request"},400)}
    if(!validBody(body)){if(body?.intent==="general")return respond({reply:body.language==="ml"?"സ്വകാര്യ വിവരങ്ങൾ ഒഴിവാക്കി ഒരു പൊതുവായ ചോദ്യം ചോദിക്കുക.":"Please remove personal information, identifiers or credentials and ask a general question. You can clear the conversation if earlier messages contain sensitive details.",source:"Privacy guard"});return respond({error:"Unsupported request"},400);}
    const [profile,registration,status]=await Promise.all([
      client.from("profiles").select("role").eq("id",user.id).maybeSingle(),
      client.from("registration_requests").select("status").eq("user_id",user.id).maybeSingle(),
      client.rpc("hc_my_account_status")
    ]);
    if(profile.error||registration.error||status.error)return respond({error:"Unable to verify account"},503);
    const role=profile.data?.role;
    if(!roles.includes(role)|| (registration.data&&registration.data.status!=="approved") || !["active","approved"].includes(status.data))return respond({error:"Account access denied"},403);
    const rpc=async(name:string,args:Record<string,unknown>={})=>{const {data,error}=await client.rpc(name,args);if(error)throw error;return data;};
    const permissions:Record<string,boolean>={};
    if(role==="warden")for(const p of array(await rpc("hc_get_user_permissions",{p_user_id:user.id})))permissions[p.permission]=p.enabled===true;
    const ml=body.language==="ml";
    if(body.intent==="general"||body.intent==="ai_tips"){
      const feedback=(en:string,mal:string,source:string)=>respond({reply:ml?mal:en,source});
      const fallback=()=>body.intent==="ai_tips"?respond({reply:tips[body.language as "en"|"ml"],source:"Built-in guide"}):feedback("General AI is currently unavailable or its free quota has been reached. Your private hostel record queries still work. Please try again later.","General AI ഇപ്പോൾ ലഭ്യമല്ല അല്ലെങ്കിൽ സൗജന്യ പരിധി കഴിഞ്ഞു. ഹോസ്റ്റൽ വിവരങ്ങൾ ഇപ്പോഴും പരിശോധിക്കാം.","Built-in guide · AI unavailable");
      // Both flags are required; administrator must verify entire app eligibility
      // and approve public opt-in mode before deployment.
      if(Deno.env.get("HC_GEMINI_ENABLED")!=="true"||Deno.env.get("HC_GEMINI_PUBLIC_CHAT")!=="true")return fallback();
      if(body.intent==="ai_tips"&&(role!=="admin"||user.id!==Deno.env.get("AI_TEST_USER_ID")))return fallback();
      const apiKey=Deno.env.get("GEMINI_API_KEY"),model=Deno.env.get("GEMINI_MODEL"), serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if(!apiKey||!model||!serviceKey)return fallback();
      try{
        // Only quota bookkeeping uses the elevated key. No records are read.
        const quotaClient=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
        const quota=await quotaClient.rpc("hc_ai_reserve_quota",{p_user_id:user.id});
        if(quota.error||quota.data!==true)return fallback();
        const contents=body.intent==="general"?[...body.history.map((h:any)=>({role:h.role,parts:[{text:h.text}]})),{role:"user",parts:[{text:body.message}]}]:[{role:"user",parts:[{text:"Give three short, generic college study-organization tips."}]}];
        const instruction="You are Cloud AI, a general informational assistant for adult college hostel users. Help with non-confidential academic, hostel administration and general guidance. Be concise, friendly and accurate. Use "+(ml?"Malayalam; understandable common English terms are fine.":"English, or match Malayalam/Manglish if the user uses it.")+" You do not have access to actual hostel records, identities, policies, accounts or tools. Never make up attendance, leave, room, student counts, contact details or rules. Tell the user to switch to Hostel records mode for institutional information. Do not request or disclose confidential or identifying data. Do not give medical, legal or financial advice; direct the user to a qualified professional. Avoid unsafe content. Say when uncertain.";
        const result=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":apiKey},signal:AbortSignal.timeout(15000),body:JSON.stringify({systemInstruction:{parts:[{text:instruction}]},contents,generationConfig:{temperature:0.5,maxOutputTokens:768}})});
        if(!result.ok)return fallback();
        const data=await result.json();
        const reply=data.candidates?.[0]?.content?.parts?.filter((p:any)=>!p.thought).map((p:any)=>p.text||"").join("").trim();
        if(!reply)return fallback();
        return respond({reply:reply.slice(0,4000),source:"Gemini · general assistance"});
      }catch{return fallback();}
    }
    const reply=await answer(role,body.intent,ml,rpc,permissions);
    return respond({reply,source:["help","leave_help","room_help"].includes(body.intent)?"Built-in guide":"Live Supabase data"});
  }catch(e:any){return respond({error:e?.status===403?"Not permitted for your account":"Unable to retrieve this information. Use the dashboard or try again."},e?.status===403?403:e?.status===400?400:502);}
});
