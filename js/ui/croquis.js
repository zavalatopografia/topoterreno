/*
 * TopoTerreno · croquis (window.TT.croquis)
 * Dibuja en un canvas, con el norte de la cuadrícula arriba: el terreno (linderos en azul marino y su área en azul
 * tenue), las mojoneras (cuadritos), lo que se va midiendo, las partes de Dividir, la posición propia (punto azul,
 * círculo de precisión y flechita naranja hacia donde mira el teléfono) y la línea al objetivo.
 * Fondo claro tipo papel por omisión; la persona lo cambia a negro (como AutoCAD) con el botón de la luna.
 * Se mueve arrastrando y se acerca con dos dedos o con la rueda del ratón.
 *
 * Cada modo llena TT.croquis.capas y pone TT.croquis.zona = {zona, hemisferio} (la cuadrícula en que se dibuja).
 */
(function () {
  'use strict';
  var COGO = window.COGO;
  var cv = document.getElementById('croquis'), ctx = cv.getContext('2d');
  var dpr = 1, W = 0, H = 0;
  var vista = { e: 0, n: 0, s: 2 }, hayVista = false, seguir = false;
  var margenAbajo = 0, margenHoja = 0, MARGEN_ARRIBA = 64;   // margenAbajo = la hoja más los botones del lado
  var pendiente = false;

  var TEMAS = {
    claro: { fondo: '#FBF8F3', rejilla: '#EFE8DC', tinta: '#1F242B', tenue: '#6A6357', linea: '#1A3D6B', area: 'rgba(26,61,107,.08)',
      punto: '#1A3D6B', puntoRelleno: '#FBF8F3', hot: '#C24E0C', yo: '#1A3D6B', yoArea: 'rgba(26,61,107,.12)', etiquetaFondo: 'rgba(251,248,243,.9)', rojo: '#B8243A' },
    oscuro: { fondo: '#000000', rejilla: '#1C232B', tinta: '#E8EDF3', tenue: '#8A949F', linea: '#7FB0F0', area: 'rgba(127,176,240,.10)',
      punto: '#E8EDF3', puntoRelleno: '#000000', hot: '#F26A1B', yo: '#7FB0F0', yoArea: 'rgba(127,176,240,.16)', etiquetaFondo: 'rgba(0,0,0,.75)', rojo: '#F07380' }
  };
  function tema() { return TEMAS[TT.ajustes().fondo === 'oscuro' ? 'oscuro' : 'claro']; }

  var capas = { terreno: null, medicion: null, objetivo: null, reparto: null };
  // Partes de "Dividir terreno": tintes tenues de la misma paleta (azul, arena, gris verdoso…)
  var TINTES = { claro: ['rgba(26,61,107,.13)', 'rgba(176,138,74,.16)', 'rgba(74,120,96,.14)', 'rgba(110,84,140,.12)', 'rgba(194,78,12,.10)', 'rgba(40,120,150,.13)'],
    oscuro: ['rgba(127,176,240,.20)', 'rgba(220,180,110,.20)', 'rgba(120,190,150,.18)', 'rgba(180,150,220,.18)', 'rgba(242,106,27,.16)', 'rgba(90,180,210,.18)'] };

  function medir() {
    dpr = window.devicePixelRatio || 1;
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function aPantalla(p) { return { x: W / 2 + (p.e - vista.e) * vista.s, y: centroY() - (p.n - vista.n) * vista.s }; }
  function aTerreno(x, y) { return { e: vista.e + (x - W / 2) / vista.s, n: vista.n - (y - centroY()) / vista.s }; }
  function centroY() { return MARGEN_ARRIBA + (H - MARGEN_ARRIBA - margenAbajo) / 2; }

  function yo() {
    // Sin terreno todavía: la zona de la longitud del GPS. Al tomar el primer punto, el modo fija api.zona.
    if (api.sinYo) return null;  // p. ej. medida con cinta: el croquis no está en coordenadas del GPS
    var z = api.zona;
    return z ? TT.pos.utm(null, z.zona, z.hemisferio) : TT.pos.utm(null);
  }

  // ---------- dibujo ----------
  function redibujar() { if (!pendiente) { pendiente = true; requestAnimationFrame(dibujar); } }
  function dibujar() {
    pendiente = false;
    if (TT.pantalla !== 'mapa') return;
    if (cv.clientWidth !== W || cv.clientHeight !== H) medir();
    var t = tema();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = t.fondo; ctx.fillRect(0, 0, W, H);
    var p = yo();
    if (!hayVista) { if (!encuadrar(true) && p) { vista.e = p.e; vista.n = p.n; vista.s = 4; hayVista = true; } }
    if (seguir && p) { vista.e = p.e; vista.n = p.n; }
    rejilla(t);
    if (capas.reparto && capas.reparto.partes) partesReparto(capas.reparto, t);
    if (capas.terreno) terreno(capas.terreno, t);
    if (capas.reparto) reparto(capas.reparto, t);
    if (capas.medicion) medicion(capas.medicion, t);
    if (capas.objetivo && p) objetivo(p, capas.objetivo, t);
    if (p) posicion(p, t);
    escala(t);
  }

  function paso() {
    var m = 80 / vista.s, b = Math.pow(10, Math.floor(Math.log10(m))), f = m / b;
    return b * (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10);
  }
  function rejilla(t) {
    var d = paso(), a = aTerreno(0, 0), b = aTerreno(W, H);
    ctx.strokeStyle = t.rejilla; ctx.lineWidth = 1; ctx.beginPath();
    for (var e = Math.floor(a.e / d) * d; e <= b.e; e += d) { var x = Math.round(aPantalla({ e: e, n: 0 }).x) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (var n = Math.floor(b.n / d) * d; n <= a.n; n += d) { var y = Math.round(aPantalla({ e: 0, n: n }).y) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }
  function escala(t) {
    var d = paso(), px = d * vista.s, x = 14, y = MARGEN_ARRIBA - 8 + 0;
    y = H - margenHoja - 14;
    if (y < MARGEN_ARRIBA + 20) return;
    ctx.strokeStyle = t.tinta; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 4); ctx.stroke();
    texto(TT.num(d, d < 1 ? 1 : 0) + ' m', x + px + 6, y - 1, t, { alinear: 'left', sinFondo: true, tam: 11 });
  }
  function mismoLado(c, a, b) {
    function igual(p, q) { return Math.abs(p.e - q.e) < 1e-6 && Math.abs(p.n - q.n) < 1e-6; }
    return (igual(c.a, a) && igual(c.b, b)) || (igual(c.a, b) && igual(c.b, a));
  }
  /** Cota partida como en AutoCAD: afuera del lado, con marcas en la esquina, el punto y la otra esquina,
   *  y la medida de cada tramo (de la esquina al punto y del punto a la otra esquina). */
  function cota(c, centro, t) {
    var qa = aPantalla(c.a), qp = aPantalla(c.p), qb = aPantalla(c.b);
    var dx = qb.x - qa.x, dy = qb.y - qa.y, L = Math.hypot(dx, dy);
    if (L < 20) return;
    var nx = -dy / L, ny = dx / L, sep = 26;
    if (centro) { var qc = aPantalla(centro); if ((qc.x - qa.x) * nx + (qc.y - qa.y) * ny > 0) { nx = -nx; ny = -ny; } }   // hacia afuera
    function f(q, k) { return { x: q.x + nx * k, y: q.y + ny * k }; }
    ctx.strokeStyle = t.hot; ctx.lineWidth = 1.4;
    ctx.beginPath();
    var A = f(qa, sep), P = f(qp, sep), B = f(qb, sep);
    ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y);
    [qa, qp, qb].forEach(function (q) { var u = f(q, 6), w = f(q, sep + 7); ctx.moveTo(u.x, u.y); ctx.lineTo(w.x, w.y); });
    ctx.stroke();
    [[A, P, c.a, c.p], [P, B, c.p, c.b]].forEach(function (s) {
      var d = Math.hypot(s[3].e - s[2].e, s[3].n - s[2].n);
      if (d < 0.005 || Math.hypot(s[1].x - s[0].x, s[1].y - s[0].y) < 40) return;
      texto(TT.num(d, 2) + ' m', (s[0].x + s[1].x) / 2, (s[0].y + s[1].y) / 2, t, { tam: 11, color: t.hot });
    });
  }
  function largo(a, b, t, color) {   // el largo de una línea, a la mitad, si cabe
    var qa = aPantalla(a), qb = aPantalla(b);
    if (Math.hypot(qb.x - qa.x, qb.y - qa.y) < 46) return;
    texto(TT.num(Math.hypot(b.e - a.e, b.n - a.n), 2) + ' m', (qa.x + qb.x) / 2, (qa.y + qb.y) / 2, t, { tam: 11, color: color });
  }
  function texto(s, x, y, t, o) {
    o = o || {};
    ctx.font = (o.negrita ? '600 ' : '') + (o.tam || 12) + 'px "IBM Plex Sans", system-ui, sans-serif';
    ctx.textAlign = o.alinear || 'center'; ctx.textBaseline = 'middle';
    if (!o.sinFondo) {
      var w = ctx.measureText(s).width + 8, x0 = o.alinear === 'left' ? x - 4 : x - w / 2;
      ctx.fillStyle = t.etiquetaFondo; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, y - 9, w, 18, 6); else ctx.rect(x0, y - 9, w, 18);
      ctx.fill();
    }
    ctx.fillStyle = o.color || t.tinta; ctx.fillText(s, x, y);
  }
  function ruta(pts, cerrada) {
    ctx.beginPath();
    pts.forEach(function (p, i) { var q = aPantalla(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    if (cerrada) ctx.closePath();
  }
  function cuadrito(p, t, o) {
    var q = aPantalla(p), r = 5;
    ctx.fillStyle = o.relleno || t.puntoRelleno; ctx.strokeStyle = o.color || t.linea; ctx.lineWidth = 1.6;
    ctx.setLineDash(o.punteado ? [2, 2] : []);
    ctx.beginPath(); ctx.rect(q.x - r, q.y - r, 2 * r, 2 * r); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    if (o.tache) { ctx.strokeStyle = t.rojo; ctx.beginPath(); ctx.moveTo(q.x - r - 2, q.y - r - 2); ctx.lineTo(q.x + r + 2, q.y + r + 2); ctx.moveTo(q.x + r + 2, q.y - r - 2); ctx.lineTo(q.x - r - 2, q.y + r + 2); ctx.stroke(); }
    if (o.anillo) { ctx.strokeStyle = t.hot; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, r + 6, 0, 2 * Math.PI); ctx.stroke(); }
  }
  // Etiqueta hacia fuera de la figura (lejos del centro)
  function etiquetaFuera(p, centro, s, t, color) {
    var q = aPantalla(p), c = aPantalla(centro), dx = q.x - c.x, dy = q.y - c.y, l = Math.hypot(dx, dy) || 1;
    texto(s, q.x + dx / l * 16, q.y + dy / l * 16, t, { color: color });
  }

  function terreno(c, t) {
    var v = c.vertices || [];
    if (v.length >= 3) {
      ruta(v, true); ctx.fillStyle = t.area; ctx.fill();
      ctx.strokeStyle = t.linea; ctx.lineWidth = 2; ctx.stroke();
    } else if (v.length === 2) { ruta(v, false); ctx.strokeStyle = t.linea; ctx.lineWidth = 2; ctx.stroke(); }
    var centro = v.length >= 3 ? COGO.terreno.centroide(v) : v[0];
    var sel = capas.objetivo && capas.objetivo.indice;
    v.forEach(function (p, i) {
      cuadrito(p, t, { relleno: p.estado === 'encontrado' ? t.linea : null, punteado: p.estado === 'no-encontrado',
        tache: p.estado === 'destruido', anillo: sel === i });
      if (vista.s > 0.4 || v.length < 12) etiquetaFuera(p, centro, p.etiqueta || String(i + 1), t);
    });
    (c.extra || []).forEach(function (p) { cuadrito(p, t, { color: t.tenue }); });
  }

  function medicion(m, t) {
    var pts = m.puntos || [];
    if (!pts.length) return;
    var orden = m.orden || pts.map(function (_, i) { return i; });
    var enOrden = orden.map(function (i) { return pts[i]; });
    if (m.cerrada && enOrden.length >= 3) {
      ruta(enOrden, true); ctx.fillStyle = m.color ? colorArea(m.color) : t.area; ctx.fill();
      ctx.strokeStyle = m.color || t.linea; ctx.lineWidth = 2; ctx.stroke();
    } else if (enOrden.length >= 2) {
      ruta(enOrden, false); ctx.strokeStyle = m.color || t.linea; ctx.lineWidth = 2;
      ctx.setLineDash(m.abierta ? [6, 5] : []); ctx.stroke(); ctx.setLineDash([]);
      if (!m.abierta && enOrden.length >= 3) { // cómo cerraría
        ruta([enOrden[enOrden.length - 1], enOrden[0]], false); ctx.globalAlpha = 0.45; ctx.setLineDash([4, 4]); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    // distancias sobre cada lado
    var n = enOrden.length, lados = m.cerrada && n >= 3 ? n : n - 1;
    for (var i = 0; i < lados; i++) {
      var a = enOrden[i], b = enOrden[(i + 1) % n], qa = aPantalla(a), qb = aPantalla(b);
      if (Math.hypot(qb.x - qa.x, qb.y - qa.y) < 46) continue;
      texto(TT.num(COGO.terreno.distancia(a, b), 2) + ' m', (qa.x + qb.x) / 2, (qa.y + qb.y) / 2, t, { tam: 11 });
    }
    var centro = n >= 3 ? COGO.terreno.centroide(enOrden) : { e: pts[0].e, n: pts[0].n + 1 };
    pts.forEach(function (p, k) {
      var q = aPantalla(p);
      ctx.fillStyle = m.color || t.punto; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = t.fondo; ctx.lineWidth = 1.5; ctx.stroke();
      etiquetaFuera(p, centro, p.nombre || String(k + 1), t);
    });
  }
  function colorArea(c) { return c.length === 7 ? c + '22' : c; }

  // Dividir terreno: debajo del terreno, el relleno de cada parte; encima, el frente, las líneas, las estacas y los números
  function partesReparto(r, t) {
    var tintes = TINTES[TT.ajustes().fondo === 'oscuro' ? 'oscuro' : 'claro'];
    r.partes.forEach(function (p, k) {
      if (p.vertices.length < 3) return;
      ruta(p.vertices, true); ctx.fillStyle = tintes[k % tintes.length]; ctx.fill();
    });
  }
  function reparto(r, t) {
    if (r.frente) {
      ruta(r.frente, false); ctx.strokeStyle = t.hot; ctx.lineWidth = 4; ctx.stroke();
      var fa = aPantalla(r.frente[0]), fb = aPantalla(r.frente[1]);
      if (!r.lados) texto('calle', (fa.x + fb.x) / 2, (fa.y + fb.y) / 2, t, { tam: 11, color: t.hot });
    }
    if (r.lados && capas.terreno) {   // al escoger el frente: el largo de cada lado (encima de la línea del frente)
      var v = capas.terreno.vertices;
      v.forEach(function (a, i) {
        var b = v[(i + 1) % v.length], qa = aPantalla(a), qb = aPantalla(b);
        if (Math.hypot(qb.x - qa.x, qb.y - qa.y) < 46) return;
        if ((r.cotas || []).some(function (c) { return mismoLado(c, a, b); })) return;   // ese lado lleva su cota partida
        texto(TT.num(COGO.terreno.distancia(a, b), 2) + ' m', (qa.x + qb.x) / 2, (qa.y + qb.y) / 2, t, { tam: 11 });
      });
    }
    (r.cortes || []).forEach(function (c) {
      for (var i = 0; i + 1 < c.estacas.length; i += 2) {
        ruta([c.estacas[i], c.estacas[i + 1]], false); ctx.strokeStyle = t.linea; ctx.lineWidth = 1.8; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
        if (r.largoCortes) largo(c.estacas[i], c.estacas[i + 1], t, t.linea);
      }
    });
    (r.partes || []).forEach(function (p) {
      if (p.vertices.length < 3) return;
      var c = aPantalla(COGO.terreno.centroide(p.vertices));
      texto(String(p.numero), c.x, c.y - 8, t, { negrita: true, tam: 15, color: t.linea, sinFondo: true });
      // la superficie solo si cabe en la parte (si no, se encima con la de al lado; la lista de abajo la dice)
      var xs = p.vertices.map(function (q) { return aPantalla(q).x; }), ancho = Math.max.apply(null, xs) - Math.min.apply(null, xs);
      var s = TT.miles(p.area, p.area >= 1000 ? 1 : 2) + ' m²';
      ctx.font = '11px "IBM Plex Sans", system-ui, sans-serif';
      if (ctx.measureText(s).width + 12 < ancho) texto(s, c.x, c.y + 10, t, { tam: 11 });
    });
    (r.cotas || []).forEach(function (c) { cota(c, capas.terreno ? COGO.terreno.centroide(capas.terreno.vertices) : null, t); });
    if (r.guia) {   // el punto que se está poniendo (y la línea, si ya hay inicio), con sus medidas, para tantear
      if (r.guia.a) {
        ruta([r.guia.a, r.guia.b], false); ctx.strokeStyle = t.hot; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
        largo(r.guia.a, r.guia.b, t, t.hot);
      }
      var qg = aPantalla(r.guia.b);
      ctx.strokeStyle = t.hot; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(qg.x, qg.y, 8, 0, 2 * Math.PI); ctx.stroke();
      if (r.guia.texto) texto(r.guia.texto, qg.x, qg.y + 22, t, { tam: 11, color: t.hot });
    }
    if (r.pendiente) {   // líneas a mano: el punto donde empieza la línea que se está trazando
      var qp = aPantalla(r.pendiente);
      if (r.pendiente.texto) texto(r.pendiente.texto, qp.x, qp.y - 22, t, { tam: 11, color: t.hot });
      ctx.strokeStyle = t.hot; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(qp.x, qp.y, 10, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = t.hot; ctx.beginPath(); ctx.arc(qp.x, qp.y, 4, 0, 2 * Math.PI); ctx.fill();
    }
    if (r.estacas && capas.terreno) {
      var centro = COGO.terreno.centroide(capas.terreno.vertices);
      r.estacas.forEach(function (e) {
        var q = aPantalla(e);
        ctx.fillStyle = t.hot; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 2 * Math.PI); ctx.fill();
        ctx.strokeStyle = t.fondo; ctx.lineWidth = 1.5; ctx.stroke();
        etiquetaFuera(e, centro, e.nombre, t, t.hot);
      });
    }
  }

  function objetivo(p, o, t) {
    var a = aPantalla(p), b = aPantalla(o);
    ctx.strokeStyle = t.hot; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
  }

  function posicion(p, t) {
    var q = aPantalla(p), r = Math.max(8, (p.precision || 0) * vista.s);
    ctx.fillStyle = t.yoArea; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 2 * Math.PI); ctx.fill();
    var rm = TT.pos.rumbo;
    if (Number.isFinite(rm)) {
      // hacia dónde mira, en la cuadrícula: rumbo magnético + declinación − convergencia
      var aj = TT.ajustes(), az = rm + (Number.isFinite(aj.declinacion) ? aj.declinacion : 0) - (p.convergencia || 0);
      var ang = az * Math.PI / 180;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(ang);
      ctx.fillStyle = t.hot; ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(6, -9); ctx.lineTo(-6, -9); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = t.yo; ctx.beginPath(); ctx.arc(q.x, q.y, 6.5, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke();
  }

  // ---------- vista ----------
  function todosLosPuntos() {
    var l = [];
    if (capas.terreno) l = l.concat(capas.terreno.vertices || [], capas.terreno.extra || []);
    if (capas.medicion) l = l.concat(capas.medicion.puntos || []);
    return l;
  }
  /** Encuadra todo lo dibujado. Regresa false si no hay nada. */
  function encuadrar(conYo) {
    var l = todosLosPuntos();
    var p = conYo !== false ? yo() : null;
    if (p && l.length) l = l.concat([p]);
    if (!l.length) return false;
    if (cv.clientWidth !== W || cv.clientHeight !== H) medir();
    var mine = Infinity, maxe = -Infinity, minn = Infinity, maxn = -Infinity;
    l.forEach(function (q) { mine = Math.min(mine, q.e); maxe = Math.max(maxe, q.e); minn = Math.min(minn, q.n); maxn = Math.max(maxn, q.n); });
    var ancho = Math.max(maxe - mine, 4), alto = Math.max(maxn - minn, 4);
    var disponibleAlto = Math.max(80, H - MARGEN_ARRIBA - margenAbajo - 30);
    vista.e = (mine + maxe) / 2; vista.n = (minn + maxn) / 2;
    vista.s = Math.min((W - 60) / ancho, disponibleAlto / alto);
    if (!Number.isFinite(vista.s) || vista.s <= 0) vista.s = 2;
    hayVista = true; seguir = false; redibujar();
    return true;
  }
  function centrarYo() {
    if (api.sinYo) { encuadrar(false); return; }
    var p = yo(); if (!p) { TT.aviso(TT.pos.error || 'Todavía no hay señal de GPS.'); return; }
    vista.e = p.e; vista.n = p.n; if (vista.s < 2) vista.s = 4; hayVista = true; seguir = true; redibujar();
  }
  function ajustarMargen() {
    var h = document.getElementById('hoja');
    margenHoja = h && !h.hidden ? h.offsetHeight : 0;
    var lado = document.getElementById('mapa-lado');
    if (lado) lado.style.bottom = (margenHoja + 12) + 'px';
    // el dibujo se acomoda arriba de los botones "Dónde estoy" y "Ver todos los puntos" para que no lo tapen
    margenAbajo = margenHoja + (lado ? lado.offsetHeight + 16 : 0);
    redibujar();
  }
  function reiniciar() { hayVista = false; seguir = false; capas.terreno = capas.medicion = capas.objetivo = capas.reparto = null; }

  // ---------- tocar, arrastrar y acercar ----------
  var punteros = {}, arrastre = null, pellizco = null, movio = false;
  cv.addEventListener('pointerdown', function (ev) {
    cv.setPointerCapture(ev.pointerId);
    punteros[ev.pointerId] = { x: ev.offsetX, y: ev.offsetY };
    var ids = Object.keys(punteros);
    if (ids.length === 1 && api.fijo && api.alArrastrar) {   // mapa fijo: el dedo pone el punto y lo desliza
      arrastre = { fijo: true }; movio = false; api.alArrastrar(aTerreno(ev.offsetX, ev.offsetY), 'mover');
    } else if (ids.length === 1) { arrastre = { x: ev.offsetX, y: ev.offsetY, e: vista.e, n: vista.n }; movio = false; }
    if (ids.length === 2) {
      var a = punteros[ids[0]], b = punteros[ids[1]];
      pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), s: vista.s, centro: aTerreno((a.x + b.x) / 2, (a.y + b.y) / 2) };
      if (arrastre && arrastre.fijo && api.alArrastrar) api.alArrastrar(null, 'cancelar');   // con dos dedos se acerca
      arrastre = null; movio = true;
    }
  });
  cv.addEventListener('pointermove', function (ev) {
    if (!punteros[ev.pointerId]) {   // ratón sin apretar (en la PC): para ver la línea antes de ponerla
      if (ev.pointerType === 'mouse' && api.alPasar) api.alPasar(aTerreno(ev.offsetX, ev.offsetY));
      return;
    }
    punteros[ev.pointerId] = { x: ev.offsetX, y: ev.offsetY };
    var ids = Object.keys(punteros);
    if (pellizco && ids.length === 2) {
      var a = punteros[ids[0]], b = punteros[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomEn(pellizco.centro, (a.x + b.x) / 2, (a.y + b.y) / 2, pellizco.s * d / pellizco.d);
    } else if (arrastre && arrastre.fijo) {
      if (api.alArrastrar) api.alArrastrar(aTerreno(ev.offsetX, ev.offsetY), 'mover');
    } else if (arrastre) {
      var dx = ev.offsetX - arrastre.x, dy = ev.offsetY - arrastre.y;
      if (Math.hypot(dx, dy) > 6) movio = true;
      if (movio) { vista.e = arrastre.e - dx / vista.s; vista.n = arrastre.n + dy / vista.s; seguir = false; redibujar(); }
    }
  });
  function soltar(ev) {
    var era = punteros[ev.pointerId];
    delete punteros[ev.pointerId];
    if (Object.keys(punteros).length < 2) pellizco = null;
    if (arrastre && arrastre.fijo && era) {
      if (api.alArrastrar) api.alArrastrar(aTerreno(era.x, era.y), ev.type === 'pointerup' ? 'soltar' : 'cancelar');
    } else if (arrastre && !movio && era && ev.type === 'pointerup') {
      var p = aTerreno(era.x, era.y);
      var y = ev.altKey && TT.prueba ? yo() : null;
      if (y) {
        var g = COGO.utm.utmAGeograficas(p.e, p.n, y.zona, y.hemisferio);
        TT.pos.colocarPrueba(g.lat, g.lon);
      } else if (api.alTocar) api.alTocar(p, cercano(era.x, era.y));
    }
    if (!Object.keys(punteros).length) arrastre = null;
  }
  cv.addEventListener('pointerup', soltar);
  cv.addEventListener('pointercancel', soltar);
  cv.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    var p = aTerreno(ev.offsetX, ev.offsetY);
    zoomEn(p, ev.offsetX, ev.offsetY, vista.s * Math.pow(1.0015, -ev.deltaY));
  }, { passive: false });
  function zoomEn(p, x, y, s) {
    vista.s = Math.min(Math.max(s, 0.002), 2000);
    vista.e = p.e - (x - W / 2) / vista.s; vista.n = p.n + (y - centroY()) / vista.s;
    seguir = false; redibujar();
  }
  /** Lo dibujado que quedó cerca del toque (a menos de 24 px): {capa, indice}. */
  function cercano(x, y) {
    var mejor = null;
    function revisa(lista, capa) {
      (lista || []).forEach(function (p, i) {
        var q = aPantalla(p), d = Math.hypot(q.x - x, q.y - y);
        if (d < 24 && (!mejor || d < mejor.d)) mejor = { capa: capa, indice: i, d: d };
      });
    }
    if (capas.terreno) revisa(capas.terreno.vertices, 'terreno');
    if (capas.medicion) revisa(capas.medicion.puntos, 'medicion');
    return mejor;
  }

  window.addEventListener('resize', function () { medir(); ajustarMargen(); });
  document.addEventListener('tt:posicion', redibujar);
  document.addEventListener('tt:rumbo', redibujar);
  document.addEventListener('tt:ajustes', redibujar);
  document.addEventListener('tt:pantalla', function (ev) { if (ev.detail === 'mapa') { medir(); ajustarMargen(); } });

  var api = {
    capas: capas, zona: null, alTocar: null, alPasar: null, alArrastrar: null, fijo: false, sinYo: false,
    redibujar: redibujar, encuadrar: encuadrar, centrarYo: centrarYo, ajustarMargen: ajustarMargen, reiniciar: reiniciar,
    aPantalla: aPantalla, aTerreno: aTerreno, yo: yo
  };
  window.TT.croquis = api;
})();
