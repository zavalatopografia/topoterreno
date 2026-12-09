/*
 * TopoTerreno · escáner de QR con la cámara (window.Escaner)
 * Usa BarcodeDetector cuando el teléfono lo trae; si no, toma cuadros del video y los lee con nuestro lector
 * (js/lib/qr.js). También se puede elegir una foto del QR. La imagen de la cámara no sale del teléfono.
 *   Escaner.abrir(function (texto) { … })   → se cierra solo al leer un código
 */
(function () {
  'use strict';
  var capa = null, flujo = null, vigente = 0;

  function cerrar() {
    vigente++;
    if (flujo) flujo.getTracks().forEach(function (t) { t.stop(); });
    flujo = null;
    if (capa) capa.remove();
    capa = null;
  }

  function leerFoto(archivo, alLeer) {
    var img = new Image(), url = URL.createObjectURL(archivo);
    img.onload = function () {
      URL.revokeObjectURL(url);
      var r = leerDe(img, img.naturalWidth, img.naturalHeight, 1200);
      if (r) { cerrar(); alLeer(r); } else TT.aviso('No encontré un código QR en esa foto. Que se vea completo, derecho y sin reflejos.', 5000);
    };
    img.onerror = function () { URL.revokeObjectURL(url); TT.aviso('No se pudo abrir esa imagen.'); };
    img.src = url;
  }
  var lienzo = document.createElement('canvas');
  function leerDe(fuente, w, h, max) {
    var k = Math.min(1, max / Math.max(w, h));
    lienzo.width = Math.round(w * k); lienzo.height = Math.round(h * k);
    var ctx = lienzo.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
    try {
      var r = TTLIB.qr.leerImagen(ctx.getImageData(0, 0, lienzo.width, lienzo.height));
      return r ? r.texto : null;
    } catch (e) { return null; }
  }

  function abrir(alLeer) {
    cerrar();
    var yo = ++vigente;
    capa = document.createElement('div');
    capa.className = 'escaner';
    capa.innerHTML = '<video playsinline muted></video><div class="marco-qr"></div>' +
      '<div class="arriba"><b>Escanea el QR del plano</b><button class="redondo" data-x aria-label="Cerrar"><svg class="ico ch"><use href="#i-x"/></svg></button></div>' +
      '<div class="abajo"><p style="margin:0 0 10px" id="esc-msg">Apunta la cámara al código. Se lee solo.</p>' +
      '<button class="btn" data-foto><svg class="ico ch"><use href="#i-archivo"/></svg>Elegir una foto del QR</button>' +
      '<input type="file" accept="image/*" hidden></div>';
    document.body.appendChild(capa);
    var video = capa.querySelector('video'), entrada = capa.querySelector('input'), msg = capa.querySelector('#esc-msg');
    capa.querySelector('[data-x]').onclick = cerrar;
    capa.querySelector('[data-foto]').onclick = function () { entrada.click(); };
    entrada.onchange = function () { if (entrada.files[0]) leerFoto(entrada.files[0], alLeer); entrada.value = ''; };

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'Este navegador no deja usar la cámara. Elige una foto del QR.'; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(function (s) {
      if (yo !== vigente) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      flujo = s; video.srcObject = s; video.play().catch(function () {});
      var detector = null;
      try { if ('BarcodeDetector' in window) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { detector = null; }
      function ciclo() {
        if (yo !== vigente) return;
        if (video.readyState < 2) { setTimeout(ciclo, 200); return; }
        if (detector) {
          detector.detect(video).then(function (r) {
            if (yo !== vigente) return;
            if (r && r.length) { cerrar(); alLeer(r[0].rawValue); } else setTimeout(ciclo, 150);
          }, function () { detector = null; setTimeout(ciclo, 150); });
          return;
        }
        var t = leerDe(video, video.videoWidth, video.videoHeight, 720);
        if (t) { cerrar(); alLeer(t); } else setTimeout(ciclo, 120);
      }
      ciclo();
    }, function (e) {
      if (!(e && e.name === 'NotAllowedError')) { msg.textContent = 'No se pudo abrir la cámara. Elige una foto del QR.'; return; }
      cerrar();
      Permisos.asegurar('camara', 'Para leer el QR del plano, TopoTerreno necesita la cámara. También puedes elegir una foto del QR.').then(function (si) { if (si) abrir(alLeer); });
    });
  }

  window.addEventListener('popstate', cerrar);
  window.Escaner = { abrir: abrir, cerrar: cerrar };
})();
