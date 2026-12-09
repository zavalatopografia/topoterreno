/*
 * TopoTerreno · Trazar (replanteo sencillo)
 * 1. ¿Qué vas a trazar? Un rectángulo (largo × ancho) o una línea recta (una barda).
 * 2. ¿Dónde empieza? Donde estás parado, o en una mojonera de tu terreno.
 * 3. ¿Hacia dónde va? Apuntando con el teléfono, caminando sobre la línea, o hacia otra mojonera.
 * 4. La flecha te lleva a cada esquina para clavar la estaca. Para un rectángulo, al final se dicen las diagonales
 *    para comprobarlo con cinta.
 * Con el GPS del teléfono es aproximado (3 a 5 m); con un receptor RTK (Pro), de centímetros.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, Z = COGO.trazar;
  var CLAVE = 'topoterreno-trazo';
  var t = nuevo();

  function nuevo() { return { paso: 'figura', figura: 'rectangulo', largo: '', ancho: '', lado: 'derecha', inicio: null, az: null, esquinas: null, actual: 0, zona: null }; }
  function guardar() { TT.guardar(CLAVE, t); }
  function numero(v) { var x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }
  function terreno() { return window.MiTerreno && MiTerreno.actual && MiTerreno.actual.zona ? MiTerreno.vertices() : null; }
  function zonaTrabajo() {
    if (t.zona) return t.zona;
    var m = window.MiTerreno && MiTerreno.actual;
    if (m && m.zona) return { zona: m.zona, hemisferio: m.hemisferio };
    var p = TT.pos.utm();
    return p ? { zona: p.zona, hemisferio: p.hemisferio } : null;
  }
  function yo() { return TT.croquis.yo(); }

  function pintar() {
    var c = TT.croquis;
    c.zona = zonaTrabajo();
    var tr = terreno();
    c.capas.terreno = tr && t.paso !== 'figura' ? { vertices: tr } : null;
    if (t.esquinas) c.capas.trazo = { esquinas: t.esquinas.map(function (q, i) { return { e: q.e, n: q.n, nombre: String.fromCharCode(65 + i), marcada: q.marcada }; }), actual: t.paso === 'guiar' ? t.actual : null };
    else if (t.inicio) c.capas.trazo = { esquinas: [{ e: t.inicio.e, n: t.inicio.n, nombre: 'A' }] };
    else c.capas.trazo = null;
    var obj = t.paso === 'guiar' && t.esquinas ? t.esquinas[t.actual] : null;
    c.capas.objetivo = obj ? { e: obj.e, n: obj.n } : null;
    c.redibujar();
  }

  function cab(titulo, atras) {
    return '<div class="fila">' + (atras ? '<button class="icono-btn" id="tz-atras" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button>' : '') +
      '<h2 class="crece">' + titulo + '</h2></div>';
  }
  function render() {
    var h = '', paso = t.paso;
    if (paso === 'figura') {
      h = cab('¿Qué vas a trazar?') +
        '<div class="pestanas" role="tablist"><button data-fig="rectangulo" aria-selected="' + (t.figura === 'rectangulo') + '">Rectángulo</button>' +
        '<button data-fig="linea" aria-selected="' + (t.figura === 'linea') + '">Línea recta</button></div>' +
        '<div class="rejilla"><label class="campo">Largo (m)<input id="tz-largo" inputmode="decimal" value="' + TT.esc(t.largo) + '" placeholder="20"></label>' +
        (t.figura === 'rectangulo' ? '<label class="campo">Ancho (m)<input id="tz-ancho" inputmode="decimal" value="' + TT.esc(t.ancho) + '" placeholder="10"></label>' : '') + '</div>' +
        (t.figura === 'rectangulo' ? '<p class="sub" style="margin-top:10px">Parado en la primera esquina, mirando por el largo, el ancho va a la:</p>' +
          '<div class="pestanas"><button data-lado="izquierda" aria-selected="' + (t.lado === 'izquierda') + '">Izquierda</button><button data-lado="derecha" aria-selected="' + (t.lado === 'derecha') + '">Derecha</button></div>' : '') +
        '<div class="acciones"><button class="btn principal" id="tz-sig">Siguiente</button></div>';
    } else if (paso === 'inicio') {
      var tr = terreno();
      h = cab('¿Dónde empieza?', true) + '<p class="sub">Párate en la primera esquina (A) y toca Marcar aquí. Se promedian unos segundos.</p>' +
        '<div class="acciones"><button class="btn principal" id="tz-aqui"><svg class="ico ch"><use href="#i-mas"/></svg><span>Marcar aquí</span></button></div>' +
        (tr ? '<label class="campo">O empieza en una mojonera de tu terreno<select id="tz-moj"><option value="">Elige…</option>' +
          tr.map(function (q, i) { return '<option value="' + i + '">' + TT.esc(q.etiqueta) + '</option>'; }).join('') + '</select></label>' : '');
    } else if (paso === 'direccion') {
      var trr = terreno(), rm = TT.pos.rumbo;
      h = cab('¿Hacia dónde va el largo?', true) +
        '<div class="menu-lista">' +
        '<button id="tz-brujula"' + (Number.isFinite(rm) ? '' : ' disabled') + '><svg class="ico"><use href="#i-flecha"/></svg><span><b>Apuntando con el teléfono</b><br><small class="discreto">' +
        (Number.isFinite(rm) ? 'Apunta lo alto del teléfono hacia donde va y tócalo. Ahora: hacia el ' + T.direccion(azBrujula()) : 'Este teléfono no tiene brújula.') + '</small></span></button>' +
        '<button id="tz-caminar"><svg class="ico"><use href="#i-regla"/></svg><span><b>Caminando sobre la línea</b><br><small class="discreto">Camina al menos 15 m hacia donde va y márcalo. Es lo más exacto con el GPS.</small></span></button>' +
        '</div>' +
        (trr ? '<label class="campo">O hacia una mojonera de tu terreno<select id="tz-hacia"><option value="">Elige…</option>' +
          trr.map(function (q, i) { return '<option value="' + i + '">' + TT.esc(q.etiqueta) + '</option>'; }).join('') + '</select></label>' : '');
    } else if (paso === 'caminar') {
      var p = yo(), d = p && t.inicio ? T.distancia(t.inicio, p) : 0;
      h = cab('Camina sobre la línea', true) + '<p class="sub">Aléjate de A hacia donde va el largo y toca Marcar dirección.</p>' +
        '<p class="num" translate="no" style="font-size:22px;margin:8px 0 0">' + TT.metros(d) + ' de A</p>' +
        (d < 15 && p && p.precision > 0.5 ? '<p class="discreto">Con el GPS del teléfono conviene alejarse más de 15 m para que la dirección salga bien.</p>' : '') +
        '<div class="acciones"><button class="btn principal" id="tz-dir"><svg class="ico ch"><use href="#i-mas"/></svg><span>Marcar dirección</span></button></div>';
    } else if (paso === 'guiar') {
      h = hojaGuiar();
    } else if (paso === 'listo') {
      h = cab('¡Listo!') + '<p class="sub">Clavaste ' + t.esquinas.length + ' estacas.</p>' + diagonales() +
        '<div class="acciones"><button class="btn" id="tz-repasar">Repasar</button><button class="btn principal" id="tz-nuevo">Trazar otra</button></div>';
    }
    h += '<p class="nota">' + TT.esc(TT.AVISO_APROX) + '</p>';
    conectar(TT.hoja(h));
    pintar();
  }
  function diagonales() {
    if (t.figura !== 'rectangulo') return '<div class="resultado" translate="no"><b>' + TT.metros(numero(t.largo)) + '</b><small>de A a B</small></div>';
    var L = numero(t.largo), A = numero(t.ancho);
    return '<div class="resultado" translate="no"><b>' + TT.metros(Math.hypot(L, A)) + '</b><small>debe medir cada diagonal (A–C y B–D). Compruébalo con cinta: si son iguales, el rectángulo está a escuadra.</small></div>';
  }
  function hojaGuiar() {
    var q = t.esquinas[t.actual], nombre = String.fromCharCode(65 + t.actual), p = yo(), cuerpo;
    if (!p) cuerpo = '<p class="sub">' + TT.esc(TT.pos.error || 'Esperando la posición del GPS…') + '</p>';
    else {
      var d = T.distancia(p, q), ind = indicaciones(p, q), cerca = d <= Math.max(0.5, (p.precision || 0));
      cuerpo = '<div class="guia" translate="no"><svg class="flecha-grande" viewBox="0 0 40 40" style="transform:rotate(' + (ind.giro || 0) + 'deg)"><use href="#i-flecha"/></svg>' +
        '<div><div class="dist">' + TT.metros(d) + '</div><div class="hacia">' + (cerca ? 'Aquí va la estaca ' + nombre + '.' : TT.esc(ind.texto)) + '</div>' +
        '<small class="discreto">' + TT.esc(TT.pos.textoPrecision()) + '</small></div></div>';
    }
    return cab('Esquina ' + nombre + ' <span class="discreto">(' + (t.actual + 1) + ' de ' + t.esquinas.length + ')</span>', true) + cuerpo +
      '<div class="acciones"><button class="btn" id="tz-saltar">Saltar</button><button class="btn principal" id="tz-clave">Ya clavé la estaca</button></div>';
  }
  function indicaciones(p, q) {
    var az = T.azimut(p, q); if (az == null) return { giro: 0, texto: 'aquí' };
    var rm = TT.pos.rumbo;
    if (Number.isFinite(rm)) {
      var g = COGO.brujula.giroFlecha(COGO.brujula.azimutVerdadero(az, p.convergencia || 0), rm, TT.ajustes().declinacion);
      return { giro: g, texto: COGO.brujula.indicacion(g) };
    }
    return { giro: az, texto: 'hacia el ' + T.direccion(az) };
  }
  /** Azimut de cuadrícula hacia donde apunta el teléfono. */
  function azBrujula() {
    var p = yo(), aj = TT.ajustes();
    return COGO.brujula.normalizar(TT.pos.rumbo + (Number.isFinite(aj.declinacion) ? aj.declinacion : 0) - (p ? p.convergencia || 0 : 0));
  }

  function conectar(c) {
    function en(sel, f) { var b = c.querySelector(sel); if (b) b.onclick = f; }
    function leerFigura() {
      var l = c.querySelector('#tz-largo'), a = c.querySelector('#tz-ancho');
      if (l) t.largo = l.value; if (a) t.ancho = a.value;
    }
    c.querySelectorAll('[data-fig]').forEach(function (b) { b.onclick = function () { leerFigura(); t.figura = b.dataset.fig; guardar(); render(); }; });
    c.querySelectorAll('[data-lado]').forEach(function (b) { b.onclick = function () { leerFigura(); t.lado = b.dataset.lado; guardar(); render(); }; });
    en('#tz-atras', atras);
    en('#tz-sig', function () {
      leerFigura();
      if (!(numero(t.largo) > 0)) return TT.aviso('Escribe el largo en metros.');
      if (t.figura === 'rectangulo' && !(numero(t.ancho) > 0)) return TT.aviso('Escribe el ancho en metros.');
      t.paso = 'inicio'; guardar(); render();
    });
    en('#tz-aqui', function () {
      var b = c.querySelector('#tz-aqui span'); b.textContent = 'Marcando…';
      TT.pos.tomar({ alAvance: function (f) { b.textContent = 'Marcando… ' + Math.round(f * 100) + ' %'; } }).then(function (pos) {
        var z = zonaTrabajo(), u = TT.pos.utm(pos, z && z.zona, z && z.hemisferio);
        t.zona = { zona: u.zona, hemisferio: u.hemisferio };
        t.inicio = { e: u.e, n: u.n }; t.paso = 'direccion'; guardar(); render(); TT.croquis.centrarYo();
      }, function (e) { b.textContent = 'Marcar aquí'; TT.aviso(e.message, 5000); });
    });
    var moj = c.querySelector('#tz-moj');
    if (moj) moj.onchange = function () {
      if (moj.value === '') return;
      var q = terreno()[+moj.value], m = MiTerreno.actual;
      t.zona = { zona: m.zona, hemisferio: m.hemisferio };
      t.inicio = { e: q.e, n: q.n }; t.paso = 'direccion'; guardar(); render();
    };
    en('#tz-brujula', function () { if (Number.isFinite(TT.pos.rumbo)) armar(azBrujula()); });
    en('#tz-caminar', function () { t.paso = 'caminar'; guardar(); render(); });
    var hacia = c.querySelector('#tz-hacia');
    if (hacia) hacia.onchange = function () {
      if (hacia.value === '') return;
      try { armar(Z.direccionBase(t.inicio, terreno()[+hacia.value])); } catch (e) { TT.aviso(e.message, 5000); }
    };
    en('#tz-dir', function () {
      var b = c.querySelector('#tz-dir span'); b.textContent = 'Marcando…';
      TT.pos.tomar({ alAvance: function (f) { b.textContent = 'Marcando… ' + Math.round(f * 100) + ' %'; } }).then(function (pos) {
        var u = TT.pos.utm(pos, t.zona.zona, t.zona.hemisferio);
        try { armar(Z.direccionBase(t.inicio, u)); } catch (e) { b.textContent = 'Marcar dirección'; TT.aviso(e.message, 5000); }
      }, function (e) { b.textContent = 'Marcar dirección'; TT.aviso(e.message, 5000); });
    });
    en('#tz-clave', function () { t.esquinas[t.actual].marcada = true; siguiente(); });
    en('#tz-saltar', siguiente);
    en('#tz-repasar', function () { t.actual = 0; t.paso = 'guiar'; guardar(); render(); });
    en('#tz-nuevo', function () { t = nuevo(); guardar(); TT.croquis.reiniciar(); render(); });
  }
  function armar(az) {
    try {
      t.az = az;
      t.esquinas = t.figura === 'rectangulo' ? Z.rectangulo(t.inicio, az, numero(t.largo), numero(t.ancho), t.lado) : Z.linea(t.inicio, az, numero(t.largo));
      if (t.esquinas[0]) t.esquinas[0].marcada = true;  // A es donde empezaste
      t.actual = 1; t.paso = 'guiar'; guardar(); render(); TT.croquis.encuadrar();
    } catch (e) { TT.aviso(e.message, 5000); }
  }
  function siguiente() {
    var n = t.esquinas.length, k;
    for (k = 1; k <= n; k++) { var i = (t.actual + k) % n; if (!t.esquinas[i].marcada) { t.actual = i; guardar(); render(); return; } }
    t.paso = 'listo'; guardar(); render();
  }
  function atras() {
    var orden = { inicio: 'figura', direccion: 'inicio', caminar: 'direccion', guiar: 'direccion' };
    if (orden[t.paso]) { t.paso = orden[t.paso]; if (t.paso === 'direccion' || t.paso === 'inicio') { t.esquinas = null; } if (t.paso === 'inicio' || t.paso === 'figura') t.inicio = null; guardar(); render(); return true; }
    return false;
  }

  var ultimo = 0;
  document.addEventListener('tt:posicion', function () {
    if (TT.modoActual !== 'trazar' || (t.paso !== 'guiar' && t.paso !== 'caminar')) return;
    var a = Date.now(); if (a - ultimo < 900) return; ultimo = a; render();
  });
  document.addEventListener('tt:rumbo', function () {
    if (TT.modoActual !== 'trazar') return;
    if (t.paso === 'guiar') { var f = TT.$('.flecha-grande'), p = yo(); if (f && p) f.style.transform = 'rotate(' + (indicaciones(p, t.esquinas[t.actual]).giro || 0) + 'deg)'; }
    if (t.paso === 'direccion') { var a = Date.now(); if (a - ultimo > 500) { ultimo = a; render(); } }
  });

  TT.modo('trazar', {
    titulo: 'Trazar',
    entrar: function () {
      var g = TT.leer(CLAVE, null); if (g && g.paso) t = g;
      TT.croquis.reiniciar(); render(); if (!TT.croquis.encuadrar()) TT.croquis.centrarYo();
    },
    alVolver: function () { return !atras(); },
    salir: function () { TT.croquis.capas.trazo = null; TT.croquis.capas.objetivo = null; TT.croquis.capas.terreno = null; }
  });
})();
