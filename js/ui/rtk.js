/*
 * TopoTerreno · Conectar RTK (Pro) — window.RTK
 * Lo más corto posible:
 *   1. "Conectar RTK" → tocar el receptor (los que ya están emparejados por Bluetooth).
 *   2. Correcciones: "Mi receptor ya las recibe" (radio, base propia o su módem) o "Por internet (NTRIP)": caster,
 *      usuario y contraseña; se elige solo el punto de montaje más cercano (se puede cambiar).
 *   3. Una sola vez: en qué marco vienen las correcciones (para compararlo con el del plano).
 * Después se conecta solo cada vez que se abre la app.
 * Del receptor llegan líneas NMEA ($..GGA y $..GST, js/cogo/nmea.js); la posición pasa a TT.pos con TT.pos.desdeRtk.
 * Solo se aceptan puntos con RTK fijo (eso lo hace TT.pos.tomar).
 *
 * Puente con Android (se hace en la etapa de Android; mismo diseño que TopoPuntos):
 *   TopoAndroid.btDispositivos() → JSON [{nombre, direccion}]   TopoAndroid.btConectar(direccion)   TopoAndroid.btDesconectar()
 *   TopoAndroid.ntripConectar(JSON {host, puerto, montaje, usuario, clave, version, gga})   TopoAndroid.ntripDesconectar()
 *   TopoAndroid.ntripTabla(JSON {host, puerto, usuario, clave, version})  → responde con window.onNtripTabla(texto)
 *   Android llama: window.onBtEstado(estado, detalle)  estado = 'conectando' | 'conectado' | 'desconectado' | 'error'
 *                  window.onBtLinea(linea)              cada línea NMEA del receptor
 *                  window.onNtrip(estado, detalle)       'conectando' | 'conectado' | 'desconectado' | 'error'
 * En la PC (?prueba) hay un receptor de prueba que arma líneas GGA reales desde el GPS de prueba.
 */
(function () {
  'use strict';
  var COGO = window.COGO, NMEA = COGO.nmea;
  var CLAVE = 'topoterreno-rtk';
  var CALIDAD = { 4: 'rtk-fijo', 5: 'rtk-flotante', 2: 'dgps', 9: 'dgps', 1: 'autonomo' };
  // σ por coordenada cuando el receptor no manda GST (valores típicos de los fabricantes)
  var SIGMA = { 'rtk-fijo': 0.01, 'rtk-flotante': 0.25, dgps: 0.6, autonomo: 1.5 };
  var estado = 'desconectado', ntripEstado = 'desconectado', gst = null, ultimaGGA = '', prueba = null;

  function cfg() { return TT.leer(CLAVE, null); }
  function guardarCfg(c) { TT.guardar(CLAVE, c); }
  function puente(nombre) { return window.TopoAndroid && typeof window.TopoAndroid[nombre] === 'function'; }
  function marco() { var c = cfg(); return c && c.marco ? c.marco : null; }

  // ---------- líneas del receptor ----------
  function alLinea(linea) {
    linea = String(linea || '').trim();
    if (NMEA.verificar(linea) === false) return;            // suma de verificación mala: se ignora
    var s = NMEA.leerGST(linea);
    if (s) { gst = s; return; }
    var g = NMEA.leerGGA(linea);
    if (!g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon) || !g.calidad) return;
    ultimaGGA = linea;
    var calidad = CALIDAD[g.calidad] || 'autonomo';
    var sigma = gst && Number.isFinite(gst.sigmaLat) && Number.isFinite(gst.sigmaLon) ? Math.sqrt((gst.sigmaLat * gst.sigmaLat + gst.sigmaLon * gst.sigmaLon) / 2) : SIGMA[calidad];
    TT.pos.desdeRtk({ lat: g.lat, lon: g.lon, alt: g.altitud, sigma: sigma, precision: sigma * 2.45, calidad: calidad, fuente: 'rtk',
      satelites: g.satelites, edad: g.edad, hora: Date.now() });
  }
  function alEstado(e, detalle) {
    estado = e;
    if (e === 'conectado') {
      TT.pos.cambiarFuente('rtk');
      var c = cfg();
      if (c && c.correcciones === 'ntrip' && c.ntrip) iniciarNtrip(c.ntrip);
      TT.aviso('Receptor conectado' + (c && c.dispositivo ? ': ' + c.dispositivo.nombre : '') + '.');
    } else if (e === 'desconectado' || e === 'error') {
      detenerNtrip();
      if (TT.pos.fuente === 'rtk') TT.pos.cambiarFuente(TT.prueba ? 'prueba' : 'telefono');
      if (e === 'error') TT.aviso(detalle || 'No se pudo conectar con el receptor. Revisa que esté encendido y cerca.', 6000);
    }
    document.dispatchEvent(new CustomEvent('tt:rtk', { detail: e }));
  }
  window.onBtLinea = alLinea;
  window.onBtEstado = alEstado;
  window.onNtrip = function (e, detalle) {
    ntripEstado = e;
    if (e === 'error') TT.aviso('Correcciones: ' + (detalle || 'no se pudo conectar al caster.'), 6000);
    document.dispatchEvent(new CustomEvent('tt:rtk', { detail: estado }));
  };

  // ---------- conectar ----------
  function conectarA(d) {
    var c = cfg() || {};
    c.dispositivo = d; guardarCfg(c);
    alEstado('conectando');
    if (d.prueba) return receptorPrueba(true);
    try { window.TopoAndroid.btConectar(d.direccion); } catch (e) { alEstado('error', e.message); }
  }
  function desconectar() {
    if (prueba) receptorPrueba(false);
    else if (puente('btDesconectar')) try { window.TopoAndroid.btDesconectar(); } catch (e) { /* ya estaba */ }
    alEstado('desconectado');
  }
  function iniciarNtrip(n) {
    ntripEstado = 'conectando';
    if (prueba) { setTimeout(function () { window.onNtrip('conectado'); }, 600); return; }
    if (!window.Internet.hay()) { window.onNtrip('error', 'necesitas internet para recibirlas.'); return; }
    try { window.TopoAndroid.ntripConectar(JSON.stringify(Object.assign({}, n, { gga: ultimaGGA }))); } catch (e) { window.onNtrip('error', e.message); }
  }
  function detenerNtrip() {
    if (ntripEstado === 'desconectado') return;
    ntripEstado = 'desconectado';
    if (puente('ntripDesconectar')) try { window.TopoAndroid.ntripDesconectar(); } catch (e) { /* ya estaba */ }
  }

  /** Paso 1: el receptor. */
  function conectar() {
    if (!Pro.pedir('Conectar un receptor RTK')) return;
    if (estado === 'conectado') return ventanaConectado();
    var lista = [];
    if (puente('btDispositivos')) { try { lista = JSON.parse(window.TopoAndroid.btDispositivos()) || []; } catch (e) { lista = []; } }
    if (TT.prueba) lista.push({ nombre: 'Receptor de prueba', direccion: 'prueba', prueba: true });
    var h = TT.cabecera('Conectar RTK');
    if (!lista.length) {
      h += puente('btDispositivos') ?
        '<p>No hay receptores emparejados. Enciende tu receptor y emparéjalo en los ajustes de Bluetooth del teléfono; luego vuelve aquí.</p>' :
        '<p>El receptor RTK se conecta por Bluetooth en la app de Android.</p>';
      TT.ventana(h); return;
    }
    h += '<p class="sub">Toca tu receptor.</p><div class="menu-lista">' + lista.map(function (d, i) {
      return '<button data-i="' + i + '"><svg class="ico"><use href="#i-sat"/></svg><span><b>' + TT.esc(d.nombre || d.direccion) + '</b>' +
        (d.prueba ? '<br><small class="discreto">Solo para probar en la PC.</small>' : '') + '</span></button>';
    }).join('') + '</div><p class="discreto">¿No aparece? Emparéjalo primero en los ajustes de Bluetooth del teléfono.</p>';
    var c = TT.ventana(h);
    c.querySelectorAll('[data-i]').forEach(function (b) {
      b.onclick = function () {
        var d = lista[+b.dataset.i], g = cfg();
        if (g && g.correcciones && g.marco) { TT.cerrarVentana(); conectarA(d); return; }
        pasoCorrecciones(d);
      };
    });
  }

  /** Paso 2: de dónde salen las correcciones. */
  function pasoCorrecciones(d) {
    var c = TT.ventana(TT.cabecera('Correcciones') +
      '<p class="sub">El receptor necesita correcciones para dar centímetros.</p><div class="menu-lista">' +
      '<button id="rtk-propias"><svg class="ico"><use href="#i-sat"/></svg><span><b>Mi receptor ya las recibe</b><br><small class="discreto">Por radio, de tu base o con su propio módem.</small></span></button>' +
      '<button id="rtk-ntrip" data-internet><svg class="ico"><use href="#i-sat"/></svg><span><b>Por internet (NTRIP)</b><br><small class="discreto">De una red o una base por internet. Usa los datos del teléfono.</small></span></button>' +
      '</div>');
    c.querySelector('#rtk-propias').onclick = function () { pasoMarco(d, { correcciones: 'receptor' }); };
    c.querySelector('#rtk-ntrip').onclick = function () { pasoNtrip(d); };
  }
  function pasoNtrip(d) {
    var n = (cfg() || {}).ntrip || {};
    var c = TT.ventana(TT.cabecera('Correcciones por internet') +
      '<label class="campo">Caster (dirección)<input id="nt-host" autocapitalize="off" spellcheck="false" placeholder="por ejemplo rtk2go.com" value="' + TT.esc(n.host || '') + '"></label>' +
      '<div class="rejilla"><label class="campo">Usuario<input id="nt-usuario" autocapitalize="off" spellcheck="false" value="' + TT.esc(n.usuario || '') + '"></label>' +
      '<label class="campo">Contraseña<input id="nt-clave" type="password" value="' + TT.esc(n.clave || '') + '"></label></div>' +
      '<details class="lados"><summary>Más opciones</summary><div class="rejilla"><label class="campo">Puerto<input id="nt-puerto" inputmode="numeric" value="' + TT.esc(n.puerto || 2101) + '"></label>' +
      '<label class="campo">Punto de montaje<input id="nt-montaje" autocapitalize="off" spellcheck="false" placeholder="se elige solo" value="' + TT.esc(n.montaje || '') + '"></label></div></details>' +
      '<p class="discreto" id="nt-estado"></p>' +
      '<div class="acciones"><button class="btn principal ancho" id="nt-sig" data-internet>Siguiente</button></div>');
    c.querySelector('#nt-sig').onclick = function () {
      var dat = { host: c.querySelector('#nt-host').value.trim(), puerto: c.querySelector('#nt-puerto').value.trim() || 2101,
        usuario: c.querySelector('#nt-usuario').value.trim(), clave: c.querySelector('#nt-clave').value, montaje: c.querySelector('#nt-montaje').value.trim(), version: '2' };
      try { window.NTRIP.peticion(dat); } catch (e) { return TT.aviso(e.message, 5000); }
      if (dat.montaje) return pasoMarco(d, { correcciones: 'ntrip', ntrip: dat });
      var est = c.querySelector('#nt-estado'); est.textContent = 'Buscando el punto de montaje más cercano…';
      pedirTabla(dat, function (err, montajes) {
        if (err) { est.textContent = err; return; }
        var p = TT.pos.ultimo, orden = window.NTRIP.masCercanos(montajes.filter(function (m) { return !/^RTCM ?2/i.test(m.formato || ''); }), p && p.lat, p && p.lon);
        if (!orden.length) { est.textContent = 'El caster no tiene puntos de montaje. Escríbelo en "Más opciones".'; return; }
        dat.montaje = orden[0].montaje; dat.km = orden[0].km;
        pasoMarco(d, { correcciones: 'ntrip', ntrip: dat });
      });
    };
  }
  function pedirTabla(dat, listo) {
    if (prueba || (TT.prueba && !puente('ntripTabla'))) {
      return setTimeout(function () {
        listo(null, window.NTRIP.leerTabla('STR;LEJANO;Lejano;RTCM 3.2;;2;GPS+GLO;RED;MEX;19.40;-99.10;1;0;;none;B;N;9600;\r\n' +
          'STR;CERCA01;Cerca;RTCM 3.2;;2;GPS+GLO+GAL;RED;MEX;16.76;-93.12;1;0;;none;B;N;9600;\r\nENDSOURCETABLE'));
      }, 500);
    }
    if (!puente('ntripTabla')) return listo('La conexión con el caster se hace en la app de Android.');
    window.onNtripTabla = function (texto) {
      window.onNtripTabla = null;
      var r = window.NTRIP.leerRespuesta(String(texto || '').split(/\r?\n/)[0]);
      if (r.tipo === 'sinPermiso') return listo('El caster no aceptó el usuario o la contraseña.');
      if (r.tipo !== 'tabla') return listo(r.mensaje || 'El caster no mandó la lista de puntos de montaje.');
      listo(null, window.NTRIP.leerTabla(texto));
    };
    try { window.TopoAndroid.ntripTabla(JSON.stringify(dat)); } catch (e) { listo(e.message); }
  }

  /** Paso 3 (una sola vez): el marco de las correcciones. */
  function pasoMarco(d, c) {
    var actual = marco();
    var v = TT.ventana(TT.cabecera('¿En qué marco vienen las correcciones?') +
      '<p class="sub">Lo dice tu red o tu base. Se pregunta una sola vez y sirve para compararlo con el marco de tu plano.</p>' +
      (c.ntrip && c.ntrip.montaje ? '<div class="resultado" translate="no"><b>' + TT.esc(c.ntrip.montaje) + '</b><small>punto de montaje' +
        (Number.isFinite(c.ntrip.km) ? ', a ' + Math.round(c.ntrip.km) + ' km' : '') + '</small></div>' : '') +
      '<label class="campo">Marco<select id="rtk-marco"><option value="">No lo sé</option>' +
      COGO.marcos.LISTA.filter(function (m) { return m.tipo !== 'local'; }).map(function (m) {
        return '<option value="' + m.id + '"' + (m.id === actual ? ' selected' : '') + '>' + TT.esc(m.nombre) + '</option>';
      }).join('') + '</select></label>' +
      '<div class="acciones"><button class="btn principal ancho" id="rtk-listo">Conectar</button></div>');
    v.querySelector('#rtk-listo').onclick = function () {
      var g = cfg() || {};
      g.correcciones = c.correcciones; g.ntrip = c.ntrip || g.ntrip || null; g.marco = v.querySelector('#rtk-marco').value || null;
      guardarCfg(g);
      TT.cerrarVentana(); conectarA(d);
    };
  }

  function ventanaConectado() {
    var c = cfg() || {}, p = TT.pos.ultimo;
    var v = TT.ventana(TT.cabecera('Receptor RTK') +
      '<div class="resultado" translate="no"><b>' + TT.esc(TT.pos.textoPrecision()) + '</b><small>' + TT.esc(c.dispositivo ? c.dispositivo.nombre : 'Receptor') +
      (p && p.satelites ? ' · ' + p.satelites + ' satélites' : '') + '</small></div>' +
      '<ul class="lista"><li><span class="crece">Correcciones</span><small>' + (c.correcciones === 'ntrip' ?
        'Por internet: ' + TT.esc(c.ntrip && c.ntrip.montaje || '') + ' (' + textoNtrip() + ')' : 'Las recibe el receptor') + '</small></li>' +
      '<li><span class="crece">Marco</span><small>' + TT.esc(c.marco ? (COGO.marcos.leer(c.marco) || {}).nombre || c.marco : 'No lo sé') + '</small></li></ul>' +
      '<div class="acciones"><button class="btn" id="rtk-cambiar">Cambiar correcciones</button><button class="btn principal" id="rtk-desconectar">Desconectar</button></div>');
    v.querySelector('#rtk-desconectar').onclick = function () { TT.cerrarVentana(); desconectar(); TT.aviso('Receptor desconectado. Ahora se usa el GPS del teléfono.'); };
    v.querySelector('#rtk-cambiar').onclick = function () { pasoCorrecciones(c.dispositivo || {}); };
  }
  function textoNtrip() { return { conectado: 'recibiendo', conectando: 'conectando…', error: 'con error', desconectado: 'sin conexión' }[ntripEstado]; }

  // ---------- receptor de prueba (solo en la PC) ----------
  function dos(n, a) { return String(n).padStart(a || 2, '0'); }
  /** Línea GGA válida (con suma de verificación) como la manda un receptor. */
  function gga(lat, lon, alt, calidad, sats) {
    var d = new Date(), hora = dos(d.getUTCHours()) + dos(d.getUTCMinutes()) + dos(d.getUTCSeconds()) + '.00';
    function gm(v, g) { var a = Math.abs(v), gr = Math.floor(a), m = (a - gr) * 60; return dos(gr, g) + (m < 10 ? '0' : '') + m.toFixed(8); }
    var cuerpo = 'GNGGA,' + hora + ',' + gm(lat, 2) + ',' + (lat < 0 ? 'S' : 'N') + ',' + gm(lon, 3) + ',' + (lon < 0 ? 'W' : 'E') + ',' +
      calidad + ',' + sats + ',0.8,' + alt.toFixed(3) + ',M,0.000,M,' + (calidad >= 4 ? '1.0,0001' : ',');
    var x = 0; for (var i = 0; i < cuerpo.length; i++) x ^= cuerpo.charCodeAt(i);
    return '$' + cuerpo + '*' + x.toString(16).toUpperCase().padStart(2, '0');
  }
  function receptorPrueba(si) {
    if (!si) { if (prueba) clearInterval(prueba.t); prueba = null; return; }
    prueba = { inicio: Date.now() };
    setTimeout(function () { alEstado('conectado'); }, 400);
    prueba.t = setInterval(function () {
      var s = TT.pos.simulada; if (!s || estado !== 'conectado') return;
      var seg = (Date.now() - prueba.inicio) / 1000, c = cfg() || {};
      var listas = c.correcciones !== 'ntrip' || ntripEstado === 'conectado';
      // como un receptor real: autónomo, luego flotante y al final fijo
      var q = !listas || seg < 2 ? 1 : seg < 4 ? 5 : 4;
      alLinea(gga(s.lat, s.lon, 500, q, 18));
    }, 1000);
  }

  // ---------- se conecta solo al abrir ----------
  function auto() {
    var c = cfg();
    if (!c || !c.dispositivo || !c.correcciones || !Pro.activo()) return;
    if (c.dispositivo.prueba) { if (TT.prueba) conectarA(c.dispositivo); return; }
    if (puente('btConectar')) conectarA(c.dispositivo);
  }
  setTimeout(auto, 800);

  window.RTK = {
    conectar: conectar, desconectar: desconectar, marco: marco,
    get estado() { return estado; }, get ntrip() { return ntripEstado; },
    _alLinea: alLinea, _gga: gga
  };
})();
