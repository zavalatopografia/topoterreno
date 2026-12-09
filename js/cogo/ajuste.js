/*
 * COGO · Ajustar el plano a mojoneras encontradas ("Estoy aquí")
 * Como la localización de Carlson o la calibración de Trimble, pero sin cambiar la escala del plano:
 *  - con 1 mojonera se traslada el plano completo para que coincida con ella;
 *  - con 2 mojoneras se traslada y se gira (transformación rígida, por mínimos cuadrados: el centro de las dos del
 *    plano va al centro de las dos medidas y el giro es la diferencia de azimuts). Se informa la diferencia de
 *    distancia entre las dos mojoneras: si es grande, alguna no es la que dice el plano (o la escala es otra).
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.ajuste = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function ok(p) { return p && Number.isFinite(p.e) && Number.isFinite(p.n); }

  /**
   * @param {{plano: {e, n}, medido: {e, n}}[]} pares  1 o 2 mojoneras: dónde dice el plano y dónde se midió
   * @returns {{giro, de, dn, centro: {e, n}, destino: {e, n}, diferenciaDistancia: number|null, residuos: number[]}}
   *   giro en grados (sentido de las manecillas, como los azimuts).
   */
  function calcular(pares) {
    if (!Array.isArray(pares) || pares.length < 1 || pares.length > 2) throw new Error('El ajuste se hace con 1 o 2 mojoneras.');
    pares.forEach(function (p, i) { if (!ok(p.plano) || !ok(p.medido)) throw new Error('A la mojonera ' + (i + 1) + ' le faltan coordenadas.'); });
    if (pares.length === 1) {
      var p = pares[0];
      return { giro: 0, centro: { e: p.plano.e, n: p.plano.n }, destino: { e: p.medido.e, n: p.medido.n },
        de: p.medido.e - p.plano.e, dn: p.medido.n - p.plano.n, diferenciaDistancia: null, residuos: [0] };
    }
    var a = pares[0], b = pares[1];
    var dP = Math.hypot(b.plano.e - a.plano.e, b.plano.n - a.plano.n), dM = Math.hypot(b.medido.e - a.medido.e, b.medido.n - a.medido.n);
    if (dP < 0.01 || dM < 0.01) throw new Error('Las dos mojoneras están demasiado juntas para calcular el giro. Usa dos que estén lejos una de otra.');
    var azP = Math.atan2(b.plano.e - a.plano.e, b.plano.n - a.plano.n), azM = Math.atan2(b.medido.e - a.medido.e, b.medido.n - a.medido.n);
    var giro = (azM - azP) * 180 / Math.PI;
    giro = ((giro % 360) + 360) % 360; if (giro > 180) giro -= 360;
    var centro = { e: (a.plano.e + b.plano.e) / 2, n: (a.plano.n + b.plano.n) / 2 };
    var destino = { e: (a.medido.e + b.medido.e) / 2, n: (a.medido.n + b.medido.n) / 2 };
    var r = { giro: giro, centro: centro, destino: destino, de: destino.e - centro.e, dn: destino.n - centro.n, diferenciaDistancia: dM - dP };
    r.residuos = pares.map(function (p) { var q = aplicar(r, p.plano); return Math.hypot(p.medido.e - q.e, p.medido.n - q.n); });
    return r;
  }

  /** Aplica el ajuste a un punto del plano. */
  function aplicar(aj, p) {
    var t = aj.giro * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    var x = p.e - aj.centro.e, y = p.n - aj.centro.n;
    // giro en sentido de las manecillas visto en planta (Este = x, Norte = y)
    return { e: aj.destino.e + x * c + y * s, n: aj.destino.n - x * s + y * c };
  }

  return { calcular: calcular, aplicar: aplicar };
});
