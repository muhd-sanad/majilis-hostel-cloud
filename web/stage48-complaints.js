/* Stage 4.8 Part 2 — complaints; server enforces all role checks. */
(()=>{
 const cfg=window.HOSTEL_SUPABASE;if(!window.supabase||!cfg?.url||!cfg?.publishableKey)return;
 const db=window.hcClient;
 const dash=document.querySelector('#dashboard .reading');if(!dash||!db)return;
 const section=document.createElement('section');section.id='hc49-complaints';section.className='hc-workspace hc48-complaints';section.hidden=true;
 section.innerHTML=`<button class="hc-workspace-trigger" type="button" id="hc48-complaint-toggle" aria-expanded="false"><span class="hc-workspace-icon"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/></svg></span><span class="hc-workspace-copy"><strong>Complaints</strong><small id="hc48-complaint-subtitle">Hostel food, facilities and other issues</small></span><span class="hc-workspace-arrow">⌄</span></button><div class="hc-workspace-content" id="hc48-complaint-body" hidden><div class="panel"><h3 id="hc48-complaint-title">Hostel Complaints</h3><form id="hc48-complaint-form" hidden><label>Category<select name="category" required><option value="food">Food</option><option value="facilities">Facilities</option><option value="warden">Warden / Staff</option><option value="cleanliness">Cleanliness</option><option value="other">Other</option></select></label><label>Complaint description<textarea name="description" required minlength="5" maxlength="2000" rows="4" placeholder="Describe the hostel issue..."></textarea></label><button type="submit">Submit Complaint</button></form><p id="hc48-complaint-message" class="notice-text" role="status"></p><div class="actions"><button type="button" class="secondary" id="hc48-complaint-refresh">Refresh Complaints</button></div><div id="hc48-complaint-list"></div></div></div>`;
 dash.insertBefore(section,dash.querySelector('.actions'));
 const $=id=>document.getElementById(id);
 const categories={food:'Food',facilities:'Facilities',warden:'Warden / Staff',cleanliness:'Cleanliness',other:'Other'};
 const dateLabel=value=>{
  const date=new Date(value);
  return value&&!Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric'}).format(date) : 'Date unavailable';
 };
 const modal=document.createElement('dialog');
 modal.id='hc49-complaint-dialog';
 modal.setAttribute('aria-labelledby','hc49-detail-title');
 modal.innerHTML=`<div class="hc49-dialog-head"><div><span class="eyebrow">STUDENT SERVICES</span><h2 id="hc49-detail-title">Complaint details</h2></div><button type="button" class="secondary" id="hc49-detail-close" autofocus aria-label="Close complaint details">✕ Close</button></div><dl class="hc49-detail-meta"><div><dt>Student</dt><dd id="hc49-detail-student"></dd></div><div><dt>Category</dt><dd id="hc49-detail-category"></dd></div><div><dt>Submitted</dt><dd id="hc49-detail-date"></dd></div></dl><h3 class="hc49-description-label">Complaint</h3><p id="hc49-detail-description"></p>`;
 document.body.append(modal);
 let opener=null;
 const closeDetails=()=>{if(modal.open)modal.close()};
 $('hc49-detail-close').onclick=closeDetails;
 modal.addEventListener('click',event=>{
  if(event.target!==modal)return;
  const box=modal.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)closeDetails();
 });
 modal.addEventListener('close',()=>{
  for(const id of ['student','category','date','description'])$('hc49-detail-'+id).textContent='';
  if(opener?.isConnected&&$('dashboard').classList.contains('active'))opener.focus();
  opener=null;
 });
 function showDetails(record,button){
  if(section.hidden||!$('dashboard').classList.contains('active'))return;
  opener=button;
  $('hc49-detail-student').textContent=record.student_name||'Student';
  $('hc49-detail-category').textContent=categories[record.category]||'Other';
  $('hc49-detail-date').textContent=dateLabel(record.created_at);
  $('hc49-detail-description').textContent=record.description||'No details provided.';
  if(!modal.open)modal.showModal();
 }
 let activeRole='',lastUser='',loading=false,generation=0,activating=false;
 const notice=t=>{$('hc48-complaint-message').textContent=t};
 function reset(){
  generation++;activeRole='';lastUser='';loading=false;activating=false;
  section.hidden=true;closeDetails();$('hc48-complaint-list').replaceChildren();
  $('hc48-complaint-form').reset();
 }
 async function load(){if(loading||!activeRole||section.hidden)return;
  const token=generation;loading=true;notice('Loading complaints…');try{
   const {data,error}=await db.rpc('hc48_list_complaints');
   if(token!==generation)return;
   if(error)throw error;
   const list=$('hc48-complaint-list');list.replaceChildren();
   for(const r of data||[]){
    const item=document.createElement('button');item.type='button';item.className='hc49-complaint-row';
    item.setAttribute('aria-haspopup','dialog');
    item.setAttribute('aria-label',`View complaint from ${r.student_name||'Student'}, ${categories[r.category]||'Other'}, ${dateLabel(r.created_at)}`);
    const avatar=document.createElement('span');avatar.className='hc49-complaint-avatar';avatar.setAttribute('aria-hidden','true');avatar.textContent=(r.student_name||'S').trim().slice(0,1).toUpperCase();
    const person=document.createElement('span');person.className='hc49-complaint-person';
    const name=document.createElement('strong');name.textContent=r.student_name||'Student';
    const category=document.createElement('span');category.className='hc49-category';category.textContent=categories[r.category]||'Other';
    person.append(name,category);
    const meta=document.createElement('span');meta.className='hc49-complaint-meta';
    const date=document.createElement('span');date.textContent=dateLabel(r.created_at);
    const arrow=document.createElement('span');arrow.className='hc49-view-details';arrow.textContent='View details →';
    meta.append(date,arrow);item.append(avatar,person,meta);
    item.onclick=()=>showDetails(r,item);list.appendChild(item);
   }
   notice((data||[]).length?`${data.length} complaint(s) · Tap to view details`:'No complaints submitted yet.');
   const count=$('hc48-complaints');if(count)count.textContent=String((data||[]).length);
  }catch(e){if(token===generation)notice('Unable to load complaints: '+e.message)}finally{if(token===generation)loading=false}
 }
 $('hc48-complaint-toggle').addEventListener('click',()=>{const body=$('hc48-complaint-body');body.hidden=!body.hidden;$('hc48-complaint-toggle').setAttribute('aria-expanded',String(!body.hidden));if(!body.hidden)load()});
 $('hc48-complaint-refresh').onclick=load;
 $('hc48-complaint-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const button=form.querySelector('button[type="submit"]');button.disabled=true;notice('Submitting complaint…');try{const fd=new FormData(form);const {error}=await db.rpc('hc48_submit_complaint',{p_category:fd.get('category'),p_description:fd.get('description')});if(error)throw error;form.reset();notice('Complaint submitted successfully.');await load()}catch(err){notice('Submission failed: '+err.message)}finally{button.disabled=false}});
 async function activate(){
  if(!$('dashboard').classList.contains('active')||activating)return;
  const title=$('dashboard-title')?.textContent||'';
  const role=title.startsWith('Master')?'admin':title.startsWith('Principal')?'principal':title.startsWith('Warden')?'warden':title.startsWith('Student')?'student':'';
  if(!role){reset();return}
  const token=generation;activating=true;
  try{
   const {data:{user},error}=await db.auth.getUser();
   if(token!==generation)return;
   if(error)throw error;
   if(!user){reset();return}
   if(role===activeRole&&user.id===lastUser)return;
   let allowed=role!=='warden';
   if(role==='warden'){
    const {data,error}=await db.rpc('hc_get_user_permissions',{p_user_id:user.id});
    if(error)throw error;
    allowed=(data||[]).some(p=>p.permission==='complaints_view'&&p.enabled);
   }
   if(token!==generation)return;
   activeRole=role;lastUser=user.id;
   section.hidden=!allowed;$('hc48-complaint-form').hidden=role!=='student';
   $('hc48-complaint-title').textContent=role==='student'?'My Complaints':'Student Complaints';
   $('hc48-complaint-subtitle').textContent=role==='student'?'Report a hostel issue':'View submitted hostel complaints';
   if(allowed)await load();
  }catch(e){if(token===generation){section.hidden=false;notice('Unable to load complaints: '+e.message)}}
  finally{if(token===generation)activating=false}
 }
 const sync=()=>{if($('dashboard').classList.contains('active'))activate();else reset()};
 new MutationObserver(sync).observe($('dashboard'),{attributes:true,attributeFilter:['class']});
 new MutationObserver(sync).observe($('dashboard-title'),{childList:true});
 activate();
})();
