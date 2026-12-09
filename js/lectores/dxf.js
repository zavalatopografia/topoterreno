/*
 * Lector de DXF (AutoCAD, formato de texto): saca puntos de un dibujo para la libreta.
 *   - POINT: cada punto. Su número y descripción salen de los textos (TEXT/MTEXT) más cercanos que estén en capas
 *     como NUMEROS / PUNTO / ID y DESCRIPCION / CODIGO (así es el DXF que exporta esta app y muchos dibujos de campo).
 *     Sin texto, se numeran en orden y la descripción es la capa.
 *   - INSERT (bloques): el punto de inserción; número, descripción y elevación salen de sus atributos (ATTRIB).
 *   - Si el dibujo no tiene puntos ni bloques: los vértices de polilíneas y líneas, sin repetir.
 *   - Además regresa las líneas del dibujo (LINE, LWPOLYLINE con sus curvas, POLYLINE, ARC, CIRCLE) para que el croquis
 *     se vea como en AutoCAD; los puntos que salen de vértices llevan dib: true (ya tienen sus líneas).
 * Solo se lee la sección ENTITIES del espacio modelo (no lo que está dentro de definiciones de bloque ni en papel).
 * Unidades del encabezado ($INSUNITS): 6 metros, 2 pies, 21 pies de EE. UU. Los números se dejan como están en el dibujo:
 * 4 (mm) y 5 (cm) solo se avisan, porque la plantilla métrica de AutoCAD trae milímetros aunque se dibuje en metros.
 * En DXF, X = Este (código 10), Y = Norte (20), Z = elevación (30).
 * También reconoce un DWG (binario de AutoCAD) y un DXF binario para avisar qué hacer. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.LECTORES_DXF = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AVISO_DWG = 'Ese archivo es un dibujo DWG de AutoCAD (formato cerrado): la app no lo puede leer. En AutoCAD usa ' +
    '"Guardar como" → DXF y abre el DXF, o exporta los puntos a CSV (en Civil 3D: Puntos → Exportar puntos, formato PNEZD).';
  var AVISO_BINARIO = 'Ese DXF está guardado en formato binario. En AutoCAD vuelve a guardarlo como DXF de texto (ASCII) y ábrelo otra vez.';

  var CAPA_NUM = /(^|[^A-Z])(NUM|NUMERO|NUMEROS|NUMS|PUNTO|PUNTOS|PNT|PT|PTO|POINT|NOMBRE|ID|NO)([^A-Z]|$)/i;
  var CAPA_DESC = /(DESC|DESCRIPCION|DESCRIPCIÓN|COD|CODIGO|CÓDIGO|CLAVE|NOTA)/i;
  var ETIQ_ELEV = /(ELEV|COTA|ALTURA|^Z$)/i;

  function esDwg(t) { return /^AC10\d\d/.test(t); }
  function esDxfBinario(t) { return /^AutoCAD Binary DXF/.test(t); }
  function esDxf(lineas) {
    // empieza con  0 / SECTION  (con espacios opcionales)
    for (var i = 0; i < lineas.length - 1; i++) {
      if (!lineas[i].trim()) continue;
      return lineas[i].trim() === '0' && lineas[i + 1].trim().toUpperCase() === 'SECTION';
    }
    return false;
  }
  function num(v) { var t = String(v).trim(); return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(t) ? parseFloat(t) : NaN; }
  function limpiarTexto(t) {
    return String(t).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/\\[~]/g, ' ').replace(/[{}]/g, '').replace(/%%[cdpCDP]/g, '').trim();
  }

  /** Pares (código, valor) de las entidades del espacio modelo, agrupadas por entidad. */
  function entidades(lineas) {
    var unidad = 0, seccion = '', ents = [], actual = null, enInsunits = false;
    for (var i = 0; i + 1 < lineas.length; i += 2) {
      var c = parseInt(lineas[i].trim(), 10), v = lineas[i + 1].replace(/\s+$/, '');
      if (isNaN(c)) { i--; continue; }   // renglón suelto: se recupera el paso
      if (c === 0) {
        var tipo = v.trim().toUpperCase();
        if (tipo === 'SECTION') { seccion = ''; actual = null; continue; }
        if (tipo === 'ENDSEC') { seccion = ''; actual = null; continue; }
        if (seccion === 'ENTITIES') { actual = { tipo: tipo, pares: [] }; ents.push(actual); }
        else actual = null;
        continue;
      }
      if (c === 2 && seccion === '' && !actual) { seccion = v.trim().toUpperCase(); continue; }
      if (seccion === 'HEADER') {
        if (c === 9) { enInsunits = v.trim().toUpperCase() === '$INSUNITS'; continue; }
        if (enInsunits && c === 70) { unidad = parseInt(v, 10) || 0; enInsunits = false; }
        continue;
      }
      if (actual) actual.pares.push([c, v]);
    }
    return { ents: ents, insunits: unidad };
  }
  function valor(pares, codigo) { for (var i = 0; i < pares.length; i++) if (pares[i][0] === codigo) return pares[i][1]; return null; }
  function capa(e) { return (valor(e.pares, 8) || '0').trim(); }
  function enPapel(e) { return String(valor(e.pares, 67) || '').trim() === '1'; }

  /**
   * @param {string} texto  el archivo completo
   * @returns {{fmt, pts: {p, n, e, z, d, txt}[], unidad: 'm'|'ft'|'usft'|null, nota, aviso?}|null}
   *   null si no es DXF ni DWG. Con aviso (y sin puntos) si es un DWG o un DXF binario.
   */
  function leer(texto) {
    var t = String(texto == null ? '' : texto).replace(/^﻿/, '');
    if (esDwg(t)) return { fmt: 'AutoCAD DWG', pts: [], unidad: null, nota: '', aviso: AVISO_DWG };
    if (esDxfBinario(t)) return { fmt: 'AutoCAD DXF binario', pts: [], unidad: null, nota: '', aviso: AVISO_BINARIO };
    var lineas = t.replace(/\r/g, '').split('\n');
    if (!esDxf(lineas)) return null;
    var r = entidades(lineas);
    var escala = 1;   // los números como están en el dibujo; la unidad se elige en la app
    var unidad = { 6: 'm', 2: 'ft', 21: 'usft' }[r.insunits] || null;
    var avisoUnidad = { 4: 'milímetros', 5: 'centímetros' }[r.insunits];
    if (avisoUnidad) avisoUnidad = 'El dibujo dice estar en ' + avisoUnidad + ' (así viene la plantilla métrica de AutoCAD aunque se dibuje en metros). ' +
      'Se dejaron los números tal como están en el dibujo; si de verdad son ' + avisoUnidad + ', elígelo en "Unidades".';

    // agrupar: las ATTRIB van con su INSERT y los VERTEX con su POLYLINE (hasta SEQEND)
    var lista = [], padre = null;
    r.ents.forEach(function (e) {
      if (e.tipo === 'ATTRIB' || e.tipo === 'VERTEX') { if (padre) padre.hijos.push(e); return; }
      if (e.tipo === 'SEQEND') { padre = null; return; }
      e.hijos = [];
      if (enPapel(e)) { padre = null; return; }
      lista.push(e);
      padre = (e.tipo === 'INSERT' || e.tipo === 'POLYLINE') ? e : null;
    });

    function coord(pares, cx, cy, cz) {
      var x = valor(pares, cx), y = valor(pares, cy), z = valor(pares, cz);
      var e = num(x), n = num(y), zz = num(z);
      if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
      return { e: e * escala, n: n * escala, z: Number.isFinite(zz) ? zz * escala : null,
        txt: escala === 1 ? { n: String(y).trim(), e: String(x).trim(), z: Number.isFinite(zz) ? String(z).trim() : '' } : null };
    }

    var pts = [], textos = [], vertices = [], lineas = [], puntosSueltos = 0, bloques = 0;
    function linea(e, vs, cerrada) { if (vs.length >= 2) lineas.push({ capa: capa(e), cerrada: !!cerrada, v: vs.map(function (q) { return { n: q.n, e: q.e, z: q.z }; }) }); }
    // arco de (x0, y0) a (x1, y1) con "bulge" b (tan de 1/4 del ángulo; positivo = antihorario), en tramos de ~5°
    function arcoBulge(a, b, bulge) {
      var ang = 4 * Math.atan(bulge), d = Math.hypot(b.e - a.e, b.n - a.n);
      if (!d || Math.abs(ang) < 1e-9) return [];
      var r = d / (2 * Math.sin(ang / 2)), mx = (a.e + b.e) / 2, my = (a.n + b.n) / 2;
      var h = r * Math.cos(ang / 2), ux = -(b.n - a.n) / d, uy = (b.e - a.e) / d;
      var cx = mx + ux * h, cy = my + uy * h, t0 = Math.atan2(a.n - cy, a.e - cx), nseg = Math.max(2, Math.ceil(Math.abs(ang) / (5 * Math.PI / 180)));
      var res = [];
      for (var k = 1; k < nseg; k++) { var t = t0 + ang * k / nseg; res.push({ e: cx + Math.abs(r) * Math.cos(t), n: cy + Math.abs(r) * Math.sin(t), z: a.z }); }
      return res;
    }
    function arco(cx, cy, r, a0, a1, z) {
      while (a1 <= a0) a1 += 360;
      var nseg = Math.max(4, Math.ceil((a1 - a0) / 5)), res = [];
      for (var k = 0; k <= nseg; k++) { var t = (a0 + (a1 - a0) * k / nseg) * Math.PI / 180; res.push({ e: cx + r * Math.cos(t), n: cy + r * Math.sin(t), z: z }); }
      return res;
    }
    lista.forEach(function (e) {
      if (e.tipo === 'POINT') {
        var c = coord(e.pares, 10, 20, 30);
        if (c) { c.capa = capa(e); c.origen = 'POINT'; pts.push(c); puntosSueltos++; }
      } else if (e.tipo === 'INSERT') {
        var ci = coord(e.pares, 10, 20, 30);
        if (!ci) return;
        ci.capa = capa(e); ci.origen = 'INSERT'; ci.bloque = (valor(e.pares, 2) || '').trim();
        e.hijos.forEach(function (a) {
          var tag = (valor(a.pares, 2) || '').trim(), v = limpiarTexto(valor(a.pares, 1) || '');
          if (!v) return;
          if (CAPA_NUM.test(tag) && ci.nombre == null) ci.nombre = v;
          else if (ETIQ_ELEV.test(tag) && ci.elevAtrib == null) ci.elevAtrib = v;
          else if (CAPA_DESC.test(tag) && ci.desc == null) ci.desc = v;
        });
        pts.push(ci); bloques++;
      } else if (e.tipo === 'TEXT' || e.tipo === 'MTEXT') {
        var ct = coord(e.pares, 10, 20, 30), h = num(valor(e.pares, 40));
        var txt = e.tipo === 'MTEXT'
          ? limpiarTexto(e.pares.filter(function (p) { return p[0] === 3 || p[0] === 1; }).map(function (p) { return p[1]; }).join(''))
          : limpiarTexto(valor(e.pares, 1) || '');
        if (ct && txt) textos.push({ e: ct.e, n: ct.n, h: Number.isFinite(h) && h > 0 ? h * escala : 1, texto: txt, capa: capa(e) });
      } else if (e.tipo === 'LWPOLYLINE') {
        var elev = num(valor(e.pares, 38)), xs = [], cerrada = (parseInt(valor(e.pares, 70), 10) & 1) === 1;
        e.pares.forEach(function (p) {
          if (p[0] === 10) xs.push({ x: p[1] });
          else if (p[0] === 20 && xs.length) xs[xs.length - 1].y = p[1];
          else if (p[0] === 42 && xs.length) xs[xs.length - 1].bulge = num(p[1]);
        });
        var vsL = [], trazo = [];
        xs.forEach(function (q) { var c = coord([[10, q.x], [20, q.y], [30, Number.isFinite(elev) ? String(elev) : null]], 10, 20, 30); if (c) { c.capa = capa(e); c.bulge = q.bulge; vertices.push(c); vsL.push(c); } });
        vsL.forEach(function (c, k) {
          trazo.push(c);
          var sig = vsL[k + 1] || (cerrada ? vsL[0] : null);
          if (sig && c.bulge) trazo = trazo.concat(arcoBulge(c, sig, c.bulge));
        });
        if (cerrada && trazo.length) trazo.push(trazo[0]);
        linea(e, trazo, false);
      } else if (e.tipo === 'POLYLINE') {
        var vsP = [];
        e.hijos.forEach(function (v) { var c = coord(v.pares, 10, 20, 30); if (c) { c.capa = capa(e); vertices.push(c); vsP.push(c); } });
        if ((parseInt(valor(e.pares, 70), 10) & 1) === 1 && vsP.length) vsP.push(vsP[0]);
        linea(e, vsP, false);
      } else if (e.tipo === 'LINE') {
        var ab = [coord(e.pares, 10, 20, 30), coord(e.pares, 11, 21, 31)];
        ab.forEach(function (c) { if (c) { c.capa = capa(e); vertices.push(c); } });
        if (ab[0] && ab[1]) linea(e, ab, false);
      } else if (e.tipo === 'ARC' || e.tipo === 'CIRCLE') {
        var cc = coord(e.pares, 10, 20, 30), rr = num(valor(e.pares, 40));
        if (cc && rr > 0) {
          var a0 = e.tipo === 'ARC' ? num(valor(e.pares, 50)) : 0, a1 = e.tipo === 'ARC' ? num(valor(e.pares, 51)) : 360;
          if (Number.isFinite(a0) && Number.isFinite(a1)) linea(e, arco(cc.e, cc.n, rr * escala, a0, a1, cc.z), false);
        }
      }
    });

    var nota = [];
    if (!pts.length && vertices.length) {
      // sin puntos ni bloques: los vértices de las líneas, sin repetir (a menos de 1 mm)
      var vistos = {};
      vertices.forEach(function (v) {
        var k = Math.round(v.e * 1000) + ',' + Math.round(v.n * 1000);
        if (vistos[k]) return;
        vistos[k] = true; v.origen = 'VERTICE'; v.dib = true; pts.push(v);
      });
      nota.push('El dibujo no tiene puntos ni bloques: se tomaron los ' + pts.length + ' vértices de sus líneas y polilíneas');
    }

    // textos de número y descripción junto a cada POINT (el más cercano, a menos de 3 alturas de texto)
    function cercano(lista, p) {
      var mejor = null, dmin = Infinity;
      lista.forEach(function (t) { var d = Math.hypot(t.e - p.e, t.n - p.n); if (d <= 3 * t.h + 1e-9 && d < dmin) { dmin = d; mejor = t; } });
      return mejor;
    }
    var tNum = textos.filter(function (t) { return CAPA_NUM.test(t.capa); });
    var tDesc = textos.filter(function (t) { return CAPA_DESC.test(t.capa) && !CAPA_NUM.test(t.capa); });
    pts.forEach(function (p) {
      if (p.origen !== 'POINT') return;
      var tn = cercano(tNum, p); if (tn) p.nombre = tn.texto;
      var td = cercano(tDesc, p); if (td) p.desc = td.texto;
    });

    // números para los que no tienen
    var usados = {}, k = 1;
    pts.forEach(function (p) { if (p.nombre != null) usados[p.nombre] = true; });
    var salida = pts.map(function (p) {
      var nombre = p.nombre;
      if (nombre == null || nombre === '') { while (usados[String(k)]) k++; nombre = String(k); usados[nombre] = true; }
      var z = p.z;
      if ((z == null || z === 0) && p.elevAtrib != null && Number.isFinite(num(p.elevAtrib))) z = num(p.elevAtrib) * escala;
      var d = p.desc != null ? p.desc : (p.origen === 'INSERT' && p.bloque ? p.bloque : p.capa);
      var punto = { p: nombre, n: p.n, e: p.e, z: z, d: d || '' };
      if (p.txt) punto.txt = p.txt;
      if (p.dib) punto.dib = true;   // vértice de una línea del dibujo
      return punto;
    });
    if (puntosSueltos) nota.unshift(puntosSueltos + ' puntos (POINT)');
    if (bloques) nota.unshift(bloques + ' bloques');
    if (!salida.length) nota = ['El dibujo no tiene puntos, bloques ni líneas en el espacio modelo'];
    var r2 = { fmt: 'AutoCAD DXF', pts: salida, unidad: unidad, nota: nota.join(' · '), lineas: lineas };
    if (avisoUnidad) r2.avisoUnidad = avisoUnidad;
    return r2;
  }

  return { leer: leer, AVISO_DWG: AVISO_DWG };
});
