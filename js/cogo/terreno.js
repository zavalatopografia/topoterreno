/*
 * COGO · Terreno
 * Geometría de un predio en coordenadas planas (UTM o locales, en metros): superficie, perímetro, si un punto
 * está dentro, el lindero más cercano y su nombre por orientación, distancia y dirección entre dos puntos, y
 * cómo unir puntos sueltos en una figura sin lados que se crucen.
 *
 * Los puntos son {n, e} (Norte = Y, Este = X). Para no perder milímetros con coordenadas UTM grandes, las
 * superficies se calculan con coordenadas relativas al primer vértice.
 *
 * Sin interfaz, sin internet. Se carga como <script> en la app y con require() en las pruebas.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.terreno = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function valido(p) { return p && Number.isFinite(p.n) && Number.isFinite(p.e); }
  function revisar(pts, minimo) {
    if (!Array.isArray(pts)) throw new Error('Faltan los vértices del terreno.');
    for (var i = 0; i < pts.length; i++) if (!valido(pts[i])) throw new Error('Al vértice ' + (i + 1) + ' le faltan coordenadas.');
    if (pts.length < minimo) throw new Error('Hacen falta al menos ' + minimo + ' puntos.');
  }

  /** Superficie con signo (positiva si los vértices van en sentido contrario a las manecillas, vistos en planta). */
  function superficieConSigno(pts) {
    revisar(pts, 3);
    var o = pts[0], s = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      s += (a.e - o.e) * (b.n - o.n) - (b.e - o.e) * (a.n - o.n);
    }
    return s / 2;
  }
  /** Superficie en m² (siempre positiva). */
  function superficie(pts) { return Math.abs(superficieConSigno(pts)); }

  /** Perímetro en m. cerrada = false para una línea abierta. */
  function perimetro(pts, cerrada) {
    revisar(pts, 2);
    var s = 0, n = pts.length, hasta = cerrada === false ? n - 1 : n;
    for (var i = 0; i < hasta; i++) s += distancia(pts[i], pts[(i + 1) % n]);
    return s;
  }

  function distancia(a, b) { return Math.hypot(b.e - a.e, b.n - a.n); }

  /** Azimut de cuadrícula de a hacia b, en grados [0, 360). null si es el mismo punto. */
  function azimut(a, b) {
    var de = b.e - a.e, dn = b.n - a.n;
    if (de === 0 && dn === 0) return null;
    var az = Math.atan2(de, dn) * 180 / Math.PI;
    if (az < 0) az += 360;
    return az >= 360 ? 0 : az;
  }

  /** Centro (centroide de área) del polígono. */
  function centroide(pts) {
    revisar(pts, 3);
    var o = pts[0], a = 0, cx = 0, cy = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      var x1 = p.e - o.e, y1 = p.n - o.n, x2 = q.e - o.e, y2 = q.n - o.n;
      var k = x1 * y2 - x2 * y1;
      a += k; cx += (x1 + x2) * k; cy += (y1 + y2) * k;
    }
    if (a === 0) { // figura sin área: promedio de los vértices
      var se = 0, sn = 0;
      pts.forEach(function (p) { se += p.e - o.e; sn += p.n - o.n; });
      return { e: o.e + se / pts.length, n: o.n + sn / pts.length };
    }
    return { e: o.e + cx / (3 * a), n: o.n + cy / (3 * a) };
  }

  /** Punto más cercano a p sobre el segmento a–b: {d, t (0 a 1), e, n}. */
  function alSegmento(p, a, b) {
    var de = b.e - a.e, dn = b.n - a.n, l2 = de * de + dn * dn;
    var t = l2 === 0 ? 0 : ((p.e - a.e) * de + (p.n - a.n) * dn) / l2;
    t = Math.max(0, Math.min(1, t));
    var q = { e: a.e + t * de, n: a.n + t * dn };
    return { d: distancia(p, q), t: t, e: q.e, n: q.n };
  }

  /**
   * ¿El punto está dentro del terreno? Regresa 'dentro', 'fuera' o 'lindero' (a menos de `tolerancia` m de un lado;
   * por omisión 1 mm).
   */
  function ubicar(p, pts, tolerancia) {
    revisar(pts, 3);
    if (!valido(p)) throw new Error('Falta la posición.');
    var tol = tolerancia == null ? 0.001 : tolerancia, dentro = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if (alSegmento(p, a, b).d <= tol) return 'lindero';
      if ((a.n > p.n) !== (b.n > p.n)) {
        var eCruce = a.e + (p.n - a.n) * (b.e - a.e) / (b.n - a.n);
        if (p.e < eCruce) dentro = !dentro;
      }
    }
    return dentro ? 'dentro' : 'fuera';
  }

  // Las 8 direcciones, como en una rosa de los vientos.
  var DIRECCIONES = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
  /** Nombre de la dirección de un azimut: 0° → 'norte', 45° → 'noreste'… (cada una abarca 45°). */
  function direccion(az) {
    if (!Number.isFinite(az)) return '';
    var a = ((az % 360) + 360) % 360;
    return DIRECCIONES[Math.floor((a + 22.5) / 45) % 8];
  }

  /**
   * Lindero (lado) más cercano a p. El nombre ("lindero norte") sale de la dirección en que queda ese lado visto
   * desde el centro del terreno, como se nombran las colindancias en una escritura.
   * @returns {{i, j, d, e, n, nombre, direccion}} i–j = vértices del lado; e, n = punto más cercano sobre él.
   */
  function linderoMasCercano(p, pts) {
    revisar(pts, 3);
    var c = centroide(pts), mejor = null;
    for (var i = 0; i < pts.length; i++) {
      var j = (i + 1) % pts.length, r = alSegmento(p, pts[i], pts[j]);
      if (!mejor || r.d < mejor.d) mejor = { i: i, j: j, d: r.d, e: r.e, n: r.n };
    }
    var medio = { e: (pts[mejor.i].e + pts[mejor.j].e) / 2, n: (pts[mejor.i].n + pts[mejor.j].n) / 2 };
    mejor.direccion = direccion(azimut(c, medio));
    mejor.nombre = 'lindero ' + mejor.direccion;
    return mejor;
  }

  /** Índice y distancia del punto de la lista más cercano a p: {i, d}. */
  function masCercano(p, lista) {
    var mejor = null;
    (lista || []).forEach(function (q, i) {
      if (!valido(q)) return;
      var d = distancia(p, q);
      if (!mejor || d < mejor.d) mejor = { i: i, d: d };
    });
    return mejor;
  }

  // ¿Se tocan los segmentos a–b y c–d (sin contar los extremos que comparten)?
  function orient(a, b, c) { return (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e); }
  function cruzan(a, b, c, d) {
    var o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
    return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
  }
  /** ¿El polígono (cerrado) tiene lados que se cruzan? */
  function seCruza(pts) {
    var n = pts.length;
    for (var i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        if (j === i + 1 || (i === 0 && j === n - 1)) continue; // lados vecinos
        if (cruzan(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
      }
    }
    return false;
  }

  /**
   * ¿Los puntos alcanzan para formar una figura? No si son menos de 3, si alguno se repite o si están casi en línea
   * recta (la figura sería una franja sin ancho: su superficie es menor que la de un rectángulo de 1 % del largo).
   */
  function formaFigura(pts) {
    if (!pts || pts.length < 3) return false;
    for (var i = 0; i < pts.length; i++) for (var j = i + 1; j < pts.length; j++) if (distancia(pts[i], pts[j]) < 1e-6) return false;
    var largo = 0;
    for (i = 0; i < pts.length; i++) for (j = i + 1; j < pts.length; j++) largo = Math.max(largo, distancia(pts[i], pts[j]));
    // se mide con los puntos ordenados alrededor de su centro: el orden en que se marcaron no importa aquí
    return superficie(porAngulo(pts).map(function (k) { return pts[k]; })) > 0.01 * largo * largo / 2;
  }

  // Índices de los puntos ordenados por su ángulo alrededor del promedio.
  function porAngulo(pts) {
    var c = { e: 0, n: 0 };
    pts.forEach(function (p) { c.e += p.e / pts.length; c.n += p.n / pts.length; });
    return pts.map(function (_, i) { return i; }).sort(function (a, b) {
      return Math.atan2(pts[a].n - c.n, pts[a].e - c.e) - Math.atan2(pts[b].n - c.n, pts[b].e - c.e);
    });
  }

  /**
   * "Unir puntos": el orden en que conviene unir los puntos para que ningún lado se cruce.
   * Si en el orden en que se marcaron la figura ya sale bien, se respeta. Si se cruzaría (los marcaron
   * salteados), se ordenan por su ángulo alrededor del centro. Regresa los índices en ese orden, o null si con
   * esos puntos no sale una figura (entonces la app deja las líneas abiertas y ofrece "Armar figura").
   */
  function unirPuntos(pts) {
    revisar(pts, 0);
    if (!formaFigura(pts)) return null;
    var orden = pts.map(function (_, i) { return i; });
    if (!seCruza(pts)) return orden;
    orden = porAngulo(pts);
    // que empiece en el punto 1 y siga el sentido en que se marcaron
    var k = orden.indexOf(0);
    orden = orden.slice(k).concat(orden.slice(0, k));
    if (orden.length > 2 && orden[1] > orden[orden.length - 1]) orden = [orden[0]].concat(orden.slice(1).reverse());
    var nuevo = orden.map(function (i) { return pts[i]; });
    return seCruza(nuevo) ? null : orden;
  }

  return {
    superficie: superficie, superficieConSigno: superficieConSigno, perimetro: perimetro, distancia: distancia,
    azimut: azimut, centroide: centroide, alSegmento: alSegmento, ubicar: ubicar, direccion: direccion,
    linderoMasCercano: linderoMasCercano, masCercano: masCercano, seCruza: seCruza, formaFigura: formaFigura,
    unirPuntos: unirPuntos, DIRECCIONES: DIRECCIONES
  };
});
