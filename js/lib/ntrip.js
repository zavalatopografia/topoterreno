/*
 * NTRIP (correcciones RTK por internet): lo que se puede preparar y revisar sin conexión.
 *   peticion: el texto que se manda al caster para pedir un punto de montaje (NTRIP 1.0 o 2.0, con usuario y
 *     contraseña en Basic) o la lista de puntos de montaje (sourcetable).
 *   leerRespuesta: qué contestó el caster en su primera línea (datos, lista, sin permiso, no existe…).
 *   leerTabla: los puntos de montaje de la sourcetable (renglones STR) con su formato, sistemas, ubicación y si
 *     piden la posición (GGA), en el orden de campos de la norma NTRIP de RTCM.
 *   masCercanos: los puntos de montaje ordenados por distancia a una posición.
 * La conexión la abre Android (MainActivity.kt / NtripLink.kt): un navegador no puede abrir el socket.
 * Sin interfaz.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else raiz.NTRIP = modulo;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AGENTE = 'NTRIP BajadaDePuntos/1.0';
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  /** Base64 (RFC 4648) de un texto en UTF-8. */
  function base64(texto) {
    var b = [], s = String(texto == null ? '' : texto);
    for (var i = 0; i < s.length; i++) {
      var c = s.codePointAt(i);
      if (c > 0xFFFF) i++;
      if (c < 0x80) b.push(c);
      else if (c < 0x800) b.push(0xC0 | c >> 6, 0x80 | c & 63);
      else if (c < 0x10000) b.push(0xE0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
      else b.push(0xF0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    var r = '';
    for (var k = 0; k < b.length; k += 3) {
      var n = b[k] << 16 | (b[k + 1] || 0) << 8 | (b[k + 2] || 0);
      r += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (k + 1 < b.length ? B64[n >> 6 & 63] : '=') + (k + 2 < b.length ? B64[n & 63] : '=');
    }
    return r;
  }

  /**
   * @param {{host, puerto?, montaje?, usuario?, clave?, version?: '1'|'2'}} d  sin montaje = pide la lista
   * @returns {string} la petición con sus renglones terminados en CRLF y un renglón vacío al final
   */
  function peticion(d) {
    d = d || {};
    var host = String(d.host || '').trim();
    if (!host) throw new Error('Falta la dirección del caster NTRIP.');
    if (/[\s/:]/.test(host)) throw new Error('Escribe solo el nombre del caster (por ejemplo rtk2go.com), sin "http" ni el puerto.');
    var puerto = d.puerto == null || d.puerto === '' ? 2101 : +d.puerto;
    if (!(puerto >= 1 && puerto <= 65535 && Math.floor(puerto) === puerto)) throw new Error('El puerto debe ser un número del 1 al 65535 (casi siempre 2101).');
    var montaje = String(d.montaje || '').trim().replace(/^\//, '');
    if (/[\s]/.test(montaje)) throw new Error('El punto de montaje no lleva espacios.');
    var v2 = String(d.version) === '2';
    var r = ['GET /' + montaje + (v2 ? ' HTTP/1.1' : ' HTTP/1.0'), 'User-Agent: ' + AGENTE];
    if (v2) r.push('Host: ' + host + (puerto !== 80 ? ':' + puerto : ''), 'Ntrip-Version: Ntrip/2.0', 'Connection: close');
    if (d.usuario) r.push('Authorization: Basic ' + base64(d.usuario + ':' + (d.clave || '')));
    return r.join('\r\n') + '\r\n\r\n';
  }

  /**
   * Primera línea de la respuesta del caster (y los encabezados, si vienen).
   * @returns {{tipo: 'datos'|'tabla'|'sinPermiso'|'noExiste'|'error', mensaje}}
   */
  function leerRespuesta(encabezado) {
    var t = String(encabezado || ''), primera = t.split(/\r?\n/)[0].trim();
    var tipoContenido = (/content-type:\s*([^\r\n;]+)/i.exec(t) || [])[1] || '';
    if (/^ICY 200/i.test(primera)) return { tipo: 'datos', mensaje: 'Conectado: llegan correcciones.' };
    if (/^SOURCETABLE 200/i.test(primera) || /gnss\/sourcetable/i.test(tipoContenido)) return { tipo: 'tabla', mensaje: 'El caster mandó su lista: ese punto de montaje no existe o no está activo.' };
    var m = /^HTTP\/\d\.\d\s+(\d{3})/i.exec(primera);
    if (m) {
      var c = +m[1];
      if (c === 200) return { tipo: 'datos', mensaje: 'Conectado: llegan correcciones.' };
      if (c === 401 || c === 403) return { tipo: 'sinPermiso', mensaje: 'El caster no aceptó el usuario o la contraseña.' };
      if (c === 404) return { tipo: 'noExiste', mensaje: 'Ese punto de montaje no existe en el caster.' };
      return { tipo: 'error', mensaje: 'El caster contestó con el código ' + c + '.' };
    }
    if (/^ERROR\s*-\s*Bad Password/i.test(primera)) return { tipo: 'sinPermiso', mensaje: 'El caster no aceptó el usuario o la contraseña.' };
    return { tipo: 'error', mensaje: primera ? 'Respuesta que no se entiende: ' + primera.slice(0, 60) : 'El caster no contestó.' };
  }

  function n(s) { var v = parseFloat(s); return isFinite(v) ? v : null; }

  /** @returns {{montaje, identificador, formato, detalles, portadora, sistemas, red, pais, lat, lon, pideGga, solucion, generador, autenticacion, cuota, bitrate}[]} */
  function leerTabla(texto) {
    var r = [];
    String(texto || '').split(/\r?\n/).forEach(function (linea) {
      if (!/^STR;/i.test(linea)) return;
      var c = linea.split(';');
      r.push({
        montaje: c[1] || '', identificador: c[2] || '', formato: c[3] || '', detalles: c[4] || '',
        portadora: ({ 0: 'sin fase', 1: 'L1', 2: 'L1 y L2' })[c[5]] || c[5] || '', sistemas: c[6] || '', red: c[7] || '', pais: c[8] || '',
        lat: n(c[9]), lon: n(c[10]), pideGga: c[11] === '1', solucion: c[12] === '1' ? 'red (VRS)' : 'una base',
        generador: c[13] || '', autenticacion: ({ N: 'ninguna', B: 'Basic', D: 'Digest' })[c[15]] || c[15] || '',
        cuota: c[16] === 'Y', bitrate: n(c[17])
      });
    });
    return r;
  }

  /** Distancia en km (gran círculo, esfera de 6371 km) y la lista ordenada, los que no tienen posición al final. */
  function masCercanos(montajes, lat, lon) {
    var R = 6371, rad = Math.PI / 180;
    return (montajes || []).map(function (m) {
      var d = null;
      if (m.lat != null && m.lon != null && isFinite(lat) && isFinite(lon)) {
        var a = Math.sin((m.lat - lat) * rad / 2), b = Math.sin((m.lon - lon) * rad / 2);
        d = 2 * R * Math.asin(Math.sqrt(a * a + Math.cos(lat * rad) * Math.cos(m.lat * rad) * b * b));
      }
      return Object.assign({}, m, { km: d });
    }).sort(function (x, y) { return (x.km == null) - (y.km == null) || (x.km || 0) - (y.km || 0); });
  }

  return { peticion: peticion, leerRespuesta: leerRespuesta, leerTabla: leerTabla, masCercanos: masCercanos, base64: base64, AGENTE: AGENTE };
});
