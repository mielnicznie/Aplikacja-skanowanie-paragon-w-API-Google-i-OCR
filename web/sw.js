/* Service worker: aplikacja działa offline i ładuje się błyskawicznie.
 * Wersję (BUILD) podbija automatycznie skrypt `npm run build`. */
const BUILD = 'f294772a0a';
const CACHE = 'paragony-' + BUILD;
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/db.js', 'js/scanner.js', 'js/categorize.js', 'js/ocr.js', 'js/ai.js', 'js/pdf.js', 'js/sync.js', 'js/scanui.js', 'js/demo.js', 'js/app.js',
  'vendor/jspdf.umd.min.js', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/favicon.png',
];
const CDN = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('paragony-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Biblioteka OCR z CDN: cache-first (po pierwszym pobraniu działa offline)
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.open('paragony-cdn').then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Pliki aplikacji: najpierw sieć (świeże wersje), w razie braku internetu cache
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
