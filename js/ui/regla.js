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
 * Para medir lo mejor posible con una sola cámara (investigación de 2026-12; las cuentas en js/cogo/regla.js):
 *  1. Antes de medir se pide mover el teléfono haciendo un 8: la escala sale del acelerómetro y necesita movimiento
 *     en varias direcciones (en línea recta el error de escala es casi el doble que en un 8). "Calibración fina":
 *     15 s en movimiento, con Pro (en ORB-SLAM3 el error de escala baja de 5 % a los 2 s a 1 % a los 15 s). Si camina más de
 *     4 m o se pierde la imagen más de 2 s, pide un 8 corto antes del siguiente punto nuevo.
 *  2. La mira es la mediana de los últimos 5 cuadros (sin saltos y sin retraso) y el punto se toma de lo que se veía
 *     JUSTO ANTES de tocar + (al tocar, el dedo mueve el teléfono).
 *  3. La profundidad es la mediana de un cuadrito de 5 × 5 alrededor del centro, no de un solo pixel.
 *  4. Superficie contra profundidad: de acuerdo (2 cm o 3 %), la superficie; si no, la más cercana.
 *  5. Avisa si la superficie se ve de canto (menos de 20°) o a más de 3 m; a más de 6 m no deja poner puntos.
 *  6. Cada punto va amarrado a un ancla de ARCore y se mueve con ella cuando el teléfono corrige su mapa.
 *  7. Corrección con algo de medida conocida (para esa medición); si varias correcciones coinciden, el teléfono la
 *     aprende y la usa solo en las siguientes (COGO.regla.escalaAprendida). Se guarda en 'topoterreno-regla-escalas'.
 * Gratis: 4 puntos por figura, 4 puntos al día y 12 a la semana (seguir desde un punto que ya está no cuenta).
 * Pro: sin límite. La imagen de la cámara no sale del teléfono.
 * Enfoque y linterna: en la web los maneja Chrome; llegarán con la app de Android (ARCore con enfoque automático y
 * linterna).
 */
(function () {
  'use strict';
  var R = window.COGO.regla;
  var CLAVE_REGISTRO = 'topoterreno-regla-registro', CLAVE_VISTO = 'topoterreno-regla-aviso', CLAVE_ESCALAS = 'topoterreno-regla-escalas';
  var CLAVE_CALIB = 'topoterreno-regla-calibracion', CAMINAR_M = 4, PERDIDO_MS = 2000;
  // cuánto hay que mover el teléfono: normal (lo de COGO.regla.movimiento), fina (15 s) y el 8 corto para recuperar la escala
  var OCHO = { normal: null, fina: { segundos: 15, recorrido: 3, ancho: 0.15 }, corto: { segundos: 1.5, recorrido: 0.35, ancho: 0.1 } };
  var LIMITE_FIGURA = 4, PEGAR_PX = 30, LISTO_MS = 1200, AVISO_M = 3, MAX_M = 6, ANGULO_MIN = 20, MIRA_N = 5, LARGO_MIN_ESCALA = 0.3;
  var s = null; // sesión en curso

  function pro() { return window.Pro && Pro.activo(); }
  function registro() { return (TT.leer(CLAVE_REGISTRO, []) || []).filter(function (t) { return t > Date.now() - 8 * 86400000; }); }
  function cupo() { return R.cupo(registro(), new Date()); }
  function medida(d) { return d < 1 ? Math.round(d * 100) + ' cm' : TT.num(d, 2) + ' m'; }
  function area(a) { return TT.num(a, 2) + ' m²'; }
  function escalas() { return (TT.leer(CLAVE_ESCALAS, []) || []).filter(function (e) { return e && Number.isFinite(e.k); }); }
  function aprendida() { return R.escalaAprendida(escalas().map(function (e) { return e.k; })); }
  /** La calibración fina (15 s) es de Pro; la normal y el 8 corto son iguales para todos. */
  function calibracion() { return TT.leer(CLAVE_CALIB, 'normal') === 'fina' && pro() ? 'fina' : 'normal'; }
  function numero(v) { var x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }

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
      '<ol class="pasos"><li>Apunta a lo que vas a medir y mueve el teléfono haciendo un <b>8</b> en el aire, despacio, unos segundos: así calcula bien la escala.</li>' +
      '<li>Pon el punto del centro en el inicio y toca <b>+</b>; llévalo al final y toca <b>+</b>: la medida se queda fija ahí.</li>' +
      '<li>Para seguir desde un punto, pon la mira encima (se pega sola) y toca <b>+</b>.</li></ol>' +
      '<div style="margin-top:10px"><div class="fila" style="justify-content:space-between"><small class="discreto">Calibración</small>' +
      '<small class="discreto">La fina: para medidas largas o importantes</small></div>' +
      '<div class="pestanas" role="tablist" style="margin-top:4px">' +
      '<button role="tab" data-calib="normal" aria-selected="' + (calibracion() === 'normal') + '">Normal · unos segundos</button>' +
      '<button role="tab" data-calib="fina" aria-selected="' + (calibracion() === 'fina') + '">Fina · 15 s' + Pro.etiqueta() + '</button></div></div>' +
      (libre ? '' : '<div class="aviso">Gratis: hasta 4 puntos por figura, 4 puntos al día y 12 a la semana. ' +
        (TT.leer(CLAVE_VISTO, false) ? 'Te quedan ' + c.quedan + ' hoy.' : 'Con Pro, sin límite.') + '</div>') +
      '<p class="discreto">Mide de frente y a 1–2 m. Para algo largo, pon cada punta desde cerca y camina despacio entre ellas. ' +
      'No te acerques a menos de 30 cm (de muy cerca la cámara no enfoca). Error de unos centímetros; más en superficies lisas sin dibujo. ' +
      TT.esc(TT.AVISO_APROX) + '</p>' +
      '<div class="acciones"><button class="btn principal ancho" id="rg-empezar"><svg class="ico ch"><use href="#i-camara"/></svg><span>Empezar</span></button></div>');
    TT.guardar(CLAVE_VISTO, true);
    v.querySelectorAll('[data-calib]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.calib === 'fina' && !Pro.pedir('Calibración fina de 15 segundos para medir con la cámara')) return;
        TT.guardar(CLAVE_CALIB, b.dataset.calib);
        v.querySelectorAll('[data-calib]').forEach(function (o) { o.setAttribute('aria-selected', String(o === b)); });
      };
    });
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
      var ka = aprendida();
      s = { ses: ses, raiz: raiz, gl: gl, trazos: [], activo: null, historial: [], mira: null, hit: null, pegado: null,
        ref: null, fuente: null, visto: false, perdido: false, listoDesde: 0, porAnclar: [], distancia: null,
        camino: [], ultCamino: 0, calibrado: false, avance: 0, muestras: [], alTocar: null, quieto: false, angulo: null,
        modoOcho: calibracion(), motivo: null, yaCalibro: false, paso: null, perdidoDesde: 0,
        k: ka || 1, kOrigen: ka ? 'aprendida' : null };
      s.lienzo = raiz.querySelector('canvas'); s.g = s.lienzo.getContext('2d');
      raiz.querySelector('[data-x]').onclick = function () { ses.end(); };
      var mas = raiz.querySelector('[data-mas]');
      // el punto se toma de lo que se veía justo antes de tocar (al tocar, el dedo mueve el teléfono)
      mas.addEventListener('pointerdown', function () { if (s) s.alTocar = antesDeTocar(); });
      mas.onclick = poner;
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
    // los puntos amarrados a un ancla se mueven con ella (ARCore corrige su mapa y el punto se queda en su lugar real).
    // El punto no es justo el del ancla (es la mediana de antes de tocar): se guarda la diferencia y se mueve igual.
    todosLosPuntos().forEach(function (q) {
      if (!q.ancla || (frame.trackedAnchors && !frame.trackedAnchors.has(q.ancla))) return;
      var ap = frame.getPose(q.ancla.anchorSpace, s.ref); if (!ap) return;
      var o = ap.transform.position;
      if (!q.base) { q.base = { x: o.x, y: o.y, z: o.z }; q.p0 = q.p; return; }
      q.p = { x: q.p0.x + o.x - q.base.x, y: q.p0.y + o.y - q.base.y, z: q.p0.z + o.z - q.base.z };
    });
    // los puntos que salieron de la profundidad (sin superficie) se amarran aquí, porque el ancla se pide al cuadro
    if (s.porAnclar.length && frame.createAnchor && window.XRRigidTransform) s.porAnclar.splice(0).forEach(function (q) {
      try { frame.createAnchor(new XRRigidTransform(q.p), s.ref).then(function (a) { q.ancla = a; }, function () {}); } catch (e) { /* sin ancla */ }
    });
    var ahora = Date.now();
    if (s.perdido) {
      s.listoDesde = 0;
      if (!s.perdidoDesde) s.perdidoDesde = ahora;
      if (!s.calibrado) s.camino = [];
    } else {
      // se perdió la imagen más de 2 s: la escala se puede desviar → un 8 corto
      if (s.perdidoDesde && s.calibrado && ahora - s.perdidoDesde > PERDIDO_MS) pedirOcho('perdido');
      s.perdidoDesde = 0;
      if (!s.listoDesde) s.listoDesde = ahora;
      var c = pose.transform.position;
      // la escala: hasta que el teléfono se haya movido lo suficiente y en varias direcciones (un 8)
      if (!s.calibrado && ahora - s.ultCamino >= 50) {
        s.ultCamino = ahora;
        // todo lo que se ha movido desde que reconoce el lugar: el avance nunca baja (se reinicia si se pierde la imagen)
        s.camino.push({ t: ahora, x: c.x, y: c.y, z: c.z });
        if (s.camino.length > 3000) s.camino.splice(1, 1);
        var mv = R.movimiento(s.camino, OCHO[s.modoOcho]); s.avance = mv.progreso;
        if (mv.listo) {
          s.calibrado = true; s.yaCalibro = true; s.modoOcho = 'corto'; s.motivo = null; s.camino = [];
          s.paso = R.caminar(null, c);
          if (navigator.vibrate) navigator.vibrate(20);
        }
      } else if (s.calibrado) {
        // caminó más de 4 m desde el último 8 (sin contar la mano al apuntar) → un 8 corto
        s.paso = R.caminar(s.paso, c);
        if (s.paso && s.paso.total > CAMINAR_M) pedirOcho('caminaste');
      }
    }
    s.listo = s.calibrado && !!s.listoDesde && ahora - s.listoDesde >= LISTO_MS;
    var hits = s.fuente && !s.perdido ? frame.getHitTestResults(s.fuente) : [];
    var sup = null, prof = null;
    if (hits.length) {
      var m = hits[0].getPose(s.ref).transform.matrix;
      sup = { p: { x: m[12], y: m[13], z: m[14] }, n: { x: m[4], y: m[5], z: m[6] } };
    }
    if (pose && !s.perdido && frame.getDepthInformation) {
      try {   // mediana de un cuadrito de 5 × 5 alrededor del centro, no de un solo pixel
        var di = frame.getDepthInformation(pose.views[0]);
        if (di) {
          var vals = [];
          for (var i = -2; i <= 2; i++) for (var j = -2; j <= 2; j++) vals.push(di.getDepthInMeters(0.5 + i * 0.01, 0.5 + j * 0.01));
          prof = R.medianaProfundidad(vals);
        }
      } catch (e) { /* sin profundidad */ }
    }
    var e = pose ? R.elegir(sup ? R.aCamara(pose.views[0].transform.inverse.matrix, sup.p) : null, prof) : { fuente: null };
    var crudo = null, normal = null;
    if (e.fuente === 'plano') { crudo = sup.p; normal = sup.n; s.hit = hits[0]; }
    else if (e.fuente === 'profundidad') {
      var cm = pose.views[0].transform.matrix, pw = R.aMundo(cm, e.p);
      var hacia = { x: cm[12] - pw.x, y: cm[13] - pw.y, z: cm[14] - pw.z }, l = Math.hypot(hacia.x, hacia.y, hacia.z) || 1;
      crudo = pw; normal = { x: hacia.x / l, y: hacia.y / l, z: hacia.z / l }; s.hit = null;
    } else s.hit = null;
    s.distancia = e.p ? -e.p.z : null;
    if (crudo) {
      // la mira sin temblor: mediana de los últimos cuadros
      s.muestras.push({ t: ahora, p: crudo });
      if (s.muestras.length > 30) s.muestras.shift();
      var ult = s.muestras.slice(-MIRA_N).map(function (x) { return x.p; });
      s.mira = { p: R.mediana3(ult), n: normal, fuente: e.fuente };
      var diez = s.muestras.slice(-10).map(function (x) { return x.p; });
      s.quieto = diez.length >= 10 && R.dispersion(diez) <= Math.max(0.005, 0.005 * (s.distancia || 0));
      s.angulo = e.fuente === 'plano' ? R.incidencia(pose.transform.position, s.mira.p, normal) : null;
    } else { s.mira = null; s.muestras = []; s.quieto = false; s.angulo = null; }
    if (s.mira) s.visto = true;
    dibujar(pose);
  }

  /** Pide otra vez el 8 (corto) antes del siguiente punto nuevo. */
  function pedirOcho(motivo) {
    s.calibrado = false; s.motivo = motivo; s.modoOcho = 'corto'; s.camino = []; s.avance = 0; s.paso = null;
    if (navigator.vibrate) navigator.vibrate([10, 80, 10]);
  }
  function textoOcho() {
    var pc = ' · ' + Math.round(s.avance * 100) + ' %';
    if (s.motivo === 'caminaste') return 'Caminaste más de ' + CAMINAR_M + ' m: haz un 8 corto para no perder la escala' + pc;
    if (s.motivo === 'perdido') return 'Se perdió la imagen un rato: haz un 8 corto para recuperar la escala' + pc;
    if (s.modoOcho === 'fina') return 'Calibración fina: sigue haciendo el 8, despacio, unos 15 segundos' + pc;
    return 'Primero mueve el teléfono haciendo un 8 en el aire, despacio' + pc;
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
      letrero({ x: cx / qs.length, y: cy / qs.length }, '≈ ' + area(s.k * s.k * R.superficie(tr.pts.map(function (q) { return q.p; }))), true);
    });
    // las medidas fijas
    s.trazos.forEach(function (tr) {
      var p = tr.pts, n = p.length;
      for (var i = 0; i + 1 < n; i++) letrero(linea(p[i].p, p[i + 1].p), medida(s.k * R.distancia(p[i].p, p[i + 1].p)));
      if (tr.cerrada) letrero(linea(p[n - 1].p, p[0].p), medida(s.k * R.distancia(p[n - 1].p, p[0].p)));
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
      letrero(linea(ult, destino, true), medida(s.k * R.distancia(ult, destino)), true);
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
          // firme (quieto) se ve completo; moviéndose, más tenue
          g.save(); g.strokeStyle = s.quieto ? '#fff' : 'rgba(255,255,255,.55)'; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath();
          aro.forEach(function (c, k) { var w = R.aPantalla(P, c, W, H); if (k) g.lineTo(w.x, w.y); else g.moveTo(w.x, w.y); });
          g.closePath(); g.stroke(); g.restore();
        }
      }
    }
    // el punto fijo del centro
    g.fillStyle = mira ? '#fff' : 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(W / 2, H / 2, 4, 0, 7); g.fill();
    if (!s.calibrado) {   // cuánto falta del 8
      g.save(); g.lineWidth = 4; g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(W / 2, H / 2, 26, 0, 7); g.stroke();
      g.strokeStyle = '#fff'; g.beginPath(); g.arc(W / 2, H / 2, 26, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * s.avance); g.stroke();
      g.restore();
    }

    msg.textContent = s.perdido ? 'Se perdió la imagen: mueve el teléfono despacio hacia donde estabas.' :
      !s.calibrado ? textoOcho() :
      !s.listo ? 'Mueve el teléfono despacio unos segundos…' :
      !mira ? (s.visto ? 'Apunta a una superficie.' : 'Apunta al piso o a la pared y mueve el teléfono despacio.') :
      s.distancia > MAX_M ? 'Muy lejos: acércate a menos de ' + MAX_M + ' m para poner el punto.' :
      s.angulo != null && s.angulo < ANGULO_MIN ? 'Ves la superficie muy de lado: ponte más enfrente.' :
      s.distancia > AVISO_M ? 'A más de ' + AVISO_M + ' m mide menos bien: acércate si puedes.' :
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
    if (s.distancia > MAX_M) { TT.aviso('Muy lejos: acércate a menos de ' + MAX_M + ' m para poner el punto.'); return null; }
    var at = s.alTocar; s.alTocar = null;
    var q = { p: at && Date.now() - at.t < 2000 && at.p ? at.p : s.mira.p, ancla: null, t: null };
    if (!pro()) { q.t = Date.now(); TT.guardar(CLAVE_REGISTRO, registro().concat([q.t])); }
    if (s.hit && s.hit.createAnchor) s.hit.createAnchor().then(function (a) { q.ancla = a; }, function () {});
    else s.porAnclar.push(q);
    return q;
  }
  /** La mira justo antes de tocar +: mediana de los últimos 8 cuadros. */
  function antesDeTocar() {
    var m = s.muestras.slice(-8).map(function (x) { return x.p; });
    return m.length ? { t: Date.now(), p: R.mediana3(m) } : null;
  }
  function devolver(q) { if (q && q.t) TT.guardar(CLAVE_REGISTRO, registro().filter(function (x) { return x !== q.t; })); if (q && q.ancla && q.ancla.delete) q.ancla.delete(); }

  function poner() {
    if (!s) return;
    if (s.perdido || !s.mira) { TT.aviso('Todavía no encuentro la superficie: mueve el teléfono despacio.'); return; }
    var pg = s.pegado, q;
    // seguir desde un punto que ya está o cerrar la figura no pone un punto nuevo: no hace falta el 8 corto
    if (!s.listo && !(pg && s.yaCalibro)) {
      TT.aviso(s.calibrado ? 'Espera un momento: el teléfono todavía está reconociendo el lugar.' :
        s.yaCalibro ? 'Primero haz un 8 corto con el teléfono, hasta que se llene el círculo.' :
        'Primero mueve el teléfono haciendo un 8 en el aire, despacio, hasta que se llene el círculo.');
      return;
    }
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
    var datos = { k: s.k, origen: s.kOrigen, trazos: s.trazos.filter(function (tr) { return tr.pts.length >= 2; }).map(function (tr) {
      return { p: tr.pts.map(function (q) { return q.p; }), cerrada: tr.cerrada };
    }) };
    s.raiz.remove(); s = null;
    if (datos.trazos.length) resultados(datos);
  }
  function ladosDe(tr) {
    var p = tr.p, l = [];
    for (var i = 0; i + 1 < p.length; i++) l.push(R.distancia(p[i], p[i + 1]));
    if (tr.cerrada) l.push(R.distancia(p[p.length - 1], p[0]));
    return l;
  }
  /** d = {trazos: [{p, cerrada}], k, origen: 'aprendida'|'conocida'|null, conocida}; las medidas guardadas van sin corregir. */
  function resultados(d) {
    var k = d.k || 1, renglones = [], copia = [], segs = [];
    d.trazos.forEach(function (tr, i) {
      var lados = ladosDe(tr), n = tr.p.length;
      var nombre = d.trazos.length > 1 ? (tr.cerrada ? 'Figura ' : 'Medida ') + (i + 1) : '';
      if (tr.cerrada) {
        var a = k * k * R.superficie(tr.p), per = k * lados.reduce(function (x, y) { return x + y; }, 0);
        renglones.push('<div class="resultado" translate="no"><b>≈ ' + area(a) + '</b><small>' + (nombre ? nombre + ' · ' : '') + 'Perímetro ' + medida(per) + '</small></div>');
        copia.push((nombre || 'Figura') + ': ' + TT.num(a, 2) + ' m² (aproximada), perímetro ' + medida(per));
      } else if (nombre) renglones.push('<h3 style="font-size:16px;margin-top:12px">' + nombre + '</h3>');
      renglones.push('<ul class="lista" translate="no">' + lados.map(function (l, j) {
        var et = (j + 1) + '–' + (j + 2 > n ? 1 : j + 2);
        segs.push({ nombre: (nombre ? nombre + ' · ' : '') + et, crudo: l });
        copia.push((nombre ? nombre + ' ' : '') + et + ': ' + medida(k * l));
        return '<li><span class="crece">' + et + '</span><b>' + medida(k * l) + '</b></li>';
      }).join('') + '</ul>');
    });
    var nota = k === 1 ? '' : '<p class="discreto" translate="no">Corregido ×' + TT.num(k, 3) + ' ' +
      (d.origen === 'aprendida' ? 'con lo que tu teléfono aprendió de tus medidas conocidas.' : 'con ' + TT.esc(d.conocida || 'una medida conocida') + '.') +
      ' <button class="btn chico" id="rg-sin">Ver sin corregir</button></p>';
    var v = TT.ventana(TT.cabecera('Lo que mediste') + renglones.join('') + nota +
      '<p class="nota">Error de unos centímetros. ' + TT.esc(TT.AVISO_APROX) + '</p>' +
      '<div class="fila" style="margin-top:8px"><button class="btn chico" id="rg-conocida">Corregir con algo que sé cuánto mide</button></div>' +
      '<div class="acciones"><button class="btn" id="rg-copiar">Copiar</button><button class="btn principal" id="rg-otra">Medir otra</button></div>');
    v.querySelector('#rg-otra').onclick = function () { TT.cerrarVentana(); ventanaEmpezar(); };
    v.querySelector('#rg-copiar').onclick = function () {
      var t = copia.concat(k === 1 ? [] : ['(corregido ×' + TT.num(k, 3) + ')']).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TT.aviso('Copiado.'); }, function () { TT.aviso('No se pudo copiar.'); });
    };
    if (k !== 1) v.querySelector('#rg-sin').onclick = function () { resultados({ trazos: d.trazos, k: 1, origen: null }); };
    v.querySelector('#rg-conocida').onclick = function () { ventanaConocida(d, segs); };
  }
  /** Corregir con algo de medida conocida: factor = real / medido; se guarda para que el teléfono aprenda. */
  function ventanaConocida(d, segs) {
    var k = d.k || 1;
    var v = TT.ventana(TT.cabecera('Corregir con algo que sé cuánto mide') +
      '<p class="discreto">Si mediste algo cuya medida conoces (una loseta, una hoja, una puerta), escógelo y escribe cuánto mide de verdad: ' +
      'se corrigen todas las medidas de esta vez. Mientras más largo, mejor (30 cm o más). Si varias correcciones salen parecidas, ' +
      'tu teléfono las aprende y corrige solo las siguientes veces.</p>' +
      '<label class="campo">¿Cuál medida?<select id="rg-seg">' + segs.map(function (g, i) {
        return '<option value="' + i + '">' + TT.esc(g.nombre) + ': ' + medida(k * g.crudo) + '</option>';
      }).join('') + '</select></label>' +
      '<div class="fila" style="align-items:flex-end"><label class="campo crece">Mide de verdad<input id="rg-real" inputmode="decimal"></label>' +
      '<label class="campo">Unidad<select id="rg-u"><option value="cm">cm</option><option value="m">m</option></select></label></div>' +
      '<div class="aviso error" id="rg-err" hidden></div>' +
      '<div class="acciones"><button class="btn" id="rg-volver">Volver</button><button class="btn principal" id="rg-aplicar">Corregir</button></div>');
    var sel = v.querySelector('#rg-seg'), u = v.querySelector('#rg-u'), err = v.querySelector('#rg-err');
    function unidad() { u.value = k * segs[+sel.value].crudo < 1 ? 'cm' : 'm'; }
    sel.onchange = unidad; unidad();
    v.querySelector('#rg-volver').onclick = function () { resultados(d); };
    v.querySelector('#rg-aplicar').onclick = function () {
      var g = segs[+sel.value], real = numero(v.querySelector('#rg-real').value) * (u.value === 'cm' ? 0.01 : 1), kn;
      try { kn = R.escala(g.crudo, real); } catch (e) { err.textContent = e.message; err.hidden = false; return; }
      var antes = aprendida();
      if (g.crudo >= LARGO_MIN_ESCALA) TT.guardar(CLAVE_ESCALAS, escalas().concat([{ k: kn, largo: g.crudo, fecha: Date.now() }]).slice(-20));
      resultados({ trazos: d.trazos, k: kn, origen: 'conocida', conocida: g.nombre + ' = ' + medida(real) });
      if (!antes && aprendida()) TT.aviso('Ya van varias correcciones parecidas: desde ahora tu teléfono corrige solo.', 6000);
      else if (g.crudo < LARGO_MIN_ESCALA) TT.aviso('Corregido. Para que tu teléfono aprenda, usa algo de 30 cm o más.', 5000);
    };
  }

  window.Regla = { abrir: abrir, _soportado: soportado };
})();
