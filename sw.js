const V='uniform-v15';
const IMG='uniform-img-v1';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V&&k!==IMG).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.origin!==location.origin){
    /* photos produits (Uniqlo, Bellroy, Apple) : gardées pour le mode hors ligne */
    if(e.request.destination==='image'){
      e.respondWith(caches.open(IMG).then(c=>c.match(e.request).then(hit=>hit||fetch(e.request).then(res=>{c.put(e.request,res.clone());return res}).catch(()=>hit))));
    }
    return;
  }
  if(u.pathname.startsWith('/api/'))return;
  /* page et code : réseau d'abord, pour que les mises à jour arrivent tout de suite ; cache si hors ligne */
  if(e.request.mode==='navigate'||/\.(html|js|webmanifest)$/.test(u.pathname)||u.pathname==='/'){
    if(!u.pathname.startsWith('/vendor/')){
      e.respondWith(fetch(e.request).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(e.request,cp))}return res})
        .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(h=>h||caches.match('./index.html'))));
      return;
    }
  }
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(hit=>{
    const net=fetch(e.request).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(e.request,cp))}return res})
      .catch(()=>hit||caches.match('./index.html'));
    return hit||net;
  }));
});
