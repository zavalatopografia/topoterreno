/*
 * COGO · Medir con cinta
 * Superficie de un terreno medido con cinta: los lados y las diagonales que salen del punto 1 lo dividen en
 * triángulos (triangulación en abanico), y cada triángulo se resuelve con la fórmula de Herón. Es como se mide un
 * predio sin aparatos: con solo los lados no basta (un cuadrilátero se puede "aplastar" sin cambiar sus lados).
 *
 * Herón se calcula con la forma estable de W. Kahan ("Miscalculating Area and Angles of a Needle-like Triangle",
 * 2014), que no pierde exactitud con triángulos muy delgados.
 *
 * Un cuadrado o rectángulo también se puede sin diagonal (escuadra): se supone la esquina 2 a 90°.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.cinta = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function positivo(v, que) {
    if (!Number.isFinite(v) || v <= 0) throw new Error('Falta ' + que + ' (un número mayor que cero, en metros).');
  }

  /** Superficie de un triángulo con sus tres lados (Herón, forma de Kahan). */
  function heron(a, b, c) {
    positivo(a, 'un lado'); positivo(b, 'un lado'); positivo(c, 'un lado');
    var l = [a, b, c].sort(function (x, y) { return y - x; });
    a = l[0]; b = l[1]; c = l[2];
    var k = c - (a - b);
    if (k < 0) throw new Error('Los lados ' + fmt(a) + ', ' + fmt(b) + ' y ' + fmt(c) + ' m no forman un triángulo: ' +
      'el más largo mide más que los otros dos juntos. Revisa la medida.');
    return Math.sqrt((a + (b + c)) * k * (c + (a - b)) * (a + (b - c))) / 4;
  }
  function fmt(v) { return String(Math.round(v * 1000) / 1000); }

  /**
   * Terreno de n lados medido con cinta.
   * @param {number[]} lados  n medidas: lados[0] = del punto 1 al 2, lados[1] = del 2 al 3, …, lados[n-1] = del n al 1.
   * @param {number[]} diagonales  n-3 medidas desde el punto 1: diagonales[0] = del 1 al 3, [1] = del 1 al 4, …
   *   (un triángulo no lleva diagonales; un cuadrilátero, una).
   * @returns {{puntos: {e, n}[], superficie, perimetro, triangulos: {vertices: number[], lados: number[], superficie}[]}}
   *   Los puntos son un croquis a escala: el 1 en (0, 0) y el 2 hacia el Este; la figura va en sentido contrario a
   *   las manecillas. Las diagonales deben ir por dentro del terreno.
   */
  function figura(lados, diagonales) {
    if (!Array.isArray(lados) || lados.length < 3) throw new Error('Hacen falta al menos 3 lados.');
    var n = lados.length;
    diagonales = diagonales || [];
    if (diagonales.length !== n - 3) {
      throw new Error('Con ' + n + ' lados hacen falta ' + (n - 3) + (n - 3 === 1 ? ' diagonal' : ' diagonales') + ' desde el punto 1.');
    }
    lados.forEach(function (v, i) { positivo(v, 'el lado ' + (i + 1) + '–' + (i + 2 > n ? 1 : i + 2)); });
    diagonales.forEach(function (v, i) { positivo(v, 'la diagonal 1–' + (i + 3)); });

    // distancia del punto 1 a cada vértice k (índice desde 0)
    function desde1(k) { return k === 1 ? lados[0] : k === n - 1 ? lados[n - 1] : diagonales[k - 2]; }
    var pts = [{ e: 0, n: 0 }, { e: lados[0], n: 0 }], tris = [], total = 0;
    for (var k = 2; k < n; k++) {
      var r0 = desde1(k - 1), s = lados[k - 1], r1 = desde1(k);
      var area = heron(r0, s, r1);
      tris.push({ vertices: [0, k - 1, k], lados: [r0, s, r1], superficie: area });
      total += area;
      // el vértice k: a r1 del punto 1 y a s del vértice k-1, a la izquierda de la línea 1 → k-1
      var p = pts[k - 1], d = r0;
      var a = (r1 * r1 - s * s + d * d) / (2 * d);
      var h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
      var ue = p.e / d, un = p.n / d;
      pts.push({ e: a * ue - h * un, n: a * un + h * ue });
    }
    var per = lados.reduce(function (x, y) { return x + y; }, 0);
    return { puntos: pts, superficie: total, perimetro: per, triangulos: tris };
  }

  /**
   * Comprobación con una medida de más (por ejemplo la otra diagonal): compara lo que mide en el croquis con lo
   * que se midió en campo. @returns {{calculada, medida, diferencia}}
   */
  function comprobar(puntos, i, j, medida) {
    positivo(medida, 'la medida de comprobación');
    if (!puntos[i] || !puntos[j] || i === j) throw new Error('Elige dos puntos distintos del terreno.');
    var c = Math.hypot(puntos[j].e - puntos[i].e, puntos[j].n - puntos[i].n);
    return { calculada: c, medida: medida, diferencia: medida - c };
  }

  /**
   * Cuadrilátero sin diagonal medida, con la esquina 2 a escuadra (90°), como un cuadrado o un rectángulo:
   * la diagonal 1–3 sale de Pitágoras con los lados 1–2 y 2–3. Si los lados opuestos no miden igual, la figura no es
   * un rectángulo y la superficie puede salir mal: "diferencia" dice cuánto difieren (lo mayor de los dos pares).
   * @param {number[]} lados  los 4 lados: 1–2, 2–3, 3–4, 4–1
   * @returns {{diagonal, diferencia}}
   */
  function escuadra(lados) {
    if (!Array.isArray(lados) || lados.length !== 4) throw new Error('Sin diagonal solo se puede con 4 lados (un cuadrado o un rectángulo).');
    lados.forEach(function (v, i) { positivo(v, 'el lado ' + (i + 1) + '–' + (i + 2 > 4 ? 1 : i + 2)); });
    return { diagonal: Math.hypot(lados[0], lados[1]),
      diferencia: Math.max(Math.abs(lados[0] - lados[2]), Math.abs(lados[1] - lados[3])) };
  }

  return { heron: heron, figura: figura, comprobar: comprobar, escuadra: escuadra };
});
