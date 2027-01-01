// 同じアドレス内のほかのアプリや別の版のキャッシュに触れないよう、置き場所を名前に入れる
const PRE = `brevet-app|${new URL(self.registration.scope).pathname}|`, V = PRE + '5785daa185', MAPC = 'map-offline-v1';
const SHELL = ['./', 'index.html', 'app.css', 'data/muni.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', ...['app', 'core', 'xlsx', 'store', 'services', 'map', 'print', 'pdfcue', 'rwgps', 'ai', 'stops', 'swap', 'tp', 'help', 'gps', 'muni', 'jma', 'shops', 'icon', 'sun', 'elev', 'gsheet', 'route', 'diff', 'news', 'cue', 'ga'].map(x => `js/${x}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith(PRE) && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) { e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: V }).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))); return; }
  if (u.host !== 'tiles.openfreemap.org') return; // ほかの地図は規約により保存しない
  const m = u.pathname.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf$/), key = m ? `https://tiles.openfreemap.org/offline/${m[1]}/${m[2]}/${m[3]}.pbf` : e.request.url;
  e.respondWith((async () => { const c = await caches.open(MAPC); if (m) { const h = await c.match(key); if (h) return h; } try { const r = await fetch(e.request); if (!m && r.ok && await c.match(key)) c.put(key, r.clone()); return r; } catch (x) { return (await c.match(key)) || (m ? new Response(null, { status: 204 }) : Response.error()); } })());
});
