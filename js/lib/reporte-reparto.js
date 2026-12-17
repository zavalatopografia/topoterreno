/*
 * Reparto del terreno: textos para marcarlo con cinta y su PDF (hoja carta), sin interfaz.
 *   estacas(r, esquinas)  → renglones "A: sobre el lindero 1–2, a 10.00 m de la esquina 1" (los usa la pantalla y el PDF)
 *   crear(op)             → bytes del PDF: dibujo de las partes, superficie y frente de cada una, medidas de sus lados
 *                           y cómo marcar cada estaca con cinta.
 * Todo dice "Aproximado, no es un plano oficial".
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var pdf = typeof module === 'object' && module.exports ? require('./pdf.js') : raiz.PDF;
  var modulo = fabrica(pdf);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.reporteReparto = modulo; }
})(typeof self !== 'undefined' ? self : this, function (PDF) {
  'use strict';
  var W = 612, H = 792, M = 40;
  var AZUL = [0.102, 0.239, 0.42], GRIS = [0.42, 0.39, 0.34], TINTA = [0.12, 0.14, 0.17], LINEA = [0.85, 0.82, 0.77], NARANJA = [0.76, 0.31, 0.05];
  // tintes tenues para distinguir las partes (de la misma paleta: azules, arena y gris verdoso)
  var TINTES = [[0.87, 0.91, 0.96], [0.96, 0.93, 0.86], [0.89, 0.93, 0.90], [0.93, 0.90, 0.95], [0.97, 0.90, 0.86], [0.90, 0.94, 0.96]];
  var AVISO = 'Aproximado, no es un plano oficial. Para un plano legal, contrata a un topógrafo.';

  function miles(v, dec) { var p = v.toFixed(dec).split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  function m(v) { return v.toFixed(2) + ' m'; }

  /** Nombre de cada esquina del terreno (sus etiquetas o 1, 2, 3…). */
  function nombresDe(vertices) { return vertices.map(function (v, i) { return String(v.etiqueta || v.nombre || i + 1); }); }

  /** Renglones para marcar cada estaca con cinta. esquinas = nombres de las esquinas del terreno. */
  function estacas(r, esquinas) {
    return r.estacas.map(function (e) {
      if (r.sentido === 'mano') {   // líneas a mano: el lado y la esquina ya vienen con su nombre; puede ir sobre otra línea
        var de = (e.desdeEstaca ? 'la estaca ' : 'la esquina ') + e.desde;
        if (e.distancia < 0.005) return { nombre: e.nombre, texto: 'justo en ' + de };
        return { nombre: e.nombre, texto: 'sobre ' + (e.enLindero ? 'el lindero ' : 'la línea ') + e.desde + '–' + e.hacia + ', a ' + m(e.distancia) + ' de ' + de + ' (hacia ' + e.hacia + ')' };
      }
      var a = esquinas[e.lado[0]], b = esquinas[e.lado[1]], desde = esquinas[e.desde], hacia = e.desde === e.lado[0] ? b : a;
      if (e.distancia < 0.005) return { nombre: e.nombre, texto: 'justo en la esquina ' + desde };
      return { nombre: e.nombre, texto: 'sobre el lindero ' + a + '–' + b + ', a ' + m(e.distancia) + ' de la esquina ' + desde + ' (hacia la ' + hacia + ')' };
    });
  }

  function centroide(v) {
    var o = v[0], a = 0, cx = 0, cy = 0;
    for (var i = 0; i < v.length; i++) {
      var p = v[i], q = v[(i + 1) % v.length], x1 = p.e - o.e, y1 = p.n - o.n, x2 = q.e - o.e, y2 = q.n - o.n, c = x1 * y2 - x2 * y1;
      a += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c;
    }
    if (Math.abs(a) < 1e-12) return { e: o.e, n: o.n };
    return { e: o.e + cx / (3 * a), n: o.n + cy / (3 * a) };
  }

  function cortar(texto, ancho, tam, fuente) {
    var pal = String(texto).split(/\s+/), l = [], a = '';
    pal.forEach(function (p) { var t = a ? a + ' ' + p : p; if (PDF.ancho(t, fuente || 'Helvetica', tam) > ancho && a) { l.push(a); a = p; } else a = t; });
    if (a) l.push(a);
    return l;
  }

  /**
   * @param {{reparto: object, vertices: {e, n, etiqueta?}[], nombre?: string, como?: string,
   *   empresa?: {nombre?, telefono?, correo?, logo?: {jpeg: Uint8Array, ancho, alto}}|null}} op
   *   empresa (si la dan): su logo y sus datos en el encabezado.
   *   reparto = resultado de COGO.reparto.repartir; vertices = las esquinas del terreno (en el mismo orden).
   * @returns {Uint8Array}
   */
  function crear(op) {
    var r = op.reparto, v = op.vertices, esq = nombresDe(v);
    var doc = PDF.crear({ titulo: 'Reparto del terreno' }), pag = 0, y = 0;

    function encabezado() {
      doc.pagina(); pag++; y = M;
      var e = op.empresa;
      if (e && (e.nombre || e.logo || e.telefono || e.correo)) {
        var x = M;
        if (e.logo) { var hl = 40, wl = Math.min(120, hl * e.logo.ancho / e.logo.alto); doc.imagen(M, y, wl, hl, e.logo.jpeg); x = M + wl + 12; }
        if (e.nombre) doc.texto(x, y + 14, e.nombre, { fuente: 'Helvetica-Bold', tam: 13, color: TINTA });
        var contacto = [e.telefono, e.correo].filter(Boolean).join('  ·  ');
        if (contacto) doc.texto(x, y + 30, contacto, { tam: 9, color: GRIS });
        doc.texto(W - M, y + 14, 'Reparto del terreno', { fuente: 'Helvetica-Bold', tam: 11, color: AZUL, alinear: 'der' });
        if (op.nombre) doc.texto(W - M, y + 30, op.nombre, { tam: 9, color: GRIS, alinear: 'der' });
        y += 50;
      } else {
        doc.texto(M, y + 14, 'Reparto del terreno', { fuente: 'Helvetica-Bold', tam: 14, color: TINTA });
        if (op.nombre) doc.texto(W - M, y + 14, op.nombre, { tam: 10, color: GRIS, alinear: 'der' });
        y += 24;
      } doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.75 }); y += 14;
    }
    function espacio(alto) { if (y + alto > H - 44) encabezado(); }

    encabezado();
    // ---- dibujo ----
    var caja = { x: M, y: y, w: W - 2 * M, h: 300 };
    doc.rect(caja.x, caja.y, caja.w, caja.h, { trazo: LINEA, grosor: 0.5 });
    var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    v.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
    var s = Math.min((caja.w - 70) / Math.max(maxe - mine, 1e-6), (caja.h - 50) / Math.max(maxn - minn, 1e-6));
    var cx = caja.x + caja.w / 2, cy = caja.y + caja.h / 2, me = (mine + maxe) / 2, mn = (minn + maxn) / 2;
    function P(p) { return [cx + (p.e - me) * s, cy - (p.n - mn) * s]; }
    r.partes.forEach(function (pt, k) { if (pt.vertices.length >= 3) doc.poligono(pt.vertices.map(P), { relleno: TINTES[k % TINTES.length], trazo: false }); });
    r.cortes.forEach(function (c) {
      for (var i = 0; i + 1 < c.estacas.length; i += 2) { var a = P(c.estacas[i]), b = P(c.estacas[i + 1]); doc.linea(a[0], a[1], b[0], b[1], { trazo: AZUL, grosor: 1, punteado: [4, 3] }); }
    });
    doc.poligono(v.map(P), { trazo: AZUL, grosor: 1.4 });
    var centro = centroide(v), cc = P(centro);
    v.forEach(function (p, i) {
      var q = P(p), dx = q[0] - cc[0], dy = q[1] - cc[1], l = Math.hypot(dx, dy) || 1;
      doc.rect(q[0] - 2.5, q[1] - 2.5, 5, 5, { trazo: AZUL, relleno: [1, 1, 1], grosor: 0.8 });
      doc.texto(q[0] + dx / l * 11, q[1] + dy / l * 11 + 3, esq[i], { tam: 8, color: TINTA, alinear: 'centro' });
    });
    r.estacas.forEach(function (e) {
      var q = P(e), dx = q[0] - cc[0], dy = q[1] - cc[1], l = Math.hypot(dx, dy) || 1;
      doc.circulo(q[0], q[1], 2.6, { relleno: NARANJA, trazo: false });
      doc.texto(q[0] + dx / l * 11, q[1] + dy / l * 11 + 3, e.nombre, { fuente: 'Helvetica-Bold', tam: 8, color: NARANJA, alinear: 'centro' });
    });
    r.partes.forEach(function (pt) {
      if (pt.vertices.length < 3) return;
      var q = P(centroide(pt.vertices));
      doc.texto(q[0], q[1] - 1, String(pt.numero), { fuente: 'Helvetica-Bold', tam: 13, color: AZUL, alinear: 'centro' });
      doc.texto(q[0], q[1] + 10, miles(pt.area, 2) + ' m²', { tam: 7.5, color: TINTA, alinear: 'centro' });
    });
    doc.texto(caja.x + caja.w - 16, caja.y + 18, 'N', { fuente: 'Helvetica-Bold', tam: 9, color: TINTA, alinear: 'centro' });
    doc.poligono([[caja.x + caja.w - 16, caja.y + 22], [caja.x + caja.w - 20, caja.y + 34], [caja.x + caja.w - 12, caja.y + 34]], { relleno: TINTA, trazo: false });
    y = caja.y + caja.h + 18;

    doc.texto(M, y, 'Terreno: ' + miles(r.total, 2) + ' m²  (' + (r.total / 10000).toFixed(4) + ' ha)' + (op.como ? '   ·   ' + op.como : ''), { fuente: 'Helvetica-Bold', tam: 10, color: TINTA });
    y += 20;

    // ---- partes ----
    doc.texto(M, y, 'Parte', { fuente: 'Helvetica-Bold', tam: 9, color: GRIS });
    doc.texto(M + 150, y, 'Superficie', { fuente: 'Helvetica-Bold', tam: 9, color: GRIS, alinear: 'der' });
    var conFrente = r.sentido !== 'mano';
    if (conFrente) doc.texto(M + 250, y, 'Frente a la calle', { fuente: 'Helvetica-Bold', tam: 9, color: GRIS, alinear: 'der' });
    y += 4; doc.linea(M, y, M + 260, y, { trazo: LINEA, grosor: 0.5 }); y += 12;
    r.partes.forEach(function (pt) {
      espacio(14);
      doc.texto(M, y, 'Parte ' + pt.numero, { tam: 9.5, color: TINTA });
      doc.texto(M + 150, y, miles(pt.area, 2) + ' m²', { fuente: 'Courier', tam: 9, color: TINTA, alinear: 'der' });
      if (conFrente) doc.texto(M + 250, y, pt.frente > 0.005 ? m(pt.frente) : 'no da a la calle', { fuente: pt.frente > 0.005 ? 'Courier' : 'Helvetica', tam: 9, color: pt.frente > 0.005 ? TINTA : GRIS, alinear: 'der' });
      y += 13;
    });
    y += 10;

    // ---- estacas ----
    if (r.estacas.length) {
      espacio(40);
      doc.texto(M, y, 'Cómo marcarlo en el suelo con una cinta', { fuente: 'Helvetica-Bold', tam: 10, color: TINTA }); y += 14;
      estacas(r, esq).forEach(function (e) {
        var l = cortar(e.texto, W - 2 * M - 28, 9);
        espacio(12 * l.length + 2);
        doc.texto(M, y, e.nombre, { fuente: 'Helvetica-Bold', tam: 9.5, color: NARANJA });
        l.forEach(function (t) { doc.texto(M + 28, y, t, { tam: 9, color: TINTA }); y += 12; });
      });
      espacio(14);
      doc.texto(M, y, 'Luego une con hilo las estacas de cada línea. Mide siempre sobre el lindero o la línea, desde donde se indica.', { tam: 8.5, color: GRIS });
      y += 18;
    }

    // ---- lados de cada parte ----
    espacio(40);
    doc.texto(M, y, 'Medidas de cada parte', { fuente: 'Helvetica-Bold', tam: 10, color: TINTA }); y += 14;
    r.partes.forEach(function (pt) {
      var t = pt.lados.map(function (l) { return l.de + '–' + l.a + ' ' + m(l.longitud); }).join('  ·  ');
      var lineas = cortar(t, W - 2 * M - 52, 9);
      espacio(12 * lineas.length + 4);
      doc.texto(M, y, 'Parte ' + pt.numero, { fuente: 'Helvetica-Bold', tam: 9, color: TINTA });
      lineas.forEach(function (s2) { doc.texto(M + 52, y, s2, { tam: 9, color: TINTA }); y += 12; });
      y += 3;
    });

    for (var i = 0; i < pag; i++) {
      doc.irAPagina(i);
      doc.texto(M, H - 22, AVISO, { tam: 7.5, color: GRIS });
      doc.texto(W - M, H - 22, 'Página ' + (i + 1) + ' de ' + pag, { tam: 7.5, color: GRIS, alinear: 'der' });
      doc.texto(W - M, H - 12, 'Hecho con TopoTerreno · Zavala Topografía', { tam: 6.5, color: [0.6, 0.57, 0.52], alinear: 'der' });
    }
    return doc.bytes();
  }

  return { crear: crear, estacas: estacas, nombresDe: nombresDe, AVISO: AVISO };
});
