/* Registration heading only. Role is selected on the account-type selection page. */
(()=>{
 const form=document.getElementById('registration-form');
 const title=document.getElementById('form-title');
 if(!form||!title)return;
 const banner=document.createElement('div');
 banner.className='hc-registration-banner';
 banner.innerHTML='<span class="hc-banner-icon" aria-hidden="true">♙</span><span><strong id="hc-banner-title"></strong><small>Secure account request · Master approval required</small></span>';
 form.prepend(banner);
 const update=()=>{document.getElementById('hc-banner-title').textContent=title.textContent.replace(/^Complete Registration\s*[—-]\s*/,'')};
 new MutationObserver(update).observe(title,{childList:true,subtree:true});update();
 form.querySelector('.actions')?.classList.add('hc-registration-actions');
})();
