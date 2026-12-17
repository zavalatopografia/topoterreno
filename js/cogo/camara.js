/*
 * COGO · Medir con la cámara: las cuentas de cada herramienta (sin interfaz).
 * Los puntos vienen de la realidad aumentada en metros {x, y, z}, con y hacia arriba (como WebXR y ARCore).
 *   angulo(vertice, a, b)                  ángulo en la esquina, en grados (0 a 180)
 *   escuadra(grados, tol)                  ¿está a escuadra (90°)? y cuánto le falta o le sobra
 *   alturaEnVertical(base, origen, dir)    altura de lo que se apunta, sobre la vertical de un punto de la base
 *   volumenPrisma(base, altura)            volumen de una caja, cuarto, cisterna o losa: superficie × altura
 *   largoCamino(puntos)                    largo de un camino de varios tramos
 *   plano2D(puntos, desde)                 la figura vista de frente (para dibujarla): x, y en metros
 *   repetida(a1, b1, a2, b2)               ¿una medida es la misma que otra, tomada otra vez? (para promediar)
 *   resumen(medidas)                       promedio, mínima, máxima y cuánto variaron
 *   elevacion(beta, gamma)                 hacia dónde ve la cámara: grados sobre (+) o bajo (−) el horizonte
 *   alturaPorAngulos(d, base, punta)       altura con la inclinación: d × (tan punta − tan base)
 *   distanciaPorAltura(h, base)            distancia horizontal a la base sabiendo a qué altura está el teléfono
 *   pxPorMm(px, mm)                        regla en pantalla: cuántos puntos de la pantalla son un milímetro
 * De dónde salen (investigación, 2026-12):
 *  - Altura: como Medida del iPhone y ARuler, la punta es el punto de la vertical de la base más cercano a la línea
 *    de vista (la recta del centro de la cámara). Así sirve aunque arriba no haya superficie (un poste, un árbol).
 *    Mirando casi en la misma dirección que la vertical la cuenta se vuelve inestable: se avisa.
 *  - Altura de lejos (sin realidad aumentada): la nivelación trigonométrica de siempre (clisímetro de los forestales):
 *    con la distancia horizontal d a la base, H = d·(tan αpunta − tan αbase). Si no se sabe d, con el teléfono a una
 *    altura h conocida sobre piso parejo: d = h / tan(−αbase).
 *  - Hacia dónde ve la cámara: con la orientación del teléfono (alfa, beta, gamma, en ese orden: Z-X'-Y''), el eje
 *    de la pantalla en el mundo tiene componente vertical cos β·cos γ; la cámara de atrás ve al revés.
 *  - Regla en pantalla: el navegador no sabe cuánto mide un punto de la pantalla de verdad; se calibra con una
 *    tarjeta del tamaño de las de banco (ISO/IEC 7810 ID-1: 85.60 × 53.98 mm, igual en todo el mundo).
 */
(function (raiz, fabrica) {
  var regla = typeof module === 'object' && module.exports ? require('./regla.js') : raiz.COGO.regla;
  var modulo = fabrica(regla);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.camara = modulo; }
})(typeof self !== 'undefined' ? self : this, function (regla) {
  'use strict';

  var ARRIBA = { x: 0, y: 1, z: 0 };
  var TARJETA_MM = 85.6, TARJETA_ALTO_MM = 53.98;
  var GRADO = Math.PI / 180;

  function valido(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z); }
  function num(x) { return typeof x === 'number' && Number.isFinite(x); }
  function resta(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function suma(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function por(v, k) { return { x: v.x * k, y: v.y * k, z: v.z * k }; }
  function punto(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cruz(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function largo(v) { return Math.hypot(v.x, v.y, v.z); }
  function unitario(v) { var l = largo(v); return l > 1e-12 ? por(v, 1 / l) : null; }
  function revisar(ps) { ps.forEach(function (p) { if (!valido(p)) throw new Error('Faltan las coordenadas de un punto.'); }); }

  /**
   * Ángulo en la esquina (vértice) entre las rectas hacia a y hacia b, en grados de 0 a 180.
   * Con atan2(|u×v|, u·v): exacto también cerca de 0° y de 180° (el arco coseno pierde decimales ahí).
   */
  function angulo(vertice, a, b) {
    revisar([vertice, a, b]);
    var u = resta(a, vertice), v = resta(b, vertice);
    if (largo(u) < 1e-9 || largo(v) < 1e-9) throw new Error('Los tres puntos deben ser distintos: la esquina y un punto de cada lado.');
    return Math.atan2(largo(cruz(u, v)), punto(u, v)) / GRADO;
  }

  /** ¿A escuadra (90°)? tol en grados (1° por omisión). diferencia = grados − 90 (+ abierto, − cerrado). */
  function escuadra(grados, tol) {
    if (!num(grados)) throw new Error('Falta el ángulo.');
    tol = tol == null ? 1 : tol;
    var d = grados - 90;
    return { diferencia: d, aEscuadra: Math.abs(d) <= tol };
  }

  /**
   * Altura sobre la vertical de la base: el punto de la vertical que pasa por la base más cercano a la línea de vista
   * (de origen = la cámara, en la dirección dir). Cuentas de las rectas más cercanas (D. Sunday, "Distance between
   * lines"): con w = base − origen, b = arriba·d, d1 = arriba·w, e = d·w, t = (b·e − d1) / (1 − b²).
   * @returns {{altura, punto, separacion, delante, inestable}|null}  altura en m (negativa si queda abajo de la base);
   *   separacion = qué tan lejos pasa la línea de vista de la vertical (m); delante = el punto queda frente a la cámara;
   *   inestable = se ve casi en la dirección de la vertical (a menos de 10°). null si faltan datos.
   */
  function alturaEnVertical(base, origen, dir) {
    if (!valido(base) || !valido(origen) || !valido(dir)) return null;
    var d = unitario(dir); if (!d) return null;
    var w = resta(base, origen), b = punto(ARRIBA, d), d1 = punto(ARRIBA, w), e = punto(d, w);
    var den = 1 - b * b;
    if (den < 1e-12) return { altura: null, punto: null, separacion: null, delante: false, inestable: true };
    var t = (b * e - d1) / den, s = (e - b * d1) / den;
    var p = suma(base, por(ARRIBA, t)), q = suma(origen, por(d, s));
    return { altura: t, punto: p, separacion: largo(resta(p, q)), delante: s > 0, inestable: den < Math.pow(Math.sin(10 * GRADO), 2) };
  }

  /** Volumen de un prisma: la superficie de la base (plana) × la altura, en m³. */
  function volumenPrisma(base, altura) {
    if (!num(altura)) throw new Error('Falta la altura.');
    var P = (base || []).filter(valido);
    if (P.length < 3) throw new Error('La base necesita al menos 3 esquinas.');
    return regla.superficie(P) * Math.abs(altura);
  }

  /** Largo de un camino de varios tramos (suma de cada tramo en línea recta). */
  function largoCamino(puntos) {
    var P = (puntos || []).filter(valido), s = 0;
    for (var i = 1; i < P.length; i++) s += largo(resta(P[i], P[i - 1]));
    return s;
  }

  /**
   * Ángulos interiores de una figura cerrada ya vista de frente ({x, y}, de plano2D), en grados y en el orden de sus
   * esquinas. La esquina que entra (una L) pasa de 180°. Sirve para decir si cada esquina está a escuadra.
   * La suma siempre da (n − 2) × 180°.
   */
  function angulosInteriores(q) {
    var n = (q || []).length, doble = 0;
    if (n < 3) throw new Error('Una figura necesita 3 esquinas o más.');
    for (var i = 0; i < n; i++) {
      if (!num(q[i].x) || !num(q[i].y)) throw new Error('Faltan coordenadas de una esquina.');
      doble += q[i].x * q[(i + 1) % n].y - q[(i + 1) % n].x * q[i].y;
    }
    if (doble === 0) throw new Error('Las esquinas están en línea: no es una figura.');
    return q.map(function (v, i) {
      var a = q[(i - 1 + n) % n], b = q[(i + 1) % n];
      var ux = a.x - v.x, uy = a.y - v.y, wx = b.x - v.x, wy = b.y - v.y;
      var ang = Math.atan2(Math.abs(ux * wy - uy * wx), ux * wx + uy * wy) / GRADO;
      var giro = (v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x);   // dobla hacia el mismo lado que la figura o al otro
      return giro * doble >= 0 ? ang : 360 - ang;
    });
  }

  /**
   * La figura vista de frente, para dibujarla sin deformarla (las medidas en el dibujo son las de verdad).
   * Plano de la figura con la normal de Newell (la suma de productos cruz). En el piso se ve desde arriba; en una
   * pared, con lo de arriba hacia arriba y desde el lado de "desde" (la cámara), para que no salga al revés.
   * Dos puntos o puntos en línea: sobre su recta.
   * @returns {{puntos: {x, y}[], normal, tipo: 'piso'|'pared'|'linea'}}
   */
  function plano2D(puntos, desde) {
    var P = (puntos || []).filter(valido);
    if (!P.length) return { puntos: [], normal: null, tipo: 'linea' };
    var o = P[0], n = { x: 0, y: 0, z: 0 };
    for (var i = 1; i < P.length - 1; i++) { var c = cruz(resta(P[i], o), resta(P[i + 1], o)); n = suma(n, c); }
    var lejos = P.reduce(function (m, p) { var l = largo(resta(p, o)); return l > m.l ? { p: p, l: l } : m; }, { p: o, l: 0 });
    var N = largo(n) > 1e-9 * Math.max(1e-6, lejos.l * lejos.l) ? unitario(n) : null;
    var u, v, tipo;
    if (!N) {   // en línea: x a lo largo, y = 0
      u = lejos.l > 0 ? unitario(resta(lejos.p, o)) : { x: 1, y: 0, z: 0 };
      return { puntos: P.map(function (p) { return { x: punto(resta(p, o), u), y: 0 }; }), normal: null, tipo: 'linea' };
    }
    if (Math.abs(N.y) >= 0.7) {   // piso o techo: desde arriba, x a lo largo del primer lado
      if (N.y < 0) N = por(N, -1);
      var lado = null;
      for (var k = 1; k < P.length && !lado; k++) { var r = resta(P[k], o); lado = unitario(resta(r, por(N, punto(r, N)))); }
      u = lado || { x: 1, y: 0, z: 0 }; v = cruz(N, u); tipo = 'piso';
    } else {                      // pared: lo de arriba hacia arriba, vista desde la cámara
      if (valido(desde) && punto(resta(desde, o), N) < 0) N = por(N, -1);
      v = unitario(resta(ARRIBA, por(N, punto(ARRIBA, N)))); u = cruz(v, N); tipo = 'pared';
    }
    return { puntos: P.map(function (p) { var r = resta(p, o); return { x: punto(r, u), y: punto(r, v) }; }), normal: N, tipo: tipo };
  }

  /**
   * ¿La medida a2–b2 es otra vez la medida a1–b1 (en cualquier sentido)? Las puntas deben coincidir a lo más
   * max(tolMin, tolRel × largo): 5 cm o 10 % por omisión. Sirve para promediar sin pedir nada más.
   */
  function repetida(a1, b1, a2, b2, opc) {
    if (![a1, b1, a2, b2].every(valido)) return false;
    opc = opc || {};
    var L = largo(resta(b1, a1)), tol = Math.max(opc.tolMin == null ? 0.05 : opc.tolMin, (opc.tolRel == null ? 0.1 : opc.tolRel) * L);
    function d(p, q) { return largo(resta(p, q)); }
    return (d(a1, a2) <= tol && d(b1, b2) <= tol) || (d(a1, b2) <= tol && d(b1, a2) <= tol);
  }

  /** Promedio de varias medidas de lo mismo: {promedio, minima, maxima, rango, n}. */
  function resumen(medidas) {
    var m = (medidas || []).filter(num);
    if (!m.length) throw new Error('No hay medidas para promediar.');
    var s = m.reduce(function (a, b) { return a + b; }, 0), mn = Math.min.apply(null, m), mx = Math.max.apply(null, m);
    return { promedio: s / m.length, minima: mn, maxima: mx, rango: mx - mn, n: m.length };
  }

  /**
   * Hacia dónde ve la cámara de atrás, en grados sobre (+) o bajo (−) el horizonte, con la orientación del teléfono
   * (beta y gamma del navegador, en grados). Teléfono parado: 0°. Acostado con la pantalla hacia arriba: −90°.
   */
  function elevacion(beta, gamma) {
    if (!num(beta) || !num(gamma)) return null;
    var s = -Math.cos(beta * GRADO) * Math.cos(gamma * GRADO);
    return Math.asin(Math.max(-1, Math.min(1, s))) / GRADO;
  }

  function revisarAngulo(a, que) {
    if (!num(a)) throw new Error('Falta el ángulo de ' + que + '.');
    if (Math.abs(a) >= 89) throw new Error('El teléfono está casi vertical al apuntar a ' + que + ': aléjate para verlo más de frente.');
  }
  /** Altura con la inclinación: d × (tan αpunta − tan αbase). d = distancia horizontal a la base, en metros. */
  function alturaPorAngulos(d, base, puntaAng) {
    if (!num(d) || d <= 0) throw new Error('Escribe la distancia a la base (un número mayor que cero).');
    revisarAngulo(base, 'la base'); revisarAngulo(puntaAng, 'la punta');
    var h = d * (Math.tan(puntaAng * GRADO) - Math.tan(base * GRADO));
    if (!(h > 0)) throw new Error('La punta debe quedar más arriba que la base: apunta primero abajo y luego arriba.');
    return h;
  }
  /** Distancia horizontal a la base con el teléfono a h metros del piso (piso parejo): h / tan(−αbase). */
  function distanciaPorAltura(h, base) {
    if (!num(h) || h <= 0) throw new Error('Escribe a qué altura sostienes el teléfono (un número mayor que cero).');
    revisarAngulo(base, 'la base');
    if (base > -1) throw new Error('Para saber la distancia, la base debe quedar más abajo que el teléfono: apunta hacia abajo, al pie.');
    return h / Math.tan(-base * GRADO);
  }

  /** Regla en pantalla: puntos de pantalla por milímetro, con algo de medida conocida (la tarjeta: 85.6 mm). */
  function pxPorMm(px, mm) {
    if (!num(px) || px <= 0) throw new Error('Mueve las líneas a las orillas de la tarjeta.');
    mm = mm == null ? TARJETA_MM : mm;
    if (!num(mm) || mm <= 0) throw new Error('Falta cuánto mide de verdad.');
    return px / mm;
  }

  return { ARRIBA: ARRIBA, TARJETA_MM: TARJETA_MM, TARJETA_ALTO_MM: TARJETA_ALTO_MM,
    angulo: angulo, escuadra: escuadra, alturaEnVertical: alturaEnVertical, volumenPrisma: volumenPrisma, largoCamino: largoCamino,
    plano2D: plano2D, angulosInteriores: angulosInteriores, repetida: repetida, resumen: resumen, elevacion: elevacion, alturaPorAngulos: alturaPorAngulos,
    distanciaPorAltura: distanciaPorAltura, pxPorMm: pxPorMm };
});
