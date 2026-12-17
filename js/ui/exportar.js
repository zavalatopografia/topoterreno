/*
 * TopoTerreno · Exportar = pasar un archivo a otro formato. Nada más.
 * 1. Eliges el archivo (se abre el selector en cuanto entras): KML, KMZ, GPX, GeoJSON, Shapefile (.zip o .shp), CSV o
 *    TXT, DXF (también en .zip), LandXML o un respaldo de TopoTerreno (js/lectores/terreno.js).
 * 2. Tocas el formato. Solo aparecen los que se pueden hacer con ese archivo; el suyo no aparece. Si para llegar hay
 *    que pasar por otro formato (descomprimir el KMZ, latitud y longitud ↔ UTM, pies → metros), se hace solo y un
 *    aviso chico arriba dice por dónde pasó, sin pedir nada.
 *    Los de mapas (KML, KMZ, GPX, GeoJSON, CSV con latitud y longitud) necesitan la zona UTM: si el archivo no la dice,
 *    hay un campo para escribirla (no se adivina) y esos formatos aparecen al escribirla; lo demás se puede hacer ya.
 *    En un CSV sin encabezados se lee Punto, Norte, Este (PNEZD, como Civil 3D) y, a la vista, un botón lo cambia a PENZD.
 * Medir también llega aquí con lo que se midió (Exportar.con), directo al paso 2.
 * Aquí viven también, para Dividir, la lista de terrenos de la app (TT.terrenosDeLaApp) y abrir uno de un archivo
 * (TT.abrirTerreno). La fórmula de cada formato está en js/lib/exportar.js.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, X = TTLIB.exportar;
  var CLAVE = 'topoterreno-exportar';

  // ---------- terrenos que ya tiene la app (los usa Dividir) ----------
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
  /**
   * Abre un archivo con el selector y regresa el terreno con listo(fuente). minimo = cuántas esquinas pide.
   * op.sinPreguntar: en un CSV sin encabezados no pregunta el orden de las columnas; lo lee como PNEZD y la fuente
   * trae releer('PENZD') para cambiarlo.
   */
  function abrirTerreno(listo, minimo, para, op) {
    op = op || {};
    var inp = TT.$('#abrir-archivo'), L = TTLIB.lectorTerreno;
    inp.onchange = function () {
      var f = inp.files[0]; inp.value = '';
      if (!f) return;
      var lector = new FileReader();
      lector.onload = function () { leer(f.name, new Uint8Array(lector.result)); };
      lector.onerror = function () { TT.aviso('No se pudo leer el archivo.'); };
      lector.readAsArrayBuffer(f);
    };
    inp.click();
    function leer(nombre, bytes, orden) {
      L.leerArchivo(nombre, bytes, orden ? { orden: orden } : undefined).then(function (r) {
        if (r.orden === 'PNEZD supuesto' && !orden && !op.sinPreguntar) {   // CSV sin encabezados: el orden de las columnas no se adivina
          var c = TT.ventana(TT.cabecera('¿En qué orden vienen las columnas?') +
            '<p class="discreto">El archivo no lo dice. Si no sabes, prueba uno: si el dibujo sale volteado, era el otro.</p>' +
            '<div class="menu-lista"><button data-orden="PNEZD">Punto, Norte, Este (PNEZD)</button><button data-orden="PENZD">Punto, Este, Norte (PENZD)</button></div>');
          c.querySelectorAll('[data-orden]').forEach(function (b) { b.onclick = function () { TT.cerrarVentana(); leer(nombre, bytes, b.dataset.orden); }; });
          return;
        }
        var v = r.vertices.map(function (q, i) { return { e: q.e, n: q.n, z: q.z, etiqueta: q.etiqueta || String(i + 1) }; });
        if (v.length < (minimo || 1)) { TT.aviso('El archivo necesita al menos ' + minimo + ' esquinas' + (para ? ' para ' + para : '') + '.', 6000); return; }
        var cerrada = r.cerrada != null ? r.cerrada : v.length >= 3;
        if (cerrada && v.length >= 3 && T.seCruza(v)) { var o = T.unirPuntos(v); if (o) v = o.map(function (i) { return v[i]; }); }
        if (r.aviso) TT.aviso(r.aviso, 6000);
        listo({ tipo: 'archivo', archivo: nombre, formato: r.formato, nombre: r.nombre || nombre.replace(/\.[^.]+$/, ''), vertices: v, cerrada: cerrada, gps: false, local: false,
          zona: r.zona ? { zona: r.zona, hemisferio: r.hemisferio } : null, marco: r.marco || null, geograficas: !!r.geograficas, pasos: r.pasos || [],
          pies: /pies/.test(r.aviso || ''), orden: r.orden === 'PNEZD supuesto' || r.orden === 'PENZD' ? (orden || 'PNEZD') : null,
          releer: function (otro) { leer(nombre, bytes, otro); } });
      }).catch(function (e) { TT.aviso(e.message, 7000); });
    }
  }
  TT.terrenosDeLaApp = terrenosDeLaApp;
  TT.abrirTerreno = abrirTerreno;

  // ---------- formatos ----------
  // de: el formato de origen que es este mismo (no aparece al convertir ese archivo). geo: va en latitud y longitud.
  var FORMATOS = [
    { id: 'pdf', grupo: 'Para ver o imprimir', nombre: 'Reporte en PDF', desc: 'Dibujo con medidas, superficie, rumbos y coordenadas', ext: 'pdf', mime: 'application/pdf', ico: 'reporte' },
    { id: 'pnezd', marca: 'C3D', grupo: 'Para programas de topografía', nombre: 'Civil 3D (PNEZD)', desc: 'Puntos para importar en Civil 3D: Punto, Norte, Este, Elevación, Descripción', ext: 'csv', mime: 'text/csv', sufijo: '-PNEZD' },
    { id: 'csv', grupo: 'Para programas de topografía', nombre: 'CSV', desc: 'Puntos con encabezados, para Excel y TopoPuntos', ext: 'csv', mime: 'text/csv', de: 'CSV' },
    { id: 'dxf', grupo: 'Para programas de topografía', nombre: 'DXF', desc: 'Dibujo para AutoCAD y Civil 3D', ext: 'dxf', mime: 'application/dxf', de: 'DXF' },
    { id: 'landxml', marca: 'XML', grupo: 'Para programas de topografía', nombre: 'LandXML', desc: 'Para Civil 3D, Carlson y otros', ext: 'xml', mime: 'application/xml', de: 'LandXML' },
    { id: 'kml', grupo: 'Para mapas', nombre: 'KML', desc: 'Para ver el terreno en Google Earth', ext: 'kml', mime: 'application/vnd.google-earth.kml+xml', geo: true, ico: 'pin', de: 'KML' },
    { id: 'kmz', grupo: 'Para mapas', nombre: 'KMZ con fotos', desc: 'Google Earth con el terreno y las fotos que tomaste ahí', ext: 'kmz', mime: 'application/vnd.google-earth.kmz', geo: true, ico: 'pin', de: 'KMZ' },
    { id: 'gpx', grupo: 'Para mapas', nombre: 'GPX', desc: 'Para llegar a las esquinas con un GPS de mano o apps de mapas', ext: 'gpx', mime: 'application/gpx+xml', geo: true, ico: 'pin', de: 'GPX' },
    { id: 'shp', marca: 'SHP', grupo: 'Para mapas', nombre: 'Shapefile', desc: 'Para QGIS, ArcGIS y catastro (en .zip)', ext: 'zip', mime: 'application/zip', ico: 'pin', de: 'Shapefile', sufijo: '-shapefile' },
    { id: 'geojson', marca: 'GEOJSON', grupo: 'Para mapas', nombre: 'GeoJSON', desc: 'Para QGIS y mapas web', ext: 'geojson', mime: 'application/geo+json', geo: true, ico: 'pin', de: 'GeoJSON' },
    { id: 'csvgeo', marca: 'CSV', grupo: 'Para mapas', nombre: 'CSV con latitud y longitud', desc: 'Para Google My Maps y Excel', ext: 'csv', mime: 'text/csv', geo: true, ico: 'pin', sufijo: '-latlon' },
    { id: 'json', marca: 'JSON', grupo: 'Para TopoTerreno', nombre: 'Respaldo de TopoTerreno', desc: 'Para abrirlo en otro teléfono con TopoTerreno', ext: 'json', mime: 'application/json', de: 'TopoTerreno' }
  ];
  /** "15N", "19 S" → {zona, hemisferio}; letras de banda MGRS (15Q) no: la S sería ambigua. */
  function leerZona(t) {
    var m = String(t || '').trim().toUpperCase().match(/^(\d{1,2})\s*([NS])$/);
    if (!m || +m[1] < 1 || +m[1] > 60) return null;
    return { zona: +m[1], hemisferio: m[2] };
  }

  var d = { paso: 'archivo', fuente: null, zona: '' };
  function guardar() { TT.guardar(CLAVE, { zona: d.zona }); }   // solo la zona escrita; el archivo no se guarda

  // ---------- la pantalla (propia, como el inicio: sin mapa) ----------
  var LEE = ['KML', 'KMZ', 'GPX', 'GeoJSON', 'Shapefile', 'CSV', 'TXT', 'DXF', 'LandXML'];
  /** Dibujo chico de la figura: dice de un vistazo qué archivo es. */
  function miniatura(v, cerrada) {
    if (!v || v.length < 2) return '<svg class="ex-mini" viewBox="0 0 48 48" aria-hidden="true"><use href="#i-archivo"/></svg>';
    var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    v.forEach(function (p) { mine = Math.min(mine, p.e); maxe = Math.max(maxe, p.e); minn = Math.min(minn, p.n); maxn = Math.max(maxn, p.n); });
    var lado = Math.max(maxe - mine, maxn - minn) || 1, k = 40 / lado, ox = 24 - (maxe - mine) * k / 2, oy = 24 - (maxn - minn) * k / 2;
    var pts = v.map(function (p) { return (ox + (p.e - mine) * k).toFixed(2) + ',' + (oy + (maxn - p.n) * k).toFixed(2); });
    var cerrar = cerrada !== false && v.length >= 3;
    return '<svg class="ex-mini" viewBox="0 0 48 48" aria-hidden="true">' +
      (cerrar ? '<polygon points="' + pts.join(' ') + '"/>' : '<polyline points="' + pts.join(' ') + '"/>') +
      pts.slice(0, 60).map(function (q) { var c = q.split(','); return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="1.6"/>'; }).join('') + '</svg>';
  }
  function cab() {
    var atras = d.desde === 'medir' ? 'Medir' : 'Inicio';
    return '<div class="inicio-cab"><button class="chip" id="ex-atras"><svg class="ico ch"><use href="#i-atras"/></svg><span>' + atras + '</span></button></div>' +
      '<h1 class="titulo-app" style="font-size:26px">Exportar</h1>';
  }
  function render() {
    var c = TT.$('#exportar-contenido');
    c.innerHTML = cab() + (d.paso === 'formato' && d.fuente ? hojaFormato() : hojaArchivo());
    conectar(c);
  }
  function hojaArchivo() {
    return '<p class="sub">Pasa un archivo a otro formato.</p>' +
      '<button class="ex-elegir" id="ex-archivo"><svg class="ico"><use href="#i-exportar"/></svg><b>Elegir archivo</b>' +
      '<span class="ex-formatos" translate="no">' + LEE.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</span></button>';
  }
  function hojaFormato() {
    var f = d.fuente, z = zonaFuente();
    var datos = [f.formato, f.vertices.length + ' puntos', f.cerrada !== false && f.vertices.length >= 3 ? TT.miles(T.superficie(f.vertices), 2) + ' m²' : '',
      f.zona ? 'UTM ' + f.zona.zona + f.zona.hemisferio : ''].filter(Boolean).join(' · ');
    var h = '<div class="ex-archivo">' + miniatura(f.vertices, f.cerrada) +
      '<span class="crece"><b translate="no">' + TT.esc(f.archivo || f.nombre) + '</b><small translate="no">' + TT.esc(datos) + '</small></span>' +
      (d.desde === 'medir' ? '' : '<button class="chip" id="ex-otro">Cambiar</button>') + '</div>';
    if (f.orden) h += '<div class="chips" role="group" aria-label="Orden de las columnas"><span class="discreto" style="align-self:center">Columnas:</span>' +
      '<button aria-pressed="' + (f.orden === 'PNEZD') + '" data-orden="PNEZD">Punto, Norte, Este</button>' +
      '<button aria-pressed="' + (f.orden === 'PENZD') + '" data-orden="PENZD">Punto, Este, Norte</button></div>';
    if (!f.zona && !f.local) h += '<label class="campo">Zona UTM <small class="discreto">(el archivo no la dice; solo para los formatos de mapas)</small>' +
      '<input id="ex-zona" value="' + TT.esc(d.zona) + '" placeholder="15N" autocapitalize="characters" maxlength="4"></label>';
    var grupo = '', faltaZona = false;
    FORMATOS.forEach(function (x) {
      if (x.de && x.de === f.formato) return;                 // su mismo formato
      if (x.geo && f.local) return;                          // medido con cinta: no tiene ubicación en el mapa
      if (x.geo && !z) { faltaZona = true; return; }         // aparece al escribir la zona
      if (x.grupo !== grupo) { h += (grupo ? '</div>' : '') + '<p class="grupo-trabajos">' + x.grupo + '</p><div class="opciones">'; grupo = x.grupo; }
      h += '<button class="opcion" data-formato="' + x.id + '"><span class="ex-ext" translate="no">' + (x.marca || x.ext.toUpperCase()) + '</span>' +
        '<span><b>' + x.nombre + '</b><small>' + TT.esc(x.desc) + '</small></span></button>';
    });
    h += '</div>';
    if (faltaZona) h += '<p class="discreto" style="margin-top:12px">Escribe la zona UTM y aparecen KML, KMZ, GPX, GeoJSON y CSV con latitud y longitud.</p>';
    if (f.local) h += '<p class="discreto" style="margin-top:12px">Medido con cinta: no tiene ubicación en el mapa.</p>';
    return h;
  }
  function zonaFuente() {
    if (!d.fuente) return null;
    if (d.fuente.zona) return d.fuente.zona;
    if (d.fuente.local) return null;
    return leerZona(d.zona);
  }

  function conectar(c) {
    function en(sel, f) { var b = c.querySelector(sel); if (b) b.onclick = f; }
    en('#ex-atras', function () {
      if (d.desde === 'medir') { atras(); return; }
      d.paso = 'archivo'; d.fuente = null; TT.volver();
    });
    en('#ex-archivo', elegir);
    en('#ex-otro', elegir);
    var z = c.querySelector('#ex-zona');
    if (z) z.oninput = function () {
      var antes = !!zonaFuente();
      d.zona = z.value; guardar();
      if (!!zonaFuente() !== antes) { render(); var n = TT.$('#ex-zona'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }
    };
    c.querySelectorAll('[data-orden]').forEach(function (b) {
      b.onclick = function () { if (b.dataset.orden !== d.fuente.orden && d.fuente.releer) d.fuente.releer(b.dataset.orden); };
    });
    c.querySelectorAll('[data-formato]').forEach(function (b) { b.onclick = function () { exportar(b.dataset.formato); }; });
  }
  function elegir() { abrirTerreno(usar, 1, null, { sinPreguntar: true }); }
  function usar(f) { d.fuente = f; d.paso = 'formato'; render(); window.scrollTo(0, 0); }
  /** Atrás dentro de Exportar: del formato al archivo (o a Medir, si de ahí vino). false = salir de Exportar. */
  function atras() {
    if (d.paso !== 'formato') return false;
    if (d.desde === 'medir') { d.desde = null; TT.ir('medir'); return true; }
    d.paso = 'archivo'; d.fuente = null; render(); return true;
  }

  /** Por qué formatos pasa el archivo para llegar al que se pidió (para el aviso de arriba). */
  function caminoDe(f, x, z) {
    var c = [];
    (f.pasos || []).forEach(function (p) { if (p === 'KMZ') c.push('KMZ', 'KML'); else if (p === 'zip') c.push('.zip'); });
    if (!c.length && f.formato) c.push(f.formato);
    if (f.pies) c.push('metros');
    if (f.geograficas && !x.geo && z) c.push('UTM ' + z.zona + z.hemisferio);
    if (!f.geograficas && x.geo && z) c.push('latitud y longitud');
    c.push(x.nombre.replace(/ con fotos$/, ''));
    return c.length > 2 ? c : null;   // directo: sin aviso
  }

  function exportar(id) {
    var x = FORMATOS.filter(function (q) { return q.id === id; })[0], f = d.fuente, z = zonaFuente();
    var pts = f.vertices.map(function (p) { return { e: p.e, n: p.n, z: p.z, nombre: p.etiqueta }; });
    var pol = f.vertices.length >= 2 ? f.vertices.map(function (p) { return { e: p.e, n: p.n }; }) : [];
    var op = { nombre: f.nombre, poligono: pol, puntos: pts, cerrado: f.cerrada !== false };
    if (x.geo) { if (!z) return; op.zona = z.zona; op.hemisferio = z.hemisferio; }
    var camino = caminoDe(f, x, z);
    if (camino) TT.avisoArriba('Se convirtió solo: ' + camino.join(' → '));
    if (id === 'kmz') return kmzConFotos(op, f, x);
    try {
      var datos;
      if (id === 'pdf') {
        var como = f.local ? 'Medido con cinta' : f.gps ? 'Medido con GPS' : f.tipo === 'terreno' ? 'Del plano de tu topógrafo' : '';
        datos = new Blob([TTLIB.reporteTerreno.crear({ vertices: f.vertices, cerrada: f.cerrada !== false, nombre: f.nombre, local: f.local,
          zona: f.zona || z, como: como, fecha: f.fecha ? new Date(f.fecha) : new Date(), empresa: window.Empresa ? Empresa.datos() : null })], { type: x.mime });
      } else if (id === 'shp') {
        var base = String(f.nombre || 'terreno').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_') || 'terreno';
        // .prj solo si se sabe el marco: lo medido con el GPS del teléfono va en WGS 84; un plano o archivo, en el marco que diga
        var zz = f.zona || z;
        var marco = f.gps ? 'WGS84' : ({ WGS84: 'WGS84', ITRF2008: 'ITRF2008', SIRGAS2000: 'SIRGAS2000', ETRS89: 'ETRS89', GDA2020: 'GDA2020' })[f.marco] || '';
        var prj = marco && zz ? SHP.prjUtm(marco, zz.zona, zz.hemisferio) : null;
        var capas = SHP.capas({ base: base, prj: prj, puntos: pts.map(function (p) { return { p: p.nombre, n: p.n, e: p.e, z: p.z, d: '' }; }),
          lineas: pts.length >= 2 ? [{ codigo: f.nombre || 'Terreno', indices: pts.map(function (_, i) { return i; }), cerrada: op.cerrado && pts.length >= 3 }] : [],
          texto: function (v) { return Number.isFinite(v) ? v.toFixed(3) : ''; } });
        datos = new Blob([SHP.zip(capas)], { type: x.mime });
      } else if (id === 'json') {
        var zj = f.zona || z;
        datos = TTLIB.lectorTerreno.respaldo({ nombre: f.nombre, zona: zj ? zj.zona : null, hemisferio: zj ? zj.hemisferio : null,
          marco: f.local ? 'LOCAL' : f.gps ? 'WGS84' : f.marco || null, vertices: f.vertices });
      } else datos = id === 'csv' ? X.csv(pts) : id === 'pnezd' ? X.pnezd(pts) : id === 'csvgeo' ? X.csvGeo(op) : X[id](op);
      TT.compartirArchivo(TT.nombreArchivo((f.nombre || 'terreno') + (x.sufijo || ''), x.ext), datos, x.mime);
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
  window.Exportar = { con: function (fuente) { d = { paso: 'formato', fuente: fuente, zona: (TT.leer(CLAVE, {}) || {}).zona || '', desde: 'medir' }; TT.ir('exportar', { conFuente: true }); } };

  TT.modo('exportar', {
    pantalla: 'exportar',
    entrar: function (op) {
      if (!op || !op.conFuente) {   // desde el inicio: siempre empieza en elegir el archivo, y se abre el selector ya
        d = { paso: 'archivo', fuente: null, zona: (TT.leer(CLAVE, {}) || {}).zona || '' };
        elegir();
      }
      render(); window.scrollTo(0, 0);
    },
    alVolver: function () { return !atras(); },
    salir: function () {}
  });
})();
