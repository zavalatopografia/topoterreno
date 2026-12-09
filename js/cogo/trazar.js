/*
 * COGO · Trazar (replanteo sencillo)
 * Las esquinas de una figura que se quiere marcar en el terreno: se toma el punto donde empieza y otro punto en la
 * dirección del primer lado (como se tiende el hilo entre dos estacas), y con las medidas salen las demás esquinas.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.trazar = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RAD = Math.PI / 180;
  function positivo(v, que) { if (!Number.isFinite(v) || v <= 0) throw new Error('Falta ' + que + ' (en metros, mayor que cero).'); }
  function ok(p) { return p && Number.isFinite(p.e) && Number.isFinite(p.n); }

  /** Punto a una distancia y azimut de otro. */
  function polar(o, az, d) { return { e: o.e + d * Math.sin(az * RAD), n: o.n + d * Math.cos(az * RAD) }; }

  /** Azimut de la base: del punto de inicio hacia el punto que marca la dirección. */
  function direccionBase(inicio, haciaDonde) {
    if (!ok(inicio) || !ok(haciaDonde)) throw new Error('Faltan los dos puntos de la base.');
    var de = haciaDonde.e - inicio.e, dn = haciaDonde.n - inicio.n;
    if (Math.hypot(de, dn) < 0.5) throw new Error('El punto de dirección está muy cerca del inicio. Aléjate al menos unos pasos sobre la línea del primer lado.');
    var az = Math.atan2(de, dn) / RAD;
    return az < 0 ? az + 360 : az;
  }

  /**
   * Rectángulo: el primer lado (largo) sale del inicio hacia el azimut de la base; el segundo (ancho) hacia la
   * derecha o la izquierda de quien está en el inicio mirando por la base.
   * @returns {{e, n}[]} las 4 esquinas: inicio, fin del largo, esquina opuesta, fin del ancho
   */
  function rectangulo(inicio, az, largo, ancho, lado) {
    if (!ok(inicio)) throw new Error('Falta el punto de inicio.');
    positivo(largo, 'el largo'); positivo(ancho, 'el ancho');
    if (lado !== 'derecha' && lado !== 'izquierda') throw new Error('Elige si el ancho va a la derecha o a la izquierda.');
    var azAncho = az + (lado === 'derecha' ? 90 : -90);
    var b = polar(inicio, az, largo), d = polar(inicio, azAncho, ancho);
    return [{ e: inicio.e, n: inicio.n }, b, polar(b, azAncho, ancho), d];
  }

  /** Línea recta (una barda): el inicio y el punto a `largo` m sobre la base. */
  function linea(inicio, az, largo) {
    if (!ok(inicio)) throw new Error('Falta el punto de inicio.');
    positivo(largo, 'el largo');
    return [{ e: inicio.e, n: inicio.n }, polar(inicio, az, largo)];
  }

  return { polar: polar, direccionBase: direccionBase, rectangulo: rectangulo, linea: linea };
});
