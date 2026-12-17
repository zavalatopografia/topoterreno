/*
 * COGO · Reparto de un terreno
 * Parte un terreno en varias partes con líneas paralelas entre sí, como se hace al repartir una herencia o vender
 * una fracción:
 *   - sentido 'frente': cada parte da a la calle (las líneas van del frente hacia el fondo, perpendiculares al frente);
 *   - sentido 'fondo':  una parte detrás de otra (las líneas van paralelas al frente; la parte 1 queda en el frente).
 * Las partes pueden ser iguales (partes: N) o de superficies dadas (superficies: [m², …]; lo que sobra es la última).
 *
 * Cada línea se busca por bisección (200 iteraciones: queda exacta a nanómetros) recortando el terreno con un
 * semiplano. Se calcula con coordenadas relativas al primer vértice para no perder decimales con UTM.
 * Para marcar el reparto con cinta, cada estaca dice en qué lindero cae y a cuántos metros de qué esquina.
 *
 * Convención: n = Norte (Y), e = Este (X). Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.reparto = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_PARTES = 100;

  function areaFirmada(p) {
    var s = 0;
    for (var i = 0; i < p.length; i++) { var a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; }
    return s / 2;
  }

  function preparar(vertices) {
    if (!Array.isArray(vertices) || vertices.length < 3) throw new Error('El terreno necesita al menos 3 esquinas.');
    var o = vertices[0];
    var p = vertices.map(function (v, i) {
      var nombre = v && v.nombre != null && String(v.nombre).trim() ? String(v.nombre).trim() : String(i + 1);
      if (!v || !Number.isFinite(v.n) || !Number.isFinite(v.e)) throw new Error('Faltan las coordenadas de la esquina ' + nombre + '.');
      return { x: v.e - o.e, y: v.n - o.n, nombre: nombre, i: i };
    });
    var total = Math.abs(areaFirmada(p));
    if (!(total > 0)) throw new Error('Las esquinas no encierran una superficie.');
    return { p: p, origen: o, total: total };
  }

  /** Recorta el polígono al semiplano dx·x + dy·y ≤ c (Sutherland–Hodgman). Los cruces quedan marcados como nuevos. */
  function recortar(p, dx, dy, c) {
    var out = [];
    for (var i = 0; i < p.length; i++) {
      var P = p[i], Q = p[(i + 1) % p.length];
      var fp = dx * P.x + dy * P.y - c, fq = dx * Q.x + dy * Q.y - c;
      if (fp <= 0) out.push(P);
      if ((fp < 0 && fq > 0) || (fq < 0 && fp > 0)) {
        var t = fp / (fp - fq);
        out.push({ x: P.x + t * (Q.x - P.x), y: P.y + t * (Q.y - P.y), nuevo: true });
      }
    }
    return out;
  }
  function areaHasta(p, dx, dy, c) { var r = recortar(p, dx, dy, c); return r.length >= 3 ? Math.abs(areaFirmada(r)) : 0; }

  function biseccion(f, lo, hi, objetivo) {
    for (var k = 0; k < 200; k++) {
      var m = (lo + hi) / 2;
      if (f(m) < objetivo) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  /** Superficies de cada parte a partir de lo que se pidió. */
  function objetivos(d, total) {
    if (d.superficies != null) {
      if (!Array.isArray(d.superficies) || !d.superficies.length) throw new Error('Escribe cuántos m² quieres separar.');
      var suma = 0;
      d.superficies.forEach(function (a) {
        if (!Number.isFinite(a) || a <= 0) throw new Error('Cada superficie a separar debe ser mayor que cero.');
        suma += a;
      });
      var holgura = total * 1e-9;
      if (suma > total + holgura) throw new Error('No cabe: pides ' + suma.toFixed(2) + ' m² y el terreno tiene ' + total.toFixed(2) + ' m².');
      var lista = d.superficies.slice();
      if (total - suma > holgura) lista.push(total - suma);           // lo que sobra es la última parte
      else lista[lista.length - 1] += total - suma;                    // cuadran exacto
      if (lista.length < 2) throw new Error('Lo que pides es todo el terreno: no queda nada que separar.');
      if (lista.length > MAX_PARTES) throw new Error('Se puede partir en ' + MAX_PARTES + ' partes como máximo.');
      return lista;
    }
    var n = d.partes;
    if (!(Number.isInteger(n) && n >= 2)) throw new Error('Escribe en cuántas partes (2 o más).');
    if (n > MAX_PARTES) throw new Error('Se puede partir en ' + MAX_PARTES + ' partes como máximo.');
    var r = [];
    for (var i = 0; i < n; i++) r.push(total / n);
    return r;
  }

  /**
   * @param {{vertices: {n, e, nombre?}[], frente: number, sentido?: 'frente'|'fondo', partes?: number, superficies?: number[], alReves?: boolean}} d
   *   frente: índice de la esquina donde empieza el lado que da a la calle (de la esquina frente a la frente+1).
   *   alReves: la parte 1 empieza en la otra orilla: junto a la esquina frente+1 ('frente') o en el fondo ('fondo').
   * @returns {{total, sentido, partes: {numero, area, frente, vertices, lados}[], cortes: {estacas, longitud, varios}[],
   *            estacas: {nombre, n, e, lado: [i, j], desde, distancia}[]}}
   *   partes[k].frente = metros de frente a la calle (0 si esa parte no da a la calle).
   *   estacas = puntos nuevos sobre los linderos; desde = índice de la esquina desde donde se mide "distancia" con cinta.
   */
  function repartir(d) {
    d = d || {};
    var P = preparar(d.vertices), p = P.p, n = p.length, o = P.origen;
    var sentido = d.sentido == null ? 'frente' : d.sentido;
    if (sentido !== 'frente' && sentido !== 'fondo') throw new Error('Elige cómo van las partes: cada una con frente a la calle, o una detrás de otra.');
    if (!(Number.isInteger(d.frente) && d.frente >= 0 && d.frente < n)) throw new Error('Toca el lado que da a la calle (el frente).');
    var A = p[d.frente], B = p[(d.frente + 1) % n];
    var L = Math.hypot(B.x - A.x, B.y - A.y);
    if (!(L > 0)) throw new Error('Ese lado no tiene largo: elige otro.');
    var areas = objetivos(d, P.total);

    var s = areaFirmada(p) > 0 ? 1 : -1;                         // antihorario: el interior queda a la izquierda
    var ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;               // a lo largo del frente, de A hacia B
    var wx = -uy * s, wy = ux * s;                                // del frente hacia adentro (hacia el fondo)
    var dx = sentido === 'frente' ? ux : wx, dy = sentido === 'frente' ? uy : wy;   // hacia donde avanzan las partes
    if (d.alReves) { dx = -dx; dy = -dy; }   // la parte 1 empieza en la otra orilla (junto a la esquina frente+1, o en el fondo)

    var proy = p.map(function (v) { return dx * v.x + dy * v.y; });
    var lo = Math.min.apply(null, proy), hi = Math.max.apply(null, proy);
    var f = function (c) { return areaHasta(p, dx, dy, c); };
    var cs = [lo], acum = 0;
    for (var k = 0; k < areas.length - 1; k++) { acum += areas[k]; cs.push(biseccion(f, cs[k], hi, acum)); }
    cs.push(hi);

    // frente de cada parte: el tramo del lado A–B que queda entre sus dos líneas
    var fa = dx * A.x + dy * A.y, fb = dx * B.x + dy * B.y, fmin = Math.min(fa, fb), fmax = Math.max(fa, fb);

    // una detrás de otra: todo el frente es de la parte en cuya franja queda la línea del frente
    var conFrente = -1;
    if (sentido === 'fondo') for (k = 0; k < areas.length && conFrente < 0; k++) if (cs[k] - 1e-9 <= fa && fa <= cs[k + 1] + 1e-9) conFrente = k;
    var partes = [];
    for (k = 0; k < areas.length; k++) {
      var pieza = recortar(recortar(p, dx, dy, cs[k + 1]), -dx, -dy, -cs[k]);
      var area = pieza.length >= 3 ? Math.abs(areaFirmada(pieza)) : 0;
      var frente;
      if (sentido === 'frente') frente = Math.max(0, Math.min(fmax, cs[k + 1]) - Math.max(fmin, cs[k])) * (fmax > fmin ? L / (fmax - fmin) : 0);
      else frente = k === conFrente ? L : 0;
      partes.push({ numero: k + 1, area: area, frente: frente, pieza: pieza });
    }

    // estacas: donde cada línea de corte cruza los linderos
    var estacas = [], cortes = [];
    var tx = -dy, ty = dx;                                        // a lo largo de la línea de corte
    for (k = 1; k < cs.length - 1; k++) {
      var c = cs[k], cruces = [];
      for (var i = 0; i < n; i++) {
        var a = p[i], b = p[(i + 1) % n], ga = dx * a.x + dy * a.y - c, gb = dx * b.x + dy * b.y - c;
        if (ga === 0) cruces.push({ x: a.x, y: a.y, lado: [i, (i + 1) % n], t: 0 });
        else if ((ga < 0 && gb > 0) || (ga > 0 && gb < 0)) {
          var t = ga / (ga - gb);
          cruces.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), lado: [i, (i + 1) % n], t: t });
        }
      }
      cruces.sort(function (q, r) { return (tx * q.x + ty * q.y) - (tx * r.x + ty * r.y); });
      var propias = cruces.map(function (q) {
        var i = q.lado[0], j = q.lado[1], la = Math.hypot(p[j].x - p[i].x, p[j].y - p[i].y), dist = q.t * la;
        // se mide desde la esquina más cercana sobre ese lindero (menos cinta, menos error)
        var desde = dist <= la - dist ? i : j;
        var e = { nombre: '', n: q.y + o.n, e: q.x + o.e, lado: [i, j], desde: desde, distancia: desde === i ? dist : la - dist, linea: k };
        estacas.push(e);
        return e;
      });
      var primera = propias[0], ultima = propias[propias.length - 1];
      cortes.push({ linea: k, estacas: propias, longitud: propias.length >= 2 ? Math.hypot(ultima.e - primera.e, ultima.n - primera.n) : 0, varios: propias.length > 2 });
    }
    // nombres de las estacas: A, B, C… (las esquinas del terreno conservan los suyos)
    estacas.forEach(function (e, i) { e.nombre = letra(i); });

    // vértices y lados de cada parte, con los nombres de las esquinas y de las estacas
    partes.forEach(function (pt) {
      pt.vertices = pt.pieza.map(function (v) {
        var r = { n: v.y + o.n, e: v.x + o.e };
        if (v.nuevo) { var es = cercana(estacas, r); r.nombre = es ? es.nombre : ''; r.estaca = true; } else r.nombre = v.nombre;
        return r;
      });
      pt.lados = pt.vertices.map(function (v, i) {
        var w = pt.vertices[(i + 1) % pt.vertices.length];
        return { de: v.nombre, a: w.nombre, longitud: Math.hypot(w.e - v.e, w.n - v.n) };
      }).filter(function (l) { return l.longitud > 1e-9; });
      delete pt.pieza;
    });

    return { total: P.total, sentido: sentido, frente: d.frente, partes: partes, cortes: cortes, estacas: estacas };
  }

  function letra(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function cercana(estacas, q) {
    var mejor = null, md = Infinity;
    estacas.forEach(function (e) { var dd = Math.hypot(e.e - q.e, e.n - q.n); if (dd < md) { md = dd; mejor = e; } });
    return md < 1e-6 ? mejor : null;
  }

  // ================= líneas a mano =================
  // La persona traza cada línea de un punto a otro sobre el borde de una misma parte (un lindero o una línea ya
  // trazada): así se hacen formas libres, como los cuartos de una casa. Cada línea parte en dos la parte que cruza.
  // Una línea no puede cruzar otra ni salirse del terreno (se termina en la otra línea y se sigue desde ahí).

  var TOL = 1e-6;   // m: un punto está sobre un borde o coincide con otro si está a menos de una micra

  function sobreBorde(pieza, q) {
    var mejor = null;
    for (var i = 0; i < pieza.length; i++) {
      var a = pieza[i], b = pieza[(i + 1) % pieza.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      var t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
      var d = Math.hypot(a.x + t * dx - q.x, a.y + t * dy - q.y);
      if (!mejor || d < mejor.d) mejor = { i: i, t: t, d: d };
    }
    return mejor;
  }
  function dentro(pieza, q) {
    var c = false;
    for (var i = 0, j = pieza.length - 1; i < pieza.length; j = i++) {
      var a = pieza[i], b = pieza[j];
      if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  }
  function orient(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
  function cruzaPropio(a, b, c, d) {   // los segmentos ab y cd se cruzan en un punto interior de los dos
    var o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b), e = 1e-12;
    return ((o1 > e && o2 < -e) || (o1 < -e && o2 > e)) && ((o3 > e && o4 < -e) || (o3 < -e && o4 > e));
  }
  /** Posición a lo largo del borde (índice del lado + fracción), o null si q no está sobre el borde. */
  function posicion(pieza, q) {
    var b = sobreBorde(pieza, q);
    if (!b || b.d > TOL) return null;
    var n = pieza.length;
    if (b.t > 1 - 1e-12) return { s: (b.i + 1) % n, vertice: (b.i + 1) % n };
    if (b.t < 1e-12) return { s: b.i, vertice: b.i };
    return { s: b.i + b.t, vertice: null };
  }
  /** Parte la pieza con la cuerda A–B. Regresa [p1, p2] o null si la cuerda no va por dentro. */
  function partir(pieza, A, B) {
    var pa = posicion(pieza, A), pb = posicion(pieza, B);
    if (!pa || !pb || Math.abs(pa.s - pb.s) < 1e-12) return null;
    if (pa.vertice == null && pb.vertice == null && Math.floor(pa.s) === Math.floor(pb.s)) return null;   // mismo lado
    var n = pieza.length;
    if (pa.vertice != null && pb.vertice != null && ((pa.vertice + 1) % n === pb.vertice || (pb.vertice + 1) % n === pa.vertice)) return null;  // es un lado
    if (pa.vertice != null && pb.vertice == null && (Math.floor(pb.s) === pa.vertice || (Math.floor(pb.s) + 1) % n === pa.vertice)) return null;
    if (pb.vertice != null && pa.vertice == null && (Math.floor(pa.s) === pb.vertice || (Math.floor(pa.s) + 1) % n === pb.vertice)) return null;
    // la cuerda va por dentro: su punto medio está dentro y no cruza ningún lado
    var m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    if (!dentro(pieza, m) && sobreBorde(pieza, m).d > TOL) return null;
    if (sobreBorde(pieza, m).d <= TOL) return null;   // va encima de un lado
    for (var i = 0; i < n; i++) if (cruzaPropio(A, B, pieza[i], pieza[(i + 1) % n])) return null;
    // también se revisa que no toque un vértice a medio camino
    for (i = 0; i < n; i++) {
      var v = pieza[i];
      if (Math.hypot(v.x - A.x, v.y - A.y) > TOL && Math.hypot(v.x - B.x, v.y - B.y) > TOL) {
        var dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy, t = ((v.x - A.x) * dx + (v.y - A.y) * dy) / l2;
        if (t > 0 && t < 1 && Math.hypot(A.x + t * dx - v.x, A.y + t * dy - v.y) <= TOL) return null;
      }
    }
    function recorrido(desde, hasta, P, Q) {   // P, los vértices estrictamente entre desde y hasta (avanzando), Q
      var r = [P], k = Math.floor(desde.s) + 1;
      if (desde.vertice != null) k = desde.vertice + 1;
      for (var c = 0; c < n; c++, k++) {
        var idx = ((k % n) + n) % n;
        if (hasta.vertice != null ? idx === hasta.vertice : idx === (Math.floor(hasta.s) + 1) % n) break;
        r.push(pieza[idx]);
      }
      r.push(Q);
      return r;
    }
    var p1 = recorrido(pa, pb, A, B), p2 = recorrido(pb, pa, B, A);
    if (Math.abs(areaFirmada(p1)) < 1e-9 || Math.abs(areaFirmada(p2)) < 1e-9) return null;
    return [p1, p2];
  }

  /**
   * Parte el terreno con las líneas que traza la persona, en orden.
   * @param {{vertices: {n, e, nombre?}[], lineas: {a: {n, e}, b: {n, e}}[]}} d
   * @returns {{total, partes, cortes, estacas}} como repartir; partes[k].frente = null.
   *   Cada estaca dice dónde va: sobre qué lindero o línea (lado = [nombre, nombre]), desde qué esquina o estaca y a
   *   qué distancia (desde, distancia, desdeEstaca, enLindero).
   */
  function aMano(d) {
    d = d || {};
    var P = preparar(d.vertices), o = P.origen;
    var esquinas = P.p.map(function (v) { return { x: v.x, y: v.y, nombre: v.nombre }; });
    var piezas = [esquinas.slice()], estacas = [], cortes = [];
    var conocidos = esquinas.slice();   // esquinas y estacas, para no repetir nombres
    var lineas = Array.isArray(d.lineas) ? d.lineas : [];

    function rel(q, k) {
      if (!q || !Number.isFinite(q.e) || !Number.isFinite(q.n)) throw new Error('A la línea ' + (k + 1) + ' le falta un punto.');
      return { x: q.e - o.e, y: q.n - o.n };
    }
    function nombrar(q, k) {
      for (var i = 0; i < conocidos.length; i++) if (Math.hypot(conocidos[i].x - q.x, conocidos[i].y - q.y) <= 1e-4) return conocidos[i];
      var nuevo = { x: q.x, y: q.y, nombre: letra(estacas.length), estaca: true };
      // dónde va: el borde de la parte donde está, medido desde el extremo más cercano
      var mejor = null;
      piezas.forEach(function (pz) {
        var b = sobreBorde(pz, q);
        if (b && b.d <= TOL && (!mejor || b.d < mejor.b.d)) mejor = { pz: pz, b: b };
      });
      var a = mejor.pz[mejor.b.i], z = mejor.pz[(mejor.b.i + 1) % mejor.pz.length];
      var largo = Math.hypot(z.x - a.x, z.y - a.y), da = mejor.b.t * largo, desde = da <= largo - da ? a : z;
      var e = { nombre: nuevo.nombre, n: q.y + o.n, e: q.x + o.e, lado: [a.nombre, z.nombre], desde: desde.nombre,
        hacia: desde === a ? z.nombre : a.nombre, distancia: Math.min(da, largo - da), desdeEstaca: !!desde.estaca,
        enLindero: sobreBorde(esquinas, q).d <= TOL, linea: k + 1 };
      estacas.push(e); conocidos.push(nuevo);
      return nuevo;
    }

    lineas.forEach(function (l, k) {
      var A = rel(l.a, k), B = rel(l.b, k);
      if (Math.hypot(B.x - A.x, B.y - A.y) <= 1e-4) throw new Error('La línea ' + (k + 1) + ' empieza y termina en el mismo punto.');
      var hecho = false;
      for (var i = 0; i < piezas.length && !hecho; i++) {
        var r = partir(piezas[i], A, B);
        if (!r) continue;
        var nA = nombrar(A, k), nB = nombrar(B, k);
        r = r.map(function (pz) { return pz.map(function (v) { return v === A ? nA : v === B ? nB : v; }); });
        piezas.splice(i, 1, r[0], r[1]);
        cortes.push({ linea: k + 1, estacas: [punto(nA), punto(nB)], longitud: Math.hypot(B.x - A.x, B.y - A.y), varios: false });
        hecho = true;
      }
      if (!hecho) throw new Error('La línea ' + (k + 1) + ' debe ir de un lindero (o de otra línea) a otro, por dentro del terreno y sin cruzar otra línea.');
    });
    function punto(v) { return { nombre: v.nombre, n: v.y + o.n, e: v.x + o.e }; }

    var partes = piezas.map(function (pz, k) {
      var vertices = pz.map(function (v) { return { n: v.y + o.n, e: v.x + o.e, nombre: v.nombre, estaca: !!v.estaca }; });
      return {
        numero: k + 1, area: Math.abs(areaFirmada(pz)), frente: null, vertices: vertices,
        lados: vertices.map(function (v, i) {
          var w = vertices[(i + 1) % vertices.length];
          return { de: v.nombre, a: w.nombre, longitud: Math.hypot(w.e - v.e, w.n - v.n) };
        }).filter(function (x) { return x.longitud > 1e-9; })
      };
    });
    return { total: P.total, sentido: 'mano', partes: partes, cortes: cortes, estacas: estacas };
  }

  /**
   * El punto del borde (linderos y líneas ya trazadas) más cercano a p, para "pegar" un toque.
   * Si queda a menos de tolVertice de una esquina o estaca, se pega a ella.
   * @returns {{n, e, d, nombre?, de: {n, e, nombre}, a: {n, e, nombre}, distancia}}  distancia = desde "de" sobre ese borde
   */
  function pegarAlBorde(vertices, lineas, p, tolVertice) {
    var r = aMano({ vertices: vertices, lineas: lineas }), mejor = null;
    r.partes.forEach(function (pt) {
      var v = pt.vertices;
      for (var i = 0; i < v.length; i++) {
        var a = v[i], b = v[(i + 1) % v.length], de = b.e - a.e, dn = b.n - a.n, l2 = de * de + dn * dn;
        if (!(l2 > 0)) continue;
        var t = Math.max(0, Math.min(1, ((p.e - a.e) * de + (p.n - a.n) * dn) / l2));
        var q = { e: a.e + t * de, n: a.n + t * dn }, dd = Math.hypot(q.e - p.e, q.n - p.n);
        if (!mejor || dd < mejor.d) mejor = { e: q.e, n: q.n, d: dd, de: a, a: b, t: t, largo: Math.sqrt(l2) };
      }
    });
    if (!mejor) return null;
    var tol = tolVertice || 0;
    var r2 = { n: mejor.n, e: mejor.e, d: mejor.d, de: { n: mejor.de.n, e: mejor.de.e, nombre: mejor.de.nombre },
      a: { n: mejor.a.n, e: mejor.a.e, nombre: mejor.a.nombre }, distancia: mejor.t * mejor.largo };
    if (mejor.t * mejor.largo <= tol) { r2.e = mejor.de.e; r2.n = mejor.de.n; r2.nombre = mejor.de.nombre; r2.distancia = 0; }
    else if ((1 - mejor.t) * mejor.largo <= tol) { r2.e = mejor.a.e; r2.n = mejor.a.n; r2.nombre = mejor.a.nombre; r2.distancia = mejor.largo; }
    return r2;
  }

  return { repartir: repartir, aMano: aMano, pegarAlBorde: pegarAlBorde, MAX_PARTES: MAX_PARTES };
});
