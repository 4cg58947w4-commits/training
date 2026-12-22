/* Service Worker: hält die Hülle auf dem Gerät, damit die App auch ohne Netz startet, und liefert die Fotos aus
   dem Bildspeicher, den kern.js füllt. Inhalte und Einträge laufen nicht hierüber.
   Bei jeder Änderung an der Hülle FASSUNG hochzählen. */
const FASSUNG = '1', HUELLE = 'huelle-' + FASSUNG, BILDER = 'bilder-1';
const TEILE = ['./', 'huelle.css', 'kern.js', 'manifest.webmanifest', 'symbol/icon-192.png', 'symbol/icon-512.png', 'symbol/maskable-512.png', 'symbol/apple-touch-icon.png', 'symbol/favicon-32.png', 'fonts/barlow-sc-600.woff2', 'fonts/barlow-sc-700.woff2', 'fonts/hanken.woff2'];
const BASIS = new URL('./', self.location);

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(HUELLE); await c.addAll(TEILE.map(t => new Request(t, { cache: 'reload' }))); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== HUELLE && k !== BILDER) await caches.delete(k); await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== BASIS.origin || !u.pathname.startsWith(BASIS.pathname) || u.pathname.startsWith(BASIS.pathname + 'api/')) return;
  if (r.mode === 'navigate') e.respondWith((async () => (await (await caches.open(HUELLE)).match('./')) || fetch(r))());
  else if (u.pathname.includes('/img/')) e.respondWith(foto(r));
  else e.respondWith((async () => (await (await caches.open(HUELLE)).match(r, { ignoreSearch: true })) || fetch(r))());
});
async function foto(r) { return (await (await caches.open(BILDER)).match(r, { ignoreSearch: true })) || new Response('', { status: 404 }); }
