/*
 * TopoTerreno · Medir con la cámara (window.Regla), como la app "Medida" del iPhone:
 *   una mira en el centro de la pantalla se pega al piso o a la pared; "+" pone el inicio, la línea dice en vivo cuánto
 *   mide y "+" otra vez pone el final: esa medida QUEDA FIJA en su lugar y ya no sigue al teléfono. Para seguir desde
 *   un punto, se pone la mira sobre él (se pega solo) y se toca "+". Si se termina en el primer punto, se cierra la
 *   figura y sale la superficie.
 * Usa la realidad aumentada del navegador (WebXR con ARCore: Chrome en Android). Cada punto queda amarrado a un
 * "ancla" de ARCore para que no se mueva cuando el teléfono corrige su mapa. La mira se pega a las superficies (planos)
 * que reconoce ARCore. (Se probó pegarla también a los puntos sueltos que ve la cámara y medía de más: 50 cm → 68 cm.)
 * Como el iPhone con LiDAR, pero sin láser: si el teléfono da la profundidad de la imagen (ARCore Depth), se compara
 * con la superficie; si no coinciden (el plano se "alargó"), se usa la profundidad (COGO.regla.elegir).
 * Como Apple, no deja poner puntos hasta que el teléfono reconoce bien el lugar, y avisa si estás muy lejos.
 * Las cuentas están en js/cogo/regla.js.
 * Gratis: 4 puntos por figura, 4 puntos al día y 12 a la semana (seguir desde un punto que ya está no cuenta).
 * Pro: sin límite. La imagen de la cámara no sale del teléfono.
 * Enfoque y linterna: en la web los maneja Chrome; llegarán con la app de Android (ARCore con enfoque automático y
 * linterna).
 */
(function () {
  'use strict';
  var R = window.COGO.regla;
  var CLAVE_REGISTRO = 'topoterreno-regla-registro', CLAVE_VISTO = 'topoterreno-regla-aviso';
  var LIMITE_FIGURA = 4, PEGAR_PX = 30, LISTO_MS = 1200, LEJOS_M = 5;
  var s = null; // sesión en curso

  function pro() { return window.Pro && Pro.activo(); }
  function registro() { return (TT.leer(CLAVE_REGISTRO, []) || []).filter(function (t) { return t > Date.now() - 8 * 86400000; }); }
  function cupo() { return R.cupo(registro(), new Date()); }
  function medida(d) { return d < 1 ? Math.round(d * 100) + ' cm' : TT.num(d, 2) + ' m'; }
  function area(a) { return TT.num(a, 2) + ' m²'; }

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
      '<li>Pon el punto del centro en el inicio y toca <b>+</b>.</li><li>Lleva el punto al final y toca <b>+</b>: la medida se queda fija ahí.</li>' +
      '<li>Para seguir desde un punto, pon la mira encima (se pega sola) y toca <b>+</b>.</li></ol>' +
      (libre ? '' : '<div class="aviso">Gratis: hasta 4 puntos por figura, 4 puntos al día y 12 a la semana. ' +
        (TT.leer(CLAVE_VISTO, false) ? 'Te quedan ' + c.quedan + ' hoy.' : 'Con Pro, sin límite.') + '</div>') +
      '<p class="discreto">Mueve el teléfono despacio y no te acerques a menos de 30 cm: de muy cerca la cámara no enfoca. ' +
      'Error de unos centímetros; más en medidas largas o en superficies lisas sin dibujo. ' + TT.esc(TT.AVISO_APROX) + '</p>' +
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
    navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors', 'depth-sensing'], domOverlay: { root: raiz },
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } }).then(function (ses) {
      s = { ses: ses, raiz: raiz, gl: gl, trazos: [], activo: null, historial: [], mira: null, hit: null, pegado: null,
        ref: null, fuente: null, visto: false, perdido: false, listoDesde: 0, porAnclar: [], distancia: null };
      s.lienzo = raiz.querySelector('canvas'); s.g = s.lienzo.getContext('2d');
      raiz.querySelector('[data-x]').onclick = function () { ses.end(); };
      raiz.querySelector('[data-mas]').onclick = poner;
      raiz.querySelector('[data-deshacer]').onclick = deshacer;
      raiz.querySelector('[data-cerrar-fig]').onclick = cerrarFigura;
      ses.addEventListener('end', terminar);
      ses.updateRenderState({ baseLayer: new XRWebGLLayer(ses, gl) });
      return Promise.all([ses.requestReferenceSpace('local'), ses.requestReferenceSpace('viewer')]).then(function (r) {
        s.ref = r[0];
        return ses.requestHitTestSource({ space: r[1], entityTypes: ['plane'] });
      }).then(function (fuente) { s.fuente = fuente; ses.requestAnimationFrame(cuadro); botones(); });
    }).catch(function (e) {
      raiz.remove(); s = null;
      TT.aviso(e && e.name === 'NotAllowedError' ? 'Sin permiso para la cámara no se puede medir.' :
        'No se pudo abrir la cámara para medir. Revisa que Chrome y "Servicios de Google Play para RA" estén al día.', 6000);
    });
  }

  function todosLosPuntos() { var r = []; s.trazos.forEach(function (tr) { r = r.concat(tr.pts); }); return r; }

  function cuadro(t, frame) {
    if (!s) return;
    var ses = s.ses; ses.requestAnimationFrame(cuadro);
    var capaGl = ses.renderState.baseLayer, gl = s.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, capaGl.framebuffer);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);   // transparente: se ve la cámara
    var pose = frame.getViewerPose(s.ref);
    s.perdido = !pose || !!pose.emulatedPosition;
    // los puntos amarrados a un ancla siguen al ancla (ARCore corrige su mapa y el punto se queda en su lugar real)
    todosLosPuntos().forEach(function (q) {
      if (!q.ancla || (frame.trackedAnchors && !frame.trackedAnchors.has(q.ancla))) return;
      var ap = frame.getPose(q.ancla.anchorSpace, s.ref);
      if (ap) { var o = ap.transform.position; q.p = { x: o.x, y: o.y, z: o.z }; }
    });
    // los puntos que salieron de la profundidad (sin superficie) se amarran aquí, porque el ancla se pide al cuadro
    if (s.porAnclar.length && frame.createAnchor && window.XRRigidTransform) s.porAnclar.splice(0).forEach(function (q) {
      try { frame.createAnchor(new XRRigidTransform(q.p), s.ref).then(function (a) { q.ancla = a; }, function () {}); } catch (e) { /* sin ancla */ }
    });
    var ahora = Date.now();
    if (s.perdido) s.listoDesde = 0; else if (!s.listoDesde) s.listoDesde = ahora;
    s.listo = !!s.listoDesde && ahora - s.listoDesde >= LISTO_MS;
    var hits = s.fuente && !s.perdido ? frame.getHitTestResults(s.fuente) : [];
    var sup = null, prof = null;
    if (hits.length) {
      var m = hits[0].getPose(s.ref).transform.matrix;
      sup = { p: { x: m[12], y: m[13], z: m[14] }, n: { x: m[4], y: m[5], z: m[6] } };
    }
    if (pose && !s.perdido && frame.getDepthInformation) {
      try { var di = frame.getDepthInformation(pose.views[0]); if (di) prof = di.getDepthInMeters(0.5, 0.5); } catch (e) { /* sin profundidad */ }
    }
    var e = pose ? R.elegir(sup ? R.aCamara(pose.views[0].transform.inverse.matrix, sup.p) : null, prof) : { fuente: null };
    if (e.fuente === 'plano') { s.mira = { p: sup.p, n: sup.n, fuente: 'plano' }; s.hit = hits[0]; }
    else if (e.fuente === 'profundidad') {
      var cm = pose.views[0].transform.matrix, pw = R.aMundo(cm, e.p);
      var hacia = { x: cm[12] - pw.x, y: cm[13] - pw.y, z: cm[14] - pw.z }, l = Math.hypot(hacia.x, hacia.y, hacia.z) || 1;
      s.mira = { p: pw, n: { x: hacia.x / l, y: hacia.y / l, z: hacia.z / l }, fuente: 'profundidad' }; s.hit = null;
    } else { s.mira = null; s.hit = null; }
    s.distancia = e.p ? -e.p.z : null;
    if (s.mira) s.visto = true;
    dibujar(pose);
  }

  /** ¿La mira está sobre un punto al que se puede pegar? Sin medida en curso: los extremos de las líneas abiertas
   *  (para seguir desde ahí). Con medida en curso: el primer punto de esa línea (para cerrar la figura). */
  function buscarPegado(pant, W, H) {
    var cands = [];
    if (s.activo == null) s.trazos.forEach(function (tr, k) {
      if (tr.cerrada) return;
      cands.push({ k: k, extremo: 'fin', q: tr.pts[tr.pts.length - 1] });
      if (tr.pts.length > 1) cands.push({ k: k, extremo: 'inicio', q: tr.pts[0] });
    });
    else { var tr = s.trazos[s.activo]; if (tr.pts.length >= 3) cands.push({ k: s.activo, extremo: 'cerrar', q: tr.pts[0] }); }
    var mejor = null, dmin = PEGAR_PX;
    cands.forEach(function (c) {
      var q = pant(c.q.p); if (!q) return;
      var d = Math.hypot(q.x - W / 2, q.y - H / 2);
      if (d < dmin) { dmin = d; mejor = c; }
    });
    return mejor;
  }

  function dibujar(pose) {
    var lz = s.lienzo, g = s.g, dpr = window.devicePixelRatio || 1, W = window.innerWidth, H = window.innerHeight;
    if (lz.width !== Math.round(W * dpr)) { lz.width = Math.round(W * dpr); lz.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var msg = s.raiz.querySelector('.rg-msg');
    if (!pose) { msg.textContent = 'Mueve el teléfono despacio…'; s.pegado = null; return; }
    var view = pose.views[0], P = view.projectionMatrix, V = view.transform.inverse.matrix;
    function cam(p) { return R.aCamara(V, p); }
    function pant(p) { var c = cam(p); return c.z < -0.05 ? R.aPantalla(P, c, W, H) : null; }
    function linea(a, b, punteada) {
      var r = R.recortar(cam(a), cam(b), 0.05); if (!r) return null;
      var A = R.aPantalla(P, r[0], W, H), B = R.aPantalla(P, r[1], W, H);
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

    // figuras cerradas: área sombreada (rojo tenue) con su superficie al centro
    s.trazos.forEach(function (tr) {
      if (!tr.cerrada) return;
      var qs = tr.pts.map(function (q) { return pant(q.p); });
      if (qs.some(function (q) { return !q; })) return;
      g.save(); g.fillStyle = 'rgba(214,48,49,.22)'; g.beginPath();
      qs.forEach(function (q, k) { if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
      g.closePath(); g.fill(); g.restore();
      var cx = 0, cy = 0; qs.forEach(function (q) { cx += q.x; cy += q.y; });
      letrero({ x: cx / qs.length, y: cy / qs.length }, '≈ ' + area(R.superficie(tr.pts.map(function (q) { return q.p; }))), true);
    });
    // las medidas fijas
    s.trazos.forEach(function (tr) {
      var p = tr.pts, n = p.length;
      for (var i = 0; i + 1 < n; i++) letrero(linea(p[i].p, p[i + 1].p), medida(R.distancia(p[i].p, p[i + 1].p)));
      if (tr.cerrada) letrero(linea(p[n - 1].p, p[0].p), medida(R.distancia(p[n - 1].p, p[0].p)));
    });
    todosLosPuntos().forEach(function (q) {
      var c = pant(q.p); if (!c) return;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(c.x, c.y, 6, 0, 7); g.fill();
      g.strokeStyle = '#C24E0C'; g.lineWidth = 2; g.stroke();
    });

    // la mira: se pega a un punto cercano; con una medida en curso, la línea en vivo sale del último punto
    var mira = s.mira;
    s.pegado = mira ? buscarPegado(pant, W, H) : null;
    var destino = s.pegado ? s.pegado.q.p : mira && mira.p;
    if (destino && s.activo != null) {
      var tr = s.trazos[s.activo], ult = tr.pts[tr.pts.length - 1].p;
      letrero(linea(ult, destino, true), medida(R.distancia(ult, destino)), true);
    }
    if (s.pegado) {
      var q = pant(s.pegado.q.p);
      if (q) { g.save(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath(); g.arc(q.x, q.y, 14, 0, 7); g.stroke(); g.restore(); }
      if (!s.vibrado && navigator.vibrate) navigator.vibrate(8);
      s.vibrado = true;
    } else {
      s.vibrado = false;
      if (mira) {
        var aro = R.circulo(mira.p, mira.n, 0.04, 32).map(function (p) { return cam(p); });
        if (aro.every(function (c) { return c.z < -0.05; })) {
          g.save(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath();
          aro.forEach(function (c, k) { var w = R.aPantalla(P, c, W, H); if (k) g.lineTo(w.x, w.y); else g.moveTo(w.x, w.y); });
          g.closePath(); g.stroke(); g.restore();
        }
      }
    }
    // el punto fijo del centro
    g.fillStyle = mira ? '#fff' : 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(W / 2, H / 2, 4, 0, 7); g.fill();

    msg.textContent = s.perdido ? 'Se perdió la imagen: mueve el teléfono despacio hacia donde estabas.' :
      !s.listo ? 'Mueve el teléfono despacio unos segundos…' :
      mira && s.distancia > LEJOS_M ? 'Acércate: a más de ' + LEJOS_M + ' m la medida pierde precisión.' :
      !mira ? (s.visto ? 'Apunta a una superficie.' : 'Mueve el teléfono despacio para reconocer el piso o la pared.') :
      s.pegado && s.pegado.extremo === 'cerrar' ? 'Toca + para cerrar la figura.' :
      s.pegado ? 'Toca + para seguir desde este punto.' :
      s.activo != null ? 'Lleva el punto al final y toca +' :
      !s.trazos.length ? 'Pon el punto en el inicio y toca +' : '';
  }
  function redondeado(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  /** Un punto nuevo en la mira (cuenta para el límite gratis). @returns el punto o null */
  function puntoNuevo(tr) {
    if (!pro()) {
      if (tr && tr.pts.length >= LIMITE_FIGURA) { TT.aviso('Gratis: hasta ' + LIMITE_FIGURA + ' puntos por figura. Lleva la mira al primer punto para cerrarla.', 5000); return null; }
      if (cupo().quedan <= 0) { TT.aviso('Ya usaste los puntos gratis de ' + (cupo().hoy >= 4 ? 'hoy' : 'la semana') + '. Con Pro no hay límite.', 5000); return null; }
    }
    var q = { p: s.mira.p, ancla: null, t: null };
    if (!pro()) { q.t = Date.now(); TT.guardar(CLAVE_REGISTRO, registro().concat([q.t])); }
    if (s.hit && s.hit.createAnchor) s.hit.createAnchor().then(function (a) { q.ancla = a; }, function () {});
    else s.porAnclar.push(q);
    return q;
  }
  function devolver(q) { if (q && q.t) TT.guardar(CLAVE_REGISTRO, registro().filter(function (x) { return x !== q.t; })); if (q && q.ancla && q.ancla.delete) q.ancla.delete(); }

  function poner() {
    if (!s) return;
    if (s.perdido || !s.mira) { TT.aviso('Todavía no encuentro la superficie: mueve el teléfono despacio.'); return; }
    if (!s.listo) { TT.aviso('Espera un momento: el teléfono todavía está reconociendo el lugar.'); return; }
    var pg = s.pegado, q;
    if (s.activo == null) {
      if (pg) {   // seguir desde un punto que ya está: no cuenta como punto nuevo
        var tr = s.trazos[pg.k];
        if (pg.extremo === 'inicio') tr.pts.reverse();
        s.activo = pg.k; s.historial.push({ tipo: 'seguir', k: pg.k, invertido: pg.extremo === 'inicio' });
      } else {
        q = puntoNuevo(null); if (!q) return;
        s.trazos.push({ pts: [q], cerrada: false }); s.activo = s.trazos.length - 1;
        s.historial.push({ tipo: 'nuevo', k: s.activo });
      }
    } else {
      var ta = s.trazos[s.activo];
      if (pg && pg.extremo === 'cerrar') { ta.cerrada = true; s.historial.push({ tipo: 'cerrar', k: s.activo }); }
      else { q = puntoNuevo(ta); if (!q) return; ta.pts.push(q); s.historial.push({ tipo: 'punto', k: s.activo }); }
      s.activo = null;   // la medida queda fija: ya no sigue al teléfono
    }
    if (navigator.vibrate) navigator.vibrate(15);
    botones();
  }
  function deshacer() {
    if (!s || !s.historial.length) return;
    var h = s.historial.pop(), tr = s.trazos[h.k];
    if (h.tipo === 'nuevo') { devolver(tr.pts[0]); s.trazos.splice(h.k, 1); s.activo = null; }
    else if (h.tipo === 'punto') { devolver(tr.pts.pop()); s.activo = h.k; }
    else if (h.tipo === 'cerrar') { tr.cerrada = false; s.activo = h.k; }
    else if (h.tipo === 'seguir') { if (h.invertido) tr.pts.reverse(); s.activo = null; }
    botones();
  }
  /** Cierra la línea abierta más reciente que tenga 3 puntos o más. */
  function cerrarFigura() {
    if (!s) return;
    for (var k = s.trazos.length - 1; k >= 0; k--) {
      var tr = s.trazos[k];
      if (!tr.cerrada && tr.pts.length >= 3) { tr.cerrada = true; s.activo = null; s.historial.push({ tipo: 'cerrar', k: k }); botones(); return; }
    }
  }
  function botones() {
    var r = s.raiz, total = r.querySelector('.rg-total');
    r.querySelector('[data-deshacer]').hidden = !s.historial.length;
    r.querySelector('[data-cerrar-fig]').hidden = !s.trazos.some(function (tr) { return !tr.cerrada && tr.pts.length >= 3; });
    var txt = '';
    if (!pro()) txt = Math.max(0, cupo().quedan) + ' gratis hoy';
    total.textContent = txt; total.hidden = !txt;
  }

  function terminar() {
    if (!s) return;
    var trazos = s.trazos.filter(function (tr) { return tr.pts.length >= 2; });
    s.raiz.remove(); s = null;
    if (!trazos.length) return;
    var renglones = [], copia = [];
    trazos.forEach(function (tr, k) {
      var p = tr.pts.map(function (q) { return q.p; }), lados = [];
      for (var i = 0; i + 1 < p.length; i++) lados.push(R.distancia(p[i], p[i + 1]));
      if (tr.cerrada) lados.push(R.distancia(p[p.length - 1], p[0]));
      var nombre = trazos.length > 1 ? (tr.cerrada ? 'Figura ' : 'Medida ') + (k + 1) : '';
      if (tr.cerrada) {
        var a = R.superficie(p), per = lados.reduce(function (x, y) { return x + y; }, 0);
        renglones.push('<div class="resultado" translate="no"><b>≈ ' + area(a) + '</b><small>' + (nombre ? nombre + ' · ' : '') + 'Perímetro ' + medida(per) + '</small></div>');
        copia.push((nombre || 'Figura') + ': ' + TT.num(a, 2) + ' m² (aproximada), perímetro ' + medida(per));
      } else if (nombre) renglones.push('<h3 style="font-size:16px;margin-top:12px">' + nombre + '</h3>');
      renglones.push('<ul class="lista" translate="no">' + lados.map(function (d, j) {
        var de = j + 1, a2 = j + 2 > p.length ? 1 : j + 2;
        copia.push(de + '–' + a2 + ': ' + medida(d));
        return '<li><span class="crece">' + de + '–' + a2 + '</span><b>' + medida(d) + '</b></li>';
      }).join('') + '</ul>');
    });
    var v = TT.ventana(TT.cabecera('Lo que mediste') + renglones.join('') +
      '<p class="nota">Error de unos centímetros. ' + TT.esc(TT.AVISO_APROX) + '</p>' +
      '<div class="acciones"><button class="btn" id="rg-copiar">Copiar</button><button class="btn principal" id="rg-otra">Medir otra</button></div>');
    v.querySelector('#rg-otra').onclick = function () { TT.cerrarVentana(); ventanaEmpezar(); };
    v.querySelector('#rg-copiar').onclick = function () {
      var t = copia.join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TT.aviso('Copiado.'); }, function () { TT.aviso('No se pudo copiar.'); });
    };
  }

  window.Regla = { abrir: abrir, _soportado: soportado };
})();
