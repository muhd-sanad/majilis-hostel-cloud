/* Stage 4: leave requests, approvals, movement. All writes authorized by Supabase RPCs. */
(()=>{
 const cfg=window.HOSTEL_SUPABASE;if(!window.supabase||!cfg?.url||!cfg?.publishableKey)return;
 const db=window.hcClient;
 const dashboard=document.querySelector('#dashboard .reading');if(!dashboard)return;
 const shell=document.createElement('section');shell.className='hc-workspace';shell.id='hc-leave-shell';shell.hidden=true;
 shell.innerHTML=`<button class="hc-workspace-trigger" id="hc-leave-toggle" aria-expanded="false" type="button"><span class="hc-workspace-icon"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L9 17l-4 1 1-4Z"/></svg></span><span class="hc-workspace-copy"><strong>Leave & Movement</strong><small>Applications, parent consent, final approval and travel records</small></span><span class="hc-workspace-arrow">⌄</span></button><div class="hc-workspace-content" id="hc-leave-body" hidden><div class="panel"><div class="s33-attendance-header"><h3>Leave Management</h3><button type="button" class="secondary" id="hc-leave-refresh">Refresh</button></div><form id="hc-leave-form" hidden><div class="form-grid"><label>From <input type="date" name="start" required></label><label>To <input type="date" name="end" required></label><label>Destination <input name="destination" maxlength="150" required></label><label>Reason <textarea name="reason" minlength="10" maxlength="1000" required></textarea></label></div><button type="submit">Submit Leave Request</button></form><p id="hc-leave-message" class="notice-text" role="status"></p><div id="hc-leave-list"></div><button class="secondary hc-workspace-close" type="button" id="hc-leave-close">✕ Close Leave Management</button></div></div>`;
 dashboard.insertBefore(shell,dashboard.querySelector('.actions'));
 // Master-only guardian linking: both accounts must already be approved.
 const guardianPanel=document.createElement('section');guardianPanel.className='hc-workspace';guardianPanel.id='hc43-parent-link';guardianPanel.hidden=true;
 guardianPanel.innerHTML=`<button class="hc-workspace-trigger" id="hc43-parent-toggle" type="button" aria-expanded="false"><span class="hc-workspace-icon"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span><span class="hc-workspace-copy"><strong>Parent–Student Connection</strong><small>Master verifies and links approved accounts</small></span><span class="hc-workspace-arrow">⌄</span></button><div class="hc-workspace-content" id="hc43-parent-body" hidden><div class="panel"><h3>Connect Parent Account</h3><p class="hint">Verify the parent's identity and relationship before linking. Admission number alone is not proof.</p><form id="hc43-parent-form"><label>Approved parent's login email<input name="email" type="email" required autocomplete="off"></label><label>Student admission number<input name="admission" required autocomplete="off"></label><label>Relationship<input name="relationship" placeholder="Mother / Father / Guardian" minlength="2" maxlength="60" required></label><button type="submit">Verify & Connect</button></form><p id="hc43-parent-message" role="status" class="notice-text"></p><button type="button" class="secondary" id="hc43-parent-close">✕ Close</button></div></div>`;
 dashboard.insertBefore(guardianPanel,dashboard.querySelector('.actions'));
 const parentToggle=guardianPanel.querySelector('#hc43-parent-toggle'),parentBody=guardianPanel.querySelector('#hc43-parent-body');
 const toggleParent=()=>{parentBody.hidden=!parentBody.hidden;parentToggle.setAttribute('aria-expanded',String(!parentBody.hidden));};
 parentToggle.addEventListener('click',toggleParent);
 guardianPanel.querySelector('#hc43-parent-close').addEventListener('click',()=>{parentBody.hidden=true;parentToggle.setAttribute('aria-expanded','false');});
 guardianPanel.querySelector('#hc43-parent-form').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget;const out=guardianPanel.querySelector('#hc43-parent-message');
  const fd=new FormData(form);out.textContent='Connecting verified accounts…';
  try{const {data,error}=await db.rpc('hc_stage43_link_parent',{p_parent_email:fd.get('email'),p_admission_number:fd.get('admission'),p_relationship:fd.get('relationship')});if(error)throw error;out.textContent=data||'Connected';form.reset();}
  catch(err){out.textContent='Connection failed: '+err.message;}
 });

 const $=id=>document.getElementById(id);const msg=s=>$('hc-leave-message').textContent=s;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let role='',permission=false,busy=false;
 const toggle=on=>{$('hc-leave-body').hidden=!on;$('hc-leave-toggle').setAttribute('aria-expanded',String(on));};
 $('hc-leave-toggle').onclick=()=>toggle($('hc-leave-body').hidden);$('hc-leave-close').onclick=()=>toggle(false);
 const rpc=async(name,args={})=>{const {data,error}=await db.rpc(name,args);if(error)throw error;return data;};
 const formatDate=s=>s?String(s).slice(0,10):'—';
 const statuses={pending_parent:'Awaiting Parent Approval',pending_final:'Awaiting Final Approval',approved:'Approved',rejected_parent:'Rejected by Parent',rejected_final:'Rejected by Administration'};
 const statusStyles={approved:['approved','✓'],rejected_parent:['rejected','×'],rejected_final:['rejected','×'],pending_final:['final','◷'],pending_parent:['parent','◷']};
 async function reload(){
  msg('Loading leave records…');$('hc-leave-list').replaceChildren();
  try{
   const rows=await rpc('hc_stage4_list_leaves');msg(rows.length?`${rows.length} leave request(s)`:'No leave requests yet.');
   for(const r of rows){
    const card=document.createElement('article');const [tone,icon]=statusStyles[r.status]||['unknown','?'];card.className='panel hc-leave-card hc-leave-'+tone;
    const localToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const beforeLeave=localToday<String(r.start_date).slice(0,10);
    const afterLeave=localToday>String(r.end_date).slice(0,10);
    const movementState=r.status==='approved' ? (!r.departed_at?(beforeLeave?'upcoming':afterLeave?'expired':'departure'):!r.returned_at?'return':'returned') : null;
    if(movementState)card.classList.add('hc-movement-state-'+movementState);
    card.innerHTML=`<div class="hc48-leave-summary"><div class="hc48-leave-person"><span class="hc48-avatar" aria-hidden="true"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></span><div><strong>${esc(r.full_name)}</strong><small>Admission ${esc(r.admission_number)}</small></div></div><span class="status-chip hc-leave-status"><span aria-hidden="true">${icon}</span> ${esc(statuses[r.status]||'Unknown status')}</span><button type="button" class="secondary hc48-detail-toggle" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg><span>View details</span></button></div><div class="hc48-leave-details" hidden><dl><div><dt>From</dt><dd>${esc(formatDate(r.start_date))}</dd></div><div><dt>Until</dt><dd>${esc(formatDate(r.end_date))}</dd></div><div><dt>Destination</dt><dd>${esc(r.destination)}</dd></div><div><dt>Reason</dt><dd>${esc(r.reason)}</dd></div><div><dt>Movement</dt><dd>${r.departed_at?'Departed '+esc(new Date(r.departed_at).toLocaleString()):'Not departed'}${r.returned_at?' · Returned '+esc(new Date(r.returned_at).toLocaleString()):''}</dd></div></dl></div>`;
    if(movementState){const tag=document.createElement('div');tag.className='hc-movement-reminder';tag.setAttribute('role','status');tag.textContent=movementState==='upcoming'?'Waiting for approved departure date':movementState==='expired'?'Leave period ended · No departure recorded':movementState==='departure'?'Departure pending · Record departure':movementState==='return'?'Away from hostel · Record return':'Returned – Movement completed';card.querySelector('.hc48-leave-summary').append(tag);}
    const details=card.querySelector('.hc48-leave-details');const detailButton=card.querySelector('.hc48-detail-toggle');
    detailButton.addEventListener('click',()=>{details.hidden=!details.hidden;detailButton.setAttribute('aria-expanded',String(!details.hidden));detailButton.querySelector('span').textContent=details.hidden?'View details':'Hide details';});
    const actions=document.createElement('div');actions.className='actions';
    const action=(label,fn,secondary=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;if(secondary===true)b.className='secondary';else if(secondary==='departure')b.className='hc-movement-departure';else if(secondary==='return')b.className='hc-movement-return';b.onclick=async()=>{if(busy)return;busy=true;msg('Saving…');try{await fn();await reload();}catch(e){msg('Action failed: '+e.message)}finally{busy=false}};actions.append(b)};
    if(role==='parent'&&r.status==='pending_parent'){
     action('Approve as Parent',()=>rpc('hc_stage4_review_parent',{p_leave_id:r.id,p_approve:true}));
     action('Reject',()=>rpc('hc_stage4_review_parent',{p_leave_id:r.id,p_approve:false}),true);
    }
    if((role==='principal'||role==='admin'||role==='warden'&&permission)&&r.status==='pending_final'){
     action('Final Approve',()=>rpc('hc_stage4_review_final',{p_leave_id:r.id,p_approve:true}));
     action('Final Reject',()=>rpc('hc_stage4_review_final',{p_leave_id:r.id,p_approve:false}),true);
    }
    if((role==='warden'||role==='admin')&&r.status==='approved'){
     if(!r.departed_at&&!beforeLeave&&!afterLeave)action('Record Departure',()=>rpc('hc_stage4_record_movement',{p_leave_id:r.id,p_event:'departure'}),'departure');
     else if(!r.returned_at)action('Record Return',()=>rpc('hc_stage4_record_movement',{p_leave_id:r.id,p_event:'return'}),'return');
    }
    if(role==='admin'){
     const del=document.createElement('button');del.type='button';del.className='hc-v2-delete';del.title='Delete leave request';del.setAttribute('aria-label','Delete leave request');del.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';del.onclick=async()=>{if(busy||!confirm('Delete this leave request and its departure/return history? This cannot be undone and may affect leave-based attendance views.'))return;busy=true;try{await rpc('hc_v2_delete_leave',{p_leave_id:r.id});await reload();}catch(e){msg('Delete failed: '+e.message)}finally{busy=false}};card.querySelector('.hc-leave-status').before(del);
    }
    if(actions.children.length){details.append(actions);}
    $('hc-leave-list').append(card);
   }
  }catch(e){msg('Leave setup or access error: '+e.message)}
 }
 $('hc-leave-refresh').onclick=reload;
 $('hc-leave-form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const form=e.currentTarget;const data=new FormData(form);msg('Submitting…');try{await rpc('hc_stage4_submit_leave',{p_start:data.get('start'),p_end:data.get('end'),p_destination:data.get('destination'),p_reason:data.get('reason')});form.reset();await reload();}catch(err){msg('Submission failed: '+err.message)}finally{busy=false}};
 async function activate(){
  if(!document.querySelector('#dashboard.page.active'))return;
  const title=$('dashboard-title')?.textContent||'';
  const next=title.startsWith('Master')?'admin':title.startsWith('Principal')?'principal':title.startsWith('Warden')?'warden':title.startsWith('Student')?'student':title.startsWith('Parent')?'parent':'';
  shell.hidden=!next;guardianPanel.hidden=next!=='admin';if(!next)return;
  if(role!==next){role=next;permission=false;$('hc-leave-form').hidden=role!=='student';
   if(role==='warden'){try{const {data:{user}}=await db.auth.getUser();if(user){const p=await rpc('hc_get_user_permissions',{p_user_id:user.id});permission=!!p.find(x=>x.permission==='leave_final_approve'&&x.enabled)}}catch(e){msg(e.message)}}
   await reload();}
 }

 const observer=new MutationObserver(()=>{if($('dashboard').classList.contains('active'))activate();else role='';});observer.observe($('dashboard'),{attributes:true,attributeFilter:['class']});activate();
})();
