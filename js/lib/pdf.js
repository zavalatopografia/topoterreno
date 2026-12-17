/*
 * Generador de PDF mínimo, sin internet y sin librerías (copia de TopoPuntos con fotos JPEG).
 * Texto (Helvetica, Helvetica-Bold, Courier, Courier-Bold con WinAnsi: acentos, ñ, °, ²),
 * líneas, rectángulos, polígonos, círculos y fotos JPEG (doc.imagen: se meten tal cual, sin volver a comprimir). Coordenadas en puntos (1 pt = 1/72 in) con el
 * origen ARRIBA a la izquierda (como en pantalla); la conversión a PDF se hace aquí.
 *
 * Uso:
 *   var doc = PDF.crear({ titulo: 'Cuadro' });   // hoja carta 612 × 792 pt
 *   doc.pagina();
 *   doc.texto(40, 60, 'Hola', { fuente: 'Helvetica-Bold', tam: 14 });
 *   var bytes = doc.bytes();                      // Uint8Array
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.PDF = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FUENTES = { 'Helvetica': 'F1', 'Helvetica-Bold': 'F2', 'Courier': 'F3', 'Courier-Bold': 'F4' };

  // Caracteres fuera de Latin-1 que sí existen en WinAnsi (0x80–0x9F) y algunos equivalentes.
  var WIN = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
    0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91,
    0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98,
    0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F,
    0x2032: 0x27, 0x2033: 0x22, 0x2212: 0x2D // ′ → '  ″ → "  − → -
  };

  /** Texto Unicode → cadena de bytes WinAnsi (un carácter por byte). Lo desconocido sale como '?'. */
  function aWinAnsi(texto) {
    var s = String(texto == null ? '' : texto), out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0x20 && c < 0x7F) out += s.charAt(i);
      else if (c >= 0xA0 && c <= 0xFF) out += String.fromCharCode(c);
      else if (WIN[c] != null) out += String.fromCharCode(WIN[c]);
      else if (c === 0x09 || c === 0x0A || c === 0x0D) out += ' ';
      else if (c >= 0xD800 && c <= 0xDBFF) { out += '?'; i++; }
      else out += '?';
    }
    return out;
  }
  function escapar(bytes) { return bytes.replace(/[\\()]/g, '\\$&'); }

  // Anchos de Helvetica (milésimas del tamaño) para ASCII 32–126 (tabla AFM estándar).
  var HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
    334, 260, 334, 584];
  // Letras acentuadas: mismo ancho que su letra base.
  var BASE = { 'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'ü': 'u', 'ñ': 'n', 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U', 'Ü': 'U', 'Ñ': 'N' };
  var OTROS = { '°': 400, '²': 333, '³': 333, '·': 278, '±': 584, '¿': 611, '¡': 333, '×': 584 };

  /** Ancho aproximado de un texto en puntos (exacto en Courier; en negritas de Helvetica, aproximado). */
  function ancho(texto, fuente, tam) {
    var s = String(texto == null ? '' : texto);
    fuente = fuente || 'Helvetica'; tam = tam || 10;
    if (fuente.indexOf('Courier') === 0) return s.length * 0.6 * tam;
    var total = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i), c = (BASE[ch] || ch).charCodeAt(0);
      total += OTROS[ch] || (c >= 32 && c <= 126 ? HELV[c - 32] : 556);
    }
    return total / 1000 * tam * (fuente === 'Helvetica-Bold' ? 1.06 : 1);
  }

  function num(v) { return (Math.round(v * 100) / 100).toString(); }
  function colorOp(rgb, trazo) {
    var c = rgb || [0, 0, 0];
    return num(c[0]) + ' ' + num(c[1]) + ' ' + num(c[2]) + (trazo ? ' RG' : ' rg');
  }

  /** Ancho, alto y canales de un JPEG (lee el marcador SOF). Lanza si no es JPEG. */
  function infoJpeg(b) {
    if (!b || b[0] !== 0xFF || b[1] !== 0xD8) throw new Error('La imagen no es JPEG.');
    var i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      var m = b[i + 1];
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7) || m === 0xFF) { i += m === 0xFF ? 1 : 2; continue; }
      var largo = b[i + 2] << 8 | b[i + 3];
      if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) {
        return { alto: b[i + 5] << 8 | b[i + 6], ancho: b[i + 7] << 8 | b[i + 8], canales: b[i + 9] };
      }
      i += 2 + largo;
    }
    throw new Error('No se pudo leer el tamaño de la imagen JPEG.');
  }

  function crear(opciones) {
    opciones = opciones || {};
    var W = opciones.ancho || 612, H = opciones.alto || 792;
    var paginas = [], ops = null, imagenes = [];

    function y(v) { return num(H - v); }
    function estilo(o) {
      var s = '';
      if (o.relleno) s += colorOp(o.relleno, false) + ' ';
      if (o.trazo !== false) s += colorOp(o.trazo || [0, 0, 0], true) + ' ' + num(o.grosor || 0.75) + ' w ';
      if (o.punteado) s += '[' + o.punteado.join(' ') + '] 0 d ';
      return s;
    }
    function pintar(o) {
      if (o.relleno && o.trazo !== false) return 'B';
      if (o.relleno) return 'f';
      return 'S';
    }
    function necesitaPagina() { if (!ops) throw new Error('Primero llama a pagina().'); }

    var doc = {
      ancho: W, alto: H,
      pagina: function () { ops = []; paginas.push(ops); return doc; },
      /** Vuelve a escribir en una hoja ya creada (0 = la primera), por ejemplo para el pie con el total de hojas. */
      irAPagina: function (i) { if (!paginas[i]) throw new Error('No existe la hoja ' + (i + 1) + '.'); ops = paginas[i]; return doc; },
      get paginas() { return paginas.length; },
      texto: function (x, yy, txt, o) {
        necesitaPagina(); o = o || {};
        var f = FUENTES[o.fuente] ? o.fuente : 'Helvetica', t = o.tam || 10;
        var w = ancho(txt, f, t);
        if (o.alinear === 'der') x -= w; else if (o.alinear === 'centro') x -= w / 2;
        if (o.angulo) {   // girado (grados, contra las manecillas) alrededor de (x, yy); alinear 'centro' lo centra en ese punto
          var ra = o.angulo * Math.PI / 180, cs = Math.cos(ra), sn = Math.sin(ra), dx = o.alinear === 'centro' ? -w / 2 : o.alinear === 'der' ? -w : 0;
          x += (o.alinear === 'centro' ? w / 2 : o.alinear === 'der' ? w : 0);
          var px = x + dx * cs, py = parseFloat(y(yy)) + dx * sn;
          ops.push('BT /' + FUENTES[f] + ' ' + num(t) + ' Tf ' + colorOp(o.color, false) + ' ' + [cs, sn, -sn, cs, px, py].map(num).join(' ') + ' Tm (' + escapar(aWinAnsi(txt)) + ') Tj ET');
          return doc;
        }
        ops.push('BT /' + FUENTES[f] + ' ' + num(t) + ' Tf ' + colorOp(o.color, false) + ' ' + num(x) + ' ' + y(yy) + ' Td (' + escapar(aWinAnsi(txt)) + ') Tj ET');
        return doc;
      },
      linea: function (x1, y1, x2, y2, o) {
        necesitaPagina(); o = o || {};
        ops.push('q ' + estilo(o) + num(x1) + ' ' + y(y1) + ' m ' + num(x2) + ' ' + y(y2) + ' l S Q');
        return doc;
      },
      rect: function (x, yy, w, h, o) {
        necesitaPagina(); o = o || {};
        ops.push('q ' + estilo(o) + num(x) + ' ' + y(yy + h) + ' ' + num(w) + ' ' + num(h) + ' re ' + pintar(o) + ' Q');
        return doc;
      },
      poligono: function (puntos, o) {
        necesitaPagina(); o = o || {};
        if (!puntos.length) return doc;
        var p = puntos.map(function (q, i) { return num(q[0]) + ' ' + y(q[1]) + (i ? ' l' : ' m'); }).join(' ');
        ops.push('q ' + estilo(o) + p + ' h ' + pintar(o) + ' Q');
        return doc;
      },
      circulo: function (cx, cy, r, o) {
        necesitaPagina(); o = o || {};
        var k = 0.5523 * r, Y = H - cy;
        var p = num(cx + r) + ' ' + num(Y) + ' m ' +
          num(cx + r) + ' ' + num(Y + k) + ' ' + num(cx + k) + ' ' + num(Y + r) + ' ' + num(cx) + ' ' + num(Y + r) + ' c ' +
          num(cx - k) + ' ' + num(Y + r) + ' ' + num(cx - r) + ' ' + num(Y + k) + ' ' + num(cx - r) + ' ' + num(Y) + ' c ' +
          num(cx - r) + ' ' + num(Y - k) + ' ' + num(cx - k) + ' ' + num(Y - r) + ' ' + num(cx) + ' ' + num(Y - r) + ' c ' +
          num(cx + k) + ' ' + num(Y - r) + ' ' + num(cx + r) + ' ' + num(Y - k) + ' ' + num(cx + r) + ' ' + num(Y) + ' c';
        ops.push('q ' + estilo(o) + p + ' h ' + pintar(o) + ' Q');
        return doc;
      },
      /** Foto JPEG (Uint8Array) en el rectángulo x, y, w, h (origen arriba a la izquierda). */
      imagen: function (x, yy, w, h, jpeg) {
        necesitaPagina();
        // la misma imagen (por ejemplo, el logo en cada hoja) se guarda una sola vez
        var k = 0;
        for (var j = 0; j < imagenes.length; j++) if (imagenes[j].bytes === jpeg) { k = j + 1; break; }
        if (!k) { imagenes.push({ bytes: jpeg, info: infoJpeg(jpeg) }); k = imagenes.length; }
        ops.push('q ' + num(w) + ' 0 0 ' + num(h) + ' ' + num(x) + ' ' + y(yy + h) + ' cm /Im' + k + ' Do Q');
        return doc;
      },
      /** El PDF terminado, como Uint8Array. */
      bytes: function () {
        if (!paginas.length) doc.pagina();
        var objetos = []; // texto de cada objeto, índice = número - 1
        var nFuentes = 4, primeraPagina = 3 + nFuentes; // 1 catálogo, 2 páginas, 3–6 fuentes
        var kids = paginas.map(function (_, i) { return (primeraPagina + i * 2) + ' 0 R'; });
        objetos[0] = '<< /Type /Catalog /Pages 2 0 R >>';
        objetos[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + paginas.length + ' >>';
        Object.keys(FUENTES).forEach(function (nombre, i) {
          objetos[2 + i] = '<< /Type /Font /Subtype /Type1 /BaseFont /' + nombre + ' /Encoding /WinAnsiEncoding >>';
        });
        // las fotos van después de las páginas
        var primeraImagen = primeraPagina + paginas.length * 2;
        var xo = imagenes.map(function (_, i) { return '/Im' + (i + 1) + ' ' + (primeraImagen + i) + ' 0 R'; }).join(' ');
        var recursos = '<< /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>' + (xo ? ' /XObject << ' + xo + ' >>' : '') + ' >>';
        paginas.forEach(function (p, i) {
          var nPag = primeraPagina + i * 2, nCont = nPag + 1;
          var contenido = p.join('\n');
          objetos[nPag - 1] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources ' + recursos + ' /Contents ' + nCont + ' 0 R >>';
          objetos[nCont - 1] = '<< /Length ' + contenido.length + ' >>\nstream\n' + contenido + '\nendstream';
        });
        imagenes.forEach(function (im, i) {
          var cs = im.info.canales === 1 ? '/DeviceGray' : im.info.canales === 4 ? '/DeviceCMYK /Decode [1 0 1 0 1 0 1 0]' : '/DeviceRGB', s = '';
          for (var k = 0; k < im.bytes.length; k += 8192) s += String.fromCharCode.apply(null, im.bytes.subarray ? im.bytes.subarray(k, k + 8192) : im.bytes.slice(k, k + 8192));
          objetos[primeraImagen - 1 + i] = '<< /Type /XObject /Subtype /Image /Width ' + im.info.ancho + ' /Height ' + im.info.alto +
            ' /ColorSpace ' + cs + ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>\nstream\n' + s + '\nendstream';
        });
        var info = objetos.length + 1;
        objetos.push('<< /Producer (TopoTerreno) /Title (' + escapar(aWinAnsi(opciones.titulo || 'Documento')) + ') >>');

        var salida = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', offsets = [];
        objetos.forEach(function (o, i) {
          offsets.push(salida.length);
          salida += (i + 1) + ' 0 obj\n' + o + '\nendobj\n';
        });
        var xref = salida.length;
        salida += 'xref\n0 ' + (objetos.length + 1) + '\n0000000000 65535 f \n';
        offsets.forEach(function (off) { salida += ('0000000000' + off).slice(-10) + ' 00000 n \n'; });
        salida += 'trailer\n<< /Size ' + (objetos.length + 1) + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';

        var u = new Uint8Array(salida.length);
        for (var k = 0; k < salida.length; k++) u[k] = salida.charCodeAt(k) & 0xFF;
        return u;
      }
    };
    return doc;
  }

  return { crear: crear, ancho: ancho, aWinAnsi: aWinAnsi, infoJpeg: infoJpeg };
});
