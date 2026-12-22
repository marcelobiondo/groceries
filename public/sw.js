// No private list data is cached. A fresh authenticated connection is required.
const CACHE='groceries-static-v1';
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting())});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const c of await caches.keys())if(c.startsWith('groceries-static-')&&c!==CACHE)await caches.delete(c);await self.clients.claim()})())});
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);if(event.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Groceries</title><body style="font-family:system-ui;background:#161616;color:white;padding:24px"><h1>Groceries</h1><p>Você está sem conexão. Reconecte para acessar suas listas.</p><button onclick="location.reload()">Tentar novamente</button></body>',{headers:{'content-type':'text/html; charset=utf-8'}})));return}
 if(u.pathname.startsWith('/assets/')||/^\/icon-\d+\.png$/.test(u.pathname))event.respondWith((async()=>{const c=await caches.open(CACHE),hit=await c.match(event.request);if(hit)return hit;const r=await fetch(event.request);if(r.ok&&!r.redirected)await c.put(event.request,r.clone());return r;})());
});
