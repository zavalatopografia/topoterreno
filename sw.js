// TopoTerreno: guarda la app en el teléfono para que funcione sin señal.
// CACHE lleva la versión de js/datos/novedades.js (la prueba lo revisa). Todo archivo nuevo va en FILES.
const CACHE = 'topoterreno-2.2.2';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './js/cogo/angulos.js', './js/cogo/utm.js', './js/cogo/rumbo-azimut.js', './js/cogo/nmea.js', './js/cogo/terreno.js', './js/cogo/cinta.js',
  './js/cogo/unidades.js', './js/cogo/precision.js', './js/cogo/gps.js', './js/cogo/marcos.js', './js/cogo/brujula.js', './js/cogo/ajuste.js', './js/cogo/regla.js', './js/cogo/camara.js', './js/cogo/reparto.js',
  './js/datos/zonas-utm.js', './js/datos/novedades.js', './js/lib/exportar.js', './js/lib/qr.js', './js/lib/formato-tt.js', './js/lib/pdf.js', './js/lib/reporte-fotos.js', './js/lib/reporte-reparto.js', './js/lib/reporte-terreno.js', './js/lib/shp.js', './js/lib/croquis-camara.js', './js/lib/ntrip.js', './js/lectores/dxf.js', './js/lib/unzip.js', './js/lectores/terreno.js',
  './js/ui/app.js', './js/ui/permisos.js', './js/ui/internet.js', './js/ui/posicion.js', './js/ui/croquis.js', './js/ui/escaner.js', './js/ui/terreno.js', './js/ui/medir.js', './js/ui/exportar.js', './js/ui/dividir.js', './js/ui/fotos.js', './js/ui/rtk.js', './js/ui/regla.js', './js/ui/regla-pantalla.js', './js/ui/altura-lejos.js', './js/ui/trabajos.js', './js/ui/inicio.js',
  './fonts/barlow-condensed-600.woff2', './fonts/barlow-condensed-700.woff2', './fonts/ibm-plex-sans-variable.woff2',
  './fonts/ibm-plex-mono-400.woff2', './fonts/ibm-plex-mono-500.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  // Solo las copias viejas de TopoTerreno: TopoPuntos vive en el mismo sitio y comparte estas copias;
  // si se borrara la suya, TopoPuntos dejaría de abrir sin señal.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('topoterreno-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Primero la copia guardada de ESTA versión: la app abre al instante aunque la señal sea mala, y nunca se mezclan
// archivos de dos versiones. La versión nueva llega sola: el navegador revisa este archivo al abrir la app; si cambió,
// baja todo de nuevo (arriba) y la página se recarga al volver al inicio (js/ui/inicio.js).
const GUARDADOS = new Set(FILES.map(u => new URL(u, self.location).href));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // la app no usa nada de fuera
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })
    .then(hit => hit || (e.request.mode === 'navigate' ? c.match('./index.html') : undefined))
    .then(hit => hit || fetch(e.request).then(res => {
      // si el teléfono borró la copia para hacer espacio, se vuelve a guardar
      if (res && res.ok && GUARDADOS.has(url.origin + url.pathname)) c.put(url.origin + url.pathname, res.clone());
      return res;
    }))));
});
