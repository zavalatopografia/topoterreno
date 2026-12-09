/*
 * Formato TT1: el terreno dentro del QR (ver FORMATO-QR.md).
 * Un enlace normal con los datos después del #:  <base>#TT1*15N*ITRF2008*+48753012+184507099+4040+425…*1/2/M3*Lote%205
 *   1 zona UTM con hemisferio (o "-" si las coordenadas son locales)
 *   2 marco de referencia (obligatorio)
 *   3 vértices en centímetros: el primero completo y luego las diferencias, cada número con su signo
 *   4 nombres de los vértices separados por "/" (vacío = 1, 2, 3…)
 *   5 nombre del terreno (codificado como en las direcciones web)
 * Lo que va después del # no viaja a ningún servidor: se queda en el teléfono.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.formatoTT = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = 1;
  // Dirección que abre TopoTerreno al escanear con la cámara normal del teléfono. Por definir con el usuario
  // (subdominio propio o GitHub Pages); la app lee el QR con cualquier dirección.
  var BASE = 'https://zavalatopografia.github.io/topoterreno/';
  var MAX_NOMBRE = 60;

  // Lo que se deja tal cual en los nombres de vértice: lo que el QR guarda en modo alfanumérico y no separa campos
  function etiqueta(t) {
    return String(t).replace(/[^0-9A-Z$+\-.:]/g, function (c) {
      return Array.prototype.map.call(unescape(encodeURIComponent(c)), function (b) { return '%' + ('0' + b.charCodeAt(0).toString(16).toUpperCase()).slice(-2); }).join('');
    });
  }
  function cm(v) {
    var r = Math.round(v * 100);
    if (!Number.isFinite(r)) throw new Error('Hay un vértice sin coordenadas.');
    return r;
  }
  function signo(k) { return (k < 0 ? '-' : '+') + Math.abs(k); }

  /**
   * @param {{nombre?: string, zona?: number, hemisferio?: 'N'|'S', marco: string,
   *          vertices: {e: number, n: number, etiqueta?: string}[]}} t
   * @param {string} [base]  dirección antes del #
   * @returns {string} el enlace
   */
  function crear(t, base) {
    if (!t || !t.marco) throw new Error('Falta el marco de referencia (por ejemplo ITRF2008 o WGS84): sin él no se sabe dónde queda el terreno.');
    var marco = String(t.marco).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!marco) throw new Error('El marco de referencia no es válido.');
    var local = marco === 'LOCAL', zona;
    if (local) zona = '-';
    else {
      if (!(t.zona >= 1 && t.zona <= 60 && t.zona === Math.floor(t.zona))) throw new Error('Falta la zona UTM (de 1 a 60).');
      if (t.hemisferio !== 'N' && t.hemisferio !== 'S') throw new Error('Falta el hemisferio de la zona (N o S).');
      zona = t.zona + t.hemisferio;
    }
    var v = t.vertices || [];
    if (v.length < 3) throw new Error('El terreno necesita al menos 3 vértices.');
    var e0 = cm(v[0].e), n0 = cm(v[0].n), coords = signo(e0) + signo(n0), pe = e0, pn = n0;
    for (var i = 1; i < v.length; i++) { var e = cm(v[i].e), n = cm(v[i].n); coords += signo(e - pe) + signo(n - pn); pe = e; pn = n; }
    var nombres = v.map(function (p, k) { return p.etiqueta == null || p.etiqueta === '' ? String(k + 1) : String(p.etiqueta); });
    var numerados = nombres.every(function (x, k) { return x === String(k + 1); });
    var nombre = String(t.nombre || '').trim();
    if (nombre.length > MAX_NOMBRE) throw new Error('El nombre del terreno es muy largo (máximo ' + MAX_NOMBRE + ' letras).');
    var datos = ['TT' + VERSION, zona, marco, coords, numerados ? '' : nombres.map(etiqueta).join('/'), encodeURIComponent(nombre)].join('*');
    return (base == null ? BASE : base) + '#' + datos;
  }

  /**
   * Lee un enlace (o solo lo de después del #).
   * @returns {{version, nombre, zona: number|null, hemisferio: 'N'|'S'|null, marco: string, vertices: {e, n, etiqueta}[]}}
   */
  function leer(texto) {
    var s = String(texto == null ? '' : texto).trim(), k = s.search(/#TT\d/i);
    if (k >= 0) s = s.slice(k + 1); else if (!/^TT\d/i.test(s)) throw new Error('Este código no es de un terreno de TopoTerreno.');
    var c = s.split('*'), ver = parseInt(c[0].slice(2), 10);
    if (ver > VERSION) throw new Error('Este QR es de una versión más nueva de TopoTerreno. Actualiza la app para abrirlo.');
    if (ver !== 1 || c.length < 4) throw new Error('El código del terreno está incompleto.');
    var zona = null, hem = null, z = c[1].toUpperCase();
    var marco = c[2].toUpperCase();
    if (!marco) throw new Error('El código no dice el marco de referencia.');
    if (z === '-') { if (marco !== 'LOCAL') throw new Error('El código no dice la zona UTM.'); }
    else {
      var mz = /^(\d{1,2})([NS])$/.exec(z);
      if (!mz || +mz[1] < 1 || +mz[1] > 60) throw new Error('La zona UTM del código no es válida: ' + c[1] + '.');
      zona = +mz[1]; hem = mz[2];
    }
    if (!/^([+-]\d+)+$/.test(c[3])) throw new Error('Las coordenadas del código no son válidas.');
    var nums = c[3].match(/[+-]\d+/g).map(Number);
    if (nums.length % 2) throw new Error('Las coordenadas del código están incompletas.');
    var vertices = [], e = 0, n = 0;
    for (var i = 0; i < nums.length; i += 2) { e += nums[i]; n += nums[i + 1]; vertices.push({ e: e / 100, n: n / 100 }); }
    if (vertices.length < 3) throw new Error('El código tiene menos de 3 vértices.');
    var et = c[4] ? c[4].split('/') : null;
    if (et && et.length !== vertices.length) throw new Error('El código tiene ' + et.length + ' nombres para ' + vertices.length + ' vértices.');
    vertices.forEach(function (p, j) {
      var t = et ? et[j] : String(j + 1);
      try { t = decodeURIComponent(t); } catch (x) { /* se deja como viene */ }
      p.etiqueta = t;
    });
    var nombre = '';
    try { nombre = decodeURIComponent(c[5] || ''); } catch (x) { nombre = c[5] || ''; }
    return { version: ver, nombre: nombre, zona: zona, hemisferio: hem, marco: marco, vertices: vertices };
  }

  return { crear: crear, leer: leer, BASE: BASE, VERSION: VERSION };
});
