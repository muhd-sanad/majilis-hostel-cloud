/* Shared student/verified-parent profile workspace; server enforces access. */
(() => {
  const client = window.hcClient;
  const dashboard = document.querySelector('#dashboard .reading');
  if (!client || !dashboard) return;
  const esc = v => String(v ?? 'Not provided').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const shell = document.createElement('section');
  shell.className = 'hc-workspace hc-profile-workspace';
  shell.hidden = true;
  shell.innerHTML = `<button type="button" class="hc-workspace-trigger" id="hc-profile-trigger"><span class="hc-workspace-icon"><svg class="hc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg></span><span class="hc-workspace-copy"><strong>My Profile</strong><small>Personal information and hostel details</small></span><span class="hc-workspace-arrow">›</span></button>`;
  dashboard.insertBefore(shell, dashboard.querySelector(':scope > .actions'));
  const modal = document.createElement('div');
  modal.className = 'hc-profile-modal';modal.hidden = true;
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  modal.setAttribute('aria-label','Student personal details');
  modal.innerHTML = `<div class="hc-profile-card"><div class="hc-profile-head"><div><span class="eyebrow">HOSTEL CLOUD</span><h2 id="hc-profile-title">My Profile</h2></div><button type="button" class="secondary" id="hc-profile-close">Close</button></div><p id="hc-profile-message" role="status">Loading…</p><div id="hc-profile-records"></div></div>`;
  document.body.append(modal);
  const close = () => {modal.hidden=true;document.body.classList.remove('hc-profile-open');shell.querySelector('button').focus();};
  modal.querySelector('#hc-profile-close').addEventListener('click',close);
  modal.addEventListener('click',e=>{if(e.target===modal)close();});
  modal.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  const item=(label,value)=>`<div class="hc-profile-field"><span>${label}</span><strong>${esc(value)}</strong></div>`;
  async function open(){
    const role=(document.querySelector('#dashboard-title')?.textContent||'').startsWith('Parent')?'parent':'student';
    modal.hidden=false;document.body.classList.add('hc-profile-open');modal.querySelector('#hc-profile-close').focus();
    modal.querySelector('#hc-profile-title').textContent=role==='parent'?'Family Information':'My Profile';
    const out=modal.querySelector('#hc-profile-records'),msg=modal.querySelector('#hc-profile-message');
    out.replaceChildren();msg.textContent='Loading profile information…';
    try {
      const [detailsResult,userResult]=await Promise.all([client.rpc('hc_my_linked_student_details'),client.auth.getUser()]);
      if(detailsResult.error)throw detailsResult.error;
      if(userResult.error)throw userResult.error;
      const user=userResult.data?.user;
      if(!user)throw new Error('Please sign in again.');
      const profileResult=await client.from('profiles').select('full_name,phone').eq('id',user.id).maybeSingle();
      if(profileResult.error)throw profileResult.error;
      const profile=profileResult.data||{};
      const studentRecords=detailsResult.data||[];
      let html='';
      if(role==='parent'){
        html+=`<section class="hc-profile-record"><h3>Parent Information</h3>${item('Full name',profile.full_name)}${item('Email',user.email)}${item('Phone',profile.phone)}</section>`;
      }
      if(role==='student'){
        html+=`<section class="hc-profile-record"><h3>Personal Information</h3>${item('Full name',profile.full_name)}${item('Email',user.email)}${item('Phone',profile.phone)}</section>`;
      }
      if(studentRecords.length){
        html+=studentRecords.map(s=>`<section class="hc-profile-record"><h3>${role==='parent'?'Linked Student Information':'Hostel Information'}</h3>${item('Student name',s.full_name)}${item('Student email',s.email)}${item('Admission number',s.admission_number)}${item('Course',s.course)}${item('Room',s.room_number)}${s.relationship?item('Relationship',s.relationship):''}</section>`).join('');
      }else if(role==='parent'){
        html+='<p class="hc-profile-empty">No verified linked student was found. Ask Master to verify the parent–student connection.</p>';
      }else{
        html+='<p class="hc-profile-empty">Your hostel student record has not been linked yet. Contact Master.</p>';
      }
      if(modal.hidden)return;
      out.innerHTML=html;msg.textContent='';
    }catch(error){if(!modal.hidden)msg.textContent='Unable to load profile: '+error.message;}
  }
  shell.querySelector('button').addEventListener('click',open);
  const update=()=>{const t=document.querySelector('#dashboard-title')?.textContent||'';const role=t.startsWith('Student')?'student':t.startsWith('Parent')?'parent':'';shell.hidden=!role||!document.querySelector('#dashboard')?.classList.contains('active');shell.querySelector('.hc-workspace-copy strong').textContent=role==='parent'?'Family Information':'My Profile';shell.querySelector('.hc-workspace-copy small').textContent=role==='parent'?'Parent and verified linked student details':'Your personal and hostel information';if(shell.hidden&& !modal.hidden)close();};
  new MutationObserver(update).observe(document.querySelector('#dashboard-title'),{childList:true,subtree:true,characterData:true});
  new MutationObserver(update).observe(document.querySelector('#dashboard'),{attributes:true,attributeFilter:['class']});update();
})();

