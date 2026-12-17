/*
 * Shapefile de ESRI (para QGIS, ArcGIS, catastro y cualquier SIG), sin internet y sin librerías.
 * Se escribe como lo describe "ESRI Shapefile Technical Description" (julio de 1998): .shp con las figuras, .shx con su
 * índice y .dbf (dBASE III) con los datos de cada una; además .cpg con "UTF-8" para que los acentos se lean bien.
 *
 *   Puntos:     Point (1), o PointZ (11) si todos tienen elevación. Campos PUNTO, NORTE, ESTE, ELEV y DESC.
 *   Líneas:     PolyLine (3) / PolyLineZ (13): las líneas abiertas. Campos CODIGO y LARGO.
 *   Polígonos:  Polygon (5) / PolygonZ (15): las líneas cerradas, con el anillo en el sentido de las manecillas del
 *               reloj (como pide el formato). Campos CODIGO, AREA y PERIMETRO (calculados con coordenadas relativas al
 *               primer vértice, para no perder decimales con las UTM completas).
 *
 * X = Este, Y = Norte, en la unidad de quien llama. El .prj (sistema de coordenadas) solo va si quien llama lo da:
 * prjUtm(marco, zona, hemisferio) lo arma para UTM en los marcos de MARCOS_PRJ (nombres y códigos EPSG como los da
 * epsg.io, revisados el 2026-12-17). Nunca se adivina: sin marco no hay .prj y se elige al abrirlo en el SIG.
 * Las figuras con Z no usan medidas M: van con el valor "sin dato" (menor que -10^38).
 *
 * Uso:
 *   SHP.capas({ base: 'lote', puntos: [{p, n, e, z, d}], lineas: [{codigo, indices, cerrada}], texto: fn(v, p, k) })
 *     → [{nombre: 'lote_puntos.shp', datos: Uint8Array}, …]
 *   SHP.zip(archivos) → Uint8Array con todo en un .zip (sin comprimir), para mandarlo por WhatsApp o correo.
 *   op.prj (texto, opcional) agrega el .prj a cada capa.
 *   texto(valor, punto, clave) da el texto de cada número (decimales de Exportar); el .dbf lo guarda tal cual.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.SHP = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SIN_DATO = -1e39;   // M "sin dato": cualquier número menor que -10^38

  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }

  /** Escritor de bytes con enteros big/little endian y dobles little endian. */
  function Bytes(n) {
    var buf = new ArrayBuffer(n), v = new DataView(buf), pos = 0;
    return {
      bytes: new Uint8Array(buf),
      be: function (x) { v.setInt32(pos, x, false); pos += 4; },
      le: function (x) { v.setInt32(pos, x, true); pos += 4; },
      dbl: function (x) { v.setFloat64(pos, x, true); pos += 8; },
      u8: function (x) { v.setUint8(pos, x); pos += 1; },
      u16: function (x) { v.setUint16(pos, x, true); pos += 2; },
      u32: function (x) { v.setUint32(pos, x, true); pos += 4; },
      raw: function (b) { new Uint8Array(buf).set(b, pos); pos += b.length; },
      pos: function () { return pos; }
    };
  }

  function caja(xs, ys) {
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  }

  /** Contenido de una figura (sin el encabezado del registro). */
  function figura(tipo, partes) {
    var pts = [].concat.apply([], partes), conZ = tipo === 11 || tipo === 13 || tipo === 15;
    if (tipo === 1 || tipo === 11) {
      var b = Bytes(tipo === 1 ? 20 : 36), q = pts[0];
      b.le(tipo); b.dbl(q.x); b.dbl(q.y);
      if (conZ) { b.dbl(q.z); b.dbl(SIN_DATO); }
      return b.bytes;
    }
    var n = pts.length, largo = 44 + 4 * partes.length + 16 * n + (conZ ? 32 + 16 * n : 0);
    var w = Bytes(largo), cj = caja(pts.map(function (p) { return p.x; }), pts.map(function (p) { return p.y; }));
    w.le(tipo); cj.forEach(w.dbl); w.le(partes.length); w.le(n);
    var k = 0; partes.forEach(function (pa) { w.le(k); k += pa.length; });
    pts.forEach(function (p) { w.dbl(p.x); w.dbl(p.y); });
    if (conZ) {
      var zs = pts.map(function (p) { return p.z; });
      w.dbl(Math.min.apply(null, zs)); w.dbl(Math.max.apply(null, zs)); zs.forEach(w.dbl);
      w.dbl(SIN_DATO); w.dbl(SIN_DATO); pts.forEach(function () { w.dbl(SIN_DATO); });
    }
    return w.bytes;
  }

  /** .shp y .shx de una capa: figuras = [{partes: [[{x, y, z}]]}] */
  function shpShx(tipo, figuras) {
    var contenidos = figuras.map(function (f) { return figura(tipo, f.partes); });
    var largoShp = 100 + contenidos.reduce(function (s, c) { return s + 8 + c.length; }, 0), largoShx = 100 + 8 * figuras.length;
    var todos = [].concat.apply([], figuras.map(function (f) { return [].concat.apply([], f.partes); }));
    var cj = caja(todos.map(function (p) { return p.x; }), todos.map(function (p) { return p.y; }));
    var zs = todos.map(function (p) { return p.z; }), conZ = tipo === 11 || tipo === 13 || tipo === 15;
    function encabezado(b, largo) {
      b.be(9994); for (var i = 0; i < 5; i++) b.be(0);
      b.be(largo / 2); b.le(1000); b.le(tipo);
      cj.forEach(b.dbl);
      b.dbl(conZ ? Math.min.apply(null, zs) : 0); b.dbl(conZ ? Math.max.apply(null, zs) : 0); b.dbl(0); b.dbl(0);
    }
    var shp = Bytes(largoShp), shx = Bytes(largoShx);
    encabezado(shp, largoShp); encabezado(shx, largoShx);
    contenidos.forEach(function (c, i) {
      shx.be(shp.pos() / 2); shx.be(c.length / 2);
      shp.be(i + 1); shp.be(c.length / 2); shp.raw(c);
    });
    return { shp: shp.bytes, shx: shx.bytes };
  }

  /** Corta un texto a n bytes de UTF-8 sin partir una letra. */
  function cortar(b, n) {
    if (b.length <= n) return b;
    var k = n; while (k > 0 && (b[k] & 0xC0) === 0x80) k--;
    return b.slice(0, k);
  }

  /**
   * .dbf (dBASE III) con campos C (texto) y N (número escrito como texto, con sus decimales).
   * @param {{nombre, tipo: 'C'|'N'}[]} campos
   * @param {(string|null)[][]} filas  un texto por campo ('' o null = vacío)
   */
  function dbf(campos, filas, hoy) {
    var celdas = filas.map(function (f) { return f.map(function (v) { return utf8(v == null ? '' : String(v)); }); });
    var defs = campos.map(function (c, j) {
      var largo = 1, dec = 0;
      celdas.forEach(function (f) { if (f[j].length > largo) largo = f[j].length; });
      if (c.tipo === 'N') {
        filas.forEach(function (f) { var m = /\.(\d+)$/.exec(f[j] || ''); if (m && m[1].length > dec) dec = m[1].length; });
        largo = Math.min(Math.max(largo, dec + 2), 24); dec = Math.min(dec, 15);
      } else largo = Math.min(largo, 254);
      return { nombre: c.nombre, tipo: c.tipo, largo: largo, dec: dec };
    });
    var largoFila = 1 + defs.reduce(function (s, d) { return s + d.largo; }, 0), largoEnc = 32 + 32 * defs.length + 1;
    var b = Bytes(largoEnc + largoFila * filas.length + 1);
    b.u8(3); b.u8(hoy.getFullYear() - 1900); b.u8(hoy.getMonth() + 1); b.u8(hoy.getDate());
    b.u32(filas.length); b.u16(largoEnc); b.u16(largoFila);
    for (var i = 0; i < 20; i++) b.u8(0);
    defs.forEach(function (d) {
      var nom = utf8(d.nombre); for (var k = 0; k < 11; k++) b.u8(k < nom.length ? nom[k] : 0);
      b.u8(d.tipo.charCodeAt(0)); b.u32(0); b.u8(d.largo); b.u8(d.dec);
      for (k = 0; k < 14; k++) b.u8(0);
    });
    b.u8(0x0D);
    celdas.forEach(function (f) {
      b.u8(0x20);
      defs.forEach(function (d, j) {
        var t = d.tipo === 'C' ? cortar(f[j], d.largo) : f[j].slice(0, d.largo), relleno = d.largo - t.length, k;
        if (d.tipo === 'N') { for (k = 0; k < relleno; k++) b.u8(0x20); b.raw(t); }   // números a la derecha
        else { b.raw(t); for (k = 0; k < relleno; k++) b.u8(0x20); }                // textos a la izquierda
      });
    });
    b.u8(0x1A);
    return b.bytes;
  }

  /** Área con signo (positiva = contra las manecillas, con X al Este y Y al Norte), relativa al primer vértice. */
  function areaConSigno(q) {
    var s = 0, o = q[0];
    for (var i = 0; i < q.length; i++) { var a = q[i], c = q[(i + 1) % q.length]; s += (a.x - o.x) * (c.y - o.y) - (c.x - o.x) * (a.y - o.y); }
    return s / 2;
  }
  function largo(q, cerrada) {
    var s = 0;
    for (var i = 0; i + 1 < q.length; i++) s += Math.hypot(q[i + 1].x - q[i].x, q[i + 1].y - q[i].y);
    if (cerrada && q.length > 2) s += Math.hypot(q[0].x - q[q.length - 1].x, q[0].y - q[q.length - 1].y);
    return s;
  }
  function f3(v) { var t = v.toFixed(3); return t === '-0.000' ? '0.000' : t; }

  /**
   * Las capas que haya (puntos siempre; líneas y polígonos si hay líneas por código), cada una con .shp, .shx, .dbf y .cpg.
   * @param {{base, puntos, lineas?, texto?: function(valor, punto, clave): string, hoy?: Date}} op
   * @returns {{nombre, datos: Uint8Array}[]}
   */
  function capas(op) {
    var pts = op.puntos || [], hoy = op.hoy || new Date();
    var texto = op.texto || function (v) { return Number.isFinite(v) ? String(v) : ''; };
    if (!pts.length) throw new Error('No hay puntos para exportar.');
    var val = function (p, k) { var t = texto(p[k], p, k); t = t == null ? '' : String(t).trim(); return t; };
    var xyz = pts.map(function (p) {
      var et = val(p, 'e'), nt = val(p, 'n'), zt = val(p, 'z');
      var x = et === '' ? NaN : Number(et), y = nt === '' ? NaN : Number(nt);   // Number('') daría 0
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Al punto ' + p.p + ' le faltan coordenadas.');
      return { x: x, y: y, z: zt === '' ? NaN : Number(zt) };
    });
    var todosZ = xyz.every(function (q) { return Number.isFinite(q.z); });
    var salida = [];
    function capa(sufijo, tipo, figuras, campos, filas) {
      var ss = shpShx(tipo, figuras), nom = op.base + '_' + sufijo;
      salida.push({ nombre: nom + '.shp', datos: ss.shp }, { nombre: nom + '.shx', datos: ss.shx },
        { nombre: nom + '.dbf', datos: dbf(campos, filas, hoy) }, { nombre: nom + '.cpg', datos: utf8('UTF-8') });
      if (op.prj) salida.push({ nombre: nom + '.prj', datos: utf8(op.prj) });
    }
    capa('puntos', todosZ ? 11 : 1, xyz.map(function (q) { return { partes: [[q]] }; }),
      [{ nombre: 'PUNTO', tipo: 'C' }, { nombre: 'NORTE', tipo: 'N' }, { nombre: 'ESTE', tipo: 'N' }, { nombre: 'ELEV', tipo: 'N' }, { nombre: 'DESC', tipo: 'C' }],
      pts.map(function (p) { return [String(p.p), val(p, 'n'), val(p, 'e'), val(p, 'z'), p.d || '']; }));
    var lineas = (op.lineas || []).filter(function (l) { return l.indices && l.indices.length >= (l.cerrada ? 3 : 2); });
    var abiertas = lineas.filter(function (l) { return !l.cerrada; }), cerradas = lineas.filter(function (l) { return l.cerrada; });
    var conZ = function (l) { return l.indices.every(function (i) { return Number.isFinite(xyz[i].z); }); };
    if (abiertas.length) {
      var zL = abiertas.every(conZ);
      capa('lineas', zL ? 13 : 3, abiertas.map(function (l) { return { partes: [l.indices.map(function (i) { return xyz[i]; })] }; }),
        [{ nombre: 'CODIGO', tipo: 'C' }, { nombre: 'LARGO', tipo: 'N' }],
        abiertas.map(function (l) { return [l.codigo, f3(largo(l.indices.map(function (i) { return xyz[i]; }), false))]; }));
    }
    if (cerradas.length) {
      var zP = cerradas.every(conZ);
      capa('poligonos', zP ? 15 : 5, cerradas.map(function (l) {
        var anillo = l.indices.map(function (i) { return xyz[i]; });
        if (areaConSigno(anillo) > 0) anillo.reverse();   // el anillo exterior va en el sentido de las manecillas
        return { partes: [anillo.concat([anillo[0]])] };
      }), [{ nombre: 'CODIGO', tipo: 'C' }, { nombre: 'AREA', tipo: 'N' }, { nombre: 'PERIMETRO', tipo: 'N' }],
      cerradas.map(function (l) {
        var q = l.indices.map(function (i) { return xyz[i]; });
        return [l.codigo, f3(Math.abs(areaConSigno(q))), f3(largo(q, true))];
      }));
    }
    return salida;
  }

  /* ---------- .prj (WKT de OGC, como lo da epsg.io) ---------- */
  var GRS80 = 'SPHEROID["GRS 1980",6378137,298.257222101,AUTHORITY["EPSG","7019"]]';
  var MARCOS_PRJ = {
    WGS84: { nombre: 'WGS 84', geo: 'WGS 84', datum: 'WGS_1984', esferoide: 'SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]]', codDatum: '6326', cod: '4326' },
    ITRF2008: { nombre: 'ITRF2008', geo: 'ITRF2008', datum: 'International_Terrestrial_Reference_Frame_2008', esferoide: GRS80, codDatum: '1061', cod: '8999' },
    MX_ITRF2008: { nombre: 'ITRF2008 de México (INEGI)', geo: 'Mexico ITRF2008', datum: 'Mexico_ITRF2008', esferoide: GRS80, codDatum: '1120', cod: '6365' },
    SIRGAS2000: { nombre: 'SIRGAS 2000', geo: 'SIRGAS 2000', datum: 'Sistema_de_Referencia_Geocentrico_para_las_AmericaS_2000', esferoide: GRS80, codDatum: '6674', cod: '4674' },
    NAD83_2011: { nombre: 'NAD83(2011)', geo: 'NAD83(2011)', datum: 'NAD83_National_Spatial_Reference_System_2011', esferoide: GRS80, codDatum: '1116', cod: '6318' },
    ETRS89: { nombre: 'ETRS89', geo: 'ETRS89', datum: 'European_Terrestrial_Reference_System_1989', esferoide: GRS80, codDatum: '6258', cod: '4258' },
    GDA2020: { nombre: 'GDA2020', geo: 'GDA2020', datum: 'Geocentric_Datum_of_Australia_2020', esferoide: GRS80, codDatum: '1168', cod: '7844' }
  };
  /**
   * .prj de UTM en el marco dado (clave de MARCOS_PRJ), zona 1–60 y hemisferio 'N' o 'S'.
   * Solo WGS 84 lleva el código EPSG de la proyección (326zz al norte, 327zz al sur); los demás se reconocen por su marco
   * y sus parámetros (QGIS y ArcGIS los identifican igual).
   */
  function prjUtm(marco, zona, hemisferio) {
    var m = MARCOS_PRJ[marco];
    if (!m) throw new Error('Ese marco de referencia no está en la lista.');
    if (!(zona >= 1 && zona <= 60 && Math.floor(zona) === zona) || (hemisferio !== 'N' && hemisferio !== 'S')) throw new Error('Para el .prj hace falta la zona UTM con su hemisferio (por ejemplo 15N o 19S).');
    var geo = 'GEOGCS["' + m.geo + '",DATUM["' + m.datum + '",' + m.esferoide + ',AUTHORITY["EPSG","' + m.codDatum + '"]],' +
      'PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","' + m.cod + '"]]';
    return 'PROJCS["' + m.geo + ' / UTM zone ' + zona + hemisferio + '",' + geo + ',PROJECTION["Transverse_Mercator"],' +
      'PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",' + (zona * 6 - 183) + '],PARAMETER["scale_factor",0.9996],' +
      'PARAMETER["false_easting",500000],PARAMETER["false_northing",' + (hemisferio === 'S' ? 10000000 : 0) + '],' +
      'UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Easting",EAST],AXIS["Northing",NORTH]' +
      (marco === 'WGS84' ? ',AUTHORITY["EPSG","' + ((hemisferio === 'N' ? 32600 : 32700) + zona) + '"]' : '') + ']';
  }

  /* ---------- ZIP sin comprimir (método 0, "stored"), igual que el del libro de Excel ---------- */
  var TABLA = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(archivos) {   // [{nombre, datos: Uint8Array}]
    var partes = [], central = [], pos = 0;
    function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
    function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
    archivos.forEach(function (a) {
      var nom = utf8(a.nombre), crc = crc32(a.datos), tam = a.datos.length;
      var comun = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x2821), u32(crc), u32(tam), u32(tam), u16(nom.length));
      var local = new Uint8Array([].concat(u32(0x04034b50), comun, u16(0)));
      partes.push(local, nom, a.datos);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), comun, u16(0), u16(0), u16(0), u16(0), u32(0), u32(pos))), nom);
      pos += local.length + nom.length + tam;
    });
    var tamCentral = central.reduce(function (s, p) { return s + p.length; }, 0);
    partes = partes.concat(central, [new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(archivos.length), u16(archivos.length),
      u32(tamCentral), u32(pos), u16(0)))]);
    var total = partes.reduce(function (s, p) { return s + p.length; }, 0), out = new Uint8Array(total), i = 0;
    partes.forEach(function (p) { out.set(p, i); i += p.length; });
    return out;
  }

  return { capas: capas, dbf: dbf, zip: zip, prjUtm: prjUtm, MARCOS_PRJ: MARCOS_PRJ, SIN_DATO: SIN_DATO };
});
