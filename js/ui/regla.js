/*
 * TopoTerreno · Medir con la cámara (window.Regla)
 * Al tocar "Medir con la cámara" sale el menú con todas las herramientas, como las apps de pago (ARuler: regla,
 * distancia, ángulo, área, volumen, camino, altura y regla en pantalla), todas gratis y adaptadas a como medimos:
 *   Distancia · Área · Altura · Ángulo · Volumen · Camino · Qué tan lejos   (con realidad aumentada: WebXR + ARCore)
 *   Regla en pantalla (js/ui/regla-pantalla.js) · Altura de lejos (js/ui/altura-lejos.js)   (sin realidad aumentada:
 *   sirven en cualquier teléfono)
 * Dentro de la cámara, una barra abajo cambia de herramienta sin salir: así no hay que volver a calibrar.
 * Al final, "Listo" da los resultados como en una libreta: el croquis de cada figura con sus medidas, las esquinas
 * (¿a escuadra?), el promedio cuando algo se midió varias veces, y Copiar, Compartir (imagen), Guardar.
 *
 * Cómo se mide (las cuentas en js/cogo/regla.js y js/cogo/camara.js):
 *  - Una mira en el centro se pega al piso o a la pared; "+" pone cada punto. Cada punto va amarrado a un ancla de
 *    ARCore para que no se mueva cuando el teléfono corrige su mapa. Si el teléfono da la profundidad de la imagen
 *    (ARCore Depth), se compara con la superficie (COGO.regla.elegir), como el iPhone con LiDAR pero sin láser.
 *  - Antes de medir se pide hacer un 8 con el teléfono (la escala sale del acelerómetro: en un 8 el error es la mitad
 *    que en línea recta). "Calibración fina": 15 s. Si se camina más de 4 m o se pierde la imagen, un 8 corto.
 *  - La mira es la mediana de los últimos 5 cuadros y el punto se toma de lo que se veía JUSTO ANTES de tocar +.
 *  - Avisa si la superficie se ve de canto (menos de 20°) o a más de 3 m; a más de 6 m no deja poner puntos.
 *  - Altura: la punta es el punto de la vertical de la base más cercano a la línea de vista (no hace falta superficie
 *    arriba: sirve para un poste o un árbol). Volumen: la base como un área y la altura igual, sobre su centro.
 *  - Se pega a los puntos que ya están (para seguir, cerrar o medir una diagonal entre esquinas).
 *  - Mejor que solo poner la medida: si mides lo mismo 2 o 3 veces, se reconoce solo y se promedia (ARuler pide
 *    hacerlo a mano). Corrección con algo de medida conocida; si varias coinciden, el teléfono la aprende.
 * Sin límites. La imagen de la cámara no sale del teléfono. Enfoque y linterna: con la app de Android (ARCore).
 */
(function () {
  'use strict';
  var R = window.COGO.regla, C = window.COGO.camara, CQ = window.TTLIB.croquisCamara;
  var CLAVE_ESCALAS = 'topoterreno-regla-escalas', CLAVE_CALIB = 'topoterreno-regla-calibracion', CLAVE_GUARDADAS = 'topoterreno-camara';
  var CAMINAR_M = 4, PERDIDO_MS = 2000;
  // cuánto hay que mover el teléfono: normal (lo de COGO.regla.movimiento), fina (15 s) y el 8 corto para recuperar la escala
  var OCHO = { normal: null, fina: { segundos: 15, recorrido: 3, ancho: 0.15 }, corto: { segundos: 1.5, recorrido: 0.35, ancho: 0.1 } };
  var PEGAR_PX = 30, LISTO_MS = 1200, AVISO_M = 3, MAX_M = 6, ANGULO_MIN = 20, MIRA_N = 5, LARGO_MIN_ESCALA = 0.3;

  var HERR = {
    distancia: { nombre: 'Distancia', pie: 'de un punto a otro', ar: true },
    area: { nombre: 'Área', pie: 'cuartos, losas, patios', ar: true },
    altura: { nombre: 'Altura', pie: 'puertas, muros, postes', ar: true },
    angulo: { nombre: 'Ángulo', pie: '¿está a escuadra?', ar: true },
    volumen: { nombre: 'Volumen', pie: 'cisternas, cajas, losas', ar: true },
    camino: { nombre: 'Camino', pie: 'por varios puntos', ar: true },
    ati: { nombre: 'Qué tan lejos', pie: 'de ti a un punto', ar: true },
    pantalla: { nombre: 'Regla en pantalla', pie: 'cosas chicas', ar: false },
    lejos: { nombre: 'Altura de lejos', pie: 'árboles, postes, casas', ar: false }
  };
  var ORDEN = ['distancia', 'area', 'altura', 'angulo', 'volumen', 'camino', 'ati', 'pantalla', 'lejos'];
  var EN_AR = ORDEN.filter(function (h) { return HERR[h].ar; });
  var CADENA = { distancia: true, area: true, camino: true, volumen: true };   // se ponen punto tras punto (Distancia: 2)
  var s = null; // sesión en curso

  function medida(d) { return d < 1 ? Math.round(d * 100) + ' cm' : TT.num(d, 2) + ' m'; }
  function area(a) { return TT.num(a, 2) + ' m²'; }
  function volumen(v) { return TT.num(v, v < 10 ? 3 : 2) + ' m³' + (v < 1000 ? ' · ' + TT.miles(v * 1000, 0) + ' L' : ''); }
  function grados(a) { return TT.num(a, 1) + '°'; }
  function escalas() { return (TT.leer(CLAVE_ESCALAS, []) || []).filter(function (e) { return e && Number.isFinite(e.k); }); }
  function aprendida() { return R.escalaAprendida(escalas().map(function (e) { return e.k; })); }
  function calibracion() { return TT.leer(CLAVE_CALIB, 'normal') === 'fina' ? 'fina' : 'normal'; }
  function numero(v) { var x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }
  function guardadas() { return TT.leer(CLAVE_GUARDADAS, []) || []; }

  // ---------- el menú de herramientas ----------
  function soportado() {
    if (!navigator.xr || !navigator.xr.isSessionSupported) return Promise.resolve(false);
    return navigator.xr.isSessionSupported('immersive-ar').catch(function () { return false; });
  }
  function abrir() { soportado().then(menu); }
  function menu(ar) {
    var lista = ar ? ORDEN : ['pantalla', 'lejos'].concat(EN_AR), n = guardadas().length;
    var v = TT.ventana(TT.cabecera('Medir con la cámara') +
      (ar ? '' : '<p class="discreto">Tu teléfono no tiene realidad aumentada (ARCore): no puede medir en el espacio, pero estas dos sí sirven.</p>') +
      '<div class="herramientas">' + lista.map(function (h) {
        var off = HERR[h].ar && !ar;
        return '<button class="herramienta" data-h="' + h + '"' + (off ? ' aria-disabled="true"' : '') + '><svg class="ico"><use href="#h-' + h + '"/></svg>' +
          '<b>' + HERR[h].nombre + '</b><small>' + HERR[h].pie + '</small></button>';
      }).join('') + '</div>' +
      '<div class="fila" style="justify-content:space-between;margin-top:12px">' +
      (ar ? '<button class="btn chico" id="rg-consejos">Cómo medir bien</button>' : '<span></span>') +
      (n ? '<button class="btn chico" id="rg-guardadas">Guardadas (' + n + ')</button>' : '') + '</div>');
    v.querySelectorAll('[data-h]').forEach(function (b) {
      b.onclick = function () {
        var h = b.dataset.h;
        if (h === 'pantalla') { TT.cerrarVentana(); window.ReglaPantalla.abrir(); return; }
        if (h === 'lejos') { TT.cerrarVentana(); window.AlturaLejos.abrir(); return; }
        if (!ar) { TT.aviso('Esta necesita realidad aumentada (ARCore) y tu teléfono no la tiene.', 4500); return; }
        iniciar(h);
      };
    });
    var c = v.querySelector('#rg-consejos'); if (c) c.onclick = consejos;
    var g = v.querySelector('#rg-guardadas'); if (g) g.onclick = verGuardadas;
  }
  /** La realidad aumentada solo se abre desde un toque: si hubo que pedir el permiso, un botón Empezar. */
  function iniciar(h) {
    Permisos.estado('camara').then(function (e) {
      if (e === 'granted') { TT.cerrarVentana(); empezar(h); return; }
      Permisos.asegurar('camara', 'Para medir con la cámara, TopoTerreno necesita usarla. La imagen no sale de tu teléfono.').then(function (ok) {
        if (!ok) return;
        var v = TT.ventana(TT.cabecera(HERR[h].nombre) + '<p>Listo. Toca Empezar y apunta a lo que vas a medir.</p>' +
          '<div class="acciones"><button class="btn principal ancho" id="rg-empezar"><svg class="ico ch"><use href="#i-camara"/></svg><span>Empezar</span></button></div>');
        v.querySelector('#rg-empezar').onclick = function () { TT.cerrarVentana(); empezar(h); };
      });
    });
  }
  function consejos() {
    var v = TT.ventana(TT.cabecera('Cómo medir bien') +
      '<ul class="lista consejos">' +
      '<li><svg class="ico" viewBox="0 0 24 24"><path d="M12 12c2-3 7-3 7 0s-5 3-7 0-7-3-7 0 5 3 7 0z"/></svg><span class="crece">Al empezar, haz un <b>8</b> en el aire con el teléfono, despacio: así calcula bien la escala.</span></li>' +
      '<li><svg class="ico"><use href="#h-ati"/></svg><span class="crece">De frente y a 1–2 m. Para algo largo, pon cada punta desde cerca.</span></li>' +
      '<li><svg class="ico"><use href="#h-distancia"/></svg><span class="crece">Mídelo 2 o 3 veces: la app lo reconoce y saca el promedio sola.</span></li>' +
      '<li><svg class="ico"><use href="#i-regla"/></svg><span class="crece">Si sabes cuánto mide algo (una loseta, una puerta), al final corrige con eso: el teléfono lo aprende.</span></li>' +
      '</ul><p class="discreto">En superficies lisas y sin dibujo (vidrio, pintura blanca) mide menos bien.</p>' +
      '<div class="fila" style="justify-content:space-between;margin-top:8px"><small class="discreto">Calibración</small><small class="discreto">La fina: para medidas largas o importantes</small></div>' +
      '<div class="pestanas" role="tablist" style="margin-top:4px">' +
      '<button role="tab" data-calib="normal" aria-selected="' + (calibracion() === 'normal') + '">Normal</button>' +
      '<button role="tab" data-calib="fina" aria-selected="' + (calibracion() === 'fina') + '">Fina · 15 s</button></div>' +
      '<div class="acciones"><button class="btn ancho" id="rg-volver">Volver</button></div>');
    v.querySelectorAll('[data-calib]').forEach(function (b) {
      b.onclick = function () {
        TT.guardar(CLAVE_CALIB, b.dataset.calib);
        v.querySelectorAll('[data-calib]').forEach(function (o) { o.setAttribute('aria-selected', String(o === b)); });
      };
    });
    v.querySelector('#rg-volver').onclick = abrir;
  }

  // ---------- la sesión ----------
  function capa() {
    var d = document.createElement('div');
    d.className = 'regla';
    d.innerHTML = '<canvas></canvas>' +
      '<div class="rg-arriba"><button class="rg-listo" data-x><svg class="ico ch"><use href="#i-x"/></svg><span>Salir</span></button>' +
      '<span class="rg-total" translate="no" hidden></span></div>' +
      '<div class="rg-ocho" hidden aria-hidden="true"><svg viewBox="0 0 120 60"><path id="rg-ocho-camino" d="M60 30C75 6 108 6 108 30S75 54 60 30 12 6 12 30s33 24 48 0z" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-dasharray="4 5"/>' +
      '<rect x="-5" y="-8" width="10" height="16" rx="2.5" fill="#fff"><animateMotion dur="3.2s" repeatCount="indefinite" rotate="auto"><mpath href="#rg-ocho-camino"/></animateMotion></rect></svg></div>' +
      '<div class="rg-msg"></div>' +
      '<div class="rg-espera" role="status"><h2>Abriendo la cámara…</h2><p class="discreto" data-espera>Si el navegador te pregunta, acepta.</p>' +
      '<div class="acciones"><button class="btn ancho" data-cancelar>Cancelar</button></div></div>' +
      '<div class="rg-herr" role="tablist">' + EN_AR.map(function (h) {
        return '<button role="tab" data-herr="' + h + '"><svg class="ico ch"><use href="#h-' + h + '"/></svg><span>' + HERR[h].nombre + '</span></button>';
      }).join('') + '</div>' +
      '<div class="rg-abajo"><button class="redondo" data-deshacer aria-label="Deshacer"><svg class="ico ch"><use href="#i-deshacer"/></svg></button>' +
      '<button class="rg-mas" data-mas aria-label="Poner punto"><svg class="ico"><use href="#i-mas"/></svg></button>' +
      '<button class="redondo" data-derecha aria-label="Cerrar la figura"><svg class="ico ch"><use href="#i-unir"/></svg></button></div>';
    document.body.appendChild(d);
    // los toques en los botones no cuentan como toque en la escena
    d.addEventListener('beforexrselect', function (ev) { ev.preventDefault(); });
    return d;
  }

  /**
   * Mientras el teléfono abre la realidad aumentada (la primera vez Chrome pregunta, o instala "Servicios de Google
   * Play para RA"), la capa de medir muestra solo "Abriendo la cámara…" con Cancelar, sin los botones de medir; si
   * tarda, dice qué revisar. Va dentro de la misma capa y no en una ventana: con una ventana abierta (modal), lo demás de
   * la página queda inerte y el navegador no deja abrir la realidad aumentada sobre la capa (así falló la 2.2.0).
   */
  function empezar(herr) {
    var raiz = capa();
    raiz.classList.add('esperando');
    var abierta = false, cancelada = false;
    function cancelar() { if (abierta || cancelada) return; cancelada = true; raiz.remove(); clearTimeout(tarda); }
    raiz.querySelector('[data-cancelar]').onclick = cancelar;
    var tarda = setTimeout(function () {
      var t = raiz.querySelector('[data-espera]'); if (!t || abierta || cancelada) return;
      var deOtraApp = /^android-app:/.test(document.referrer || '');
      t.innerHTML = (deOtraApp ? '<b>Abriste TopoTerreno desde otra app.</b> Ahí la cámara para medir no abre: toca <b>⋮ → Abrir en Chrome</b>.' :
        'No abre. Si la abriste desde WhatsApp u otra app, toca <b>⋮ → Abrir en Chrome</b>.') +
        ' Revisa también que <b>Servicios de Google Play para RA</b> esté al día en la Play Store.';
    }, 8000);
    var gl = document.createElement('canvas').getContext('webgl', { xrCompatible: true, alpha: true });
    navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], optionalFeatures: ['anchors', 'depth-sensing'], domOverlay: { root: raiz },
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } }).then(function (ses) {
      if (cancelada) { ses.end(); return; }   // abrió cuando ya habían cancelado
      abierta = true; clearTimeout(tarda); raiz.classList.remove('esperando');
      var ka = aprendida();
      s = { ses: ses, raiz: raiz, gl: gl, herr: herr, trazos: [], activo: null, historial: [], mira: null, hit: null, pegado: null,
        ref: null, fuente: null, visto: false, perdido: false, listoDesde: 0, porAnclar: [], distancia: null,
        camino: [], ultCamino: 0, calibrado: false, avance: 0, muestras: [], alTocar: null, quieto: false, angulo: null,
        modoOcho: calibracion(), motivo: null, yaCalibro: false, paso: null, perdidoDesde: 0, camara: null, frente: null,
        vivoAltura: null, alturas: [], alTocarAltura: null,
        k: ka || 1, kOrigen: ka ? 'aprendida' : null };
      s.lienzo = raiz.querySelector('canvas'); s.g = s.lienzo.getContext('2d');
      raiz.querySelector('[data-x]').onclick = function () { ses.end(); };
      var mas = raiz.querySelector('[data-mas]');
      // el punto se toma de lo que se veía justo antes de tocar (al tocar, el dedo mueve el teléfono)
      mas.addEventListener('pointerdown', function () { if (s) { s.alTocar = antesDeTocar(); s.alTocarAltura = alturaAntesDeTocar(); } });
      mas.onclick = poner;
      raiz.querySelector('[data-deshacer]').onclick = deshacer;
      raiz.querySelector('[data-derecha]').onclick = botonDerecho;
      raiz.querySelectorAll('[data-herr]').forEach(function (b) { b.onclick = function () { cambiarHerr(b.dataset.herr); }; });
      ses.addEventListener('end', terminar);
      ses.updateRenderState({ baseLayer: new XRWebGLLayer(ses, gl) });
      botones();
      return Promise.all([ses.requestReferenceSpace('local'), ses.requestReferenceSpace('viewer')]).then(function (r) {
        s.ref = r[0];
        return ses.requestHitTestSource({ space: r[1], entityTypes: ['plane'] });
      }).then(function (fuente) { s.fuente = fuente; ses.requestAnimationFrame(cuadro); });
    }).catch(function (e) {
      clearTimeout(tarda);
      if (cancelada) return;
      cancelada = true; raiz.remove(); s = null;
      // el nombre del error va al final, chico: si vuelve a fallar, dice por qué
      TT.aviso(e && e.name === 'NotAllowedError' ? 'Sin permiso para la cámara no se puede medir.' :
        'No se pudo abrir la cámara para medir. Revisa que el navegador y "Servicios de Google Play para RA" estén al día.' +
        (e && e.name ? ' (' + e.name + ')' : ''), 7000);
      if (window.console) console.error(e);
    });
  }

  function cambiarHerr(h) {
    if (!s || s.herr === h) return;
    s.herr = h; s.activo = null;   // lo que quedó a medias se queda como está (Deshacer lo quita)
    botones();
  }

  function todosLosPuntos() { var r = []; s.trazos.forEach(function (tr) { r = r.concat(tr.pts); }); return r; }
  function arriba(p, h) { return { x: p.x, y: p.y + h, z: p.z }; }
  function centro(pts) {
    var c = { x: 0, y: 0, z: 0 };
    pts.forEach(function (q) { c.x += q.p.x; c.y += q.p.y; c.z += q.p.z; });
    return { x: c.x / pts.length, y: c.y / pts.length, z: c.z / pts.length };
  }
  /** ¿Falta poner la altura? (la punta de Altura o el techo de Volumen): se toma con la línea de vista, sin superficie */
  function activoTr() { return s && s.activo != null ? s.trazos[s.activo] : null; }
  function necesitaAltura() {
    var tr = activoTr();
    return !!tr && ((tr.tipo === 'altura' && tr.pts.length === 1 && tr.h == null) || (tr.tipo === 'volumen' && tr.cerrada && tr.h == null));
  }
  function baseDeAltura(tr) { return tr.tipo === 'altura' ? tr.pts[0].p : centro(tr.pts); }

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
      if (q.sigue) { q.p = { x: q.sigue.p.x, y: q.sigue.p.y, z: q.sigue.p.z }; return; }   // copia de otro punto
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
    // dónde está la cámara y hacia dónde ve (−z de la cámara)
    if (pose && !s.perdido) {
      var M = pose.transform.matrix;
      s.camara = { x: M[12], y: M[13], z: M[14] }; s.frente = { x: -M[8], y: -M[9], z: -M[10] };
    } else { s.camara = null; s.frente = null; }
    // la altura en vivo: sobre la vertical de la base, donde pasa la línea de vista
    if (necesitaAltura() && s.camara) {
      s.vivoAltura = C.alturaEnVertical(baseDeAltura(activoTr()), s.camara, s.frente);
      if (s.vivoAltura && s.vivoAltura.altura != null && s.vivoAltura.delante && !s.vivoAltura.inestable) {
        s.alturas.push(s.vivoAltura.altura); if (s.alturas.length > 10) s.alturas.shift();
      }
    } else { s.vivoAltura = null; s.alturas = []; }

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
    return 'Mueve el teléfono haciendo un 8, despacio' + pc;
  }

  /**
   * ¿La mira está sobre un punto al que se puede pegar?
   *  - fin / inicio: seguir una figura o un camino que quedó abierto (sin medida en curso)
   *  - cerrar: el primer punto de la figura en curso (Área, Volumen; con 3 puntos o más)
   *  - punto: cualquier otro punto (para medir una diagonal o un ángulo en una esquina que ya está): se copia.
   * En Distancia no se pega a otra distancia: medir otra vez lo mismo debe ser una medida aparte para promediarla.
   */
  function buscarPegado(pant, W, H) {
    var cands = [], h = s.herr, act = activoTr();
    if (necesitaAltura()) return null;
    if (!act && CADENA[h] && h !== 'distancia') s.trazos.forEach(function (tr, k) {
      if (tr.tipo !== h || tr.cerrada) return;
      cands.push({ k: k, extremo: 'fin', q: tr.pts[tr.pts.length - 1] });
      if (tr.pts.length > 1) cands.push({ k: k, extremo: 'inicio', q: tr.pts[0] });
    });
    if (act && (act.tipo === 'area' || act.tipo === 'volumen') && act.pts.length >= 3) cands.push({ k: s.activo, extremo: 'cerrar', q: act.pts[0] });
    var ya = cands.map(function (c) { return c.q; });
    s.trazos.forEach(function (tr, k) {
      if (k === s.activo) return;   // los de la figura en curso no (saldría cruzada)
      if (h === 'distancia' && tr.tipo === 'distancia') return;
      tr.pts.forEach(function (q) { if (ya.indexOf(q) < 0) cands.push({ k: k, extremo: 'punto', q: q }); });
    });
    var mejor = null, dmin = PEGAR_PX;
    cands.forEach(function (c) {
      var q = pant(c.q.p); if (!q) return;
      var d = Math.hypot(q.x - W / 2, q.y - H / 2);
      if (d < dmin || (d === dmin && c.extremo !== 'punto')) { dmin = d; mejor = c; }
    });
    return mejor;
  }

  /** Grupos de medidas repetidas (Distancia de 2 puntos): {k → índice del primero}. Se calcula cada vez (Deshacer). */
  function repeticiones(trazos) {
    var rep = {}, solas = [];
    trazos.forEach(function (tr, k) {
      if (tr.tipo !== 'distancia' || tr.cerrada || tr.pts.length !== 2 || k === (s ? s.activo : null)) return;
      var a = tr.pts[0].p || tr.pts[0], b = tr.pts[1].p || tr.pts[1];
      for (var i = 0; i < solas.length; i++) {
        var o = trazos[solas[i]], oa = o.pts[0].p || o.pts[0], ob = o.pts[1].p || o.pts[1];
        if (C.repetida(oa, ob, a, b)) { rep[k] = solas[i]; return; }
      }
      solas.push(k);
    });
    return rep;
  }

  function dibujar(pose) {
    var lz = s.lienzo, g = s.g, dpr = window.devicePixelRatio || 1, W = window.innerWidth, H = window.innerHeight;
    if (lz.width !== Math.round(W * dpr)) { lz.width = Math.round(W * dpr); lz.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var msg = s.raiz.querySelector('.rg-msg'), total = s.raiz.querySelector('.rg-total');
    ponerOculto(s.raiz.querySelector('.rg-ocho'), !pose || s.perdido || s.calibrado);
    if (!pose) { ponerTexto(msg, 'Mueve el teléfono despacio…'); s.pegado = null; ponerOculto(total, true); return; }
    var view = pose.views[0], P = view.projectionMatrix, V = view.transform.inverse.matrix;
    function cam(p) { return R.aCamara(V, p); }
    function pant(p) { var c = cam(p); return c.z < -0.05 ? R.aPantalla(P, c, W, H) : null; }
    function linea(a, b, punteada, delgada) {
      var r = R.recortar(cam(a), cam(b), 0.05); if (!r) return null;
      var A = R.aPantalla(P, r[0], W, H), B = R.aPantalla(P, r[1], W, H);
      g.save(); g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = delgada ? 4 : 6; g.setLineDash(punteada ? [8, 8] : []);
      g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
      g.strokeStyle = delgada ? 'rgba(255,255,255,.75)' : '#fff'; g.lineWidth = delgada ? 2 : 3;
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
    function sombrear(ps) {
      var qs = ps.map(pant);
      if (qs.some(function (q) { return !q; })) return null;
      g.save(); g.fillStyle = 'rgba(214,48,49,.22)'; g.beginPath();
      qs.forEach(function (q, k) { if (k) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
      g.closePath(); g.fill(); g.restore();
      var cx = 0, cy = 0; qs.forEach(function (q) { cx += q.x; cy += q.y; });
      return { x: cx / qs.length, y: cy / qs.length };
    }
    var k = s.k, rep = repeticiones(s.trazos), grupos = {};
    Object.keys(rep).forEach(function (i) { (grupos[rep[i]] = grupos[rep[i]] || [rep[i]]).push(+i); });

    s.trazos.forEach(function (tr, i) {
      var p = tr.pts.map(function (q) { return q.p; }), n = p.length;
      if (tr.tipo === 'altura') {
        if (tr.h != null) letrero(linea(p[0], arriba(p[0], tr.h)), medida(k * Math.abs(tr.h)), true);
        return;
      }
      if (tr.tipo === 'ati') { var c0 = pant(p[0]); if (c0) letrero({ x: c0.x, y: c0.y - 24 }, medida(k * tr.d)); return; }
      if (tr.tipo === 'angulo') {
        if (n >= 2) linea(p[0], p[1]);
        if (n === 3) { linea(p[0], p[2]); var cv = pant(p[0]); if (cv) letrero({ x: cv.x, y: cv.y - 30 }, grados(C.angulo(p[0], p[1], p[2])), true); }
        return;
      }
      // Distancia, Área, Camino y la base de Volumen
      if (tr.cerrada) {
        var cc = sombrear(p);
        if (tr.tipo === 'volumen' && tr.h != null) {
          var top = p.map(function (x) { return arriba(x, tr.h); });
          for (var j = 0; j < n; j++) { linea(p[j], top[j], false, true); linea(top[j], top[(j + 1) % n], false, true); }
          var ct = pant(arriba(centro(tr.pts), tr.h));
          letrero(ct, '≈ ' + volumen(k * k * k * C.volumenPrisma(p, tr.h)), true);
        } else if (cc && tr.tipo !== 'volumen') letrero(cc, '≈ ' + area(k * k * R.superficie(p)), true);
      }
      if (rep[i] != null) { linea(p[0], p[1], false, true); return; }   // otra vez la misma medida: el letrero va en la primera
      for (var a = 0; a + 1 < n; a++) {
        var t = medida(k * R.distancia(p[a], p[a + 1]));
        if (grupos[i] && n === 2) {
          var r = C.resumen(grupos[i].map(function (x) { return R.distancia(s.trazos[x].pts[0].p, s.trazos[x].pts[1].p); }));
          t = medida(k * r.promedio) + ' · promedio de ' + r.n;
        }
        letrero(linea(p[a], p[a + 1]), t);
      }
      if (tr.cerrada) letrero(linea(p[n - 1], p[0]), medida(k * R.distancia(p[n - 1], p[0])));
    });
    todosLosPuntos().forEach(function (q) {
      var c = pant(q.p); if (!c) return;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(c.x, c.y, 6, 0, 7); g.fill();
      g.strokeStyle = '#C24E0C'; g.lineWidth = 2; g.stroke();
    });

    // lo que se está midiendo, en vivo
    var mira = s.mira, act = activoTr(), alto = necesitaAltura();
    s.pegado = mira && !alto ? buscarPegado(pant, W, H) : null;
    var destino = s.pegado ? s.pegado.q.p : mira && mira.p, vivo = null;
    if (alto) {
      var base = baseDeAltura(act), va = s.vivoAltura;
      if (va && va.altura != null && va.delante && !va.inestable) {
        if (act.tipo === 'altura') letrero(linea(base, va.punto, true), medida(k * Math.abs(va.altura)), true);
        else {
          var bp = act.pts.map(function (q) { return q.p; }), tp = bp.map(function (x) { return arriba(x, va.altura); });
          for (var b = 0; b < bp.length; b++) { linea(bp[b], tp[b], true, true); linea(tp[b], tp[(b + 1) % bp.length], true, true); }
          vivo = '≈ ' + volumen(k * k * k * C.volumenPrisma(bp, va.altura));
          letrero(pant(arriba(base, va.altura)), vivo, true);
        }
      }
    } else if (act && destino) {
      var pts = act.pts.map(function (q) { return q.p; }), ult = pts[pts.length - 1];
      if (act.tipo === 'angulo') {
        linea(pts[0], destino, true);
        if (pts.length === 2) { var cv2 = pant(pts[0]); try { letrero(cv2 && { x: cv2.x, y: cv2.y - 30 }, grados(C.angulo(pts[0], pts[1], destino)), true); } catch (e2) { /* mismo punto */ } }
      } else if (act.tipo !== 'altura') {
        letrero(linea(ult, destino, true), medida(k * R.distancia(ult, destino)), true);
        if (act.tipo === 'camino') vivo = 'Total ' + medida(k * (C.largoCamino(pts) + R.distancia(ult, destino)));
        else if ((act.tipo === 'area' || act.tipo === 'volumen') && pts.length >= 2) vivo = '≈ ' + area(k * k * R.superficie(pts.concat([destino])));
      }
    } else if (s.herr === 'ati' && mira && s.distancia != null) {
      letrero({ x: W / 2, y: H / 2 - 40 }, 'a ' + medida(k * s.distancia), true);
    }
    if (!vivo && act && act.tipo === 'camino') vivo = 'Total ' + medida(k * C.largoCamino(act.pts.map(function (q) { return q.p; })));
    if (vivo) ponerTexto(total, vivo);
    ponerOculto(total, !vivo);

    if (s.pegado) {
      var q = pant(s.pegado.q.p);
      if (q) { g.save(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath(); g.arc(q.x, q.y, 14, 0, 7); g.stroke(); g.restore(); }
      if (!s.vibrado && navigator.vibrate) navigator.vibrate(8);
      s.vibrado = true;
    } else {
      s.vibrado = false;
      if (mira && !alto) {
        var aro = R.circulo(mira.p, mira.n, 0.04, 32).map(function (p) { return cam(p); });
        if (aro.every(function (c) { return c.z < -0.05; })) {
          // firme (quieto) se ve completo; moviéndose, más tenue
          g.save(); g.strokeStyle = s.quieto ? '#fff' : 'rgba(255,255,255,.55)'; g.lineWidth = 2.5; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 3; g.beginPath();
          aro.forEach(function (c, i) { var w = R.aPantalla(P, c, W, H); if (i) g.lineTo(w.x, w.y); else g.moveTo(w.x, w.y); });
          g.closePath(); g.stroke(); g.restore();
        }
      }
    }
    // el punto fijo del centro (para la altura, una cruz: se apunta con la vista, no a una superficie)
    g.save(); g.fillStyle = g.strokeStyle = mira || alto ? '#fff' : 'rgba(255,255,255,.5)';
    if (alto) { g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2 - 10, H / 2); g.lineTo(W / 2 + 10, H / 2); g.moveTo(W / 2, H / 2 - 10); g.lineTo(W / 2, H / 2 + 10); g.stroke(); }
    else { g.beginPath(); g.arc(W / 2, H / 2, 4, 0, 7); g.fill(); }
    g.restore();
    if (!s.calibrado) {   // cuánto falta del 8
      g.save(); g.lineWidth = 4; g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(W / 2, H / 2, 26, 0, 7); g.stroke();
      g.strokeStyle = '#fff'; g.beginPath(); g.arc(W / 2, H / 2, 26, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * s.avance); g.stroke();
      g.restore();
    }
    ponerTexto(msg, mensaje(mira, act, alto));
  }
  // cada cuadro (60 por segundo) solo se toca la página si algo cambió: así el teléfono no vuelve a acomodar los textos
  function ponerTexto(el, t) { if (el.textContent !== t) el.textContent = t; }
  function ponerOculto(el, si) { if (el.hidden !== si) el.hidden = si; }

  /** Qué hacer ahora, en una frase (según la herramienta y el paso). */
  function mensaje(mira, act, alto) {
    if (s.perdido) return 'Se perdió la imagen: mueve el teléfono despacio hacia donde estabas.';
    if (alto) {
      var va = s.vivoAltura;
      if (!va || va.altura == null || va.inestable) return 'Aléjate un poco y ve la punta más de frente.';
      if (!va.delante) return 'Apunta hacia arriba, a la punta.';
      return act.tipo === 'altura' ? 'Sube la vista hasta la punta y toca +' : 'Sube la vista hasta la orilla de arriba y toca +';
    }
    if (!s.calibrado) return textoOcho();
    if (!s.listo) return 'Mueve el teléfono despacio unos segundos…';
    if (!mira) return s.visto ? 'Apunta a una superficie.' : 'Apunta al piso o a la pared y mueve el teléfono despacio.';
    if (s.distancia > MAX_M) return 'Muy lejos: acércate a menos de ' + MAX_M + ' m para poner el punto.';
    if (s.angulo != null && s.angulo < ANGULO_MIN) return 'Ves la superficie muy de lado: ponte más enfrente.';
    if (s.distancia > AVISO_M) return 'A más de ' + AVISO_M + ' m mide menos bien: acércate si puedes.';
    var pg = s.pegado, h = s.herr, n = act ? act.pts.length : 0;
    if (pg && pg.extremo === 'cerrar') return 'Toca + para cerrar la figura.';
    if (pg && (pg.extremo === 'fin' || pg.extremo === 'inicio')) return 'Toca + para seguir desde este punto.';
    if (h === 'distancia') return act ? 'Lleva el punto al final y toca +' : (s.trazos.length ? 'Para que salga más exacto, mídelo otra vez: se promedia solo.' : 'Pon el punto en el inicio y toca +');
    if (h === 'area') return !act ? 'Pon el punto en una esquina y toca +' : n < 3 ? 'Lleva el punto a la siguiente esquina y toca +' : 'Siguiente esquina y +, o regresa a la primera para cerrar.';
    if (h === 'volumen') return !act ? 'Primero la base: pon el punto en una esquina y toca +' : n < 3 ? 'Siguiente esquina de la base y toca +' : 'Siguiente esquina, o regresa a la primera para cerrar la base.';
    if (h === 'camino') return !act ? 'Pon el punto en el inicio y toca +' : 'Lleva el punto al siguiente lugar y toca +. Al final toca ✓';
    if (h === 'altura') return 'Pon el punto en el piso, al pie de lo que vas a medir, y toca +';
    if (h === 'angulo') return !act ? 'Pon el punto en la esquina y toca +' : n === 1 ? 'Ahora en un lado, sobre la orilla, y toca +' : 'Ahora en el otro lado y toca +';
    if (h === 'ati') return 'Apunta y toca + para guardar la distancia.';
    return '';
  }
  function redondeado(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  /** Un punto nuevo en la mira (o la copia de un punto al que se pegó). @returns el punto o null */
  function puntoNuevo(pg) {
    if (pg && pg.extremo === 'punto') return { p: { x: pg.q.p.x, y: pg.q.p.y, z: pg.q.p.z }, ancla: null, sigue: pg.q };
    if (s.distancia > MAX_M) { TT.aviso('Muy lejos: acércate a menos de ' + MAX_M + ' m para poner el punto.'); return null; }
    var at = s.alTocar; s.alTocar = null;
    var q = { p: at && Date.now() - at.t < 2000 && at.p ? at.p : s.mira.p, ancla: null };
    if (s.hit && s.hit.createAnchor) s.hit.createAnchor().then(function (a) { q.ancla = a; }, function () {});
    else s.porAnclar.push(q);
    return q;
  }
  /** La mira justo antes de tocar +: mediana de los últimos 8 cuadros. */
  function antesDeTocar() {
    var m = s.muestras.slice(-8).map(function (x) { return x.p; });
    return m.length ? { t: Date.now(), p: R.mediana3(m) } : null;
  }
  function alturaAntesDeTocar() {
    if (!s.alturas.length) return null;
    var a = s.alturas.slice(-8).sort(function (x, y) { return x - y; }), n = a.length;
    return { t: Date.now(), h: n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 };
  }
  function devolver(q) { if (q && q.ancla && q.ancla.delete) q.ancla.delete(); }
  function nuevoTrazo(tipo, q) {
    s.trazos.push({ tipo: tipo, pts: [q], cerrada: false, h: null, d: null, desde: s.camara ? { x: s.camara.x, y: s.camara.y, z: s.camara.z } : null });
    return s.trazos.length - 1;
  }

  function poner() {
    if (!s) return;
    if (necesitaAltura()) { fijarAltura(); return; }
    if (s.perdido || !s.mira) { TT.aviso('Todavía no encuentro la superficie: mueve el teléfono despacio.'); return; }
    var pg = s.pegado, q, h = s.herr, act = activoTr();
    // seguir desde un punto que ya está o cerrar la figura no pone un punto nuevo: no hace falta el 8 corto
    var sinNuevo = pg && pg.extremo !== 'punto';
    if (!s.listo && !(sinNuevo && s.yaCalibro)) {
      TT.aviso(s.calibrado ? 'Espera un momento: el teléfono todavía está reconociendo el lugar.' :
        s.yaCalibro ? 'Primero haz un 8 corto con el teléfono, hasta que se llene el círculo.' :
        'Primero mueve el teléfono haciendo un 8 en el aire, despacio, hasta que se llene el círculo.');
      return;
    }
    if (!act) {
      if (pg && (pg.extremo === 'fin' || pg.extremo === 'inicio')) {   // seguir desde un punto que ya está
        var tr = s.trazos[pg.k];
        if (pg.extremo === 'inicio') tr.pts.reverse();
        s.activo = pg.k; s.historial.push({ tipo: 'seguir', k: pg.k, invertido: pg.extremo === 'inicio' });
      } else {
        q = puntoNuevo(pg); if (!q) return;
        var kn = nuevoTrazo(h, q);
        if (h === 'ati') {
          var cpos = s.camara;
          s.trazos[kn].d = cpos ? R.distancia(cpos, q.p) : s.distancia;
        } else s.activo = kn;
        s.historial.push({ tipo: 'nuevo', k: kn });
      }
    } else if (pg && pg.extremo === 'cerrar') {
      act.cerrada = true; s.historial.push({ tipo: 'cerrar', k: s.activo });
      if (act.tipo !== 'volumen') s.activo = null;   // Volumen sigue: falta la altura
    } else {
      q = puntoNuevo(pg); if (!q) return;
      act.pts.push(q); s.historial.push({ tipo: 'punto', k: s.activo });
      // Distancia: la medida queda fija y ya no sigue al teléfono. Ángulo: con 3 puntos está completo.
      if (act.tipo === 'distancia' || (act.tipo === 'angulo' && act.pts.length === 3)) s.activo = null;
      if (act.tipo === 'altura') s.activo = s.activo;   // (la base: falta la punta)
    }
    if (navigator.vibrate) navigator.vibrate(15);
    botones();
  }
  /** La punta de Altura o el techo de Volumen: lo que se veía justo antes de tocar +. */
  function fijarAltura() {
    var tr = activoTr(), at = s.alTocarAltura, va = s.vivoAltura; s.alTocarAltura = null;
    var h = at && Date.now() - at.t < 2000 ? at.h : va && va.delante && !va.inestable ? va.altura : null;
    if (h == null || s.perdido) { TT.aviso('Apunta a la punta, viéndola de frente.'); return; }
    tr.h = h; s.historial.push({ tipo: 'altura', k: s.activo }); s.activo = null;
    if (navigator.vibrate) navigator.vibrate(15);
    botones();
  }
  function deshacer() {
    if (!s || !s.historial.length) return;
    var h = s.historial.pop(), tr = s.trazos[h.k];
    if (h.tipo === 'nuevo') { devolver(tr.pts[0]); s.trazos.splice(h.k, 1); s.activo = null; }
    else if (h.tipo === 'punto') { devolver(tr.pts.pop()); s.activo = h.k; }
    else if (h.tipo === 'cerrar') { tr.cerrada = false; s.activo = h.k; }
    else if (h.tipo === 'altura' || h.tipo === 'terminar') { tr.h = null; s.activo = h.k; }
    else if (h.tipo === 'seguir') { if (h.invertido) tr.pts.reverse(); s.activo = null; }
    if (tr && s.activo === h.k) s.herr = tr.tipo;   // regresa a la herramienta de lo que se deshizo
    botones();
  }
  /** El botón de la derecha cambia según la herramienta: cerrar la figura o terminar el camino. */
  function botonDerecho() {
    if (!s) return;
    var act = activoTr();
    if (act && act.tipo === 'camino') { if (act.pts.length >= 2) { s.historial.push({ tipo: 'terminar', k: s.activo }); s.activo = null; } botones(); return; }
    if (act && (act.tipo === 'area' || act.tipo === 'volumen') && !act.cerrada && act.pts.length >= 3) {
      act.cerrada = true; s.historial.push({ tipo: 'cerrar', k: s.activo });
      if (act.tipo === 'area') s.activo = null;
      botones(); return;
    }
  }
  function derecho() {
    var act = activoTr();
    if (act && act.tipo === 'camino') return act.pts.length >= 2 ? { ico: 'i-listo', txt: 'Terminar el camino' } : null;
    if (act && (act.tipo === 'area' || act.tipo === 'volumen') && !act.cerrada) return act.pts.length >= 3 ? { ico: 'i-unir', txt: 'Cerrar la figura' } : null;
    return null;
  }
  function botones() {
    var r = s.raiz, d = derecho(), b = r.querySelector('[data-derecha]'), listo = r.querySelector('[data-x]');
    r.querySelector('[data-deshacer]').hidden = !s.historial.length;
    b.hidden = !d;
    if (d) { b.setAttribute('aria-label', d.txt); b.querySelector('use').setAttribute('href', '#' + d.ico); }
    var hay = s.trazos.some(valido);
    listo.querySelector('use').setAttribute('href', hay ? '#i-listo' : '#i-x');
    listo.querySelector('span').textContent = hay ? 'Listo' : 'Salir';
    r.querySelectorAll('[data-herr]').forEach(function (x) { x.setAttribute('aria-selected', String(x.dataset.herr === s.herr)); });
  }

  /** ¿Este trazo ya es una medida? (lo que quedó a medias no sale en los resultados) */
  function valido(tr) {
    var n = tr.pts.length;
    if (tr.tipo === 'altura') return tr.h != null;
    if (tr.tipo === 'angulo') return n === 3;
    if (tr.tipo === 'ati') return Number.isFinite(tr.d);
    if (tr.tipo === 'lejos') return Number.isFinite(tr.h);
    return n >= 2;
  }
  function terminar() {
    if (!s) return;
    var datos = { k: s.k, origen: s.kOrigen, fecha: Date.now(), trazos: s.trazos.filter(valido).map(function (tr) {
      return { tipo: tr.tipo, p: tr.pts.map(function (q) { return q.p; }), cerrada: tr.cerrada, h: tr.h, d: tr.d, desde: tr.desde };
    }) };
    s.raiz.remove(); s = null;
    if (datos.trazos.length) resultados(datos); else abrir();
  }

  // ---------- resultados, como en una libreta ----------
  function ladosDe(p, cerrada) {
    var l = [];
    for (var i = 0; i + 1 < p.length; i++) l.push(R.distancia(p[i], p[i + 1]));
    if (cerrada) l.push(R.distancia(p[p.length - 1], p[0]));
    return l;
  }
  function suma(l) { return l.reduce(function (x, y) { return x + y; }, 0); }
  function et(j, n) { return (j + 1) + '–' + (j + 2 > n ? 1 : j + 2); }
  function textoEscuadra(a) {
    var e = C.escuadra(a);
    return e.aEscuadra ? '✓ a escuadra' : TT.num(Math.abs(e.diferencia), 1) + '° ' + (e.diferencia > 0 ? 'más' : 'menos') + ' de 90°';
  }

  /**
   * Arma lo que se muestra, se copia y va en la imagen: [{titulo, principal, lineas, dibujo, volumen?}] y las medidas
   * que sirven para corregir con algo conocido (segs).
   */
  function construir(d) {
    var k = d.k || 1, items = [], segs = [], cuenta = {}, T = d.trazos;
    function titulo(t) { cuenta[t] = (cuenta[t] || 0) + 1; return t + ' ' + cuenta[t]; }
    // distancias sueltas: juntas, con las que se midieron varias veces ya promediadas
    var sueltas = [], rep = repeticiones(T.map(function (tr) { return { tipo: tr.tipo, cerrada: tr.cerrada, pts: tr.p }; }));
    T.forEach(function (tr, i) {
      if (tr.tipo !== 'distancia' || tr.cerrada || tr.p.length !== 2 || rep[i] != null) return;
      var grupo = [i].concat(Object.keys(rep).filter(function (j) { return rep[j] === i; }).map(Number));
      var l = grupo.map(function (j) { return R.distancia(T[j].p[0], T[j].p[1]); }), r = C.resumen(l);
      var nom = 'Distancia ' + (sueltas.length + 1);
      segs.push({ nombre: nom, crudo: r.promedio });
      sueltas.push({ valor: medida(k * r.promedio), nota: r.n > 1 ? 'promedio de ' + r.n + ', variaron ' + TT.num(k * r.rango * 100, 1) + ' cm' : '' });
    });
    if (sueltas.length === 1) segs.forEach(function (g) { if (g.nombre === 'Distancia 1') g.nombre = 'Distancia'; });
    if (sueltas.length === 1) items.push({ titulo: 'Distancia', principal: sueltas[0].valor, lineas: sueltas[0].nota ? [sueltas[0].nota.charAt(0).toUpperCase() + sueltas[0].nota.slice(1)] : [], dibujo: null });
    else if (sueltas.length) items.push({ titulo: 'Distancias', principal: '', dibujo: null, lineas: sueltas.map(function (x, j) {
      return (j + 1) + ': ' + x.valor + (x.nota ? ' (' + x.nota + ')' : '');
    }) });
    T.forEach(function (tr) {
      var p = tr.p || [], n = p.length, lados, q2, nom;
      if (tr.tipo === 'distancia' && !tr.cerrada && n === 2) return;
      if (tr.tipo === 'distancia' || tr.tipo === 'area' || tr.tipo === 'camino' || tr.tipo === 'volumen') {
        var cerrada = tr.cerrada && n >= 3;
        lados = ladosDe(p, cerrada); q2 = C.plano2D(p, tr.desde).puntos;
        nom = titulo(tr.tipo === 'camino' ? 'Camino' : tr.tipo === 'volumen' && cerrada ? 'Volumen' : cerrada ? 'Figura' : 'Medida');
        lados.forEach(function (l, j) { segs.push({ nombre: nom + ' · ' + et(j, n), crudo: l }); });
        // los lados van en el dibujo; en el texto que se copia, uno por renglón
        var it = { titulo: nom, lineas: [], copia: lados.map(function (l, j) { return et(j, n) + ': ' + medida(k * l); }), dibujo: { tipo: 'figura', puntos: q2, cerrada: cerrada,
          lados: lados.map(function (l) { return medida(k * l); }) } };
        if (cerrada) {
          var sup = k * k * R.superficie(p), es = [];
          try { es = C.angulosInteriores(q2); } catch (e) { /* esquinas en línea: sin ángulos */ }
          if (es.length) {   // en el dibujo: la escuadra donde está a 90° (también la esquina que entra, de 270°) y el ángulo donde no
            var fuera = [];
            it.dibujo.esquinas = es.map(function (a, j) {
              var ok = C.escuadra(a > 180 ? 360 - a : a).aEscuadra;
              if (!ok) fuera.push((j + 1) + ': ' + grados(a));
              return ok ? { escuadra: true } : { texto: grados(a) };
            });
            it.lineas.push(fuera.length ? 'No están a escuadra: ' + fuera.join(' · ') : '✓ Todas las esquinas a escuadra');
          }
          if (tr.tipo === 'volumen') {
            it.volumen = { base: sup, h: tr.h, k: k, i: T.indexOf(tr) };
            it.principal = tr.h != null ? '≈ ' + volumen(k * k * k * C.volumenPrisma(p, tr.h)) : '≈ ' + area(sup) + ' de base';
            it.lineas.unshift('Base ≈ ' + area(sup) + (tr.h != null ? ' · altura ' + medida(k * Math.abs(tr.h)) : ''));
            if (tr.h != null) segs.push({ nombre: nom + ' · altura', crudo: Math.abs(tr.h) });
          } else it.principal = '≈ ' + area(sup);
          it.lineas.unshift('Perímetro ' + medida(k * suma(lados)));
        } else it.principal = (tr.tipo === 'camino' ? 'Total ' : 'Largo ') + medida(k * suma(lados));
        items.push(it);
      } else if (tr.tipo === 'altura') {
        nom = titulo('Altura'); segs.push({ nombre: nom, crudo: Math.abs(tr.h) });
        items.push({ titulo: nom, principal: medida(k * Math.abs(tr.h)), lineas: [], dibujo: null });
      } else if (tr.tipo === 'angulo') {
        var ang = C.angulo(p[0], p[1], p[2]);
        nom = titulo('Ángulo');
        items.push({ titulo: nom, principal: grados(ang), lineas: [textoEscuadra(ang)], dibujo: { tipo: 'angulo', puntos: C.plano2D(p, tr.desde).puntos, angulo: grados(ang) } });
      } else if (tr.tipo === 'ati') {
        nom = titulo('Qué tan lejos'); segs.push({ nombre: nom, crudo: tr.d });
        items.push({ titulo: nom, principal: 'a ' + medida(k * tr.d), lineas: [], dibujo: null });
      } else if (tr.tipo === 'lejos') {   // de js/ui/altura-lejos.js: sin realidad aumentada, no se corrige
        nom = titulo('Altura de lejos');
        items.push({ titulo: nom, principal: medida(tr.h), lineas: [(tr.metodo === 'telefono' ? 'Distancia calculada: ' : 'A ') + medida(tr.d) + ' de la base' +
          (tr.metodo === 'telefono' ? ' (teléfono a ' + medida(tr.alto) + ' del piso)' : '')], dibujo: null, lejos: true });
      }
    });
    // con una sola de su tipo, sin número ("Figura" y no "Figura 1")
    Object.keys(cuenta).forEach(function (t) {
      if (cuenta[t] !== 1) return;
      var viejo = t + ' 1';
      items.forEach(function (it) { if (it.titulo === viejo) it.titulo = t; });
      segs.forEach(function (g) { if (g.nombre.indexOf(viejo) === 0) g.nombre = t + g.nombre.slice(viejo.length); });
    });
    return { items: items, segs: segs };
  }

  /** d = {trazos, k, origen: 'aprendida'|'conocida'|null, conocida, fecha}; las medidas guardadas van sin corregir. */
  function resultados(d, guardadaEn) {
    var k = d.k || 1, x = construir(d);
    var html = x.items.map(function (it, i) {
      return '<section class="rg-res">' + (it.titulo ? '<h3>' + TT.esc(it.titulo) + '</h3>' : '') +
        (it.principal ? '<div class="resultado" translate="no"><b>' + TT.esc(it.principal) + '</b></div>' : '') +
        (it.dibujo ? '<div class="rg-croquis" translate="no">' + CQ.svg(it.dibujo) + '</div>' : '') +
        (it.lineas.length ? '<ul class="lista" translate="no">' + it.lineas.map(function (l) { return '<li>' + TT.esc(l) + '</li>'; }).join('') + '</ul>' : '') +
        (it.volumen ? '<div class="fila" style="margin-top:6px"><label class="campo crece" style="margin:0">Altura o espesor (m)<input inputmode="decimal" data-vol="' + i + '" placeholder="' +
          (it.volumen.h != null ? TT.num(k * Math.abs(it.volumen.h), 2) : 'por ejemplo 0.10') + '"></label></div>' : '') +
        '</section>';
    }).join('');
    var conLargos = x.segs.length > 0 && d.trazos.some(function (t) { return t.tipo !== 'lejos'; });
    var nota = k === 1 ? '' : '<p class="discreto" translate="no">Corregido ×' + TT.num(k, 3) + ' ' +
      (d.origen === 'aprendida' ? 'con lo que tu teléfono aprendió de tus medidas conocidas.' : 'con ' + TT.esc(d.conocida || 'una medida conocida') + '.') +
      ' <button class="btn chico" id="rg-sin">Ver sin corregir</button></p>';
    var v = TT.ventana(TT.cabecera('Lo que mediste') + html + nota +
      '<p class="nota">' + (x.items.every(function (it) { return it.lejos; }) ? 'Error de unos decímetros: depende de qué tan quieto apuntes. ' :
        x.items.some(function (it) { return it.lejos; }) ? '' : 'Error de unos centímetros. ') + TT.esc(TT.AVISO_APROX) + '</p>' +
      (conLargos ? '<div class="fila" style="margin-top:8px"><button class="btn chico" id="rg-conocida">Corregir con algo que sé cuánto mide</button></div>' : '') +
      '<div class="acciones"><button class="btn" id="rg-copiar">Copiar</button><button class="btn" id="rg-compartir"><svg class="ico ch"><use href="#i-compartir"/></svg>Compartir</button>' +
      (guardadaEn == null ? '<button class="btn" id="rg-guardar"><svg class="ico ch"><use href="#i-guardar"/></svg>Guardar</button>' : '') + '</div>' +
      '<div class="acciones"><button class="btn principal ancho" id="rg-otra">Medir otra cosa</button></div>');
    v.querySelector('#rg-otra').onclick = function () { TT.cerrarVentana(); abrir(); };
    v.querySelector('#rg-copiar').onclick = function () {
      var t = textoCopiar(x.items, d);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TT.aviso('Copiado.'); }, function () { TT.aviso('No se pudo copiar.'); });
    };
    v.querySelector('#rg-compartir').onclick = function () { compartirImagen(x.items, d); };
    var gb = v.querySelector('#rg-guardar');
    if (gb) gb.onclick = function () {
      var l = guardadas(); l.unshift(d);
      if (TT.guardar(CLAVE_GUARDADAS, l.slice(0, 100))) { avisarTrabajos(); resultados(d, 0); TT.aviso('Guardado en Tus trabajos.'); }   // lo que cambie después, se guarda ahí mismo
    };
    if (k !== 1) v.querySelector('#rg-sin').onclick = function () { resultados(Object.assign({}, d, { k: 1, origen: null }), guardadaEn); };
    var kc = v.querySelector('#rg-conocida'); if (kc) kc.onclick = function () { ventanaConocida(d, x.segs, guardadaEn); };
    v.querySelectorAll('[data-vol]').forEach(function (inp) {
      inp.onchange = function () {
        var it = x.items[+inp.dataset.vol], h = numero(inp.value);
        if (!(h > 0)) { TT.aviso('Escribe la altura en metros, por ejemplo 0.10 para 10 cm.'); return; }
        var n = JSON.parse(JSON.stringify(d)); n.trazos[it.volumen.i].h = h / k;   // se guarda sin corregir, como las demás
        if (guardadaEn != null) { var l = guardadas(); l[guardadaEn] = n; TT.guardar(CLAVE_GUARDADAS, l); avisarTrabajos(); }
        resultados(n, guardadaEn);
      };
    });
  }
  function textoCopiar(items, d) {
    var l = [];
    items.forEach(function (it) {
      l.push((it.titulo ? it.titulo + ': ' : '') + (it.principal || ''));
      it.lineas.concat(it.copia || []).forEach(function (x) { l.push('  ' + x); });
    });
    if ((d.k || 1) !== 1) l.push('(corregido ×' + TT.num(d.k, 3) + ')');
    l.push('Medido con la cámara, aproximado.');
    return l.join('\n');
  }
  /** Una imagen con todo (para WhatsApp): cada medida con su croquis y sus números. */
  function compartirImagen(items, d) {
    var W = 720, esc = 2, cargas = items.map(function (it) {
      if (!it.dibujo) return Promise.resolve(null);
      return new Promise(function (ok) {
        var img = new Image();
        img.onload = function () { ok(img); }; img.onerror = function () { ok(null); };
        // el mismo dibujo (las letras del mismo tamaño), pintado al doble para que se vea nítido
        var svg = CQ.svg(it.dibujo).replace('width="320" height="210"', 'width="' + 320 * esc + '" height="' + 210 * esc + '"');
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
    Promise.all(cargas).then(function (imgs) {
      // dos pasadas: la primera solo mide cuánto ocupa (sin pintar), la segunda pinta
      function hoja(g, pinta) {
        var y = 44, LETRA = ' "IBM Plex Sans", system-ui, sans-serif';
        function texto(t, x, yy, fuente, color) { if (pinta) { g.font = fuente + LETRA; g.fillStyle = color; g.fillText(t, x, yy); } }
        texto('Lo que medí con la cámara', 20, y, '600 26px', '#1F242B');
        texto(TT.fechaHora(d.fecha), 20, y + 26, '16px', '#6A6357'); y += 80;
        items.forEach(function (it, i) {
          if (pinta) { g.fillStyle = '#E2D9CB'; g.fillRect(20, y - 30, W - 40, 1); }
          if (it.titulo) { texto(it.titulo, 20, y, '600 18px', '#6A6357'); y += 32; }
          if (it.principal) { texto(it.principal, 20, y + 4, '600 26px', '#0E2747'); y += 36; }
          if (imgs[i]) { var h = 210 * (W - 40) / 320; if (pinta) g.drawImage(imgs[i], 20, y - 10, W - 40, h); y += h + 6; }
          it.lineas.forEach(function (x) { texto(x, 20, y, '17px', '#1F242B'); y += 26; });
          y += 44;
        });
        texto('Aproximado, medido con la cámara del teléfono.', 20, y, '14px', '#6A6357');
        return y + 24;
      }
      var cv = document.createElement('canvas'); cv.width = W; cv.height = Math.ceil(hoja(null, false));
      var g = cv.getContext('2d');
      g.fillStyle = '#FBF8F3'; g.fillRect(0, 0, W, cv.height);
      hoja(g, true);
      cv.toBlob(function (b) { if (b) TT.compartirArchivo(TT.nombreArchivo('medidas', 'png'), b, 'image/png'); else TT.aviso('No se pudo hacer la imagen.'); }, 'image/png');
    });
  }
  /** Corregir con algo de medida conocida: factor = real / medido; se guarda para que el teléfono aprenda. */
  function ventanaConocida(d, segs, guardadaEn) {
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
    v.querySelector('#rg-volver').onclick = function () { resultados(d, guardadaEn); };
    v.querySelector('#rg-aplicar').onclick = function () {
      var g = segs[+sel.value], real = numero(v.querySelector('#rg-real').value) * (u.value === 'cm' ? 0.01 : 1), kn;
      try { kn = R.escala(g.crudo, real); } catch (e) { err.textContent = e.message; err.hidden = false; return; }
      var antes = aprendida();
      if (g.crudo >= LARGO_MIN_ESCALA) TT.guardar(CLAVE_ESCALAS, escalas().concat([{ k: kn, largo: g.crudo, fecha: Date.now() }]).slice(-20));
      var n = Object.assign({}, d, { k: kn, origen: 'conocida', conocida: g.nombre + ' = ' + medida(real) });
      if (guardadaEn != null) { var l = guardadas(); l[guardadaEn] = n; TT.guardar(CLAVE_GUARDADAS, l); avisarTrabajos(); }
      resultados(n, guardadaEn);
      if (!antes && aprendida()) TT.aviso('Ya van varias correcciones parecidas: desde ahora tu teléfono corrige solo.', 6000);
      else if (g.crudo < LARGO_MIN_ESCALA) TT.aviso('Corregido. Para que tu teléfono aprenda, usa algo de 30 cm o más.', 5000);
    };
  }

  // ---------- guardadas (también salen en Tus trabajos) ----------
  /** Para la lista de Tus trabajos: {titulo, detalle}. */
  function resumenGuardada(d) {
    var x = construir(d), it = x.items[0] || { principal: '' }, n = d.trazos.length;
    return { titulo: (it.principal || it.titulo || 'Medidas').replace(/^≈ /, '≈ '), detalle: (n === 1 ? (it.titulo || 'Medida') : n + ' medidas') + ' · ' + TT.fechaHora(d.fecha) };
  }
  function avisarTrabajos() { document.dispatchEvent(new CustomEvent('tt:trabajos')); }
  function verGuardada(i) { var d = guardadas()[i]; if (d) resultados(d, i); }
  function verGuardadas() {
    var l = guardadas();
    var c = TT.ventana(TT.cabecera('Medidas guardadas') + '<ul class="lista">' + l.map(function (d, i) {
      var r = resumenGuardada(d);
      return '<li><span class="crece"><b class="num" translate="no">' + TT.esc(r.titulo) + '</b><br><small>' + TT.esc(r.detalle) + '</small></span>' +
        '<button class="btn chico" data-abrir="' + i + '">Abrir</button><button class="btn chico" data-quitar="' + i + '" aria-label="Borrar">✕</button></li>';
    }).join('') + '</ul><div class="acciones"><button class="btn ancho" id="rg-volver">Volver</button></div>');
    c.querySelectorAll('[data-abrir]').forEach(function (b) { b.onclick = function () { verGuardada(+b.dataset.abrir); }; });
    c.querySelectorAll('[data-quitar]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('¿Borrar estas medidas?')) return;
        var x = guardadas(); x.splice(+b.dataset.quitar, 1); TT.guardar(CLAVE_GUARDADAS, x); avisarTrabajos();
        if (x.length) verGuardadas(); else abrir();
      };
    });
    c.querySelector('#rg-volver').onclick = abrir;
  }

  window.Regla = { abrir: abrir, resultados: resultados, verGuardada: verGuardada, resumenGuardada: resumenGuardada, CLAVE_GUARDADAS: CLAVE_GUARDADAS,
    _soportado: soportado, _construir: construir };
})();
