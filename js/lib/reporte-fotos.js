/*
 * Reporte de fotos en PDF (hoja carta), sin interfaz: recibe las fotos ya en JPEG con sus datos y regresa los bytes.
 *  - Básico (gratis): título, dos fotos por hoja con fecha, coordenada y nota. Para salir del apuro.
 *  - Completo (Pro): encabezado con el logo y los datos de la empresa, primera hoja con el croquis del terreno,
 *    su superficie y dónde se tomó cada foto (números), y luego las fotos con todos sus datos.
 * Ningún reporte pasa por plano: todos dicen "Aproximado, no es un plano oficial".
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var pdf = typeof module === 'object' && module.exports ? require('./pdf.js') : raiz.PDF;
  var modulo = fabrica(pdf);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.reporteFotos = modulo; }
})(typeof self !== 'undefined' ? self : this, function (PDF) {
  'use strict';
  var W = 612, H = 792, M = 40;
  var AZUL = [0.102, 0.239, 0.42], GRIS = [0.42, 0.39, 0.34], TINTA = [0.12, 0.14, 0.17], LINEA = [0.85, 0.82, 0.77], NARANJA = [0.76, 0.31, 0.05];
  var AVISO = 'Aproximado, no es un plano oficial. Para un plano legal, contrata a un topógrafo.';

  function dos(n) { return (n < 10 ? '0' : '') + n; }
  function fecha(t) { var d = new Date(t); return dos(d.getDate()) + '/' + dos(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + dos(d.getHours()) + ':' + dos(d.getMinutes()); }
  function miles(v, dec) { var p = v.toFixed(dec).split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return p.join('.'); }

  /** Renglones de datos de una foto (también los usa el sello de la foto). */
  function renglones(d, completo) {
    var r = [fecha(d.fecha)];
    if (Number.isFinite(d.e) && d.zona) r.push('UTM ' + d.zona + d.hemisferio + '  E ' + miles(d.e, 2) + '  N ' + miles(d.n, 2) + (d.precision ? '  (±' + (d.precision < 1 ? Math.round(d.precision * 100) + ' cm' : Math.round(d.precision) + ' m') + ')' : ''));
    if (Number.isFinite(d.lat)) r.push('Lat ' + d.lat.toFixed(6) + '   Lon ' + d.lon.toFixed(6));
    if (completo && d.rumboTexto) r.push(d.rumboTexto);
    if (d.cercano) r.push(d.cercano);
    if (d.nota) r.push(d.nota);
    return r;
  }

  function cortar(doc, texto, ancho, tam) {
    var pal = String(texto).split(/\s+/), l = [], a = '';
    pal.forEach(function (p) { var t = a ? a + ' ' + p : p; if (PDF.ancho(t, 'Helvetica', tam) > ancho && a) { l.push(a); a = p; } else a = t; });
    if (a) l.push(a);
    return l;
  }

  /**
   * @param {{fotos: {jpeg: Uint8Array, ancho: number, alto: number, datos: object}[], completo?: boolean,
   *   titulo?: string, terreno?: {nombre, vertices: {e, n, etiqueta}[], superficie: number}|null,
   *   empresa?: {nombre?, telefono?, correo?, logo?: {jpeg: Uint8Array, ancho, alto}}|null}} op
   * @returns {Uint8Array}
   */
  function crear(op) {
    if (!op || !op.fotos || !op.fotos.length) throw new Error('No hay fotos para el reporte.');
    var completo = !!op.completo, titulo = op.titulo || 'Reporte de fotos';
    var doc = PDF.crear({ titulo: titulo });
    var pag = 0, y = 0;

    function encabezado() {
      doc.pagina(); pag++;
      y = M;
      if (completo && op.empresa) {
        var e = op.empresa, x = M;
        if (e.logo) { var h = 40, w = Math.min(120, h * e.logo.ancho / e.logo.alto); doc.imagen(M, y, w, h, e.logo.jpeg); x = M + w + 12; }
        if (e.nombre) doc.texto(x, y + 14, e.nombre, { fuente: 'Helvetica-Bold', tam: 13, color: TINTA });
        var contacto = [e.telefono, e.correo].filter(Boolean).join('  ·  ');
        if (contacto) doc.texto(x, y + 30, contacto, { tam: 9, color: GRIS });
        doc.texto(W - M, y + 14, titulo, { fuente: 'Helvetica-Bold', tam: 11, color: AZUL, alinear: 'der' });
        if (op.terreno && op.terreno.nombre) doc.texto(W - M, y + 30, op.terreno.nombre, { tam: 9, color: GRIS, alinear: 'der' });
        y += 50;
      } else {
        doc.texto(M, y + 14, titulo, { fuente: 'Helvetica-Bold', tam: 14, color: TINTA });
        if (op.terreno && op.terreno.nombre) doc.texto(W - M, y + 14, op.terreno.nombre, { tam: 10, color: GRIS, alinear: 'der' });
        y += 26;
      }
      doc.linea(M, y, W - M, y, { trazo: LINEA, grosor: 0.75 });
      y += 14;
    }

    function croquis() {
      var t = op.terreno; if (!t || !t.vertices || t.vertices.length < 3) return;
      var caja = { x: M, y: y, w: W - 2 * M, h: 330 };
      doc.rect(caja.x, caja.y, caja.w, caja.h, { trazo: LINEA, grosor: 0.5 });
      var pts = t.vertices.concat(op.fotos.filter(function (f) { return Number.isFinite(f.datos.e); }).map(function (f) { return f.datos; }));
      var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
      pts.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
      var esc = Math.min((caja.w - 60) / Math.max(maxe - mine, 1), (caja.h - 60) / Math.max(maxn - minn, 1));
      var cx = caja.x + caja.w / 2, cy = caja.y + caja.h / 2, me = (mine + maxe) / 2, mn = (minn + maxn) / 2;
      function P(p) { return [cx + (p.e - me) * esc, cy - (p.n - mn) * esc]; }
      doc.poligono(t.vertices.map(P), { trazo: AZUL, grosor: 1.4, relleno: [0.93, 0.95, 0.97] });
      t.vertices.forEach(function (v) { var q = P(v); doc.rect(q[0] - 2.5, q[1] - 2.5, 5, 5, { trazo: AZUL, relleno: [1, 1, 1], grosor: 0.8 }); doc.texto(q[0] + 5, q[1] - 4, v.etiqueta || '', { tam: 7, color: TINTA }); });
      op.fotos.forEach(function (f, i) {
        if (!Number.isFinite(f.datos.e)) return;
        var q = P(f.datos);
        doc.circulo(q[0], q[1], 6.5, { relleno: NARANJA, trazo: false });
        doc.texto(q[0], q[1] + 2.5, String(i + 1), { fuente: 'Helvetica-Bold', tam: 7, color: [1, 1, 1], alinear: 'centro' });
      });
      // norte de la cuadrícula
      doc.texto(caja.x + caja.w - 16, caja.y + 18, 'N', { fuente: 'Helvetica-Bold', tam: 9, color: TINTA, alinear: 'centro' });
      doc.poligono([[caja.x + caja.w - 16, caja.y + 22], [caja.x + caja.w - 20, caja.y + 34], [caja.x + caja.w - 12, caja.y + 34]], { relleno: TINTA, trazo: false });
      y = caja.y + caja.h + 16;
      doc.texto(M, y, 'Superficie según el plano: ' + miles(t.superficie, 2) + ' m²  (' + (t.superficie / 10000).toFixed(4) + ' ha)', { fuente: 'Helvetica-Bold', tam: 10, color: TINTA });
      y += 14;
      doc.texto(M, y, 'Los números naranjas son los lugares donde se tomó cada foto.', { tam: 8.5, color: GRIS });
      y += 24;
      // coordenadas de los vértices, en columnas
      doc.texto(M, y, 'Vértices del terreno (UTM' + (t.zona ? ' ' + t.zona + t.hemisferio : '') + (t.marco ? ', ' + t.marco : '') + ')', { fuente: 'Helvetica-Bold', tam: 9.5, color: TINTA });
      y += 14;
      var cols = t.vertices.length > 24 ? 3 : t.vertices.length > 8 ? 2 : 1, filas = Math.ceil(t.vertices.length / cols), anchoCol = (W - 2 * M) / cols;
      var y0 = y, maxFilas = Math.floor((H - 50 - y0) / 11);
      t.vertices.slice(0, maxFilas * cols).forEach(function (v, i) {
        var c = Math.floor(i / Math.min(filas, maxFilas)), f = i % Math.min(filas, maxFilas);
        doc.texto(M + c * anchoCol, y0 + f * 11, (v.etiqueta || i + 1) + '   E ' + miles(v.e, 2) + '   N ' + miles(v.n, 2), { fuente: 'Courier', tam: 8, color: TINTA });
      });
      y = H; // las fotos empiezan en la hoja siguiente
    }

    function foto(f, i, alto) {
      var maxW = W - 2 * M, maxH = alto - (completo ? 92 : 80);
      var k = Math.min(maxW / f.ancho, maxH / f.alto), w = f.ancho * k, h = f.alto * k;
      doc.imagen(M + (maxW - w) / 2, y, w, h, f.jpeg);
      y += h + 12;
      var r = renglones(f.datos, completo);
      doc.texto(M, y, (completo ? 'Foto ' + (i + 1) + '  ·  ' : '') + r[0], { fuente: 'Helvetica-Bold', tam: 9.5, color: TINTA });
      y += 12;
      r.slice(1).forEach(function (l) { cortar(doc, l, W - 2 * M, 8.5).forEach(function (s) { doc.texto(M, y, s, { tam: 8.5, color: GRIS }); y += 11; }); });
      y += 10;
    }

    encabezado();
    if (completo) croquis();
    var altoFoto = 0, tope = H - 36;
    op.fotos.forEach(function (f, i) {
      if (!altoFoto || y + altoFoto > tope + 1) { if (altoFoto || y > tope - 300) encabezado(); altoFoto = (tope - y) / 2; }
      foto(f, i, altoFoto);
    });

    // pie de cada hoja (al final, cuando ya se sabe cuántas hay): aviso, número de hoja y crédito discreto
    return conPie(doc, pag);
  }

  function conPie(doc, total) {
    for (var i = 0; i < total; i++) {
      doc.irAPagina(i);
      doc.texto(M, H - 22, AVISO, { tam: 7.5, color: GRIS });
      doc.texto(W - M, H - 22, 'Página ' + (i + 1) + ' de ' + total, { tam: 7.5, color: GRIS, alinear: 'der' });
      doc.texto(W - M, H - 12, 'Hecho con TopoTerreno · Zavala Topografía', { tam: 6.5, color: [0.6, 0.57, 0.52], alinear: 'der' });
    }
    return doc.bytes();
  }

  return { crear: crear, renglones: renglones, AVISO: AVISO };
});
