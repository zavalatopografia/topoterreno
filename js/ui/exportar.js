/*
 * TopoTerreno · Exportar
 * 1. ¿De dónde? De tus archivos (KML, CSV o TXT, DXF, LandXML, respaldo) o del historial de la app (Mi terreno,
 *    lo que mediste, mediciones guardadas).
 * 2. ¿A qué formato? Agrupados por para qué sirven, como en las apps de mapas:
 *    para ver o imprimir (reporte en PDF), para programas de topografía (CSV, DXF, LandXML) y para mapas
 *    (KML, KMZ con las fotos tomadas en el terreno, GPX, Shapefile, GeoJSON). Sirve también para solo cambiar un archivo de formato.
 *    KML, GeoJSON y GPX van en latitud y longitud: necesitan la zona UTM. Si el archivo no la dice, se pide (no se
 *    adivina); lo medido con cinta no tiene ubicación en el mapa. El reporte (js/lib/reporte-terreno.js) y el
 *    Shapefile (js/lib/shp.js) no la necesitan.
 * Aquí viven también, para Dividir, la lista de terrenos de la app (TT.terrenosDeLaApp) y abrir uno de un archivo
 * (TT.abrirTerreno). La fórmula de cada formato está en js/lib/exportar.js.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, X = TTLIB.exportar;
  var CLAVE = 'topoterreno-exportar';

  // ---------- de dónde sale el terreno (también lo usa Dividir) ----------
  function deMedicion(m, nombre, fecha) {
    if (!m || !m.puntos || !m.puntos.length || (m.cerrada === false && m.puntos.length < 2)) return null;
    var orden = m.orden || m.puntos.map(function (_, i) { return i; });
    var v = orden.map(function (i) { var p = m.puntos[i]; return { e: p.e, n: p.n, z: p.z, etiqueta: p.nombre || String(i + 1) }; });
    return { tipo: 'medicion', nombre: nombre, fecha: fecha, vertices: v, cerrada: !!m.cerrada, zona: m.tipo === 'cinta' ? null : m.zona, gps: m.tipo !== 'cinta', local: m.tipo === 'cinta' };
  }
  function mismo(a, b) { return a.length === b.length && a.every(function (p, i) { return Math.abs(p.e - b[i].e) < 1e-6 && Math.abs(p.n - b[i].n) < 1e-6; }); }
  /** Los terrenos que ya tiene la app. soloCerrados: solo los que forman un terreno (para Dividir). */
  function terrenosDeLaApp(soloCerrados) {
    var l = [];
    if (window.MiTerreno && MiTerreno.actual) {
      var v = MiTerreno.vertices().map(function (q) { return { e: q.e, n: q.n, etiqueta: q.etiqueta }; });
      var a = MiTerreno.actual;
      l.push({ tipo: 'terreno', nombre: a.nombre || 'Mi terreno', vertices: v, cerrada: true, zona: a.zona ? { zona: a.zona, hemisferio: a.hemisferio } : null, marco: a.marco || null, gps: false, local: !a.zona });
    }
    var actual = deMedicion(TT.leer('topoterreno-medir-actual', null), 'Lo que mediste', null);
    if (actual) l.push(actual);
    TT.leer('topoterreno-mediciones', []).slice(0, 6).forEach(function (r) {
      var x = deMedicion(r.medicion, 'Medición guardada', r.fecha);
      if (x && !(actual && mismo(actual.vertices, x.vertices))) l.push(x);
    });
    return l.filter(function (o) { return !soloCerrados || (o.cerrada && o.vertices.length >= 3); });
  }
  /** Abre un archivo con el selector y regresa el terreno con listo(fuente). minimo = cuántas esquinas pide. */
  function abrirTerreno(listo, minimo, para) {
    var inp = TT.$('#abrir-archivo'), L = TTLIB.lectorTerreno;
    inp.onchange = function () {
      var f = inp.files[0]; inp.value = '';
      if (!f) return;
      var lector = new FileReader();
      lector.onload = function () { leer(f.name, String(lector.result)); };
      lector.onerror = function () { TT.aviso('No se pudo leer el archivo.'); };
      lector.readAsText(f);
    };
    inp.click();
    function leer(nombre, texto, op) {
      var r;
      try { r = L.leer(nombre, texto, op); } catch (e) { TT.aviso(e.message, 7000); return; }
      if (r.orden === 'PNEZD supuesto' && !op) {   // CSV sin encabezados: el orden de las columnas no se adivina
        var c = TT.ventana(TT.cabecera('¿En qué orden vienen las columnas?') +
          '<p class="discreto">El archivo no lo dice. Si no sabes, prueba uno: si el dibujo sale volteado, era el otro.</p>' +
          '<div class="menu-lista"><button data-orden="PNEZD">Punto, Norte, Este (PNEZD)</button><button data-orden="PENZD">Punto, Este, Norte (PENZD)</button></div>');
        c.querySelectorAll('[data-orden]').forEach(function (b) { b.onclick = function () { TT.cerrarVentana(); leer(nombre, texto, { orden: b.dataset.orden }); }; });
        return;
      }
      var v = r.vertices.map(function (q, i) { return { e: q.e, n: q.n, z: q.z, etiqueta: q.etiqueta || String(i + 1) }; });
      if (v.length < (minimo || 1)) { TT.aviso('El archivo necesita al menos ' + minimo + ' esquinas' + (para ? ' para ' + para : '') + '.', 6000); return; }
      if (v.length >= 3 && T.seCruza(v)) { var o = T.unirPuntos(v); if (o) v = o.map(function (i) { return v[i]; }); }
      if (r.aviso) TT.aviso(r.aviso, 6000);
      listo({ tipo: 'archivo', nombre: r.nombre || nombre.replace(/\.[^.]+$/, ''), vertices: v, cerrada: v.length >= 3, gps: false, local: false,
        zona: r.zona ? { zona: r.zona, hemisferio: r.hemisferio } : null, marco: r.marco || null });
    }
  }
  TT.terrenosDeLaApp = terrenosDeLaApp;
  TT.abrirTerreno = abrirTerreno;

  // ---------- formatos ----------
  var FORMATOS = [
    { id: 'pdf', grupo: 'Para ver o imprimir', nombre: 'Reporte en PDF', desc: 'Dibujo con medidas, superficie, rumbos y coordenadas', ext: 'pdf', mime: 'application/pdf', ico: 'reporte' },
    { id: 'csv', grupo: 'Para programas de topografía', nombre: 'CSV', desc: 'Puntos para Excel, TopoPuntos o Civil 3D', ext: 'csv', mime: 'text/csv' },
    { id: 'dxf', grupo: 'Para programas de topografía', nombre: 'DXF', desc: 'Para AutoCAD y Civil 3D', ext: 'dxf', mime: 'application/dxf' },
    { id: 'landxml', grupo: 'Para programas de topografía', nombre: 'LandXML', desc: 'Para Civil 3D, Carlson y otros', ext: 'xml', mime: 'application/xml' },
    { id: 'kml', grupo: 'Para mapas', nombre: 'KML', desc: 'Para ver el terreno en Google Earth', ext: 'kml', mime: 'application/vnd.google-earth.kml+xml', zona: true, ico: 'pin' },
    { id: 'kmz', grupo: 'Para mapas', nombre: 'KMZ con fotos', desc: 'Google Earth con el terreno y las fotos que tomaste ahí', ext: 'kmz', mime: 'application/vnd.google-earth.kmz', zona: true, ico: 'pin' },
    { id: 'gpx', grupo: 'Para mapas', nombre: 'GPX', desc: 'Para llegar a las esquinas con un GPS de mano o apps de mapas', ext: 'gpx', mime: 'application/gpx+xml', zona: true, ico: 'pin' },
    { id: 'shp', grupo: 'Para mapas', nombre: 'Shapefile', desc: 'Para QGIS, ArcGIS y catastro (en .zip)', ext: 'zip', mime: 'application/zip', ico: 'pin' },
    { id: 'geojson', grupo: 'Para mapas', nombre: 'GeoJSON', desc: 'Para QGIS y mapas web', ext: 'geojson', mime: 'application/geo+json', zona: true, ico: 'pin' }
  ];
  /** "15N", "19 S" → {zona, hemisferio}; letras de banda MGRS (15Q) no: la S sería ambigua. */
  function leerZona(t) {
    var m = String(t || '').trim().toUpperCase().match(/^(\d{1,2})\s*([NS])$/);
    if (!m || +m[1] < 1 || +m[1] > 60) return null;
    return { zona: +m[1], hemisferio: m[2] };
  }

  var d = { paso: 'origen', fuente: null, zona: '' };
  function guardar() { TT.guardar(CLAVE, d); }

  function pintar() {
    var c = TT.croquis, f = d.fuente;
    c.capas.reparto = null;
    c.zona = f && f.zona ? f.zona : null;
    c.sinYo = !f || !f.zona;
    c.capas.terreno = f && f.vertices.length >= 3 && f.cerrada !== false ? { vertices: f.vertices } : null;
    c.redibujar();
  }
  function cab(titulo, atras) {
    return '<div class="fila">' + (atras ? '<button class="icono-btn" id="ex-atras" aria-label="Atrás"><svg class="ico"><use href="#i-atras"/></svg></button>' : '') +
      '<h2 class="crece">' + titulo + '</h2></div>';
  }
  function render() {
    var h = d.paso === 'origen' ? hojaOrigen() : d.paso === 'historial' ? hojaHistorial() : hojaFormato();
    conectar(TT.hoja(h));
    pintar();
  }
  function hojaOrigen() {
    return cab('¿Qué quieres exportar?') + '<div class="menu-lista">' +
      '<button id="ex-archivo"><svg class="ico"><use href="#i-archivo"/></svg><span><b>De tus archivos</b><br><small class="discreto">KML, CSV o TXT, DXF o LandXML: para cambiarlo de formato</small></span></button>' +
      '<button id="ex-historial"><svg class="ico"><use href="#i-regla"/></svg><span><b>Del historial de la app</b><br><small class="discreto">Tu terreno o lo que mediste</small></span></button>' +
      '</div>' + notaMarca();
  }
  function hojaHistorial() {
    var l = terrenosDeLaApp(false);
    var h = cab('Del historial de la app', true);
    if (!l.length) return h + '<p class="discreto">Todavía no hay nada guardado. Mide un terreno en <b>Medir con GPS</b> o abre el plano de tu topógrafo con su QR.</p>';
    return h + '<div class="menu-lista">' + l.map(function (o, i) {
      return '<button data-fuente="' + i + '"><svg class="ico"><use href="#i-' + (o.tipo === 'terreno' ? 'pin' : 'regla') + '"/></svg><span><b>' + TT.esc(o.nombre) + '</b><br>' +
        '<small class="discreto num" translate="no">' + (o.cerrada && o.vertices.length >= 3 ? TT.miles(T.superficie(o.vertices), 1) + ' m² · ' : '') + o.vertices.length + ' puntos' + (o.fecha ? ' · ' + TT.fechaHora(o.fecha) : '') + '</small></span></button>';
    }).join('') + '</div>';
  }
  function hojaFormato() {
    var f = d.fuente, z = zonaFuente();
    var h = cab('¿A qué formato?', true) +
      '<p class="sub" translate="no"><b>' + TT.esc(f.nombre) + '</b> · ' + f.vertices.length + ' puntos' +
      (f.cerrada && f.vertices.length >= 3 ? ' · ' + TT.miles(T.superficie(f.vertices), 2) + ' m²' : '') + (f.zona ? ' · UTM ' + f.zona.zona + f.zona.hemisferio : '') + '</p>';
    if (!f.zona && !f.local) h += '<label class="campo">Zona UTM, para los formatos de mapas <small class="discreto">(el archivo no la dice)</small>' +
      '<input id="ex-zona" value="' + TT.esc(d.zona) + '" placeholder="15N" autocapitalize="characters" maxlength="4"></label>';
    var grupo = '';
    FORMATOS.forEach(function (x) {
      if (f.local && x.grupo === 'Para mapas') return;   // medido con cinta: no tiene ubicación en el mapa
      if (x.grupo !== grupo) { h += (grupo ? '</div>' : '') + '<p class="grupo-trabajos">' + x.grupo + '</p><div class="menu-lista">'; grupo = x.grupo; }
      var no = x.zona && !z, motivo = no ? 'Escribe la zona UTM arriba' : x.desc;
      h += '<button data-formato="' + x.id + '"' + (no ? ' disabled' : '') + '><svg class="ico"><use href="#i-' + (x.ico || 'archivo') + '"/></svg><span><b>' + x.nombre + '</b><br><small class="discreto">' + TT.esc(motivo) + '</small></span></button>';
    });
    h += '</div>';
    if (f.local) h += '<p class="grupo-trabajos">Para mapas</p><p class="discreto">Medido con cinta: no tiene ubicación en el mapa.</p>';
    return h;
  }
  function zonaFuente() {
    if (d.fuente.zona) return d.fuente.zona;
    if (d.fuente.local) return null;
    return leerZona(d.zona);
  }

  function conectar(c) {
    function en(sel, f) { var b = c.querySelector(sel); if (b) b.onclick = f; }
    en('#ex-atras', atras);
    en('#ex-archivo', function () { abrirTerreno(usar, 1); });
    en('#ex-historial', function () { d.paso = 'historial'; guardar(); render(); });
    var l = d.paso === 'historial' ? terrenosDeLaApp(false) : null;
    c.querySelectorAll('[data-fuente]').forEach(function (b) { b.onclick = function () { usar(l[+b.dataset.fuente]); }; });
    var z = c.querySelector('#ex-zona');
    if (z) z.oninput = function () {
      d.zona = z.value; guardar();
      var ok = !!leerZona(d.zona);
      FORMATOS.forEach(function (x) {
        if (!x.zona) return;
        var b = c.querySelector('[data-formato="' + x.id + '"]'); b.disabled = !ok;
        b.querySelector('small').textContent = ok ? x.desc : 'Escribe la zona UTM arriba';
      });
    };
    c.querySelectorAll('[data-formato]').forEach(function (b) { b.onclick = function () { exportar(b.dataset.formato); }; });
  }
  function usar(f) {
    d.fuente = f; d.paso = 'formato'; guardar();
    TT.croquis.reiniciar(); render(); TT.croquis.encuadrar(false);
  }
  function atras() {
    if (d.paso === 'origen') return false;
    d.paso = d.paso === 'formato' && d.fuente && d.fuente.tipo !== 'archivo' ? 'historial' : 'origen';
    if (d.paso === 'origen') d.fuente = null;
    guardar(); render(); return true;
  }

  function exportar(id) {
    var x = FORMATOS.filter(function (q) { return q.id === id; })[0], f = d.fuente, z = zonaFuente();
    var pts = f.vertices.map(function (p) { return { e: p.e, n: p.n, z: p.z, nombre: p.etiqueta }; });
    var pol = f.vertices.length >= 2 ? f.vertices.map(function (p) { return { e: p.e, n: p.n }; }) : [];
    var op = { nombre: f.nombre, poligono: pol, puntos: pts, cerrado: f.cerrada !== false };
    if (x.zona) { if (!z) return; op.zona = z.zona; op.hemisferio = z.hemisferio; }
    if (id === 'kmz') return kmzConFotos(op, f, x);
    try {
      var datos;
      if (id === 'pdf') {
        var como = f.local ? 'Medido con cinta' : f.gps ? 'Medido con GPS' : f.tipo === 'terreno' ? 'Del plano de tu topógrafo' : '';
        datos = new Blob([TTLIB.reporteTerreno.crear({ vertices: f.vertices, cerrada: f.cerrada !== false, nombre: f.nombre, local: f.local,
          zona: f.zona, como: como, fecha: f.fecha ? new Date(f.fecha) : new Date(), empresa: window.Empresa ? Empresa.datos() : null })], { type: x.mime });
      } else if (id === 'shp') {
        var base = String(f.nombre || 'terreno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') || 'terreno';
        // .prj solo si se sabe el marco: lo medido con el GPS del teléfono va en WGS 84; un plano, en el marco que diga
        var marco = f.gps ? 'WGS84' : ({ WGS84: 'WGS84', ITRF2008: 'ITRF2008', SIRGAS2000: 'SIRGAS2000', ETRS89: 'ETRS89', GDA2020: 'GDA2020' })[f.marco] || '';
        var prj = marco && f.zona ? SHP.prjUtm(marco, f.zona.zona, f.zona.hemisferio) : null;
        var capas = SHP.capas({ base: base, prj: prj, puntos: pts.map(function (p) { return { p: p.nombre, n: p.n, e: p.e, z: p.z, d: '' }; }),
          lineas: pts.length >= 2 ? [{ codigo: f.nombre || 'Terreno', indices: pts.map(function (_, i) { return i; }), cerrada: op.cerrado && pts.length >= 3 }] : [],
          texto: function (v) { return Number.isFinite(v) ? v.toFixed(3) : ''; } });
        datos = new Blob([SHP.zip(capas)], { type: x.mime });
      } else datos = id === 'csv' ? X.csv(pts) : X[id](op);
      TT.compartirArchivo(TT.nombreArchivo((f.nombre || 'terreno') + (id === 'shp' ? '-shapefile' : ''), x.ext), datos, x.mime);
    } catch (e) { TT.aviso(e.message, 6000); }
  }

  /** KMZ: el terreno y las fotos (de Fotos con datos) tomadas en él o a menos de 100 m de su orilla. */
  function kmzConFotos(op, f, x) {
    var U = COGO.utm, MARGEN = 100;
    var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    f.vertices.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
    var cerca = function (d) {
      if (!Number.isFinite(d.lat) || !Number.isFinite(d.lon)) return false;
      try {
        var u = U.geograficasAUtm(d.lat, d.lon, { zona: op.zona });
        if (u.hemisferio !== op.hemisferio) return false;
        return u.este >= mine - MARGEN && u.este <= maxe + MARGEN && u.norte >= minn - MARGEN && u.norte <= maxn + MARGEN;
      } catch (e) { return false; }
    };
    (window.Fotos && Fotos.todas ? Fotos.todas() : Promise.resolve([])).catch(function () { return []; }).then(function (todas) {
      var elegidas = todas.filter(function (q) { return cerca(q.datos); });
      return Promise.all(elegidas.map(function (q, i) {
        return q.blob.arrayBuffer().then(function (b) {
          return { archivo: 'files/' + (i + 1) + '-' + q.nombre, jpeg: new Uint8Array(b), lat: q.datos.lat, lon: q.datos.lon,
            titulo: TT.fechaHora(q.datos.fecha), texto: q.datos.nota || q.datos.cercano || '' };
        });
      }));
    }).then(function (fotos) {
      op.fotos = fotos;
      var zip = SHP.zip(X.kmz(op));
      TT.compartirArchivo(TT.nombreArchivo(f.nombre || 'terreno', x.ext), new Blob([zip], { type: x.mime }), x.mime);
      TT.aviso(fotos.length ? 'Con ' + fotos.length + (fotos.length === 1 ? ' foto' : ' fotos') + ' de este lugar.' : 'No hay fotos tomadas en este terreno: va solo el terreno.', 5000);
    }).catch(function (e) { TT.aviso(e.message, 6000); });
  }

  /** Para Medir: abre Exportar con lo que se acaba de medir. */
  window.Exportar = { con: function (fuente) { d = { paso: 'formato', fuente: fuente, zona: '' }; guardar(); TT.ir('exportar'); } };

  TT.modo('exportar', {
    titulo: 'Exportar',
    entrar: function () {
      var g = TT.leer(CLAVE, null);
      if (g && g.paso) { d = Object.assign({ paso: 'origen', fuente: null, zona: '' }, g); if (!d.fuente && d.paso === 'formato') d.paso = 'origen'; }
      TT.croquis.reiniciar(); render(); TT.croquis.encuadrar(false);
    },
    alVolver: function () { return !atras(); },
    salir: function () { var c = TT.croquis; c.sinYo = false; c.capas.terreno = null; }
  });
})();
