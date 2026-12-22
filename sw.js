// кэш оболочки приложения; данные всегда берутся из таблицы онлайн
const C = "trader-1797946001", FILES = ['apple-touch-icon.png', 'chart.umd.min.js', 'icon-192.png', 'icon-512.png', 'icon.png', 'index.html', 'jszip.min.js', 'manifest.json', 'web.js'];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, {cache: "no-store"}).then(r => { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, {ignoreSearch: true})));
});
