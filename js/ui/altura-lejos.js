/*
 * TopoTerreno · Altura de lejos (window.AlturaLejos)
 * La altura de un árbol, un poste o una casa sin acercarse ni subirse, como un clinómetro (lo que usan los forestales):
 * se apunta con la cámara a la base y luego a la punta, y el teléfono mide su inclinación.
 *   H = d × (tan α_punta − tan α_base)          (COGO.camara.alturaPorAngulos)
 * La distancia d se escribe si se sabe; si no, sale de a qué altura se tiene el teléfono: d = h / tan(−α_base)
 * (piso parejo). No necesita realidad aumentada: sirve en cualquier teléfono con acelerómetro.
 * La inclinación es la mediana de lo que marcó justo antes de tocar + (el dedo mueve el teléfono al tocar).
 * En la PC (?prueba) se simula con las flechas ↑ ↓ del teclado.
 */
(function () {
  'use strict';
  var C = window.COGO.camara;
  var CLAVE = 'topoterreno-lejos';
  var EMPINADO = 60;   // grados: más empinado, un error chico de inclinación se vuelve grande

  function opciones() { var o = TT.leer(CLAVE, {}) || {}; return { metodo: o.metodo === 'distancia' ? 'distancia' : 'telefono', alto: o.alto > 0 ? o.alto : 1.5, d: o.d > 0 ? o.d : null }; }
  function numero(v) { var x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }

  /** El dibujo dice cómo se mide (mejor que un párrafo). */
  function dibujo(metodo) {
    var az = '#1A3D6B', tn = '#6A6357', nr = '#C24E0C';
    return '<svg class="dibujo-lejos" viewBox="0 0 300 150" aria-hidden="true" font-family="IBM Plex Sans, sans-serif" font-size="12">' +
      '<style>text{paint-order:stroke;stroke:#FBF8F3;stroke-width:4px;stroke-linejoin:round}</style>' +
      '<path d="M10 132H290" stroke="' + tn + '" stroke-width="1.5"/>' +
      // el árbol
      '<path d="M236 132V54" stroke="' + tn + '" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M236 18c20 0 30 18 26 34s-12 22-26 22-24-6-26-22 6-34 26-34z" fill="#E4EAF2" stroke="' + tn + '" stroke-width="1.5"/>' +
      // la persona con el teléfono
      '<circle cx="40" cy="86" r="7" fill="none" stroke="' + tn + '" stroke-width="1.5"/><path d="M40 93v22m0 0-8 17m8-17 8 17M40 100l10 -2" stroke="' + tn + '" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
      '<rect x="49" y="92" width="5" height="9" rx="1" fill="' + az + '"/>' +
      // las dos visuales
      '<path d="M54 96 236 132M54 96 236 20" stroke="' + nr + '" stroke-width="1.5" stroke-dasharray="4 4" fill="none"/>' +
      '<text x="196" y="118" fill="' + nr + '" text-anchor="end">1 · base</text><text x="190" y="30" fill="' + nr + '" text-anchor="end">2 · punta</text>' +
      // la altura que sale
      '<path d="M276 20v112M271 25l5-5 5 5M271 127l5 5 5-5" stroke="' + az + '" stroke-width="1.5" fill="none"/>' +
      '<text x="270" y="80" fill="' + az + '" text-anchor="end" font-weight="600">?</text>' +
      (metodo === 'distancia' ?
        '<path d="M40 144H236M45 140l-5 4 5 4M231 140l5 4-5 4" stroke="' + az + '" stroke-width="1.2" fill="none"/><text x="138" y="141" fill="' + az + '" text-anchor="middle">distancia</text>' :
        '<path d="M24 96v36M20 100l4-4 4 4M20 128l4 4 4-4" stroke="' + az + '" stroke-width="1.2" fill="none"/><text x="20" y="118" fill="' + az + '" text-anchor="end">h</text>') +
      '</svg>';
  }

  function abrir() {
    var o = opciones();
    function pintar() {
      var v = TT.ventana(TT.cabecera('Altura de lejos') + dibujo(o.metodo) +
        '<div class="pestanas" role="tablist">' +
        '<button role="tab" data-m="telefono" aria-selected="' + (o.metodo === 'telefono') + '">No sé la distancia</button>' +
        '<button role="tab" data-m="distancia" aria-selected="' + (o.metodo === 'distancia') + '">Sé la distancia</button></div>' +
        (o.metodo === 'telefono' ?
          '<label class="campo">¿A qué altura del piso tienes el teléfono? (m)<input id="lj-alto" inputmode="decimal" value="' + TT.num(o.alto, 2) + '"></label>' +
          '<p class="discreto">Más o menos a la altura de tus ojos. Sirve en piso parejo.</p>' :
          '<label class="campo">Distancia hasta la base (m)<input id="lj-d" inputmode="decimal" value="' + (o.d ? TT.num(o.d, 2) : '') + '" placeholder="por ejemplo 15"></label>' +
          '<p class="discreto">Mídela con pasos, con cinta o con "Medir con GPS". Sirve también en pendiente.</p>') +
        '<p class="discreto">Párate donde veas la base y la punta, a una distancia parecida a lo alto.</p>' +
        '<div class="aviso error" id="lj-err" hidden></div>' +
        '<div class="acciones"><button class="btn" id="lj-volver">Volver</button><button class="btn principal" id="lj-empezar"><svg class="ico ch"><use href="#i-camara"/></svg><span>Empezar</span></button></div>');
      v.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { leer(v); o.metodo = b.dataset.m; pintar(); }; });
      v.querySelector('#lj-volver').onclick = function () { window.Regla.abrir(); };
      v.querySelector('#lj-empezar').onclick = function () {
        var err = v.querySelector('#lj-err');
        leer(v);
        if (o.metodo === 'telefono' && !(o.alto > 0 && o.alto < 10)) { err.textContent = 'Escribe la altura del teléfono en metros, por ejemplo 1.50.'; err.hidden = false; return; }
        if (o.metodo === 'distancia' && !(o.d > 0)) { err.textContent = 'Escribe la distancia hasta la base, en metros.'; err.hidden = false; return; }
        TT.guardar(CLAVE, o);
        if (TT.prueba) { TT.cerrarVentana(); empezar(o); return; }   // en la PC: sin cámara, con las flechas
        Permisos.asegurar('camara', 'Para apuntar con la cámara, TopoTerreno necesita usarla. La imagen no sale de tu teléfono.').then(function (ok) {
          if (ok) { TT.cerrarVentana(); empezar(o); }
        });
      };
    }
    function leer(v) {
      var a = v.querySelector('#lj-alto'), d = v.querySelector('#lj-d');
      if (a) o.alto = numero(a.value);
      if (d) o.d = numero(d.value);
    }
    pintar();
  }

  function empezar(o) {
    var raiz = document.createElement('div');
    raiz.className = 'lejos';
    raiz.innerHTML = '<video playsinline muted autoplay></video>' +
      '<svg class="lj-cruz" viewBox="0 0 64 64"><g stroke="#000" stroke-opacity=".5" stroke-width="4"><path d="M32 4v20M32 40v20M4 32h20M40 32h20"/></g>' +
      '<g stroke="#fff" stroke-width="2"><path d="M32 4v20M32 40v20M4 32h20M40 32h20"/></g><circle cx="32" cy="32" r="2.5" fill="#fff"/></svg>' +
      '<div class="lj-arriba"><button class="chip" data-salir><svg class="ico ch"><use href="#i-x"/></svg><span>Salir</span></button><span class="chip" data-paso></span></div>' +
      '<div class="lj-angulo" translate="no"></div><div class="lj-msg"></div>' +
      '<div class="lj-abajo"><button class="redondo" data-deshacer aria-label="Deshacer" hidden style="grid-column:1"><svg class="ico ch"><use href="#i-deshacer"/></svg></button>' +
      '<button class="rg-mas" data-mas aria-label="Tomar"><svg class="ico"><use href="#i-mas"/></svg></button></div>';
    document.body.appendChild(raiz);
    var st = { muestras: [], base: null, d: o.metodo === 'distancia' ? o.d : null, flujo: null, visto: false, sim: 0, alTocar: null, vivo: true };
    var video = raiz.querySelector('video');
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (f) {
        if (!st.vivo) { f.getTracks().forEach(function (t) { t.stop(); }); return; }
        st.flujo = f; video.srcObject = f;
      }, function () { if (!TT.prueba) TT.aviso('No se pudo abrir la cámara: apunta con la orilla de arriba del teléfono.', 5000); });
    }
    function agregar(a) {
      var t = Date.now();
      st.muestras.push({ t: t, a: a });
      while (st.muestras.length && t - st.muestras[0].t > 1500) st.muestras.shift();
      st.visto = true;
      pintar();
    }
    function alGirar(ev) { var a = C.elevacion(ev.beta, ev.gamma); if (a != null) agregar(a); }
    function tecla(ev) {
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      st.sim = Math.max(-88, Math.min(88, st.sim + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 0.1 : 1)));
      agregar(st.sim); ev.preventDefault();
    }
    window.addEventListener('deviceorientation', alGirar);
    if (TT.prueba) { window.addEventListener('keydown', tecla); agregar(0); }
    var espera = setTimeout(function () {
      if (!st.visto && st.vivo) { cerrar(); TT.aviso('Tu teléfono no dice su inclinación: no se puede medir así.', 6000); }
    }, 2500);

    function mediana(xs) { var a = xs.slice().sort(function (x, y) { return x - y; }), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; }
    /** Lo que marcó justo antes de tocar: del último medio segundo, sin los 80 ms del toque. */
    function antes(t) {
      var xs = st.muestras.filter(function (m) { return m.t <= t - 80 && m.t >= t - 600; }).map(function (m) { return m.a; });
      if (!xs.length && st.muestras.length) xs = [st.muestras[st.muestras.length - 1].a];
      return mediana(xs);
    }
    function quieto() {
      var t = Date.now(), xs = st.muestras.filter(function (m) { return m.t >= t - 500; }).map(function (m) { return m.a; });
      return xs.length < 3 || Math.max.apply(null, xs) - Math.min.apply(null, xs) <= 1;
    }
    function pintar() {
      var a = st.muestras.length ? st.muestras[st.muestras.length - 1].a : null;
      raiz.querySelector('.lj-angulo').textContent = a == null ? '' : (a > 0 ? '+' : '') + TT.num(a, 1) + '°';
      raiz.querySelector('[data-paso]').textContent = st.base == null ? '1 de 2 · base' : '2 de 2 · punta';
      raiz.querySelector('[data-deshacer]').hidden = st.base == null;
      var m;
      if (st.base == null) m = 'Apunta la cruz a la base, donde toca el piso, y toca +';
      else if (a != null && a > EMPINADO) m = 'Muy empinado: aléjate para que salga más exacto.';
      else m = 'Ahora apunta a la punta y toca +';
      if (!quieto()) m = 'Quieto…';
      raiz.querySelector('.lj-msg').textContent = m;
    }
    var mas = raiz.querySelector('[data-mas]');
    mas.addEventListener('pointerdown', function () { st.alTocar = Date.now(); });
    mas.onclick = function () {
      var a = antes(st.alTocar || Date.now()); st.alTocar = null;
      if (a == null) { TT.aviso('Todavía no sé la inclinación: mueve un poco el teléfono.'); return; }
      try {
        if (st.base == null) {
          if (o.metodo === 'telefono') st.d = C.distanciaPorAltura(o.alto, a);
          else if (Math.abs(a) >= 89) throw new Error('El teléfono está casi vertical: aléjate un poco.');
          st.base = a;
          if (navigator.vibrate) navigator.vibrate(15);
          pintar(); return;
        }
        var h = C.alturaPorAngulos(st.d, st.base, a);
        if (navigator.vibrate) navigator.vibrate(15);
        cerrar();
        window.Regla.resultados({ k: 1, origen: null, fecha: Date.now(), trazos: [{ tipo: 'lejos', h: h, d: st.d, metodo: o.metodo, alto: o.alto, base: st.base, punta: a }] });
      } catch (e) { TT.aviso(e.message, 5000); }
    };
    raiz.querySelector('[data-deshacer]').onclick = function () { st.base = null; if (o.metodo === 'telefono') st.d = null; pintar(); };
    raiz.querySelector('[data-salir]').onclick = function () { cerrar(); abrir(); };
    function cerrar() {
      st.vivo = false; clearTimeout(espera);
      window.removeEventListener('deviceorientation', alGirar);
      window.removeEventListener('keydown', tecla);
      if (st.flujo) st.flujo.getTracks().forEach(function (t) { t.stop(); });
      raiz.remove();
    }
    pintar();
  }

  window.AlturaLejos = { abrir: abrir };
})();
