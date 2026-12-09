/*
 * TopoTerreno · Pro (pago único)
 * ÚNICO lugar del código que dice si el Pro está activo: Pro.activo().
 *  - En Android lo dirá la compra de Google Play (producto no consumible), por el puente window.TopoAndroid.proActivo().
 *    Eso se conecta al final, en la etapa de Android.
 *  - En la web no hay compra. En el modo de prueba (?prueba en la dirección) se puede activar un Pro de prueba
 *    desde el menú, solo para probar en la PC.
 * Pro.pedir('nombre de la función') regresa true si está activo; si no, explica en una línea qué da el Pro.
 */
(function () {
  'use strict';
  var CLAVE_PRUEBA = 'topoterreno-pro-prueba';

  function activo() {
    try { if (window.TopoAndroid && typeof window.TopoAndroid.proActivo === 'function') return !!window.TopoAndroid.proActivo(); } catch (e) { /* sin puente */ }
    return TT.prueba && TT.leer(CLAVE_PRUEBA, false) === true;
  }

  var QUE_DA = [
    'Guardar varios terrenos',
    'Lista de mojoneras: encontrada, destruida o no encontrada',
    'Conectar un receptor RTK (precisión de centímetros)',
    'Exportar a DXF y KML',
    'Reportes en PDF con tu logo y los datos de tu empresa',
    'Medir con la cámara sin límite (en Android)'
  ];

  function pedir(funcion) {
    if (activo()) return true;
    var c = TT.ventana(TT.cabecera('TopoTerreno Pro') +
      '<p>' + TT.esc(funcion) + ' es parte de <b>TopoTerreno Pro</b>: un solo pago, sin suscripción.</p>' +
      '<ul class="lista">' + QUE_DA.map(function (q) { return '<li>' + TT.esc(q) + '</li>'; }).join('') + '</ul>' +
      '<p class="discreto">Lo que hace falta para trabajar sigue siendo gratis, incluido abrir el terreno que te entregó tu topógrafo.</p>' +
      (TT.prueba ? '<button class="btn ancho" id="pro-prueba">Activar Pro de prueba (solo en la PC)</button>'
        : '<p class="discreto">La compra estará en la app de Android.</p>'));
    var b = c.querySelector('#pro-prueba');
    if (b) b.onclick = function () { cambiar(true); TT.cerrarVentana(); TT.aviso('Pro de prueba activado.'); };
    return false;
  }

  function cambiar(si) {
    TT.guardar(CLAVE_PRUEBA, !!si);
    document.dispatchEvent(new CustomEvent('tt:pro', { detail: activo() }));
  }

  function mostrar() {
    var c = TT.ventana(TT.cabecera('TopoTerreno Pro') +
      (activo() ? '<p>Tienes TopoTerreno Pro. Gracias.</p>' : '<p>Un solo pago, sin suscripción. Incluye:</p>') +
      '<ul class="lista">' + QUE_DA.map(function (q) { return '<li>' + TT.esc(q) + '</li>'; }).join('') + '</ul>' +
      (TT.prueba ? '<button class="btn ancho" id="pro-cambiar">' + (activo() ? 'Quitar' : 'Activar') + ' Pro de prueba (solo en la PC)</button>' : ''));
    var b = c.querySelector('#pro-cambiar');
    if (b) b.onclick = function () { cambiar(!activo()); TT.cerrarVentana(); TT.aviso(activo() ? 'Pro de prueba activado.' : 'Pro de prueba quitado.'); };
  }

  /** Etiqueta discreta "Pro" para botones de funciones Pro (solo si no está activo). */
  function etiqueta() { return activo() ? '' : ' <span class="pro">Pro</span>'; }

  window.Pro = { activo: activo, pedir: pedir, mostrar: mostrar, etiqueta: etiqueta, QUE_DA: QUE_DA };
})();
