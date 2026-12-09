/*
 * COGO · Unidades de superficie
 * Las internacionales tienen un valor fijo y exacto (por definición). Las locales (manzana, tarea, cuerda, fanega,
 * solar…) cambian de un país a otro y hasta de una región a otra: la app NO trae su valor; la persona escribe cuánto
 * mide la suya (en m², o en varas² con el largo de su vara) y siempre se muestra su definición junto al resultado.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.unidades = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // m² por unidad. Valores exactos por definición:
  //  pie internacional = 0.3048 m (1959); yarda = 3 pies; acre internacional = 43 560 pies²;
  //  acre de agrimensura de EE. UU. = 43 560 pies de agrimensura² (pie de agrimensura = 1200/3937 m).
  var PIE_EEUU = 1200 / 3937;
  var FIJAS = [
    { id: 'm2', nombre: 'metros cuadrados', corto: 'm²', m2: 1 },
    { id: 'ha', nombre: 'hectáreas', corto: 'ha', m2: 10000, definicion: '1 ha = 10 000 m²' },
    { id: 'km2', nombre: 'kilómetros cuadrados', corto: 'km²', m2: 1e6, definicion: '1 km² = 1 000 000 m²' },
    { id: 'ft2', nombre: 'pies cuadrados', corto: 'ft²', m2: 0.09290304, definicion: '1 ft² = 0.09290304 m² (pie internacional de 0.3048 m)' },
    { id: 'yd2', nombre: 'yardas cuadradas', corto: 'yd²', m2: 0.83612736, definicion: '1 yd² = 0.83612736 m²' },
    { id: 'acre', nombre: 'acres', corto: 'acres', m2: 4046.8564224, definicion: '1 acre = 43 560 ft² = 4 046.8564224 m² (acre internacional)' },
    { id: 'acre-eeuu', nombre: 'acres de agrimensura de EE. UU.', corto: 'acres (EE. UU.)', m2: 43560 * PIE_EEUU * PIE_EEUU,
      definicion: '1 acre de agrimensura = 43 560 pies de agrimensura² (pie de 1200/3937 m) ≈ 4 046.8726 m²' }
  ];

  // Nombres de unidades locales para escoger rápido. Solo el nombre y, si su forma es la misma en todos lados,
  // cuántas varas² lleva; el valor lo pone la persona.
  var PLANTILLAS = [
    { nombre: 'manzana', varas2: 10000, forma: '100 × 100 varas' },
    { nombre: 'vara cuadrada', varas2: 1, forma: '1 × 1 vara' },
    { nombre: 'tarea' }, { nombre: 'cuerda' }, { nombre: 'fanega' }, { nombre: 'solar' }, { nombre: 'cuadra' }
  ];

  function numero(v) { return typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v; }

  /**
   * Unidad local definida por la persona.
   * @param {{nombre: string, m2?: number, varas2?: number, vara?: number}} d  m2 = cuántos m² mide 1 unidad; o
   *   varas2 (cuántas varas² lleva) y vara (cuánto mide su vara, en m).
   * @returns {{id, nombre, corto, m2, definicion, local: true}}
   */
  function definir(d) {
    d = d || {};
    var nombre = String(d.nombre || '').trim();
    if (!nombre) throw new Error('Escribe el nombre de tu unidad (por ejemplo "manzana" o "tarea").');
    var m2, def;
    if (d.vara != null || d.varas2 != null) {
      var vara = numero(d.vara), varas2 = numero(d.varas2);
      if (!(vara > 0)) throw new Error('Escribe cuánto mide tu vara, en metros (por ejemplo 0.836). Cambia según el lugar.');
      if (!(varas2 > 0)) throw new Error('Escribe cuántas varas cuadradas tiene 1 ' + nombre + '.');
      if (vara > 2) throw new Error('Una vara mide menos de 2 m: revisa el valor (va en metros).');
      m2 = varas2 * vara * vara;
      def = '1 ' + nombre + ' = ' + texto(varas2) + ' varas² (vara de ' + texto(vara) + ' m) = ' + texto(m2) + ' m²';
    } else {
      m2 = numero(d.m2);
      if (!(m2 > 0)) throw new Error('Escribe cuántos metros cuadrados mide 1 ' + nombre + '. Cambia según el lugar: pregúntalo donde vas a usarla.');
      def = '1 ' + nombre + ' = ' + texto(m2) + ' m²';
    }
    return { id: 'local:' + nombre.toLowerCase(), nombre: nombre, corto: nombre, m2: m2, definicion: def, local: true };
  }

  /** Superficie en m² → en la unidad dada. */
  function convertir(m2, unidad) {
    if (!unidad || !(unidad.m2 > 0)) throw new Error('Falta la unidad.');
    return m2 / unidad.m2;
  }

  function buscar(id) { for (var i = 0; i < FIJAS.length; i++) if (FIJAS[i].id === id) return FIJAS[i]; return null; }

  // Número sin notación científica, hasta 6 decimales, sin ceros de más.
  function texto(v) {
    var t = (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    return t === '-0' ? '0' : t;
  }

  return { FIJAS: FIJAS, PLANTILLAS: PLANTILLAS, definir: definir, convertir: convertir, buscar: buscar, PIE_EEUU: PIE_EEUU };
});
