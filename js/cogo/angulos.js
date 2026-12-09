/*
 * COGO · Ángulos
 * Conversión entre grados decimales y grados-minutos-segundos (GMS),
 * lectura de ángulos escritos a mano y normalización de azimuts.
 *
 * Sin interfaz, sin internet. Se carga como <script> en la app y con require() en las pruebas.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.angulos = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Lleva cualquier ángulo al intervalo [0, 360). */
  function normalizarAzimut(grados) {
    if (!Number.isFinite(grados)) return NaN;
    var a = ((grados % 360) + 360) % 360;
    return a >= 360 ? 0 : a; // -1e-15 % 360 + 360 puede dar 360 exacto
  }

  /** Convierte grados, minutos y segundos a grados decimales. El signo lo da `signo` (1 o -1). */
  function gmsADecimal(g, m, s, signo) {
    g = Number(g) || 0; m = Number(m) || 0; s = Number(s) || 0;
    var sg = signo === -1 || g < 0 ? -1 : 1;
    return sg * (Math.abs(g) + m / 60 + s / 3600);
  }

  /**
   * Convierte grados decimales a {signo, g, m, s}, redondeando los segundos a `decimales`
   * y acarreando (59.995" pasa a 1' 00.00"). Se trabaja en enteros para no arrastrar errores.
   */
  function decimalAGms(grados, decimales) {
    if (!Number.isFinite(grados)) return null;
    var d = decimales == null ? 2 : decimales;
    var f = Math.pow(10, d);
    var signo = grados < 0 ? -1 : 1;
    var total = Math.round(Math.abs(grados) * 3600 * f); // en fracciones de segundo
    var porGrado = 3600 * f, porMinuto = 60 * f;
    var g = Math.floor(total / porGrado);
    var resto = total - g * porGrado;
    var m = Math.floor(resto / porMinuto);
    var s = (resto - m * porMinuto) / f;
    if (total === 0) signo = 1;
    return { signo: signo, g: g, m: m, s: s };
  }

  /** Texto tipo 123°45'30.00" */
  function formatearGms(grados, decimales) {
    var d = decimales == null ? 2 : decimales;
    var x = decimalAGms(grados, d);
    if (!x) return '';
    var seg = x.s.toFixed(d);
    if (x.s < 10) seg = '0' + seg;
    return (x.signo < 0 ? '-' : '') + x.g + '°' + (x.m < 10 ? '0' : '') + x.m + "'" + seg + '"';
  }

  /**
   * Lee un ángulo escrito por el usuario y lo regresa en grados decimales (NaN si no se entiende).
   *   "123.7583"                 → grados decimales
   *   "123°45'30\""             → GMS con símbolos (también º ' '' ″ ’ ”)
   *   "123 45 30" o "123-45-30"  → GMS separado por espacios o guiones
   * Acepta coma decimal. Minutos y segundos deben ser menores que 60.
   */
  function leerAngulo(texto) {
    if (typeof texto === 'number') return Number.isFinite(texto) ? texto : NaN;
    var t = String(texto == null ? '' : texto).trim().replace(/,/g, '.');
    if (!t) return NaN;
    var signo = 1;
    if (/^[-−]/.test(t)) { signo = -1; t = t.slice(1).trim(); }
    else if (t.charAt(0) === '+') t = t.slice(1).trim();
    if (/^\d+(\.\d+)?$/.test(t) || /^\.\d+$/.test(t)) return signo * parseFloat(t);
    // gon (400 por vuelta), como lo escriben Leica y otros: "100 gon", "100g", "50.5 grad" → × 0.9
    var gon = /^(\d+(?:\.\d+)?|\.\d+)\s*(gon|grad|g)$/i.exec(t);
    if (gon) return signo * parseFloat(gon[1]) * 0.9;

    var partes = t.replace(/[°º˚'′’´"″”\-]/g, ' ').trim().split(/\s+/);
    if (!partes[0] || partes.length > 3) return NaN;
    for (var i = 0; i < partes.length; i++) {
      var esUltima = i === partes.length - 1;
      if (!(esUltima ? /^\d+(\.\d+)?$/ : /^\d+$/).test(partes[i])) return NaN;
    }
    var g = parseFloat(partes[0]), m = parseFloat(partes[1] || '0'), s = parseFloat(partes[2] || '0');
    if (m >= 60 || s >= 60) return NaN;
    return gmsADecimal(g, m, s, signo);
  }

  /* ---------- unidad de los ángulos medidos (grados o gon) ----------
     La app puede mostrar y leer los ángulos medidos y los azimuts en gon (400 por vuelta), como las estaciones
     configuradas así. Las coordenadas geográficas y los rumbos siempre van en grados. Internamente todo sigue en
     grados decimales. */
  var unidad = 'gms';
  /** 'gms' (grados, minutos y segundos) o 'gon'. */
  function configurar(u) { unidad = u === 'gon' ? 'gon' : 'gms'; }
  function unidadAngulos() { return unidad; }
  /** Como leerAngulo, pero en modo gon un número solo ("123.4567") es gon; GMS con espacios o símbolos sigue en grados. */
  function leerAnguloMedido(texto) {
    if (unidad === 'gon') {
      var t = typeof texto === 'number' ? String(texto) : String(texto == null ? '' : texto).trim().replace(/,/g, '.');
      if (/^[-−+]?(\d+(\.\d+)?|\.\d+)$/.test(t)) return parseFloat(t.replace('−', '-')) * 0.9;
    }
    return leerAngulo(texto);
  }
  /** Ángulo para mostrar: GMS ("123°45'30.00\"") o, en modo gon, "137.5093 gon" (4 decimales; más si se piden). */
  function formatearAngulo(grados, decimales) {
    if (unidad !== 'gon') return formatearGms(grados, decimales);
    if (!Number.isFinite(grados)) return '';
    var d = 4 + Math.max(0, (decimales == null ? 2 : decimales) - 2);
    var t = (grados / 0.9).toFixed(d);
    if (/^-0\.0*$/.test(t)) t = t.slice(1);
    return t + ' gon';
  }

  return {
    configurar: configurar,
    unidadAngulos: unidadAngulos,
    leerAnguloMedido: leerAnguloMedido,
    formatearAngulo: formatearAngulo,
    normalizarAzimut: normalizarAzimut,
    gmsADecimal: gmsADecimal,
    decimalAGms: decimalAGms,
    formatearGms: formatearGms,
    leerAngulo: leerAngulo
  };
});
