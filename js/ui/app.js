/*
 * TopoTerreno · base de la interfaz (window.TT)
 * Pantallas, ventanas, avisos, guardado en el teléfono, formato de números y ajustes.
 * Todo lo que se guarda se queda en el teléfono (localStorage / IndexedDB): nada se manda a ningún servidor.
 *
 * Pantallas: 'inicio' (botones grandes), 'mapa' (croquis a pantalla completa con una hoja abajo, para Mi terreno,
 * Medir y Dividir) y 'fotos'. Cada función del croquis es un "modo" (TT.modo(id, {titulo, entrar, salir})).
 * El botón Atrás del teléfono regresa al inicio (history.pushState).
 */
(function () {
  'use strict';
  var COGO = window.COGO;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---------- guardado (con try: en modo privado puede fallar) ----------
  function leer(clave, porOmision) {
    try { var v = localStorage.getItem(clave); return v == null ? porOmision : JSON.parse(v); } catch (e) { return porOmision; }
  }
  function guardar(clave, valor) {
    try { localStorage.setItem(clave, JSON.stringify(valor)); return true; } catch (e) { aviso('No se pudo guardar en el teléfono: puede estar lleno.'); return false; }
  }

  // ---------- avisos ----------
  var toastTimer = null;
  function aviso(texto, ms) {
    var t = $('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = texto; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }

  /**
   * Aviso chico arriba, como una notificación del teléfono: no pide nada, no tapa los botones y se va solo
   * (o al tocarlo). Para decir lo que la app hizo sola, por ejemplo por qué formatos pasó un archivo.
   */
  var arribaTimer;
  function avisoArriba(texto, ms) {
    var t = $('.aviso-arriba');
    if (!t) {
      t = document.createElement('div'); t.className = 'aviso-arriba'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
      t.onclick = function () { t.classList.remove('visible'); };
      document.body.appendChild(t);
    }
    t.textContent = texto;
    void t.offsetWidth;   // para que la animación vuelva a empezar
    t.classList.add('visible');
    clearTimeout(arribaTimer);
    arribaTimer = setTimeout(function () { t.classList.remove('visible'); }, ms || 4000);
  }

  // ---------- ventanas ----------
  var alCerrarVentana = null;
  function ventana(html, alCerrar) {
    var d = $('#ventana'), c = $('#ventana-caja');
    c.innerHTML = html;
    alCerrarVentana = alCerrar || null;
    if (!d.open) d.showModal();
    var primero = c.querySelector('input,select,textarea');
    if (primero && !('ontouchstart' in window)) primero.focus();
    return c;
  }
  // alCerrar se llama al cerrar la ventana, una sola vez. No se espera al aviso 'close' del navegador: llega tarde y,
  // si en ese momento ya se abrió otra ventana, Chrome a veces no lo manda.
  function alCerrar() { if (alCerrarVentana) { var f = alCerrarVentana; alCerrarVentana = null; f(); } }
  function cerrarVentana() { var d = $('#ventana'); if (d.open) d.close(); alCerrar(); }
  document.addEventListener('DOMContentLoaded', function () {
    $$('dialog').forEach(function (d) {
      d.addEventListener('click', function (ev) {
        if (ev.target === d || ev.target.closest('[data-cerrar]')) { d.close(); if (d.id === 'ventana') alCerrar(); }
      });
      // con la tecla Esc o el botón Atrás del teléfono
      d.addEventListener('close', function () { if (d.id === 'ventana' && !d.open) alCerrar(); });
    });
  });
  function cabecera(titulo) {
    return '<div class="caja-cab"><h2>' + esc(titulo) + '</h2><button class="icono-btn" data-cerrar aria-label="Cerrar"><svg class="ico"><use href="#i-x"/></svg></button></div>';
  }

  // ---------- pantallas y modos ----------
  var modos = {}, modoActual = null, pantallaActual = 'inicio';
  function modo(id, def) { modos[id] = def; }
  function mostrar(p) {
    ['inicio', 'mapa', 'fotos', 'exportar'].forEach(function (n) { $('#p-' + n).hidden = n !== p; });
    pantallaActual = p;
    document.dispatchEvent(new CustomEvent('tt:pantalla', { detail: p }));
  }
  function salirModo() {
    if (modoActual && modos[modoActual] && modos[modoActual].salir) modos[modoActual].salir();
    modoActual = null;
  }
  /** Abre una función. id = 'terreno' | 'medir' | 'dividir' | 'fotos'. */
  function ir(id, opciones, sinHistoria) {
    salirModo();
    if (id === 'inicio') { mostrar('inicio'); return; }
    var def = modos[id];
    if (!def) { aviso('Esta función todavía no está lista.'); return; }
    if (!sinHistoria) history.pushState({ tt: id }, '', location.pathname + location.search);
    modoActual = id;
    mostrar(def.pantalla || 'mapa');
    if (def.titulo) $('#mapa-titulo').textContent = def.titulo;
    var c = $('#hoja-contenido'); if (c) c.innerHTML = '';   // que nunca se quede la hoja de otra función
    try { def.entrar(opciones || {}); }
    catch (e) {
      if (window.console) console.error(e);
      salirModo(); mostrar('inicio');
      aviso('No se pudo abrir: ' + (e && e.message || 'error'), 6000);
    }
  }
  function volver() { if (history.state && history.state.tt) history.back(); else ir('inicio'); }
  window.addEventListener('popstate', function () {
    var d = $('#ventana'); if (d && d.open) d.close();
    if (modoActual && modos[modoActual] && modos[modoActual].alVolver && modos[modoActual].alVolver() === false) {
      history.pushState({ tt: modoActual }, '', location.pathname + location.search); return;
    }
    ir('inicio', null, true);
  });

  /** Pone el contenido de la hoja de abajo del croquis. */
  function hoja(html) {
    var c = $('#hoja-contenido');
    c.innerHTML = html;
    if (window.TT.croquis) {
      window.TT.croquis.ajustarMargen();
      c.querySelectorAll('details').forEach(function (d) { d.addEventListener('toggle', function () { window.TT.croquis.ajustarMargen(); }); });
    }
    return c;
  }

  // ---------- números ----------
  // Sin notación científica. dec = decimales.
  function num(v, dec) {
    if (!Number.isFinite(v)) return '—';
    var t = v.toFixed(dec == null ? 2 : dec);
    return t === '-0' || /^-0\.0*$/.test(t) ? t.replace('-', '') : t;
  }
  // Con separador de miles (coma) para superficies, como se escribe en México.
  function miles(v, dec) {
    if (!Number.isFinite(v)) return '—';
    var t = num(v, dec), p = t.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  }
  function metros(v) { return num(v, v < 10 ? 2 : v < 1000 ? 2 : 1) + ' m'; }
  function decimalesArea(v) { return v >= 1000 ? 1 : v >= 10 ? 2 : 3; }
  /** Superficie en m² con sus equivalencias: {m2, ha, local: {texto, definicion}|null}. */
  function superficie(m2) {
    var aj = ajustes();
    var r = { m2: miles(m2, decimalesArea(m2)) + ' m²', ha: num(m2 / 10000, 4) + ' ha', local: null, extra: null };
    if (aj.unidadLocal) {
      try {
        var u = COGO.unidades.definir(aj.unidadLocal);
        r.local = { texto: num(COGO.unidades.convertir(m2, u), 4) + ' ' + u.corto, definicion: u.definicion };
      } catch (e) { /* unidad mal definida: no se muestra */ }
    }
    if (aj.unidadExtra && aj.unidadExtra !== 'm2' && aj.unidadExtra !== 'ha') {
      var f = COGO.unidades.buscar(aj.unidadExtra);
      if (f) r.extra = { texto: num(COGO.unidades.convertir(m2, f), 4) + ' ' + f.corto, definicion: f.definicion };
    }
    return r;
  }
  function htmlSuperficie(m2, aprox) {
    var s = superficie(m2), pre = aprox ? '≈ ' : '';
    return '<b class="num">' + pre + s.m2 + '</b><small class="num">' + s.ha + '</small>' +
      (s.extra ? '<small class="num" title="' + esc(s.extra.definicion) + '">' + esc(s.extra.texto) + '</small>' : '') +
      (s.local ? '<small class="num" title="' + esc(s.local.definicion) + '">' + esc(s.local.texto) + '</small>' : '');
  }

  // ---------- ajustes ----------
  var CLAVE_AJUSTES = 'topoterreno-ajustes';
  // El croquis los pide en cada dibujo (60 veces por segundo al moverlo): se leen del teléfono una vez y se recuerdan.
  var ajustesMem = null;
  function ajustes() {
    if (!ajustesMem) ajustesMem = Object.assign({ fondo: 'claro', unidadLocal: null, unidadExtra: null, declinacion: null }, leer(CLAVE_AJUSTES, {}));
    return Object.assign({}, ajustesMem);
  }
  function cambiarAjustes(cambios) { var a = Object.assign(ajustes(), cambios); guardar(CLAVE_AJUSTES, a); ajustesMem = Object.assign({}, a); document.dispatchEvent(new CustomEvent('tt:ajustes', { detail: a })); return a; }
  // si se cambian en otra pestaña con la app abierta
  window.addEventListener('storage', function (ev) { if (ev.key === CLAVE_AJUSTES || ev.key == null) ajustesMem = null; });

  // ---------- compartir o guardar un archivo ----------
  // En Android lo hará el puente (TopoAndroid.compartir); en el teléfono, el menú de compartir del sistema
  // (WhatsApp, correo…); en la PC, se descarga.
  function compartirArchivo(nombre, contenido, tipo) {
    var blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || 'text/plain' });
    try {
      if (window.TopoAndroid && window.TopoAndroid.compartir) {
        var lector = new FileReader();
        lector.onload = function () { window.TopoAndroid.compartir(nombre, String(lector.result).split(',')[1], blob.type); };
        lector.readAsDataURL(blob); return;
      }
    } catch (e) { /* sigue con el navegador */ }
    var archivo = typeof File === 'function' ? new File([blob], nombre, { type: blob.type }) : null;
    if (archivo && navigator.canShare && navigator.canShare({ files: [archivo] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ files: [archivo], title: nombre }).catch(function () {});
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nombre;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function nombreArchivo(base, ext) {
    var limpio = String(base || 'terreno').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'terreno';
    var d = new Date(), f = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return limpio + '-' + f + '.' + ext;
  }
  function fechaHora(t) {
    var d = new Date(t || Date.now());
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() + ' · ' +
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // ---------- pantalla encendida ----------
  // Mientras se mide caminando o se va a una mojonera, la pantalla no se apaga (como las apps de medir con GPS): con la
  // pantalla apagada el navegador deja de dar la ubicación y se perderían puntos. Se pide por motivo y se suelta cuando
  // ningún motivo la necesita. Al salir de la app el teléfono la suelta solo; al volver se pide otra vez.
  var motivosEncendida = {}, candado = null;
  function pantallaEncendida(motivo, si) {
    if (si) motivosEncendida[motivo] = true; else delete motivosEncendida[motivo];
    revisarCandado();
  }
  function revisarCandado() {
    var hace = Object.keys(motivosEncendida).length > 0;
    if (hace && !candado && document.visibilityState === 'visible' && navigator.wakeLock) {
      candado = 'pidiendo';
      navigator.wakeLock.request('screen').then(function (c) {
        candado = c;
        c.addEventListener('release', function () { if (candado === c) candado = null; });
        if (!Object.keys(motivosEncendida).length) revisarCandado();
      }, function () { candado = null; });
    } else if (!hace && candado && candado !== 'pidiendo') {
      var c = candado; candado = null; c.release().catch(function () {});
    }
  }
  document.addEventListener('visibilitychange', revisarCandado);

  // Modo de prueba (solo para probar en la PC): GPS simulado. Se activa con ?prueba en la dirección.
  var prueba = /[?&]prueba\b/.test(location.search);

  // Aviso de todas las mediciones de la app
  var AVISO_APROX = 'Aproximado, no es un plano oficial. Para un plano legal, contrata a un topógrafo.';

  window.TT = {
    $: $, $$: $$, esc: esc, leer: leer, guardar: guardar, aviso: aviso, avisoArriba: avisoArriba, ventana: ventana, cerrarVentana: cerrarVentana,
    pantallaEncendida: pantallaEncendida,
    cabecera: cabecera, modo: modo, ir: ir, volver: volver, hoja: hoja, num: num, miles: miles, metros: metros,
    superficie: superficie, htmlSuperficie: htmlSuperficie, ajustes: ajustes, cambiarAjustes: cambiarAjustes,
    prueba: prueba, AVISO_APROX: AVISO_APROX, compartirArchivo: compartirArchivo, nombreArchivo: nombreArchivo, fechaHora: fechaHora,
    get modoActual() { return modoActual; }, get pantalla() { return pantallaActual; }
  };
})();
