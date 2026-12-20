/* Dedicated homologation worker; no user data, tokens or API responses. */
const CACHE='vida-v5-homologacao-shell-1.9.0-rc.3';
const PREFIX='vida-v5-homologacao-shell-';
const INTEGRITY=null; // replaced by the hosted packaging step, never production
const ASSETS=[
  '/', '/manifest.webmanifest', '/www/styles.css',
  '/www/icons/icon-192.png','/www/icons/icon-512.png','/www/icons/icon-maskable-512.png','/www/icons/apple-touch-icon.png',
  ...['core','operational-form-plan','transaction-form-plan','finance','agenda','tasks','search','home','assistant','main'].map(n=>'/www/js/'+n+'.js'),
  ...['cards-v5','drive-v5','invoices-v5','migration-rc2','release-readiness','operational-invariants','schema-v5','vida-v5-auto','vida-v5-forms','vida-v5-operations','vida-v5-runtime'].map(n=>'/www/js/'+n+'.mjs'),
  ...['cards-lab','invoices-lab','operational-lab','vida-v5-actual-sync','vida-v5-app','vida-v5-oauth','vida-v5-security','vida-v5-rc2-panel','vida-v5-rc3-panel','vida-v5-offline'].map(n=>'/tools/'+n+'.mjs'),
  '/tools/vida-v5-app-flag.js','/tools/vida-v5-panels.css'
];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  // Fetch & validate the entire candidate before storing it; no partial installation.
  const responses=await Promise.all(ASSETS.map(async path=>{
    const response=await fetch(new Request(new URL(path,self.location.origin),{cache:'reload',credentials:'same-origin',redirect:'error'}));
    if(!response.ok||response.redirected)throw Error('Asset indisponível: '+path);
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
    if(!INTEGRITY||INTEGRITY[path]!==sha)throw Error('Integridade do recurso inválida: '+path);
    const type=response.headers.get('content-type')||'';
    if(path==='/'&&(!(type.includes('text/html'))||!(await response.clone().text()).includes('Homologação HTTPS 1.9.0-rc.3')))throw Error('Shell incompatível');
    if(/\.(?:m?js)$/.test(path)&&!/(javascript|ecmascript)/i.test(type))throw Error('Script inválido: '+path);
    return [path,response];
  }));
  try{await Promise.all(responses.map(([p,r])=>c.put(p,r)))}catch(e){await caches.delete(CACHE);throw e}
  // No skipWaiting: other open clients must finish safely.
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  // No clients.claim; existing pages never swap code mid-session.
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!ASSETS.includes(url.pathname))return;
  // Root navigation with a query is still the same allowlisted shell, not a
  // request for a different release. Query-bearing script/API URLs are never cached.
  if(url.search&&!(url.pathname==='/'&&event.request.mode==='navigate'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),hit=await cache.match(url.pathname);
    // A missing asset fails closed; never inject another release or HTML into JS.
    return hit||new Response('Recurso offline indisponível',{status:503,headers:{'Content-Type':'text/plain'}});
  })());
});
