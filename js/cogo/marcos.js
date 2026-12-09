/*
 * COGO · Marcos de referencia (datum)
 * El GPS del teléfono da posiciones en WGS84, que hoy coincide con ITRF a pocos centímetros. Un plano hecho en otro
 * marco queda movido respecto a lo que dice el GPS: unos centímetros o metros si el marco es moderno (ITRF, SIRGAS,
 * NAD83, ETRS89, GDA), y hasta cientos de metros si es antiguo (NAD27, PSAD56, ED50…) o local.
 * Aquí solo se reconoce el marco y se dice si se puede comparar con el GPS; no se transforma entre marcos.
 * Nunca se supone un marco: si el plano no lo dice, la app lo pide.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.marcos = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // tipo: 'gps' = igual que el GPS (cm); 'moderno' = geocéntrico, difiere del GPS centímetros a ~2 m según la placa y
  // la época; 'antiguo' = no geocéntrico (cientos de metros); 'local' = coordenadas de obra sin georreferencia.
  // dif = cuánto puede diferir del GPS, como texto para la persona. Las claves van sin espacios ni signos.
  var LISTA = [
    { id: 'WGS84', nombre: 'WGS84', tipo: 'gps', dif: 'unos centímetros' },
    { id: 'ITRF2020', nombre: 'ITRF2020', tipo: 'gps', dif: 'unos centímetros' },
    { id: 'ITRF2014', nombre: 'ITRF2014', tipo: 'gps', dif: 'unos centímetros' },
    { id: 'ITRF2008', nombre: 'ITRF2008', tipo: 'moderno', dif: 'centímetros a decímetros (según la época del levantamiento)' },
    { id: 'ITRF2005', nombre: 'ITRF2005', tipo: 'moderno', dif: 'centímetros a decímetros (según la época del levantamiento)' },
    { id: 'ITRF2000', nombre: 'ITRF2000', tipo: 'moderno', dif: 'centímetros a decímetros (según la época del levantamiento)' },
    { id: 'ITRF92', nombre: 'ITRF92', tipo: 'moderno', dif: 'decímetros (según la época del levantamiento)' },
    { id: 'SIRGAS', nombre: 'SIRGAS', tipo: 'moderno', dif: 'centímetros a decímetros (según la época del levantamiento)' },
    { id: 'SIRGAS2000', nombre: 'SIRGAS 2000', tipo: 'moderno', dif: 'centímetros a decímetros (según la época del levantamiento)' },
    { id: 'NAD83', nombre: 'NAD83', tipo: 'moderno', dif: 'alrededor de 1 a 2 m' },
    { id: 'ETRS89', nombre: 'ETRS89', tipo: 'moderno', dif: 'alrededor de 1 m' },
    { id: 'GDA2020', nombre: 'GDA2020', tipo: 'moderno', dif: 'unos centímetros' },
    { id: 'GDA94', nombre: 'GDA94', tipo: 'moderno', dif: 'alrededor de 1.8 m' },
    { id: 'NZGD2000', nombre: 'NZGD2000', tipo: 'moderno', dif: 'alrededor de 1 m' },
    { id: 'NAD27', nombre: 'NAD27', tipo: 'antiguo', dif: 'decenas a cientos de metros' },
    { id: 'PSAD56', nombre: 'PSAD56', tipo: 'antiguo', dif: 'cientos de metros' },
    { id: 'ED50', nombre: 'ED50', tipo: 'antiguo', dif: 'cientos de metros' },
    { id: 'BOGOTA', nombre: 'Bogotá', tipo: 'antiguo', dif: 'cientos de metros' },
    { id: 'CAMPOINCHAUSPE', nombre: 'Campo Inchauspe', tipo: 'antiguo', dif: 'cientos de metros' },
    { id: 'LOCAL', nombre: 'Coordenadas locales (de obra)', tipo: 'local', dif: 'no tienen relación con el GPS' }
  ];
  var ALIAS = { 'ITRF08': 'ITRF2008', 'ITRF14': 'ITRF2014', 'ITRF20': 'ITRF2020', 'ITRF05': 'ITRF2005', 'ITRF00': 'ITRF2000',
    'SIRGASCON': 'SIRGAS', 'SIRGASROU98': 'SIRGAS', 'WGS1984': 'WGS84', 'NAD1983': 'NAD83', 'NAD1927': 'NAD27',
    'NAD832011': 'NAD83', 'NAD83CSRS': 'NAD83', 'NAD83HARN': 'NAD83', 'NAD83NSRS2007': 'NAD83',
    'MAGNASIRGAS': 'SIRGAS', 'POSGAR2007': 'SIRGAS', 'POSGAR98': 'SIRGAS', 'SIRGASCHILE': 'SIRGAS', 'REGVEN': 'SIRGAS',
    'ARBITRARIO': 'LOCAL', 'LOCALES': 'LOCAL', 'OBRA': 'LOCAL', 'BOGOTA1975': 'BOGOTA', 'EUROPEAN1950': 'ED50' };

  function clave(texto) {
    return String(texto == null ? '' : texto).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');
  }

  /**
   * Reconoce el marco escrito como sea ("ITRF 2008", "itrf08", "SIRGAS-CON", "NAD83(2011)", "WGS 84").
   * @returns {{id, nombre, tipo, dif}|null} null si falta o no se reconoce (entonces se pide).
   */
  function leer(texto) {
    var k = clave(texto);
    if (!k) return null;
    if (/^ITRF\d{4}$/.test(k) || /^ITRF\d{2}$/.test(k)) k = ALIAS[k] || k;
    k = ALIAS[k] || k;
    if (/^SIRGAS/.test(k) && k !== 'SIRGAS2000') k = 'SIRGAS';
    if (/^NAD83/.test(k)) k = 'NAD83';
    for (var i = 0; i < LISTA.length; i++) if (LISTA[i].id === k) return LISTA[i];
    return null;
  }

  /**
   * ¿Se puede comparar un plano en este marco con la posición del GPS?
   * @param {object} marco  lo que regresa leer()
   * @param {'telefono'|'rtk'} fuente  GPS del teléfono (3–5 m) o receptor RTK (cm)
   * @param {object} [marcoRtk]  marco de las correcciones RTK
   * @returns {{ok: boolean, aviso: string}}
   */
  function compararConGps(marco, fuente, marcoRtk) {
    if (!marco) return { ok: false, aviso: 'Falta el marco de referencia del plano: sin él no se sabe dónde queda el terreno respecto al GPS.' };
    if (marco.tipo === 'local') return { ok: false, aviso: 'El plano está en coordenadas locales. Para ubicarlo con el GPS, párate en dos mojoneras y usa "Estoy aquí" para ajustarlo.' };
    if (marco.tipo === 'antiguo') return { ok: false, aviso: 'El plano está en ' + marco.nombre + ': respecto al GPS queda movido ' + marco.dif + '. Para ubicarlo, párate en dos mojoneras y usa "Estoy aquí" para ajustarlo.' };
    if (fuente === 'rtk') {
      if (!marcoRtk) return { ok: true, aviso: 'Revisa que tus correcciones RTK estén en ' + marco.nombre + ', o la posición puede diferir ' + marco.dif + '.' };
      if (marcoRtk.id !== marco.id) return { ok: true, aviso: 'Tus correcciones están en ' + marcoRtk.nombre + ' y el plano en ' + marco.nombre + ': pueden diferir ' + marco.dif + '. Comprueba en una mojonera con "Estoy aquí".' };
      return { ok: true, aviso: '' };
    }
    return { ok: true, aviso: marco.tipo === 'gps' ? '' : 'El plano está en ' + marco.nombre + '. Respecto al GPS puede diferir ' + marco.dif + ': menos que el error del GPS del teléfono.' };
  }

  return { LISTA: LISTA, leer: leer, compararConGps: compararConGps };
});
