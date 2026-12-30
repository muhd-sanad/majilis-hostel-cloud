/* Stage 6.2: full-screen Manage Users workspace. No database schema changes. */
(()=>{
 const panel=document.getElementById('hc-user-management');
 const admin=document.getElementById('admin-review');
 if(!panel||!admin)return;
 const anchor=document.createComment('Manage Users original position');
 panel.parentNode.insertBefore(anchor,panel);
 const open=document.createElement('button');open.type='button';open.id='hc-open-users';open.className='secondary';open.textContent='Open Manage Users';
 const heading=panel.querySelector('.master-heading');
 const close=document.createElement('button');close.type='button';close.className='secondary';close.textContent='← Back to Master Dashboard';close.id='hc-close-users';
 heading.prepend(close);
 const launch=document.createElement('div');launch.className='hc-users-launch';
 const label=document.createElement('div');label.innerHTML='<strong>Manage Users</strong><p>View accounts, details and access controls in a full-screen workspace.</p>';
 launch.append(label,open);anchor.parentNode.insertBefore(launch,anchor);
 let previousFocus=null;
 function show(){if(admin.hidden)return;previousFocus=document.activeElement;document.body.append(panel);panel.classList.add('hc-users-fullscreen');document.body.classList.add('hc-users-open');document.getElementById('hc-users-reload')?.click();close.focus();}
 function hide(){panel.classList.remove('hc-users-fullscreen');document.body.classList.remove('hc-users-open');anchor.parentNode.insertBefore(panel,anchor.nextSibling);previousFocus?.focus?.();}
 open.addEventListener('click',show);close.addEventListener('click',hide);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('hc-users-fullscreen'))hide();});
 const observer=new MutationObserver(()=>{if(admin.hidden&&panel.classList.contains('hc-users-fullscreen'))hide();});
 observer.observe(admin,{attributes:true,attributeFilter:['hidden']});
})();
