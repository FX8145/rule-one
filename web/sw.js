const NAME = 'closed-1';
const FILES = ['/closed.html', '/js/closed-page.js', '/js/closed.js', '/js/pulse.js', '/js/theme.js', '/css/app.css', '/css/extra.css', '/css/states.css', '/icon.svg'];

const save = () => caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))));

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(save()); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== NAME) await caches.delete(k);
  await clients.claim();
})()));
self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') {
    e.respondWith(fetch(request).then(res => { if (url.pathname === '/') e.waitUntil(save().catch(() => {})); return res; }, async err => (await caches.match('/closed.html')) || Promise.reject(err)));
  } else if (FILES.includes(url.pathname)) {
    e.respondWith(fetch(request).catch(async err => (await caches.match(url.pathname)) || Promise.reject(err)));
  }
});
