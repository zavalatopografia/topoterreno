/*
 * TopoTerreno · opciones que necesitan internet
 * Todo funciona sin señal. Solo unas opciones extra la necesitan (las correcciones NTRIP del RTK y, en Android, el
 * mapa satelital de fondo). Llevan el atributo data-internet: sin conexión se ven en gris y al tocarlas avisan.
 * Internet NO hace más exacto el GPS del teléfono: eso solo lo logra un receptor RTK.
 * En Android, la app vigila la red y llama a window.onInternet(true|false).
 */
(function () {
  'use strict';
  var AVISO = 'Necesitas internet para usar esta opción. Conéctate y vuelve a intentarlo.';
  var hayRed = navigator.onLine !== false;
  try { if (window.TopoAndroid && window.TopoAndroid.internet) hayRed = !!window.TopoAndroid.internet(); } catch (e) { /* lo del navegador */ }

  var css = document.createElement('style');
  css.textContent = '[data-internet].sin-internet{opacity:.45;filter:grayscale(1);cursor:not-allowed}';
  document.head.appendChild(css);

  function revisar() {
    document.querySelectorAll('[data-internet]').forEach(function (el) {
      el.classList.toggle('sin-internet', !hayRed);
      if (!hayRed) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    });
  }
  function poner(si) {
    si = !!si;
    var cambio = si !== hayRed;
    hayRed = si; revisar();
    if (cambio) document.dispatchEvent(new CustomEvent('tt:internet', { detail: si }));
  }
  function detener(ev) {
    if (hayRed) return;
    var el = ev.target && ev.target.closest && ev.target.closest('[data-internet]');
    if (!el) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (ev.type === 'click') TT.aviso(AVISO);
  }
  document.addEventListener('click', detener, true);
  document.addEventListener('change', detener, true);
  window.addEventListener('online', function () { poner(true); });
  window.addEventListener('offline', function () { poner(false); });
  window.onInternet = poner;
  new MutationObserver(function () { revisar(); }).observe(document.documentElement, { childList: true, subtree: true });
  revisar();
  window.Internet = { hay: function () { return hayRed; }, AVISO: AVISO };
})();
