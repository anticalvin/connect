const V = 'alive-__VERSION__', PICS = 'alive-pictures', FILES = __FILES__
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(['./', ...FILES]))))
self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting() })
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('alive-') && x !== V && x !== PICS).map((x) => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  if (u.origin === location.origin) {
    // the app itself: always from the device, updated in the background
    if (e.request.mode === 'navigate') e.respondWith(caches.match('./', { cacheName: V }).then((r) => r || fetch(e.request)))
    else e.respondWith(caches.match(e.request, { cacheName: V, ignoreSearch: true }).then((r) => r || fetch(e.request)))
  } else if (u.pathname.includes('/storage/v1/object/public/') && e.request.destination === 'image') {
    e.respondWith(caches.open(PICS).then(async (c) => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); c.keys().then((k) => { if (k.length > 120) c.delete(k[0]) }) } return r }))
  }
})
