/*
 * Regla con la cámara: cuentas en 3D (sin interfaz).
 * Los puntos vienen de la realidad aumentada (WebXR / ARCore) en metros: {x, y, z}, con y hacia arriba.
 * Las matrices son de 4 × 4 en el orden de WebXR y WebGL (por columnas, Float32Array de 16).
 *   distancia(a, b)                 distancia en línea recta
 *   superficie(puntos)              superficie de la figura (plana) que forman, en m²
 *   proyectar(P, V, p, ancho, alto) dónde se ve un punto en la pantalla (para dibujar líneas y letreros)
 *   recortar(Va, Vb, cerca)         una línea que pasa por detrás del teléfono se corta en el plano de enfrente
 *   circulo(centro, normal, r, n)   puntos de un círculo sobre una superficie (la mira)
 *   cupo(registro, ahora, límites)  cuántos puntos gratis quedan hoy y en la semana
 *   elegir(plano, prof, tol)        qué punto usar: el de la superficie o el de la profundidad de la cámara
 *   aMundo(pose, c)                 punto de la cámara → mundo (pose = la matriz de la cámara)
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.regla = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function valido(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z); }
  function resta(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function cruz(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function largo(v) { return Math.hypot(v.x, v.y, v.z); }

  function distancia(a, b) {
    if (!valido(a) || !valido(b)) throw new Error('Faltan las coordenadas de un punto.');
    return largo(resta(b, a));
  }

  /**
   * Superficie de un polígono plano en 3D: la mitad del largo de la suma de productos cruz (relativos al primer
   * punto para no perder decimales). Si los puntos no están en un mismo plano, da la de su "sombra" sobre el plano
   * que mejor les queda. Menos de 3 puntos: 0.
   */
  function superficie(puntos) {
    var P = (puntos || []).filter(valido);
    if (P.length < 3) return 0;
    var o = P[0], s = { x: 0, y: 0, z: 0 };
    for (var i = 1; i < P.length - 1; i++) {
      var c = cruz(resta(P[i], o), resta(P[i + 1], o));
      s.x += c.x; s.y += c.y; s.z += c.z;
    }
    return largo(s) / 2;
  }

  /** M (por columnas) × [x, y, z, w] */
  function por(M, v) {
    return [
      M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12] * v[3],
      M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13] * v[3],
      M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14] * v[3],
      M[3] * v[0] + M[7] * v[1] + M[11] * v[2] + M[15] * v[3]
    ];
  }

  /** Punto del mundo → coordenadas de la cámara (V = matriz de vista, la inversa de la pose de la cámara). */
  function aCamara(V, p) { var r = por(V, [p.x, p.y, p.z, 1]); return { x: r[0], y: r[1], z: r[2] }; }

  /**
   * Punto en coordenadas de la cámara → pixeles de la pantalla (x a la derecha, y hacia abajo).
   * detras = true si queda detrás del teléfono (no se dibuja).
   */
  function aPantalla(P, c, ancho, alto) {
    var r = por(P, [c.x, c.y, c.z, 1]);
    if (r[3] <= 1e-9) return { x: NaN, y: NaN, detras: true };
    return { x: (r[0] / r[3] + 1) / 2 * ancho, y: (1 - r[1] / r[3]) / 2 * alto, detras: false };
  }
  function proyectar(P, V, p, ancho, alto) { return aPantalla(P, aCamara(V, p), ancho, alto); }

  /**
   * Corta una línea (en coordenadas de la cámara: se ve hacia −z) para que no pase por detrás del teléfono.
   * @returns {[a, b]|null} null si toda queda detrás
   */
  function recortar(a, b, cerca) {
    var lim = -(cerca || 0.05), da = a.z <= lim, db = b.z <= lim;
    if (da && db) return [a, b];
    if (!da && !db) return null;
    var t = (lim - a.z) / (b.z - a.z), q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: lim };
    return da ? [a, q] : [q, b];
  }

  /** n puntos de un círculo de radio r con centro en c, sobre el plano de normal dada. */
  function circulo(c, normal, r, n) {
    var nn = largo(normal) || 1, N = { x: normal.x / nn, y: normal.y / nn, z: normal.z / nn };
    var ref = Math.abs(N.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    var u = cruz(N, ref), lu = largo(u); u = { x: u.x / lu, y: u.y / lu, z: u.z / lu };
    var w = cruz(N, u), out = [];
    for (var i = 0; i < n; i++) {
      var t = 2 * Math.PI * i / n, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
      out.push({ x: c.x + u.x * cs + w.x * sn, y: c.y + u.y * cs + w.y * sn, z: c.z + u.z * cs + w.z * sn });
    }
    return out;
  }

  function inicioDelDia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

  /**
   * Puntos gratis: registro = horas (ms) en que se puso cada punto. "Hoy" es el día del calendario del teléfono;
   * "la semana" son los últimos 7 días contando hoy.
   * @returns {{hoy, semana, quedan}} quedan = cuántos se pueden poner ahora (lo menor de los dos límites)
   */
  function cupo(registro, ahora, limites) {
    limites = limites || { dia: 4, semana: 12 };
    var hoy0 = inicioDelDia(ahora), sem0 = hoy0 - 6 * 86400000;
    // 6 días antes de hoy a la medianoche (con cambio de horario la cuenta puede variar una hora: no importa aquí)
    var hoy = 0, semana = 0;
    (registro || []).forEach(function (t) {
      if (!Number.isFinite(t) || t > ahora.getTime()) return;
      if (t >= hoy0) hoy++;
      if (t >= sem0) semana++;
    });
    return { hoy: hoy, semana: semana, quedan: Math.max(0, Math.min(limites.dia - hoy, limites.semana - semana)) };
  }

  /** Punto en coordenadas de la cámara → mundo; pose = matriz de la cámara (la inversa de V). */
  function aMundo(pose, c) { return aCamara(pose, c); }

  /**
   * Como el iPhone con LiDAR, pero con la profundidad que calcula la cámara (ARCore): se compara el punto de la
   * superficie (un plano que el teléfono reconoce, y que a veces "alarga" más allá de lo que ve) con la profundidad
   * medida en el centro de la imagen.
   * @param {{x,y,z}|null} plano  el punto de la superficie en coordenadas de la cámara (se ve hacia −z)
   * @param {number|null} prof  la profundidad en el centro, en metros (0 o null = no hay)
   * @param {number} [tol=0.15]  diferencia relativa aceptada
   * @returns {{fuente: 'plano'|'profundidad'|null, p: {x,y,z}|null, diferencia: number|null}}
   *   Si están de acuerdo, el de la superficie (es más estable); si no, el de la profundidad; si solo hay uno, ese.
   */
  function elegir(plano, prof, tol) {
    tol = tol == null ? 0.15 : tol;
    var hayP = Number.isFinite(prof) && prof > 0.05;
    var hayS = plano && valido(plano) && plano.z < -0.05;
    var porProf = hayP ? { x: 0, y: 0, z: -prof } : null;
    if (!hayS && !hayP) return { fuente: null, p: null, diferencia: null };
    if (!hayS) return { fuente: 'profundidad', p: porProf, diferencia: null };
    if (!hayP) return { fuente: 'plano', p: plano, diferencia: null };
    var dif = (-plano.z - prof) / prof;
    return Math.abs(dif) <= tol ? { fuente: 'plano', p: plano, diferencia: dif } : { fuente: 'profundidad', p: porProf, diferencia: dif };
  }

  return { distancia: distancia, superficie: superficie, proyectar: proyectar, aCamara: aCamara, aPantalla: aPantalla,
    recortar: recortar, circulo: circulo, cupo: cupo, elegir: elegir, aMundo: aMundo };
});
