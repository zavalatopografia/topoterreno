// TopoTerreno: guarda la app en el teléfono para que funcione sin señal.
// CACHE lleva la versión de js/datos/novedades.js (la prueba lo revisa). Todo archivo nuevo va en FILES.
const CACHE = 'topoterreno-2.2.0';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './js/cogo/angulos.js', './js/cogo/utm.js', './js/cogo/rumbo-azimut.js', './js/cogo/nmea.js', './js/cogo/terreno.js', './js/cogo/cinta.js',
  './js/cogo/unidades.js', './js/cogo/precision.js', './js/cogo/gps.js', './js/cogo/marcos.js', './js/cogo/brujula.js', './js/cogo/ajuste.js', './js/cogo/regla.js', './js/cogo/camara.js', './js/cogo/reparto.js',
  './js/datos/zonas-utm.js', './js/datos/novedades.js', './js/lib/exportar.js', './js/lib/qr.js', './js/lib/formato-tt.js', './js/lib/pdf.js', './js/lib/reporte-fotos.js', './js/lib/reporte-reparto.js', './js/lib/reporte-terreno.js', './js/lib/shp.js', './js/lib/croquis-camara.js', './js/lib/ntrip.js', './js/lectores/dxf.js', './js/lib/unzip.js', './js/lectores/terreno.js',
  './js/ui/app.js', './js/ui/permisos.js', './js/ui/internet.js', './js/ui/posicion.js', './js/ui/croquis.js', './js/ui/escaner.js', './js/ui/terreno.js', './js/ui/medir.js', './js/ui/exportar.js', './js/ui/dividir.js', './js/ui/fotos.js', './js/ui/rtk.js', './js/ui/regla.js', './js/ui/regla-pantalla.js', './js/ui/altura-lejos.js', './js/ui/trabajos.js', './js/ui/inicio.js',
  './fonts/barlow-condensed-600.woff2', './fonts/barlow-condensed-700.woff2', './fonts/ibm-plex-sans-variable.woff2',
  './fonts/ibm-plex-mono-400.woff2', './fonts/ibm-plex-mono-500.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Primero la red (para ver siempre la versión más nueva); sin señal o si tarda más de 4 s, la copia guardada.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // la app no usa nada de fuera
  const guardada = () => caches.match(e.request, { ignoreSearch: true })
    .then(hit => hit || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined));
  const red = fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    if (res && res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return res;
  });
  const limite = new Promise((ok, falla) => setTimeout(() => falla(new Error('lento')), 4000));
  e.respondWith(Promise.race([red, limite]).catch(() => guardada().then(hit => hit || red)));
});
