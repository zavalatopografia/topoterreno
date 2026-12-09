/*
 * Datos · Versión y novedades de TopoTerreno (mayor.menor.parche).
 * parche = arreglos; menor = algo nuevo; mayor = algo deja de servir. Cada entrada dice directo qué se hizo.
 * sw.js usa el mismo número en su CACHE ('topoterreno-1.0.0'); la prueba lo revisa.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.DATOS = raiz.DATOS || {}; raiz.DATOS.novedades = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LISTA = [
    { version: '1.1.1', fecha: '2026-12-09', cambios: [
      'TopoTerreno Pro se puede activar con una clave (menú → TopoTerreno Pro → Tengo una clave).'
    ] },
    { version: '1.1.0', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: como una regla, pones un punto y otro y te da la distancia; si cierras la figura, la superficie. Funciona en Android con Chrome.',
      'Al abrir la app por primera vez te pide los permisos de ubicación y cámara con la ventana del teléfono, y te los vuelve a pedir si una función los necesita.'
    ] },
    { version: '1.0.0', fecha: '2026-12-09', cambios: [
      'Primera versión de TopoTerreno.',
      'Mi terreno: se abre el plano con su QR o un archivo (KML, CSV, LandXML, DXF) y dice si estás dentro, a cuántos metros está el lindero y hacia dónde queda cada mojonera.',
      'Medir: esquina por esquina con el GPS, caminando o con cinta (lados y diagonales). Superficie en m², ha y tu unidad local.',
      'Trazar: rectángulos y líneas; la flecha lleva a cada esquina para clavar la estaca.',
      'Fotos con datos: fecha, coordenada, dirección y nota en cada foto, y reporte en PDF.',
      'Receptor RTK (Pro): puntos con precisión de centímetros y "Estoy aquí" para comprobar el plano en una mojonera.'
    ] }
  ];
  return { VERSION: LISTA[0].version, LISTA: LISTA };
});
