const CACHE = 'vidaplus-1.9.0-rc.2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/core.js',
  './js/operational-form-plan.js',
  './js/transaction-form-plan.js',
  './js/finance.js',
  './js/agenda.js',
  './js/tasks.js',
  './js/search.js',
  './js/home.js',
  './js/assistant.js',
  './js/drive-config.js',
  './js/sync.js',
  './js/main.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

const BASE = new URL('./', self.location.href);
const STATIC = new Set(ASSETS.map(path => new URL(path, BASE).href));
self.addEventListener('install', event => {
  // All assets must be present before the browser can activate this worker.
  // Never force activation while clients are using an older shell.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...STATIC].map(url=>new Request(url,{cache:"reload"})))));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key !== CACHE && /^vidaplus-\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(key))
    .map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url=new URL(event.request.url);
  const isShellNavigation=event.request.mode==='navigate' && url.origin===BASE.origin &&
    [BASE.pathname,new URL('index.html',BASE).pathname].includes(url.pathname);
  const key=isShellNavigation?new URL('index.html',BASE).href:event.request.url;
  if (!STATIC.has(key)) return;
  event.respondWith(caches.open(CACHE).then(async cache =>
    (await cache.match(key)) || new Response('Recurso da versão indisponível. Reabra o aplicativo conectado.',{status:503})));
});
