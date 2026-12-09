/*
 * TopoTerreno · posición y brújula (window.TT.pos)
 * De dónde sale la posición:
 *  - 'telefono': el GPS del teléfono (navigator.geolocation). Error de 3 a 5 m; internet no lo mejora.
 *  - 'rtk': un receptor RTK por Bluetooth (Pro). Lo alimenta js/ui/rtk.js con TT.pos.desdeRtk().
 *  - 'prueba': GPS simulado para probar en la PC (?prueba en la dirección). Se mueve con las flechas del panel o
 *    con Alt + clic en el croquis.
 * La ubicación se usa solo dentro del teléfono: no se manda a ningún lado.
 *
 * Avisa 'tt:posicion' (detail: la posición) y 'tt:rumbo' (detail: rumbo magnético del teléfono en grados).
 */
(function () {
  'use strict';
  var COGO = window.COGO;
  var fuente = TT.prueba ? 'prueba' : 'telefono';
  var ultimo = null, rumbo = null, vigia = null, errorGps = '';
  var CLAVE_PRUEBA = 'topoterreno-prueba-pos';

  function avisar(p) {
    ultimo = p;
    document.dispatchEvent(new CustomEvent('tt:posicion', { detail: p }));
  }

  // ---------- GPS del teléfono ----------
  function iniciarTelefono() {
    if (vigia != null || fuente !== 'telefono') return;
    if (!navigator.geolocation) { errorGps = 'Este teléfono o navegador no da la ubicación.'; return; }
    vigia = navigator.geolocation.watchPosition(function (g) {
      errorGps = '';
      // accuracy = radio con 95 % de confianza; el error por coordenada (σ) es ≈ radio / 2.45
      avisar({ lat: g.coords.latitude, lon: g.coords.longitude, alt: g.coords.altitude, precision: g.coords.accuracy,
        sigma: g.coords.accuracy / 2.45, calidad: 'telefono', fuente: 'telefono', hora: g.timestamp || Date.now() });
    }, function (e) {
      if (e.code === 1) faltaPermiso();
      errorGps = e.code === 1 ? 'Falta el permiso de ubicación.' :
        e.code === 3 ? 'El GPS tarda en responder. Sal a un lugar abierto, lejos de techos.' : 'No se pudo leer el GPS. Revisa que la ubicación esté encendida.';
      document.dispatchEvent(new CustomEvent('tt:posicion', { detail: null }));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  // sin permiso: se muestra la ventana del teléfono para permitirlo (una vez por cada vez que se abre la app)
  var yaPedido = false;
  function faltaPermiso() {
    if (yaPedido || !window.Permisos) return;
    yaPedido = true;
    Permisos.asegurar('ubicacion', 'TopoTerreno necesita tu ubicación para saber dónde estás en tu terreno, medir y trazar.').then(function (si) {
      if (si) { detenerTelefono(); iniciarTelefono(); }
    });
  }
  function detenerTelefono() { if (vigia != null && navigator.geolocation) navigator.geolocation.clearWatch(vigia); vigia = null; }

  // ---------- brújula ----------
  function anguloPantalla() { return (screen.orientation && screen.orientation.angle) || window.orientation || 0; }
  function alGirar(ev) {
    var r = null;
    if (typeof ev.webkitCompassHeading === 'number') r = ev.webkitCompassHeading;              // iPhone
    else if (ev.absolute && typeof ev.alpha === 'number') r = 360 - ev.alpha;                    // Android
    if (r == null || fuente === 'prueba') return;
    rumbo = COGO.brujula.normalizar(r + anguloPantalla());
    document.dispatchEvent(new CustomEvent('tt:rumbo', { detail: rumbo }));
  }
  if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', alGirar);
  else window.addEventListener('deviceorientation', alGirar);

  // ---------- GPS simulado (prueba) ----------
  var sim = null;
  function iniciarPrueba() {
    sim = TT.leer(CLAVE_PRUEBA, null) || { lat: 16.753060, lon: -93.115620, rumbo: 0, rtk: false, cerrado: true };
    rumbo = sim.rumbo;
    var panel = document.createElement('div');
    panel.className = 'prueba' + (sim.cerrado ? ' cerrado' : '');
    panel.innerHTML = '<span class="t" data-plegar title="Mostrar u ocultar">GPS de prueba ▾</span>' +
      '<button data-g="-15" title="Girar a la izquierda">⟲</button><button data-m="0,1" title="1 m al norte">↑</button><button data-g="15" title="Girar a la derecha">⟳</button>' +
      '<button data-m="-1,0" title="1 m al oeste">←</button><button data-r title="GPS del teléfono o RTK">±</button><button data-m="1,0" title="1 m al este">→</button>' +
      '<span></span><button data-m="0,-1" title="1 m al sur">↓</button><span></span>' +
      '<span class="t">Mayús = 10 m · Alt + clic = ir ahí</span>';
    panel.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-plegar]')) { sim.cerrado = !sim.cerrado; panel.classList.toggle('cerrado', sim.cerrado); guardarSim(); return; }
      var b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.m) { var m = b.dataset.m.split(',').map(Number), k = ev.shiftKey ? 10 : 1; moverPrueba(m[0] * k, m[1] * k); }
      if (b.dataset.g) { sim.rumbo = COGO.brujula.normalizar(sim.rumbo + Number(b.dataset.g)); rumbo = sim.rumbo; document.dispatchEvent(new CustomEvent('tt:rumbo', { detail: rumbo })); guardarSim(); }
      if (b.hasAttribute('data-r')) { sim.rtk = !sim.rtk; guardarSim(); emitirPrueba(); TT.aviso(sim.rtk ? 'Prueba: RTK fijo (±2 cm)' : 'Prueba: GPS del teléfono (±4 m)'); }
    });
    document.body.appendChild(panel);
    setInterval(emitirPrueba, 1000);
    setTimeout(function () { emitirPrueba(); document.dispatchEvent(new CustomEvent('tt:rumbo', { detail: rumbo })); }, 0);
  }
  function guardarSim() { TT.guardar(CLAVE_PRUEBA, sim); }
  function emitirPrueba() {
    if (!sim || fuente !== 'prueba') return;
    avisar({ lat: sim.lat, lon: sim.lon, alt: 500, precision: sim.rtk ? 0.02 : 4, sigma: sim.rtk ? 0.008 : 4 / 2.45,
      calidad: sim.rtk ? 'rtk-fijo' : 'telefono', fuente: 'prueba', hora: Date.now() });
  }
  /** Mueve el GPS de prueba de (Este, Norte) metros. */
  function moverPrueba(de, dn) {
    if (!sim) return;
    var u = COGO.utm.geograficasAUtm(sim.lat, sim.lon);
    var g = COGO.utm.utmAGeograficas(u.este + de, u.norte + dn, u.zona, u.hemisferio);
    sim.lat = g.lat; sim.lon = g.lon; guardarSim(); emitirPrueba();
  }
  /** Pone el GPS de prueba en una coordenada geográfica. */
  function colocarPrueba(lat, lon) { if (!sim) return; sim.lat = lat; sim.lon = lon; guardarSim(); emitirPrueba(); }

  // ---------- conversión a UTM ----------
  /**
   * La posición en la cuadrícula UTM dada (la del terreno). Si no se da zona, la de su longitud y el hemisferio de su
   * latitud (eso no se supone: lo dice el GPS).
   * @returns {{e, n, zona, hemisferio, convergencia}|null}
   */
  function utm(p, zona, hemisferio) {
    p = p || ultimo;
    if (!p) return null;
    var r = COGO.utm.geograficasAUtm(p.lat, p.lon, zona ? { zona: zona } : undefined);
    var n = r.norte;
    if (hemisferio === 'S' && r.hemisferio === 'N') n += 10000000;
    if (hemisferio === 'N' && r.hemisferio === 'S') n -= 10000000;
    return { e: r.este, n: n, zona: r.zona, hemisferio: hemisferio || r.hemisferio, convergencia: r.convergencia,
      sigma: p.sigma, precision: p.precision, calidad: p.calidad, alt: p.alt };
  }

  /** Texto corto de la precisión: "±4 m", "RTK fijo ±2 cm". */
  function textoPrecision(p) {
    p = p || ultimo;
    if (!p) return errorGps ? 'Sin GPS' : 'Buscando GPS…';
    var r = p.precision;
    var t = r < 1 ? '±' + Math.max(1, Math.round(r * 100)) + ' cm' : '±' + Math.round(r) + ' m';
    if (p.calidad === 'rtk-fijo') return 'RTK fijo ' + t;
    if (p.calidad === 'rtk-flotante') return 'RTK flotante ' + t;
    return t;
  }
  function nombreFuente() { return fuente === 'rtk' ? 'Receptor RTK' : fuente === 'prueba' ? 'GPS de prueba' : 'GPS del teléfono'; }

  /**
   * Toma un punto promediando unos segundos (como un colector). Con RTK solo acepta posiciones con RTK fijo.
   * @returns {Promise<{lat, lon, alt, sigma, precision, calidad, cuantas}>}
   */
  function tomar(opciones) {
    opciones = opciones || {};
    var segundos = opciones.segundos || (ultimo && ultimo.calidad && ultimo.calidad.indexOf('rtk') === 0 ? 3 : 5);
    var exigirFijo = fuente === 'rtk' || (ultimo && ultimo.calidad === 'rtk-fijo');
    return new Promise(function (ok, falla) {
      var lista = [], fin = Date.now() + segundos * 1000;
      if (ultimo && (!exigirFijo || ultimo.calidad === 'rtk-fijo')) lista.push(ultimo);
      function oir(ev) {
        var p = ev.detail; if (!p) return;
        if (exigirFijo && p.calidad !== 'rtk-fijo') return;
        lista.push(p);
        if (opciones.alAvance) opciones.alAvance(Math.min(1, 1 - (fin - Date.now()) / (segundos * 1000)));
      }
      document.addEventListener('tt:posicion', oir);
      var t = setInterval(function () {
        if (Date.now() < fin) return;
        clearInterval(t); document.removeEventListener('tt:posicion', oir);
        if (!lista.length) { falla(new Error(exigirFijo ? 'Esperando RTK fijo: el receptor todavía no tiene correcciones.' : (errorGps || 'Todavía no hay señal de GPS.'))); return; }
        var lat = 0, lon = 0, alt = 0, na = 0;
        lista.forEach(function (p) { lat += p.lat; lon += p.lon; if (Number.isFinite(p.alt)) { alt += p.alt; na++; } });
        var ref = lista[lista.length - 1];
        // al promediar n posiciones el error baja, pero las del teléfono están muy correlacionadas: no se presume mejora
        ok({ lat: lat / lista.length, lon: lon / lista.length, alt: na ? alt / na : null, sigma: ref.sigma,
          precision: ref.precision, calidad: ref.calidad, cuantas: lista.length });
      }, 200);
    });
  }

  function cambiarFuente(f) {
    if (f === fuente) return;
    if (fuente === 'telefono') detenerTelefono();
    fuente = f;
    if (f === 'telefono') iniciarTelefono();
    if (f === 'prueba') emitirPrueba();
    document.dispatchEvent(new CustomEvent('tt:fuente', { detail: f }));
  }

  window.TT.pos = {
    get fuente() { return fuente; }, get ultimo() { return ultimo; }, get rumbo() { return rumbo; }, get error() { return errorGps; },
    get simulada() { return sim; },
    iniciar: function () { if (fuente === 'telefono') iniciarTelefono(); },
    utm: utm, textoPrecision: textoPrecision, nombreFuente: nombreFuente, tomar: tomar, cambiarFuente: cambiarFuente,
    moverPrueba: moverPrueba, colocarPrueba: colocarPrueba,
    desdeRtk: function (p) { if (fuente === 'rtk') avisar(p); }
  };

  if (TT.prueba) iniciarPrueba();
})();
