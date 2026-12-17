/*
 * TopoTerreno · croquis de lo medido con la cámara, en SVG (sin interfaz): la figura vista de frente con la medida de
 * cada lado y el número de cada esquina, como en una libreta. Lo usan la ventana de resultados y la imagen para
 * compartir. Los puntos ya vienen en 2D y en metros (COGO.camara.plano2D); y crece hacia arriba.
 *   svg(d, opc) → texto SVG
 *     d = { tipo: 'figura' | 'angulo' | 'altura',
 *           puntos: [{x, y}], cerrada, lados: [texto | null] (el lado i va del punto i al i + 1),
 *           centro: texto (en medio de la figura), numeros: true (números de las esquinas),
 *           esquinas: [{escuadra: true} | {texto} | null] (la marca de escuadra, o el ángulo adentro de la esquina),
 *           angulo: texto (tipo 'angulo': puntos = [esquina, lado 1, lado 2]),
 *           altura: texto (tipo 'altura': puntos = [base, punta]) }
 *     opc = { ancho: 320, alto: 210, margen: 30 }
 * Colores de la app: líneas en azul marino, superficie en tinte azul tenue, letras en tinta con orilla clara.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.croquisCamara = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var AZUL = '#1A3D6B', TINTA = '#1F242B', TENUE = '#6A6357', PAPEL = '#FBF8F3';
  var LETRA = '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif';

  function xml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; }); }
  function f(v) { var t = (Math.round(v * 10) / 10).toFixed(1); return t === '-0.0' ? '0.0' : t; }   // sin notación científica
  function texto(x, y, t, opc) {
    opc = opc || {};
    return '<text x="' + f(x) + '" y="' + f(y) + '" text-anchor="' + (opc.ancla || 'middle') + '" dominant-baseline="middle" ' +
      'font-family=\'' + LETRA + '\' font-size="' + (opc.tam || 12) + '" font-weight="' + (opc.peso || 500) + '" fill="' + (opc.color || TINTA) +
      '" stroke="' + PAPEL + '" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">' + xml(t) + '</text>';
  }
  function valido(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y); }

  /** Acomoda los puntos (metros, y hacia arriba) en el cuadro del dibujo (pixeles, y hacia abajo). */
  function encuadre(P, W, H, m) {
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    P.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    var w = x1 - x0, h = y1 - y0, k = Math.min(w > 1e-9 ? (W - 2 * m) / w : Infinity, h > 1e-9 ? (H - 2 * m) / h : Infinity);
    if (!Number.isFinite(k)) k = 1;
    var ox = (W - w * k) / 2, oy = (H - h * k) / 2;
    return function (p) { return { x: ox + (p.x - x0) * k, y: H - oy - (p.y - y0) * k }; };
  }

  function figura(d, W, H, m) {
    var P = (d.puntos || []).filter(valido);
    if (P.length < 2) return '';
    var a = encuadre(P, W, H, m), Q = P.map(a), n = Q.length, out = [];
    var cx = 0, cy = 0; Q.forEach(function (q) { cx += q.x; cy += q.y; }); cx /= n; cy /= n;
    var camino = Q.map(function (q, i) { return (i ? 'L' : 'M') + f(q.x) + ' ' + f(q.y); }).join(' ') + (d.cerrada ? ' Z' : '');
    out.push('<path d="' + camino + '" fill="' + (d.cerrada ? AZUL : 'none') + '" fill-opacity="0.08" stroke="' + AZUL + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    var lados = d.lados || [], tramos = d.cerrada ? n : n - 1;
    for (var i = 0; i < tramos; i++) {
      var p = Q[i], q = Q[(i + 1) % n], t = lados[i];
      if (t == null || t === '') continue;
      var mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1;
      var nx = -dy / l, ny = dx / l;
      if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }   // hacia afuera de la figura
      if (n === 2) { nx = 0; ny = -1; }                                   // una sola línea: la medida arriba
      out.push(texto(mx + nx * 13, my + ny * 13, t));
    }
    if (d.cerrada && d.esquinas) out.push(esquinas(Q, d.esquinas));
    Q.forEach(function (q, i) {
      out.push('<circle cx="' + f(q.x) + '" cy="' + f(q.y) + '" r="3.5" fill="' + PAPEL + '" stroke="' + AZUL + '" stroke-width="2"/>');
      if (d.numeros !== false) {
        var vx = q.x - cx, vy = q.y - cy, vl = Math.hypot(vx, vy) || 1;
        out.push(texto(q.x + vx / vl * 12, q.y + vy / vl * 12, String(i + 1), { tam: 10, color: TENUE }));
      }
    });
    if (d.centro && d.cerrada) out.push(texto(cx, cy, d.centro, { tam: 14, peso: 600 }));
    return out.join('');
  }

  /** La marca de escuadra (un cuadrito, como en los planos) donde la esquina está a 90°; si no, su ángulo adentro. */
  function esquinas(Q, E) {
    var n = Q.length, doble = 0, out = [], S = 9;
    for (var i = 0; i < n; i++) doble += Q[i].x * Q[(i + 1) % n].y - Q[(i + 1) % n].x * Q[i].y;
    Q.forEach(function (v, i) {
      var e = E[i]; if (!e) return;
      var a = Q[(i - 1 + n) % n], b = Q[(i + 1) % n];
      var ua = Math.hypot(a.x - v.x, a.y - v.y), ub = Math.hypot(b.x - v.x, b.y - v.y);
      if (!ua || !ub) return;
      var u = { x: (a.x - v.x) / ua, y: (a.y - v.y) / ua }, w = { x: (b.x - v.x) / ub, y: (b.y - v.y) / ub };
      if (e.escuadra) {
        out.push('<path d="M' + f(v.x + u.x * S) + ' ' + f(v.y + u.y * S) + ' L' + f(v.x + (u.x + w.x) * S) + ' ' + f(v.y + (u.y + w.y) * S) +
          ' L' + f(v.x + w.x * S) + ' ' + f(v.y + w.y * S) + '" fill="none" stroke="' + AZUL + '" stroke-width="1.2"/>');
      } else if (e.texto) {
        var bx = u.x + w.x, by = u.y + w.y, bl = Math.hypot(bx, by);
        if (bl < 1e-6) { bx = -u.y; by = u.x; bl = 1; }
        bx /= bl; by /= bl;
        // adentro de la figura: si la esquina dobla al revés (entra), la bisectriz apunta afuera
        var giro = (v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x);
        if (giro * doble < 0) { bx = -bx; by = -by; }
        out.push(texto(v.x + bx * 24, v.y + by * 24, e.texto, { tam: 10, color: TENUE }));
      }
    });
    return out.join('');
  }

  function angulo(d, W, H, m) {
    var P = (d.puntos || []).filter(valido);
    if (P.length < 3) return '';
    var a = encuadre(P, W, H, m), Q = P.map(a), v = Q[0], out = [];
    out.push('<path d="M' + f(Q[1].x) + ' ' + f(Q[1].y) + ' L' + f(v.x) + ' ' + f(v.y) + ' L' + f(Q[2].x) + ' ' + f(Q[2].y) +
      '" fill="none" stroke="' + AZUL + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>');
    var a1 = Math.atan2(Q[1].y - v.y, Q[1].x - v.x), a2 = Math.atan2(Q[2].y - v.y, Q[2].x - v.x), da = a2 - a1;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    var r = Math.max(14, Math.min(34, 0.4 * Math.min(Math.hypot(Q[1].x - v.x, Q[1].y - v.y), Math.hypot(Q[2].x - v.x, Q[2].y - v.y))));
    out.push('<path d="M' + f(v.x + r * Math.cos(a1)) + ' ' + f(v.y + r * Math.sin(a1)) + ' A' + f(r) + ' ' + f(r) + ' 0 0 ' + (da > 0 ? 1 : 0) + ' ' +
      f(v.x + r * Math.cos(a2)) + ' ' + f(v.y + r * Math.sin(a2)) + '" fill="none" stroke="' + AZUL + '" stroke-width="1.5"/>');
    var am = a1 + da / 2;
    out.push(texto(v.x + (r + 18) * Math.cos(am), v.y + (r + 18) * Math.sin(am), d.angulo || '', { tam: 13, peso: 600 }));
    Q.forEach(function (q) { out.push('<circle cx="' + f(q.x) + '" cy="' + f(q.y) + '" r="3.5" fill="' + PAPEL + '" stroke="' + AZUL + '" stroke-width="2"/>'); });
    return out.join('');
  }

  function altura(d, W, H) {
    var x = W * 0.42, y0 = H - 26, y1 = 26, out = [];
    out.push('<path d="M' + f(W * 0.18) + ' ' + f(y0) + ' H' + f(W * 0.82) + '" stroke="' + TENUE + '" stroke-width="1.5"/>');
    out.push('<path d="M' + f(x) + ' ' + f(y0) + ' V' + f(y1) + ' M' + f(x - 7) + ' ' + f(y1 + 8) + ' L' + f(x) + ' ' + f(y1) + ' L' + f(x + 7) + ' ' + f(y1 + 8) +
      ' M' + f(x - 9) + ' ' + f(y1) + ' H' + f(x + 9) + '" fill="none" stroke="' + AZUL + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
    out.push('<circle cx="' + f(x) + '" cy="' + f(y0) + '" r="3.5" fill="' + PAPEL + '" stroke="' + AZUL + '" stroke-width="2"/>');
    out.push(texto(x + 16, (y0 + y1) / 2, d.altura || '', { ancla: 'start', tam: 14, peso: 600 }));
    return out.join('');
  }

  function svg(d, opc) {
    opc = opc || {};
    var W = opc.ancho || 320, H = opc.alto || 210, m = opc.margen == null ? 30 : opc.margen;
    var cuerpo = d.tipo === 'angulo' ? angulo(d, W, H, m) : d.tipo === 'altura' ? altura(d, W, H) : figura(d, W, H, m);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Croquis">' +
      cuerpo + '</svg>';
  }

  return { svg: svg };
});
