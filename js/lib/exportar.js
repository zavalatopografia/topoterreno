/*
 * TopoTerreno · archivos que exporta: CSV, KML (Google Earth), DXF (AutoCAD), LandXML (Civil 3D) y GeoJSON (SIG).
 * Igual que TopoPuntos: el CSV con encabezados Punto,Norte,Este,Elevacion,Descripcion (TopoPuntos y Civil 3D lo
 * leen); el DXF solo con la sección ENTITIES, puntos (POINT), números (TEXT) y el lindero (LWPOLYLINE cerrada),
 * en metros y coordenadas reales. Las coordenadas van con 3 decimales (mm) y nunca en notación científica.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var utm = typeof module === 'object' && module.exports ? require('../cogo/utm.js') : raiz.COGO.utm;
  var modulo = fabrica(utm);
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.exportar = modulo; }
})(typeof self !== 'undefined' ? self : this, function (utm) {
  'use strict';

  function f3(v) { var t = v.toFixed(3); return t === '-0.000' ? '0.000' : t; }
  function f9(v) { return v.toFixed(9); }
  function csvCampo(s) { s = String(s == null ? '' : s); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function xml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  function revisar(puntos) {
    if (!puntos || !puntos.length) throw new Error('No hay puntos para exportar.');
    puntos.forEach(function (p, i) { if (!Number.isFinite(p.e) || !Number.isFinite(p.n)) throw new Error('Al punto ' + (p.nombre || i + 1) + ' le faltan coordenadas.'); });
  }

  /** @param {{nombre?, e, n, z?, desc?}[]} puntos */
  function csv(puntos) {
    revisar(puntos);
    var l = ['Punto,Norte,Este,Elevacion,Descripcion'];
    puntos.forEach(function (p, i) {
      l.push([csvCampo(p.nombre || i + 1), f3(p.n), f3(p.e), Number.isFinite(p.z) ? f3(p.z) : '', csvCampo(p.desc || '')].join(','));
    });
    return l.join('\r\n') + '\r\n';
  }

  /** Civil 3D: "PNEZD (comma delimited)" sin encabezado (si no, Civil 3D toma el encabezado como un punto malo). */
  function pnezd(puntos) {
    revisar(puntos);
    return puntos.map(function (p, i) {
      return [csvCampo(p.nombre || i + 1), f3(p.n), f3(p.e), Number.isFinite(p.z) ? f3(p.z) : '', csvCampo(p.desc || '')].join(',');
    }).join('\r\n') + '\r\n';
  }

  /** CSV con latitud y longitud (WGS84) para Google My Maps y Excel. @param {{zona, hemisferio, puntos}} op */
  function csvGeo(op) {
    revisar(op.puntos);
    var l = ['Punto,Latitud,Longitud,Elevacion,Descripcion'];
    op.puntos.forEach(function (p, i) {
      var g = utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio);
      l.push([csvCampo(p.nombre || i + 1), f9(g.lat), f9(g.lon), Number.isFinite(p.z) ? f3(p.z) : '', csvCampo(p.desc || '')].join(','));
    });
    return l.join('\r\n') + '\r\n';
  }

  /**
   * @param {{nombre?, zona, hemisferio, poligono?: {e, n, nombre?}[], cerrado?: boolean, puntos?: {e, n, nombre?, desc?}[], descripcion?,
   *   fotos?: {archivo, lat, lon, titulo, texto?}[]}} op
   *   Las coordenadas UTM deben estar en un marco compatible con el GPS (KML es WGS84).
   *   fotos (para el KMZ): cada una como un punto con su imagen en el globo; archivo = ruta dentro del KMZ (files/foto-1.jpg).
   */
  function kml(op) {
    op = op || {};
    if (!(op.zona >= 1 && op.zona <= 60) || (op.hemisferio !== 'N' && op.hemisferio !== 'S')) {
      throw new Error('Para Google Earth hace falta la zona UTM con su hemisferio (por ejemplo 15N o 19S).');
    }
    var pol = op.poligono || [], pts = op.puntos || [];
    revisar(pol.concat(pts));
    function geo(p) { var g = utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio); return f9(g.lon) + ',' + f9(g.lat); }
    var partes = [];
    if (pol.length >= 3 && op.cerrado !== false) {
      partes.push('    <Placemark><name>' + xml(op.nombre || 'Terreno') + '</name><styleUrl>#terreno</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>' +
        pol.concat([pol[0]]).map(geo).join(' ') + '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>');
    } else if (pol.length >= 2) {
      partes.push('    <Placemark><name>' + xml(op.nombre || 'Línea') + '</name><styleUrl>#terreno</styleUrl><LineString><coordinates>' + pol.map(geo).join(' ') + '</coordinates></LineString></Placemark>');
    }
    pts.forEach(function (p, i) {
      partes.push('    <Placemark><name>' + xml(p.nombre || i + 1) + '</name>' + (p.desc ? '<description>' + xml(p.desc) + '</description>' : '') +
        '<styleUrl>#punto</styleUrl><Point><coordinates>' + geo(p) + '</coordinates></Point></Placemark>');
    });
    (op.fotos || []).forEach(function (f) {
      if (!Number.isFinite(f.lat) || !Number.isFinite(f.lon)) return;
      var html = '<img src="' + f.archivo + '" width="480"><br>' + xml(f.titulo || '') + (f.texto ? '<br>' + xml(f.texto) : '');
      partes.push('    <Placemark><name>' + xml(f.titulo || 'Foto') + '</name><description>' + xml(html) + '</description>' +
        '<styleUrl>#foto</styleUrl><Point><coordinates>' + f9(f.lon) + ',' + f9(f.lat) + '</coordinates></Point></Placemark>');
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n' +
      '    <name>' + xml(op.nombre || 'Terreno') + '</name>\n' +
      '    <description>' + xml((op.descripcion ? op.descripcion + ' · ' : '') + 'Exportado con TopoTerreno desde UTM zona ' + op.zona + op.hemisferio + '.') + '</description>\n' +
      '    <Style id="terreno"><LineStyle><color>ff6b3d1a</color><width>2</width></LineStyle><PolyStyle><color>336b3d1a</color></PolyStyle></Style>\n' +
      '    <Style id="punto"><IconStyle><scale>0.8</scale></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>\n' +
      (op.fotos && op.fotos.length ? '    <Style id="foto"><IconStyle><color>ff0d4fc2</color><scale>0.9</scale></IconStyle><LabelStyle><scale>0</scale></LabelStyle></Style>\n' : '') +
      partes.join('\n') + '\n  </Document>\n</kml>\n';
  }

  /**
   * KMZ (el KML comprimido, como lo guarda Google Earth): doc.kml primero y las fotos en files/.
   * @param {object} op  lo mismo que kml(op); cada foto trae además jpeg: Uint8Array
   * @returns {{nombre, datos: Uint8Array}[]}  los archivos para meterlos en el .zip
   */
  function kmz(op) {
    var txt = kml(op), enc = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(txt) : new Uint8Array(Buffer.from(txt, 'utf8'));
    return [{ nombre: 'doc.kml', datos: enc }].concat((op.fotos || []).filter(function (f) { return f.jpeg && Number.isFinite(f.lat) && Number.isFinite(f.lon); })
      .map(function (f) { return { nombre: f.archivo, datos: f.jpeg }; }));
  }

  /** @param {{poligono?: {e, n}[], cerrado?: boolean, puntos?: {e, n, z?, nombre?}[], altoTexto?: number}} op */
  function dxf(op) {
    op = op || {};
    var pol = op.poligono || [], pts = op.puntos || [];
    revisar(pol.concat(pts));
    var todos = pol.concat(pts), mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    todos.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
    var h = op.altoTexto || Math.max(0.1, Math.round(Math.max(maxe - mine, maxn - minn, 1) / 120 * 1000) / 1000);
    var L = ['0', 'SECTION', '2', 'ENTITIES'];
    function texto(capa, x, y, z, t) { L.push('0', 'TEXT', '8', capa, '10', f3(x), '20', f3(y), '30', f3(z), '40', f3(h), '1', String(t).replace(/[\r\n]/g, ' ')); }
    if (pol.length >= 2) {
      L.push('0', 'LWPOLYLINE', '8', 'LINDERO', '90', String(pol.length), '70', op.cerrado === false ? '0' : '1');
      pol.forEach(function (q) { L.push('10', f3(q.e), '20', f3(q.n)); });
    }
    pts.forEach(function (p, i) {
      var z = Number.isFinite(p.z) ? p.z : 0;
      L.push('0', 'POINT', '8', 'PUNTOS', '10', f3(p.e), '20', f3(p.n), '30', f3(z));
      texto('NUMEROS', p.e + h * 0.6, p.n + h * 0.6, z, p.nombre || i + 1);
      if (p.desc) texto('DESCRIPCION', p.e + h * 0.6, p.n - h * 1.4, z, p.desc);
    });
    L.push('0', 'ENDSEC', '0', 'EOF');
    return L.join('\r\n') + '\r\n';
  }

  function areaDe(pol) { var a = 0, o = pol[0]; for (var i = 0; i < pol.length; i++) { var p = pol[i], q = pol[(i + 1) % pol.length]; a += (p.e - o.e) * (q.n - o.n) - (q.e - o.e) * (p.n - o.n); } return Math.abs(a) / 2; }

  /**
   * LandXML 1.2 (Civil 3D, Carlson, TBC): puntos (CgPoints, "Norte Este Elevación") y el terreno como parcela.
   * @param {{nombre?, poligono?: {e, n}[], puntos?: {e, n, z?, nombre?, desc?}[], fecha?: Date}} op
   */
  function landxml(op) {
    op = op || {};
    var pol = op.poligono || [], pts = op.puntos || [];
    revisar(pol.concat(pts));
    var f = op.fecha || new Date(), dos = function (x) { return (x < 10 ? '0' : '') + x; };
    var dia = f.getFullYear() + '-' + dos(f.getMonth() + 1) + '-' + dos(f.getDate()), hora = dos(f.getHours()) + ':' + dos(f.getMinutes()) + ':' + dos(f.getSeconds());
    var L = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="' + dia + '" time="' + hora + '">',
      '  <Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/></Units>',
      '  <Project name="' + xml(op.nombre || 'Terreno') + '"/>',
      '  <Application name="TopoTerreno" manufacturer="Zavala Topografía"/>'];
    if (pts.length) {
      L.push('  <CgPoints>');
      pts.forEach(function (p, i) {
        L.push('    <CgPoint name="' + xml(p.nombre || i + 1) + '"' + (p.desc ? ' desc="' + xml(p.desc) + '"' : '') + '>' + f3(p.n) + ' ' + f3(p.e) + (Number.isFinite(p.z) ? ' ' + f3(p.z) : '') + '</CgPoint>');
      });
      L.push('  </CgPoints>');
    }
    if (pol.length >= 3) {
      L.push('  <Parcels>', '    <Parcel name="' + xml(op.nombre || 'Terreno') + '" area="' + f3(areaDe(pol)) + '">', '      <CoordGeom>');
      pol.forEach(function (p, i) { var q = pol[(i + 1) % pol.length]; L.push('        <Line><Start>' + f3(p.n) + ' ' + f3(p.e) + '</Start><End>' + f3(q.n) + ' ' + f3(q.e) + '</End></Line>'); });
      L.push('      </CoordGeom>', '    </Parcel>', '  </Parcels>');
    }
    L.push('</LandXML>');
    return L.join('\n') + '\n';
  }

  /**
   * GeoJSON (RFC 7946: longitud, latitud en WGS84) para QGIS, ArcGIS y mapas web. Necesita la zona, como el KML.
   * @param {{nombre?, zona, hemisferio, poligono?: {e, n}[], puntos?: {e, n, z?, nombre?, desc?}[]}} op
   */
  function geojson(op) {
    op = op || {};
    if (!(op.zona >= 1 && op.zona <= 60) || (op.hemisferio !== 'N' && op.hemisferio !== 'S')) {
      throw new Error('Para GeoJSON hace falta la zona UTM con su hemisferio (por ejemplo 15N o 19S).');
    }
    var pol = op.poligono || [], pts = op.puntos || [];
    revisar(pol.concat(pts));
    function geo(p) { var g = utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio); return [Number(f9(g.lon)), Number(f9(g.lat))]; }
    var fs = [];
    if (pol.length >= 3) {
      var anillo = pol.map(geo); anillo.push(anillo[0]);
      if (areaFirmadaGeo(anillo) < 0) anillo.reverse();   // RFC 7946: el contorno exterior va contra las manecillas
      fs.push({ type: 'Feature', properties: { nombre: op.nombre || 'Terreno', superficie_m2: Number(f3(areaDe(pol))) }, geometry: { type: 'Polygon', coordinates: [anillo] } });
    }
    pts.forEach(function (p, i) {
      var c = geo(p); if (Number.isFinite(p.z)) c.push(Number(f3(p.z)));
      fs.push({ type: 'Feature', properties: { nombre: String(p.nombre || i + 1), descripcion: p.desc || '' }, geometry: { type: 'Point', coordinates: c } });
    });
    return JSON.stringify({ type: 'FeatureCollection', name: op.nombre || 'Terreno', features: fs }, null, 1) + '\n';
  }
  /**
   * GPX 1.1 (topografix.com/GPX/1/1) para GPS de mano (Garmin y otros), Strava, OsmAnd y casi cualquier app de mapas:
   * cada punto como waypoint y el contorno como track (cerrado si es terreno). WGS84, como el KML: necesita la zona.
   * @param {{nombre?, zona, hemisferio, poligono?: {e, n}[], cerrado?, puntos?: {e, n, z?, nombre?, desc?}[]}} op
   */
  function gpx(op) {
    op = op || {};
    if (!(op.zona >= 1 && op.zona <= 60) || (op.hemisferio !== 'N' && op.hemisferio !== 'S')) {
      throw new Error('Para GPX hace falta la zona UTM con su hemisferio (por ejemplo 15N o 19S).');
    }
    var pol = op.poligono || [], pts = op.puntos || [];
    revisar(pol.concat(pts));
    function lat(p) { var g = utm.utmAGeograficas(p.e, p.n, op.zona, op.hemisferio); return 'lat="' + f9(g.lat) + '" lon="' + f9(g.lon) + '"'; }
    var l = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="TopoTerreno" xmlns="http://www.topografix.com/GPX/1/1">',
      '  <metadata><name>' + xml(op.nombre || 'Terreno') + '</name></metadata>'];
    pts.forEach(function (p, i) {
      l.push('  <wpt ' + lat(p) + '>' + (Number.isFinite(p.z) ? '<ele>' + f3(p.z) + '</ele>' : '') + '<name>' + xml(p.nombre || i + 1) + '</name>' +
        (p.desc ? '<desc>' + xml(p.desc) + '</desc>' : '') + '</wpt>');
    });
    if (pol.length >= 2) {
      var linea = pol.length >= 3 && op.cerrado !== false ? pol.concat([pol[0]]) : pol;
      l.push('  <trk><name>' + xml(op.nombre || 'Terreno') + '</name><trkseg>');
      linea.forEach(function (p) { l.push('    <trkpt ' + lat(p) + '/>'); });
      l.push('  </trkseg></trk>');
    }
    l.push('</gpx>');
    return l.join('\n') + '\n';
  }
  function areaFirmadaGeo(a) { var s = 0; for (var i = 0; i + 1 < a.length; i++) s += a[i][0] * a[i + 1][1] - a[i + 1][0] * a[i][1]; return s / 2; }

  return { csv: csv, pnezd: pnezd, csvGeo: csvGeo, kml: kml, kmz: kmz, dxf: dxf, landxml: landxml, geojson: geojson, gpx: gpx };
});
