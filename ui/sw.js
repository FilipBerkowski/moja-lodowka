self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('pushsubscriptionchange',e=>e.waitUntil((async()=>{
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
 for(const win of windows)win.postMessage({type:'push-changed'})
})()))
self.addEventListener('push',e=>e.waitUntil((async()=>{
 let data={}
 try{data=e.data.json()}catch{}
 const body=data.tag==='test'?'Powiadomienie testowe.':'Sprawdź zbliżające się terminy w aplikacji.'
 await self.registration.showNotification('Moja lodówka',{body,tag:data.tag,icon:'/192.png'})
 if(data.adminReceipt){
  try{await fetch('/api/test-shown',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:data.adminReceipt})})}catch{}
 }
 if(data.receipt){
  try{await fetch('/api/receipt',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({receipt:data.receipt})})}catch{}
 }
 if(data.tag==='test'&&data.testId){
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  for(const win of windows)win.postMessage({type:'push-test',id:data.testId})
 }
 if(data.badge!=null)await navigator.setAppBadge?.(data.badge)
})()))
self.addEventListener('notificationclick',e=>{
 e.notification.close()
 e.waitUntil((async()=>{
  const windows=await clients.matchAll({type:'window',includeUncontrolled:true})
  if(windows.length){windows[0].postMessage('due');return windows[0].focus()}
  return clients.openWindow('/?due=1')
 })())
})
