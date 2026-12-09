/*
 * Lector de archivos de un terreno: KML (Google Earth), CSV/TXT, LandXML, DXF y el respaldo .json de TopoTerreno.
 * Regresa los vértices en el orden del archivo y dice qué falta preguntar:
 *   - KML trae latitud y longitud en WGS84: la zona UTM sale de la longitud del primer vértice y el hemisferio de su
 *     latitud (es un dato, no una suposición); el marco es WGS84.
 *   - CSV, TXT, LandXML y DXF traen coordenadas sin zona ni marco: falta = ['zona', 'marco'] y la app los pide.
 *   - CSV sin encabezados: se lee como Punto, Norte, Este (PNEZD, como Civil 3D) y se avisa (orden = 'PNEZD supuesto')
 *     para que la persona lo cambie a PENZD si el dibujo sale volteado.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var utm, dxf;
  if (typeof module === 'object' && module.exports) { utm = require('../cogo/utm.js'); dxf = require('./dxf.js'); }
  else { utm = raiz.COGO.utm; dxf = raiz.LECTORES_DXF; }
  var modulo = fabrica(utm, dxf);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.lectorTerreno = modulo; }
})(typeof self !== 'undefined' ? self : this, function (utm, dxf) {
  'use strict';

  function num(t) { var x = parseFloat(String(t).trim().replace(/^"|"$/g, '')); return Number.isFinite(x) && /^\s*"?[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?"?\s*$/.test(String(t)) ? x : NaN; }
  function sinRepetirCierre(v) {
    if (v.length > 3) { var a = v[0], b = v[v.length - 1]; if (Math.abs(a.e - b.e) < 1e-6 && Math.abs(a.n - b.n) < 1e-6) v = v.slice(0, -1); }
    return v;
  }
  function texto(xml, etiqueta) { var m = new RegExp('<' + etiqueta + '[^>]*>([\\s\\S]*?)</' + etiqueta + '>', 'i').exec(xml); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; }
  function desescapar(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }

  // ---------- KML ----------
  function kml(t) {
    var marcas = t.match(/<Placemark[\s\S]*?<\/Placemark>/gi) || [];
    var poligono = null, puntos = [];
    marcas.forEach(function (m) {
      var nombre = desescapar(texto(m, 'name'));
      var anillo = /<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m) || /<LineString>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m);
      if (anillo && !poligono) {
        var c = anillo[1].trim().split(/\s+/).map(function (x) { var p = x.split(','); return { lon: +p[0], lat: +p[1] }; })
          .filter(function (p) { return Number.isFinite(p.lat) && Number.isFinite(p.lon); });
        if (c.length >= 3) poligono = { nombre: nombre, geo: c };
        return;
      }
      var pt = /<Point>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(m);
      if (pt) { var q = pt[1].trim().split(','); if (Number.isFinite(+q[0]) && Number.isFinite(+q[1])) puntos.push({ nombre: nombre, lon: +q[0], lat: +q[1] }); }
    });
    var geo = poligono ? poligono.geo : puntos;
    if (geo.length < 3) throw new Error('El KML no tiene un polígono ni 3 puntos.');
    var z0 = utm.geograficasAUtm(geo[0].lat, geo[0].lon);
    function aUtm(p) {
      var r = utm.geograficasAUtm(p.lat, p.lon, { zona: z0.zona }), n = r.norte;
      if (z0.hemisferio === 'S' && r.hemisferio === 'N') n += 10000000;
      if (z0.hemisferio === 'N' && r.hemisferio === 'S') n -= 10000000;
      return { e: r.este, n: n };
    }
    var vertices = sinRepetirCierre(geo.map(aUtm));
    // nombres: los puntos sueltos que caen sobre un vértice (a menos de 0.5 m)
    var sueltos = poligono ? puntos.map(function (p) { var u = aUtm(p); u.nombre = p.nombre; return u; }) : [];
    vertices.forEach(function (v, i) {
      if (!poligono) { v.etiqueta = geo[i].nombre || String(i + 1); return; }
      var s = sueltos.filter(function (p) { return Math.hypot(p.e - v.e, p.n - v.n) < 0.5; })[0];
      v.etiqueta = s && s.nombre ? s.nombre : String(i + 1);
    });
    return { formato: 'KML', nombre: desescapar(texto(t, 'name')) || (poligono && poligono.nombre) || '', zona: z0.zona, hemisferio: z0.hemisferio,
      marco: 'WGS84', vertices: vertices, falta: [] };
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
    if (ext === 'kmz') throw new Error('Los KMZ vienen comprimidos. En Google Earth guarda el lugar como KML y ábrelo.');
    if (/<LandXML\b/i.test(t.slice(0, 2000))) return landxml(t);
    if (ext === 'dxf' || /^\s*0\s*\r?\n\s*SECTION/i.test(cab)) return deDxf(t);
    if (ext === 'json') return json(t);
    return csv(t, op);
  }

  /** El terreno como respaldo .json (para pasarlo a otro teléfono o guardarlo). */
  function respaldo(terreno) {
    return JSON.stringify({ formato: 'topoterreno-terreno', version: 1, nombre: terreno.nombre || '', zona: terreno.zona || null,
      hemisferio: terreno.hemisferio || null, marco: terreno.marco || null,
      vertices: terreno.vertices.map(function (v) { return { e: v.e, n: v.n, etiqueta: v.etiqueta, estado: v.estado || null }; }) }, null, 1);
  }

  return { leer: leer, respaldo: respaldo };
});
