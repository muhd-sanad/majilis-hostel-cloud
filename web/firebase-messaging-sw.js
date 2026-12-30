self.addEventListener('notificationclick', event => {
 event.notification.close();
 event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async windows=>{for(const w of windows){if(new URL(w.url).origin===self.location.origin){await w.focus();return;}}return clients.openWindow('/#dashboard');}));
});
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
self.window=self; importScripts('/firebase-config.js');
if(self.HC_FIREBASE.config.projectId){firebase.initializeApp(self.HC_FIREBASE.config);firebase.messaging();}
if(self.HC_FIREBASE.config.projectId){firebase.messaging().onBackgroundMessage(payload=>{const id=payload.data?.notification_id;if(!id)return;return self.registration.showNotification('Hostel Cloud',{body:'You have a new notification. Open Hostel Cloud to view it.',icon:'/icons/icon-192.png',tag:id,data:{notification_id:id}});});}
