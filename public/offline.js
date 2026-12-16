// Trial-only Service Worker. Registered solely by trial.js; the production
// app (index.html + app.js) and the Android bundle never register a worker.
const cacheName='hitoiki-trial-shell-1';
const shell=['/','/trial.css','/icon.png','/leaf.png','/scene-names.js','/i18n.js','/records.js','/life.js','/community.js','/settings.js','/trial.js','/app.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('hitoiki-shell-')||k.startsWith('hitoiki-trial-shell-'))&&k!==cacheName).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);if(url.origin!==location.origin||e.request.method!=='GET')return;
 if(shell.includes(url.pathname))e.respondWith(fetch(e.request).then(async r=>{if(r.ok&&!r.redirected){const c=await caches.open(cacheName);await c.put(url.pathname,r.clone())}return r}).catch(()=>caches.match(url.pathname)));
 else if(/^\/scenes\/\d{3}-(day|night|evening|morning)\.webp$/.test(url.pathname))e.respondWith(caches.open(cacheName).then(async c=>{const old=await c.match(e.request);if(old)return old;const res=await fetch(e.request);if(res.ok){await c.put(e.request,res.clone());const keys=(await c.keys()).filter(k=>new URL(k.url).pathname.startsWith('/scenes/'));for(const k of keys.slice(0,-8))await c.delete(k)}return res}));
});
