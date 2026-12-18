/*
 * TopoTerreno · Mi terreno (window.MiTerreno)
 * Abre el terreno que entregó el topógrafo (QR del plano, enlace o archivo) y dice:
 *   - si estás dentro o fuera y a cuántos metros queda el lindero más cercano;
 *   - hacia dónde y a qué distancia está cada mojonera (flecha grande);
 *   - "Estoy aquí": compara tu posición con la del plano y ofrece ajustar el plano a esa mojonera (1 mojonera
 *     lo mueve; 2 lo giran también).
 * Guarda varios terrenos y la lista de mojoneras encontrada / destruida / no encontrada.
 * El marco de referencia nunca se supone: si el archivo no lo trae, se pide.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, F = TTLIB.formatoTT, L = TTLIB.lectorTerreno;
  var CLAVE = 'topoterreno-terrenos', CLAVE_ACTUAL = 'topoterreno-terreno-actual';
  var actual = null, objetivo = null, vista = 'terreno', estoyAqui = null;

  // ---------- guardado ----------
  function lista() { return TT.leer(CLAVE, []); }
  function guardarLista(l) { return TT.guardar(CLAVE, l); }
  function guardarActual() {
    if (!actual) return;
    var l = lista(), i = l.findIndex(function (t) { return t.id === actual.id; });
    if (i >= 0) l[i] = actual; else l.unshift(actual);
    guardarLista(l); TT.guardar(CLAVE_ACTUAL, actual.id);
  }
  function cargarActual() {
    var id = TT.leer(CLAVE_ACTUAL, null), l = lista();
    actual = l.filter(function (t) { return t.id === id; })[0] || l[0] || null;
  }
  /** Agrega un terreno nuevo a los guardados. */
  function agregar(t) {
    t.id = t.id || 'T' + Date.now();
    var l = lista();
    var igual = l.filter(function (x) { return mismo(x, t); })[0];
    if (igual) { actual = igual; TT.guardar(CLAVE_ACTUAL, igual.id); TT.aviso('Ese terreno ya estaba guardado.'); mostrar(); return; }
    poner(t);
  }
  function mismo(a, b) {
    return a.vertices.length === b.vertices.length && a.zona === b.zona && a.vertices.every(function (v, i) { return Math.abs(v.e - b.vertices[i].e) < 0.005 && Math.abs(v.n - b.vertices[i].n) < 0.005; });
  }
  function poner(t) {
    actual = t; objetivo = null; estoyAqui = null; vista = 'terreno';
    guardarActual();
    if (TT.modoActual === 'terreno') { mostrar(); TT.croquis.encuadrar(); } else TT.ir('terreno');
    var m = COGO.marcos.leer(t.marco), cmp = COGO.marcos.compararConGps(m, TT.pos.fuente === 'rtk' ? 'rtk' : 'telefono');
    TT.aviso(cmp.ok ? 'Terreno abierto: ' + (t.nombre || t.vertices.length + ' vértices') : cmp.aviso, cmp.ok ? 3000 : 7000);
  }

  // ---------- abrir ----------
  function abrirEnlace(texto) {
    var r;
    try { r = F.leer(texto); } catch (e) { TT.aviso(e.message, 6000); return false; }
    if (/#TT\d/i.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
    agregar({ nombre: r.nombre, zona: r.zona, hemisferio: r.hemisferio, marco: r.marco, vertices: r.vertices, origen: 'QR' });
    return true;
  }
  function abrirArchivo() {
    var inp = TT.$('#abrir-archivo');
    inp.onchange = function () {
      var f = inp.files[0]; inp.value = '';
      if (!f) return;
      var lector = new FileReader();
      lector.onload = function () { leerArchivo(f.name, String(lector.result)); };
      lector.onerror = function () { TT.aviso('No se pudo leer el archivo.'); };
      lector.readAsText(f);
    };
    inp.click();
  }
  function leerArchivo(nombre, texto, op) {
    var r;
    try { r = L.leer(nombre, texto, op); } catch (e) { TT.aviso(e.message, 7000); return; }
    var t = { nombre: r.nombre || nombre.replace(/\.[^.]+$/, ''), zona: r.zona || null, hemisferio: r.hemisferio || null, marco: r.marco || null,
      vertices: r.vertices, origen: r.formato };
    // el orden del archivo puede tener lados cruzados (puntos sueltos): se ordenan como en "Unir puntos"
    if (T.seCruza(t.vertices)) { var o = T.unirPuntos(t.vertices); if (o) t.vertices = o.map(function (i) { return t.vertices[i]; }); }
    if (r.aviso) TT.aviso(r.aviso, 6000);
    if (r.falta.length || r.orden === 'PNEZD supuesto') pedirDatos(t, r, function (listo) { agregar(listo); }, nombre, texto);
    else agregar(t);
  }

  /** Pide la zona, el hemisferio y el marco que el archivo no trae. No se llena nada por omisión. */
  function pedirDatos(t, r, listo, nombre, texto) {
    var yo = TT.pos.utm(), M = COGO.marcos.LISTA;
    var pareceUtm = t.vertices.every(function (v) { return v.e > 100000 && v.e < 900000 && v.n >= 0 && v.n < 10000000; });
    var c = TT.ventana(TT.cabecera('¿Dónde está este terreno?') +
      '<p class="discreto">El archivo trae ' + t.vertices.length + ' puntos pero no dice su zona ni su marco. Lo dice el plano o tu topógrafo.</p>' +
      (r.orden === 'PNEZD supuesto' ? '<label class="campo">Orden de las columnas<select id="pd-orden"><option value="PNEZD">Punto, Norte, Este (PNEZD)</option><option value="PENZD">Punto, Este, Norte (PENZD)</option></select></label>' : '') +
      '<label class="campo">Marco de referencia<select id="pd-marco"><option value="">Elige…</option>' +
      M.map(function (m) { return '<option value="' + m.id + '"' + (t.marco === m.id ? ' selected' : '') + '>' + TT.esc(m.nombre) + '</option>'; }).join('') +
      '<option value="NOSE">No lo sé</option></select></label>' +
      '<div id="pd-zona-caja"><div class="rejilla"><label class="campo">Zona UTM<input id="pd-zona" inputmode="numeric" placeholder="1 a 60" value="' + (t.zona || '') + '"></label>' +
      '<label class="campo">Hemisferio<select id="pd-hem"><option value="">Elige…</option><option value="N"' + (t.hemisferio === 'N' ? ' selected' : '') + '>Norte (N)</option><option value="S"' + (t.hemisferio === 'S' ? ' selected' : '') + '>Sur (S)</option></select></label></div>' +
      (yo ? '<button class="btn chico" id="pd-mia" style="margin-top:8px">Usar la zona de mi posición (' + yo.zona + yo.hemisferio + ')</button>' : '') + '</div>' +
      (pareceUtm ? '' : '<div class="aviso">Estas coordenadas no parecen UTM. Si son de obra, elige "Coordenadas locales".</div>') +
      '<div id="pd-error" class="aviso error" hidden></div>' +
      '<div class="acciones fila"><button class="btn crece" data-cerrar>Cancelar</button><button class="btn principal crece" id="pd-listo">Abrir</button></div>');
    function revisaLocal() { c.querySelector('#pd-zona-caja').hidden = c.querySelector('#pd-marco').value === 'LOCAL'; }
    c.querySelector('#pd-marco').onchange = revisaLocal; revisaLocal();
    var mia = c.querySelector('#pd-mia');
    if (mia) mia.onclick = function () { c.querySelector('#pd-zona').value = yo.zona; c.querySelector('#pd-hem').value = yo.hemisferio; };
    var orden = c.querySelector('#pd-orden');
    if (orden) orden.onchange = function () {
      try { var r2 = L.leer(nombre, texto, { orden: orden.value }); t.vertices = r2.vertices; } catch (e) { TT.aviso(e.message); }
    };
    c.querySelector('#pd-listo').onclick = function () {
      var err = c.querySelector('#pd-error'), marco = c.querySelector('#pd-marco').value;
      function falla(m) { err.textContent = m; err.hidden = false; }
      if (!marco) return falla('Elige el marco de referencia. Si no lo sabes, elige "No lo sé".');
      if (marco !== 'LOCAL') {
        var z = parseInt(c.querySelector('#pd-zona').value, 10), h = c.querySelector('#pd-hem').value;
        if (!(z >= 1 && z <= 60)) return falla('Escribe la zona UTM (de 1 a 60).');
        if (!h) return falla('Elige el hemisferio de la zona: Norte o Sur.');
        t.zona = z; t.hemisferio = h;
      } else { t.zona = null; t.hemisferio = null; }
      t.marco = marco === 'NOSE' ? null : marco;
      TT.cerrarVentana(); listo(t);
    };
  }

  // ---------- cálculos ----------
  function vertices() {
    if (!actual) return [];
    return actual.vertices.map(function (v) {
      var q = actual.ajuste ? COGO.ajuste.aplicar(actual.ajuste, v) : { e: v.e, n: v.n };
      q.etiqueta = v.etiqueta; q.estado = v.estado; return q;
    });
  }
  function local() { return actual && actual.marco === 'LOCAL' && !actual.ajuste; }
  function yo() { return local() ? null : TT.croquis.yo(); }
  function indicaciones(p, destino) {
    var az = T.azimut(p, destino); if (az == null) return { giro: null, texto: 'aquí' };
    var rm = TT.pos.rumbo;
    if (Number.isFinite(rm)) {
      var verd = COGO.brujula.azimutVerdadero(az, p.convergencia || 0);
      var g = COGO.brujula.giroFlecha(verd, rm, TT.ajustes().declinacion);
      return { giro: g, texto: COGO.brujula.indicacion(g) };
    }
    // sin brújula (en la PC): la flecha apunta en el croquis, con el norte arriba
    return { giro: az, texto: 'hacia el ' + T.direccion(az) };
  }

  // ---------- hoja ----------
  function mostrar() {
    var c = TT.croquis;
    TT.pantallaEncendida('mojonera', !!actual && (vista === 'mojonera' || vista === 'aqui'));
    if (!actual) {
      c.zona = null; c.capas.terreno = null; c.capas.objetivo = null;
      var h = TT.hoja('<h2>Abre tu terreno</h2><p class="sub">Con el QR de tu plano o el archivo que te dio tu topógrafo.</p>' +
        '<div class="acciones" style="flex-direction:column">' +
        '<button class="btn principal ancho" id="tr-qr"><svg class="ico ch"><use href="#i-qr"/></svg>Escanear el QR</button>' +
        '<button class="btn ancho" id="tr-archivo"><svg class="ico ch"><use href="#i-archivo"/></svg>Abrir un archivo</button>' +
        '<button class="btn chico ancho" id="tr-pegar">Pegar un enlace</button></div>' +
        '<p class="nota">KML (Google Earth), CSV o TXT, LandXML y DXF.</p>');
      h.querySelector('#tr-qr').onclick = escanear;
      h.querySelector('#tr-archivo').onclick = abrirArchivo;
      h.querySelector('#tr-pegar').onclick = pegar;
      c.redibujar();
      return;
    }
    c.zona = actual.zona ? { zona: actual.zona, hemisferio: actual.hemisferio } : null;
    c.sinYo = local();
    var v = vertices();
    c.capas.terreno = { vertices: v };
    c.capas.objetivo = objetivo != null && v[objetivo] ? { e: v[objetivo].e, n: v[objetivo].n, indice: objetivo } : null;
    if (vista === 'mojonera' && objetivo != null) hojaMojonera(v);
    else if (vista === 'lista') hojaLista(v);
    else if (vista === 'aqui') hojaAqui(v);
    else hojaTerreno(v);
    c.redibujar();
  }

  function lineaEstado(v) {
    var p = yo();
    if (local()) return '<div class="aviso">El plano está en coordenadas locales: no se puede ubicar con el GPS hasta que lo ajustes en dos mojoneras con "Estoy aquí".</div>';
    if (!p) return '<div class="estado"><span class="marca fuera">…</span><span><b>' + TT.esc(TT.pos.textoPrecision()) + '</b><small>' + TT.esc(TT.pos.error || 'Esperando la posición.') + '</small></span></div>';
    var donde = T.ubicar(p, v), lin = T.linderoMasCercano(p, v), err = (p.precision || 0);
    var duda = lin.d < err, dentro = donde !== 'fuera';
    var titulo = duda ? 'Estás junto al lindero' : dentro ? 'Estás dentro del terreno' : 'Estás fuera del terreno';
    var sub = 'A ' + TT.metros(lin.d) + ' del ' + lin.nombre + (duda ? '. Con ' + TT.pos.textoPrecision() + ' no se puede saber de qué lado.' : '');
    return '<div class="estado" translate="no"><span class="marca' + (dentro && !duda ? '' : ' fuera') + '">' + (duda ? '≈' : dentro ? '✓' : '✗') + '</span>' +
      '<span><b>' + titulo + '</b><small>' + TT.esc(sub) + '</small></span></div>';
  }
  function avisoMarco() {
    if (!actual.marco) return '<div class="aviso">El plano no dice su marco de referencia: lo que ves puede estar movido. Comprueba en una mojonera con "Estoy aquí".</div>';
    if (actual.ajuste) return '<p class="discreto">Ajustado a ' + actual.ajuste.pares.length + (actual.ajuste.pares.length === 1 ? ' mojonera' : ' mojoneras') + ' con "Estoy aquí".</p>';
    var cmp = COGO.marcos.compararConGps(COGO.marcos.leer(actual.marco), TT.pos.fuente === 'rtk' ? 'rtk' : 'telefono', window.RTK && window.RTK.marco ? COGO.marcos.leer(window.RTK.marco()) : null);
    return cmp.aviso && actual.marco !== 'LOCAL' ? '<p class="discreto">' + TT.esc(cmp.aviso) + '</p>' : '';
  }
  function hojaTerreno(v) {
    var area = T.superficie(v);
    var h = TT.hoja('<div class="fila" style="justify-content:space-between"><h2 class="crece">' + TT.esc(actual.nombre || 'Mi terreno') + '</h2>' +
      '<button class="icono-btn" id="tr-mas" aria-label="Más opciones"><svg class="ico"><use href="#i-menu"/></svg></button></div>' +
      vivo(lineaEstado(v)) +
      '<div class="resultado" translate="no">' + TT.htmlSuperficie(area) + '<small>Perímetro ' + TT.metros(T.perimetro(v)) + ' · ' + v.length + ' vértices</small></div>' +
      avisoMarco() +
      '<div class="acciones"><button class="btn principal" id="tr-buscar"><svg class="ico ch"><use href="#i-pin"/></svg>Buscar una mojonera</button></div>' +
      '<p class="nota">Superficie según el plano. Tu posición es aproximada; para un plano legal, contrata a un topógrafo.</p>');
    h.querySelector('#tr-buscar').onclick = function () { vista = 'lista'; mostrar(); };
    h.querySelector('#tr-mas').onclick = opciones;
  }
  function hojaLista(v) {
    var p = yo();
    var filas = v.map(function (q, i) { return { i: i, q: q, d: p ? T.distancia(p, q) : null }; });
    if (p) filas.sort(function (a, b) { return a.d - b.d; });
    var h = TT.hoja('<div class="fila"><button class="icono-btn" id="tr-volver" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button><h2>¿A cuál mojonera vas?</h2></div>' +
      '<ul class="lista">' + filas.map(function (f) {
        return '<li><button class="btn chico crece" style="justify-content:space-between" data-i="' + f.i + '"><span>' + TT.esc(f.q.etiqueta) + estadoTexto(f.q.estado) + '</span>' +
          '<span class="num" translate="no">' + (f.d != null ? TT.metros(f.d) : '') + '</span></button></li>';
      }).join('') + '</ul><p class="nota">También puedes tocarla en el croquis.</p>');
    h.querySelector('#tr-volver').onclick = function () { vista = 'terreno'; mostrar(); };
    h.querySelectorAll('[data-i]').forEach(function (b) { b.onclick = function () { irA(+b.dataset.i); }; });
  }
  function estadoTexto(e) { return e ? ' · <small>' + { encontrado: 'encontrada', destruido: 'destruida', 'no-encontrado': 'no encontrada' }[e] + '</small>' : ''; }
  function irA(i) { objetivo = i; vista = 'mojonera'; estoyAqui = null; mostrar(); }

  function guiaMojonera(v) {
    var q = v[objetivo], p = yo();
    if (!p) return '<p class="sub">' + TT.esc(TT.pos.error || 'Esperando la posición del GPS…') + '</p>';
    var d = T.distancia(p, q), ind = indicaciones(p, q), cerca = d <= Math.max(3, (p.precision || 0) * 1.2);
    return '<div class="guia" translate="no"><svg class="flecha-grande" viewBox="0 0 40 40" style="transform:rotate(' + (ind.giro || 0) + 'deg)"><use href="#i-flecha"/></svg>' +
      '<div><div class="dist">' + TT.metros(d) + '</div><div class="hacia">' + (cerca ? 'Ya estás cerca: busca la mojonera en el suelo.' : TT.esc(ind.texto)) + '</div>' +
      '<small class="discreto">' + TT.esc(TT.pos.textoPrecision()) + '</small></div></div>';
  }
  function hojaMojonera(v) {
    var q = v[objetivo];
    var h = TT.hoja('<div class="fila"><button class="icono-btn" id="tr-volver" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button>' +
      '<h2 class="crece">Mojonera ' + TT.esc(q.etiqueta) + '</h2></div>' + vivo(guiaMojonera(v)) +
      '<div class="chips" id="tr-estado">' + [['encontrado', 'La encontré'], ['destruido', 'Está destruida'], ['no-encontrado', 'No la encontré']].map(function (e) {
        return '<button data-e="' + e[0] + '" aria-pressed="' + (q.estado === e[0]) + '">' + e[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="acciones"><button class="btn" id="tr-otra">Otra mojonera</button>' +
      '<button class="btn principal" id="tr-aqui">Estoy aquí</button></div>');
    h.querySelector('#tr-volver').onclick = function () { vista = 'lista'; objetivo = null; mostrar(); };
    h.querySelector('#tr-otra').onclick = function () { vista = 'lista'; mostrar(); };
    h.querySelector('#tr-aqui').onclick = function () { vista = 'aqui'; mostrar(); };
    h.querySelectorAll('[data-e]').forEach(function (b) {
      b.onclick = function () {
        var orig = actual.vertices[objetivo];
        orig.estado = orig.estado === b.dataset.e ? null : b.dataset.e;
        orig.fechaEstado = Date.now();
        guardarActual(); mostrar();
      };
    });
  }

  // ---------- Estoy aquí ----------
  function hojaAqui(v) {
    var q = v[objetivo], orig = actual.vertices[objetivo];
    var h = TT.hoja('<div class="fila"><button class="icono-btn" id="tr-volver" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button>' +
      '<h2 class="crece">Estoy en la mojonera ' + TT.esc(q.etiqueta) + '</h2></div>' +
      '<p class="sub">Párate justo sobre la mojonera y toca Medir. Se promedian unos segundos.</p>' +
      (estoyAqui ? resultadoAqui(q) : '') +
      '<div class="acciones"><button class="btn principal" id="tr-medir"><svg class="ico ch"><use href="#i-mas"/></svg><span>' + (estoyAqui ? 'Medir otra vez' : 'Medir') + '</span></button></div>' +
      (estoyAqui ? '<div class="acciones"><button class="btn" id="tr-ajustar">Ajustar el plano a esta mojonera</button></div>' : '') +
      (actual.ajuste ? '<div class="fila" style="margin-top:8px"><button class="btn chico" id="tr-quitar">Quitar el ajuste</button></div>' : ''));
    h.querySelector('#tr-volver').onclick = function () { vista = 'mojonera'; estoyAqui = null; mostrar(); };
    h.querySelector('#tr-medir').onclick = function () {
      var b = h.querySelector('#tr-medir span'); b.textContent = 'Midiendo…';
      TT.pos.tomar({ alAvance: function (f) { b.textContent = 'Midiendo… ' + Math.round(f * 100) + ' %'; } }).then(function (pos) {
        var u = actual.zona ? TT.pos.utm(pos, actual.zona, actual.hemisferio) : TT.pos.utm(pos);
        estoyAqui = { e: u.e, n: u.n, precision: pos.precision, calidad: pos.calidad, zona: u.zona, hemisferio: u.hemisferio };
        mostrar();
      }, function (e) { b.textContent = 'Medir'; TT.aviso(e.message, 5000); });
    };
    var aj = h.querySelector('#tr-ajustar'); if (aj) aj.onclick = function () { ajustar(orig); };
    var qu = h.querySelector('#tr-quitar'); if (qu) qu.onclick = function () { actual.ajuste = null; guardarActual(); TT.aviso('Se quitó el ajuste: el plano vuelve a sus coordenadas.'); mostrar(); };
  }
  function resultadoAqui(q) {
    if (local() || !actual.zona) return '<div class="aviso">El plano no está en coordenadas del GPS: para ubicarlo, ajústalo aquí y en otra mojonera lejana.</div>';
    var de = estoyAqui.e - q.e, dn = estoyAqui.n - q.n, d = Math.hypot(de, dn), err = estoyAqui.precision || 0;
    var az = T.azimut(q, estoyAqui);
    var bien = d <= Math.max(err, 0.05);
    return '<div class="resultado" translate="no"><b>' + (d < 1 ? TT.num(d * 100, 0) + ' cm' : TT.metros(d)) + '</b><small>de diferencia con el plano' +
      (az != null && !bien ? ', hacia el ' + T.direccion(az) : '') + '</small></div>' +
      '<p class="discreto">' + (bien ? 'Coincide con el plano dentro del error de tu posición (' + TT.esc(TT.pos.textoPrecision(estoyAqui)) + ').' :
        err > 0.5 ? 'Con ' + TT.esc(TT.pos.textoPrecision(estoyAqui)) + ' parte de la diferencia es el error del GPS del teléfono.' :
          'La diferencia es mayor que el error de tu receptor: puede ser el marco de referencia o una mojonera movida.') + '</p>';
  }
  function ajustar(orig) {
    var pares = (actual.ajuste ? actual.ajuste.pares : []).filter(function (p) { return p.indice !== objetivo; });
    // se usan como mucho 2 mojoneras: la nueva y la anterior más lejana
    pares.push({ indice: objetivo, plano: { e: orig.e, n: orig.n }, medido: { e: estoyAqui.e, n: estoyAqui.n } });
    if (pares.length > 2) pares = pares.slice(-2);
    if (!actual.zona && estoyAqui.zona) { actual.zona = estoyAqui.zona; actual.hemisferio = estoyAqui.hemisferio; }
    try {
      var r = COGO.ajuste.calcular(pares.map(function (p) { return { plano: p.plano, medido: p.medido }; }));
      r.pares = pares;
      actual.ajuste = r; guardarActual();
      var msg = pares.length === 1 ? 'Plano movido a esta mojonera. Para corregir también el giro, haz lo mismo en otra mojonera lejana.'
        : 'Plano ajustado a 2 mojoneras: giro de ' + TT.num(Math.abs(r.giro), 3) + '°. Las distancias entre ellas difieren ' + TT.num(Math.abs(r.diferenciaDistancia) * 100, 1) + ' cm.';
      TT.aviso(msg, 7000);
      estoyAqui = null; vista = 'terreno'; objetivo = null; mostrar();
    } catch (e) { TT.aviso(e.message, 6000); }
  }

  // ---------- opciones ----------
  function opciones() {
    var c = TT.ventana(TT.cabecera(actual.nombre || 'Mi terreno') + '<div class="menu-lista">' +
      '<button data-o="qr"><svg class="ico"><use href="#i-qr"/></svg><span>Compartir el QR del terreno</span></button>' +
      '<button data-o="terrenos"><svg class="ico"><use href="#i-pin"/></svg><span>Mis terrenos</span></button>' +
      '<button data-o="abrir"><svg class="ico"><use href="#i-archivo"/></svg><span>Abrir otro terreno</span></button>' +
      '<button data-o="respaldo"><svg class="ico"><use href="#i-guardar"/></svg><span>Guardar un respaldo (.json)</span></button>' +
      '<button data-o="nombre"><svg class="ico"><use href="#i-regla"/></svg><span>Cambiar el nombre</span></button>' +
      '<button data-o="quitar"><svg class="ico"><use href="#i-x"/></svg><span>Quitar este terreno del teléfono</span></button>' +
      '</div>');
    c.querySelectorAll('[data-o]').forEach(function (b) {
      b.onclick = function () {
        var o = b.dataset.o; TT.cerrarVentana();
        if (o === 'qr') compartirQr();
        if (o === 'terrenos') misTerrenos();
        if (o === 'abrir') { actualTemporal = actual; actual = null; mostrar(); }
        if (o === 'respaldo') TT.compartirArchivo(TT.nombreArchivo(actual.nombre || 'terreno', 'json'), L.respaldo(actual), 'application/json');
        if (o === 'nombre') { var n = prompt('Nombre del terreno (sin datos personales):', actual.nombre || ''); if (n != null) { actual.nombre = n.trim().slice(0, 60); guardarActual(); mostrar(); } }
        if (o === 'quitar' && confirm('¿Quitar "' + (actual.nombre || 'este terreno') + '" del teléfono? Lo puedes volver a abrir con su QR.')) {
          guardarLista(lista().filter(function (t) { return t.id !== actual.id; })); actual = null; cargarActual(); mostrar(); TT.croquis.encuadrar();
        }
      };
    });
  }
  var actualTemporal = null;
  function misTerrenos() {
    var l = lista();
    var c = TT.ventana(TT.cabecera('Mis terrenos') + '<ul class="lista">' + l.map(function (t, i) {
      return '<li' + (actual && t.id === actual.id ? ' class="sel"' : '') + '><span class="crece"><b>' + TT.esc(t.nombre || 'Sin nombre') + '</b><br><small class="num" translate="no">' +
        TT.miles(T.superficie(t.vertices), 1) + ' m² · ' + t.vertices.length + ' vértices</small></span><button class="btn chico" data-i="' + i + '">Abrir</button></li>';
    }).join('') + '</ul><div class="acciones"><button class="btn ancho" id="mt-nuevo">Abrir otro terreno</button></div>');
    c.querySelectorAll('[data-i]').forEach(function (b) { b.onclick = function () { actual = l[+b.dataset.i]; TT.guardar(CLAVE_ACTUAL, actual.id); vista = 'terreno'; objetivo = null; TT.cerrarVentana(); mostrar(); TT.croquis.encuadrar(); }; });
    c.querySelector('#mt-nuevo').onclick = function () { TT.cerrarVentana(); actualTemporal = actual; actual = null; mostrar(); };
  }

  function compartirQr() {
    var enlace;
    try { enlace = F.crear(actual); } catch (e) { TT.aviso(e.message, 6000); return; }
    var q = TTLIB.qr.crear(enlace, { nivel: 'M' });
    var c = TT.ventana(TT.cabecera('QR del terreno') +
      '<p class="discreto">Quien lo escanee con TopoTerreno verá el terreno y sus mojoneras. No lleva datos personales.</p>' +
      '<div class="qr-caja">' + TTLIB.qr.svg(q) + '</div>' +
      '<div class="acciones fila"><button class="btn crece" id="qr-copiar">Copiar el enlace</button><button class="btn principal crece" id="qr-imagen"><svg class="ico ch"><use href="#i-compartir"/></svg>Compartir imagen</button></div>');
    c.querySelector('#qr-copiar').onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(enlace) : Promise.reject()).then(function () { TT.aviso('Enlace copiado.'); }, function () { prompt('Copia el enlace:', enlace); });
    };
    c.querySelector('#qr-imagen').onclick = function () { imagenQr(q, actual.nombre).then(function (b) { TT.compartirArchivo(TT.nombreArchivo((actual.nombre || 'terreno') + '-qr', 'png'), b, 'image/png'); }); };
  }
  /** PNG del QR con el nombre del terreno abajo (para mandarlo o imprimirlo). */
  function imagenQr(q, nombre) {
    var mod = 10, mg = 4, lado = (q.tamano + mg * 2) * mod, alto = lado + 60;
    var cv = document.createElement('canvas'); cv.width = lado; cv.height = alto;
    var x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, lado, alto); x.fillStyle = '#000';
    for (var i = 0; i < q.tamano; i++) for (var j = 0; j < q.tamano; j++) if (q.modulos[i][j]) x.fillRect((j + mg) * mod, (i + mg) * mod, mod, mod);
    x.font = '600 22px "IBM Plex Sans", sans-serif'; x.textAlign = 'center'; x.fillStyle = '#1F242B';
    x.fillText(nombre || 'Mi terreno', lado / 2, lado + 18);
    x.font = '15px "IBM Plex Sans", sans-serif'; x.fillStyle = '#6A6357';
    x.fillText('Ábrelo con TopoTerreno', lado / 2, lado + 44);
    return new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
  }

  function escanear() { Escaner.abrir(function (texto) { if (!abrirEnlace(texto)) TT.aviso('Ese código no es de un terreno de TopoTerreno.', 5000); }); }
  function pegar() {
    var c = TT.ventana(TT.cabecera('Pegar un enlace') + '<label class="campo">Enlace del terreno<textarea id="pg-texto" placeholder="https://…#TT1*…"></textarea></label>' +
      '<div class="acciones"><button class="btn principal ancho" id="pg-abrir">Abrir</button></div>');
    c.querySelector('#pg-abrir').onclick = function () { var t = c.querySelector('#pg-texto').value; if (abrirEnlace(t)) TT.cerrarVentana(); };
  }

  function alTocar(p, toque) {
    if (toque && toque.capa === 'terreno') irA(toque.indice);
  }

  // Cada posición (una por segundo) solo cambia lo que depende de ella, no toda la hoja: así un toque en un botón no
  // se pierde porque la hoja se rehizo justo debajo del dedo.
  var ultimoPinte = 0, ultimoVivo = null;
  function vivo(html) { ultimoVivo = html; return '<div id="tr-vivo">' + html + '</div>'; }
  document.addEventListener('tt:posicion', function () {
    if (TT.modoActual !== 'terreno' || !actual || vista === 'aqui') return;
    var ahora = Date.now(); if (ahora - ultimoPinte < 900) return; ultimoPinte = ahora;
    var v = vertices();
    if (vista === 'lista') { distanciasLista(v); return; }
    var el = TT.$('#tr-vivo'), html = vista === 'mojonera' && objetivo != null ? guiaMojonera(v) : lineaEstado(v);
    if (!el) { mostrar(); return; }
    if (html === ultimoVivo) return;
    ultimoVivo = html; el.innerHTML = html;
    TT.croquis.ajustarMargen();
  });
  /** En la lista de mojoneras: solo las distancias (el orden se queda como estaba al abrirla, para no mover los botones). */
  function distanciasLista(v) {
    var p = yo(); if (!p) return;
    TT.$$('#hoja-contenido [data-i]').forEach(function (b) {
      var q = v[+b.dataset.i], s = b.querySelector('.num'); if (!q || !s) return;
      var t = TT.metros(T.distancia(p, q)); if (s.textContent !== t) s.textContent = t;
    });
  }
  document.addEventListener('tt:rumbo', function () {
    if (TT.modoActual !== 'terreno' || vista !== 'mojonera') return;
    var f = TT.$('.flecha-grande'), p = yo();
    if (f && p && objetivo != null) { var ind = indicaciones(p, vertices()[objetivo]); f.style.transform = 'rotate(' + (ind.giro || 0) + 'deg)'; }
  });
  document.addEventListener('tt:ajustes', function () { if (TT.modoActual === 'terreno') mostrar(); });

  TT.modo('terreno', {
    titulo: 'Mi terreno',
    entrar: function () {
      if (!actual) cargarActual();
      vista = 'terreno'; objetivo = null; estoyAqui = null;
      TT.croquis.reiniciar(); TT.croquis.alTocar = alTocar;
      mostrar(); TT.croquis.encuadrar();
    },
    alVolver: function () {
      if (!actual && actualTemporal) { actual = actualTemporal; actualTemporal = null; mostrar(); return false; }
      if (vista !== 'terreno' && actual) { vista = vista === 'aqui' ? 'mojonera' : vista === 'mojonera' ? 'lista' : 'terreno'; if (vista !== 'mojonera') objetivo = vista === 'lista' ? null : objetivo; mostrar(); return false; }
      return true;
    },
    salir: function () { TT.pantallaEncendida('mojonera', false); TT.croquis.alTocar = null; TT.croquis.sinYo = false; TT.croquis.capas.terreno = null; TT.croquis.capas.objetivo = null; actualTemporal = null; }
  });

  /** En el inicio: atajo al terreno guardado. */
  function pintarReciente() {
    var r = TT.$('#reciente'); if (!r) return;
    if (!actual) cargarActual();
    if (!actual) { r.hidden = true; return; }
    r.hidden = false;
    r.innerHTML = '<h3>Tu terreno</h3><button class="opcion" id="rec-abrir"><svg class="ico"><use href="#i-pin"/></svg><span><b>' + TT.esc(actual.nombre || 'Mi terreno') +
      '</b><small class="num" translate="no">' + TT.miles(T.superficie(vertices()), 1) + ' m² · ' + actual.vertices.length + ' vértices</small></span></button>';
    r.querySelector('#rec-abrir').onclick = function () { TT.ir('terreno'); };
  }
  document.addEventListener('tt:pantalla', function (ev) { if (ev.detail === 'inicio') pintarReciente(); });
  pintarReciente();

  /** Desde "Tus trabajos": abre ese terreno guardado. */
  function abrirGuardado(id) {
    var t = lista().filter(function (x) { return String(x.id) === String(id); })[0];
    if (!t) return;
    actual = t; TT.guardar(CLAVE_ACTUAL, t.id); TT.ir('terreno');
  }
  window.MiTerreno = { abrir: abrirGuardado, abrirEnlace: abrirEnlace, leerArchivo: leerArchivo, get actual() { return actual; },
    vertices: vertices, nombre: function () { return actual ? actual.nombre : ''; } };
})();
