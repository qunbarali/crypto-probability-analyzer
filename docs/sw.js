/* Crypto Probability Analyzer service worker: caches the app shell so the
   installed app opens offline. Live market data is always fetched fresh
   (network-only for API/data requests). Notifications are shown through
   this registration (registration.showNotification) because Android Chrome
   throws on `new Notification()` from the page. There is no push server,
   so fully-closed push alerts are not possible; periodic background sync
   is best-effort and Chrome may limit it. */
const CACHE='crypto-analyzer-v11';
const SHELL=['.','index.html','styles.css','app.js','manifest.webmanifest','icons/icon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==self.location.origin)return; // live data: network only
  if(url.pathname.includes('/api/'))return;
  // Stale-while-revalidate for the app shell: instant repeat loads,
  // refreshed in the background; only successful responses are cached.
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(cached=>{
    const network=fetch(e.request).then(r=>{
      if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}
      return r;});
    if(cached){network.catch(()=>{});return cached;}
    return network.catch(()=>caches.match('index.html'));
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const target=(e.notification.data&&e.notification.data.url)||'.';
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async list=>{
    for(const c of list){
      if('focus' in c){try{if(c.url!==target&&'navigate' in c)await c.navigate(target);}catch(err){}return c.focus();}
    }
    if(clients.openWindow)return clients.openWindow(target);
  }));});
self.addEventListener('periodicsync',e=>{
  if(e.tag!=='revival-check')return;
  // Best effort only: ask any open/installed client to run the 10-minute
  // check. With no client running there is no push server to alert from.
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const c of list)c.postMessage({type:'revival-check'});
  }));});
