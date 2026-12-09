/*
 * COGO · NMEA 0183 (lo que mandan los receptores GNSS por Bluetooth)
 *   leerGGA: posición (latitud, longitud, altitud sobre el nivel del mar y ondulación del geoide), calidad de la
 *     solución (autónomo, DGPS, RTK fijo, RTK flotante…), satélites, HDOP y edad de las correcciones.
 *   leerGST: precisión estimada (desviación estándar en latitud, longitud y altura, en metros).
 *   promediar: promedio de varias épocas y su dispersión en metros (como "medir con promedio" en los colectores).
 * Acepta cualquier prefijo de constelación (GP, GN, GL, GA, GB…). La suma de verificación (*hh) se revisa
 * si viene. Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.nmea = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // calidad de la solución en GGA (campo 6), con los nombres que usan los colectores
  var CALIDADES = { 0: 'sin posición', 1: 'autónomo', 2: 'diferencial (DGPS)', 3: 'PPS', 4: 'RTK fijo', 5: 'RTK flotante',
    6: 'estimada', 7: 'manual', 8: 'simulación', 9: 'SBAS' };
  var METROS_POR_GRADO = 111320;   // solo para la dispersión del promedio (aproximado)

  /** Revisa la suma de verificación: true si está bien, false si no coincide, null si la línea no la trae. */
  function verificar(linea) {
    var t = String(linea || '').trim(), m = /^\$([^*]*)\*([0-9A-Fa-f]{2})$/.exec(t);
    if (!m) return /^\$[^*]*$/.test(t) ? null : false;
    var x = 0;
    for (var i = 0; i < m[1].length; i++) x ^= m[1].charCodeAt(i);
    return x === parseInt(m[2], 16);
  }
  function campos(linea, tipo) {
    var t = String(linea || '').trim();
    var m = /^\$([A-Z]{2})([A-Z]{3}),([^*]*)(\*[0-9A-Fa-f]{2})?$/.exec(t);
    if (!m || m[2] !== tipo) return null;
    return { talker: m[1], c: m[3].split(','), suma: m[4] ? verificar(t) : null };
  }
  function num(s) { return s === '' || s == null ? null : (isFinite(+s) ? +s : null); }
  // ddmm.mmmm / dddmm.mmmm → grados decimales
  function grados(valor, hemisferio, gradosEnteros) {
    if (!valor || !hemisferio) return null;
    var g = parseInt(valor.slice(0, gradosEnteros), 10), min = parseFloat(valor.slice(gradosEnteros));
    if (!isFinite(g) || !isFinite(min) || min >= 60) return null;
    var v = g + min / 60;
    return hemisferio === 'S' || hemisferio === 'W' ? -v : v;
  }

  /**
   * @returns {null|{talker, hora, lat, lon, calidad, nombreCalidad, satelites, hdop, altitud, ondulacion,
   *           alturaElipsoidal, edad, base, suma}}
   *   null si no es GGA. lat y lon son null si el receptor aún no tiene posición. altitud: sobre el nivel medio del
   *   mar (geoide del receptor); alturaElipsoidal = altitud + ondulación. suma: resultado de verificar().
   */
  function leerGGA(linea) {
    var f = campos(linea, 'GGA');
    if (!f) return null;
    var c = f.c;
    var latTxt = c[1] || '', lonTxt = c[3] || '';
    var lat = grados(latTxt, c[2], latTxt.indexOf('.') - 2), lon = grados(lonTxt, c[4], lonTxt.indexOf('.') - 2);
    if (latTxt && latTxt.indexOf('.') < 0) lat = grados(latTxt, c[2], latTxt.length - 2);
    if (lonTxt && lonTxt.indexOf('.') < 0) lon = grados(lonTxt, c[4], lonTxt.length - 2);
    var calidad = num(c[5]), alt = num(c[8]), N = num(c[10]);
    return {
      talker: f.talker, hora: c[0] || '', lat: lat, lon: lon,
      calidad: calidad, nombreCalidad: CALIDADES[calidad] || ('calidad ' + c[5]),
      satelites: num(c[6]), hdop: num(c[7]), altitud: alt, ondulacion: N,
      alturaElipsoidal: alt != null && N != null ? alt + N : null,
      edad: num(c[12]), base: c[13] || '', suma: f.suma
    };
  }

  /** @returns {null|{hora, rms, sigmaLat, sigmaLon, sigmaAlt, suma}} precisión en metros (1 sigma). */
  function leerGST(linea) {
    var f = campos(linea, 'GST');
    if (!f) return null;
    var c = f.c;
    return { hora: c[0] || '', rms: num(c[1]), sigmaLat: num(c[5]), sigmaLon: num(c[6]), sigmaAlt: num(c[7]), suma: f.suma };
  }

  /**
   * Promedio de varias posiciones {lat, lon, alt}.
   * @returns {{lat, lon, alt, n, dispersionH, dispersionV}}  dispersión: desviación estándar en metros (aprox.)
   */
  function promediar(lista) {
    var L = (lista || []).filter(function (p) { return p && Number.isFinite(p.lat) && Number.isFinite(p.lon); });
    if (!L.length) throw new Error('No hay posiciones para promediar.');
    var n = L.length, lat = 0, lon = 0, alt = 0, conAlt = 0;
    // con el primero como origen para no perder decimales
    var o = L[0];
    L.forEach(function (p) { lat += p.lat - o.lat; lon += p.lon - o.lon; if (Number.isFinite(p.alt)) { alt += p.alt; conAlt++; } });
    lat = o.lat + lat / n; lon = o.lon + lon / n; alt = conAlt ? alt / conAlt : null;
    var k = Math.cos(lat * Math.PI / 180), sh = 0, sv = 0;
    L.forEach(function (p) {
      var dn = (p.lat - lat) * METROS_POR_GRADO, de = (p.lon - lon) * METROS_POR_GRADO * k;
      sh += dn * dn + de * de;
      if (alt != null && Number.isFinite(p.alt)) sv += (p.alt - alt) * (p.alt - alt);
    });
    return { lat: lat, lon: lon, alt: alt, n: n, dispersionH: n > 1 ? Math.sqrt(sh / (n - 1)) : 0, dispersionV: n > 1 && alt != null ? Math.sqrt(sv / (conAlt - 1 || 1)) : 0 };
  }

  return { CALIDADES: CALIDADES, verificar: verificar, leerGGA: leerGGA, leerGST: leerGST, promediar: promediar };
});
