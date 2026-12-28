// Wizja SE 1.0.0. Aplikacja otwiera się z pamięci tabletu, bez internetu.
// Pliki leżą we własnej bazie, a nie w Cache Storage, bo inne aplikacje pod tym adresem czyszczą cały Cache Storage.
const V='1.0.0',F=["./", "index.html", "app.js", "app.css", "manifest.webmanifest", "icon-192.png", "icon-512.png", "hg-latin-400.woff2", "hg-latin-700.woff2", "hg-latin-ext-400.woff2", "hg-latin-ext-700.woff2"],abs=f=>new URL(f,self.registration.scope).pathname;
const db=()=>new Promise((r,j)=>{const q=indexedDB.open('wizja-se-pliki',1);q.onupgradeneeded=()=>q.result.createObjectStore('f');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
const op=async(m,fn)=>{const d=await db();try{return await new Promise((r,j)=>{const t=d.transaction('f',m),q=fn(t.objectStore('f'));t.oncomplete=()=>r(q&&q.result);t.onerror=t.onabort=()=>j(t.error)})}finally{d.close()}};
const load=async p=>{const r=await fetch(p,{cache:'reload'});if(!r.ok)throw new Error(p+' '+r.status);return{b:await r.arrayBuffer(),t:r.headers.get('content-type')||''}};
self.addEventListener('install',e=>e.waitUntil((async()=>{const a=await Promise.all(F.map(async f=>[V+'|'+abs(f),await load(abs(f))]));await op('readwrite',s=>{for(const[k,v]of a)s.put(v,k)})})()));
// Nowa wersja czeka na zamknięcie aplikacji. Nic nie podmienia się w trakcie pracy.
self.addEventListener('activate',e=>e.waitUntil((async()=>{const k=await op('readonly',s=>s.getAllKeys());await op('readwrite',s=>{for(const x of k)if(!x.startsWith(V+'|'))s.delete(x)});await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const p=e.request.mode==='navigate'?abs('./'):u.pathname;if(!F.some(f=>abs(f)===p))return;
  e.respondWith((async()=>{const k=V+'|'+p;let v=null;try{v=await op('readonly',s=>s.get(k))}catch{}
    if(!v){v=await load(p);op('readwrite',s=>{s.put(v,k)}).catch(()=>{})}
    return new Response(v.b,{headers:{'content-type':v.t}})})())});
