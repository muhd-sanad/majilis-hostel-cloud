/* V6.1: shared browser push, including iOS Home Screen web apps. Native Android is unchanged. */
(() => {
  if (window.Capacitor?.isNativePlatform?.()) return;
  const db = window.hcClient;
  if (!db) return;
  const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  window.hc61IsAppleMobile = appleMobile;
  let messaging, registering = null, paused = false, last = 0, asked = false;
  async function setup() {
    const c = window.HC_FIREBASE;
    if (!c?.config?.projectId || !c.vapidKey) throw Error('Firebase public configuration is missing');
    if (!window.firebase || !(await firebase.messaging.isSupported())) throw Error('Push is not supported on this device');
    if (!firebase.apps.length) firebase.initializeApp(c.config);
    return messaging ||= firebase.messaging();
  }
  window.hc50Enable = () => {
    if (paused) return Promise.reject(Error('Sign-out is in progress'));
    if (registering) return registering;
    if (appleMobile && !installed()) return Promise.reject(Error('Install Hostel Cloud from Safari using Add to Home Screen, then open the app'));
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return Promise.reject(Error('Push requires a supported device (iOS/iPadOS 16.4 or later)'));
    if (!document.querySelector('#dashboard.active')) return Promise.reject(Error('Please sign in first'));
    // Call directly in the click stack, before any async work.
    const permission = Notification.permission === 'default' ? Notification.requestPermission() : Promise.resolve(Notification.permission);
    registering = (async () => {
      if (await permission !== 'granted') throw Error('Notifications are not allowed. Check your device settings.');
      if (paused) return false;
      const { data, error } = await db.auth.getSession();
      if (error) throw error;
      const userId = data.session?.user?.id;
      if (!userId) throw Error('Please sign in first');
      const m = await setup();
      const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {scope:'/'});
      const ready = reg.active ? reg : await navigator.serviceWorker.ready;
      const token = await m.getToken({vapidKey:window.HC_FIREBASE.vapidKey,serviceWorkerRegistration:ready});
      if (!token) throw Error('No device token received');
      const current = await db.auth.getSession();
      if (current.error) throw current.error;
      if (paused || current.data.session?.user?.id !== userId) {
        await m.deleteToken().catch(()=>{});
        return false;
      }
      const r = await db.rpc('hc50_register',{p_token:token});
      if (r.error) throw r.error;
      localStorage.setItem('hc50-token',token);
      last = Date.now();
      window.dispatchEvent(new Event('hc61-push-registered'));
      return true;
    })().finally(()=>{registering=null;});
    return registering;
  };
  window.hc50Disable = async () => {
    paused = true;
    try {
      if (registering) await registering.catch(()=>{});
      const token=localStorage.getItem('hc50-token');
      if (token) {
        const r=await db.rpc('hc50_unregister',{p_token:token});
        if(r.error) throw r.error;
        try { await (await setup()).deleteToken(); } finally { localStorage.removeItem('hc50-token'); }
      }
      last=0;
    } catch(e) { paused=false; throw e; }
  };
  window.hc51AutoPush = async (gesture=false) => {
    if (paused || registering || !document.querySelector('#dashboard.active') || !('Notification' in window)) return;
    if (appleMobile && !installed()) return;
    if (Notification.permission==='denied') return;
    if (Notification.permission==='default' && (appleMobile || !gesture || asked)) return;
    if (Notification.permission==='granted' && Date.now()-last<60000) return;
    if (Notification.permission==='default') asked=true;
    try { await window.hc50Enable(); } catch(e) { console.warn('Push registration:',e.message); }
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)window.hc51AutoPush()});
  setInterval(()=>window.hc51AutoPush(),60000);
  window.hc51AutoPush();
})();
