// Service worker: guarda la app en caché para abrirla sin señal en el campo.
// Los datos los maneja Firestore con su propia caché offline.
const CACHE = 'conteo-frutos-v5';
const ARCHIVOS = ['./', './index.html', './comun.js', './estimacion.js', './estilos.css', './manifest.json', './logo-frutea.png', './icon-192.png', './icon-512.png', './icon-apple-touch.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Red primero (para tomar siempre la última versión); si no hay señal, usa la caché.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('version.json')) return;   // siempre desde la red
  e.respondWith(
    fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
