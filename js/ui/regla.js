/*
 * TopoTerreno · Medir con la cámara (window.Regla), como la app "Medida" del iPhone:
 *   una mira fija en el centro de la pantalla se pega al piso o a la pared; "+" pone un punto; al mover el teléfono
 *   una línea punteada dice en vivo cuánto mide; "+" otra vez fija esa medida. Puntos seguidos forman lados; al
 *   cerrar la figura dice la superficie.
 * Usa la realidad aumentada del navegador (WebXR con ARCore: Chrome en Android). Las cuentas están en js/cogo/regla.js.
 * Gratis: 4 puntos por figura (con el 4.º se cierra sola), 4 puntos al día y 12 a la semana. Pro: sin límite.
 * La imagen de la cámara no sale del teléfono. (La linterna llegará con la app de Android: la web no puede prenderla
 * mientras la realidad aumentada usa la cámara.)
 */
(function () {
  'use strict';
  var R = window.COGO.regla;
  var CLAVE_REGISTRO = 'topoterreno-regla-registro', CLAVE_VISTO = 'topoterreno-regla-aviso';
  var LIMITE_FIGURA = 4;
  var s = null; // sesión en curso

  function pro() { return window.Pro && Pro.activo(); }
  function registro() { return (TT.leer(CLAVE_REGISTRO, []) || []).filter(function (t) { return t > Date.now() - 8 * 86400000; }); }
  function cupo() { return R.cupo(registro(), new Date()); }
  function medida(d) { return d < 1 ? Math.round(d * 100) + ' cm' : TT.num(d, 2) + ' m'; }

  // ---------- antes de empezar ----------
  function soportado() {
    if (!navigator.xr || !navigator.xr.isSessionSupported) return Promise.resolve(false);
    return navigator.xr.isSessionSupported('immersive-ar').catch(function () { return false; });
  }
  function abrir() {
    soportado().then(function (si) {
      if (!si) {
        TT.ventana(TT.cabecera('Medir con la cámara') +
          '<p>Este teléfono o navegador no puede medir con la cámara.</p>' +
          '<p class="discreto">Funciona en teléfonos Android con <b>Chrome</b>; si Chrome lo pide, instala "Servicios de Google Play para RA". ' +
          'En una PC no se puede.</p>');
        return;
      }
      Permisos.asegurar('camara', 'Para medir con la cámara, TopoTerreno necesita usarla. La imagen no sale de tu teléfono.').then(function (ok) {
        if (ok) ventanaEmpezar();
      });
    });
  }
  function ventanaEmpezar() {
    var c = cupo(), libre = pro();
    if (!libre && c.quedan === 0) {
      var cc = TT.ventana(TT.cabecera('Medir con la cámara') +
        '<p>Ya usaste los puntos gratis ' + (c.hoy >= 4 ? 'de hoy (4 al día)' : 'de la semana (12 en 7 días)') + '.</p>' +
        '<p class="discreto">Con TopoTerreno Pro mides con la cámara sin límite.</p>' +
        '<div class="acciones"><button class="btn principal ancho" id="rg-pro">Ver TopoTerreno Pro</button></div>');
      cc.querySelector('#rg-pro').onclick = function () { TT.cerrarVentana(); Pro.pedir('Medir con la cámara sin límite'); };
      return;
    }
    var v = TT.ventana(TT.cabecera('Medir con la cámara') +
      '<ol class="pasos"><li>Apunta al piso o a la pared y mueve el teléfono despacio hasta que veas el círculo.</li>' +
      '<li>Pon el punto del centro en el inicio y toca <b>+</b>.</li><li>Lleva el punto al final: la medida sale en vivo. Toca <b>+</b>.</li></ol>' +
      (libre ? '' : '<div class="aviso">Gratis: hasta 4 puntos por figura, 4 puntos al día y 12 a la semana. ' +
        (TT.leer(CLAVE_VISTO, false) ? 'Te quedan ' + c.quedan + ' hoy.' : 'Con Pro, sin límite.') + '</div>') +
      '<p class="discreto">Error de unos centímetros; más en medidas largas o en superficies lisas sin dibujo. ' + TT.esc(TT.AVISO_APROX) + '</p>' +
      '<div class="acciones"><button class="btn principal ancho" id="rg-empezar"><svg class="ico ch"><use href="#i-camara"/></svg><span>Empezar</span></button></div>');
    TT.guardar(CLAVE_VISTO, true);
    // la realidad aumentada solo se puede abrir directo desde el toque
    v.querySelector('#rg-empezar').onclick = function () { TT.cerrarVentana(); empezar(); };
  }

  // ---------- la sesión ----------
  function capa() {
    var d = document.createElement('div');
    d.className = 'regla';
    d.innerHTML = '<canvas></canvas>' +
      '<div class="rg-arriba"><button class="redondo" data-x aria-label="Terminar"><svg class="ico ch"><use href="#i-x"/></svg></button>' +
      '<span class="rg-total" translate="no"></span></div>' +
      '<div class="rg-msg"></div>' +
      '<div class="rg-abajo"><button class="redondo" data-deshacer aria-label="Deshacer"><svg class="ico ch"><use href="#i-deshacer"/></svg></button>' +
      '<button class="rg-mas" data-mas aria-label="Poner punto"><svg class="ico"><use href="#i-mas"/></svg></button>' +
      '<button class="redondo" data-cerrar-fig aria-label="Cerrar la figura"><svg class="ico ch"><use href="#i-unir"/></svg></button></div>';
    document.body.appendChild(d);
    // los toques en los botones no cuentan como toque en la escena
    d.addEventListener('beforexrselect', function (ev) { ev.preventDefault(); });
    return d;
  }

  function empezar() {
    var raiz = capa();
    var gl = document.createElement('canvas').getContext('webgl', { xrCompatible: true, alpha: true });
    navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root: raiz } }).then(function (ses) {
      s = { ses: ses, raiz: raiz, gl: gl, puntos: [], tiempos: [], cerrada: false, mira: null, ref: null, fuente: null, visto: false };
      s.lienzo = raiz.querySelector('canvas'); s.g = s.lienzo.getContext('2d');
      raiz.querySelector('[data-x]').onclick = function () { ses.end(); };
      raiz.querySelector('[data-mas]').onclick = poner;
      raiz.querySelector('[data-deshacer]').onclick = deshacer;
      raiz.querySelector('[data-cerrar-fig]').onclick = cerrarFigura;
      ses.addEventListener('end', terminar);
      ses.updateRenderState({ baseLayer: new XRWebGLLayer(ses, gl) });
      return Promise.all([ses.requestReferenceSpace('local'), ses.requestReferenceSpace('viewer')]).then(function (r) {
        s.ref = r[0];
        return ses.requestHitTestSource({ space: r[1] });
      }).then(function (fuente) { s.fuente = fuente; ses.requestAnimationFrame(cuadro); botones(); });
    }).catch(function (e) {
      raiz.remove(); s = null;
      TT.aviso(e && e.name === 'NotAllowedError' ? 'Sin permiso para la cámara no se puede medir.' :
        'No se pudo abrir la cámara para medir. Revisa que Chrome y "Servicios de Google Play para RA" estén al día.', 6000);
    });
  }

  function cuadro(t, frame) {
    if (!s) return;
    var ses = s.ses; ses.requestAnimationFrame(cuadro);
    var capaGl = ses.renderState.baseLayer, gl = s.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, capaGl.framebuffer);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);   // transparente: se ve la cámara
    var pose = frame.getViewerPose(s.ref);
    var hits = s.fuente ? frame.getHitTestResults(s.fuente) : [];
    if (hits.length) {
      var m = hits[0].getPose(s.ref).transform.matrix;
      s.mira = { p: { x: m[12], y: m[13], z: m[14] }, n: { x: m[4], y: m[5], z: m[6] } };
      s.visto = true;
    } else s.mira = null;
    dibujar(pose);
  }

  function dibujar(pose) {
    var lz = s.lienzo, g = s.g, dpr = window.devicePixelRatio || 1, W = window.innerWidth, H = window.innerHeight;
    if (lz.width !== Math.round(W * dpr)) { lz.width = Math.round(W * dpr); lz.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var msg = s.raiz.querySelector('.rg-msg');
    if (!pose) { msg.textContent = 'Mueve el teléfono despacio…'; return; }
    var view = pose.views[0], P = view.projectionMatrix, V = view.transform.inverse.matrix;
    function cam(p) { return R.aCamara(V, p); }
    function pant(c) { return R.aPantalla(P, c, W, H); }
    function linea(a, b, punteada) {
      var r = R.recortar(cam(a), cam(b), 0.05); if (!r) return null;
      var A = pant(r[0]), B = pant(r[1]);
      g.save(); g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 6; g.setLineDash(punteada ? [8, 8] : []);
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); g.restore();
      return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    }
    function letrero(c, texto, grande) {
      if (!c) return;
      g.save(); g.font = (grande ? '600 18px' : '600 15px') + ' "IBM Plex Sans", system-ui, sans-serif';
      var w = g.measureText(texto).width + 20, h = grande ? 32 : 28;
      g.fillStyle = 'rgba(255,255,255,.94)'; redondeado(g, c.x - w / 2, c.y - h / 2, w, h, h / 2); g.fill();
      g.fillStyle = '#16212F'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texto, c.x, c.y + 1); g.restore();
    }
    var pts = s.puntos;
    for (var i = 0; i + 1 < pts.length; i++) letrero(linea(pts[i], pts[i + 1]), medida(R.distancia(pts[i], pts[i + 1])));
    if (s.cerrada && pts.length > 2) letrero(linea(pts[pts.length - 1], pts[0]), medida(R.distancia(pts[pts.length - 1], pts[0])));
    pts.forEach(function (p) {
      var c = cam(p); if (c.z > -0.05) return; var q = pant(c);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, 6, 0, 7); g.fill();
      g.strokeStyle = '#C24E0C'; g.lineWidth = 2; g.stroke();
    });
    // la mira y la medida en vivo
    var mira = s.mira;
    if (mira && !s.cerrada) {
      if (pts.length) letrero(linea(pts[pts.length - 1], mira.p, true), medida(R.distancia(pts[pts.length - 1], mira.p)), true);
      var aro = R.circulo(mira.p, mira.n, 0.04, 32).map(function (p) { return cam(p); });
      if (aro.every(function (c) { return c.z < -0.05; })) {
        g.save(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath();
        aro.forEach(function (c, k) { var q = pant(c); if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
        g.closePath(); g.stroke(); g.restore();
      }
    }
    // el punto fijo del centro
    g.fillStyle = mira ? '#fff' : 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(W / 2, H / 2, 4, 0, 7); g.fill();
    msg.textContent = s.cerrada ? '' : !mira ? (s.visto ? 'Apunta a una superficie.' : 'Mueve el teléfono despacio para reconocer el piso o la pared.') :
      !pts.length ? 'Pon el punto en el inicio y toca +' : '';
  }
  function redondeado(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function poner() {
    if (!s || s.cerrada) return;
    if (!s.mira) { TT.aviso('Todavía no encuentro la superficie: mueve el teléfono despacio.'); return; }
    if (!pro()) {
      if (s.puntos.length >= LIMITE_FIGURA) return;
      if (cupo().quedan <= 0) { TT.aviso('Ya usaste los puntos gratis de ' + (cupo().hoy >= 4 ? 'hoy' : 'la semana') + '. Con Pro no hay límite.', 5000); return; }
      var t = Date.now(); TT.guardar(CLAVE_REGISTRO, registro().concat([t])); s.tiempos.push(t);
    } else s.tiempos.push(null);
    s.puntos.push(s.mira.p);
    if (navigator.vibrate) navigator.vibrate(15);
    if (!pro() && s.puntos.length === LIMITE_FIGURA) cerrarFigura();
    botones();
  }
  function deshacer() {
    if (!s || !s.puntos.length) return;
    if (s.cerrada) { s.cerrada = false; botones(); return; }
    s.puntos.pop();
    var t = s.tiempos.pop();
    if (t) TT.guardar(CLAVE_REGISTRO, registro().filter(function (x) { return x !== t; }));   // el punto se devuelve
    botones();
  }
  function cerrarFigura() { if (s && s.puntos.length >= 3) { s.cerrada = true; botones(); } }
  function botones() {
    var r = s.raiz, n = s.puntos.length, total = r.querySelector('.rg-total');
    r.querySelector('[data-deshacer]').hidden = !n;
    r.querySelector('[data-cerrar-fig]').hidden = s.cerrada || n < 3;
    r.querySelector('[data-mas]').disabled = s.cerrada;
    var txt = '';
    if (s.cerrada) txt = '≈ ' + TT.num(R.superficie(s.puntos), 2) + ' m²';
    else if (n > 1) { var per = 0; for (var i = 1; i < n; i++) per += R.distancia(s.puntos[i - 1], s.puntos[i]); if (n > 2) txt = 'Total ' + medida(per); }
    if (!pro()) txt += (txt ? ' · ' : '') + Math.max(0, cupo().quedan) + ' gratis hoy';
    total.textContent = txt; total.hidden = !txt;
  }

  function terminar() {
    if (!s) return;
    var pts = s.puntos, cerrada = s.cerrada;
    s.raiz.remove(); s = null;
    if (pts.length < 2) return;
    var lados = [];
    for (var i = 0; i + 1 < pts.length; i++) lados.push(R.distancia(pts[i], pts[i + 1]));
    if (cerrada) lados.push(R.distancia(pts[pts.length - 1], pts[0]));
    var L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var v = TT.ventana(TT.cabecera('Lo que mediste') +
      (cerrada ? '<div class="resultado" translate="no"><b>≈ ' + TT.num(R.superficie(pts), 2) + ' m²</b><small>Perímetro ' + TT.num(lados.reduce(function (a, b) { return a + b; }, 0), 2) + ' m</small></div>' : '') +
      '<ul class="lista" translate="no">' + lados.map(function (d, k) {
        return '<li><span class="crece">' + L[k % 26] + '–' + L[(k + 1) % pts.length % 26] + '</span><b>' + medida(d) + '</b></li>';
      }).join('') + '</ul>' +
      '<p class="nota">Error de unos centímetros. ' + TT.esc(TT.AVISO_APROX) + '</p>' +
      '<div class="acciones"><button class="btn" id="rg-copiar">Copiar</button><button class="btn principal" id="rg-otra">Medir otra</button></div>');
    v.querySelector('#rg-otra').onclick = function () { TT.cerrarVentana(); ventanaEmpezar(); };
    v.querySelector('#rg-copiar').onclick = function () {
      var t = lados.map(function (d, k) { return L[k % 26] + '-' + L[(k + 1) % pts.length % 26] + ': ' + medida(d); }).join('\n') +
        (cerrada ? '\nSuperficie: ' + TT.num(R.superficie(pts), 2) + ' m² (aproximada)' : '');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TT.aviso('Copiado.'); }, function () { TT.aviso('No se pudo copiar.'); });
    };
  }

  window.Regla = { abrir: abrir, _soportado: soportado };
})();
