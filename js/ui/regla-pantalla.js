/*
 * TopoTerreno · Regla en pantalla (window.ReglaPantalla)
 * Para cosas chicas (un tornillo, un tubo, una hoja): se pone la cosa sobre la pantalla y se mueven las dos líneas
 * hasta sus orillas. De un lado centímetros y del otro pulgadas, como una regla de verdad.
 * No necesita realidad aumentada: sirve en cualquier teléfono.
 *
 * Exactitud: el navegador no dice cuántos pixeles hay en un milímetro (cada teléfono es distinto), así que se calibra
 * una vez con una tarjeta: todas las de banco y casi todas las credenciales miden 85.60 × 53.98 mm (ISO/IEC 7810 ID-1).
 * Sin calibrar se usa lo que suele ser en Android (160 px por pulgada) y se avisa.
 */
(function () {
  'use strict';
  var C = window.COGO.camara;
  var CLAVE = 'topoterreno-regla-pantalla';
  var PEGAR = 36;   // px: qué tan cerca hay que tocar una línea para moverla

  function guardada() { var c = TT.leer(CLAVE, null); return c && c.pxPorMm > 0 ? c.pxPorMm : null; }
  function porOmision() { return (/Android|iPhone|iPad/i.test(navigator.userAgent) ? 160 : 96) / 25.4; }

  function abrir() {
    var raiz = document.createElement('div');
    raiz.className = 'regla-pantalla';
    raiz.innerHTML = '<canvas></canvas>' +
      '<div class="rp-arriba"><button class="chip" data-salir><svg class="ico ch"><use href="#i-atras"/></svg><span>Salir</span></button>' +
      '<button class="chip azul" data-calibrar><span></span></button></div>' +
      '<div class="rp-lectura" translate="no"><b></b><small></small></div>' +
      '<div class="rp-abajo"></div>';
    document.body.appendChild(raiz);
    var lz = raiz.querySelector('canvas'), g = lz.getContext('2d');
    var st = { px: guardada() || porOmision(), calibrada: !!guardada(), a: 0, b: 0, mover: null, calibrando: false, alto: 0 };
    var W = 0, H = 0, ARR = 0;

    function medidas() {
      W = window.innerWidth; H = window.innerHeight;
      var dpr = window.devicePixelRatio || 1;
      lz.width = Math.round(W * dpr); lz.height = Math.round(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      ARR = 0;   // el cero de la regla: la orilla de arriba de la pantalla
      if (!st.b) { st.a = ARR + 40 * st.px; st.b = st.a + 30 * st.px; if (st.b > H - 80) { st.a = H * 0.3; st.b = H * 0.55; } }
      if (!st.alto) st.alto = C.TARJETA_MM * st.px;
    }

    function dibujar() {
      var css = getComputedStyle(document.documentElement);
      var tinta = css.getPropertyValue('--ink').trim() || '#1F242B', tenue = css.getPropertyValue('--muted').trim() || '#6A6357';
      var azul = css.getPropertyValue('--accent').trim() || '#1A3D6B', suave = css.getPropertyValue('--res-soft').trim() || '#EAEFF5';
      g.clearRect(0, 0, W, H);
      if (st.calibrando) return dibujarTarjeta(tinta, azul, suave);
      // lo medido, en azul tenue
      var y1 = Math.min(st.a, st.b), y2 = Math.max(st.a, st.b);
      g.fillStyle = suave; g.fillRect(0, y1, W, y2 - y1);
      // centímetros a la izquierda
      g.strokeStyle = tinta; g.fillStyle = tinta; g.lineWidth = 1; g.font = '500 13px "IBM Plex Mono", monospace'; g.textBaseline = 'middle';
      for (var mm = 0; ARR + mm * st.px <= H; mm++) {
        var y = ARR + mm * st.px, l = mm % 10 === 0 ? 26 : mm % 5 === 0 ? 17 : 10;
        g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(l, y + 0.5); g.stroke();
        if (mm % 10 === 0 && mm) g.fillText(mm === 10 ? '1 cm' : String(mm / 10), 30, y);
      }
      // pulgadas a la derecha (de 1/16)
      g.textAlign = 'right'; g.fillStyle = tenue; g.strokeStyle = tenue;
      var pxIn = 25.4 * st.px;
      for (var k = 0; ARR + k * pxIn / 16 <= H; k++) {
        var yi = ARR + k * pxIn / 16, li = k % 16 === 0 ? 26 : k % 8 === 0 ? 19 : k % 4 === 0 ? 14 : k % 2 === 0 ? 10 : 6;
        g.beginPath(); g.moveTo(W - li, yi + 0.5); g.lineTo(W, yi + 0.5); g.stroke();
        if (k % 16 === 0 && k) g.fillText(k === 16 ? '1 in' : String(k / 16), W - 30, yi);
      }
      g.textAlign = 'left';
      // las dos líneas que se mueven, con su agarradera
      [st.a, st.b].forEach(function (y) {
        g.strokeStyle = azul; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
        g.fillStyle = azul; g.beginPath(); g.arc(W * 0.5, y, 11, 0, 7); g.fill();
        g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath();
        g.moveTo(W * 0.5 - 4, y - 2.5); g.lineTo(W * 0.5, y - 6); g.lineTo(W * 0.5 + 4, y - 2.5);
        g.moveTo(W * 0.5 - 4, y + 2.5); g.lineTo(W * 0.5, y + 6); g.lineTo(W * 0.5 + 4, y + 2.5); g.stroke();
      });
      var mmL = Math.abs(st.b - st.a) / st.px;
      raiz.querySelector('.rp-lectura b').textContent = TT.num(mmL, 1) + ' mm';
      raiz.querySelector('.rp-lectura small').textContent = TT.num(mmL / 10, 2) + ' cm · ' + TT.num(mmL / 25.4, 2) + ' in';
    }
    /** Calibrar: el rectángulo de una tarjeta, en la esquina de arriba a la izquierda; se estira hasta que mida igual. */
    function dibujarTarjeta(tinta, azul, suave) {
      var alto = st.alto, ancho = alto * C.TARJETA_ALTO_MM / C.TARJETA_MM;
      g.fillStyle = suave; g.fillRect(0, 0, ancho, alto);
      g.strokeStyle = azul; g.lineWidth = 2; g.strokeRect(1, 1, ancho - 2, alto - 2);
      g.beginPath(); g.moveTo(0, alto); g.lineTo(W, alto); g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
      g.fillStyle = azul; g.beginPath(); g.arc(Math.min(W - 30, ancho + 40), alto, 11, 0, 7); g.fill();
      g.fillStyle = tinta; g.font = '15px "IBM Plex Sans", sans-serif';
      var x = 16, y = alto + 40, max = W - 32;
      envolver('Pon una tarjeta de banco o credencial sobre la pantalla, pegada a la esquina de arriba a la izquierda, y mueve la línea hasta su orilla.', x, y, max, 21);
    }
    function envolver(texto, x, y, max, alto) {
      var palabras = texto.split(' '), linea = '';
      palabras.forEach(function (p) {
        var prueba = linea ? linea + ' ' + p : p;
        if (g.measureText(prueba).width > max && linea) { g.fillText(linea, x, y); y += alto; linea = p; } else linea = prueba;
      });
      if (linea) g.fillText(linea, x, y);
    }

    function botones() {
      var cal = raiz.querySelector('[data-calibrar]'), abajo = raiz.querySelector('.rp-abajo'), lect = raiz.querySelector('.rp-lectura');
      lect.hidden = st.calibrando;
      cal.hidden = st.calibrando;
      cal.querySelector('span').textContent = st.calibrada ? 'Calibrar' : 'Sin calibrar · Calibrar';
      abajo.innerHTML = st.calibrando ?
        '<button class="redondo" data-menos aria-label="Más chica">−</button><button class="btn" data-cancelar>Cancelar</button>' +
        '<button class="btn principal" data-listo>Listo</button><button class="redondo" data-mas aria-label="Más grande">+</button>' :
        '<button class="btn" data-copiar>Copiar</button>';
      var b;
      if ((b = abajo.querySelector('[data-copiar]'))) b.onclick = function () {
        var t = raiz.querySelector('.rp-lectura b').textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { TT.aviso('Copiado.'); }, function () { TT.aviso('No se pudo copiar.'); });
      };
      if ((b = abajo.querySelector('[data-menos]'))) b.onclick = function () { st.alto = Math.max(120, st.alto - 0.5); dibujar(); };
      if ((b = abajo.querySelector('[data-mas]'))) b.onclick = function () { st.alto = Math.min(H - 40, st.alto + 0.5); dibujar(); };
      if ((b = abajo.querySelector('[data-cancelar]'))) b.onclick = function () { st.calibrando = false; botones(); dibujar(); };
      if ((b = abajo.querySelector('[data-listo]'))) b.onclick = function () {
        var antes = st.px;
        st.px = C.pxPorMm(st.alto); st.calibrada = true; st.calibrando = false;
        TT.guardar(CLAVE, { pxPorMm: st.px, fecha: Date.now() });
        st.a = st.a * st.px / antes; st.b = st.b * st.px / antes;   // las líneas siguen marcando lo mismo en mm
        TT.aviso('Listo: la regla quedó calibrada para este teléfono.');
        botones(); dibujar();
      };
    }

    function y(ev) { var r = lz.getBoundingClientRect(); return ev.clientY - r.top; }
    raiz.addEventListener('pointerdown', function (ev) {
      if (ev.target.closest('button')) return;
      var yy = y(ev);
      if (st.calibrando) { st.mover = 'tarjeta'; }
      else {
        var da = Math.abs(yy - st.a), db = Math.abs(yy - st.b);
        st.mover = Math.min(da, db) <= PEGAR ? (da <= db ? 'a' : 'b') : null;
      }
      if (st.mover) { lz.setPointerCapture && lz.setPointerCapture(ev.pointerId); ev.preventDefault(); }
    });
    raiz.addEventListener('pointermove', function (ev) {
      if (!st.mover) return;
      var yy = Math.max(0, Math.min(H, y(ev)));
      if (st.mover === 'tarjeta') st.alto = Math.max(120, Math.min(H - 40, yy));
      else st[st.mover] = yy;
      dibujar();
    });
    function soltar() { st.mover = null; }
    raiz.addEventListener('pointerup', soltar); raiz.addEventListener('pointercancel', soltar);
    raiz.querySelector('[data-salir]').onclick = function () { window.removeEventListener('resize', alCambiar); raiz.remove(); window.Regla.abrir(); };
    raiz.querySelector('[data-calibrar]').onclick = function () { st.calibrando = true; st.alto = C.TARJETA_MM * st.px; botones(); dibujar(); };
    function alCambiar() { medidas(); dibujar(); }
    window.addEventListener('resize', alCambiar);
    medidas(); botones(); dibujar();
    if (!st.calibrada) TT.aviso('Para que mida exacto, calíbrala una vez con una tarjeta.', 5000);
  }

  window.ReglaPantalla = { abrir: abrir, CLAVE: CLAVE };
})();
