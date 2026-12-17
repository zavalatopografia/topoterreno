/*
 * TopoTerreno · Dividir terreno
 * 1. ¿Cuál terreno? El de "Mi terreno" (QR del topógrafo), una medición de Medir, un archivo (KML, CSV, DXF, LandXML)
 *    o frente y fondo escritos.
 * 2. ¿Quién lo reparte?
 *    - La app: tocas el lado de la calle; partes iguales o unos m²; con frente a la calle o una detrás de otra.
 *    - Yo trazo las líneas: tocas dónde empieza y dónde termina cada línea, sobre un lindero o sobre otra línea
 *      (formas libres, como los cuartos de una casa); la distancia desde la esquina se puede escribir exacta.
 *    El dibujo cambia al momento (no hay botón Calcular).
 * 4. Cómo marcarlo: cada estaca dice en qué lindero va y a cuántos metros de qué esquina, para hacerlo con cinta.
 *    PDF con el dibujo, las superficies, las medidas y las estacas.
 * La fórmula está en js/cogo/reparto.js; el PDF en js/lib/reporte-reparto.js.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, RP = TTLIB.reporteReparto;
  var CLAVE = 'topoterreno-dividir';
  var d = nuevo(), resultado = null, error = null, guia = null;   // guia: dónde caería el otro extremo (ratón en la PC)

  function nuevo() { return { paso: 'terreno', fuente: null, forma: null, frente: null, modo: 'iguales', partes: 2, superficies: [''], sentido: 'frente', alReves: false, lineas: [], pendiente: null }; }
  function guardar() { TT.guardar(CLAVE, d); }
  function numero(v) { var x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : NaN; }
  function esquinas() { return d.fuente ? RP.nombresDe(d.fuente.vertices) : []; }

  // ---------- de dónde sale el terreno: lo mismo que Exportar (js/ui/exportar.js) ----------
  function opciones() { return TT.terrenosDeLaApp(true); }

  // ---------- cálculo ----------
  function calcular() {
    resultado = null; error = null;
    if (d.fuente && d.forma === 'mano') {
      try { resultado = COGO.reparto.aMano({ vertices: d.fuente.vertices, lineas: d.lineas }); } catch (e) { error = e.message; }
      return;
    }
    if (!d.fuente || d.frente == null) return;
    var op = { vertices: d.fuente.vertices, frente: d.frente, sentido: d.sentido, alReves: d.modo === 'superficie' && d.alReves };
    if (d.modo === 'iguales') op.partes = d.partes;
    else {
      var l = d.superficies.map(numero).filter(function (x, i) { return String(d.superficies[i]).trim() !== ''; });
      if (!l.length) { error = 'Escribe cuántos m² quieres separar.'; return; }
      if (l.some(function (x) { return !Number.isFinite(x); })) { error = 'Escribe solo números en los m².'; return; }
      op.superficies = l;
    }
    try { resultado = COGO.reparto.repartir(op); } catch (e) { error = e.message; }
  }

  // ---------- dibujo ----------
  function pintar() {
    var c = TT.croquis;
    c.zona = d.fuente && d.fuente.zona ? d.fuente.zona : null;
    c.sinYo = !d.fuente || !d.fuente.zona;
    if (!d.fuente) { c.capas.terreno = null; c.capas.reparto = null; c.redibujar(); return; }
    c.capas.terreno = { vertices: d.fuente.vertices };
    var v = d.fuente.vertices, mano = d.forma === 'mano', ver = resultado && (mano ? d.paso === 'mano' || d.paso === 'marcar' : d.paso === 'como' || d.paso === 'marcar');
    c.capas.reparto = {
      frente: !mano && d.frente != null && d.paso !== 'forma' ? [v[d.frente], v[(d.frente + 1) % v.length]] : null,
      lados: d.paso === 'frente' || (mano && d.paso === 'mano'),
      largoCortes: mano,
      guia: mano && d.paso === 'mano' && guia ? { a: d.pendiente, b: guia } : null,
      cotas: mano && d.paso === 'mano' ? [d.pendiente, guia].filter(function (q) { return q && q.ref && q.ref.distancia >= 0.005; }).map(function (q) { return { a: q.ref.de, p: q, b: q.ref.a }; }) : null,
      partes: ver ? resultado.partes : null,
      cortes: ver ? resultado.cortes : null,
      estacas: ver && (mano || d.paso === 'marcar') ? resultado.estacas : null,
      pendiente: mano && d.paso === 'mano' && d.pendiente ? { e: d.pendiente.e, n: d.pendiente.n, texto: null } : null
    };
    c.redibujar();
  }

  // ---------- hoja ----------
  function cab(titulo, atras) {
    return '<div class="fila">' + (atras ? '<button class="icono-btn" id="dv-atras" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button>' : '') +
      '<h2 class="crece">' + titulo + '</h2></div>';
  }
  function render() {
    var h = '';
    if (d.paso === 'terreno') h = hojaTerreno();
    else if (d.paso === 'forma') h = hojaForma();
    else if (d.paso === 'mano') h = hojaMano();
    else if (d.paso === 'frente') h = hojaFrente();
    else if (d.paso === 'como') h = hojaComo();
    else if (d.paso === 'marcar') h = hojaMarcar();
    h += '<p class="nota">' + TT.esc(d.fuente && d.fuente.gps ? 'Las medidas salen del GPS del teléfono: son aproximadas. ' : '') + TT.esc(TT.AVISO_APROX) + '</p>';
    conectar(TT.hoja(h));
    botonMapa();
    pintar();
  }

  function hojaTerreno() {
    var l = opciones();
    var h = cab('¿Qué terreno vas a dividir?') + '<div class="menu-lista">';
    l.forEach(function (o, i) {
      h += '<button data-fuente="' + i + '"><svg class="ico"><use href="#i-' + (o.tipo === 'terreno' ? 'pin' : 'regla') + '"/></svg><span><b>' + TT.esc(o.nombre) + '</b><br>' +
        '<small class="discreto num" translate="no">' + TT.miles(T.superficie(o.vertices), 1) + ' m² · ' + o.vertices.length + ' esquinas' + (o.fecha ? ' · ' + TT.fechaHora(o.fecha) : '') + '</small></span></button>';
    });
    h += '<button id="dv-archivo"><svg class="ico"><use href="#i-archivo"/></svg><span><b>Abrir un archivo</b><br><small class="discreto">KML (Google Earth), CSV o TXT, DXF o LandXML</small></span></button>';
    h += '<button id="dv-escribir"><svg class="ico"><use href="#i-dividir"/></svg><span><b>Escribir frente y fondo</b><br><small class="discreto">Para un terreno rectangular</small></span></button>';
    h += '</div>';
    if (!l.length) h += '<p class="discreto" style="margin-top:8px">Si tu terreno no es rectangular, ábrelo de un archivo, con el QR de tu plano, o mídelo en <b>Medir con GPS</b> (ahí también se puede con cinta, y sale exacto).</p>';
    return h;
  }

  function hojaForma() {
    return cab('¿Cómo lo quieres dividir?', true) + '<div class="menu-lista">' +
      '<button id="dv-auto"><svg class="ico"><use href="#i-dividir"/></svg><span><b>Que la app lo reparta</b><br><small class="discreto">En partes iguales o separando unos m²</small></span></button>' +
      '<button id="dv-amano"><svg class="ico"><use href="#i-regla"/></svg><span><b>Yo trazo las líneas</b><br><small class="discreto">Donde tú quieras, como los cuartos de una casa</small></span></button>' +
      '</div>';
  }

  function hojaMano() {
    var h = cab('Traza las líneas', true);
    if (!d.pendiente) h += '<p class="sub">' + (d.fijo !== false ? 'Apoya el dedo sobre un lindero (o sobre otra línea) y deslízalo; suelta donde <b>empieza</b> la línea. Luego igual donde <b>termina</b>.' : 'Toca en el dibujo dónde <b>empieza</b> la línea (sobre un lindero o sobre otra línea) y luego dónde <b>termina</b>.') + '</p>';
    else h += '<div class="aviso" translate="no"><b>Empieza</b> sobre ' + TT.esc(d.pendiente.ref.de.nombre + '–' + d.pendiente.ref.a.nombre) +
      ', a <input id="dv-pend" class="num" inputmode="decimal" style="width:6.5em" value="' + TT.num(d.pendiente.ref.distancia, 2) + '"> m de ' + TT.esc(d.pendiente.ref.de.nombre) +
      '<br>Ahora ' + (d.fijo !== false ? 'desliza el dedo hasta' : 'toca') + ' dónde <b>termina</b>. <button class="btn chico" id="dv-quitar-pend">Quitar este punto</button></div>';
    if (error) h += '<div class="aviso error">' + TT.esc(error) + '</div>';
    if (d.lineas.length) {
      h += '<details class="lados"' + (d.lineas.length <= 3 ? ' open' : '') + '><summary>Líneas (' + d.lineas.length + ') · escribe la medida exacta</summary><ul class="lista" translate="no">' +
        d.lineas.map(function (l, k) {
          return '<li><span class="crece"><b>' + (k + 1) + '</b> · ' + extremo(l.a, k, 'a') + ' → ' + extremo(l.b, k, 'b') + '</span></li>';
        }).join('') + '</ul></details>';
    }
    if (resultado && d.lineas.length) h += '<ul class="lista" translate="no">' + resultado.partes.map(function (p) {
      return '<li><span class="crece"><b>Parte ' + p.numero + '</b></span><span class="num">' + TT.miles(p.area, 2) + ' m²</span></li>';
    }).join('') + '</ul>';
    h += '<div class="acciones"><button class="btn" id="dv-deshacer"' + (d.lineas.length ? '' : ' disabled') + '><svg class="ico ch"><use href="#i-deshacer"/></svg>Deshacer</button>' +
      '<button class="btn principal" id="dv-marcar"' + (resultado && d.lineas.length && !error ? '' : ' disabled') + '>Cómo marcarlo</button></div>';
    return h;
  }
  /** Un extremo de una línea: "1–2 a [10.00] m de 1" (o el nombre de la esquina si cae en ella). */
  function extremo(q, k, cual) {
    if (!q.ref || q.ref.distancia < 0.005) return '<small>' + TT.esc(q.ref ? q.ref.de.nombre : '') + '</small>';
    return '<small>' + TT.esc(q.ref.de.nombre + '–' + q.ref.a.nombre) + ' a </small><input data-ext="' + k + cual + '" class="num" inputmode="decimal" style="width:5.5em" value="' +
      TT.num(q.ref.distancia, 2) + '"><small> m de ' + TT.esc(q.ref.de.nombre) + '</small>';
  }
  /** Mueve un punto sobre su borde para que quede a "x" metros del extremo "de". */
  function mover(q, x) {
    var de = q.ref.de, a = q.ref.a, L = Math.hypot(a.e - de.e, a.n - de.n);
    if (!(x >= 0) || !(L > 0)) return false;
    x = Math.min(x, L);
    q.e = de.e + (a.e - de.e) / L * x; q.n = de.n + (a.n - de.n) / L * x; q.ref.distancia = x;
    return true;
  }

  function hojaFrente() {
    var v = d.fuente.vertices, e = esquinas();
    return cab('Toca el lado que da a la calle', true) +
      '<p class="sub">Es el frente del terreno. Tócalo en el dibujo o escógelo aquí:</p>' +
      '<div class="chips" translate="no">' + v.map(function (p, i) {
        var j = (i + 1) % v.length;
        return '<button data-lado="' + i + '" aria-pressed="' + (d.frente === i) + '">' + TT.esc(e[i] + '–' + e[j]) + ' · ' + TT.metros(T.distancia(p, v[j])) + '</button>';
      }).join('') + '</div>' +
      '<div class="acciones"><button class="btn principal" id="dv-sig"' + (d.frente == null ? ' disabled' : '') + '>Siguiente</button></div>';
  }

  function hojaComo() {
    var h = cab('¿Cómo lo quieres partir?', true) +
      '<div class="pestanas" role="tablist"><button data-modo="iguales" aria-selected="' + (d.modo === 'iguales') + '">En partes iguales</button>' +
      '<button data-modo="superficie" aria-selected="' + (d.modo === 'superficie') + '">Separar unos m²</button></div>';
    if (d.modo === 'iguales') {
      h += '<div class="fila" style="margin-top:12px;justify-content:center;gap:14px"><button class="redondo" id="dv-menos" aria-label="Menos partes"' + (d.partes <= 2 ? ' disabled' : '') + '>−</button>' +
        '<span class="num" translate="no" style="font-size:28px;min-width:3ch;text-align:center">' + d.partes + '</span>' +
        '<button class="redondo" id="dv-mas" aria-label="Más partes"' + (d.partes >= COGO.reparto.MAX_PARTES ? ' disabled' : '') + '>+</button><span>partes</span></div>';
    } else {
      h += d.superficies.map(function (s, i) {
        return '<label class="campo">' + (d.superficies.length > 1 ? 'Parte ' + (i + 1) + ' (m²)' : '¿Cuántos m² quieres separar?') +
          '<input data-sup="' + i + '" inputmode="decimal" value="' + TT.esc(s) + '" placeholder="200"></label>';
      }).join('') +
        '<div class="fila" style="margin-top:6px"><button class="btn chico" id="dv-otra">+ Otra parte</button>' +
        (d.superficies.length > 1 ? '<button class="btn chico" id="dv-quitar">Quitar la última</button>' : '') + '</div>' +
        '<p class="discreto" style="margin:6px 0 0">Lo que sobra queda como la última parte.</p>';
    }
    h += '<div class="pestanas" style="margin-top:12px"><button data-sentido="frente" aria-selected="' + (d.sentido === 'frente') + '">Todas con frente a la calle</button>' +
      '<button data-sentido="fondo" aria-selected="' + (d.sentido === 'fondo') + '">Una detrás de otra</button></div>';
    if (d.modo === 'superficie') {   // de qué lado se separa: importa al vender o regalar una parte
      var e = esquinas(), a = e[d.frente], b = e[(d.frente + 1) % e.length];
      var op = d.sentido === 'frente' ? ['Junto a la esquina ' + a, 'Junto a la esquina ' + b] : ['En el frente', 'En el fondo'];
      h += '<p class="sub" style="margin-top:10px">¿De qué lado va la parte 1?</p><div class="chips">' +
        '<button data-reves="0" aria-pressed="' + !d.alReves + '">' + TT.esc(op[0]) + '</button><button data-reves="1" aria-pressed="' + !!d.alReves + '">' + TT.esc(op[1]) + '</button></div>';
    }
    h += '<div id="dv-res">' + htmlResultado() + '</div>';
    h += '<div class="acciones"><button class="btn principal" id="dv-marcar"' + (resultado ? '' : ' disabled') + '>Cómo marcarlo en el suelo</button></div>';
    return h;
  }

  function htmlResultado() {
    if (error) return '<div class="aviso error">' + TT.esc(error) + '</div>';
    if (!resultado) return '';
    var h = '<ul class="lista" translate="no">' + resultado.partes.map(function (p) {
      return '<li><span class="crece"><b>Parte ' + p.numero + '</b><br><small>' + (p.frente > 0.005 ? TT.metros(p.frente) + ' de frente' : 'no da a la calle') + '</small></span>' +
        '<span class="num">' + TT.miles(p.area, 2) + ' m²</span></li>';
    }).join('') + '</ul>';
    var sinCalle = resultado.partes.filter(function (p) { return p.frente <= 0.005; }).map(function (p) { return p.numero; });
    if (resultado.sentido === 'frente' && sinCalle.length)
      h += '<div class="aviso">' + (sinCalle.length === 1 ? 'La parte ' + sinCalle[0] + ' no da a la calle' : 'Las partes ' + sinCalle.join(', ') + ' no dan a la calle') +
        ' porque el terreno es más ancho que su frente. Si necesitan salida, prueba "Una detrás de otra" o deja un paso.</div>';
    if (resultado.cortes.some(function (c) { return c.varios; }))
      h += '<div class="aviso">Por la forma del terreno, alguna línea lo cruza en más de un tramo: alguna parte queda en dos pedazos. Revisa el dibujo.</div>';
    return h;
  }

  function hojaMarcar() {
    var l = RP.estacas(resultado, esquinas());
    return cab('Cómo marcarlo en el suelo', true) +
      '<p class="sub">Con una cinta, mide desde donde dice y clava una estaca:</p>' +
      '<ul class="lista" translate="no">' + l.map(function (e) {
        return '<li><b style="color:var(--hot);min-width:1.6em">' + TT.esc(e.nombre) + '</b><span class="crece">' + TT.esc(e.texto) + '</span></li>';
      }).join('') + '</ul>' +
      '<p class="discreto" style="margin:8px 0 0">Luego une con un hilo las estacas de cada línea.</p>' +
      '<details class="lados"><summary>Medidas de cada parte</summary><ul class="lista" translate="no">' + resultado.partes.map(function (p) {
        return '<li><span class="crece"><b>Parte ' + p.numero + '</b> · <span class="num">' + TT.miles(p.area, 2) + ' m²</span><br><small class="num">' +
          p.lados.map(function (x) { return TT.esc(x.de + '–' + x.a) + ' ' + TT.num(x.longitud, 2) + ' m'; }).join(' · ') + '</small></span></li>';
      }).join('') + '</ul></details>' +
      '<div class="acciones"><button class="btn" id="dv-otro">Dividir otro</button><button class="btn principal" id="dv-pdf"><svg class="ico ch"><use href="#i-compartir"/></svg>Compartir PDF</button></div>';
  }

  // ---------- botones ----------
  function conectar(c) {
    function en(sel, f) { var b = c.querySelector(sel); if (b) b.onclick = f; }
    en('#dv-atras', atras);
    var l = d.paso === 'terreno' ? opciones() : null;
    c.querySelectorAll('[data-fuente]').forEach(function (b) { b.onclick = function () { usar(l[+b.dataset.fuente]); }; });
    en('#dv-escribir', escribir);
    en('#dv-archivo', abrirArchivo);
    en('#dv-auto', function () { d.forma = 'auto'; d.paso = d.fuente.tipo === 'escrito' ? 'como' : 'frente'; if (d.fuente.tipo === 'escrito') d.frente = 0; calcular(); guardar(); render(); TT.croquis.encuadrar(false); });
    en('#dv-amano', function () { d.forma = 'mano'; d.paso = 'mano'; d.pendiente = null; calcular(); guardar(); render(); TT.croquis.encuadrar(false); });
    en('#dv-quitar-pend', function () { d.pendiente = null; guardar(); render(); });
    en('#dv-deshacer', function () {
      var l = d.lineas.pop();
      calcular(); guardar(); render();
    });
    var pend = c.querySelector('#dv-pend');
    if (pend) pend.onchange = function () { if (mover(d.pendiente, numero(pend.value))) { guardar(); pintar(); } else pend.value = TT.num(d.pendiente.ref.distancia, 2); };
    c.querySelectorAll('[data-ext]').forEach(function (inp) {
      inp.onchange = function () {
        var k = parseInt(inp.dataset.ext, 10), q = d.lineas[k][inp.dataset.ext.slice(-1)], antes = { e: q.e, n: q.n, x: q.ref.distancia };
        if (!mover(q, numero(inp.value))) { inp.value = TT.num(antes.x, 2); return; }
        calcular();
        if (error) { q.e = antes.e; q.n = antes.n; q.ref.distancia = antes.x; TT.aviso(error, 6000); calcular(); }
        guardar(); render();
      };
    });
    c.querySelectorAll('[data-lado]').forEach(function (b) { b.onclick = function () { d.frente = +b.dataset.lado; guardar(); render(); }; });
    en('#dv-sig', function () { if (d.frente == null) return; d.paso = 'como'; calcular(); guardar(); render(); TT.croquis.encuadrar(false); });
    c.querySelectorAll('[data-modo]').forEach(function (b) { b.onclick = function () { d.modo = b.dataset.modo; cambio(); }; });
    c.querySelectorAll('[data-sentido]').forEach(function (b) { b.onclick = function () { d.sentido = b.dataset.sentido; cambio(); }; });
    c.querySelectorAll('[data-reves]').forEach(function (b) { b.onclick = function () { d.alReves = b.dataset.reves === '1'; cambio(); }; });
    en('#dv-menos', function () { if (d.partes > 2) { d.partes--; cambio(); } });
    en('#dv-mas', function () { if (d.partes < COGO.reparto.MAX_PARTES) { d.partes++; cambio(); } });
    en('#dv-otra', function () { d.superficies.push(''); cambio(); });
    en('#dv-quitar', function () { d.superficies.pop(); cambio(); });
    c.querySelectorAll('[data-sup]').forEach(function (inp) {
      inp.oninput = function () {
        d.superficies[+inp.dataset.sup] = inp.value; calcular(); guardar();
        // sin volver a pintar la hoja (se perdería el cursor): solo el resultado, el botón y el dibujo
        var r = c.querySelector('#dv-res'); if (r) r.innerHTML = htmlResultado();
        var mk = c.querySelector('#dv-marcar'); if (mk) mk.disabled = !resultado;
        pintar(); TT.croquis.ajustarMargen();
      };
    });
    en('#dv-marcar', function () { if (!resultado) return; d.paso = 'marcar'; guardar(); render(); });
    en('#dv-otro', function () { d = nuevo(); resultado = null; error = null; guardar(); TT.croquis.reiniciar(); render(); });
    en('#dv-pdf', pdf);
  }
  function cambio() {
    calcular(); guardar(); render(); TT.croquis.encuadrar(false);   // la hoja pudo cambiar de alto
    if (d.modo === 'superficie') { var u = TT.$$('[data-sup]'); var x = u[u.length - 1]; if (x && !x.value && !('ontouchstart' in window)) x.focus(); }
  }
  function usar(f) {
    d.fuente = f; d.frente = null; d.forma = null; d.lineas = []; d.pendiente = null; d.paso = 'forma'; resultado = null; error = null;
    guardar(); TT.croquis.reiniciar(); render(); TT.croquis.encuadrar(false);
  }
  function escribir() {
    var c = TT.ventana(TT.cabecera('Frente y fondo') +
      '<div class="rejilla"><label class="campo">Frente (m)<input id="dv-fr" inputmode="decimal" placeholder="10"></label>' +
      '<label class="campo">Fondo (m)<input id="dv-fo" inputmode="decimal" placeholder="20"></label></div>' +
      '<p class="discreto">El frente es el lado que da a la calle.</p>' +
      '<div id="dv-err" class="aviso error" hidden></div>' +
      '<div class="acciones fila"><button class="btn crece" data-cerrar>Cancelar</button><button class="btn principal crece" id="dv-ok">Listo</button></div>');
    c.querySelector('#dv-ok').onclick = function () {
      var fr = numero(c.querySelector('#dv-fr').value), fo = numero(c.querySelector('#dv-fo').value), err = c.querySelector('#dv-err');
      if (!(fr > 0) || !(fo > 0)) { err.textContent = 'Escribe el frente y el fondo en metros.'; err.hidden = false; return; }
      if (fr > 1e6 || fo > 1e6) { err.textContent = 'Revisa las medidas: son demasiado grandes.'; err.hidden = false; return; }
      TT.cerrarVentana();
      usar({ tipo: 'escrito', nombre: 'Terreno de ' + TT.num(fr, 2) + ' × ' + TT.num(fo, 2) + ' m', gps: false, zona: null,
        vertices: [{ e: 0, n: 0, etiqueta: '1' }, { e: fr, n: 0, etiqueta: '2' }, { e: fr, n: fo, etiqueta: '3' }, { e: 0, n: fo, etiqueta: '4' }] });
      d.frente = 0; guardar();   // el frente ya se sabe: el primer lado
    };
  }
  function abrirArchivo() { TT.abrirTerreno(usar, 3, 'dividir'); }
  function pdf() {
    var c = TT.ventana(TT.cabecera('PDF del reparto') + '<div class="menu-lista">' +
      '<button id="dv-pdf-sencillo"><svg class="ico"><use href="#i-archivo"/></svg><span><b>Sencillo</b><br><small class="discreto">El dibujo, cada parte y dónde van las estacas.</small></span></button>' +
      '<button id="dv-pdf-datos"><svg class="ico"><use href="#i-archivo"/></svg><span><b>Con tu logo y tus datos</b><br><small class="discreto">Lo mismo, con tu nombre o tu empresa arriba, listo para entregar.</small></span></button></div>');
    c.querySelector('#dv-pdf-sencillo').onclick = function () { TT.cerrarVentana(); hacerPdf(null); };
    c.querySelector('#dv-pdf-datos').onclick = function () { Empresa.pedir(function () { hacerPdf(Empresa.datos()); }, 'Hacer el PDF'); };
  }
  function hacerPdf(empresa) {
    try {
      var como = d.forma === 'mano' ? 'líneas trazadas a mano' : (d.modo === 'iguales' ? d.partes + ' partes iguales' : 'por superficie') + ', ' + (d.sentido === 'frente' ? 'todas con frente a la calle' : 'una detrás de otra');
      var bytes = RP.crear({ reparto: resultado, vertices: d.fuente.vertices, nombre: d.fuente.nombre, como: como, empresa: empresa });
      TT.compartirArchivo(TT.nombreArchivo('reparto-' + (d.fuente.nombre || 'terreno'), 'pdf'), new Blob([bytes], { type: 'application/pdf' }), 'application/pdf');
    } catch (e) { TT.aviso(e.message, 6000); }
  }
  function atras() {
    if (d.paso === 'mano' && d.pendiente) { d.pendiente = null; guardar(); render(); return true; }
    var orden = { forma: 'terreno', frente: 'forma', mano: 'forma', como: d.fuente && d.fuente.tipo === 'escrito' ? 'forma' : 'frente', marcar: d.forma === 'mano' ? 'mano' : 'como' };
    if (!orden[d.paso]) return false;
    d.paso = orden[d.paso];
    if (d.paso === 'terreno') { d.fuente = null; d.frente = null; resultado = null; TT.croquis.reiniciar(); }
    guardar(); render(); return true;
  }

  function alTocar(p, toque) {
    if (d.paso === 'mano' && d.fuente) return tocarMano(p);
    if (d.paso !== 'frente' || !d.fuente) return;
    var l = T.linderoMasCercano(p, d.fuente.vertices);
    d.frente = l.i; guardar(); render();
  }

  /** Las medidas de un punto sobre su borde, desde los dos extremos: "7.98 m de 4 · 12.02 m de 1". */
  function medidas(q) {
    if (!q || !q.ref) return null;
    var r = q.ref, L = Math.hypot(r.a.e - r.de.e, r.a.n - r.de.n);
    if (r.distancia < 0.005) return 'en ' + r.de.nombre;
    return TT.num(r.distancia, 2) + ' m de ' + r.de.nombre + ' · ' + TT.num(Math.max(0, L - r.distancia), 2) + ' m de ' + r.a.nombre;
  }
  /** El punto del lindero o la línea más cercana a p (o la esquina o estaca, si está muy cerca), al centímetro. */
  function pegar(p) {
    var c = TT.croquis, a = c.aPantalla({ e: 0, n: 0 }), b = c.aPantalla({ e: 1, n: 0 }), s = Math.abs(b.x - a.x) || 1, q;   // px por metro
    try { q = COGO.reparto.pegarAlBorde(d.fuente.vertices, error ? [] : d.lineas, p, 16 / s); } catch (e) { return null; }
    if (!q || q.d > 40 / s) return null;
    var L = Math.hypot(q.a.e - q.de.e, q.a.n - q.de.n);
    var ref = q.distancia <= L / 2 ? { de: q.de, a: q.a, distancia: q.distancia } : { de: q.a, a: q.de, distancia: L - q.distancia };   // desde el extremo más cercano
    if (q.nombre) ref = { de: { e: q.e, n: q.n, nombre: q.nombre }, a: q.a, distancia: 0 };
    var punto = { e: q.e, n: q.n, ref: ref };
    if (ref.distancia > 0) mover(punto, Math.round(ref.distancia * 100) / 100);   // al centímetro: lo que se ve es lo que se calcula
    return punto;
  }
  /** En la PC, al mover el ratón: dónde caería el punto, con sus medidas y la línea. */
  function alPasar(p) {
    if (d.paso !== 'mano' || !d.fuente) return;
    guia = pegar(p); pintar();
  }
  /** Mapa fijo: el dedo pone el punto y lo desliza sobre el lindero; al soltar, se queda. */
  function alArrastrar(p, fase) {
    if (d.paso !== 'mano' || !d.fuente) return;
    if (fase === 'cancelar') { guia = null; pintar(); return; }
    guia = pegar(p);
    if (fase === 'soltar') {
      var g = guia; guia = null;
      if (g) poner(g); else { pintar(); TT.aviso('Suelta el dedo sobre un lindero o sobre una línea.'); }
      return;
    }
    pintar();
  }
  function tocarMano(p) {
    var q = pegar(p);
    if (!q) { TT.aviso('Toca sobre un lindero o sobre una línea.'); return; }
    poner(q);
  }
  function poner(punto) {
    if (!d.pendiente) { d.pendiente = punto; guardar(); render(); return; }
    if (Math.hypot(punto.e - d.pendiente.e, punto.n - d.pendiente.n) < 1e-3) return;
    d.lineas.push({ a: d.pendiente, b: punto });
    calcular();
    if (error) { var msg = error; d.lineas.pop(); calcular(); TT.aviso(msg, 6000); render(); return; }
    d.pendiente = null; guia = null; guardar(); render();
  }

  // ---------- botón del mapa: al trazar a mano no importa dónde estás; dice "Fijado" o "Libre" ----------
  function botonMapa() {
    var b = TT.$('#mapa-yo'); if (!b) return;
    var mano = !!TT.croquis.alArrastrar && d.paso === 'mano';
    TT.croquis.fijo = mano && d.fijo !== false;
    var sp = b.querySelector('span'), u = b.querySelector('use');
    if (mano) {
      sp.textContent = TT.croquis.fijo ? 'Fijado' : 'Libre';
      u.setAttribute('href', TT.croquis.fijo ? '#i-candado' : '#i-mover');
      b.setAttribute('aria-pressed', String(TT.croquis.fijo));
      b.title = TT.croquis.fijo ? 'El mapa no se mueve: el dedo pone el punto. Toca para mover el mapa.' : 'El dedo mueve el mapa. Toca para fijarlo.';
      b.onclick = function () { d.fijo = !TT.croquis.fijo; guia = null; guardar(); render(); };
    } else {
      sp.textContent = 'Dónde estoy'; u.setAttribute('href', '#i-centrar'); b.removeAttribute('aria-pressed'); b.title = '';
      b.onclick = function () { TT.croquis.centrarYo(); };
    }
  }

  TT.modo('dividir', {
    titulo: 'Dividir terreno',
    entrar: function () {
      var g = TT.leer(CLAVE, null);
      if (g && g.paso) { d = Object.assign(nuevo(), g); if (!d.fuente) d.paso = 'terreno'; }
      calcular();
      TT.croquis.reiniciar(); TT.croquis.alTocar = alTocar; TT.croquis.alPasar = alPasar; TT.croquis.alArrastrar = alArrastrar;
      render(); TT.croquis.encuadrar(false);
    },
    alVolver: function () { return !atras(); },
    salir: function () { var c = TT.croquis; c.alTocar = null; c.alPasar = null; c.alArrastrar = null; c.fijo = false; guia = null; botonMapa(); c.sinYo = false; c.capas.terreno = null; c.capas.reparto = null; }
  });
})();
