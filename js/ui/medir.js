/*
 * TopoTerreno · Medir
 *  - Esquina por esquina: párate en cada esquina y toca "Tomar punto" (promedia unos segundos). Con 3 o más, "Unir
 *    puntos" cierra la figura sin lados cruzados. Si con esos puntos no sale una figura, quedan las líneas abiertas
 *    (punteadas) con sus distancias y el botón "Armar figura" para escoger el orden tocando los puntos.
 *  - Caminando: la app guarda un punto cada 3 m que avanzas (cada metro con RTK) mientras rodeas el terreno, y con
 *    "Tomar punto aquí" pones uno cuando quieras (por ejemplo en cada esquina) sin dejar de caminar.
 *  - Con cinta: lados y diagonales desde el punto 1 (Herón, js/cogo/cinta.js). Con 4 lados la diagonal es opcional:
 *    sin ella se supone la esquina 2 a escuadra (cuadrado o rectángulo).
 * Al terminar, arriba sale el plano de los puntos (sin la posición del GPS) y "Continuar" deja seguir midiendo.
 * Con el GPS del teléfono todo es aproximado (3 a 5 m por esquina) y se dice cuánto puede variar la superficie.
 * Para afinar el GPS del teléfono (js/cogo/gps.js), todo dentro de la misma opción:
 *  - antes de medir espera a que el GPS se estabilice (~1 min, como los equipos);
 *  - cada punto se promedia sin saltos y pesado por su precisión (TT.pos.tomar);
 *  - "Terminar en la esquina 1": al terminar se mide otra vez la esquina 1 y lo que el GPS se movió mientras medías se
 *    reparte según la hora de cada esquina; Caminando hace lo mismo si terminas en el inicio;
 *  - "Dar otra vuelta": se mide cada esquina otra vez (con su cierre), se promedian y se dice cuánto difieren.
 * Con un receptor RTK (Pro) los mismos botones dan centímetros. Exportar CSV es gratis; KML y DXF son Pro.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno;
  var CLAVE = 'topoterreno-medir-actual', CLAVE_REG = 'topoterreno-mediciones', CLAVE_TIEMPO = 'topoterreno-tiempo-punto';
  // Tiempo que se queda quieto en cada punto promediando el GPS. Gratis: estos; Pro: cualquiera ("Otro").
  // Con el teléfono, 5 lecturas seguidas traen casi el mismo error: el promedio mejora de verdad de 30 s a 1–2 min.
  var TIEMPOS = [5, 10, 15, 30, 60];
  function tiempo() {
    var t = TT.leer(CLAVE_TIEMPO, 5);
    if (!Number.isFinite(t) || t < 1) t = 5;
    if (TIEMPOS.indexOf(t) < 0 && !(window.Pro && Pro.activo())) t = 5;   // sin Pro vuelve a los de la lista
    return t;
  }
  function textoTiempo(t) { return t < 60 ? t + ' s' : t % 60 ? Math.floor(t / 60) + ' min ' + (t % 60) + ' s' : (t / 60) + ' min'; }
  function selectorTiempo() {
    var t = tiempo(), otro = TIEMPOS.indexOf(t) < 0;
    return '<div style="margin-top:10px"><div class="fila" style="justify-content:space-between"><small class="discreto">Tiempo en cada punto</small>' +
      '<small class="discreto">Más tiempo, más preciso</small></div>' +
      '<div class="pestanas" role="tablist" style="margin-top:4px">' + TIEMPOS.map(function (k) {
        return '<button role="tab" data-tiempo="' + k + '" aria-selected="' + (k === t) + '" translate="no">' + textoTiempo(k) + '</button>';
      }).join('') + '<button role="tab" data-tiempo="otro" aria-selected="' + otro + '">' + (otro ? '<span translate="no">' + textoTiempo(t) + '</span>' : 'Otro' + Pro.etiqueta()) + '</button></div></div>';
  }
  var m = nueva('esquinas');
  var caminar = null;

  function nueva(tipo) {
    return { tipo: tipo, puntos: [], zona: null, orden: null, cerrada: false, abierta: false, armando: null,
      cinta: { n: 4, lados: [], diag: [], comp: '' }, marco: null, cierre: null, vuelta2: null, vueltas: null };
  }
  function conTelefono() { var p = TT.pos.ultimo; return !p || p.calidad === 'telefono'; }
  function guardarActual() { TT.guardar(CLAVE, m); }

  // ---------- croquis ----------
  function pintar() {
    var c = TT.croquis;
    c.zona = m.tipo === 'cinta' ? null : m.zona;
    c.sinYo = m.tipo === 'cinta' || m.cerrada;   // al terminar: el plano de los puntos, sin el GPS encima
    c.capas.medicion = m.puntos.length ? { puntos: m.puntos, orden: m.orden, cerrada: m.cerrada, abierta: m.abierta } : null;
    c.redibujar();
  }

  // ---------- hoja ----------
  function pestanas() {
    return '<div class="pestanas" role="tablist">' +
      [['esquinas', 'Esquinas'], ['caminando', 'Caminando'], ['cinta', 'Con cinta']].map(function (p) {
        return '<button role="tab" data-tipo="' + p[0] + '" aria-selected="' + (m.tipo === p[0]) + '">' + p[1] + '</button>';
      }).join('') + '</div>';
  }
  function puntosEnOrden() { return (m.orden || m.puntos.map(function (_, i) { return i; })).map(function (i) { return m.puntos[i]; }); }
  function libreta(abierta) {
    var pts = puntosEnOrden(), n = pts.length, filas = [], lados = m.cerrada ? n : n - 1;
    for (var i = 0; i < lados; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      filas.push('<li><span class="crece">' + TT.esc(a.nombre) + ' → ' + TT.esc(b.nombre) + '</span><span class="num">' + TT.metros(T.distancia(a, b)) + '</span></li>');
    }
    if (!filas.length) return '';
    var lista = '<ul class="lista">' + filas.join('') + '</ul>';
    return abierta ? lista : '<details class="lados"><summary>Lados (' + filas.length + ')</summary>' + lista + '</details>';
  }
  function sigmaMax() { return m.puntos.reduce(function (s, p) { return Math.max(s, p.sigma || 0); }, 0); }

  /**
   * Qué quiere decir el resultado, en palabras: cuánto se movió el GPS mientras medías (cierre) y si las dos vueltas
   * coinciden. Cortes: hasta 2 m bien, hasta 5 m regular, más de 5 m mejor repetir (a afinar con mediciones de campo).
   */
  var BIEN_M = 2, REGULAR_M = 5;
  function veredicto() {
    var html = '', inicio = m.tipo === 'caminando' ? 'en el punto de inicio' : 'en la esquina 1';
    if (m.cierre) {
      var d = m.cierre.distancia, mov = TT.metros(d), min = TT.num(Math.max(1, m.cierre.minutos), 0) + ' min';
      html += d <= BIEN_M ? '<p class="discreto" translate="no">✓ Salió bien: el GPS solo se movió ' + mov + ' mientras medías (' + min + '). Ya está corregido.</p>' :
        d <= REGULAR_M ? '<p class="discreto" translate="no">Salió regular: el GPS se movió ' + mov + ' mientras medías (' + min + '). Ya está corregido' +
          (m.tipo === 'esquinas' && !m.vueltas ? '; si quieres más precisión, da otra vuelta.' : '.') + '</p>' :
        '<div class="aviso" translate="no">Mejor repítelo: el GPS se movió ' + mov + ' mientras medías. Se corrigió, pero con tanto movimiento puede quedar mal.</div>';
    } else if (m.puntos.length && m.puntos.every(function (p) { return p.calidad === 'telefono'; })) {
      html += '<p class="discreto">No se revisó si el GPS se movió. Para saberlo, la próxima vez termina ' + inicio + '.</p>';
    }
    if (m.vueltas) {
      var v = m.vueltas, x = TT.metros(v.maxima), esq = TT.esc(v.peor);
      html += v.maxima <= BIEN_M ? '<p class="discreto" translate="no">✓ Las dos vueltas coinciden (la esquina que más difiere, ' + x + '). Se usó el promedio.</p>' :
        v.maxima <= REGULAR_M ? '<p class="discreto" translate="no">Las dos vueltas coinciden más o menos: la esquina ' + esq + ' difiere ' + x + '. Se usó el promedio.</p>' :
        '<div class="aviso" translate="no">La esquina ' + esq + ' no coincide entre las dos vueltas (' + x + '): ahí falló el GPS. Se usó el promedio, pero esa esquina puede estar movida.</div>';
    }
    return html;
  }

  function resultado() {
    var pts = puntosEnOrden(), area = T.superficie(pts), per = T.perimetro(pts);
    var esGps = m.tipo !== 'cinta', html = '<div class="resultado" translate="no">' + TT.htmlSuperficie(area, esGps && sigmaMax() > 0.1) +
      '<small>Perímetro ' + TT.metros(per) + '</small></div>';
    if (esGps) {
      var s = sigmaMax(), ev = COGO.precision.evaluar(area, pts, s);
      var conRtk = m.puntos.every(function (p) { return p.calidad === 'rtk-fijo'; });
      html += '<p class="discreto" translate="no">Puede variar entre ' + TT.miles(ev.minimo, 1) + ' y ' + TT.miles(ev.maximo, 1) + ' m² ' +
        (conRtk ? '(receptor RTK).' : '(GPS ±' + TT.num(s * 2.45, 0) + ' m por esquina).') + '</p>';
      if (ev.nivel === 'chico') html += '<div class="aviso">El terreno es chico para el error del GPS del teléfono. Para medirlo mejor usa la cinta o un receptor RTK.</div>';
    }
    if (esGps) html += veredicto();
    if (m.tipo === 'cinta' && m.cintaNota) html += '<div class="aviso">' + TT.esc(m.cintaNota) + '</div>';
    if (m.cintaComp) html += '<p class="discreto" translate="no">Comprobación ' + TT.esc(m.cintaComp.texto) + '</p>';
    return html;
  }

  /** Mientras el GPS del teléfono se estabiliza (como los equipos de topografía). */
  function preparando() {
    var est = TT.pos.estado();
    return '<p class="discreto" id="m-prep"' + (est.listo ? ' hidden' : '') + '>Como los equipos de topografía, el GPS necesita alrededor de un minuto ' +
      'para estabilizarse antes de medir. Con internet se prepara más rápido.</p>';
  }
  function textoPreparando(est) {
    return est.motivo === 'sin-senal' ? 'Buscando GPS…' : est.motivo === 'mejorando' ? 'El GPS sigue mejorando…' : 'Preparando GPS… ' + est.faltan + ' s';
  }
  var estabaListo = null, relojEspera = null;
  var RADIO = 52, LARGO = 2 * Math.PI * RADIO;
  /** ¿Hay que esperar al GPS? Solo midiendo con el GPS del teléfono, antes de terminar (para ver resultados no se espera). */
  function hayQueEsperar(est) {
    return TT.modoActual === 'medir' && m.tipo !== 'cinta' && !m.cerrada && !m.abierta && !m.armando && !caminar && !tomando && !est.listo;
  }
  /** Pantalla difuminada con un círculo que se va acabando mientras el GPS se estabiliza. Solo deja salir (Medir ←). */
  function capaEspera(est) {
    var mapa = TT.$('#p-mapa'), capa = TT.$('#espera-gps');
    if (!hayQueEsperar(est)) {
      if (capa) capa.remove();
      if (mapa) mapa.classList.remove('esperando');
      if (relojEspera) { clearInterval(relojEspera); relojEspera = null; }
      return;
    }
    if (!capa) {
      capa = document.createElement('div'); capa.id = 'espera-gps'; capa.className = 'espera-gps';
      capa.setAttribute('role', 'status');
      capa.innerHTML = '<div class="tarjeta"><svg viewBox="0 0 132 132" aria-hidden="true"><circle class="fondo" cx="66" cy="66" r="' + RADIO + '"/>' +
        '<circle class="avance" cx="66" cy="66" r="' + RADIO + '" stroke-dasharray="' + LARGO + '" stroke-dashoffset="0"/>' +
        '<text class="seg" x="66" y="72" text-anchor="middle" translate="no">60</text><text class="uni" x="66" y="92" text-anchor="middle">segundos</text></svg>' +
        '<h2>Preparando el GPS</h2><p class="txt"></p><p>Como los equipos de topografía, el GPS necesita alrededor de un minuto para estabilizarse. Con internet se prepara más rápido.</p></div>';
      // nada de la medición se puede tocar mientras tanto
      ['pointerdown', 'click', 'touchstart', 'wheel'].forEach(function (t) { capa.addEventListener(t, function (ev) { ev.stopPropagation(); if (t !== 'touchstart') ev.preventDefault(); }, { passive: false }); });
      mapa.appendChild(capa); mapa.classList.add('esperando');
    }
    if (!relojEspera) relojEspera = setInterval(function () { capaEspera(TT.pos.estado()); }, 250);
    var falta = est.motivo === 'esperando' ? 1 - est.progreso : est.motivo === 'mejorando' ? 0.15 : 1;
    capa.style.setProperty('--falta', Math.max(0.1, falta).toFixed(3));
    capa.querySelector('.avance').setAttribute('stroke-dashoffset', String(LARGO * (1 - Math.max(0, Math.min(1, falta)))));
    capa.querySelector('.seg').textContent = est.motivo === 'esperando' ? String(est.faltan) : est.motivo === 'mejorando' ? '…' : '—';
    capa.querySelector('.uni').textContent = est.motivo === 'esperando' ? 'segundos' : '';
    capa.querySelector('.txt').textContent = est.motivo === 'sin-senal' ? 'Buscando señal del GPS… Sal a donde se vea el cielo.' :
      est.motivo === 'mejorando' ? 'Ya casi: el GPS sigue mejorando.' : 'No hace falta quedarse quieto: ve caminando a la primera esquina, donde se vea el cielo.';
  }
  /** Habilita "Tomar punto", "Terminar en la esquina 1" y "Empezar" cuando el GPS ya se estabilizó. */
  function actualizarPreparando() {
    if (tomando) return;
    var est = TT.pos.estado();
    capaEspera(est);
    var botones = ['#m-tomar', '#m-cierre', '#m-empezar'].map(function (q) { return TT.$(q); }).filter(Boolean);
    if (!botones.length) return;
    botones.forEach(function (b) {
      b.disabled = !est.listo;
      var sp = b.querySelector('span'), destino = sp || b;
      if (!b.dataset.texto) b.dataset.texto = destino.textContent;
      destino.textContent = est.listo ? b.dataset.texto : textoPreparando(est);
    });
    var pr = TT.$('#m-prep'); if (pr) pr.hidden = est.listo;
    if (est.listo && estabaListo === false && navigator.vibrate) navigator.vibrate(30);
    estabaListo = est.listo;
  }
  document.addEventListener('tt:posicion', actualizarPreparando);

  function render() {
    var h = pestanas();
    if (m.tipo === 'cinta') h += hojaCinta();
    else {
      var n = m.puntos.length;
      if (m.armando) {
        h += '<h2 style="margin-top:10px">Armar figura</h2><p class="sub">Toca los puntos en el orden en que van alrededor del terreno.</p>' +
          '<p class="num" translate="no">' + (m.armando.length ? m.armando.map(function (i) { return m.puntos[i].nombre; }).join(' → ') : '—') + '</p>' +
          '<div class="acciones"><button class="btn" id="m-cancelar">Cancelar</button></div>';
      } else if (m.cerrada) {
        h += '<h2 style="margin-top:10px">Superficie</h2>' + resultado() + libreta() +
          (m.tipo === 'esquinas' && m.cierre && !m.vueltas ? '<div class="acciones"><button class="btn ancho" id="m-vuelta">Dar otra vuelta (más preciso)</button></div>' +
            '<small class="discreto explica">Mide cada esquina otra vez: si alguna salió mal, se nota y se corrige.</small>' : '') +
          '<div class="acciones"><button class="btn principal ancho" id="m-continuar"><svg class="ico ch"><use href="#i-mas"/></svg>Continuar midiendo</button></div>' +
          '<div class="acciones"><button class="btn" id="m-exportar"><svg class="ico ch"><use href="#i-compartir"/></svg>Exportar</button>' +
          '<button class="btn" id="m-guardar"><svg class="ico ch"><use href="#i-guardar"/></svg>Guardar</button>' +
          '<button class="btn" id="m-nueva">Nueva</button></div>';
      } else if (m.abierta) {
        h += '<h2 style="margin-top:10px">' + n + ' puntos</h2><p class="sub">Distancias de uno a otro.</p>' + libreta(true) +
          '<div class="acciones"><button class="btn" id="m-armar"><svg class="ico ch"><use href="#i-unir"/></svg>Armar figura</button>' +
          '<button class="btn principal" id="m-seguir">Seguir midiendo</button></div>';
      } else if (m.tipo === 'caminando') {
        var cada = pasoCaminata();
        h += '<div class="fila" style="margin-top:10px;justify-content:space-between"><h2>' + (caminar ? 'Caminando… ' + n + (n === 1 ? ' punto' : ' puntos') : 'Rodea el terreno caminando') + '</h2>' +
          (n >= 3 ? '<span class="num" style="color:var(--res-strong);font-weight:600" translate="no">≈ ' + TT.miles(T.superficie(m.puntos), 1) + ' m²</span>' : '') + '</div>' +
          '<p class="sub">' + (caminar ? 'Se guarda un punto cada ' + cada + ' que avanzas' + (n ? ' (<span id="m-falta" translate="no">' + faltaTexto() + '</span>)' : '') +
            '. En cada esquina toca Tomar punto aquí. Al volver al inicio toca Terminar.' :
            'Párate en una esquina y toca Empezar. Se guarda un punto cada ' + cada + ' que avanzas, y puedes tomar uno cuando quieras.') + '</p>' +
          (caminar ? '' : preparando()) +
          '<div class="acciones">' + (caminar ? '<button class="btn" id="m-foto"><svg class="ico ch"><use href="#i-camara"/></svg>Foto</button><button class="btn" id="m-aqui"><svg class="ico ch"><use href="#i-mas"/></svg>Tomar punto aquí</button><button class="btn principal" id="m-terminar">Terminar</button>' :
            (n ? '<button class="btn" id="m-borrar">Borrar</button>' : '') + '<button class="btn principal" id="m-empezar">Empezar</button>') + '</div>';
      } else if (m.vuelta2) {
        var k = m.vuelta2.puntos.length + 1;
        h += '<h2 style="margin-top:10px">Segunda vuelta</h2>' +
          '<p class="sub">' + (k <= n ? 'Ve a la esquina <b>' + k + '</b> y toca Tomar punto (' + (k - 1) + ' de ' + n + ').' :
            'Regresa a la esquina 1 y toca Terminar en la esquina 1.') + '</p>' + preparando() + selectorTiempo() +
          '<div class="acciones"><button class="btn" id="m-foto"><svg class="ico ch"><use href="#i-camara"/></svg>Foto</button>' +
          (k <= n ? '<button class="btn principal" id="m-tomar"><svg class="ico ch"><use href="#i-mas"/></svg><span>Tomar punto</span></button>' :
            '<button class="btn principal" id="m-cierre"><svg class="ico ch"><use href="#i-unir"/></svg><span>Terminar en la esquina 1</span></button>') + '</div>' +
          '<div class="fila" style="justify-content:space-between;margin-top:6px;flex-wrap:wrap;gap:6px">' +
          (k > 1 ? '<button class="btn chico" id="m-deshacer"><svg class="ico ch"><use href="#i-deshacer"/></svg>Quitar el último</button>' : '') +
          '<button class="btn chico" id="m-sin-vuelta">Dejar la segunda vuelta</button></div>';
      } else {
        var tel = conTelefono();
        h += '<div class="fila" style="margin-top:10px;justify-content:space-between"><h2>' + (n ? n + (n === 1 ? ' punto' : ' puntos') : 'Medir esquina por esquina') + '</h2>' +
          (n >= 3 ? '<span class="num" style="color:var(--res-strong);font-weight:600" translate="no">≈ ' + TT.miles(T.superficie(m.puntos), 1) + ' m²</span>' :
            n === 2 ? '<span class="num" translate="no">' + TT.metros(T.distancia(m.puntos[0], m.puntos[1])) + '</span>' : '') + '</div>' +
          '<p class="sub">' + (n >= 3 && tel ? 'Camina a la siguiente esquina y toca Tomar punto. Cuando tengas todas, abajo eliges cómo terminar.' :
            n ? 'Camina a la siguiente esquina y toca Tomar punto.' :
            'Párate en la primera esquina y toca Tomar punto. Sostén el teléfono encima de la esquina, con la pantalla hacia arriba.') + '</p>' +
          preparando() + selectorTiempo() +
          '<div class="acciones">' +
          '<button class="btn" id="m-foto"><svg class="ico ch"><use href="#i-camara"/></svg>Foto</button>' +
          '<button class="btn principal" id="m-tomar"><svg class="ico ch"><use href="#i-mas"/></svg><span>Tomar punto</span></button></div>' +
          (n >= 3 && tel ? '<div class="terminar">' +
            '<button class="btn ancho recomendado" id="m-cierre"><svg class="ico ch"><use href="#i-unir"/></svg><span>Terminar en la esquina 1</span></button>' +
            '<small class="discreto explica">Regresa a donde empezaste: la app corrige lo que el GPS se movió y te dice si salió bien.</small>' +
            '<button class="btn chico" id="m-unir">Terminar aquí</button>' +
            '<small class="discreto explica">Más rápido, pero sin revisar el GPS.</small></div>' : '') +
          (n ? '<div class="fila" style="justify-content:space-between;margin-top:6px;flex-wrap:wrap;gap:6px">' +
            (n >= 2 && !(n >= 3 && tel) ? '<button class="btn chico" id="m-unir"><svg class="ico ch"><use href="#i-unir"/></svg>Unir puntos</button>' : '') +
            '<button class="btn chico" id="m-deshacer"><svg class="ico ch"><use href="#i-deshacer"/></svg>Quitar el último</button>' +
            '<button class="btn chico" id="m-borrar">Empezar de nuevo</button></div>' : guardadas());
      }
    }
    h += '<p class="nota">' + TT.esc(TT.AVISO_APROX) + '</p>';
    var c = TT.hoja(h);
    conectar(c);
    actualizarPreparando();
    pintar();
  }

  function guardadas() {
    var r = TT.leer(CLAVE_REG, []);
    return r.length ? '<div class="fila" style="margin-top:8px"><button class="btn chico" id="m-guardadas">Mediciones guardadas (' + r.length + ')</button></div>' : '';
  }

  function conectar(c) {
    c.querySelectorAll('[data-tipo]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.tipo === m.tipo) return;
        if (m.puntos.length && !confirm('¿Dejar esta medición y empezar otra?')) return;
        detenerCaminata(); m = nueva(b.dataset.tipo); guardarActual(); render(); TT.croquis.encuadrar();
      };
    });
    function en(id, f) { var b = c.querySelector('#' + id); if (b) b.onclick = f; }
    en('m-tomar', tomarPunto);
    en('m-cierre', cerrarEnUno);
    en('m-vuelta', otraVuelta);
    en('m-sin-vuelta', function () { m.vuelta2 = null; unir(); });
    c.querySelectorAll('[data-tiempo]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.tiempo !== 'otro') { TT.guardar(CLAVE_TIEMPO, +b.dataset.tiempo); render(); return; }
        if (!Pro.pedir('Escoger cualquier tiempo en cada punto')) return;
        var v = prompt('¿Cuántos segundos en cada punto? (de 1 a 3600)', String(tiempo()));
        var k = Math.round(parseFloat(String(v || '').replace(',', '.')));
        if (Number.isFinite(k) && k >= 1 && k <= 3600) { TT.guardar(CLAVE_TIEMPO, k); render(); }
        else if (v != null) TT.aviso('Escribe un número de 1 a 3600 segundos.');
      };
    });
    en('m-unir', unir);
    en('m-deshacer', function () { (m.vuelta2 ? m.vuelta2.puntos : m.puntos).pop(); guardarActual(); render(); });
    en('m-borrar', function () { if (confirm('¿Borrar los puntos de esta medición?')) { m = nueva(m.tipo); guardarActual(); render(); } });
    en('m-nueva', function () { m = nueva(m.tipo); guardarActual(); render(); });
    en('m-seguir', function () { m.abierta = false; m.orden = null; guardarActual(); render(); });
    en('m-continuar', continuar);
    en('m-aqui', puntoAqui);
    en('m-foto', tomarFoto);
    en('m-armar', function () { m.armando = []; render(); });
    en('m-cancelar', function () { m.armando = null; render(); });
    en('m-exportar', exportar);
    en('m-guardar', guardarRegistro);
    en('m-guardadas', verGuardadas);
    en('m-empezar', function () { empezarCaminata(false); });
    en('m-terminar', terminarCaminata);
    en('m-calcular', calcularCinta);
    var nl = c.querySelector('#m-n');
    if (nl) nl.onchange = function () { leerCinta(c); m.cinta.n = +nl.value; guardarActual(); render(); };
  }

  // ---------- esquina por esquina ----------
  var tomando = false;
  /** Promedia unos segundos con el botón contando y llama alListo con la posición. */
  function medirAhora(id, alListo) {
    if (tomando) return;
    var boton = TT.$(id), b = boton && (boton.querySelector('span') || boton), antes = b ? b.textContent : '';
    tomando = true;
    if (b) b.textContent = 'Tomando…';
    var seg = tiempo();
    TT.pos.tomar({ segundos: seg, alAvance: function (f) { if (b) b.textContent = 'Quieto… ' + textoTiempo(Math.max(1, Math.ceil(seg * (1 - f)))); } }).then(function (p) {
      tomando = false; alListo(p);
    }, function (e) { tomando = false; if (b) b.textContent = antes; TT.aviso(e.message, 5000); });
  }
  /**
   * ¿El GPS se movió mucho mientras se tomaba el punto? (con el teléfono quieto, sus lecturas casi no se mueven).
   * Pasa con rebotes de la señal en bardas o edificios, o cuando el teléfono se pasa a Wi-Fi o antenas.
   * Si se movió, pregunta si se repite el punto. Regresa true si hay que repetirlo.
   */
  function repetirInestable(p) {
    if (p.calidad !== 'telefono') return false;
    var saltos = p.descartadas > 0 && p.descartadas * 2 >= (p.cuantas || 0);
    if (!(p.dispersion > 3) && !saltos) return false;
    return confirm('Este punto salió inestable: mientras medías, el GPS ' + (p.dispersion > 3 ? 'se movió unos ' + TT.metros(p.dispersion) : 'dio saltos') +
      ' (con el teléfono quieto casi no se mueve). Suele pasar por rebotes de la señal en bardas o edificios.\n\n' +
      '¿Lo tomo otra vez? (Aceptar: repetirlo. Cancelar: quedarme con este.)');
  }
  function tomarPunto() {
    medirAhora('#m-tomar', function (p) {
      if (repetirInestable(p)) { render(); setTimeout(tomarPunto, 50); return; }
      if (m.vuelta2) { agregarVuelta2(p); return; }
      var ult = m.puntos[m.puntos.length - 1];
      if (ult) {
        var u = TT.pos.utm(p, m.zona.zona, m.zona.hemisferio), d = T.distancia(ult, u);
        // más cerca que el error del GPS: para el teléfono es el mismo lugar (aunque marque unos centímetros o metros)
        if (d < Math.min(p.precision || 0, 3) && !confirm('Este punto quedó a ' + TT.metros(d) + ' del anterior. Con el GPS ' +
          TT.pos.textoPrecision(p) + ' eso es como si fuera el mismo lugar: el GPS se mueve solo aunque no te muevas.\n\n¿Lo agrego de todos modos?')) { render(); return; }
      }
      agregar(p);
    });
  }
  function agregarVuelta2(p) {
    var u = TT.pos.utm(p, m.zona.zona, m.zona.hemisferio);
    m.vuelta2.puntos.push({ e: u.e, n: u.n, z: p.alt, sigma: p.sigma, hora: p.hora || Date.now() });
    guardarActual(); render();
  }
  /** Las coordenadas corregidas de vuelta a los puntos (con su latitud y longitud). */
  function ponerCoordenadas(destino, corregidos) {
    destino.forEach(function (q, i) {
      q.e = corregidos[i].e; q.n = corregidos[i].n;
      var g = COGO.utm.utmAGeograficas(q.e, q.n, m.zona.zona, m.zona.hemisferio);
      q.lat = g.lat; q.lon = g.lon;
    });
  }
  function conHora(q) { return { e: q.e, n: q.n, t: q.hora }; }
  /** Cierre: la esquina 1 otra vez; lo que el GPS se movió se reparte según la hora (COGO.gps.corregirDeriva). */
  function cerrarEnUno() {
    medirAhora('#m-cierre', function (p) {
      var lista = m.vuelta2 ? m.vuelta2.puntos : m.puntos, u = TT.pos.utm(p, m.zona.zona, m.zona.hemisferio);
      var d = T.distancia(m.puntos[0], u);
      if (d > Math.max(10, 3 * (p.precision || 0)) && !confirm('Este punto quedó a ' + TT.metros(d) + ' de la esquina 1. ¿Estás parado en la esquina 1?')) { render(); return; }
      var r;
      try { r = COGO.gps.corregirDeriva(lista.map(conHora), { e: u.e, n: u.n, t: p.hora || Date.now() }); }
      catch (e) { TT.aviso(e.message, 5000); render(); return; }
      if (!m.vuelta2) {
        ponerCoordenadas(m.puntos, r.puntos);
        m.cierre = { distancia: r.distancia, minutos: r.minutos };
        unir(); return;
      }
      // segunda vuelta: corregida, se promedia con la primera
      var v = COGO.gps.combinarVueltas(m.puntos.map(function (q) { return { e: q.e, n: q.n }; }), r.puntos);
      var peor = v.peor;
      m.puntos.forEach(function (q, i) { q.sigma = Math.max(v.sigmaPromedio, ((q.sigma || 0) + (lista[i].sigma || 0)) / 2 / Math.SQRT2); });
      ponerCoordenadas(m.puntos, v.puntos);
      m.vueltas = { promedio: v.promedioDif, maxima: v.maxima, peor: m.puntos[peor] ? m.puntos[peor].nombre : String(peor + 1), corrimiento: v.corrimiento.distancia, cierre: r.distancia };
      m.vuelta2 = null;
      unir();
    });
  }
  /** Después del cierre: medir cada esquina otra vez, en el mismo orden. */
  function otraVuelta() {
    m.vuelta2 = { puntos: [] }; m.cerrada = false; m.abierta = false;
    guardarActual(); render(); TT.croquis.encuadrar();
  }
  function agregar(p) {
    var u = TT.pos.utm(p, m.zona && m.zona.zona, m.zona && m.zona.hemisferio);
    if (!m.zona) m.zona = { zona: u.zona, hemisferio: u.hemisferio };
    if (!m.marco) m.marco = TT.pos.fuente === 'rtk' && window.RTK && window.RTK.marco() ? window.RTK.marco() : 'WGS84';
    m.puntos.push({ e: u.e, n: u.n, z: p.alt, lat: p.lat, lon: p.lon, sigma: p.sigma, calidad: p.calidad, nombre: String(m.puntos.length + 1), hora: p.hora || Date.now() });
    guardarActual(); render();
    if (m.puntos.length <= 2) TT.croquis.encuadrar();
  }
  function unir() {
    if (m.puntos.length < 3) { m.abierta = true; m.orden = null; m.cerrada = false; guardarActual(); render(); return; }
    var orden = T.unirPuntos(m.puntos);
    if (orden) { m.orden = orden; m.cerrada = true; m.abierta = false; }
    else { m.orden = null; m.cerrada = false; m.abierta = true; }
    guardarActual(); render(); TT.croquis.encuadrar(false);
  }
  function alTocar(p, toque) {
    if (!m.armando || !toque || toque.capa !== 'medicion') return;
    var i = toque.indice;
    if (m.armando.length >= 3 && i === m.armando[0]) return terminarArmado();
    if (m.armando.indexOf(i) >= 0) return;
    m.armando.push(i);
    TT.croquis.capas.medicion = { puntos: m.puntos, orden: m.armando.slice(), cerrada: false, abierta: false };
    if (m.armando.length === m.puntos.length) return terminarArmado();
    render();
  }
  function terminarArmado() {
    var orden = m.armando; m.armando = null;
    var pts = orden.map(function (i) { return m.puntos[i]; });
    if (orden.length < 3 || T.superficie(pts) < 1e-6) { TT.aviso('Con esos puntos no sale una figura.'); render(); return; }
    m.orden = orden; m.cerrada = true; m.abierta = false;
    if (T.seCruza(pts)) TT.aviso('Ojo: en ese orden algunos lados se cruzan.', 5000);
    guardarActual(); render();
  }

  // ---------- caminando ----------
  function pasoMetros(p) { p = p || TT.pos.ultimo; return p && p.precision < 0.5 ? 1 : 3; }   // con RTK cada metro; con el teléfono cada 3 m
  function pasoCaminata() { return pasoMetros() === 1 ? 'metro' : pasoMetros() + ' m'; }
  function faltaTexto() {
    var ult = m.puntos[m.puntos.length - 1], p = TT.pos.ultimo;
    if (!ult || !p) return '';
    var u = TT.pos.utm(p, m.zona.zona, m.zona.hemisferio), f = Math.max(0, pasoMetros(p) - T.distancia(ult, u));
    return 'el siguiente en ' + TT.num(f, 1) + ' m';
  }
  function empezarCaminata(seguir) {
    if (!seguir) { m.puntos = []; }
    m.orden = null; m.cerrada = false; m.abierta = false;
    var aceptada = null, precisiones = [];
    caminar = function (ev) {
      var p = ev.detail; if (!p) return;
      var u = TT.pos.utm(p, m.zona && m.zona.zona, m.zona && m.zona.hemisferio);
      if (p.calidad === 'telefono') {
        // sin saltos: ni precisión mucho peor que la de la caminata, ni "correr" a más de 4 m/s
        var q = { e: u.e, n: u.n, t: p.hora || Date.now(), precision: p.precision };
        if (!COGO.gps.aceptarCaminando(q, aceptada, precisiones)) return;
        aceptada = q; precisiones.push(p.precision); if (precisiones.length > 60) precisiones.shift();
      }
      var ult = m.puntos[m.puntos.length - 1];
      if (ult && T.distancia(ult, u) < pasoMetros(p)) { var f = TT.$('#m-falta'); if (f) f.textContent = faltaTexto(); return; }
      agregar(p);
    };
    document.addEventListener('tt:posicion', caminar);
    if (TT.pos.ultimo) caminar({ detail: TT.pos.ultimo });
    render();
  }
  /** Una foto con datos sin salir de la medición; dice junto a qué punto se tomó. */
  function tomarFoto() {
    if (!window.Fotos) return;
    var ult = m.puntos[m.puntos.length - 1];
    Fotos.tomarRapida({ cercano: ult ? 'Medición: junto al punto ' + ult.nombre : '' });
  }
  /** Caminando: un punto donde estás ahora, sin esperar a avanzar. */
  function puntoAqui() {
    var p = TT.pos.ultimo;
    if (!p) { TT.aviso(TT.pos.error || 'Todavía no hay señal de GPS.', 5000); return; }
    agregar(p); if (navigator.vibrate) navigator.vibrate(15);
  }
  /** Después de ver la superficie: seguir agregando puntos a la misma medición. */
  function continuar() {
    m.cerrada = false; m.abierta = false; m.orden = null; m.cierre = null; m.vueltas = null; m.vuelta2 = null;
    if (m.tipo === 'caminando') empezarCaminata(true); else { guardarActual(); render(); }
    TT.croquis.encuadrar();
  }
  function detenerCaminata() { if (caminar) document.removeEventListener('tt:posicion', caminar); caminar = null; }
  function terminarCaminata() {
    detenerCaminata();
    // si terminó otra vez en el inicio: se corrige lo que el GPS se movió mientras caminaba (como el cierre)
    var p = TT.pos.ultimo;
    if (m.puntos.length >= 3 && p && p.calidad === 'telefono' && m.zona) {
      var u = TT.pos.utm(p, m.zona.zona, m.zona.hemisferio), d = T.distancia(m.puntos[0], u);
      if (d <= Math.max(10, 3 * (p.precision || 0)) && confirm('¿Terminaste otra vez en el punto de inicio?\n\nSi es así, se corrige lo que el GPS se movió mientras caminabas.')) {
        try {
          var r = COGO.gps.corregirDeriva(m.puntos.map(conHora), { e: u.e, n: u.n, t: p.hora || Date.now() });
          ponerCoordenadas(m.puntos, r.puntos);
          m.cierre = { distancia: r.distancia, minutos: r.minutos };
        } catch (e) { /* sin cierre */ }
      }
    }
    if (m.puntos.length >= 3 && T.formaFigura(m.puntos)) { m.orden = null; m.cerrada = true; }
    else if (m.puntos.length) m.abierta = true;
    guardarActual(); render(); TT.croquis.encuadrar(false);
  }

  // ---------- con cinta ----------
  function nombreLado(i, n) { return (i + 1) + '–' + (i + 2 > n ? 1 : i + 2); }
  function hojaCinta() {
    var c = m.cinta, n = c.n, h = '';
    h += '<p class="sub" style="margin-top:8px">Mide los lados y las diagonales que salen del punto 1 (deben ir por dentro del terreno). En metros.</p>' +
      '<label class="campo">¿Cuántos lados tiene?<select id="m-n">' + [3, 4, 5, 6, 7, 8].map(function (k) { return '<option' + (k === n ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label>' +
      '<div class="rejilla">';
    for (var i = 0; i < n; i++) h += '<label class="campo">Lado ' + nombreLado(i, n) + '<input inputmode="decimal" data-lado="' + i + '" value="' + TT.esc(c.lados[i] == null ? '' : c.lados[i]) + '"></label>';
    for (var k = 0; k < n - 3; k++) h += '<label class="campo">Diagonal 1–' + (k + 3) + (n === 4 ? ' <small class="discreto">(opcional si es cuadrado o rectángulo)</small>' : '') + '<input inputmode="decimal" data-diag="' + k + '" value="' + TT.esc(c.diag[k] == null ? '' : c.diag[k]) + '"></label>';
    if (n >= 4) h += '<label class="campo">Comprobación 2–4 (opcional)<input inputmode="decimal" id="m-comp" value="' + TT.esc(c.comp || '') + '"></label>';
    h += '</div><div class="acciones"><button class="btn principal" id="m-calcular">Calcular</button></div>';
    if (m.cerrada) h += resultado() + '<div class="acciones"><button class="btn" id="m-exportar"><svg class="ico ch"><use href="#i-compartir"/></svg>Exportar</button><button class="btn" id="m-guardar">Guardar</button></div>';
    return h;
  }
  function numero(v) { var x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }
  function leerCinta(c) {
    c.querySelectorAll('[data-lado]').forEach(function (el) { m.cinta.lados[+el.dataset.lado] = el.value; });
    c.querySelectorAll('[data-diag]').forEach(function (el) { m.cinta.diag[+el.dataset.diag] = el.value; });
    var comp = c.querySelector('#m-comp'); m.cinta.comp = comp ? comp.value : '';
  }
  function calcularCinta() {
    var c = TT.$('#hoja-contenido'); leerCinta(c);
    var n = m.cinta.n;
    try {
      var lados = m.cinta.lados.slice(0, n).map(numero), diag = m.cinta.diag.slice(0, n - 3).map(numero), nota = null;
      if (n === 4 && !Number.isFinite(diag[0]) && String(m.cinta.diag[0] || '').trim() === '') {
        // sin diagonal: cuadrado o rectángulo, la esquina 2 a escuadra (90°)
        var esc = COGO.cinta.escuadra(lados);
        diag = [esc.diagonal];
        nota = 'Sin la diagonal se supuso que las esquinas son a escuadra (90°), como un cuadrado o un rectángulo.' +
          (esc.diferencia > 0.01 * Math.max(lados[0], lados[1]) ? ' Ojo: los lados de enfrente no miden igual (' + TT.num(esc.diferencia * 100, 0) +
            ' cm de diferencia), así que no es un rectángulo exacto. Mide la diagonal 1–3 para que la superficie salga bien.' : '');
      }
      var r = COGO.cinta.figura(lados, diag);
      m.puntos = r.puntos.map(function (p, i) { return { e: p.e, n: p.n, nombre: String(i + 1) }; });
      m.orden = null; m.cerrada = true; m.abierta = false; m.cintaComp = null; m.cintaNota = nota;
      var comp = numero(m.cinta.comp);
      if (n >= 4 && Number.isFinite(comp)) {
        var k = COGO.cinta.comprobar(r.puntos, 1, 3, comp);
        m.cintaComp = { texto: '2–4: en el croquis mide ' + TT.metros(k.calculada) + ', medida ' + TT.metros(k.medida) + ' (diferencia ' + TT.num(k.diferencia * 100, 1) + ' cm).' };
      }
      guardarActual(); render(); TT.croquis.encuadrar(false);
    } catch (e) { TT.aviso(e.message, 6000); }
  }

  // ---------- exportar y guardar ----------
  function nombres() { return m.puntos.map(function (p) { return { e: p.e, n: p.n, z: p.z, nombre: p.nombre }; }); }
  function exportar() {
    var georef = m.tipo !== 'cinta' && m.zona;
    var c = TT.ventana(TT.cabecera('Exportar') +
      '<div class="menu-lista">' +
      '<button data-x="csv"><svg class="ico"><use href="#i-archivo"/></svg><span><b>CSV</b><br><small class="discreto">Puntos para Excel, TopoPuntos o Civil 3D</small></span></button>' +
      (georef ? '<button data-x="kml"><svg class="ico"><use href="#i-pin"/></svg><span><b>KML' + Pro.etiqueta() + '</b><br><small class="discreto">Para ver el terreno en Google Earth</small></span></button>' : '') +
      '<button data-x="dxf"><svg class="ico"><use href="#i-regla"/></svg><span><b>DXF' + Pro.etiqueta() + '</b><br><small class="discreto">Para AutoCAD y Civil 3D' + (georef ? ' (UTM zona ' + m.zona.zona + m.zona.hemisferio + ')' : ' (coordenadas del croquis)') + '</small></span></button>' +
      '</div>');
    c.querySelectorAll('[data-x]').forEach(function (b) {
      b.onclick = function () {
        var x = b.dataset.x, pol = puntosEnOrden().map(function (p) { return { e: p.e, n: p.n }; });
        try {
          if (x === 'csv') TT.compartirArchivo(TT.nombreArchivo('medicion', 'csv'), TTLIB.exportar.csv(nombres()), 'text/csv');
          if (x === 'kml') { if (!Pro.pedir('Exportar a KML')) return; TT.compartirArchivo(TT.nombreArchivo('medicion', 'kml'), TTLIB.exportar.kml({ nombre: 'Medición', zona: m.zona.zona, hemisferio: m.zona.hemisferio, poligono: pol, puntos: nombres() }), 'application/vnd.google-earth.kml+xml'); }
          if (x === 'dxf') { if (!Pro.pedir('Exportar a DXF')) return; TT.compartirArchivo(TT.nombreArchivo('medicion', 'dxf'), TTLIB.exportar.dxf({ poligono: pol, puntos: nombres(), cerrado: m.cerrada }), 'application/dxf'); }
          TT.cerrarVentana();
        } catch (e) { TT.aviso(e.message, 6000); }
      };
    });
  }
  function guardarRegistro() {
    var pts = puntosEnOrden();
    var r = TT.leer(CLAVE_REG, []);
    r.unshift({ id: Date.now(), fecha: Date.now(), tipo: m.tipo, medicion: m, superficie: T.superficie(pts), perimetro: T.perimetro(pts) });
    if (TT.guardar(CLAVE_REG, r.slice(0, 200))) TT.aviso('Medición guardada.');
  }
  function verGuardadas() {
    var r = TT.leer(CLAVE_REG, []);
    var c = TT.ventana(TT.cabecera('Mediciones guardadas') + '<ul class="lista">' + r.map(function (x, i) {
      return '<li><span class="crece"><b class="num" translate="no">' + TT.miles(x.superficie, 1) + ' m²</b><br><small>' + TT.fechaHora(x.fecha) + ' · ' +
        ({ esquinas: 'esquina por esquina', caminando: 'caminando', cinta: 'con cinta' }[x.tipo] || '') + '</small></span>' +
        '<button class="btn chico" data-abrir="' + i + '">Abrir</button><button class="btn chico" data-quitar="' + i + '" aria-label="Borrar">✕</button></li>';
    }).join('') + '</ul>');
    c.querySelectorAll('[data-abrir]').forEach(function (b) { b.onclick = function () { m = r[+b.dataset.abrir].medicion; guardarActual(); TT.cerrarVentana(); render(); TT.croquis.encuadrar(false); }; });
    c.querySelectorAll('[data-quitar]').forEach(function (b) { b.onclick = function () { if (!confirm('¿Borrar esta medición?')) return; r.splice(+b.dataset.quitar, 1); TT.guardar(CLAVE_REG, r); TT.cerrarVentana(); render(); }; });
  }

  document.addEventListener('tt:ajustes', function () { if (TT.modoActual === 'medir') render(); });

  TT.modo('medir', {
    titulo: 'Medir',
    entrar: function () {
      var g = TT.leer(CLAVE, null);
      if (g && g.tipo) m = g;
      TT.croquis.reiniciar();
      TT.croquis.alTocar = alTocar;
      render();
      TT.croquis.encuadrar();
    },
    salir: function () { capaEspera({ listo: true }); detenerCaminata(); TT.croquis.alTocar = null; TT.croquis.sinYo = false; TT.croquis.capas.medicion = null; }
  });
})();
