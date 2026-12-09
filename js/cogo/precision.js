/*
 * COGO · Precisión de una medición con GPS
 * Cuánto puede variar la superficie de un terreno medido con GPS por el error de cada esquina.
 *
 * Fórmula de propagación de errores para la superficie de un polígono (Chrisman y Yandell, "Effects of point error
 * on area calculations", Surveying and Mapping 48(4), 1988): si cada vértice tiene un error σ en Este y en Norte,
 * independiente de los demás,  σ_A² = σ²/4 · Σ |P(i+1) − P(i−1)|².
 * El GPS del teléfono yerra 3 a 5 m; un receptor RTK fijo, 1 a 3 cm.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.precision = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Desviación estándar de la superficie (m²) con error σ (m) por coordenada en cada vértice. */
  function sigmaSuperficie(pts, sigma) {
    if (!pts || pts.length < 3) throw new Error('Hacen falta al menos 3 puntos.');
    if (!(sigma >= 0)) throw new Error('Falta el error de las posiciones.');
    var n = pts.length, s = 0;
    for (var i = 0; i < n; i++) {
      var a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      s += (b.e - a.e) * (b.e - a.e) + (b.n - a.n) * (b.n - a.n);
    }
    return sigma / 2 * Math.sqrt(s);
  }

  /**
   * Qué tan confiable es la superficie: 'bien' (variación ≤ 5 %), 'aproximada' (≤ 25 %) o 'chico' (el terreno es
   * demasiado chico para el error del GPS). El rango es de ±2σ (≈ 95 %).
   * @returns {{superficie, sigma, minimo, maximo, relativa, nivel}}
   */
  function evaluar(superficie, pts, sigma) {
    var s = sigmaSuperficie(pts, sigma), rel = superficie > 0 ? s / superficie : Infinity;
    return {
      superficie: superficie, sigma: s, minimo: Math.max(0, superficie - 2 * s), maximo: superficie + 2 * s, relativa: rel,
      nivel: rel <= 0.05 ? 'bien' : rel <= 0.25 ? 'aproximada' : 'chico'
    };
  }

  /**
   * Lado mínimo de un terreno cuadrado para que la superficie varíe a lo más `relativa` (por omisión 10 %) con un
   * error σ por coordenada. Para un cuadrado de lado L, σ_A = σ·√2·L, así que L = σ·√2 / relativa.
   */
  function ladoMinimo(sigma, relativa) { return sigma * Math.SQRT2 / (relativa || 0.1); }

  /** Promedio de varias posiciones {e, n, z?} y su dispersión horizontal (m). */
  function promediar(lista) {
    var v = (lista || []).filter(function (p) { return p && Number.isFinite(p.e) && Number.isFinite(p.n); });
    if (!v.length) return null;
    var o = v[0], se = 0, sn = 0, sz = 0, nz = 0;
    v.forEach(function (p) { se += p.e - o.e; sn += p.n - o.n; if (Number.isFinite(p.z)) { sz += p.z; nz++; } });
    var me = se / v.length, mn = sn / v.length, d = 0;
    v.forEach(function (p) { var de = p.e - o.e - me, dn = p.n - o.n - mn; d += de * de + dn * dn; });
    return { e: o.e + me, n: o.n + mn, z: nz ? sz / nz : null, cuantas: v.length,
      dispersion: v.length > 1 ? Math.sqrt(d / (v.length - 1)) : 0 };
  }

  return { sigmaSuperficie: sigmaSuperficie, evaluar: evaluar, ladoMinimo: ladoMinimo, promediar: promediar };
});
