// Aether Flow Service Worker — PWA offline shell + update notification
const CACHE_NAME = 'aether-flow-v2';
const MONITOR_CACHE = 'aether-monitor-v1';
const SHELL = ['/manifest.json', '/favicon.svg'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(SHELL)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME && k !== MONITOR_CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Monitoring API: network-first, but cache successful GETs so the analyst
  // console stays readable offline (previously /api just returned {error:'offline'}).
  if (url.pathname.startsWith('/api/monitoring/') && e.request.method === 'GET') {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res.ok && e.request.method === 'GET') {
          const clone = res.clone();
          caches.open(MONITOR_CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      }).catch(() => caches.match(e.request).then(cached =>
        cached || new Response(JSON.stringify({ status: 'offline', monitors: [], items: [], alerts: [], total: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        })
      ))
    );
    return;
  }

  // Network-first for API routes (always want live data)
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request).catch(() => new Response(JSON.stringify({ error: 'offline' }), {
        headers: { 'Content-Type': 'application/json' }
      }))
    );
    return;
  }
  // Network-first for navigations (index.html): this is what makes a fresh deploy
  // actually show up. The old cache-first rule here served a cached index.html
  // forever once it was cached once, with no way for a normal reload to notice
  // the app had changed underneath it. Cache is only the offline fallback now.
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(response => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
        }
        return response;
      }).catch(() => caches.match(e.request).then(cached => cached || caches.match('/') || new Response('Offline')))
    );
    return;
  }
  // Cache-first for hashed static assets (Vite fingerprints JS/CSS filenames,
  // so a cached copy is safe to reuse — a content change gets a new URL).
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request).then(response => {
      if (response.ok && e.request.method === 'GET') {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
      }
      return response;
    }).catch(() => caches.match('/') || new Response('Offline')))
  );
});
