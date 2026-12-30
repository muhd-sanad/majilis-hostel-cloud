/* Hostel Cloud: accessible password visibility toggles for all password fields. */
(()=>{
 const eye='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
 const off='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A11 11 0 0 1 12 5c6.4 0 10 7 10 7a15 15 0 0 1-3.3 4.1M6.1 6.1C3.5 8 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.2-1"/><path d="M10 10a3 3 0 0 0 4 4"/></svg>';
 function enhance(input){
  if(input.dataset.hcVisibility==='yes')return;
  input.dataset.hcVisibility='yes';
  const wrap=document.createElement('span');wrap.className='hc-password-wrap';
  input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);
  const btn=document.createElement('button');btn.type='button';btn.className='hc-password-toggle';btn.setAttribute('aria-label','Show password');btn.setAttribute('aria-pressed','false');btn.title='Show password';btn.innerHTML=eye;
  btn.addEventListener('click',()=>{const show=input.type==='password';input.type=show?'text':'password';btn.innerHTML=show?off:eye;btn.setAttribute('aria-label',show?'Hide password':'Show password');btn.setAttribute('aria-pressed',String(show));btn.title=show?'Hide password':'Show password';});
  wrap.appendChild(btn);
 }
 function scan(){document.querySelectorAll('input[type="password"],input[data-hc-visibility="yes"]').forEach(enhance)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan);else scan();
 new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
})();
