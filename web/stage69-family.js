/* Student + verified parent family dashboard: Supabase RPCs enforce visibility. */
(() => {
  const db = window.hcClient;
  const dashboard = document.querySelector('#dashboard .reading');
  const title = document.querySelector('#dashboard-title');
  if (!dashboard || !title) return;
  const escape = v => String(v === null || v === undefined || v === '' ? 'Not provided' : v)
    .replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fieldIcons = {'Full name':'<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',Name:'<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',Email:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',Phone:'<path d="M5 3h4l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2Z"/>',Admission:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M13 10h5m-5 4h5"/><circle cx="8" cy="11" r="2"/>',Course:'<path d="M12 5v15M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/>',Room:'<path d="M3 18V5m0 10h18v3m-18-7h18v4M7 11V7h6v4"/>',Relationship:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3m2-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5"/>'};
  const row = (name, value) => `<div class="hc-family-field"><span>${['parent','student'].includes(document.body.dataset.hcDashboardRole) && fieldIcons[name]?`<svg viewBox="0 0 24 24" aria-hidden="true">${fieldIcons[name]}</svg>`:''}${escape(name)}</span><strong>${escape(value)}</strong></div>`;
  const host = document.querySelector('#hc-family-dashboard');
  if (!host) return;
  const msg = host.querySelector('#hc-family-message');
  const profiles = host.querySelector('#hc-family-profiles');
  const attendance = host.querySelector('#hc-family-attendance');
  const overview = host.querySelector('#hc-family-overview');
  const attendancePanel = host.querySelector('#hc-family-attendance-panel');
  const fullAttendance=document.createElement('button');
  fullAttendance.id='hc-family-full-attendance';fullAttendance.type='button';fullAttendance.textContent='View full attendance →';
  attendancePanel.querySelector('.hc-attendance-header').append(fullAttendance);
  fullAttendance.addEventListener('click',()=>{setView('attendance');attendancePanel.scrollIntoView({block:'start',behavior:'smooth'});});
  const mobileNav = host.querySelector('.hc-family-mobile-nav');
  const attendanceTools = host.querySelector('.hc-parent-attendance-tools');
  const attendanceMsg = host.querySelector('#hc-parent-attendance-message');
  function setMessage(value){msg.textContent=value;attendanceMsg.textContent=value;attendanceMsg.hidden=!value;}
  function setView(view){
    const isParent=roleNow()==='parent';
    const isAttendance=isParent && view==='attendance';
    host.dataset.familyView=isAttendance?'attendance':'overview';
    overview.hidden=isAttendance;
    attendancePanel.hidden=false;
    mobileNav.hidden=!isParent;
    attendanceTools.hidden=!isAttendance;
    mobileNav.querySelectorAll('button').forEach(b=>{if(b.dataset.familyView===host.dataset.familyView)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    document.dispatchEvent(new CustomEvent('hc-family-view-changed',{detail:host.dataset.familyView}));
  }
  mobileNav.addEventListener('click',e=>{const b=e.target.closest('button[data-family-view]');if(b)setView(b.dataset.familyView);});
  host.addEventListener('hc-family-navigate',e=>setView(e.detail));
  host.querySelector('#hc-parent-attendance-refresh').addEventListener('click',load);
  let lastRole = '', busy = false;
  const roleNow = () => ['student','parent'].includes(document.body.dataset.hcDashboardRole) ? document.body.dataset.hcDashboardRole : '';
  const dateText = d => { if (!d) return 'Not provided'; const x = new Date(d+'T12:00:00'); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); };
  const timeText = d => { if (!d) return 'Not available'; const x = new Date(d); return Number.isNaN(x.getTime()) ? 'Not available' : x.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}); };
  async function load(){
    const role=roleNow(); if (!role || busy) return;
    if (!db) { setMessage('Supabase client unavailable. Reload this page.'); return; }
    busy=true; setMessage('Loading account details…'); profiles.replaceChildren(); attendance.replaceChildren();
    try {
      const [auth, prof, att] = await Promise.all([
        db.auth.getUser(), db.rpc('hc_my_linked_student_details'), db.rpc('hc_family_attendance')
      ]);
      if (auth.error) throw auth.error;
      if (prof.error) throw prof.error;
      if (att.error) throw new Error('Attendance setup required: '+att.error.message);
      const user=auth.data?.user;
      if (!user) throw new Error('Please sign in again.');
      const {data:personal,error:personalError}=await db.from('profiles').select('full_name,phone').eq('id',user.id).maybeSingle();
      if (personalError) throw personalError;
      if (role!==roleNow()) return;
      const people=prof.data||[], logs=att.data||[];
      let html='';
      if(role==='parent') html+=`<section class="hc-parent-info-card"><div class="hc-parent-card-heading"><span class="hc-parent-card-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg></span><div><h3>Parent Details</h3><p>Account information</p></div></div>${row('Full name',personal?.full_name)}${row('Email',user.email)}${row('Phone',personal?.phone)}</section>`;
      if(role==='student') html+=`<section class="hc-parent-info-card hc-student-info-card"><div class="hc-parent-card-heading"><span class="hc-parent-card-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${fieldIcons.Name}</svg></span><div><h3>Personal Details</h3><p>Account and guardian information</p></div></div>${row('Full name',personal?.full_name)}${row('Email',user.email)}${row('Phone',personal?.phone)}`;
      if(role==='student') {
        // Self-owned registration details: never exposes a third party's private account.
        const {data:family,error:familyError}=await db.from('hc_registration_family_details')
          .select('details').eq('user_id',user.id).eq('requested_role','student').maybeSingle();
        if(!familyError && family?.details?.guardian_name){
          html+=`<div class="hc-student-guardian"><h3>My Parent / Guardian</h3>${row('Name',family.details.guardian_name)}<p class="hint">Provided during registration; relationship verification is managed by Master.</p></div>`;
        }
      }
      if(role==='student') html+='</section><section class="hc-parent-student-card hc-student-hostel-card"><div class="hc-parent-card-heading"><span class="hc-parent-card-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5M22 10v6"/></svg></span><div><h3>Hostel Details</h3><p>Student and room information</p></div></div>';
      if(role==='parent') html+=`<section class="hc-parent-student-card"><div class="hc-parent-card-heading"><span class="hc-parent-card-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5M22 10v6"/></svg></span><div><h3>Student Details</h3><p>Linked student information</p></div></div>`;
      if(!people.length) html+='<p class="hint">No linked student record found. Contact Master to verify the student account or guardian link.</p>';
      for(const p of people){
        html+=`<div class="hc-family-person"><h3>${role==='parent'?'Linked student '+(people.length>1?people.indexOf(p)+1:''):'Hostel Information'}</h3>${row('Name',p.full_name)}${row('Email',p.email)}${row('Admission',p.admission_number)}${row('Course',p.course)}${row('Room',p.room_number)}${p.relationship?row('Relationship',p.relationship):''}</div>`;
      }
      html+='</section>';
      profiles.innerHTML=html;
      if(!people.length){attendance.innerHTML='<p class="hint">Attendance will appear when a student account is linked.</p>';}
      else for(const p of people){
        const entries=logs.filter(x=>x.student_id===p.student_id).sort((a,b)=>String(b.attendance_date).localeCompare(String(a.attendance_date)));
        const present=entries.filter(x=>x.attendance_status==='present').length;
        const absent=entries.filter(x=>x.attendance_status==='absent').length;
        const pct=entries.length ? Math.round(present/entries.length*100) : null;
        const misses=entries.filter(x=>x.attendance_status==='absent');
        const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
        const check = icon('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>');
        const absentIcon = icon('<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>');
        const bell = icon('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>');
        const person = icon('<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>');
        const calendar = icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>');
        const card=document.createElement('div'); card.className='hc-attendance-card';
        card.innerHTML=`<div class="hc-attendance-student"><span class="hc-attendance-avatar">${person}</span><div><h3>${escape(p.full_name)}</h3><small>Attendance summary</small></div></div>
          <div class="hc-attendance-grid">
            <div class="hc-attendance-rate"><div class="hc-attendance-ring" aria-hidden="true"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="hc-ring-base"/><circle cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${pct||0} 100" opacity="${pct?1:0}" class="hc-ring-value" transform="rotate(-90 50 50)"/></svg><strong>${pct===null?'—':pct+'%'}</strong></div><div class="hc-rate-copy"><h4>Attendance rate</h4><p>${pct===null?'No finalized attendance yet':'Based on finalized attendance'}</p></div><span class="hc-attendance-sr">${pct===null?'Attendance rate unavailable':pct+' percent attendance'}</span></div>
            <div class="hc-attendance-stat hc-present"><span class="hc-stat-icon">${check}</span><div><small>Present</small><strong>${present}</strong><span>Days</span></div></div>
            <div class="hc-attendance-stat hc-absent"><span class="hc-stat-icon">${absentIcon}</span><div><small>Absent</small><strong>${absent}</strong><span>Days</span></div></div>
            <div class="hc-attendance-stat hc-total"><span class="hc-stat-icon">${calendar}</span><div><small>Finalized days</small><strong>${entries.length}</strong><span>Total</span></div></div>
          </div>
          <p class="hc-attendance-note">Approved leave is not excluded from this calculation.</p>
          <div class="hc-missed-section"><div class="hc-missed-title"><span class="hc-missed-icon">${bell}</span><h4>Missed attendance</h4><span class="hc-missed-count${misses.length?' has-misses':''}">${misses.length}</span></div>${misses.length?`<div class="hc-missed-list">${misses.slice(0,12).map(x=>`<div class="hc-family-notice"><span class="hc-missed-record-icon">${absentIcon}</span><div><strong>Absent · ${escape(dateText(x.attendance_date))}</strong><small>Finalized: ${escape(timeText(x.recorded_at))}</small></div></div>`).join('')}</div>${misses.length>12?`<p class="hc-attendance-note">Showing latest 12 of ${misses.length} missed days.</p>`:''}`:`<div class="hc-missed-empty"><span>${entries.length?check:calendar}</span><div><strong>${entries.length?'No missed attendance':'No attendance records yet'}</strong><small>${entries.length?'No missed attendance recorded.':'Missed days will appear here after attendance is finalized.'}</small></div></div>`}</div>`;
        attendance.append(card);
      }
      setMessage('');
    } catch(err){setMessage('Unable to load details: '+err.message);}
    finally{busy=false;}
  }
  host.querySelector('#hc-family-refresh').addEventListener('click',load);
  function update(){
    const role=roleNow(), active=document.querySelector('#dashboard')?.classList.contains('active');
    if(role && active){
      host.querySelector('#hc-family-heading').textContent=role==='parent'?'Account details':'My Personal Information';
      if(lastRole!==role){lastRole=role;setView('overview');load();}
    } else if(lastRole){lastRole='';setView('overview');}
  }
  new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['data-hc-dashboard-role']});
  new MutationObserver(update).observe(document.querySelector('#dashboard'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && roleNow())load();});
  document.getElementById('refresh-account')?.addEventListener('click',()=>{if(roleNow())load();});
  update();
})();
