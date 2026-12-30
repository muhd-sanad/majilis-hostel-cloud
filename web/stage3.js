/* Stage 3.2: default Absent, draft switches, atomic finalization, audited correction */
(() => {
  const cfg=window.HOSTEL_SUPABASE;
  if(!window.supabase||!cfg?.url||!cfg?.publishableKey)return;
  const client=window.hcClient;
  const panel=document.createElement('section');
  panel.id='stage3';panel.className='master-panel';panel.hidden=true;
  panel.innerHTML=`<div class="master-heading"><div><span class="eyebrow">HOSTEL OPERATIONS</span><h2>Student Management</h2><p>Student directory · finalized daily attendance</p></div><button class="secondary" type="button" id="s3-reload">Refresh</button></div>
  <div class="approval-stats s3-summary"><div class="stat s3-stat-students"><span>Students</span><strong id="s3-total">—</strong></div><div class="stat s3-stat-present"><span>Present</span><strong id="s3-present">—</strong></div><div class="stat s3-stat-absent"><span>Absent</span><strong id="s3-absent">—</strong></div><div class="stat s3-stat-session" id="s3-session-card"><span>Session</span><strong id="s3-session-stat">—</strong></div></div>
  <div id="s3-import" class="panel" hidden><h3>Master · Excel / CSV Import</h3><p class="hint">Columns: admission_number, full_name, room_number, course, academic_year. Existing admission numbers are updated. Preview before importing.</p><input id="s3-file" type="file" accept=".xlsx,.xls,.csv"><p id="s3-preview"></p><button id="s3-upload" type="button" disabled>Confirm import</button></div>
  <div class="panel s33-attendance-panel"><div class="s33-attendance-header"><div><span class="eyebrow">DAILY REGISTER</span><h3>Attendance Register</h3><p class="hint">Mark students present, then finalize the day.</p></div><span id="s32-lock" class="s32-locked"></span></div><div class="s33-datebar"><label>Attendance date <input id="s3-date" type="date"></label><button id="s3-attendance-load" class="secondary" type="button">Load attendance</button></div><p id="s3-message" role="status" class="notice-text"></p><p id="s32-help" class="s32-help">Unmarked students are not absent until finalization. Shared confirmed presence is preserved automatically.</p><div class="hc45-filters"><label>Search students<input id="hc45-search" type="search" placeholder="Name, admission number, course, room"></label><label>Academic year<select id="hc45-year"><option value="">All years</option><option value="1">First year</option><option value="2">Second year</option><option value="3">Third year</option></select></label><label>Attendance status<select id="hc45-status"><option value="">All statuses</option><option value="present">Present</option><option value="absent">Absent</option><option value="leave">On Leave</option></select></label></div><div id="s3-list" class="s33-attendance-list"></div><div id="s33-details" class="s33-details" role="dialog" aria-modal="true" aria-labelledby="s33-dialog-title" tabindex="-1" hidden></div><div class="s32-toolbar" style="margin-top:18px"><button id="s32-finalize" type="button" hidden>Save & Finalize Attendance</button></div><div id="s32-correction" class="s32-correction s33-overlay" role="dialog" aria-modal="true" aria-labelledby="s32-correction-title" hidden><div class="s33-dialog-card"><div class="s33-details-top"><h3 id="s32-correction-title">Correct Finalized Attendance</h3><button id="s32-close-x" type="button" class="secondary">Close</button></div><p class="hint">Requires a separate permission from Master. Every correction requires a reason and is audited.</p><p id="s32-student"></p><label>Correct to <select id="s32-correct-status"><option value="present">Present</option><option value="absent">Absent</option></select></label><label>Reason (required, minimum 10 characters)<textarea id="s32-reason" class="s32-reason" maxlength="1000" placeholder="Explain why the finalized record was incorrect"></textarea></label><div class="s32-toolbar"><button id="s32-save-correction" type="button">Save correction</button><button id="s32-cancel-correction" class="secondary" type="button">Cancel</button></div></div></div><div id="s32-history" class="s32-history"></div></div><div class="panel s33-room-panel" id="s33-room-staff" hidden><div class="s33-attendance-header"><div><span class="eyebrow">ROOM MANAGEMENT</span><h3>Room Requests</h3><p class="hint">Review student requests and verify current room allocations.</p></div><button id="s33-refresh-rooms" class="secondary" type="button">Refresh</button></div><p id="s33-room-msg" role="status"></p><div id="s33-room-queue"></div><div class="hc-history-head"><h4>All Room Changes</h4><button type="button" class="secondary" id="s33-refresh-history">Refresh history</button></div><p id="s33-history-msg" class="hint"></p><div id="s33-room-history"></div></div>`;
  const dashboard=document.querySelector('#dashboard .reading');
  if(!dashboard)return;
  dashboard.insertBefore(panel,dashboard.querySelector('.actions'));
  // Compact expandable workspaces: keep the long attendance register off the main dashboard.
  const attendancePanel=panel.querySelector('.s33-attendance-panel');
  const roomPanel=panel.querySelector('.s33-room-panel');
  function makeAccordion(section,title,subtitle,icon){
    const wrap=document.createElement('div');wrap.className='hc-workspace';
    const trigger=document.createElement('button');trigger.type='button';trigger.className='hc-workspace-trigger';trigger.setAttribute('aria-expanded','false');
    trigger.innerHTML=`<span class="hc-workspace-icon">${icon}</span><span class="hc-workspace-copy"><strong>${title}</strong><small>${subtitle}</small></span><span class="hc-workspace-arrow">⌄</span>`;
    const content=document.createElement('div');content.className='hc-workspace-content';content.hidden=true;
    section.parentNode.insertBefore(wrap,section);wrap.append(trigger,content);content.append(section);
    // The accordion controls visibility; legacy hidden attributes must not hide the contents.
    section.hidden=false;
    const close=document.createElement('button');close.type='button';close.className='secondary hc-workspace-close';close.textContent='✕ Close '+title;
    content.append(close);
    const setOpen=on=>{content.hidden=!on;trigger.setAttribute('aria-expanded',String(on));if(on)content.scrollIntoView({block:'nearest',behavior:'smooth'});};
    trigger.addEventListener('click',()=>setOpen(content.hidden));close.addEventListener('click',()=>{setOpen(false);trigger.focus();});
    return {wrap,setOpen};
  }
  const attendanceWorkspace=makeAccordion(attendancePanel,'Attendance','Open the full-screen daily register','<svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>');
  // Move the original register into a full-screen dialog, preserving all existing handlers.
  const attendanceTrigger=attendanceWorkspace.wrap.querySelector('.hc-workspace-trigger');
  const attendanceContent=attendanceWorkspace.wrap.querySelector('.hc-workspace-content');
  const modal=document.createElement('div');modal.id='hc-attendance-modal';modal.className='hc-attendance-modal';modal.hidden=true;
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Attendance Register');
  const header=document.createElement('div');header.className='hc-attendance-modal-header';
  header.innerHTML='<strong>Attendance Register</strong><button type="button" class="secondary" id="hc-attendance-modal-close">Close</button>';
  modal.append(header,attendanceContent);document.body.append(modal);
  let focusBefore=null;
  const openRegister=()=>{focusBefore=document.activeElement;attendanceContent.hidden=false;modal.hidden=false;document.body.classList.add('hc-attendance-open');attendanceTrigger.setAttribute('aria-expanded','true');header.querySelector('button').focus();};
  const closeRegister=()=>{modal.hidden=true;attendanceContent.hidden=true;document.body.classList.remove('hc-attendance-open');attendanceTrigger.setAttribute('aria-expanded','false');focusBefore?.focus?.();};
  // The original accordion listener remains attached to the old node, not this replacement.
  const launch=attendanceTrigger.cloneNode(true);attendanceTrigger.replaceWith(launch);
  launch.id='hc-daily-launch';
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden&&!document.querySelector('dialog[open]')&&(document.activeElement===document.body||document.activeElement===document.documentElement)){e.preventDefault();closeRegister();launch.setAttribute('aria-expanded','false');}});
  
  document.addEventListener('hc-v7-register-changed',async()=>{
    if(!canAttendance||panel.hidden||locked||$('s3-date').value!==today())return;
    const token=loadToken;
    try{const rows=await rpc('hc_v7_register',{p_date:today()});
      if(token!==loadToken||panel.hidden||!canAttendance||locked||$('s3-date').value!==today())return;
      for(const row of rows)if(row.status==='present'&&!onLeaveIds.has(row.student_id)&&!Object.hasOwn(marks,row.student_id))marks[row.student_id]='present';
      render();
    }catch{note('Refresh the daily register to see new scans.')}
  });
  launch.addEventListener('click',()=>{focusBefore=document.activeElement;attendanceContent.hidden=false;modal.hidden=false;document.body.classList.add('hc-attendance-open');launch.setAttribute('aria-expanded','true');header.querySelector('button').focus();});
  header.querySelector('button').addEventListener('click',()=>{closeRegister();launch.setAttribute('aria-expanded','false');});
  attendanceContent.querySelector('.hc-workspace-close')?.addEventListener('click',()=>{closeRegister();launch.setAttribute('aria-expanded','false');});
  modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeRegister();launch.setAttribute('aria-expanded','false');}if(e.key==='Tab'){const a=[...modal.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')].filter(x=>x.getClientRects().length);if(a.length){if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a[a.length-1].focus();}else if(!e.shiftKey&&document.activeElement===a[a.length-1]){e.preventDefault();a[0].focus();}}}});

  const roomWorkspace=makeAccordion(roomPanel,'Room Management','Pending requests and room-change history','<svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V3h14v18M3 21h18"/><path d="M14 12h.01"/></svg>');
  // Room management uses the same full-screen workspace pattern as Attendance.
  const roomTrigger=roomWorkspace.wrap.querySelector('.hc-workspace-trigger');
  const roomContent=roomWorkspace.wrap.querySelector('.hc-workspace-content');
  const roomModal=document.createElement('div');roomModal.className='hc-attendance-modal hc-room-modal';roomModal.hidden=true;
  roomModal.setAttribute('role','dialog');roomModal.setAttribute('aria-modal','true');roomModal.setAttribute('aria-label','Room Management');
  const roomHeader=document.createElement('div');roomHeader.className='hc-attendance-modal-header';
  roomHeader.innerHTML='<strong>Room Management</strong><button type="button" class="secondary">Close</button>';
  roomModal.append(roomHeader,roomContent);document.body.append(roomModal);
  const roomLaunch=roomTrigger.cloneNode(true);roomTrigger.replaceWith(roomLaunch);
  const closeRoom=()=>{roomModal.hidden=true;roomContent.hidden=true;document.body.classList.remove('hc-attendance-open');roomLaunch.setAttribute('aria-expanded','false');roomLaunch.focus();};
  roomLaunch.addEventListener('click',()=>{roomContent.hidden=false;roomModal.hidden=false;document.body.classList.add('hc-attendance-open');roomLaunch.setAttribute('aria-expanded','true');roomHeader.querySelector('button').focus();});
  roomHeader.querySelector('button').addEventListener('click',closeRoom);
  roomContent.querySelector('.hc-workspace-close')?.addEventListener('click',closeRoom);
  roomModal.addEventListener('keydown',e=>{if(e.key==='Escape')closeRoom();});
  const roomDetails=document.createElement('div');roomDetails.className='hc-room-detail-overlay';roomDetails.hidden=true;
  roomDetails.innerHTML='<div class="hc-room-detail-card" role="dialog" aria-modal="true" aria-label="Room request details"><div id="hc-room-detail-body"></div><button type="button" class="secondary" id="hc-room-detail-close">Close details</button></div>';
  roomModal.append(roomDetails);
  roomDetails.querySelector('button').addEventListener('click',()=>{roomDetails.hidden=true;});
  roomDetails.addEventListener('click',e=>{if(e.target===roomDetails)roomDetails.hidden=true;});
  roomModal.addEventListener('keydown',e=>{if(e.key==='Escape'&&!roomDetails.hidden){roomDetails.hidden=true;e.stopPropagation();}});
  const roomInfo=(label,value)=>`<div class="hc-profile-field"><span>${label}</span><strong>${escape(value||'Not provided')}</strong></div>`;
  function showRoomDetails(r){
    roomDetails.querySelector('#hc-room-detail-body').innerHTML=`<h3>Room Change Details</h3>${roomInfo('Student',r.full_name)}${roomInfo('Previous room',r.old_room)}${roomInfo('Requested room',r.requested_room)}${roomInfo('Status',r.status)}${roomInfo('Reason',r.reason)}${roomInfo('Reviewed by',r.reviewed_by_name)}${roomInfo('Date',r.reviewed_at?new Date(r.reviewed_at).toLocaleString():r.created_at?new Date(r.created_at).toLocaleString():'Not provided')}`;
    roomDetails.hidden=false;roomDetails.querySelector('button').focus();
  }
  let historyRows=[];
  roomPanel.querySelector('#s33-room-history').addEventListener('click',e=>{const b=e.target.closest('[data-room-history-index]');if(b)showRoomDetails(historyRows[Number(b.dataset.roomHistoryIndex)]);});
  roomWorkspace.wrap.hidden=true; // Show only after role/permission check in activate().
  const importPanel=panel.querySelector('#s3-import');
  const importWorkspace=makeAccordion(importPanel,'Student Import','Excel and CSV student directory','<svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></svg>');
  importWorkspace.wrap.hidden=true; // Master only; activate() enables it.
  const $=id=>document.getElementById(id);
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const rpc=async(name,args={})=>{const {data,error}=await client.rpc(name,args);if(error)throw error;return data};
  const loadCatalog=window.hc45MountRooms(roomPanel,rpc,load);
  roomLaunch.addEventListener("click",loadCatalog);
  const today=()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));return `${v.year}-${v.month}-${v.day}`};
  $('s3-date').value=today();
  let onLeaveIds=new Set(),leavePeriods={},students=[],marks={},parsed=[],isMaster=false,canAttendance=false,canCorrect=false,locked=false,lastRole='',selectedId=null,loadToken=0,canVerifyRoom=false,canApproveRoom=false,roomStatus={};
  const note=t=>$('s3-message').textContent=t;
  const shortCourse=s=>{
    const c=String(s.course||'').trim();
    if(/^(ba\s*)?multimedia|^bamm$/i.test(c))return 'BAMM';
    return c.length<=9?c.toUpperCase():c.split(/\s+/).map(w=>w[0]||'').join('').toUpperCase().slice(0,7);
  };
  const yearCode=s=>{
    const raw=String(s.academic_year||'').trim();
    if(/^[UP][1-4]$/i.test(raw))return raw.toUpperCase();
    const n=(raw.match(/(?:year|yr|semester|sem|^)[\s-]*([1-4])/i)||[])[1];
    if(!n)return raw.length<=6?raw.toUpperCase():'';
    return (/\b(pg|postgraduate|ma|msc|mcom|master)\b/i.test(String(s.course||''))?'P':'U')+n;
  };
  async function activate(){
    if(!$('dashboard').classList.contains('active'))return;
    const title=$('dashboard-title')?.textContent||'';
    const role=title.startsWith('Master')?'admin':title.startsWith('Warden')?'warden':'';
    panel.hidden=!role;
    if(!role){if(!roomModal.hidden)closeRoom();loadCatalog.invalidate();lastRole='';return;}if(lastRole===role)return;
    lastRole=role;isMaster=role==='admin';importWorkspace.wrap.hidden=true; // Registration-only launch: no CSV/Excel import UI.
    try{
      if(!isMaster){
        const {data:{user},error:authError}=await client.auth.getUser();if(authError||!user)throw Error('Sign in again');
        const data=await rpc('hc_get_user_permissions',{p_user_id:user.id});
        const perms=Object.fromEntries((data||[]).map(p=>[p.permission,p.enabled]));
        canAttendance=!!perms.attendance_manage;
        canCorrect=!!perms.attendance_correct;canVerifyRoom=!!perms.room_verify;canApproveRoom=!!perms.room_change_approve;
        if(!perms.students_view){note('Master has not granted View Student Records permission.');$('s3-list').textContent='Access restricted';return;}
      }else{canAttendance=true;canCorrect=true;canVerifyRoom=true;canApproveRoom=true;}
      roomWorkspace.wrap.hidden=!(canVerifyRoom||canApproveRoom);await load();if(canApproveRoom){await loadRoomQueue();await loadRoomHistory();}
    }catch(e){note('Stage 3.2 setup or access error: '+e.message);}
  }
  async function load(){
    note('Loading students…');
    try{
      const directory=await rpc('hc_stage3_list_students');
      // The server-side RPC already enforces role permissions and active-account eligibility.
      // Do not read hc_account_status directly: its RLS intentionally denies client table access.
      students=directory||[];
      $('s3-total').textContent=students.length;try{const statuses=await rpc('hc_stage33_room_status');roomStatus=Object.fromEntries((statuses||[]).map(x=>[x.student_id,x.verified]));}catch(e){roomStatus={};}
      if(canAttendance||canCorrect)await attendance();else{marks={};locked=false;render();note('Student directory loaded. Attendance permission is disabled.');}
    }catch(e){note(e.message);}
  }
  async function attendance(){
    const token=++loadToken;
    try{
      const date=$('s3-date').value;
      if(!date)throw Error('Select an attendance date');
      const [session,rows]=await Promise.all([
        rpc('hc_stage32_get_session',{p_date:date}),
        rpc('hc_stage3_get_attendance',{p_date:date})
      ]);
      if(token!==loadToken)return;
      locked=!!session?.length;
      marks={};
      if(locked){for(const row of rows)marks[row.student_id]=row.status;}else if(date===today()&&canAttendance){try{const drafts=await rpc('hc_v7_register',{p_date:date});for(const row of drafts)if(row.status==='present')marks[row.student_id]='present';}catch(e){note('Shared draft unavailable: '+e.message);}}
      try{const leaves=await rpc('hc_stage43_leave_periods',{p_date:date});onLeaveIds=new Set((leaves||[]).map(x=>x.student_id));leavePeriods=Object.fromEntries((leaves||[]).map(x=>[x.student_id,x]));}catch(e){try{const leaves=await rpc('hc_stage4_on_leave',{p_date:date});onLeaveIds=new Set((leaves||[]).map(x=>x.student_id));}catch(_){onLeaveIds=new Set();}leavePeriods={};}
      // Before finalization: draft defaults to absent, even if legacy unfinalized marks exist.
      selectedId=null;closeCorrection();
      render();
      await history(date,token);
      note(locked?'Attendance finalized and locked. Authorized correction is available.':`Loaded ${students.length} students. Unmarked until finalization; confirmed shared presence is preserved.`);
    }catch(e){note('Attendance loading failed: '+e.message);}
  }
  async function history(date,token){
    const el=$('s32-history');el.textContent='';
    if(!locked)return;
    try{
      const rows=await rpc('hc_stage32_correction_history',{p_date:date});
      if(token!==loadToken)return;
      if(!rows.length){el.textContent='No attendance corrections recorded.';return;}
      el.innerHTML='<strong>Correction history</strong>'+rows.map(r=>{
        const student=students.find(s=>s.id===r.student_id);
        return `<p>${escape(student?.full_name||r.student_id)}: ${escape(r.old_status)} → ${escape(r.new_status)} · ${escape(r.reason)} · ${escape(new Date(r.corrected_at).toLocaleString())}</p>`;
      }).join('');
    }catch(e){el.textContent='Could not load correction history: '+e.message;}
  }
  // Read-only overview dialog, independent of the attendance register filters.
  const overview=document.createElement('dialog');
  overview.id='hc-overview-dialog';
  overview.innerHTML=`<div class="hc-ov-head"><h3 id="hc-ov-title">Students</h3><button type="button" class="secondary" id="hc-ov-close">✕ Close</button></div><p id="hc-ov-meta" class="hint"></p><label class="hc-ov-search-label" for="hc-ov-search">Search students</label><div class="hc-ov-search-wrap"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/></svg><input type="search" id="hc-ov-search" placeholder="Search students..." autocomplete="off"></div><div id="hc-ov-list"></div>`;
  overview.setAttribute('aria-labelledby','hc-ov-title');document.body.append(overview);
  let overviewKind='',overviewTrigger=null;
  const summaryStatus=s=>onLeaveIds.has(s.id)?'On Leave':marks[s.id]==='present'?'Present':locked?(marks[s.id]?'Absent':'Not recorded'):'Unmarked';
  function drawOverview(){
    if(!overview.open)return;
    if(panel.hidden||!$('dashboard').classList.contains('active')){overview.close();return;}
    const q=$('hc-ov-search').value.trim().toLowerCase();
    const allowed=canAttendance||canCorrect;
    const list=students.filter(s=>!overviewKind||(allowed&&summaryStatus(s).toLowerCase()===overviewKind));
    const matches=list.filter(s=>[s.full_name,s.admission_number,s.course,s.room_number,s.academic_year].join(' ').toLowerCase().includes(q));
    $('hc-ov-meta').textContent=`${matches.length} of ${list.length} students · ${allowed?$('s3-date').value+' · '+(locked?'Finalized':'Draft — not finalized'):'Directory only'}`;
    $('hc-ov-list').innerHTML=matches.length?matches.map(s=>`<details class="hc-ov-row" data-status="${allowed?summaryStatus(s).toLowerCase().replaceAll(' ','-'):'neutral'}"><summary><span><strong>${escape(s.full_name)}</strong><small>${escape(s.admission_number||'—')} · ${escape(s.course||'Course not provided')}</small></span>${allowed?`<span class="hc-ov-status">${escape(summaryStatus(s))}</span>`:''}</summary><dl><dt>Admission number</dt><dd>${escape(s.admission_number||'Not provided')}</dd><dt>Course</dt><dd>${escape(s.course||'Not provided')}</dd><dt>Academic year</dt><dd>${escape(s.academic_year||'Not provided')}</dd><dt>Room</dt><dd>${escape(s.room_number||'Not assigned')}</dd></dl></details>`).join(''):`<p class="hint">${q?'No matching students.':'No students in this category.'}</p>`;
  }
  $('hc-ov-close').onclick=()=>overview.close();
  $('hc-ov-search').addEventListener('input',drawOverview);
  overview.addEventListener('close',()=>overviewTrigger?.focus());
  overview.addEventListener('click',e=>{if(e.target===overview)overview.close();});
  [['.s3-stat-students',''],['.s3-stat-present','present'],['.s3-stat-absent','absent']].forEach(([selector,status])=>{
    const card=panel.querySelector(selector);if(!card)return;
    card.setAttribute('role','button');card.tabIndex=0;card.setAttribute('aria-label',`View ${status||'active'} students`);
    const open=()=>{if(panel.hidden||!$('dashboard').classList.contains('active'))return;if(status&&!canAttendance&&!canCorrect)return;overviewKind=status;overviewTrigger=card;$('hc-ov-title').textContent=status==='present'?'Present Students':status==='absent'?'Absent Students':'Active Students';$('hc-ov-search').value='';overview.showModal();drawOverview();$('hc-ov-close').focus();};
    card.addEventListener('click',open);card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
  });
  window.addEventListener('hc-directory-changed',()=>{if(!panel.hidden&&$('dashboard').classList.contains('active')){load();if(!roomModal.hidden){loadCatalog.invalidate();loadCatalog();}}});
  const filterText=()=>String($("hc45-search")?.value||"").trim().toLowerCase();
  const visibleStudents=()=>students.filter(s=>{const q=filterText();const combined=[s.full_name,s.admission_number,s.course,s.room_number].join(" ").toLowerCase();const yr=String($("hc45-year")?.value||"");const raw=String(s.academic_year||"").toLowerCase();const matchYear=!yr||new RegExp("(?:year|yr|semester|sem|^)[\\s-]*"+yr).test(raw)||raw===yr;const status=$("hc45-status")?.value||"";const onLeave=onLeaveIds.has(s.id);const matchStatus=!status||(status==="leave"?onLeave:!onLeave&&(marks[s.id]==="present"?"present":"absent")===status);return (!q||combined.includes(q))&&matchYear&&matchStatus;});
  ["hc45-search","hc45-year","hc45-status"].forEach(id=>$(id)?.addEventListener(id==="hc45-search"?"input":"change",()=>render()));
  function render(){
    const present=students.filter(s=>!onLeaveIds.has(s.id)&&marks[s.id]==='present').length;
    const onLeaveCount=students.filter(s=>onLeaveIds.has(s.id)).length;
    $('s3-present').textContent=canAttendance||canCorrect?present:'—';
    $('s3-absent').textContent=canAttendance||canCorrect?students.filter(s=>summaryStatus(s)==='Absent').length:'—';
    $('s3-session-stat').textContent=locked?'Locked':'Draft';
    $('s3-session-card').classList.toggle('is-locked',locked);
    $('s32-lock').textContent=locked?'Finalized · Locked':'Draft · not finalized';
    $('s32-finalize').hidden=locked||!canAttendance||$('s3-date').value!==today()||!students.length;
    drawOverview();
    const filtered=visibleStudents();
    $('s3-list').innerHTML=students.length?`<div class="s33-list-heading"><strong>Showing <span>${filtered.length}</span> of ${students.length} students</strong><span class="s33-legend"><i></i> Absent <i></i> Present</span></div><div class="s33-cards">${filtered.map(s=>{
      const on=marks[s.id]==='present';
      const isOnLeave=onLeaveIds.has(s.id);
      const leaveBadge=isOnLeave?'<span class="s33-pill" style="background:#e8f0ff;color:#245fb8">On Leave</span>':'';
      const period=leavePeriods[s.id];
      const leaveDates=isOnLeave&&period?`<span class="hc43-leave-dates"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg> ${escape(period.start_date)} – ${escape(period.end_date)}</span>`:'';
      const toggle=isOnLeave?'<span class="s33-pill" style="background:#e8f0ff;color:#245fb8"><svg class="hc-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg> Attendance locked during leave</span>':locked?`<span class="s33-pill ${on?'present':'absent'}">${on?'Present':locked?'Absent':'Unmarked'}</span>${canCorrect?`<button class="s32-correct-btn secondary" type="button" data-correct-id="${s.id}">Correct</button>`:''}`:
        canAttendance?`<div class="s33-switch-area"><span class="s33-pill ${on?'present':'absent'}">${on?'Present':locked?'Absent':'Unmarked'}</span><button type="button" class="s32-switch ${on?'on':''}" role="switch" aria-checked="${on}" aria-label="Mark ${escape(s.full_name)} ${on?'absent':'present'}" data-switch-id="${s.id}"><span class="s32-knob"></span></button></div>`:'<span class="s33-pill">Restricted</span>';
      return `<div class="s33-student-card"><div class="s33-student-main"><div class="s33-avatar" aria-hidden="true">${escape((s.full_name||'?').trim().charAt(0).toUpperCase())}</div><div class="s33-identity"><strong>${escape(s.full_name)}</strong><span>${escape(s.course||'Course not provided')}</span></div><button class="s33-info" type="button" data-details-id="${s.id}" aria-label="View details for ${escape(s.full_name)}" title="Student details">ⓘ</button></div><div class="s33-student-actions">${leaveDates}${leaveBadge}${toggle}</div></div>`;
    }).join('')}</div>`:'<p class="hint">No approved active students found.</p>';

  }
  let detailsTrigger=null;
  const closeDetails=()=>{const detail=$('s33-details');if(detail.hidden)return;detail.hidden=true;document.body.classList.remove('s33-dialog-open');detailsTrigger?.focus();};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('s33-details').hidden)closeDetails();});
  $('s3-list').addEventListener('click',e=>{
    const info=e.target.closest('[data-details-id]');
    if(info){
      const student=students.find(s=>s.id===info.dataset.detailsId);
      if(!student)return;
      const detail=$('s33-details');
      detailsTrigger=info;
      detail.innerHTML=`<div class="s33-dialog-card"><div class="s33-details-top"><h3 id="s33-dialog-title">Student Details</h3><button type="button" class="secondary" id="s33-close-details">Close</button></div><strong>${escape(student.full_name)}</strong><dl><div><dt>Admission number</dt><dd>${escape(student.admission_number||'Not provided')}</dd></div><div><dt>Course</dt><dd>${escape(student.course||'Not provided')}</dd></div><div><dt>Year</dt><dd>${escape(student.academic_year||'Not provided')}</dd></div><div><dt>Room</dt><dd>${escape(student.room_number||'Not provided')}</dd></div><div><dt>Room status</dt><dd>${roomStatus[student.id]?'Verified':'Not verified'}</dd></div></dl>${canVerifyRoom&&!roomStatus[student.id]&&student.room_number?`<button type="button" data-verify-room="${student.id}">Verify room allocation</button>`:''}</div>`;
      detail.hidden=false;document.body.classList.add('s33-dialog-open');detail.querySelector('#s33-close-details').focus();return;
    }
    const switchBtn=e.target.closest('[data-switch-id]');
    if(switchBtn&&!locked&&canAttendance){const id=switchBtn.dataset.switchId;if(onLeaveIds.has(id)){note('On Leave students cannot be marked Present or Absent.');return;}marks[id]=marks[id]==='present'?'absent':'present';render();Array.from($('s3-list').querySelectorAll('[data-switch-id]')).find(b=>b.dataset.switchId===id)?.focus({preventScroll:true});note('Draft changed. Tap Save & Finalize to store the day.');return;}
    const correctBtn=e.target.closest('[data-correct-id]');
    if(correctBtn&&locked&&canCorrect){
      if(onLeaveIds.has(correctBtn.dataset.correctId)){note('On Leave attendance cannot be corrected to Present or Absent.');return;}
      selectedId=correctBtn.dataset.correctId;
      const s=students.find(x=>x.id===selectedId);
      $('s32-student').textContent=`${s?.full_name||''} · Current: ${marks[selectedId]||'Unknown'}`;
      $('s32-correct-status').value=marks[selectedId]==='present'?'absent':'present';
      $('s32-reason').value='';$('s32-correction').hidden=false;document.body.classList.add('s33-dialog-open');$('s32-correct-status').focus();
    }
  });
  $('s33-details').addEventListener('click',async e=>{const verify=e.target.closest('[data-verify-room]');if(verify){if(!confirm('Verify this student’s current room as official?'))return;verify.disabled=true;try{await rpc('hc_stage33_verify_room',{p_student_id:verify.dataset.verifyRoom});roomStatus[verify.dataset.verifyRoom]=true;closeDetails();note('Room verified.');}catch(err){note('Room verification failed: '+err.message);verify.disabled=false;}return;}if(e.target===$('s33-details')||e.target.closest('#s33-close-details'))closeDetails();});
  const closeCorrection=()=>{if(!$('s32-correction').hidden){$('s32-correction').hidden=true;document.body.classList.remove('s33-dialog-open');}selectedId=null;};
  $('s32-correction').addEventListener('click',e=>{if(e.target===$('s32-correction'))closeCorrection();});
  $('s32-close-x').addEventListener('click',closeCorrection);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('s32-correction').hidden)closeCorrection();});
  async function loadRoomQueue(){if(!canApproveRoom)return;const target=$('s33-room-queue');target.textContent='Loading requests…';try{const rows=await rpc('hc_stage33_room_queue');target.innerHTML=rows.length?rows.map(r=>`<div class="s33-request"><strong>${escape(r.full_name)}</strong><p>${escape(r.old_room||'No room')} → <strong>${escape(r.requested_room)}</strong></p><p>${escape(r.reason)}</p><div class="s32-toolbar"><button type="button" data-room-review="${r.id}" data-approve="true">Approve</button><button type="button" class="secondary" data-room-review="${r.id}" data-approve="false">Reject</button></div></div>`).join(''):'No pending room requests.';}catch(err){target.textContent='Could not load room requests: '+err.message;}}
  $('s33-room-queue').addEventListener('click',async e=>{const btn=e.target.closest('[data-room-review]');if(!btn)return;const approve=btn.dataset.approve==='true';if(!confirm((approve?'Approve':'Reject')+' this room change?'))return;btn.disabled=true;try{await rpc('hc_stage33_review_room',{p_request_id:btn.dataset.roomReview,p_approve:approve});await loadRoomQueue();await loadRoomHistory();await load();await loadCatalog();$('s33-room-msg').textContent='Request reviewed successfully.';}catch(err){$('s33-room-msg').textContent=err.message;btn.disabled=false;}});
  async function loadRoomHistory(){
    if(!canApproveRoom)return;
    const el=$('s33-room-history');el.textContent='Loading history…';
    try{
      const rows=await rpc('hc_stage34_room_history');
      historyRows=rows;
      const statuses=['all','pending','approved','rejected'];
      const normalized=r=>String(r.status||'').toLowerCase();
      const draw=filter=>{
        const selected=rows.map((r,i)=>({...r,_index:i})).filter(r=>filter==='all'||normalized(r).includes(filter));
        el.innerHTML=selected.length?selected.map(r=>`<button type="button" class="hc-room-compact" data-room-history-index="${r._index}"><span><strong>${escape(r.full_name)}</strong><small>Room ${escape(r.old_room||'—')} → ${escape(r.requested_room)}</small></span><span class="hc-status ${escape(r.status)}">${escape(r.status)}</span><span class="hc-room-chevron" aria-hidden="true">›</span></button>`).join(''):'No matching room changes.';
      };
      let filters=roomPanel.querySelector('#hc-room-filters');
      if(!filters){filters=document.createElement('div');filters.id='hc-room-filters';filters.className='hc-room-filters';el.before(filters);filters.addEventListener('click',e=>{const b=e.target.closest('[data-room-filter]');if(!b)return;filters.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));draw(b.dataset.roomFilter);});}
      filters.innerHTML=statuses.map((v,i)=>`<button type="button" class="${i===0?'active':''}" data-room-filter="${v}">${v[0].toUpperCase()+v.slice(1)}</button>`).join('');
      draw('all');
      $('s33-history-msg').textContent='All pending, approved and rejected room-change requests.';
    }catch(e){el.textContent='History unavailable. Install STAGE3_4_ROOM_HISTORY.sql in Supabase.';$('s33-history-msg').textContent=e.message;}
  }
  $('s33-refresh-history').addEventListener('click',loadRoomHistory);
  $('s33-refresh-rooms').addEventListener('click',async()=>{await loadRoomQueue();await loadRoomHistory();});
  $('s32-finalize').addEventListener('click',async()=>{
    if(locked||!canAttendance||$('s3-date').value!==today())return;
    const presentIds=students.filter(s=>!onLeaveIds.has(s.id)&&marks[s.id]==='present').map(s=>s.id);
    const absent=students.length-presentIds.length-onLeaveIds.size;
    if(!confirm(`FINALIZE attendance for ${$('s3-date').value}?\nPresent: ${presentIds.length}\nAbsent: ${absent}\nOn Leave: ${onLeaveIds.size}\nThis will lock the date. Only Master or an individually authorized Warden can correct it with a reason.`))return;
    $('s32-finalize').disabled=true;
    try{
      const n=await rpc('hc_stage32_finalize',{p_date:$('s3-date').value,p_present_ids:presentIds});
      await attendance();note(`Finalized and locked ${n} student attendance records.`);
    }catch(e){note('Finalization failed: '+e.message);}
    finally{$('s32-finalize').disabled=false;}
  });
  $('s32-save-correction').addEventListener('click',async()=>{
    if(!locked||!canCorrect||!selectedId)return;
    if(onLeaveIds.has(selectedId)){note('On Leave attendance is protected.');return;}
    const reason=$('s32-reason').value.trim();const status=$('s32-correct-status').value;
    if(reason.length<10){note('Correction reason is compulsory: at least 10 characters.');return;}
    if(status===marks[selectedId]){note('Choose a different attendance status.');return;}
    if(!confirm('Save this audited attendance correction?'))return;
    $('s32-save-correction').disabled=true;
    try{
      await rpc('hc_stage32_correct',{p_student_id:selectedId,p_date:$('s3-date').value,p_status:status,p_reason:reason});
      await attendance();note('Correction saved and recorded in history.');
    }catch(e){note('Correction failed: '+e.message);}
    finally{$('s32-save-correction').disabled=false;}
  });
  $('s32-cancel-correction').addEventListener('click',closeCorrection);
  $('s3-reload').addEventListener('click',async()=>{await load();if(canApproveRoom){await loadRoomQueue();await loadRoomHistory();}});
  $('s3-attendance-load').addEventListener('click',attendance);
  $('s3-date').addEventListener('change',attendance);
  $('s3-file').addEventListener('change',async e=>{
    parsed=[];$('s3-upload').disabled=true;
    const file=e.target.files[0];if(!file)return;
    if(file.size>5*1024*1024){$('s3-preview').textContent='Choose a file smaller than 5 MB.';return;}
    try{
      if(!window.XLSX)throw Error('Excel reader unavailable. Check internet connection.');
      const book=XLSX.read(await file.arrayBuffer(),{type:'array'});
      const raw=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{defval:'',raw:false});
      const clean=k=>k.toLowerCase().trim().replace(/[\s-]+/g,'_');
      parsed=raw.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[clean(k),String(v).trim()])));
      if(!parsed.length||parsed.length>500||parsed.some(r=>!r.admission_number||!r.full_name))throw Error('Use 1–500 rows with admission_number and full_name columns.');
      if(new Set(parsed.map(r=>r.admission_number)).size!==parsed.length)throw Error('Duplicate admission numbers in this file.');
      $('s3-preview').textContent=`Ready: ${parsed.length} students. Preview: ${parsed.slice(0,3).map(r=>r.admission_number+' — '+r.full_name).join(' | ')}`;
      $('s3-upload').disabled=false;
    }catch(err){parsed=[];$('s3-upload').disabled=true;$('s3-preview').textContent=err.message;}
  });
  $('s3-upload').addEventListener('click',async()=>{
    if(!isMaster||!parsed.length||!confirm(`Import/update ${parsed.length} students?`))return;
    $('s3-upload').disabled=true;
    try{const n=await rpc('hc_stage3_import_students',{p_rows:parsed});parsed=[];$('s3-preview').textContent='Import complete.';await load();note(`${n} student records imported/updated.`);}
    catch(e){note(e.message);$('s3-upload').disabled=false;}
  });
  const studentRoom=document.createElement('section');studentRoom.id='s33-student-room';studentRoom.className='master-panel';studentRoom.hidden=true;
  studentRoom.innerHTML=`<div class="master-heading"><div><span class="eyebrow">STUDENT SERVICES</span><h2>My Room</h2><p>Check your room allocation and request a change.</p></div></div><div class="panel"><p id="s33-my-room">Loading room…</p><button type="button" id="s33-show-room-form" class="hc-request-button" hidden>＋ Request New Room</button><form id="s33-room-form" hidden><div class="hc-form-heading"><strong>Request Room Change</strong><button type="button" class="secondary" id="s33-cancel-room-form">✕ Close</button></div><label>Requested new room<input id="s33-request-room" maxlength="80" required placeholder="New room number"></label><label>Reason (at least 10 characters)<textarea id="s33-request-reason" minlength="10" maxlength="1000" required placeholder="Why do you need a room change?"></textarea></label><button type="submit">Submit Room Change Request</button></form><p id="s33-student-msg" role="status"></p></div>`;
  dashboard.insertBefore(studentRoom,dashboard.querySelector('.actions'));
  async function loadStudentRoom(){try{const data=await rpc('hc_stage33_my_room');if(!data?.linked){$('s33-my-room').textContent='No imported student record is linked to this account. Ask Master to match your admission number.';return;}$('s33-my-room').textContent=`Current room: ${data.room||'Not assigned'} · ${data.verified?'Verified':'Pending verification'}${data.pending?' · Room change requested: '+data.pending.room:''}`;$('s33-room-form').hidden=true;$('s33-show-room-form').hidden=!!data.pending;}catch(err){$('s33-my-room').textContent='Room service setup required: '+err.message;}}
  $('s33-show-room-form').addEventListener('click',()=>{$('s33-room-form').hidden=false;$('s33-show-room-form').hidden=true;$('s33-request-room').focus();});
  $('s33-cancel-room-form').addEventListener('click',()=>{$('s33-room-form').hidden=true;$('s33-show-room-form').hidden=false;});
  $('s33-room-form').addEventListener('submit',async e=>{e.preventDefault();const room=$('s33-request-room').value.trim(),reason=$('s33-request-reason').value.trim();if(!room||reason.length<10)return;$('s33-student-msg').textContent='Submitting…';try{await rpc('hc_stage33_request_room',{p_room:room,p_reason:reason});$('s33-student-msg').textContent='Request submitted for approval.';await loadStudentRoom();}catch(err){$('s33-student-msg').textContent=err.message;}});
  let lastStudentMode=false;
  const sync=()=>{
    if($('dashboard').classList.contains('active')){const isStudent=($('dashboard-title')?.textContent||'').startsWith('Student');studentRoom.hidden=!isStudent;if(isStudent&&!lastStudentMode)loadStudentRoom();lastStudentMode=isStudent;activate();}
    else{if(!roomModal.hidden)closeRoom();loadCatalog.invalidate();if(overview.open)overview.close();students=[];marks={};onLeaveIds=new Set();lastRole='';lastStudentMode=false;panel.hidden=true;studentRoom.hidden=true;loadToken++;}
  };
  new MutationObserver(sync).observe($('dashboard'),{attributes:true,attributeFilter:['class']});
  new MutationObserver(sync).observe($('dashboard-title'),{childList:true,characterData:true,subtree:true});
  sync();
})();

