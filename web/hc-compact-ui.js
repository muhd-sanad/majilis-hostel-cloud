/* Compact role-specific form sections; never hide mandatory family fields. */
(() => {
 const grid=document.getElementById('role-fields');
 const title=document.getElementById('form-title');
 if(!grid||!title)return;
 function decorate(){
   grid.querySelectorAll('.hc-optional-details,.hc-role-section-heading').forEach(e=>e.remove());
   const role=title.textContent.toLowerCase();
   if(!role.includes('student')&&!role.includes('parent'))return;
   const heading=document.createElement('div');
   heading.className='hc-role-section-heading';
   heading.innerHTML=role.includes('parent')?'<span aria-hidden="true">🎓</span><div><strong>Student information</strong><small>Required for Master verification</small></div>':'<span aria-hidden="true">👥</span><div><strong>Parent / guardian information</strong><small>Required for registration</small></div>';
   const first=role.includes('parent')?grid.querySelector('[name="relationship"]')?.closest('label'):grid.querySelector('[name="guardianName"]')?.closest('label');
   if(first)first.before(heading);
 }
 const obs=new MutationObserver(()=>{obs.disconnect();decorate();obs.observe(grid,{childList:true});});
 obs.observe(grid,{childList:true});decorate();
})();
