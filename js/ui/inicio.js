/*
 * TopoTerreno · inicio, menú y botones del croquis
 * Va al final: conecta los botones de la pantalla de inicio, el menú (posición, unidades, novedades, acerca de)
 * y los botones de arriba del croquis. Si la dirección trae un terreno después del # (el QR), lo abre.
 */
(function () {
  'use strict';
  var $ = TT.$, COGO = window.COGO, DATOS = window.DATOS;

  // ---------- inicio ----------
  TT.$$('[data-ir]').forEach(function (b) { b.addEventListener('click', function () { TT.ir(b.dataset.ir); }); });
  $('#abrir-regla').onclick = function () { Regla.abrir(); };
  $('#abrir-menu').onclick = function () { $('#menu').showModal(); };
  $('#mapa-gps').onclick = ventanaPosicion;
  TT.ventanaPosicion = ventanaPosicion;   // el botón del GPS vive en Fotos con datos

  function actualizarChips() {
    $('#mapa-gps span').textContent = TT.pos.textoPrecision();
    var f = $('#ft-gps span'); if (f) f.textContent = TT.pos.nombreFuente() + ' · ' + TT.pos.textoPrecision();
  }
  document.addEventListener('tt:posicion', actualizarChips);
  document.addEventListener('tt:fuente', actualizarChips);
  actualizarChips();

  // La primera vez: para qué se usan la ubicación y la cámara, y un botón para permitirlos (como cualquier app)
  setTimeout(Permisos.bienvenida, 600);
  // El GPS se enciende al entrar a una función que lo usa (croquis o fotos); Exportar y la cámara no lo necesitan
  document.addEventListener('tt:pantalla', function (ev) { if (ev.detail === 'mapa' || ev.detail === 'fotos') TT.pos.iniciar(); });

  // ---------- croquis: botones de arriba y del lado ----------
  $('#mapa-atras').onclick = function () { TT.volver(); };
  $('#mapa-fondo').onclick = function () {
    var a = TT.ajustes();
    TT.cambiarAjustes({ fondo: a.fondo === 'oscuro' ? 'claro' : 'oscuro' });
  };
  $('#mapa-yo').onclick = function () { TT.croquis.centrarYo(); };
  $('#mapa-todo').onclick = function () { if (!TT.croquis.encuadrar()) TT.croquis.centrarYo(); };

  // ---------- menú ----------
  $('#menu').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-menu]'); if (!b) return;
    $('#menu').close();
    ({ abrir: function () { TT.ir('terreno'); }, fotos: function () { TT.ir('fotos'); }, posicion: ventanaPosicion, ajustes: ventanaAjustes, novedades: ventanaNovedades, acerca: ventanaAcerca })[b.dataset.menu]();
  });

  function ventanaPosicion() {
    var f = TT.pos.fuente;
    var c = TT.ventana(TT.cabecera('Posición') +
      '<p class="discreto">Ahora: <b translate="no">' + TT.esc(TT.pos.nombreFuente() + ' · ' + TT.pos.textoPrecision()) + '</b></p>' +
      (TT.pos.error ? '<div class="aviso error">' + TT.esc(TT.pos.error) + '</div>' : '') +
      '<div class="menu-lista">' +
      '<button data-f="telefono"><svg class="ico"><use href="#i-sat"/></svg><span><b>GPS del teléfono</b><br><small class="discreto">Error de 3 a 5 m. Internet no lo hace más exacto.</small></span></button>' +
      '<button data-f="rtk"><svg class="ico"><use href="#i-sat"/></svg><span><b>Receptor RTK</b><br><small class="discreto">Precisión de centímetros, con tu receptor por Bluetooth.</small></span></button>' +
      (TT.prueba ? '<button data-f="prueba"><svg class="ico"><use href="#i-centrar"/></svg><span><b>GPS de prueba</b><br><small class="discreto">Solo para probar en la PC.</small></span></button>' : '') +
      '</div>');
    c.querySelectorAll('[data-f]').forEach(function (b) {
      if (b.dataset.f === f) b.style.background = 'var(--hot-soft)';
      b.onclick = function () {
        if (b.dataset.f === 'rtk') { TT.cerrarVentana(); if (window.RTK) window.RTK.conectar(); else TT.aviso('El receptor RTK todavía no está listo.'); return; }
        TT.pos.cambiarFuente(b.dataset.f); TT.cerrarVentana();
      };
    });
  }

  function ventanaAjustes() {
    var a = TT.ajustes(), U = COGO.unidades, local = a.unidadLocal || {};
    var c = TT.ventana(TT.cabecera('Unidades y ajustes') +
      '<p class="discreto">Las superficies salen siempre en m² y hectáreas. Puedes agregar otra unidad:</p>' +
      '<label class="campo">Otra unidad internacional<select id="aj-extra"><option value="">Ninguna</option>' +
      U.FIJAS.filter(function (u) { return u.id !== 'm2' && u.id !== 'ha'; }).map(function (u) {
        return '<option value="' + u.id + '"' + (a.unidadExtra === u.id ? ' selected' : '') + '>' + TT.esc(u.nombre) + '</option>';
      }).join('') + '</select></label>' +
      '<h3 style="margin-top:16px;font-size:16px">Tu unidad local</h3>' +
      '<p class="discreto">Manzana, tarea, cuerda, fanega… miden distinto en cada lugar. Escribe cuánto mide la tuya.</p>' +
      '<label class="campo">Nombre<input id="aj-nombre" list="aj-plantillas" value="' + TT.esc(local.nombre || '') + '" placeholder="manzana"></label>' +
      '<datalist id="aj-plantillas">' + U.PLANTILLAS.map(function (p) { return '<option value="' + TT.esc(p.nombre) + '">'; }).join('') + '</datalist>' +
      '<div class="pestanas" role="tablist"><button id="aj-por-m2" aria-selected="' + (local.vara == null) + '">En m²</button><button id="aj-por-vara" aria-selected="' + (local.vara != null) + '">En varas</button></div>' +
      '<div id="aj-m2"><label class="campo">1 unidad = ¿cuántos m²?<input id="aj-valor" inputmode="decimal" value="' + TT.esc(local.m2 == null ? '' : local.m2) + '"></label></div>' +
      '<div id="aj-varas" class="rejilla"><label class="campo">Varas² en 1 unidad<input id="aj-varas2" inputmode="decimal" value="' + TT.esc(local.varas2 == null ? '' : local.varas2) + '"></label>' +
      '<label class="campo">Tu vara mide (m)<input id="aj-vara" inputmode="decimal" value="' + TT.esc(local.vara == null ? '' : local.vara) + '"></label></div>' +
      '<div id="aj-def" class="discreto" style="margin-top:6px"></div>' +
      '<div class="fila" style="margin-top:12px"><button class="btn principal crece" id="aj-guardar">Guardar</button><button class="btn" id="aj-quitar">Quitar unidad local</button></div>' +
      '<h3 style="margin-top:18px;font-size:16px">Brújula</h3>' +
      '<label class="campo">Declinación magnética de tu zona (grados, Este positivo; opcional)<input id="aj-decl" inputmode="decimal" value="' + (Number.isFinite(a.declinacion) ? a.declinacion : '') + '" placeholder="Sin declinación la flecha puede desviarse unos grados"></label>');
    var porVara = local.vara != null;
    function modo(v) { porVara = v; c.querySelector('#aj-m2').hidden = v; c.querySelector('#aj-varas').hidden = !v;
      c.querySelector('#aj-por-m2').setAttribute('aria-selected', !v); c.querySelector('#aj-por-vara').setAttribute('aria-selected', v); vista(); }
    function datos() {
      var d = { nombre: c.querySelector('#aj-nombre').value };
      if (porVara) { d.varas2 = c.querySelector('#aj-varas2').value; d.vara = c.querySelector('#aj-vara').value; }
      else d.m2 = c.querySelector('#aj-valor').value;
      return d;
    }
    function vista() {
      var el = c.querySelector('#aj-def');
      try { el.textContent = U.definir(datos()).definicion; el.style.color = ''; } catch (e) { el.textContent = c.querySelector('#aj-nombre').value ? e.message : ''; }
    }
    c.querySelector('#aj-nombre').addEventListener('input', function () {
      var p = U.PLANTILLAS.filter(function (x) { return x.nombre === this.value.trim().toLowerCase(); }, this)[0];
      if (p && p.varas2 && !c.querySelector('#aj-varas2').value) { c.querySelector('#aj-varas2').value = p.varas2; modo(true); }
      vista();
    });
    ['#aj-valor', '#aj-varas2', '#aj-vara'].forEach(function (s) { c.querySelector(s).addEventListener('input', vista); });
    c.querySelector('#aj-por-m2').onclick = function () { modo(false); };
    c.querySelector('#aj-por-vara').onclick = function () { modo(true); };
    modo(porVara);
    c.querySelector('#aj-extra').onchange = function () { TT.cambiarAjustes({ unidadExtra: this.value || null }); };
    c.querySelector('#aj-decl').onchange = function () {
      var v = parseFloat(String(this.value).replace(',', '.'));
      TT.cambiarAjustes({ declinacion: Number.isFinite(v) && Math.abs(v) <= 90 ? v : null });
    };
    c.querySelector('#aj-guardar').onclick = function () {
      try { var d = datos(); U.definir(d); TT.cambiarAjustes({ unidadLocal: d }); TT.cerrarVentana(); TT.aviso('Unidad guardada.'); }
      catch (e) { TT.aviso(e.message, 5000); }
    };
    c.querySelector('#aj-quitar').onclick = function () { TT.cambiarAjustes({ unidadLocal: null }); TT.cerrarVentana(); };
  }

  function ventanaNovedades() {
    TT.ventana(TT.cabecera('Novedades') + DATOS.novedades.LISTA.map(function (v) {
      return '<h3 style="font-size:16px;margin-top:10px">' + v.version + ' <span class="discreto">· ' + v.fecha + '</span></h3><ul>' +
        v.cambios.map(function (c) { return '<li>' + TT.esc(c) + '</li>'; }).join('') + '</ul>';
    }).join(''));
  }

  function ventanaAcerca() {
    TT.ventana(TT.cabecera('Acerca de') +
      '<p><b>TopoTerreno</b> <span class="discreto">versión ' + DATOS.novedades.VERSION + '</span></p>' +
      '<p>Tu terreno en tu teléfono: el plano que te entregó tu topógrafo, las mojoneras, medir, dividir y fotos con datos.</p>' +
      '<p class="discreto">Funciona sin internet. Tu ubicación, tus terrenos y tus fotos se quedan en tu teléfono.</p>' +
      '<p class="discreto">Las mediciones son aproximadas y no son un plano oficial. Para un plano legal, contrata a un topógrafo.</p>' +
      '<p class="discreto"><span class="triangulo">▲</span> Hecha por Zavala Topografía · zavalatopografia.com.mx</p>' +
      '<p class="discreto">Tipos de letra IBM Plex y Barlow (licencia SIL Open Font License).</p>');
  }

  // ---------- un terreno en la dirección (QR) ----------
  window.addEventListener('load', function () {
    if (/^#TT\d/i.test(location.hash) && window.MiTerreno) window.MiTerreno.abrirEnlace(location.href);
  });
  window.addEventListener('hashchange', function () {
    if (/^#TT\d/i.test(location.hash) && window.MiTerreno) window.MiTerreno.abrirEnlace(location.href);
  });

  // Guardar la app en el teléfono para usarla sin señal (sw.js). La app abre de la copia guardada; si hay versión
  // nueva, el navegador la baja mientras tanto y aquí se pone: en el inicio sin nada abierto, o al volver al inicio.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    var habia = !!navigator.serviceWorker.controller, nueva = false, revisada = Date.now();
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      // la app se queda abierta días: al regresar a ella, revisar si hay versión nueva (a lo más cada hora)
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && Date.now() - revisada > 3600000) { revisada = Date.now(); reg.update().catch(function () {}); }
      });
    }).catch(function () {});
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!habia) { habia = true; return; }   // la primera vez que se guarda no cambia nada
      nueva = true; ponerVersionNueva();
    });
    document.addEventListener('tt:pantalla', function (ev) { if (ev.detail === 'inicio') setTimeout(ponerVersionNueva, 300); });
    try {
      var ant = sessionStorage.getItem('topoterreno-actualizada');
      if (ant) { sessionStorage.removeItem('topoterreno-actualizada'); if (ant !== DATOS.novedades.VERSION) TT.avisoArriba('Se actualizó a la versión ' + DATOS.novedades.VERSION + '. Lo nuevo está en Menú → Novedades.', 6000); }
    } catch (e) { /* sin sessionStorage: solo no sale el aviso */ }
  }
  function ponerVersionNueva() {
    if (!nueva || TT.pantalla !== 'inicio' || document.querySelector('dialog[open], .regla, .regla-pantalla, .lejos, .escaner')) return;
    try { sessionStorage.setItem('topoterreno-actualizada', DATOS.novedades.VERSION); } catch (e) { /* sin sessionStorage */ }
    location.reload();
  }
})();
