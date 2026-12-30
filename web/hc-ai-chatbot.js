/* Hostel Cloud 6.2.1 — conversational assistant, separate private and public modes. */
(()=>{
  const db=window.hcClient, dash=document.getElementById("dashboard");
  if(!db||!dash)return;
  const labels={admin:"Master",principal:"Principal",warden:"Warden",student:"Student",parent:"Parent",worker:"Worker"};
  const options={
    admin:["students","today","leaves","beds","approvals","late","help"],
    principal:["students","today","leaves","late","help"],
    warden:["students","today","leaves","beds","late","help"],
    student:["attendance","room","leaves","late","leave_help","room_help","help"],
    parent:["attendance","room","leaves","late","help"],
    worker:["help"]
  };
  const words={
    students:["Total students","വിദ്യാർത്ഥികളുടെ എണ്ണം","student count","how many students","total students"],
    today:["Today's attendance","ഇന്നത്തെ ഹാജർ","attendance today","present today","absent today","attendance report","today's attendance","how many students are absent today"],
    leaves:["Leave status","ലീവ് നില","pending leaves","my leave status","is my leave approved","leave requests","leave status","child's leave status"],
    beds:["Available beds","ലഭ്യമായ കിടക്കകൾ","room availability","available rooms","available beds","vacant beds"],
    approvals:["Registered accounts","രജിസ്റ്റർ ചെയ്ത അക്കൗണ്ടുകൾ","registered accounts","total accounts","user count"],
    late:["Today's late entry","ഇന്നത്തെ വൈകിയെത്തൽ","late entry","late entry status","today's late entry"],
    attendance:["Attendance summary","ഹാജർ സംഗ്രഹം","my attendance","my attendance percentage","attendance summary","attendance","what is my attendance","child's attendance","my child's attendance","എന്റെ ഹാജർ"],
    room:["Room details","മുറി വിവരങ്ങൾ","my room","my room number","room details","what is my room number","child's room","എന്റെ മുറി"],
    leave_help:["How to apply for leave","ലീവിന് എങ്ങനെ അപേക്ഷിക്കാം","how do i apply for leave","how to apply for leave"],
    room_help:["How to change room","മുറി എങ്ങനെ മാറ്റാം","how to change room","request room change"],
    help:["Dashboard help","സഹായം","help","hello","hi","contact warden","dashboard help","ഹായ്"],
    ai_tips:["Study tips · AI pilot","പഠന നിർദ്ദേശങ്ങൾ","study tips","ai tips","study tips · ai pilot"]
  };
  const normalize=s=>s.trim().toLowerCase().replace(/[?!.]+$/g,"").replace(/\s+/g," ");
  // Map natural phrases locally. Never send private-mode text to the provider.
  function findIntent(q, role, previous=null) {
    const n=normalize(q).replace(/[’]/g,"'").replace(/[,;:]/g," ");
    const allowed=options[role]||[];
    const available=id=>allowed.includes(id)?id:null;
    const exact=allowed.find(id=>words[id].some(w=>normalize(w)===n));
    if(exact)return exact;
    if(/^(?:what is hostel cloud|what is cloud ai|who are you|what can you do|hello there|good morning|good evening|hostel cloud എന്താണ്)$/.test(n))return "about";
    if(/^(?:again|refresh(?: it)?|check again|what about now|പുതുക്കുക)$/.test(n)&&previous&&allowed.includes(previous))return previous;
    if(/\b(?:yesterday|tomorrow|last (?:week|month|year)|next (?:week|month|year)|on \d|for \d|student id|admission number|named|specific student|which (?:student|students|room|rooms)|who (?:is|was|are) (?:absent|present|on leave)|list (?:all )?(?:students|names))\b|\d{2,}/i.test(n))return null;
    if(/\b(?:delete|remove|cancel|approve|reject|change|edit|update|mark|add|create|reset|submit)\b/.test(n)&&!/\b(?:how|guide|status|approved|request)\b/.test(n))return null;
    if(/(?:how (?:do|can|to)|where|steps|എങ്ങനെ|engane).{0,45}(?:apply|request|submit|അപേക്ഷ|apply chey).{0,45}(?:leave|ലീവ്|അവധി)|(?:leave|ലീവ്|അവധി).{0,45}(?:apply|അപേക്ഷ|engane|എങ്ങനെ)/.test(n))return available("leave_help");
    if(/(?:how (?:do|can|to)|where|steps|എങ്ങനെ|engane).{0,45}(?:room|മുറി)/.test(n)&&/(?:change|request|മാറ്റ|maatta)/.test(n))return available("room_help");
    if(/\b(?:late entry|late-entry|late arrival|late permission)\b|വൈകി|late aayi/.test(n))return available("late");
    if(/\b(?:leave|leaves|leave status|permission request)\b|ലീവ്|അവധി/.test(n))return available("leaves");
    if(/(?:available|availability|vacant|empty|free|remaining|ഒഴിഞ്ഞ|ലഭ്യ|ozhinja).*(?:bed|room|കിടക്ക|മുറി)|(?:beds?|rooms?|കിടക്ക|മുറി).*(?:available|availability|vacant|empty|free|remaining|ഒഴിഞ്ഞ|ലഭ്യ)/.test(n))return available("beds");
    if(/\b(?:attendance|present|absent|hajar|hajer)\b|ഹാജർ|ഹാജര്|ഹാജര|അഭാവം/.test(n))return available("attendance")||available("today");
    if(/\b(?:room|room number|allocation)\b|മുറി|room number entha/.test(n))return available("room");
    if(/(?:how many|count|total|number of|registered|ethra|ത്ര|എണ്ണം).*(?:students?|residents?|inmates?|വിദ്യാർത്ഥി|കുട്ടി|kuttikal)|(?:students?|residents?|വിദ്യാർത്ഥി|കുട്ടി|kuttikal).*(?:count|total|ethra|എത്ര|എണ്ണം)/.test(n))return available("students");
    if(/(?:registered|total|number of|how many|count).*(?:accounts?|users?)|(?:accounts?|users?).*(?:count|total|registered)/.test(n))return available("approvals");
    if(/^(?:thanks|thank you|thankyou|ok|okay|നന്ദി)$/.test(n))return "thanks";
    return null;
  }
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const root=el("div","hc-ai-root");root.hidden=true;
  root.innerHTML='<button type="button" class="hc-ai-launch" aria-label="Open Hostel Cloud assistant" aria-expanded="false" aria-controls="hc-ai-panel"><span aria-hidden="true">✦</span><span>Cloud AI</span></button><section id="hc-ai-panel" class="hc-ai-panel" hidden role="region" aria-label="Hostel Cloud assistant"><header class="hc-ai-head"><div class="hc-ai-avatar" aria-hidden="true">✦</div><div class="hc-ai-heading"><strong>Cloud AI</strong><small data-role>Hostel Cloud Assistant</small></div><button type="button" data-clear aria-label="Clear conversation" title="Clear conversation">↻</button><button type="button" data-close aria-label="Close assistant" title="Close assistant">×</button></header><div class="hc-ai-toolbar"><span><i></i> <span data-status>Private hostel assistant</span></span><select aria-label="Response language"><option value="en">English</option><option value="ml">മലയാളം</option></select></div><div class="hc-ai-modes"><button type="button" data-mode="private" aria-pressed="true">Hostel records</button><button type="button" data-mode="general" aria-pressed="false">General AI ✦</button></div><div class="hc-ai-log" role="log" aria-live="polite" aria-relevant="additions"></div><div class="hc-ai-quick" aria-label="Suggested questions"></div><div class="hc-ai-note">Private mode • Your text stays on this device.</div><form class="hc-ai-form"><input aria-label="Ask a hostel question" maxlength="600" placeholder="Ask about hostel services…" autocomplete="off" required><button type="submit" aria-label="Send question">➤</button></form></section>';
  document.body.append(root);
  const $=s=>root.querySelector(s), launch=$(".hc-ai-launch"), panel=$(".hc-ai-panel"), log=$(".hc-ai-log"), quick=$(".hc-ai-quick"), form=$("form"), input=$("input"), send=$('[type="submit"]'), lang=$("select");
  let role="",userId=null,epoch=0,busy=false,mode="private",previous=null,history=[];
  const activeRole=()=>dash.classList.contains("active")&&!document.documentElement.dataset.sessionChecking&&labels[document.body.dataset.hcDashboardRole]?document.body.dataset.hcDashboardRole:"";
  const tr=(en,ml)=>lang.value==="ml"?ml:en;
  const labelFor=id=>words[id][lang.value==="ml"?1:0];
  const bubble=(text,who,source)=>{const block=el("div","hc-ai-message "+who);if(source)block.append(el("small","hc-ai-source",source));block.append(el("div","hc-ai-text",text));log.append(block);while(log.children.length>40)log.firstChild.remove();log.scrollTop=log.scrollHeight;};
  function buttons(){quick.replaceChildren();if(mode==="general")return;for(const id of options[role]||[]){const b=el("button","hc-ai-chip",labelFor(id));b.type="button";b.disabled=busy;b.onclick=()=>ask(id,labelFor(id));quick.append(b);}}
  function setBusy(v){busy=v;send.disabled=v;input.disabled=v;buttons();}
  function clear(){epoch++;history=[];previous=null;setBusy(false);$("[data-status]").textContent=tr("Private hostel assistant","സ്വകാര്യ ഹോസ്റ്റൽ സഹായി");log.replaceChildren();input.value="";if(role)bubble(mode==="private"?tr("Hello! Ask about hostel records in your own words. For general questions, choose General AI.","നമസ്കാരം! ഹോസ്റ്റൽ വിവരങ്ങൾ സ്വന്തം വാക്കുകളിൽ ചോദിക്കാം. പൊതുവായ ചോദ്യങ്ങൾക്ക് General AI തിരഞ്ഞെടുക്കുക."):tr("Ask a general, non-confidential question. This mode uses Google Gemini and does not have access to your hostel records.","സ്വകാര്യതയില്ലാത്ത പൊതുവായ ചോദ്യങ്ങൾ ചോദിക്കുക. ഈ മോഡ് Google Gemini ഉപയോഗിക്കുന്നു; ഹോസ്റ്റൽ രേഖകൾ ലഭ്യമല്ല."),"assistant");}
  function close(focus=false){panel.hidden=true;launch.setAttribute("aria-expanded","false");if(focus&&!root.hidden)launch.focus();}
  function sync(){const next=activeRole();if(next===role)return;role=next;setMode("private",true);close();root.hidden=!role;$("[data-role]").textContent=role?labels[role]+" · Hostel Cloud":"";clear();}
  function invalidate(){role="";userId=null;setMode("private",true);close();root.hidden=true;clear();}
  launch.onclick=()=>{if(!activeRole())return;if(!panel.hidden){close(true);return;}panel.hidden=false;launch.setAttribute("aria-expanded","true");input.focus();};
  $("[data-close]").onclick=()=>close(true);
  $("[data-clear]").onclick=clear;
  root.addEventListener("keydown",e=>{if(e.key==="Escape"&&!panel.hidden)close(true);});
  function updateModeUI(){
    root.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===mode)));
    $(".hc-ai-note").textContent=mode==="private"?tr("Private mode • Text stays on this device; only question types go to Supabase.","സ്വകാര്യ മോഡ് • ചോദ്യത്തിന്റെ തരം മാത്രം Supabase-ലേക്ക് അയയ്ക്കും."):tr("General AI • Messages go to Google and may improve its products. Never enter confidential data.","General AI • സന്ദേശങ്ങൾ Google-ലേക്ക് അയക്കും. സ്വകാര്യ വിവരങ്ങൾ നൽകരുത്.");
    input.placeholder=mode==="private"?tr("Ask about hostel services…","ഹോസ്റ്റൽ സേവനങ്ങളെക്കുറിച്ച് ചോദിക്കുക…"):tr("Ask a general question…","ഒരു പൊതുവായ ചോദ്യം ചോദിക്കുക…");
  }
  function setMode(next,quiet=false){
    if(next===mode&&!quiet)return;
    if(next==="general"&&!quiet&&!window.confirm("General AI sends your messages and recent General AI conversation to Google Gemini. Free-tier content may be used to improve Google products. Never share names, IDs, contact details, passwords or confidential records. Continue?"))return;
    mode=next;updateModeUI();if(!quiet)clear();
  }
  root.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{if(!busy)setMode(b.dataset.mode);});
  lang.onchange=()=>{buttons();updateModeUI();};
  form.onsubmit=e=>{
    e.preventDefault();const q=input.value.trim();if(!q||busy)return;input.value="";
    if(mode==="general"){
      const local=findIntent(q,role,previous);
      if(local&&!["about","thanks","help"].includes(local)){
        bubble(tr("This sounds like a hostel record question. Switch to Hostel records to check your live data privately.","ഇത് ഹോസ്റ്റൽ രേഖകളെക്കുറിച്ചുള്ള ചോദ്യമാണ്. സ്വകാര്യമായി പരിശോധിക്കാൻ Hostel records തിരഞ്ഞെടുക്കുക."),"assistant","Privacy guide");return;
      }
      ask("general",q);return;
    }
    const id=findIntent(q,role,previous);
    if(id==="about"||id==="thanks"){bubble(q,"user");bubble(id==="about"?tr("Hostel Cloud is a digital college hostel management system for attendance, leave, room allocation and communication. I can help with records available to your role.","Hostel Cloud ഹാജർ, ലീവ്, മുറി അനുവദിക്കൽ, ആശയവിനിമയം എന്നിവയ്ക്കുള്ള ഡിജിറ്റൽ ഹോസ്റ്റൽ സംവിധാനമാണ്."):tr("You're welcome!","സന്തോഷം!"),"assistant","Hostel Cloud guide");return;}
    if(!id){bubble(tr("I can help with the hostel summaries shown below. For general, non-confidential questions, select General AI. For a specific student, date or individual record, use your dashboard.","താഴെയുള്ള ഹോസ്റ്റൽ വിവരങ്ങൾ ചോദിക്കാം. പൊതുവായ ചോദ്യങ്ങൾക്ക് General AI തിരഞ്ഞെടുക്കുക. വ്യക്തിഗത വിവരങ്ങൾക്ക് ഡാഷ്‌ബോർഡ് ഉപയോഗിക്കുക."),"assistant","Hostel Cloud guide");return;}
    ask(id,q);
  };
  async function ask(id,display){
    if(busy||activeRole()!==role||(id==="general"?mode!=="general":!(options[role]||[]).includes(id)))return;
    const token=epoch, askedRole=role, language=lang.value;
    bubble(display,"user");setBusy(true);$("[data-status]").textContent=tr("Checking…","പരിശോധിക്കുന്നു…");
    const pending=el("div","hc-ai-message assistant hc-ai-pending",tr("Getting your answer…","മറുപടി തയ്യാറാക്കുന്നു…"));log.append(pending);log.scrollTop=log.scrollHeight;
    try{
      const {data:{session},error:authError}=await db.auth.getSession();
      if(authError||!session)throw Error("Session expired");
      if(token!==epoch||activeRole()!==askedRole)return;
      const payload=id==="general"?{intent:id,language,message:display,history:history.slice(-4),publicOnly:true}:{intent:id,language};
      const {data,error}=await db.functions.invoke("hostel-cloud-ai",{body:payload,headers:{Authorization:"Bearer "+session.access_token}});
      if(token!==epoch||activeRole()!==askedRole)return;
      if(error||typeof data?.reply!=="string"){
        let status=error?.context?.status;
        if(status===401)throw Error("Session expired");
        if(status===403)throw Error("Access restricted");
        throw Error("Service unavailable");
      }
      bubble(data.reply,"assistant",String(data.source||"Hostel Cloud"));
      if(id==="general"&&data.source==="Gemini · general assistance"){history.push({role:"user",text:display},{role:"model",text:data.reply.slice(0,1200)});history=history.slice(-4);}
      else if(id!=="general")previous=id;
    }catch(e){
      if(token!==epoch||activeRole()!==askedRole)return;
      const message=e.message==="Session expired"?tr("Please sign out and sign in again.","വീണ്ടും സൈൻ ഇൻ ചെയ്യുക."):e.message==="Access restricted"?tr("Your account does not have permission for this information.","ഈ വിവരങ്ങൾക്ക് നിങ്ങളുടെ അക്കൗണ്ടിന് അനുമതിയില്ല."):tr("The assistant service is unavailable. Use your dashboard or try again later.","സഹായി ഇപ്പോൾ ലഭ്യമല്ല. ഡാഷ്‌ബോർഡ് ഉപയോഗിക്കുകയോ പിന്നീട് ശ്രമിക്കുകയോ ചെയ്യുക.");
      bubble(message,"assistant","Hostel Cloud");
    }finally{
      pending.remove();
      if(token===epoch&&activeRole()===askedRole){setBusy(false);$("[data-status]").textContent=tr("Private hostel assistant","സ്വകാര്യ ഹോസ്റ്റൽ സഹായി");}
    }
  }
  new MutationObserver(sync).observe(dash,{attributes:true,attributeFilter:["class"]});
  new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:["data-hc-dashboard-role"]});
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:["data-session-checking"]});
  db.auth.onAuthStateChange((event,session)=>{
    const id=session?.user?.id||null;
    if(event==="SIGNED_OUT"||event==="PASSWORD_RECOVERY"||userId&&userId!==id)invalidate();
    userId=id;
  });
  updateModeUI();sync();
})();
