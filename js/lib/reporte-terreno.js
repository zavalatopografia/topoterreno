/*
 * Reporte del terreno en PDF (hoja carta), sin interfaz: lo que otras apps de medir terrenos solo dan pagando.
 *   - Dibujo a escala con la medida de cada lado, el nombre de cada esquina, el norte y una escala gráfica.
 *   - Superficie (m² y hectáreas) y perímetro (o largo, si es una línea).
 *   - Cuadro de lados: rumbo y distancia de cada lado, como en las escrituras (sin rumbo si se midió con cinta:
 *     ese dibujo no está orientado al norte).
 *   - Coordenadas de cada esquina: UTM y, si se sabe la zona, latitud y longitud (para buscarlas en un mapa).
 * Todo dice "Aproximado, no es un plano oficial".
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./pdf.js') : raiz.PDF,
    enNode ? require('../cogo/terreno.js') : raiz.COGO.terreno,
    enNode ? require('../cogo/rumbo-azimut.js') : raiz.COGO.rumboAzimut,
    enNode ? require('../cogo/utm.js') : raiz.COGO.utm);
  if (enNode) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.reporteTerreno = modulo; }
})(typeof self !== 'undefined' ? self : this, function (PDF, T, RA, UTM) {
  'use strict';
  var W = 612, H = 792, M = 40;
  var AZUL = [0.102, 0.239, 0.42], GRIS = [0.42, 0.39, 0.34], TINTA = [0.12, 0.14, 0.17], LINEA = [0.85, 0.82, 0.77];
  var RELLENO = [0.93, 0.95, 0.98], NARANJA = [0.76, 0.31, 0.05];
  var AVISO = 'Aproximado, no es un plano oficial. Para un plano legal, contrata a un topógrafo.';

  function miles(v, dec) { var p = v.toFixed(dec).split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }
  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function fecha(f) { return dos(f.getDate()) + '/' + dos(f.getMonth() + 1) + '/' + f.getFullYear(); }

  /** Largo "redondo" para la escala gráfica (1, 2 o 5 × 10^k) que mida cerca de `objetivo` metros. */
  function escalaRedonda(objetivo) {
    if (!(objetivo > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(objetivo))), r = objetivo / p;
    return (r >= 5 ? 5 : r >= 2 ? 2 : 1) * p;
  }

  /** Renglones del cuadro de lados: {de, a, rumbo, distancia}. */
  function lados(v, cerrada, conRumbo) {
    var n = v.length, hasta = cerrada ? n : n - 1, l = [];
    for (var i = 0; i < hasta; i++) {
      var p = v[i], q = v[(i + 1) % n], az = T.azimut(p, q);
      l.push({ de: nombre(v, i), a: nombre(v, (i + 1) % n), distancia: T.distancia(p, q),
        rumbo: conRumbo && az !== null ? RA.formatearRumbo(RA.azimutARumbo(az), 0) : '' });
    }
    return l;
  }
  function nombre(v, i) { return String(v[i].etiqueta || v[i].nombre || i + 1); }

  /**
   * @param {{vertices: {e, n, z?, etiqueta?}[], cerrada?: boolean, nombre?: string, fecha?: Date,
   *   zona?: {zona, hemisferio}|null, local?: boolean, como?: string,
   *   empresa?: {nombre?, telefono?, correo?, logo?: {jpeg, ancho, alto}}|null}} op
   *   local: medido con cinta (coordenadas propias, sin norte ni ubicación en el mapa).
   * @returns {Uint8Array}
   */
  function crear(op) {
    var v = op.vertices || [], cerrada = op.cerrada !== false && v.length >= 3, local = !!op.local;
    if (v.length < 2) throw new Error('Hacen falta al menos dos puntos para el reporte.');
    v.forEach(function (p, i) { if (!Number.isFinite(p.e) || !Number.isFinite(p.n)) throw new Error('A la esquina ' + nombre(v, i) + ' le faltan coordenadas.'); });
    var titulo = cerrada ? 'Reporte del terreno' : 'Reporte de la medición';
    var doc = PDF.crear({ titulo: titulo }), pag = 0, y = 0;

    function encabezado() {
      doc.pagina(); pag++; y = M;
      var e = op.empresa;
      if (e && (e.nombre || e.logo || e.telefono || e.correo)) {
        var x = M;
        if (e.logo) { var hl = 40, wl = Math.min(120, hl * e.logo.ancho / e.logo.alto); doc.imagen(M, y, wl, hl, e.logo.jpeg); x = M + wl + 12; }
        if (e.nombre) doc.texto(x, y + 14, e.nombre, { fuente: 'Helvetica-Bold', tam: 13, color: TINTA });
        var contacto = [e.telefono, e.correo].filter(Boolean).join('  ·  ');
        if (contacto) doc.texto(x, y + 30, contacto, { tam: 9, color: GRIS });
        doc.texto(W - M, y + 14, op.nombre || titulo, { fuente: 'Helvetica-Bold', tam: 11, color: AZUL, alinear: 'der' });
        if (op.fecha) doc.texto(W - M, y + 30, fecha(op.fecha), { tam: 9, color: GRIS, alinear: 'der' });
        y += 50;
      } else {
        doc.texto(M, y + 14, op.nombre || titulo, { fuente: 'Helvetica-Bold', tam: 14, color: TINTA });
        if (op.fecha) doc.texto(W - M, y + 14, fecha(op.fecha), { tam: 10, color: GRIS, alinear: 'der' });
        y += 24;
      }
      doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.75 }); y += 14;
    }
    function espacio(alto) { if (y + alto > H - 44) encabezado(); }

    encabezado();
    // ---------- dibujo ----------
    var caja = { x: M, y: y, w: W - 2 * M, h: 330 };
    doc.rect(caja.x, caja.y, caja.w, caja.h, { trazo: LINEA, grosor: 0.5 });
    var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    v.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
    var s = Math.min((caja.w - 110) / Math.max(maxe - mine, 1e-6), (caja.h - 90) / Math.max(maxn - minn, 1e-6));
    var cx = caja.x + caja.w / 2, cy = caja.y + caja.h / 2 - 8, me = (mine + maxe) / 2, mn = (minn + maxn) / 2;
    function P(p) { return [cx + (p.e - me) * s, cy - (p.n - mn) * s]; }
    var Q = v.map(P);
    if (cerrada) doc.poligono(Q, { relleno: RELLENO, trazo: AZUL, grosor: 1.4 });
    else for (var i = 0; i + 1 < Q.length; i++) doc.linea(Q[i][0], Q[i][1], Q[i + 1][0], Q[i + 1][1], { trazo: AZUL, grosor: 1.4 });
    // centro de la figura (para poner los textos hacia afuera)
    var cc = cerrada ? P(T.centroide(v)) : [cx, cy];
    // medida de cada lado, a lo largo del lado y por fuera
    var ls = lados(v, cerrada, !local);
    ls.forEach(function (l, k) {
      var a = Q[k], b = Q[(k + 1) % Q.length], dx = b[0] - a[0], dy = b[1] - a[1], largo = Math.hypot(dx, dy);
      if (largo < 1) return;
      var nx = -dy / largo, ny = dx / largo, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      // normal hacia afuera: lejos del centro (en líneas abiertas, hacia arriba)
      if (cerrada) { if ((mx + nx - cc[0]) * nx + (my + ny - cc[1]) * ny < 0) { nx = -nx; ny = -ny; } } else if (ny > 0) { nx = -nx; ny = -ny; }
      var ang = -Math.atan2(dy, dx) * 180 / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;   // que no quede de cabeza
      var t = l.distancia.toFixed(2) + ' m', off = 9;
      doc.texto(mx + nx * off, my + ny * off + 3, t, { tam: 8, color: TINTA, alinear: 'centro', angulo: largo > PDF.ancho(t, 'Helvetica', 8) + 6 ? ang : 0 });
    });
    // esquinas
    v.forEach(function (p, k) {
      var q = Q[k], dx = q[0] - cc[0], dy = q[1] - cc[1], l = Math.hypot(dx, dy) || 1;
      doc.rect(q[0] - 2.5, q[1] - 2.5, 5, 5, { trazo: AZUL, relleno: [1, 1, 1], grosor: 0.8 });
      doc.texto(q[0] + dx / l * 13, q[1] + dy / l * 13 + 3, nombre(v, k), { fuente: 'Helvetica-Bold', tam: 8.5, color: NARANJA, alinear: 'centro' });
    });
    // norte (solo si el dibujo está orientado)
    if (!local) {
      doc.texto(caja.x + caja.w - 18, caja.y + 18, 'N', { fuente: 'Helvetica-Bold', tam: 9, color: TINTA, alinear: 'centro' });
      doc.poligono([[caja.x + caja.w - 18, caja.y + 22], [caja.x + caja.w - 22, caja.y + 34], [caja.x + caja.w - 14, caja.y + 34]], { relleno: TINTA, trazo: false });
    }
    // escala gráfica
    var mEsc = escalaRedonda(110 / s), wEsc = mEsc * s, xe = caja.x + 14, ye = caja.y + caja.h - 16;
    doc.rect(xe, ye - 4, wEsc / 2, 4, { relleno: TINTA, trazo: TINTA, grosor: 0.5 });
    doc.rect(xe + wEsc / 2, ye - 4, wEsc / 2, 4, { relleno: [1, 1, 1], trazo: TINTA, grosor: 0.5 });
    doc.texto(xe, ye - 7, '0', { tam: 7, color: GRIS, alinear: 'centro' });
    doc.texto(xe + wEsc, ye - 7, (mEsc >= 1 ? String(mEsc) : mEsc.toFixed(2)) + ' m', { tam: 7, color: GRIS, alinear: 'centro' });
    y = caja.y + caja.h + 20;

    // ---------- resumen ----------
    var per = T.perimetro(v, cerrada);
    var resumen = cerrada
      ? [['Superficie', miles(T.superficie(v), 2) + ' m²'], ['Hectáreas', (T.superficie(v) / 10000).toFixed(4) + ' ha'], ['Perímetro', miles(per, 2) + ' m'], ['Esquinas', String(v.length)]]
      : [['Largo total', miles(per, 2) + ' m'], ['Puntos', String(v.length)]];
    var colW = (W - 2 * M) / 4;
    resumen.forEach(function (r, k) {
      doc.texto(M + k * colW, y, r[0], { tam: 8.5, color: GRIS });
      doc.texto(M + k * colW, y + 15, r[1], { fuente: 'Helvetica-Bold', tam: 12, color: TINTA });
    });
    y += 28;
    var nota = [op.como, local ? 'El dibujo no está orientado al norte' : (op.zona ? 'Coordenadas UTM zona ' + op.zona.zona + op.zona.hemisferio : '')].filter(Boolean).join('   ·   ');
    if (nota) { doc.texto(M, y, nota, { tam: 8.5, color: GRIS }); y += 8; }
    y += 14;

    // ---------- cuadro de lados ----------
    function tabla(tituloT, cols, filas) {
      espacio(44);
      doc.texto(M, y, tituloT, { fuente: 'Helvetica-Bold', tam: 10, color: TINTA }); y += 14;
      function cabeza() {
        cols.forEach(function (c) { doc.texto(c.x, y, c.t, { fuente: 'Helvetica-Bold', tam: 8.5, color: GRIS, alinear: c.der ? 'der' : undefined }); });
        y += 4; doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.5 }); y += 12;
      }
      cabeza();
      filas.forEach(function (f) {
        if (y + 13 > H - 44) { encabezado(); cabeza(); }
        cols.forEach(function (c, j) { doc.texto(c.x, y, f[j], { fuente: c.num ? 'Courier' : 'Helvetica', tam: 9, color: TINTA, alinear: c.der ? 'der' : undefined }); });
        y += 13;
      });
      y += 12;
    }
    tabla(cerrada ? 'Medidas de los lados' : 'Medidas de los tramos',
      local ? [{ t: cerrada ? 'Lado' : 'Tramo', x: M }, { t: 'Distancia', x: M + 200, der: true, num: true }]
        : [{ t: cerrada ? 'Lado' : 'Tramo', x: M }, { t: 'Rumbo', x: M + 80, num: true }, { t: 'Distancia', x: M + 260, der: true, num: true }],
      ls.map(function (l) { return local ? [l.de + ' – ' + l.a, l.distancia.toFixed(2) + ' m'] : [l.de + ' – ' + l.a, l.rumbo, l.distancia.toFixed(2) + ' m']; }));

    // ---------- coordenadas ----------
    if (!local) {
      var geo = op.zona ? v.map(function (p) { return UTM.utmAGeograficas(p.e, p.n, op.zona.zona, op.zona.hemisferio); }) : null;
      var cols = [{ t: cerrada ? 'Esquina' : 'Punto', x: M }, { t: 'Norte', x: M + 150, der: true, num: true }, { t: 'Este', x: M + 240, der: true, num: true }];
      if (geo) cols.push({ t: 'Latitud', x: M + 360, der: true, num: true }, { t: 'Longitud', x: W - M, der: true, num: true });
      tabla(op.zona ? 'Coordenadas (UTM ' + op.zona.zona + op.zona.hemisferio + ' y latitud, longitud)' : 'Coordenadas', cols, v.map(function (p, k) {
        var f = [nombre(v, k), p.n.toFixed(3), p.e.toFixed(3)];
        if (geo) f.push(geo[k].lat.toFixed(7), geo[k].lon.toFixed(7));
        return f;
      }));
    }

    for (var j = 0; j < pag; j++) {
      doc.irAPagina(j);
      doc.texto(M, H - 22, AVISO, { tam: 7.5, color: GRIS });
      doc.texto(W - M, H - 22, 'Página ' + (j + 1) + ' de ' + pag, { tam: 7.5, color: GRIS, alinear: 'der' });
      doc.texto(W - M, H - 12, 'Hecho con TopoTerreno · Zavala Topografía', { tam: 6.5, color: [0.6, 0.57, 0.52], alinear: 'der' });
    }
    return doc.bytes();
  }

  return { crear: crear, lados: lados, escalaRedonda: escalaRedonda, AVISO: AVISO };
});
