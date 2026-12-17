/*
 * COGO · Afinar el GPS del teléfono (el que da el navegador)
 * El navegador solo da la posición ya calculada por el teléfono (Chrome en Android la pide a Google Play Services con
 * la prioridad más alta, una cada medio segundo). No hay satélites ni señales crudas: lo que se puede hacer es escoger
 * y combinar bien esas posiciones, y medir de forma que los errores se cancelen. Lo que hacen los equipos y la
 * literatura (investigación de 2026-12):
 *
 *  - La precisión que da Android es el radio con 68 % de confianza (Location.getAccuracy) y Chrome la pasa tal cual
 *    (aunque la norma del navegador dice 95 %). Para un error circular normal ese radio es σ·√(−2 ln 0.32) ≈ 1.51 σ.
 *  - El GPS necesita un rato para estabilizarse: en un estudio con teléfonos el error bajó de 4–6 m a ~2.5 m después
 *    de un minuto (Magiera et al., Remote Sensing 2022). Por eso se espera ~1 min antes de medir, como los equipos.
 *  - Promediar ayuda, pero los errores cambian despacio (minutos): se modelan como un proceso de Gauss-Markov con
 *    tiempo de correlación de unos 300 s. Promediando T segundos la varianza baja solo a
 *    (2τ/T)·[1 − (τ/T)(1 − e^(−T/τ))]. Garmin pide repetir el punto con 90 min de diferencia por lo mismo.
 *  - Las posiciones del teléfono a veces saltan (cuando cambia a Wi-Fi o antenas de celular): se quitan las de
 *    precisión mucho peor que las demás y las que quedan lejos del centro (mediana), y se pesa cada una por 1/σ².
 *  - Como el error cambia despacio, las esquinas medidas en pocos minutos se mueven casi igual, y un desplazamiento
 *    igual para todas no cambia ni distancias ni superficie. Lo que sí estorba es la deriva mientras se mide: se mide
 *    otra vez la esquina 1 al final (cierre) y la diferencia se reparte según la hora de cada esquina (para un error
 *    que deriva como caminata aleatoria, lo mejor que se puede estimar entre dos momentos conocidos es la recta: el
 *    "puente browniano"). Es como repartir el error de cierre de una poligonal, pero por tiempo.
 *  - Dar otra vuelta: cada esquina queda con dos medidas de momentos distintos; se promedian y su diferencia dice qué
 *    tan confiables son.
 *  - Caminando o en vehículo: los saltos se quitan con la velocidad Doppler del GPS (exacta a cm/s en los teléfonos
 *    aunque la posición yerre metros).
 *  - Se probó (2026-12-17) "lados rectos": ajustar cada lindero con todos los puntos caminados y poner la esquina en el
 *    cruce. En simulación solo ayuda si cada lectura brinca mucho; con el error que cambia despacio (el normal del
 *    teléfono) sale igual o peor que el cierre en la esquina 1. No se usa.
 *
 * Coordenadas en metros: e = Este, n = Norte. Tiempos (t) en milisegundos.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.gps = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var K68 = Math.sqrt(-2 * Math.log(0.32));   // radio del 68 % en múltiplos de σ (error circular normal) ≈ 1.5096
  var A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);   // elipsoide WGS84 (el del GPS)

  function num(x) { return typeof x === 'number' && Number.isFinite(x); }
  function mediana(v) {
    var a = v.slice().sort(function (x, y) { return x - y; }), n = a.length;
    if (!n) return NaN;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }

  /** σ por coordenada (m) a partir de la precisión que da Android (radio del 68 %). */
  function sigmaDePrecision(precision) { return num(precision) && precision >= 0 ? precision / K68 : NaN; }

  /**
   * Plano local alrededor de (lat0, lon0) para pasar grados a metros y de vuelta, con los radios de curvatura del
   * elipsoide en ese lugar. Sirve para promediar posiciones cercanas (unos cientos de metros).
   */
  function plano(lat0, lon0) {
    if (!num(lat0) || !num(lon0)) throw new Error('Falta la posición de referencia.');
    var f = lat0 * Math.PI / 180, s = Math.sin(f), w = 1 - E2 * s * s;
    var M = A * (1 - E2) / Math.pow(w, 1.5), N = A / Math.sqrt(w);   // meridiano y primer vertical
    var kn = M * Math.PI / 180, ke = N * Math.cos(f) * Math.PI / 180;   // metros por grado
    return {
      aMetros: function (lat, lon) { return { e: (lon - lon0) * ke, n: (lat - lat0) * kn }; },
      aGrados: function (e, n) { return { lat: lat0 + n / kn, lon: lon0 + e / ke }; }
    };
  }

  /**
   * Promedio de las posiciones de un punto, sin los saltos.
   * @param {{e, n, z?, sigma, t?}[]} muestras  posiciones en metros; sigma por coordenada
   * @returns {{e, n, z, sigma, usadas, descartadas, dispersion, t}}  sigma = la mediana de las usadas (el promedio
   *   no se presume mejor: ver sigmaPromedio); dispersion = qué tanto se movieron (RMS al promedio); t = hora media
   */
  function promedio(muestras) {
    var vistas = {}, M = [];
    (muestras || []).forEach(function (p) {
      if (!p || !num(p.e) || !num(p.n) || !num(p.sigma) || p.sigma <= 0) return;
      if (num(p.t)) { if (vistas[p.t]) return; vistas[p.t] = true; }   // la misma posición repetida cuenta una vez
      M.push(p);
    });
    if (!M.length) throw new Error('No hay posiciones para promediar.');
    var total = M.length;
    // 1) las de precisión mucho peor que las demás (por ejemplo, cuando el teléfono se pasa a Wi-Fi o a antenas)
    var sm = mediana(M.map(function (p) { return p.sigma; }));
    M = M.filter(function (p) { return p.sigma <= 2 * sm; });
    // 2) las que quedan lejos del centro: para un error circular normal la mediana de la distancia es 1.18 σ y el 99 %
    //    queda dentro de 3.03 σ ≈ 2.6 veces esa mediana
    var c = { e: mediana(M.map(function (p) { return p.e; })), n: mediana(M.map(function (p) { return p.n; })) };
    var r = M.map(function (p) { return Math.hypot(p.e - c.e, p.n - c.n); });
    var limite = Math.max(2.5 * mediana(r), 2 * sm);
    M = M.filter(function (p, i) { return r[i] <= limite; });
    // 3) promedio pesado por 1/σ²
    var sw = 0, se = 0, sn = 0, sz = 0, wz = 0, st = 0, nt = 0;
    M.forEach(function (p) {
      var w = 1 / (p.sigma * p.sigma);
      sw += w; se += w * p.e; sn += w * p.n;
      if (num(p.z)) { sz += w * p.z; wz += w; }
      if (num(p.t)) { st += p.t; nt++; }
    });
    var e = se / sw, n = sn / sw, d2 = 0;
    M.forEach(function (p) { d2 += (p.e - e) * (p.e - e) + (p.n - n) * (p.n - n); });
    return { e: e, n: n, z: wz ? sz / wz : null, sigma: mediana(M.map(function (p) { return p.sigma; })),
      usadas: M.length, descartadas: total - M.length, dispersion: Math.sqrt(d2 / M.length), t: nt ? st / nt : null };
  }

  /**
   * σ del promedio de T segundos de un error de Gauss-Markov con tiempo de correlación τ (300 s por omisión):
   * σ_T = σ · √{(2τ/T)·[1 − (τ/T)(1 − e^(−T/τ))]}. Con pocos segundos casi no baja; con minutos, algo.
   */
  function sigmaPromedio(sigma, segundos, tau) {
    tau = tau == null ? 300 : tau;
    if (!num(sigma) || sigma < 0) return NaN;
    if (!num(segundos) || segundos <= 0 || !(tau > 0)) return sigma;
    var x = segundos / tau;
    var k = x < 1e-6 ? 1 : (2 / x) * (1 - (1 - Math.exp(-x)) / x);
    return sigma * Math.sqrt(Math.min(1, k));
  }

  /**
   * ¿Ya se estabilizó el GPS? Como los equipos: hay que esperar a que la precisión deje de mejorar.
   * @param {{t, precision}[]} historial  todas las posiciones recibidas (t en ms)
   * @param {number} ahora  ms
   * @param {{minimo?, maximo?, ventana?, hueco?, mejora?}} [opc]  por omisión: al menos 60 s; a los 180 s se da por
   *   listo aunque siga mejorando; compara las últimas dos ventanas de 15 s; un hueco de más de 15 s sin posiciones
   *   reinicia la cuenta; "sigue mejorando" = la mediana de la última ventana es menos del 85 % de la anterior
   * @returns {{listo, motivo: 'sin-senal'|'esperando'|'mejorando'|'listo', segundos, faltan, progreso}}
   */
  function estabilidad(historial, ahora, opc) {
    opc = opc || {};
    var MIN = (opc.minimo == null ? 60 : opc.minimo) * 1000, MAX = (opc.maximo == null ? 180 : opc.maximo) * 1000;
    var V = (opc.ventana == null ? 15 : opc.ventana) * 1000, HUECO = (opc.hueco == null ? 15 : opc.hueco) * 1000;
    var MEJORA = opc.mejora == null ? 0.85 : opc.mejora;
    var H = (historial || []).filter(function (h) { return h && num(h.t) && num(h.precision) && h.t <= ahora; })
      .sort(function (a, b) { return a.t - b.t; });
    if (!H.length || ahora - H[H.length - 1].t > 5000) return { listo: false, motivo: 'sin-senal', segundos: 0, faltan: MIN / 1000, progreso: 0 };
    var inicio = H[0].t;
    for (var i = 1; i < H.length; i++) if (H[i].t - H[i - 1].t > HUECO) inicio = H[i].t;
    var corrido = ahora - inicio, seg = corrido / 1000;
    if (corrido < MIN) return { listo: false, motivo: 'esperando', segundos: seg, faltan: Math.ceil((MIN - corrido) / 1000), progreso: corrido / MIN };
    var a = H.filter(function (h) { return h.t > ahora - V; }).map(function (h) { return h.precision; });
    var b = H.filter(function (h) { return h.t > ahora - 2 * V && h.t <= ahora - V; }).map(function (h) { return h.precision; });
    var mejorando = a.length && b.length && mediana(a) < MEJORA * mediana(b);
    if (mejorando && corrido < MAX) return { listo: false, motivo: 'mejorando', segundos: seg, faltan: Math.ceil((MAX - corrido) / 1000), progreso: 0.99 };
    return { listo: true, motivo: 'listo', segundos: seg, faltan: 0, progreso: 1 };
  }

  /**
   * Cierre: la esquina 1 se mide otra vez al final y lo que el GPS se movió se reparte según la hora de cada punto.
   * Cada punto i se corrige con c·(½ − f), donde c = cierre − punto 1 y f = (t_i − t_1)/(t_cierre − t_1): así la
   * esquina 1 queda en medio de sus dos medidas y la figura cierra.
   * @param {{e, n, t}[]} puntos  en el orden en que se midieron (el 1.º es la esquina 1)
   * @param {{e, n, t}} cierre  la esquina 1 medida otra vez
   * @returns {{puntos: {e, n, t}[], deriva: {e, n}, distancia, minutos}}  puntos: copias corregidas (con sus demás datos)
   */
  function corregirDeriva(puntos, cierre) {
    if (!Array.isArray(puntos) || puntos.length < 2) throw new Error('Hacen falta al menos 2 puntos para el cierre.');
    if (!cierre || !num(cierre.e) || !num(cierre.n) || !num(cierre.t)) throw new Error('Falta la medida de cierre en la esquina 1.');
    puntos.forEach(function (p, i) { if (!p || !num(p.e) || !num(p.n) || !num(p.t)) throw new Error('Al punto ' + (i + 1) + ' le falta la hora o las coordenadas.'); });
    var p1 = puntos[0], T = cierre.t - p1.t;
    if (!(T > 0)) throw new Error('El cierre tiene que ser después del primer punto.');
    var c = { e: cierre.e - p1.e, n: cierre.n - p1.n };
    var out = puntos.map(function (p) {
      var f = Math.min(1, Math.max(0, (p.t - p1.t) / T)), k = 0.5 - f, q = {};
      for (var key in p) if (Object.prototype.hasOwnProperty.call(p, key)) q[key] = p[key];
      q.e = p.e + c.e * k; q.n = p.n + c.n * k;
      return q;
    });
    return { puntos: out, deriva: c, distancia: Math.hypot(c.e, c.n), minutos: T / 60000 };
  }

  /**
   * Dos vueltas: cada esquina medida dos veces (ya corregidas por cierre) se promedia. Si la segunda vuelta quedó toda
   * corrida (el GPS se movió parejo), eso no cambia distancias ni superficie: se separa ese corrimiento (el promedio
   * de las diferencias) y lo que queda es cuánto difiere la forma. Si cada medida yerra σ por coordenada, cada
   * diferencia yerra √2·σ y, quitando el corrimiento (2 incógnitas), Σ|d − d̄|² vale en promedio 4(n − 1)σ²;
   * así σ ≈ √(Σ|d − d̄|² / 4(n − 1)) y el promedio de dos, σ/√2.
   * @returns {{puntos, diferencias: number[], maxima, peor, promedioDif, corrimiento: {e, n, distancia}, sigma, sigmaPromedio}}
   *   diferencias: de forma, por esquina (m); peor: índice de la que más difiere
   */
  function combinarVueltas(v1, v2) {
    if (!Array.isArray(v1) || !Array.isArray(v2) || v1.length !== v2.length || v1.length < 2) throw new Error('Las dos vueltas deben tener las mismas esquinas.');
    var n = v1.length, D = [], me = 0, mn = 0;
    var pts = v1.map(function (a, i) {
      var b = v2[i];
      if (!a || !b || !num(a.e) || !num(a.n) || !num(b.e) || !num(b.n)) throw new Error('A la esquina ' + (i + 1) + ' le faltan coordenadas.');
      D.push({ e: b.e - a.e, n: b.n - a.n }); me += (b.e - a.e) / n; mn += (b.n - a.n) / n;
      var q = {};
      for (var key in a) if (Object.prototype.hasOwnProperty.call(a, key)) q[key] = a[key];
      q.e = (a.e + b.e) / 2; q.n = (a.n + b.n) / 2;
      if (num(a.z) && num(b.z)) q.z = (a.z + b.z) / 2;
      return q;
    });
    var s2 = 0, dif = D.map(function (d) { var x = Math.hypot(d.e - me, d.n - mn); s2 += x * x; return x; });
    var maxima = Math.max.apply(null, dif), sigma = Math.sqrt(s2 / (4 * (n - 1)));
    return { puntos: pts, diferencias: dif, maxima: maxima, peor: dif.indexOf(maxima),
      promedioDif: dif.reduce(function (x, y) { return x + y; }, 0) / n, corrimiento: { e: me, n: mn, distancia: Math.hypot(me, mn) },
      sigma: sigma, sigmaPromedio: sigma / Math.SQRT2 };
  }

  /**
   * Caminando o en vehículo: ¿se acepta esta posición? Se quitan las de precisión mucho peor que las del recorrido y
   * los saltos: avanzar más rápido de lo que se puede.
   * Qué tan rápido se puede: si el GPS da la velocidad (p.velocidad, m/s), sale del efecto Doppler de los satélites,
   * que en los teléfonos es exacta a centímetros por segundo aunque la posición yerre metros; se permite 1.5 veces la
   * mayor de las dos más 2 m/s (caminando ≈ 4 m/s, quieto 2 m/s, en camioneta a 36 km/h 17 m/s). Sin velocidad,
   * 4 m/s (caminar).
   */
  function aceptarCaminando(p, ultima, precisiones, opc) {
    opc = opc || {};
    var vmax = opc.vmax == null ? 4 : opc.vmax;
    if (!p || !num(p.e) || !num(p.n) || !num(p.precision)) return false;
    if (precisiones && precisiones.length >= 5 && p.precision > 2 * mediana(precisiones)) return false;
    if (ultima && num(ultima.t) && num(p.t) && p.t > ultima.t) {
      var vs = [p.velocidad, ultima.velocidad].filter(function (x) { return num(x) && x >= 0; });
      var lim = vs.length ? 1.5 * Math.max.apply(null, vs) + 2 : vmax;
      var v = Math.hypot(p.e - ultima.e, p.n - ultima.n) / ((p.t - ultima.t) / 1000);
      if (v > lim) return false;
    }
    return true;
  }

  return { K68: K68, sigmaDePrecision: sigmaDePrecision, plano: plano, promedio: promedio, sigmaPromedio: sigmaPromedio,
    estabilidad: estabilidad, corregirDeriva: corregirDeriva, combinarVueltas: combinarVueltas, aceptarCaminando: aceptarCaminando,
    mediana: mediana };
});
