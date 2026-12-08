const V = 'st-v2', FILES = ['./', 'index.html', 'app.js', 'core.js', 'alkis.js', 'manifest.webmanifest', 'icon-180.png', 'leaflet.js', 'leaflet.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET') return; e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok && new URL(e.request.url).origin === location.origin) { const c = r.clone(); caches.open(V).then(ca => ca.put(e.request, c)); } return r; }))); });
