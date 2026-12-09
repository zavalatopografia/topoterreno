/*
 * TopoTerreno · Pro (pago único)
 * ÚNICO lugar del código que dice si el Pro está activo: Pro.activo().
 *  - En Android lo dirá la compra de Google Play (producto no consumible), por el puente window.TopoAndroid.proActivo().
 *    Eso se conecta al final, en la etapa de Android.
 *  - En la web no hay compra. En el modo de prueba (?prueba en la dirección) se puede activar un Pro de prueba
 *    desde el menú, solo para probar en la PC.
 *  - Clave de dueño (para los dueños de la app y quien la reciba de ellos): se abre una vez la dirección de la app con
 *    #clave=XXXX-XXXX-XXXX (o se escribe en "TopoTerreno Pro → Tengo una clave") y ese teléfono queda con el Pro.
 *    En el código solo está la huella SHA-256 de la clave, no la clave.
 * Pro.pedir('nombre de la función') regresa true si está activo; si no, explica en una línea qué da el Pro.
 */
(function () {
  'use strict';
  var CLAVE_PRUEBA = 'topoterreno-pro-prueba', CLAVE_DUENO = 'topoterreno-pro-clave';
  var HUELLAS = ['259eec1e5c0d4a7c438fe6f2ac1f873a9af7babd59a3f5ef73a4642ea6f58e99'];
  var porClave = false;

  function activo() {
    if (porClave) return true;
    try { if (window.TopoAndroid && typeof window.TopoAndroid.proActivo === 'function') return !!window.TopoAndroid.proActivo(); } catch (e) { /* sin puente */ }
    return TT.prueba && TT.leer(CLAVE_PRUEBA, false) === true;
  }

  // ---------- clave de dueño ----------
  function limpiar(k) { return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(.{4})(.{4})(.{4})$/, '$1-$2-$3'); }
  function huella(k) {
    if (!window.crypto || !crypto.subtle) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode('topoterreno:' + k)).then(function (b) {
      return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    });
  }
  /** Revisa una clave; si es buena, la guarda en este teléfono y activa el Pro. */
  function usarClave(k) {
    k = limpiar(k);
    return huella(k).then(function (h) {
      if (HUELLAS.indexOf(h) < 0) return false;
      TT.guardar(CLAVE_DUENO, k); porClave = true;
      document.dispatchEvent(new CustomEvent('tt:pro', { detail: true }));
      return true;
    });
  }
  // al abrir: la clave guardada, o la que trae la dirección (#clave=…; después del # no llega a ningún servidor)
  (function () {
    var m = /[#&]clave=([A-Za-z0-9-]+)/.exec(location.hash);
    if (m) {
      history.replaceState(history.state, '', location.pathname + location.search);
      usarClave(m[1]).then(function (si) { TT.aviso(si ? 'Listo: TopoTerreno Pro activado en este teléfono.' : 'Esa clave no es válida.', 5000); });
    } else if (TT.leer(CLAVE_DUENO, '')) usarClave(TT.leer(CLAVE_DUENO, ''));
  })();
  function ventanaClave() {
    var c = TT.ventana(TT.cabecera('Tengo una clave') +
      '<label class="campo">Clave<input id="pro-clave" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX"></label>' +
      '<div class="acciones"><button class="btn principal ancho" id="pro-usar">Activar</button></div>');
    c.querySelector('#pro-usar').onclick = function () {
      usarClave(c.querySelector('#pro-clave').value).then(function (si) {
        if (si) { TT.cerrarVentana(); TT.aviso('Listo: TopoTerreno Pro activado en este teléfono.'); } else TT.aviso('Esa clave no es válida.');
      });
    };
  }

  var QUE_DA = [
    'Guardar varios terrenos',
    'Lista de mojoneras: encontrada, destruida o no encontrada',
    'Conectar un receptor RTK (precisión de centímetros)',
    'Exportar a DXF y KML',
    'Reportes en PDF con tu logo y los datos de tu empresa',
    'Medir con la cámara sin límite y con calibración fina (15 s)'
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
      (TT.prueba ? '<button class="btn ancho" id="pro-cambiar">' + (activo() ? 'Quitar' : 'Activar') + ' Pro de prueba (solo en la PC)</button>' : '') +
      (activo() ? '' : '<p style="margin-top:12px"><button class="btn ancho" id="pro-tengo">Tengo una clave</button></p>'));
    var t = c.querySelector('#pro-tengo'); if (t) t.onclick = ventanaClave;
    var b = c.querySelector('#pro-cambiar');
    if (b) b.onclick = function () { cambiar(!activo()); TT.cerrarVentana(); TT.aviso(activo() ? 'Pro de prueba activado.' : 'Pro de prueba quitado.'); };
  }

  /** Etiqueta discreta "Pro" para botones de funciones Pro (solo si no está activo). */
  function etiqueta() { return activo() ? '' : ' <span class="pro">Pro</span>'; }

  window.Pro = { activo: activo, pedir: pedir, mostrar: mostrar, etiqueta: etiqueta, QUE_DA: QUE_DA };
})();
