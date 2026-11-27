const scope=self.registration.scope;
const cacheName='nar-studio-v3-'+scope;
const shell=['./','./index.html','./style.css?v=3','./app.js?v=3','./archive.js','./motion.js','./animation.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const urls=new Set(shell.map(path=>new URL(path,scope).href));
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    await self.clients.claim();
    await Promise.all(['v1','v2'].map(version=>caches.delete('nar-studio-'+version+'-'+scope)));
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!urls.has(event.request.url))return;
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});
