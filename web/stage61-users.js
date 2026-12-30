/* Stage 6.1: Master account list and block/unblock UI; server authorization via RPC. */
(()=>{
 const db=window.hcClient, section=document.getElementById('hc-user-management');
 if(!db||!section)return;
 const list=document.getElementById('hc-users-list'), status=document.getElementById('hc-users-status'), search=document.getElementById('hc-users-search');
 let users=[], busy=false;
 function el(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;}
 function showDeleteReview(u){
   if(busy||u.role==='admin')return;
   document.getElementById('hc-delete-review-modal')?.remove();
   const backdrop=el('div',undefined,'hc-delete-backdrop');backdrop.id='hc-delete-review-modal';
   const dialog=el('div',undefined,'hc-delete-dialog');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Delete account');
   const head=el('div',undefined,'hc-delete-heading');head.append(el('span','!','hc-delete-icon'),el('h3','Delete account?'));
   const info=el('div',undefined,'hc-delete-info');for(const [label,value] of [['Name',u.full_name||'Not provided'],['Email',u.email||'Not provided'],['Role',u.role||'Unassigned']]){const r=el('div',undefined,'hc-delete-info-row');r.append(el('span',label),el('strong',value));info.append(r);}
   const label=el('label','Type DELETE to confirm');const input=el('input');input.autocomplete='off';input.placeholder='DELETE';input.autocapitalize='characters';input.spellcheck=false;label.append(input);
   const msg=el('p','','notice-text');msg.setAttribute('role','status');
   const footer=el('div',undefined,'hc-delete-footer');const close=el('button','Cancel','hc-delete-close'),del=el('button','Delete account','hc-action-delete');close.type=del.type='button';del.disabled=true;footer.append(close,del);
   dialog.append(head,el('p','Permanently remove login access. If linked hostel records would be affected, deletion is refused.','hc-delete-desc'),info,label,msg,footer);backdrop.append(dialog);document.body.append(backdrop);
   const previous=document.activeElement;function dismiss(){if(busy)return;document.removeEventListener('keydown',onKey);backdrop.remove();previous?.focus();}
   function onKey(e){if(e.key==='Escape')dismiss();if(e.key==='Tab'){const nodes=[input,close,del].filter(n=>!n.disabled);if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus();}}}
   input.oninput=()=>{del.disabled=input.value.trim().toUpperCase()!=='DELETE'||busy;};close.onclick=dismiss;backdrop.onclick=e=>{if(e.target===backdrop)dismiss();};document.addEventListener('keydown',onKey);close.focus();
   del.onclick=async()=>{if(busy||input.value.trim().toUpperCase()!=='DELETE')return;busy=true;del.disabled=close.disabled=input.disabled=true;msg.classList.remove('hc-delete-error');msg.textContent='Checking linked records…';try{const {error}=await db.rpc('hc_master_delete_account',{p_user_id:u.user_id,p_confirmation:input.value.trim().toUpperCase()});if(error)throw error;busy=false;dismiss();await load();status.textContent='Account deleted successfully.';window.dispatchEvent(new Event('hc-directory-changed'));}catch(e){msg.textContent='Unable to delete: '+(e.message||e);msg.classList.add('hc-delete-error'); }finally{busy=false;close.disabled=input.disabled=false;del.disabled=input.value.trim().toUpperCase()!=='DELETE';}};
 }
 function render(){list.replaceChildren();const q=search.value.trim().toLowerCase();const matches=users.filter(u=>[u.full_name,u.email,u.role].some(v=>String(v||'').toLowerCase().includes(q)));
  if(!matches.length){list.append(el('p','No matching users.'));return;}
  for(const u of matches){const card=el('div',undefined,'hc-user-row');const details=el('div');details.append(el('strong',u.full_name||u.email||'Unnamed account'),el('p',(u.role||'Unassigned')+' · '+(u.account_status||'active')));card.append(details);
   const actions=el('div',undefined,'hc-user-actions');const view=el('button','Details','secondary');view.type='button';view.onclick=()=>{const panel=card.querySelector('.hc-user-detail');if(panel){panel.remove();return;}const p=el('div',undefined,'hc-user-detail');p.append(el('p','Email: '+(u.email||'Not provided')),el('p','Phone: '+(u.phone||'Not provided')),el('p','Role: '+(u.role||'Unassigned')),el('p','Status: '+(u.account_status||'active')));card.append(p);};view.classList.add('hc-action-details');actions.append(view);
   const block=el('button',u.account_status==='blocked'?'Unblock':'Block','secondary');block.type='button';block.disabled=u.role==='admin';block.onclick=async()=>{if(busy)return;const next=u.account_status==='blocked'?'active':'blocked';if(!confirm((next==='blocked'?'Block':'Unblock')+' '+(u.full_name||u.email)+'?'))return;busy=true;block.disabled=true;status.textContent='Updating account…';try{const {error}=await db.rpc('hc_master_set_account_status',{p_user_id:u.user_id,p_status:next});if(error)throw error;status.textContent='Account status updated.';window.dispatchEvent(new Event('hc-directory-changed'));await load();}catch(e){status.textContent='Update failed: '+(e.message||e);}finally{busy=false;block.disabled=false;}};block.classList.add(u.account_status==='blocked'?'hc-action-unblock':'hc-action-block');actions.append(block);
   const del=el('button','Delete','secondary');del.type='button';
   del.disabled=u.role==='admin';
   del.title=u.role==='admin'?'Master accounts cannot be deleted here':'Permanently delete account';
   del.classList.add('hc-action-delete');
   del.onclick=()=>showDeleteReview(u);

   actions.append(del);card.append(actions);list.append(card);
  }
 }
 async function load(){if(section.closest('#admin-review')?.hidden)return;status.textContent='Loading users…';try{const {data,error}=await db.rpc('hc_master_users');if(error)throw error;users=data||[];status.textContent=users.length+' registered account(s).';render();}catch(e){status.textContent='Unable to load users: '+(e.message||e)+'. Run Stage 6.1 SQL first.';}}
 search.addEventListener('input',render);document.getElementById('hc-users-reload').addEventListener('click',load);
 new MutationObserver(()=>{if(!document.getElementById('admin-review').hidden && document.getElementById('dashboard').classList.contains('active'))load();}).observe(document.getElementById('admin-review'),{attributes:true,attributeFilter:['hidden']});
 document.getElementById('refresh-account')?.addEventListener('click',()=>setTimeout(load,350));
 // UI-level account gate; not a substitute for database-side RLS/RPC restrictions.
 const dashboard=document.getElementById('dashboard');let checking=false;
 async function gate(){if(checking||!dashboard.classList.contains('active'))return;checking=true;try{const {data,error}=await db.rpc('hc_my_account_status');if(error)return;if(data==='blocked'){dashboard.classList.remove('active');document.getElementById('pending').classList.add('active');document.getElementById('pending-greeting').textContent='Your account has been blocked by Hostel Administration. Contact Master for assistance.';document.getElementById('account-status-chip').textContent='Account Blocked';}}finally{checking=false;}}
 new MutationObserver(gate).observe(dashboard,{attributes:true,attributeFilter:['class']});
})();
