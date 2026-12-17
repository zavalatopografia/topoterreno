/*
 * TopoTerreno · inicio en dos partes: "Funciones" y "Tus trabajos"
 * Como en WhatsApp (chats y estados): se toca la pestaña o se desliza el dedo de un lado al otro. El deslizar lo hace
 * el navegador (scroll-snap), así se siente igual que cualquier app del teléfono.
 * Tus trabajos: los terrenos guardados y las mediciones, en renglones compactos (caben muchos sin hacerse largo);
 * al tocar uno se abre. "Con la cámara": lo que se guardó en Medir con la cámara (js/ui/regla.js).
 */
(function () {
  'use strict';
  var T = window.COGO.terreno;
  var carril = TT.$('#carril'), tabs = TT.$$('[data-panel]'), raya = TT.$('#pestanas-raya');
  if (!carril) return;

  // ---------- pestañas y deslizar ----------
  var panel = 0;   // siempre abre en Funciones, como WhatsApp abre en Chats
  function ir(i, suave) { carril.scrollTo({ left: i * carril.clientWidth, behavior: suave === false ? 'auto' : 'smooth' }); }
  tabs.forEach(function (b, i) { b.onclick = function () { ir(i); }; });
  function marcar() {
    var w = carril.clientWidth || 1, x = carril.scrollLeft / w;   // 0 = Funciones, 1 = Tus trabajos
    raya.style.transform = 'translateX(' + (x * 100) + '%)';
    var i = Math.round(x);
    tabs.forEach(function (b, k) { b.setAttribute('aria-selected', String(k === i)); });
    panel = i;
  }
  carril.addEventListener('scroll', marcar, { passive: true });
  window.addEventListener('resize', function () { ir(panel, false); });

  // ---------- tus trabajos ----------
  var COMO = { esquinas: 'Esquina por esquina', caminando: 'Caminando', cinta: 'Con cinta' };
  function trabajos() {
    var l = [];
    TT.leer('topoterreno-terrenos', []).forEach(function (t) {
      if (!t || !t.vertices || t.vertices.length < 3) return;
      l.push({ tipo: 'terreno', id: t.id, titulo: t.nombre || 'Mi terreno', detalle: TT.miles(T.superficie(t.vertices), 1) + ' m² · ' + t.vertices.length + ' mojoneras', icono: 'pin' });
    });
    TT.leer('topoterreno-mediciones', []).forEach(function (r, i) {
      if (!r || !r.medicion) return;
      l.push({ tipo: 'medicion', i: i, titulo: TT.miles(r.superficie || 0, 1) + ' m²', detalle: (COMO[r.tipo] || 'Medición') + ' · ' + TT.fechaHora(r.fecha), icono: r.tipo === 'cinta' ? 'regla' : 'sat' });
    });
    (TT.leer(window.Regla.CLAVE_GUARDADAS, []) || []).forEach(function (d, i) {
      if (!d || !d.trazos || !d.trazos.length) return;
      var r = window.Regla.resumenGuardada(d);
      l.push({ tipo: 'camara', i: i, titulo: r.titulo, detalle: r.detalle, icono: 'ar' });
    });
    return l;
  }
  function pintar() {
    var l = trabajos(), p = TT.$('#panel-trabajos');
    TT.$('#cuenta-trabajos').textContent = l.length ? String(l.length) : '';
    if (!l.length) {
      p.innerHTML = '<div class="vacio"><svg class="ico"><use href="#i-pin"/></svg><p><b>Aquí aparecen tus terrenos y mediciones.</b></p>' +
        '<p class="discreto">Mide uno con <b>Medir con GPS</b> y guárdalo, o abre el plano de tu topógrafo con su QR (Menú → Abrir un plano).</p></div>';
      return;
    }
    var terr = l.filter(function (x) { return x.tipo === 'terreno'; }), med = l.filter(function (x) { return x.tipo === 'medicion'; }),
      cam = l.filter(function (x) { return x.tipo === 'camara'; });
    function grupo(nombre, xs) {
      if (!xs.length) return '';
      return '<h3 class="grupo-trabajos">' + nombre + '</h3><ul class="trabajos">' + xs.map(function (x) {
        return '<li><button data-tipo="' + x.tipo + '" data-ref="' + TT.esc(x.tipo === 'terreno' ? x.id : x.i) + '"><svg class="ico"><use href="#i-' + x.icono + '"/></svg>' +
          '<span class="crece"><b translate="no">' + TT.esc(x.titulo) + '</b><small translate="no">' + TT.esc(x.detalle) + '</small></span>' +
          '<svg class="ico flecha"><use href="#i-atras"/></svg></button></li>';
      }).join('') + '</ul>';
    }
    p.innerHTML = grupo('Terrenos', terr) + grupo('Mediciones', med) + grupo('Con la cámara', cam);
    p.querySelectorAll('[data-tipo]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.tipo === 'terreno') { MiTerreno.abrir(b.dataset.ref); return; }
        if (b.dataset.tipo === 'camara') { window.Regla.verGuardada(+b.dataset.ref); return; }
        var r = TT.leer('topoterreno-mediciones', [])[+b.dataset.ref];
        if (!r) return;
        TT.guardar('topoterreno-medir-actual', r.medicion); TT.ir('medir');
      };
    });
  }
  document.addEventListener('tt:pantalla', function (ev) { if (ev.detail === 'inicio') pintar(); });
  document.addEventListener('tt:trabajos', pintar);   // se guardó o se borró algo sin cambiar de pantalla
  pintar();
  requestAnimationFrame(function () { ir(0, false); marcar(); });
})();
