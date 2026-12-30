(() => {
  if (window.Capacitor?.isNativePlatform?.()) return;
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!apple) return;
  const recovery = () => window.hcRecoveryLinkOpening || /#(?:reset-password|forgot-password)$/.test(location.hash);
  const dash = document.getElementById('dashboard');
  if (!standalone) {
    const banner = document.createElement('aside');
    banner.className='hc61-install';
    banner.setAttribute('aria-label','Install Hostel Cloud');
    banner.hidden=true;
    banner.innerHTML='<div class="hc61-install-header"><img src="/icons/apple-touch-icon.png" alt=""><div><h2>Install Hostel Cloud</h2><p>Open it from your Home Screen.</p></div><button type="button" class="hc61-close" aria-label="Dismiss installation instructions">×</button></div><ol><li>Open this website in Safari.</li><li>Tap <strong>Share</strong> (or the page menu, then Share).</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Enable <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li></ol><button type="button" class="hc61-primary">Got it</button>';
    document.body.append(banner);
    function hide() { banner.hidden=true; try{sessionStorage.setItem('hc61-install-dismissed','1')}catch{} }
    banner.querySelectorAll('button').forEach(b=>b.onclick=hide);
    const link=document.createElement('button');
    link.type='button';link.className='hc61-footer-install';link.textContent='Install on iPhone / iPad';
    link.onclick=()=>{if(!recovery())banner.hidden=false};
    document.querySelector('footer')?.append(link);
    function showIfAppropriate() {
      if(recovery()){banner.hidden=true;return;}
      try{if(sessionStorage.getItem('hc61-install-dismissed'))return}catch{}
      if(document.documentElement.dataset.sessionChecking)return;
      banner.hidden=false;
    }
    addEventListener('hashchange',showIfAppropriate);
    new MutationObserver(showIfAppropriate).observe(document.documentElement,{attributes:true,attributeFilter:['data-session-checking']});
    setTimeout(showIfAppropriate,1000);
    return;
  }
  if (!dash) return;
  const card=document.createElement('aside');
  card.className='hc61-push'; card.hidden=true;
  const copy=document.createElement('p'); const label=document.createElement('strong'); label.textContent='Phone notifications';
  const status=document.createElement('span');status.setAttribute('role','status');copy.append(label,status);
  const enable=document.createElement('button');enable.type='button';enable.className='hc61-primary';enable.textContent='Enable notifications';
  card.append(copy,enable);dash.prepend(card);
  const supported = () => 'Notification' in window && 'serviceWorker' in navigator;
  let registered=false,busy=false;
  function sync(){
    card.hidden=!dash.classList.contains('active')||recovery()||registered;
    if(!supported()){status.textContent='Background alerts require iOS or iPadOS 16.4 or later.';enable.hidden=true;return;}
    if(Notification.permission==='denied'){status.textContent='Notifications are off. Allow Hostel Cloud in iPhone Settings → Notifications.';enable.hidden=true;return;}
    enable.hidden=false;
    if(!busy){status.textContent=Notification.permission==='granted'?'Connect this phone to your account for background alerts.':'Allow Hostel Cloud to send updates when the app is closed.';enable.textContent=Notification.permission==='granted'?'Connect notifications':'Enable notifications';}
  }
  enable.onclick=async()=>{
    if(busy)return;
    busy=true;enable.disabled=true;status.textContent='Connecting…';
    try{
      if(!window.hc50Enable)throw Error('Notification setup is unavailable. Reload and try again.');
      if(await window.hc50Enable()){registered=true;card.hidden=true;}
      else status.textContent='Please sign in again and retry.';
    }catch(e){status.textContent=e.message||'Unable to enable notifications. Try again.';}
    finally{busy=false;enable.disabled=false;}
  };
  addEventListener('hc61-push-registered',()=>{registered=true;sync();});
  new MutationObserver(()=>{if(!dash.classList.contains('active'))registered=false;sync()}).observe(dash,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(supported()&&Notification.permission!=='granted')registered=false;sync()}});
  sync();
})();
