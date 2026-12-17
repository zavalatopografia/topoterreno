/*
 * Lector de archivos de un terreno: KML y KMZ (Google Earth), GPX, GeoJSON, Shapefile (.zip o .shp), CSV/TXT, LandXML,
 * DXF (también dentro de un .zip) y el respaldo .json de TopoTerreno.
 * Regresa los vértices en el orden del archivo y dice qué falta preguntar:
 *   - KML, GPX y GeoJSON traen latitud y longitud en WGS84: la zona UTM sale de la longitud del primer vértice y el
 *     hemisferio de su latitud (es un dato, no una suposición); el marco es WGS84. geograficas = true.
 *   - Shapefile: su .prj dice si viene en latitud y longitud o en UTM (zona y marco); si no lo trae, se pide la zona.
 *   - cerrada: true si el archivo trae un polígono, false si es una línea abierta; sin dato (puntos sueltos) la app
 *     la cierra con 3 o más puntos.
 *   - leerArchivo(nombre, bytes) abre también los .zip (KMZ, Shapefile, el DXF en .zip de TopoPuntos) y dice en
 *     pasos por qué formatos pasó ('zip', 'KML'…) para avisar a la persona.
 *   - CSV, TXT, LandXML y DXF traen coordenadas sin zona ni marco: falta = ['zona', 'marco'] y la app los pide.
 *   - CSV sin encabezados: se lee como Punto, Norte, Este (PNEZD, como Civil 3D) y se avisa (orden = 'PNEZD supuesto')
 *     para que la persona lo cambie a PENZD si el dibujo sale volteado.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var utm, dxf, unzip;
  if (typeof module === 'object' && module.exports) { utm = require('../cogo/utm.js'); dxf = require('./dxf.js'); unzip = require('../lib/unzip.js'); }
  else { utm = raiz.COGO.utm; dxf = raiz.LECTORES_DXF; unzip = raiz.TTLIB.unzip; }
  var modulo = fabrica(utm, dxf, unzip);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.lectorTerreno = modulo; }
})(typeof self !== 'undefined' ? self : this, function (utm, dxf, unzip) {
  'use strict';

  function num(t) { var x = parseFloat(String(t).trim().replace(/^"|"$/g, '')); return Number.isFinite(x) && /^\s*"?[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?"?\s*$/.test(String(t)) ? x : NaN; }
  function sinRepetirCierre(v) {
    if (v.length > 3) { var a = v[0], b = v[v.length - 1]; if (Math.abs(a.e - b.e) < 1e-6 && Math.abs(a.n - b.n) < 1e-6) v = v.slice(0, -1); }
    return v;
  }
  function texto(xml, etiqueta) { var m = new RegExp('<' + etiqueta + '[^>]*>([\\s\\S]*?)</' + etiqueta + '>', 'i').exec(xml); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; }
  function desescapar(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }

  // ---------- latitud y longitud (KML, GPX, GeoJSON) → UTM ----------
  /**
   * geo: [{lat, lon, z?, nombre?}] en orden; sueltos: puntos con nombre para nombrar los vértices (a menos de 0.5 m).
   */
  function deGeograficas(formato, nombre, geo, sueltos, cerrada) {
    var z0 = utm.geograficasAUtm(geo[0].lat, geo[0].lon);
    function aUtm(p) {
      var r = utm.geograficasAUtm(p.lat, p.lon, { zona: z0.zona }), n = r.norte;
      if (z0.hemisferio === 'S' && r.hemisferio === 'N') n += 10000000;
      if (z0.hemisferio === 'N' && r.hemisferio === 'S') n -= 10000000;
      return { e: r.este, n: n };
    }
    var vertices = geo.map(function (p) { var u = aUtm(p); if (Number.isFinite(p.z)) u.z = p.z; u.nombre = p.nombre; return u; });
    if (cerrada !== false) vertices = sinRepetirCierre(vertices);
    var conNombre = (sueltos || []).map(function (p) { var u = aUtm(p); u.nombre = p.nombre; return u; });
    vertices.forEach(function (v, i) {
      var s = conNombre.filter(function (p) { return p.nombre && Math.hypot(p.e - v.e, p.n - v.n) < 0.5; })[0];
      v.etiqueta = v.nombre || (s ? s.nombre : String(i + 1));
      delete v.nombre;
    });
    var r = { formato: formato, nombre: nombre || '', zona: z0.zona, hemisferio: z0.hemisferio, marco: 'WGS84', vertices: vertices, falta: [], geograficas: true };
    if (cerrada != null) r.cerrada = cerrada;
    return r;
  }
  function mismoLugar(a, b) { return Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7; }

  // ---------- GPX (GPS de mano) ----------
  function atributo(etiqueta, a) { var m = new RegExp('\\b' + a + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(etiqueta); return m ? m[1] : null; }
  function puntosGpx(etq, bloque) {
    var re = new RegExp('<' + etq + '\\b([^>]*?)(?:/>|>([\\s\\S]*?)</' + etq + '>)', 'gi'), m, l = [];
    while ((m = re.exec(bloque))) {
      var la = parseFloat(atributo(m[1], 'lat')), lo = parseFloat(atributo(m[1], 'lon'));
      if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
      var z = m[2] ? parseFloat(texto(m[2], 'ele')) : NaN;
      l.push({ lat: la, lon: lo, z: Number.isFinite(z) ? z : undefined, nombre: m[2] ? desescapar(texto(m[2], 'name')) : '' });
    }
    return l;
  }
  function gpx(t) {
    var wpt = puntosGpx('wpt', t), linea = null;
    (t.match(/<trk\b[\s\S]*?<\/trk>/gi) || []).concat(t.match(/<rte\b[\s\S]*?<\/rte>/gi) || []).some(function (b) {
      var l = puntosGpx('trkpt', b).concat(puntosGpx('rtept', b));
      if (l.length >= 2) { linea = { nombre: desescapar(texto(b, 'name')), geo: l.map(function (p) { return { lat: p.lat, lon: p.lon, z: p.z }; }) }; return true; }
      return false;
    });
    var nombre = desescapar(texto(t.replace(/<(wpt|trk|rte)\b[\s\S]*?<\/\1>/gi, ''), 'name'));
    if (linea) {
      var cerrada = linea.geo.length >= 4 && mismoLugar(linea.geo[0], linea.geo[linea.geo.length - 1]);
      return deGeograficas('GPX', nombre || linea.nombre, linea.geo, wpt, cerrada);
    }
    if (wpt.length < 2) throw new Error('El GPX no tiene un recorrido ni al menos 2 puntos.');
    return deGeograficas('GPX', nombre, wpt, [], undefined);
  }

  // ---------- GeoJSON (QGIS, mapas web) ----------
  function nombreDe(prop) {
    prop = prop || {};
    for (var k in prop) if (NOMBRES.P.indexOf(limpia(k)) >= 0 && prop[k] != null && prop[k] !== '') return String(prop[k]);
    return '';
  }
  function geojson(t) {
    var d = typeof t === 'string' ? JSON.parse(t) : t;
    var feats = d.type === 'FeatureCollection' ? d.features || [] : d.type === 'Feature' ? [d] : [{ geometry: d, properties: {} }];
    var poli = null, linea = null, puntos = [];
    feats.forEach(function (f) {
      var g = f && f.geometry, nm = nombreDe(f && f.properties);
      if (!g || !g.coordinates) return;
      if (!poli && g.type === 'Polygon') poli = { nombre: nm, c: g.coordinates[0] };
      else if (!poli && g.type === 'MultiPolygon') poli = { nombre: nm, c: g.coordinates[0][0] };
      else if (!linea && g.type === 'LineString') linea = { nombre: nm, c: g.coordinates };
      else if (!linea && g.type === 'MultiLineString') linea = { nombre: nm, c: g.coordinates[0] };
      else if (g.type === 'Point') puntos.push({ c: g.coordinates, nombre: nm });
      else if (g.type === 'MultiPoint') g.coordinates.forEach(function (c) { puntos.push({ c: c, nombre: nm }); });
    });
    var base = poli || linea;
    var coords = (base ? base.c.map(function (c) { return { c: c }; }) : puntos)
      .filter(function (p) { return p.c && Number.isFinite(+p.c[0]) && Number.isFinite(+p.c[1]); })
      .map(function (p) { return { x: +p.c[0], y: +p.c[1], z: Number.isFinite(+p.c[2]) && p.c[2] != null ? +p.c[2] : undefined, nombre: p.nombre }; });
    if (coords.length < 2) throw new Error('El GeoJSON no tiene un polígono, una línea ni al menos 2 puntos.');
    var cerrada = poli ? true : linea ? (coords.length >= 4 && coords[0].x === coords[coords.length - 1].x && coords[0].y === coords[coords.length - 1].y) : undefined;
    var nombre = d.name || (base && base.nombre) || '';
    if (coords.some(function (c) { return Math.abs(c.x) > 180 || Math.abs(c.y) > 90; })) {
      // GeoJSON viejo con "crs" en metros: UTM si su código EPSG lo dice (326zz norte, 327zz sur); si no, se pide la zona
      var crs = JSON.stringify(d.crs || ''), m = /EPSG:{1,2}(32[67])(\d\d)\b/.exec(crs);
      var vs = coords.map(function (c, i) { return { e: c.x, n: c.y, z: c.z, etiqueta: c.nombre || String(i + 1) }; });
      if (cerrada !== false) vs = sinRepetirCierre(vs);
      var r = { formato: 'GeoJSON', nombre: nombre, vertices: vs, falta: ['zona', 'marco'], zona: null, hemisferio: null };
      if (m && +m[2] >= 1 && +m[2] <= 60) { r.zona = +m[2]; r.hemisferio = m[1] === '326' ? 'N' : 'S'; r.marco = 'WGS84'; r.falta = []; }
      if (cerrada != null) r.cerrada = cerrada;
      return r;
    }
    var sueltos = base ? puntos.map(function (p) { return { lat: +p.c[1], lon: +p.c[0], nombre: p.nombre }; }) : [];
    return deGeograficas('GeoJSON', nombre, coords.map(function (c) { return { lat: c.y, lon: c.x, z: c.z, nombre: base ? '' : c.nombre }; }), sueltos, cerrada);
  }

  // ---------- Shapefile (QGIS, ArcGIS, catastro) ----------
  function textoDe(b) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }
  function marcoDeDatum(d) {
    var s = String(d || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/WGS1984|WGS84/.test(s)) return 'WGS84';
    if (/ITRF2008/.test(s)) return 'ITRF2008';
    if (/SIRGAS2000|SISTEMADEREFERENCIAGEOCENTRICOPARALASAMERICAS2000/.test(s)) return 'SIRGAS2000';
    if (/ETRS1989|ETRS89|EUROPEANTERRESTRIALREFERENCESYSTEM1989/.test(s)) return 'ETRS89';
    if (/GDA2020|GEOCENTRICDATUMOFAUSTRALIA2020/.test(s)) return 'GDA2020';
    if (/NAD1983|NAD83|NORTHAMERICAN(DATUM)?1983/.test(s)) return 'NAD83';
    return null;
  }
  /** Lo que dice el .prj: latitud y longitud, o UTM con zona; si es otra proyección, no se sabe la zona. */
  function sistemaDePrj(prj) {
    var t = String(prj || '').trim();
    if (!t) return null;
    var datum = (/DATUM\["([^"]+)"/i.exec(t) || [])[1], marco = marcoDeDatum(datum);
    if (!/^PROJCS/i.test(t)) return /^GEOGCS/i.test(t) ? { geograficas: true, marco: marco } : null;
    var par = function (n) { var m = new RegExp('PARAMETER\\["' + n + '"\\s*,\\s*([-+0-9.eE]+)\\s*\\]', 'i').exec(t); return m ? +m[1] : NaN; };
    var unidades = t.match(/UNIT\["[^"]*"\s*,\s*[0-9.eE+-]+/gi) || [], ult = unidades[unidades.length - 1] || '';
    var factor = parseFloat(ult.split(',').pop()) || 1;
    var k = par('scale_factor'), fe = par('false_easting') * factor, fn = par('false_northing') * factor, cm = par('central_meridian'), la0 = par('latitude_of_origin');
    var r = { marco: marco, factor: factor };
    if (/Transverse_Mercator/i.test(t) && k === 0.9996 && Math.abs(fe - 500000) < 1e-6 && (Math.abs(fn) < 1e-6 || Math.abs(fn - 10000000) < 1e-6) && !(la0 > 0 || la0 < 0)) {
      var z = (cm + 183) / 6;
      if (z >= 1 && z <= 60 && Math.abs(z - Math.round(z)) < 1e-9) { r.zona = Math.round(z); r.hemisferio = Math.abs(fn) < 1e-6 ? 'N' : 'S'; }
    }
    return r;
  }
  function dbf(b) {
    if (!b || b.length < 32) return [];
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(4, true), hl = v.getUint16(8, true), rl = v.getUint16(10, true);
    var campos = [], p = 32;
    while (p + 32 <= hl && b[p] !== 0x0d) {
      var nm = ''; for (var i = 0; i < 11 && b[p + i]; i++) nm += String.fromCharCode(b[p + i]);
      campos.push({ nombre: nm, largo: b[p + 16] }); p += 32;
    }
    var filas = [];
    for (var r = 0; r < n && hl + (r + 1) * rl <= b.length; r++) {
      var base = hl + r * rl + 1, fila = {};
      campos.forEach(function (c) { fila[c.nombre] = textoDe(b.subarray(base, base + c.largo)).trim(); base += c.largo; });
      filas.push(fila);
    }
    return filas;
  }
  function figurasShp(b) {
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length < 100 || v.getInt32(0) !== 9994) throw new Error('El .shp está dañado o no es un Shapefile.');
    var figs = [], p = 100, k = 0;
    while (p + 12 <= b.length) {
      var largo = v.getInt32(p + 4) * 2, ini = p + 8, tipo = v.getInt32(ini, true), base = tipo % 10, conZ = tipo > 10 && tipo < 20;
      if (ini + largo > b.length) break;
      var punto = function (o) { return { x: v.getFloat64(o, true), y: v.getFloat64(o + 8, true) }; };
      if (base === 1) {
        var q = punto(ini + 4); if (conZ) q.z = v.getFloat64(ini + 20, true);
        figs.push({ tipo: 1, partes: [[q]], fila: k });
      } else if (base === 3 || base === 5 || base === 8) {
        var np = base === 8 ? 1 : v.getInt32(ini + 36, true), nn = v.getInt32(ini + (base === 8 ? 36 : 40), true);
        var partes = base === 8 ? [0] : [], pts0 = ini + (base === 8 ? 40 : 44 + 4 * np);
        for (var j = 0; base !== 8 && j < np; j++) partes.push(v.getInt32(ini + 44 + 4 * j, true));
        var todos = [];
        for (var i = 0; i < nn; i++) { var u = punto(pts0 + 16 * i); if (conZ) u.z = v.getFloat64(pts0 + 16 * nn + 16 + 8 * i, true); todos.push(u); }
        var lista = partes.map(function (a, j) { return todos.slice(a, j + 1 < partes.length ? partes[j + 1] : nn); });
        if (base === 8) lista = todos.map(function (u) { return [u]; });
        figs.push({ tipo: base, partes: lista, fila: k });
      }
      p = ini + largo; k++;
    }
    return figs;
  }
  /** capas: [{nombre, shp: Uint8Array, dbf?: Uint8Array, prj?: string}] (las de un mismo .zip) */
  function shapefile(capas) {
    var todas = capas.map(function (c) { return { figs: figurasShp(c.shp), filas: dbf(c.dbf), sis: sistemaDePrj(c.prj), nombre: c.nombre }; });
    var area = function (a) { var s = 0; for (var i = 0; i < a.length; i++) { var p = a[i], q = a[(i + 1) % a.length]; s += (p.x - a[0].x) * (q.y - a[0].y) - (q.x - a[0].x) * (p.y - a[0].y); } return Math.abs(s / 2); };
    var mejor = null, capa = null;
    todas.forEach(function (c) { c.figs.forEach(function (f) { if (f.tipo === 5) f.partes.forEach(function (a) { var s = area(a); if (!mejor || s > mejor.s) { mejor = { s: s, a: a, f: f }; capa = c; } }); }); });
    var cerrada;
    if (mejor) cerrada = true;
    else todas.some(function (c) { return c.figs.some(function (f) { if (f.tipo === 3 && f.partes[0].length >= 2) { mejor = { a: f.partes[0], f: f }; capa = c; cerrada = false; return true; } return false; }); });
    var sueltos = [];
    todas.forEach(function (c) {
      var campo = null;
      if (c.filas.length) Object.keys(c.filas[0]).some(function (k) { if (NOMBRES.P.indexOf(limpia(k)) >= 0) { campo = k; return true; } return false; });
      c.figs.forEach(function (f) { if (f.tipo === 1 || f.tipo === 8) f.partes.forEach(function (a) { sueltos.push({ x: a[0].x, y: a[0].y, z: a[0].z, nombre: campo && c.filas[f.fila] ? c.filas[f.fila][campo] : '', sis: c.sis }); }); });
    });
    var coords, sis;
    if (mejor) { coords = mejor.a.map(function (q) { return { x: q.x, y: q.y, z: q.z }; }); sis = capa.sis; }
    else { coords = sueltos; sis = sueltos.length ? sueltos[0].sis : null; }
    if (!coords || coords.length < 2) throw new Error('El Shapefile no tiene un polígono, una línea ni al menos 2 puntos.');
    if (cerrada) coords = coords.slice(0, coords.length > 3 && coords[0].x === coords[coords.length - 1].x && coords[0].y === coords[coords.length - 1].y ? -1 : undefined);
    var nombre = capa ? capa.nombre.replace(/^.*\//, '').replace(/_(poligonos|lineas|puntos)$/i, '') : (capas[0].nombre || '').replace(/^.*\//, '').replace(/_(poligonos|lineas|puntos)$/i, '');
    if (sis && sis.geograficas) {
      var r = deGeograficas('Shapefile', nombre, coords.map(function (c) { return { lat: c.y, lon: c.x, z: c.z, nombre: mejor ? '' : c.nombre }; }),
        mejor ? sueltos.map(function (s) { return { lat: s.y, lon: s.x, nombre: s.nombre }; }) : [], cerrada);
      r.marco = sis.marco || null; if (!r.marco) r.falta = ['marco'];
      return r;
    }
    var f = sis && sis.factor || 1;
    var vs = coords.map(function (c, i) { return { e: c.x * f, n: c.y * f, z: c.z, etiqueta: c.nombre || String(i + 1) }; });
    if (mejor) vs.forEach(function (v, i) {
      var s = sueltos.filter(function (q) { return q.nombre && Math.hypot(q.x * f - v.e, q.y * f - v.n) < 0.5; })[0];
      if (s) v.etiqueta = s.nombre;
    });
    var res = { formato: 'Shapefile', nombre: nombre, vertices: vs, zona: sis && sis.zona || null, hemisferio: sis && sis.hemisferio || null, marco: sis && sis.marco || null };
    res.falta = [].concat(res.zona ? [] : ['zona'], res.marco ? [] : ['marco']);
    if (cerrada != null) res.cerrada = cerrada;
    if (!sis) res.aviso = 'El Shapefile no trae .prj: no dice en qué sistema están las coordenadas.';
    else if (f !== 1) res.aviso = 'El Shapefile está en pies: se pasó a metros.';
    return res;
  }

  // ---------- KML ----------
  function kml(t) {
    var marcas = t.match(/<Placemark[\s\S]*?<\/Placemark>/gi) || [];
    var poligono = null, puntos = [];
    marcas.forEach(function (m) {
      var nombre = desescapar(texto(m, 'name'));
      var cerco = /<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m), linea = !cerco && /<LineString>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m);
      var anillo = cerco || linea;
      if (anillo && !poligono) {
        var c = anillo[1].trim().split(/\s+/).map(function (x) { var p = x.split(','); return { lon: +p[0], lat: +p[1] }; })
          .filter(function (p) { return Number.isFinite(p.lat) && Number.isFinite(p.lon); });
        // una línea que regresa a su inicio también es un terreno cerrado
        if (c.length >= 3) poligono = { nombre: nombre, geo: c, cerrada: cerco || (c.length >= 4 && mismoLugar(c[0], c[c.length - 1])) ? true : false };
        return;
      }
      var pt = /<Point>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m);
      if (pt) { var q = pt[1].trim().split(','); if (Number.isFinite(+q[0]) && Number.isFinite(+q[1])) puntos.push({ nombre: nombre, lon: +q[0], lat: +q[1] }); }
    });
    var geo = poligono ? poligono.geo : puntos;
    if (geo.length < 3) throw new Error('El KML no tiene un polígono ni 3 puntos.');
    var r = deGeograficas('KML', desescapar(texto(t, 'name')) || (poligono && poligono.nombre) || '', geo, poligono ? puntos : [], poligono ? poligono.cerrada : undefined);
    return r;
  }

  // ---------- CSV / TXT ----------
  var NOMBRES = { P: ['p', 'pt', 'pto', 'punto', 'point', 'id', 'no', 'num', 'numero', 'nombre', 'name', 'vertice', 'mojonera', 'est'],
    N: ['n', 'norte', 'northing', 'y', 'north'], E: ['e', 'este', 'easting', 'x', 'east'] };
  function limpia(c) { return String(c).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, ''); }
  function csv(t, op) {
    var filas = t.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && !/^#|^\/\//.test(l); });
    if (!filas.length) throw new Error('El archivo está vacío.');
    var sep = /\t/.test(filas[0]) ? '\t' : /;/.test(filas[0]) && !/,/.test(filas[0]) ? ';' : /,/.test(filas[0]) ? ',' : null;
    var celdas = filas.map(function (l) { return (sep ? l.split(sep) : l.split(/\s+/)).map(function (c) { return c.trim().replace(/^"|"$/g, ''); }); });
    var mapa = null, primera = celdas[0];
    var enc = {}; primera.forEach(function (c, i) { var k = limpia(c); for (var key in NOMBRES) if (enc[key] == null && NOMBRES[key].indexOf(k) >= 0) enc[key] = i; });
    var orden;
    if (enc.N != null && enc.E != null) { mapa = enc; celdas = celdas.slice(1); orden = 'encabezados'; }
    else {
      var penzd = op && op.orden === 'PENZD';
      var conNombre = !Number.isFinite(num(primera[0])) || primera.length >= 3;
      var base = conNombre ? 1 : 0;
      mapa = { P: conNombre ? 0 : null, N: penzd ? base + 1 : base, E: penzd ? base : base + 1 };
      orden = penzd ? 'PENZD' : 'PNEZD supuesto';
    }
    var vertices = [], saltados = 0;
    celdas.forEach(function (c, i) {
      var n = num(c[mapa.N]), e = num(c[mapa.E]);
      if (!Number.isFinite(n) || !Number.isFinite(e)) { saltados++; return; }
      vertices.push({ e: e, n: n, etiqueta: mapa.P != null && c[mapa.P] ? c[mapa.P] : String(vertices.length + 1) });
    });
    if (vertices.length < 3) throw new Error('No se encontraron al menos 3 puntos con Norte y Este en el archivo.');
    return { formato: 'CSV', nombre: '', vertices: sinRepetirCierre(vertices), falta: ['zona', 'marco'], orden: orden, saltados: saltados };
  }

  // ---------- LandXML ----------
  function landxml(t) {
    var vertices = [], re = /<CgPoint\b([^>]*)>([^<]*)<\/CgPoint>/gi, m;
    while ((m = re.exec(t))) {
      var c = m[2].trim().split(/\s+/).map(Number); // LandXML: Norte Este Elevación
      if (!Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
      var nm = /\bname="([^"]*)"/i.exec(m[1]);
      vertices.push({ n: c[0], e: c[1], etiqueta: nm ? desescapar(nm[1]) : String(vertices.length + 1) });
    }
    if (vertices.length < 3) throw new Error('El LandXML no tiene al menos 3 puntos (CgPoint).');
    if (/<Imperial\b/i.test(t)) throw new Error('El LandXML está en pies. Ábrelo en TopoPuntos, pásalo a metros y expórtalo otra vez.');
    var nombre = /<Project\b[^>]*\bname="([^"]*)"/i.exec(t);
    return { formato: 'LandXML', nombre: nombre ? desescapar(nombre[1]) : '', vertices: sinRepetirCierre(vertices), falta: ['zona', 'marco'] };
  }

  // ---------- DXF ----------
  function deDxf(t) {
    var r = dxf.leer(t);
    if (!r) throw new Error('No se pudo leer el DXF.');
    if (r.aviso) throw new Error(r.aviso);
    // el dibujo dice que está en pies: se pasa a metros (es un dato del archivo, no una suposición)
    var f = r.unidad === 'ft' ? 0.3048 : r.unidad === 'usft' ? 1200 / 3937 : 1;
    if (f !== 1) {
      r.pts.forEach(function (p) { p.e *= f; p.n *= f; });
      (r.lineas || []).forEach(function (l) { l.v.forEach(function (q) { q.e *= f; q.n *= f; }); });
    }
    var cerradas = (r.lineas || []).filter(function (l) { return l.v.length >= 3; });
    var vertices;
    if (cerradas.length) {
      // la polilínea de mayor superficie es el lindero
      var mejor = null, mayor = -1;
      cerradas.forEach(function (l) {
        var s = 0, o = l.v[0];
        for (var i = 0; i < l.v.length; i++) { var a = l.v[i], b = l.v[(i + 1) % l.v.length]; s += (a.e - o.e) * (b.n - o.n) - (b.e - o.e) * (a.n - o.n); }
        if (Math.abs(s) > mayor) { mayor = Math.abs(s); mejor = l; }
      });
      var puntos = r.pts.filter(function (p) { return !p.dib; });
      vertices = sinRepetirCierre(mejor.v.map(function (q) { return { e: q.e, n: q.n }; }));
      vertices.forEach(function (v, i) {
        var s = puntos.filter(function (p) { return Math.hypot(p.e - v.e, p.n - v.n) < 0.5; })[0];
        v.etiqueta = s ? String(s.p) : String(i + 1);
      });
    } else {
      vertices = r.pts.map(function (p) { return { e: p.e, n: p.n, etiqueta: String(p.p) }; });
    }
    if (vertices.length < 3) throw new Error('El DXF no tiene un lindero (polilínea) ni 3 puntos.');
    var res = { formato: 'DXF', nombre: '', vertices: vertices, falta: ['zona', 'marco'] };
    if (r.avisoUnidad) res.aviso = r.avisoUnidad;
    if (f !== 1) res.aviso = (res.aviso ? res.aviso + ' ' : '') + 'El dibujo está en ' + (r.unidad === 'ft' ? 'pies' : 'pies de EE. UU.') + ': se pasó a metros.';
    return res;
  }

  // ---------- respaldo de TopoTerreno ----------
  function json(t) {
    var d = JSON.parse(t);
    if (!d || d.formato !== 'topoterreno-terreno' || !Array.isArray(d.vertices)) throw new Error('Ese archivo .json no es un terreno de TopoTerreno.');
    return { formato: 'TopoTerreno', nombre: d.nombre || '', zona: d.zona || null, hemisferio: d.hemisferio || null, marco: d.marco || null,
      vertices: d.vertices.map(function (v, i) { return { e: +v.e, n: +v.n, etiqueta: v.etiqueta || String(i + 1), estado: v.estado || null }; }),
      falta: d.marco === 'LOCAL' ? [] : [].concat(d.zona ? [] : ['zona'], d.marco ? [] : ['marco']) };
  }

  /**
   * @param {string} nombre  nombre del archivo (por la extensión)
   * @param {string} t       contenido
   * @param {{orden?: 'PNEZD'|'PENZD'}} [op]
   */
  function leer(nombre, t, op) {
    var ext = String(nombre).toLowerCase().split('.').pop();
    var cab = String(t).slice(0, 400);
    if (/^AC10\d\d/.test(cab)) throw new Error(dxf.AVISO_DWG);
    if (ext === 'kml' || /<kml\b/i.test(cab)) return kml(t);
    if (ext === 'kmz' || ext === 'zip' || ext === 'shp') throw new Error('Ese archivo viene comprimido o es binario: ábrelo desde la app.');
    if (ext === 'gpx' || /<gpx\b/i.test(cab)) return gpx(t);
    if (/<LandXML\b/i.test(t.slice(0, 2000))) return landxml(t);
    if (ext === 'dxf' || /^\s*0\s*\r?\n\s*SECTION/i.test(cab)) return deDxf(t);
    if (ext === 'json' || ext === 'geojson' || /^\s*\{/.test(cab)) {
      var d;
      try { d = JSON.parse(t); } catch (e) { throw new Error('El archivo .' + ext + ' está dañado.'); }
      if (d && d.formato === 'topoterreno-terreno') return json(t);
      if (d && /^(FeatureCollection|Feature|Polygon|MultiPolygon|LineString|MultiLineString|Point|MultiPoint)$/.test(d.type)) return geojson(d);
      throw new Error('Ese archivo .' + ext + ' no es un terreno de TopoTerreno ni un GeoJSON.');
    }
    return csv(t, op);
  }

  /**
   * Cualquier archivo, como bytes: abre los .zip (KMZ, Shapefile, DXF en .zip) y los .shp sueltos; lo demás es texto.
   * @returns {Promise<object>}  lo mismo que leer(), con pasos: los formatos por los que pasó (['zip', 'KML']…)
   */
  function leerArchivo(nombre, bytes, op, inflar) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (unzip.esZip(b)) return unzip.leer(b, inflar).then(function (archivos) { return deZip(nombre, archivos, op); });
    return Promise.resolve().then(function () {
      if (/\.shp$/i.test(nombre)) return shapefile([{ nombre: nombre.replace(/\.shp$/i, ''), shp: b }]);
      return leer(nombre, textoDe(b), op);
    });
  }
  function deZip(nombre, archivos, op) {
    var shp = archivos.filter(function (a) { return /\.shp$/i.test(a.nombre); });
    var kmz = /\.kmz$/i.test(nombre);
    if (shp.length) {
      var de = function (base, ext) { return archivos.filter(function (a) { return a.nombre.toLowerCase() === (base + ext).toLowerCase(); })[0]; };
      var r = shapefile(shp.map(function (s) {
        var base = s.nombre.replace(/\.shp$/i, ''), d = de(base, '.dbf'), p = de(base, '.prj');
        return { nombre: base, shp: s.datos, dbf: d && d.datos, prj: p && textoDe(p.datos) };
      }));
      r.pasos = ['zip'];
      return r;
    }
    var dentro = archivos.filter(function (a) { return /(^|\/)doc\.kml$/i.test(a.nombre); })[0] || archivos.filter(function (a) { return /\.kml$/i.test(a.nombre); })[0] ||
      archivos.filter(function (a) { return /\.(dxf|csv|txt|xml|landxml|gpx|geojson|json)$/i.test(a.nombre); })[0];
    if (!dentro) throw new Error('Dentro del ' + (kmz ? 'KMZ' : '.zip') + ' no hay un archivo que se pueda leer (KML, Shapefile, DXF, CSV, LandXML, GPX o GeoJSON).');
    var res = leer(dentro.nombre, textoDe(dentro.datos), op);
    res.pasos = [kmz ? 'KMZ' : 'zip'];
    if (kmz) res.formato = 'KMZ';
    return res;
  }

  /** El terreno como respaldo .json (para pasarlo a otro teléfono o guardarlo). */
  function respaldo(terreno) {
    return JSON.stringify({ formato: 'topoterreno-terreno', version: 1, nombre: terreno.nombre || '', zona: terreno.zona || null,
      hemisferio: terreno.hemisferio || null, marco: terreno.marco || null,
      vertices: terreno.vertices.map(function (v) { return { e: v.e, n: v.n, etiqueta: v.etiqueta, estado: v.estado || null }; }) }, null, 1);
  }

  return { leer: leer, leerArchivo: leerArchivo, respaldo: respaldo, sistemaDePrj: sistemaDePrj };
});
