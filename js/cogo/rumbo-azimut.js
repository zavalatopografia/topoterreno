/*
 * COGO · Rumbo ↔ Azimut
 *
 * Azimut: ángulo desde el Norte, en sentido horario, de 0° a 360°.
 * Rumbo:  ángulo de 0° a 90° medido desde el Norte o el Sur hacia el Este o el Oeste,
 *         escrito como "N 36°52'11.63" E". Para el Oeste se escribe W (costumbre en los
 *         cuadros de construcción en México, evita confundir la O con un cero); al leer se acepta O.
 *
 * Casos de frontera (una sola convención para toda la app):
 *   0° → N 0° E    90° → N 90° E    180° → S 0° E    270° → N 90° W
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.rumboAzimut = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  /** Azimut (grados decimales) → {ns:'N'|'S', angulo, eo:'E'|'W'} */
  function azimutARumbo(azimut) {
    var a = angulos.normalizarAzimut(azimut);
    if (!Number.isFinite(a)) return null;
    if (a <= 90) return { ns: 'N', angulo: a, eo: 'E' };
    if (a <= 180) return { ns: 'S', angulo: 180 - a, eo: 'E' };
    if (a < 270) return { ns: 'S', angulo: a - 180, eo: 'W' };
    return { ns: 'N', angulo: 360 - a, eo: 'W' };
  }

  /** Rumbo → azimut en [0, 360). Acepta (ns, angulo, eo) o un objeto {ns, angulo, eo}. NaN si no es válido. */
  function rumboAAzimut(ns, angulo, eo) {
    if (ns && typeof ns === 'object') { angulo = ns.angulo; eo = ns.eo; ns = ns.ns; }
    ns = String(ns || '').toUpperCase();
    eo = String(eo || '').toUpperCase();
    if (eo === 'O') eo = 'W';
    if ((ns !== 'N' && ns !== 'S') || (eo !== 'E' && eo !== 'W')) return NaN;
    if (!Number.isFinite(angulo) || angulo < 0 || angulo > 90) return NaN;
    var az;
    if (ns === 'N' && eo === 'E') az = angulo;
    else if (ns === 'S' && eo === 'E') az = 180 - angulo;
    else if (ns === 'S' && eo === 'W') az = 180 + angulo;
    else az = 360 - angulo;
    return angulos.normalizarAzimut(az);
  }

  /**
   * Lee un rumbo escrito por el usuario: "N 36°52'11.63\" E", "S45-30-15W", "n 12 03 44.5 o".
   * Regresa {ns, angulo, eo} o null si no se entiende o el ángulo pasa de 90°.
   */
  function leerRumbo(texto) {
    var t = String(texto == null ? '' : texto).trim().toUpperCase();
    var m = /^([NS])\s*(.*?)\s*([EWO])$/.exec(t);
    if (!m) return null;
    var ang = angulos.leerAngulo(m[2]);
    if (!Number.isFinite(ang) || ang < 0 || ang > 90) return null;
    return { ns: m[1], angulo: ang, eo: m[3] === 'O' ? 'W' : m[3] };
  }

  /**
   * Lee una dirección escrita como rumbo (empieza con N o S) o como azimut (número o GMS).
   * Regresa el azimut en [0, 360) o NaN si no se entiende.
   */
  function leerDireccion(texto) {
    var t = String(texto == null ? '' : texto).trim();
    if (/^[NSns]/.test(t)) {
      var r = leerRumbo(t);
      return r ? rumboAAzimut(r) : NaN;
    }
    var a = angulos.leerAnguloMedido ? angulos.leerAnguloMedido(t) : angulos.leerAngulo(t); // azimut: en gon si así está la app
    return Number.isFinite(a) ? angulos.normalizarAzimut(a) : NaN;
  }

  /** Texto tipo N 36°52'11.63" E */
  function formatearRumbo(rumbo, decimales) {
    if (!rumbo) return '';
    return rumbo.ns + ' ' + angulos.formatearGms(rumbo.angulo, decimales) + ' ' + rumbo.eo;
  }

  return {
    azimutARumbo: azimutARumbo,
    rumboAAzimut: rumboAAzimut,
    leerRumbo: leerRumbo,
    leerDireccion: leerDireccion,
    formatearRumbo: formatearRumbo
  };
});
