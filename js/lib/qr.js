/*
 * Código QR propio (ISO/IEC 18004), sin librerías.
 *  - crear(texto, {nivel, mascara, version}) → {tamano, modulos[y][x] (true = negro), version, nivel, mascara}
 *    Modos numérico, alfanumérico y bytes (UTF-8); el texto se parte solo en tramos para que el QR quede chico.
 *  - leerMatriz(modulos) → texto. Corrige errores con Reed–Solomon.
 *  - leerImagen({data, width, height}) → {texto, puntos} | null. Busca el QR en una foto (RGBA), lo endereza
 *    (perspectiva) y lo lee. Es lo que usa la cámara cuando el teléfono no trae BarcodeDetector.
 *  - svg(qr, {margen, color, fondo}) → texto SVG.
 *
 * Tablas y algoritmos según la norma (versiones 1 a 40, niveles L/M/Q/H, 8 máscaras con sus penalizaciones).
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.qr = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- campo de Galois GF(256), polinomio x^8 + x^4 + x^3 + x^2 + 1 ----------
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  (function () { var x = 1; for (var i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; } for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  function mul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
  function div(a, b) { if (!b) throw new Error('División entre cero en el código QR.'); return a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0; }

  // ---------- tablas de la norma (índice = versión; [0] sin uso) ----------
  var NIVELES = { L: 0, M: 1, Q: 2, H: 3 };
  var BITS_NIVEL = { L: 1, M: 0, Q: 3, H: 2 };
  var EC_POR_BLOQUE = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  ];
  var BLOQUES = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  ];
  var ALFANUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

  /** Módulos que quedan para datos y corrección (sin patrones fijos ni información de formato y versión). */
  function modulosDeDatos(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function palabrasTotales(v) { return Math.floor(modulosDeDatos(v) / 8); }
  function palabrasDeDatos(v, nivel) { var k = NIVELES[nivel]; return palabrasTotales(v) - EC_POR_BLOQUE[k][v] * BLOQUES[k][v]; }
  /** Centros de los patrones de alineación (filas y columnas). */
  function alineacion(v) {
    if (v === 1) return [];
    var n = Math.floor(v / 7) + 2, paso = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
    for (var p = v * 4 + 10; r.length < n; p -= paso) r.splice(1, 0, p);
    return r;
  }
  function bitsConteo(modo, v) {
    var i = v <= 9 ? 0 : v <= 26 ? 1 : 2;
    return { numerico: [10, 12, 14], alfanumerico: [9, 11, 13], bytes: [8, 16, 16] }[modo][i];
  }

  // ---------- Reed–Solomon ----------
  function divisor(grado) {
    var r = new Uint8Array(grado); r[grado - 1] = 1; var raizA = 1;
    for (var i = 0; i < grado; i++) {
      for (var j = 0; j < grado; j++) { r[j] = mul(r[j], raizA); if (j + 1 < grado) r[j] ^= r[j + 1]; }
      raizA = mul(raizA, 2);
    }
    return r;
  }
  function residuo(datos, div_) {
    var r = new Uint8Array(div_.length);
    for (var k = 0; k < datos.length; k++) {
      var f = datos[k] ^ r[0];
      r.copyWithin(0, 1); r[r.length - 1] = 0;
      for (var i = 0; i < r.length; i++) r[i] ^= mul(div_[i], f);
    }
    return Array.prototype.slice.call(r);
  }
  /** Corrige en su lugar un bloque (palabras de datos + corrección). Regresa cuántos errores corrigió o lanza. */
  function corregir(bloque, nsim) {
    var n = bloque.length, s = [], hay = false;
    for (var j = 0; j < nsim; j++) {
      var x = EXP[j], y = 0;
      for (var i = 0; i < n; i++) y = mul(y, x) ^ bloque[i];
      s.push(y); if (y) hay = true;
    }
    if (!hay) return 0;
    // Berlekamp–Massey: localizador C(x) = 1 + C1 x + … (de menor a mayor grado)
    var C = [1], B = [1], L = 0, m = 1, b = 1;
    for (var k = 0; k < nsim; k++) {
      var d = s[k];
      for (i = 1; i <= L; i++) d ^= mul(C[i] || 0, s[k - i]);
      if (!d) { m++; continue; }
      var coef = div(d, b), T = C.slice();
      for (i = 0; i < B.length; i++) { while (C.length <= i + m) C.push(0); C[i + m] ^= mul(coef, B[i]); }
      if (2 * L <= k) { L = k + 1 - L; B = T; b = d; m = 1; } else m++;
    }
    if (2 * L > nsim) throw new Error('El código QR tiene demasiados errores.');
    // Chien: posiciones con error
    function evalua(p, x) { var y = 0; for (var i = p.length - 1; i >= 0; i--) y = mul(y, x) ^ p[i]; return y; }
    var pos = [];
    for (i = 0; i < n; i++) { var e = n - 1 - i; if (evalua(C, EXP[(255 - e) % 255]) === 0) pos.push(i); }
    if (pos.length !== L) throw new Error('El código QR tiene demasiados errores.');
    // Forney: Ω = S·Λ mod x^nsim; magnitud = X · Ω(X⁻¹) / Λ'(X⁻¹)
    var O = new Array(nsim).fill(0);
    for (i = 0; i < nsim; i++) for (j = 0; j < C.length && i + j < nsim; j++) O[i + j] ^= mul(s[i], C[j]);
    var D = []; for (i = 1; i < C.length; i += 2) { D[i - 1] = C[i]; D[i] = 0; }
    pos.forEach(function (i) {
      var e = n - 1 - i, X = EXP[e], Xi = EXP[(255 - e) % 255];
      var den = evalua(D, Xi); if (!den) throw new Error('El código QR tiene demasiados errores.');
      bloque[i] ^= mul(X, div(evalua(O, Xi), den));
    });
    for (j = 0; j < nsim; j++) { var z = 0; for (i = 0; i < n; i++) z = mul(z, EXP[j]) ^ bloque[i]; if (z) throw new Error('El código QR tiene demasiados errores.'); }
    return L;
  }

  // ---------- texto → bits ----------
  function utf8(t) {
    if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(t));
    return unescape(encodeURIComponent(t)).split('').map(function (c) { return c.charCodeAt(0); });
  }
  /** Parte el texto en tramos: los tramos largos de cifras van en modo numérico; los de A–Z, cifras y $%*+-./: en alfanumérico. */
  function tramos(texto) {
    var t = [], i = 0, n = texto.length;
    function clase(c) { return /[0-9]/.test(c) ? 'n' : ALFANUM.indexOf(c) >= 0 ? 'a' : 'b'; }
    while (i < n) {
      var j = i, c = clase(texto[i]);
      while (j < n && (c === 'b' ? clase(texto[j]) === 'b' : clase(texto[j]) !== 'b')) j++;
      t.push({ modo: c === 'b' ? 'bytes' : 'alfanumerico', texto: texto.slice(i, j) });
      i = j;
    }
    // un tramo alfanumérico corto cuesta más que dejarlo en bytes: se junta con sus vecinos
    var r = [];
    t.forEach(function (s, k) {
      if (s.modo === 'alfanumerico' && s.texto.length < 14 && t.length > 1) s.modo = 'bytes';
      var u = r[r.length - 1];
      if (u && u.modo === s.modo) u.texto += s.texto; else r.push({ modo: s.modo, texto: s.texto });
    });
    // dentro de los alfanuméricos, las corridas largas de cifras pasan a numérico
    var f = [];
    r.forEach(function (s) {
      if (s.modo !== 'alfanumerico') { f.push(s); return; }
      var partes = s.texto.split(/([0-9]{12,})/);
      partes.forEach(function (p) {
        if (!p) return;
        var u = f[f.length - 1], m = /^[0-9]+$/.test(p) && p.length >= 12 ? 'numerico' : 'alfanumerico';
        if (u && u.modo === m) u.texto += p; else f.push({ modo: m, texto: p });
      });
    });
    return f;
  }
  function bitsDeTramo(s, v, salida) {
    function pon(valor, largo) { for (var i = largo - 1; i >= 0; i--) salida.push((valor >>> i) & 1); }
    if (s.modo === 'numerico') {
      pon(1, 4); pon(s.texto.length, bitsConteo('numerico', v));
      for (var i = 0; i < s.texto.length; i += 3) { var g = s.texto.substr(i, 3); pon(parseInt(g, 10), g.length * 3 + 1); }
    } else if (s.modo === 'alfanumerico') {
      pon(2, 4); pon(s.texto.length, bitsConteo('alfanumerico', v));
      for (i = 0; i + 1 < s.texto.length; i += 2) pon(ALFANUM.indexOf(s.texto[i]) * 45 + ALFANUM.indexOf(s.texto[i + 1]), 11);
      if (s.texto.length % 2) pon(ALFANUM.indexOf(s.texto[s.texto.length - 1]), 6);
    } else {
      var b = utf8(s.texto);
      pon(4, 4); pon(b.length, bitsConteo('bytes', v));
      b.forEach(function (x) { pon(x, 8); });
    }
  }
  function cabe(s, v) {
    var lim = 1 << bitsConteo(s.modo, v), largo = s.modo === 'bytes' ? utf8(s.texto).length : s.texto.length;
    return largo < lim;
  }

  // ---------- armado del símbolo ----------
  function Matriz(v) {
    var n = v * 4 + 17;
    this.n = n;
    this.m = []; this.fija = [];
    for (var y = 0; y < n; y++) { this.m.push(new Array(n).fill(false)); this.fija.push(new Array(n).fill(false)); }
  }
  Matriz.prototype.pon = function (x, y, negro) { this.m[y][x] = !!negro; this.fija[y][x] = true; };
  function patronesFijos(M, v) {
    var n = M.n, i, j;
    for (i = 0; i < n; i++) { M.pon(6, i, i % 2 === 0); M.pon(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var x = c[0] + dx, y = c[1] + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < n && y >= 0 && y < n) M.pon(x, y, d !== 2 && d !== 4);
      }
    });
    var al = alineacion(v), k = al.length;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) M.pon(al[i] + dx2, al[j] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }
    formato(M, 'L', 0); // reserva el lugar; se escribe al final
    version(M, v);
  }
  function bitsFormato(nivel, mascara) {
    var d = BITS_NIVEL[nivel] << 3 | mascara, r = d;
    for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return ((d << 10) | r) ^ 0x5412;
  }
  function bitsVersion(v) {
    var r = v;
    for (var i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
    return v << 12 | r;
  }
  function bit(x, i) { return ((x >>> i) & 1) !== 0; }
  function formato(M, nivel, mascara) {
    var b = bitsFormato(nivel, mascara), n = M.n, i;
    for (i = 0; i <= 5; i++) M.pon(8, i, bit(b, i));
    M.pon(8, 7, bit(b, 6)); M.pon(8, 8, bit(b, 7)); M.pon(7, 8, bit(b, 8));
    for (i = 9; i < 15; i++) M.pon(14 - i, 8, bit(b, i));
    for (i = 0; i < 8; i++) M.pon(n - 1 - i, 8, bit(b, i));
    for (i = 8; i < 15; i++) M.pon(8, n - 15 + i, bit(b, i));
    M.pon(8, n - 8, true);
  }
  function version(M, v) {
    if (v < 7) return;
    var b = bitsVersion(v);
    for (var i = 0; i < 18; i++) {
      var a = M.n - 11 + i % 3, c = Math.floor(i / 3);
      M.pon(a, c, bit(b, i)); M.pon(c, a, bit(b, i));
    }
  }
  /** Recorre las casillas de datos en zigzag, como pide la norma. */
  function recorrido(M, f) {
    var n = M.n, i = 0;
    for (var der = n - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (var vert = 0; vert < n; vert++) for (var j = 0; j < 2; j++) {
        var x = der - j, arriba = ((der + 1) & 2) === 0, y = arriba ? n - 1 - vert : vert;
        if (!M.fija[y][x]) f(x, y, i++);
      }
    }
  }
  var MASCARAS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
  ];
  function enmascarar(M, k) {
    var f = MASCARAS[k];
    for (var y = 0; y < M.n; y++) for (var x = 0; x < M.n; x++) if (!M.fija[y][x] && f(x, y)) M.m[y][x] = !M.m[y][x];
  }
  function penalizacion(m) {
    var n = m.length, p = 0, x, y, negros = 0;
    function lineas(get) {
      for (var a = 0; a < n; a++) {
        var corrida = 1;
        for (var b = 1; b <= n; b++) {
          if (b < n && get(a, b) === get(a, b - 1)) corrida++;
          else { if (corrida >= 5) p += 3 + corrida - 5; corrida = 1; }
        }
        // patrón parecido al buscador: 1011101 con 4 blancos antes o después
        for (b = 0; b + 7 <= n; b++) {
          if (get(a, b) && !get(a, b + 1) && get(a, b + 2) && get(a, b + 3) && get(a, b + 4) && !get(a, b + 5) && get(a, b + 6)) {
            var antes = true, despues = true;
            for (var k = 1; k <= 4; k++) { if (b - k >= 0 && get(a, b - k)) antes = false; if (b + 6 + k < n && get(a, b + 6 + k)) despues = false; }
            if (antes || despues) p += 40;
          }
        }
      }
    }
    lineas(function (a, b) { return m[a][b]; });
    lineas(function (a, b) { return m[b][a]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) { var c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (m[y][x]) negros++;
    p += Math.floor(Math.abs(negros * 100 / (n * n) - 50) / 5) * 10;
    return p;
  }

  /** Palabras de datos con su corrección, ya intercaladas por bloques. */
  function intercalar(datos, v, nivel) {
    var k = NIVELES[nivel], nb = BLOQUES[k][v], ec = EC_POR_BLOQUE[k][v], tot = palabrasTotales(v);
    var cortos = nb - tot % nb, largoCorto = Math.floor(tot / nb), dv = divisor(ec), bloques = [], p = 0;
    for (var i = 0; i < nb; i++) {
      var d = datos.slice(p, p + largoCorto - ec + (i < cortos ? 0 : 1)); p += d.length;
      var r = residuo(d, dv);
      if (i < cortos) d.push(0);
      bloques.push(d.concat(r));
    }
    var sal = [];
    for (i = 0; i < bloques[0].length; i++) for (var j = 0; j < nb; j++) if (i !== largoCorto - ec || j >= cortos) sal.push(bloques[j][i]);
    return sal;
  }

  /**
   * @param {string} texto
   * @param {{nivel?: 'L'|'M'|'Q'|'H', mascara?: number, version?: number, tramos?: {modo, texto}[]}} [op]
   */
  function crear(texto, op) {
    op = op || {};
    var nivel = op.nivel || 'M';
    if (!(nivel in NIVELES)) throw new Error('Nivel de corrección desconocido: usa L, M, Q o H.');
    var ts = op.tramos || tramos(String(texto));
    var v, bits;
    for (v = op.version || 1; v <= 40; v++) {
      if (!ts.every(function (s) { return cabe(s, v); })) { if (op.version) break; continue; }
      bits = [];
      ts.forEach(function (s) { bitsDeTramo(s, v, bits); });
      if (bits.length <= palabrasDeDatos(v, nivel) * 8) break;
      if (op.version) { v = 41; break; }
    }
    if (v > 40 || !bits) throw new Error('El texto es demasiado largo para un código QR.');
    var cap = palabrasDeDatos(v, nivel) * 8;
    for (var i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    var datos = [];
    for (i = 0; i < bits.length; i += 8) { var b = 0; for (var j = 0; j < 8; j++) b = b << 1 | bits[i + j]; datos.push(b); }
    for (var relleno = 0xEC; datos.length < cap / 8; relleno ^= 0xEC ^ 0x11) datos.push(relleno);
    var final = intercalar(datos, v, nivel);
    var M = new Matriz(v);
    patronesFijos(M, v);
    recorrido(M, function (x, y, k) { M.m[y][x] = k < final.length * 8 ? bit(final[k >>> 3], 7 - (k & 7)) : false; });
    var mejor = op.mascara, menor = Infinity;
    if (mejor == null) {
      for (var k2 = 0; k2 < 8; k2++) {
        enmascarar(M, k2); formato(M, nivel, k2);
        var pen = penalizacion(M.m);
        if (pen < menor) { menor = pen; mejor = k2; }
        enmascarar(M, k2);
      }
    }
    enmascarar(M, mejor); formato(M, nivel, mejor);
    return { version: v, nivel: nivel, mascara: mejor, tamano: M.n, modulos: M.m, palabras: final, datos: datos };
  }

  // ---------- lectura de la matriz ----------
  function distanciaBits(a, b) { var x = a ^ b, c = 0; while (x) { c += x & 1; x >>>= 1; } return c; }
  function leerFormato(m) {
    var n = m.length, a = 0, b = 0, i;
    function g(x, y) { return m[y][x] ? 1 : 0; }
    for (i = 0; i <= 5; i++) a |= g(8, i) << i;
    a |= g(8, 7) << 6 | g(8, 8) << 7 | g(7, 8) << 8;
    for (i = 9; i < 15; i++) a |= g(14 - i, 8) << i;
    for (i = 0; i < 8; i++) b |= g(n - 1 - i, 8) << i;
    for (i = 8; i < 15; i++) b |= g(8, n - 15 + i) << i;
    var mejor = null, dmin = 99;
    ['L', 'M', 'Q', 'H'].forEach(function (nv) {
      for (var k = 0; k < 8; k++) {
        var f = bitsFormato(nv, k), d = Math.min(distanciaBits(f, a), distanciaBits(f, b));
        if (d < dmin) { dmin = d; mejor = { nivel: nv, mascara: k }; }
      }
    });
    if (dmin > 3) throw new Error('No se pudo leer el formato del código QR.');
    return mejor;
  }
  function leerVersion(m) {
    var n = m.length, v = (n - 17) / 4;
    if (v !== Math.floor(v) || v < 1 || v > 40) throw new Error('El tamaño del código QR no es válido.');
    if (v < 7) return v;
    var a = 0, b = 0;
    for (var i = 0; i < 18; i++) {
      var p = n - 11 + i % 3, c = Math.floor(i / 3);
      if (m[c][p]) a |= 1 << i;
      if (m[p][c]) b |= 1 << i;
    }
    var mejor = v, dmin = 99;
    for (var k = 7; k <= 40; k++) { var f = bitsVersion(k), d = Math.min(distanciaBits(f, a), distanciaBits(f, b)); if (d < dmin) { dmin = d; mejor = k; } }
    if (dmin <= 3 && mejor === v) return v;
    if (dmin <= 3) throw new Error('El tamaño del código QR no coincide con su versión.');
    return v;
  }
  function leerTramos(bytes, v) {
    var pos = 0, texto = '';
    function lee(nb) { var r = 0; for (var i = 0; i < nb; i++, pos++) r = r << 1 | ((bytes[pos >>> 3] >>> (7 - (pos & 7))) & 1); return r; }
    var total = bytes.length * 8;
    while (pos + 4 <= total) {
      var modo = lee(4), c, i;
      if (modo === 0) break;
      if (modo === 1) {
        c = lee(bitsConteo('numerico', v));
        for (i = 0; i + 3 <= c; i += 3) { var g = lee(10); if (g > 999) throw new Error('Datos numéricos no válidos en el QR.'); texto += ('00' + g).slice(-3); }
        if (c % 3 === 2) texto += ('0' + lee(7)).slice(-2); else if (c % 3 === 1) texto += lee(4);
      } else if (modo === 2) {
        c = lee(bitsConteo('alfanumerico', v));
        for (i = 0; i + 2 <= c; i += 2) { var d = lee(11); texto += ALFANUM[Math.floor(d / 45)] + ALFANUM[d % 45]; }
        if (c % 2) texto += ALFANUM[lee(6)];
      } else if (modo === 4) {
        c = lee(bitsConteo('bytes', v));
        var bs = new Uint8Array(c);
        for (i = 0; i < c; i++) bs[i] = lee(8);
        texto += decodificarBytes(bs);
      } else if (modo === 7) { // ECI: se lee y se ignora (se asume UTF-8)
        var e = lee(8); if (e & 0x80) lee((e & 0x40) ? 16 : 8);
      } else throw new Error('El código QR usa un modo que la app no lee.');
      if (pos > total) throw new Error('El código QR está incompleto.');
    }
    return texto;
  }
  function decodificarBytes(bs) {
    try { if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(bs); } catch (e) { /* no es UTF-8: Latin-1 */ }
    var s = ''; for (var i = 0; i < bs.length; i++) s += String.fromCharCode(bs[i]);
    if (typeof TextDecoder === 'undefined') { try { return decodeURIComponent(escape(s)); } catch (e2) { /* Latin-1 */ } }
    return s;
  }

  /** @param {boolean[][]} modulos  [y][x], true = negro. @returns {string} */
  function leerMatriz(modulos) {
    var n = modulos.length, v = leerVersion(modulos), f = leerFormato(modulos);
    var M = new Matriz(v);
    patronesFijos(M, v);
    var mf = MASCARAS[f.mascara], palabras = new Uint8Array(palabrasTotales(v));
    recorrido(M, function (x, y, k) {
      if (k >= palabras.length * 8) return;
      var b = modulos[y][x] !== mf(x, y);
      if (b) palabras[k >>> 3] |= 1 << (7 - (k & 7));
    });
    if (n !== M.n) throw new Error('El tamaño del código QR no es válido.');
    var k = NIVELES[f.nivel], nb = BLOQUES[k][v], ec = EC_POR_BLOQUE[k][v], tot = palabras.length;
    var cortos = nb - tot % nb, largoCorto = Math.floor(tot / nb), bloques = [], p = 0, i, j;
    for (j = 0; j < nb; j++) bloques.push(new Array(largoCorto + (j < cortos ? 0 : 1)));
    for (i = 0; i < largoCorto - ec; i++) for (j = 0; j < nb; j++) bloques[j][i] = palabras[p++];
    for (j = cortos; j < nb; j++) bloques[j][largoCorto - ec] = palabras[p++];
    for (i = largoCorto - ec; i < largoCorto; i++) for (j = 0; j < nb; j++) bloques[j][i + (j < cortos ? 0 : 1)] = palabras[p++];
    var datos = [];
    bloques.forEach(function (b) { corregir(b, ec); for (var q = 0; q < b.length - ec; q++) datos.push(b[q]); });
    return leerTramos(datos, v);
  }

  // ---------- lectura de una imagen ----------
  function gris(img) {
    var w = img.width, h = img.height, d = img.data, g = new Uint8Array(w * h);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return g;
  }
  /** Blanco y negro con umbral local (promedio de la vecindad), con imagen integral. */
  function binarizar(g, w, h) {
    var I = new Float64Array((w + 1) * (h + 1)), x, y;
    for (y = 0; y < h; y++) { var s = 0; for (x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    var r = Math.max(8, Math.round(Math.min(w, h) / 16)), b = new Uint8Array(w * h);
    var min = 255, max = 0;
    for (x = 0; x < g.length; x++) { if (g[x] < min) min = g[x]; if (g[x] > max) max = g[x]; }
    var global = (min + max) / 2;
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        var suma = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        var media = suma / ((x1 - x0) * (y1 - y0)), v = g[y * w + x];
        // en zonas parejas (margen blanco, fondo) manda el umbral global
        b[y * w + x] = Math.abs(v - media) < 6 ? (v < global ? 1 : 0) : (v < media ? 1 : 0);
      }
    }
    return b;
  }
  function proporcion(c) {
    var t = c[0] + c[1] + c[2] + c[3] + c[4];
    if (t < 7) return 0;
    var mod = t / 7, tol = mod * 0.7;
    return Math.abs(mod - c[0]) < tol && Math.abs(mod - c[1]) < tol && Math.abs(3 * mod - c[2]) < 3 * tol &&
      Math.abs(mod - c[3]) < tol && Math.abs(mod - c[4]) < tol ? mod : 0;
  }
  /** Cuenta corridas negro-blanco-negro-blanco-negro a lo largo de una dirección, desde el centro. */
  function cruz(b, w, h, cx, cy, dx, dy, maximo) {
    function px(x, y) { x = Math.floor(x); y = Math.floor(y); return x >= 0 && y >= 0 && x < w && y < h ? b[y * w + x] : -1; }
    var c = [0, 0, 0, 0, 0], k = 0, x = cx, y = cy;
    if (px(x, y) !== 1) return null;
    while (px(x, y) === 1 && c[2] <= maximo) { c[2]++; x -= dx; y -= dy; }
    while (px(x, y) === 0 && c[1] <= maximo) { c[1]++; x -= dx; y -= dy; }
    while (px(x, y) === 1 && c[0] <= maximo) { c[0]++; x -= dx; y -= dy; }
    var ini = c[2];
    x = cx + dx; y = cy + dy;
    while (px(x, y) === 1 && c[2] <= maximo * 2) { c[2]++; x += dx; y += dy; k++; }
    while (px(x, y) === 0 && c[3] <= maximo) { c[3]++; x += dx; y += dy; }
    while (px(x, y) === 1 && c[4] <= maximo) { c[4]++; x += dx; y += dy; }
    if (!c[0] || !c[1] || !c[3] || !c[4]) return null;
    var mod = proporcion(c);
    if (!mod) return null;
    // centro del tramo negro central (coordenadas continuas: el píxel i va de i a i+1)
    var centro = (k - ini + 1) / 2;
    return { mod: mod, cx: cx + dx * centro, cy: cy + dy * centro };
  }
  function buscadores(b, w, h) {
    var cand = [], paso = Math.max(1, Math.floor(h / 300));
    for (var y = 0; y < h; y += paso) {
      var c = [0, 0, 0, 0, 0], est = 0;
      for (var x = 0; x <= w; x++) {
        var p = x < w ? b[y * w + x] : 0;
        if (est % 2 === 0) { if (p === 1) c[est]++; else if (est === 4) { revisar(x); desplazar(); } else { est++; c[est] = 1; } }
        else { if (p === 0) c[est]++; else { est++; c[est] = 1; } }
      }
      if (est === 4) revisar(w);
    }
    function desplazar() { c = [c[2], c[3], c[4], 1, 0]; est = 3; }
    function revisar(xFin) {
      var mod = proporcion(c);
      if (!mod) return;
      var cx = xFin - c[4] - c[3] - c[2] / 2;
      var v = cruz(b, w, h, cx, y + 0.5, 0, 1, mod * 4); if (!v) return;
      var hz = cruz(b, w, h, cx, v.cy, 1, 0, mod * 4); if (!hz) return;
      var d1 = cruz(b, w, h, hz.cx, v.cy, 1, 1, mod * 4);
      if (!d1) return;
      var m = (v.mod + hz.mod) / 2;
      if (Math.abs(v.mod - hz.mod) > m * 0.6) return;
      // juntar con un candidato cercano
      for (var i = 0; i < cand.length; i++) {
        var q = cand[i];
        if (Math.hypot(q.x - hz.cx, q.y - v.cy) < Math.max(q.mod, m) * 2.5) {
          q.x = (q.x * q.n + hz.cx) / (q.n + 1); q.y = (q.y * q.n + v.cy) / (q.n + 1); q.mod = (q.mod * q.n + m) / (q.n + 1); q.n++; return;
        }
      }
      cand.push({ x: hz.cx, y: v.cy, mod: m, n: 1 });
    }
    return cand;
  }
  /** Elige 3 buscadores y los ordena: arriba-izquierda, arriba-derecha, abajo-izquierda. */
  function trio(cand) {
    cand = cand.filter(function (c) { return c.n >= 2; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
    var mejor = null, menor = Infinity;
    for (var i = 0; i < cand.length; i++) for (var j = i + 1; j < cand.length; j++) for (var k = j + 1; k < cand.length; k++) {
      var t = [cand[i], cand[j], cand[k]], mods = t.map(function (c) { return c.mod; });
      var mm = (mods[0] + mods[1] + mods[2]) / 3;
      if (Math.max.apply(null, mods) > mm * 1.6 || Math.min.apply(null, mods) < mm / 1.6) continue;
      // el ángulo recto está en el vértice opuesto al lado más largo
      var d = [Math.hypot(t[1].x - t[2].x, t[1].y - t[2].y), Math.hypot(t[0].x - t[2].x, t[0].y - t[2].y), Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y)];
      var a = d.indexOf(Math.max.apply(null, d)), A = t[a], B = t[(a + 1) % 3], C = t[(a + 2) % 3];
      var l1 = Math.hypot(B.x - A.x, B.y - A.y), l2 = Math.hypot(C.x - A.x, C.y - A.y);
      if (l1 < mm * 10 || l2 < mm * 10) continue;
      var cos = ((B.x - A.x) * (C.x - A.x) + (B.y - A.y) * (C.y - A.y)) / (l1 * l2);
      var err = Math.abs(cos) + Math.abs(l1 - l2) / Math.max(l1, l2) - Math.min(4, t[0].n + t[1].n + t[2].n) * 0.01;
      if (err < menor) {
        menor = err;
        var cr = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        mejor = cr > 0 ? [A, B, C] : [A, C, B];
      }
    }
    return menor < 0.6 ? mejor : null;
  }
  /** Transformación de perspectiva que lleva 4 puntos (u, v) a 4 puntos (x, y). */
  function perspectiva(de, a) {
    var A = [], B = [];
    for (var i = 0; i < 4; i++) {
      var u = de[i][0], v = de[i][1], x = a[i][0], y = a[i][1];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y);
    }
    for (var c = 0; c < 8; c++) {
      var piv = c;
      for (var r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      var t = A[c]; A[c] = A[piv]; A[piv] = t; t = B[c]; B[c] = B[piv]; B[piv] = t;
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (r = 0; r < 8; r++) {
        if (r === c) continue;
        var f = A[r][c] / A[c][c];
        for (var k = c; k < 8; k++) A[r][k] -= f * A[c][k];
        B[r] -= f * B[c];
      }
    }
    var h = B.map(function (bv, i2) { return bv / A[i2][i2]; });
    return function (u, v) { var z = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / z, (h[3] * u + h[4] * v + h[5]) / z]; };
  }
  function buscarAlineacion(b, w, h, ex, ey, mod) {
    function px(x, y) { x = Math.floor(x); y = Math.floor(y); return x >= 0 && y >= 0 && x < w && y < h ? b[y * w + x] : 0; }
    var mejor = null, max = -1, r = Math.round(mod * 5);
    var offs = []; for (var a = 0; a < 8; a++) offs.push([Math.cos(a * Math.PI / 4), Math.sin(a * Math.PI / 4)]);
    for (var y = Math.floor(ey - r) + 0.5; y <= ey + r; y++) for (var x = Math.floor(ex - r) + 0.5; x <= ex + r; x++) {
      if (!px(x, y)) continue;
      var s = 0;
      offs.forEach(function (o) { var k = Math.abs(o[0]) + Math.abs(o[1]) > 1.2 ? Math.SQRT2 : 1; if (!px(x + o[0] * mod * k, y + o[1] * mod * k)) s++; if (px(x + o[0] * mod * 2 * k, y + o[1] * mod * 2 * k)) s++; });
      s -= Math.hypot(x - ex, y - ey) / (mod * 20);
      if (s > max) { max = s; mejor = [x, y]; }
    }
    return max >= 13 ? mejor : null;
  }
  function muestrear(b, w, h, T, n) {
    var m = [];
    for (var y = 0; y < n; y++) {
      var fila = [];
      for (var x = 0; x < n; x++) {
        var p = T(x + 0.5, y + 0.5), px = Math.floor(p[0]), py = Math.floor(p[1]);
        fila.push(px >= 0 && py >= 0 && px < w && py < h ? b[py * w + px] === 1 : false);
      }
      m.push(fila);
    }
    return m;
  }
  function transpuesta(m) { return m.map(function (f, y) { return f.map(function (_, x) { return m[x][y]; }); }); }

  /**
   * Busca y lee un QR en una imagen RGBA ({data, width, height}, como ImageData).
   * @returns {{texto: string, puntos: number[][]}|null}
   */
  function leerImagen(img) {
    var w = img.width, h = img.height, b = binarizar(gris(img), w, h);
    var intentos = [b];
    // también en negativo (QR claro sobre fondo oscuro)
    var neg = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) neg[i] = 1 - b[i]; intentos.push(neg);
    for (var t = 0; t < intentos.length; t++) {
      var bb = intentos[t], tr = trio(buscadores(bb, w, h));
      if (!tr) continue;
      var TL = tr[0], TR = tr[1], BL = tr[2], mod = (TL.mod + TR.mod + BL.mod) / 3;
      var dim0 = Math.round((Math.hypot(TR.x - TL.x, TR.y - TL.y) + Math.hypot(BL.x - TL.x, BL.y - TL.y)) / 2 / mod) + 7;
      var cerca = 1 + 4 * Math.round((dim0 - 1) / 4), dims = [cerca, cerca + 4, cerca - 4]; // el lado siempre es 4·v + 17
      for (var d = 0; d < dims.length; d++) {
        var n = dims[d]; if (n < 21 || n > 177) continue;
        var BR = [TR.x + BL.x - TL.x, TR.y + BL.y - TL.y], puntos4 = null;
        if (n > 21) {
          var corr = 1 - 3 / (n - 7);
          var al = buscarAlineacion(bb, w, h, TL.x + corr * (BR[0] - TL.x), TL.y + corr * (BR[1] - TL.y), mod);
          if (al) puntos4 = [[3.5, 3.5], [n - 3.5, 3.5], [n - 6.5, n - 6.5], [3.5, n - 3.5], al];
        }
        var opciones = [];
        if (puntos4) opciones.push(perspectiva(puntos4.slice(0, 4), [[TL.x, TL.y], [TR.x, TR.y], puntos4[4], [BL.x, BL.y]]));
        // sin patrón de alineación la cuarta esquina se supone (paralelogramo); con perspectiva se corre un poco,
        // así que también se prueba movida hasta 1.5 módulos
        var corr2 = [[0, 0]];
        if (!puntos4) for (var a1 = -2; a1 <= 2; a1++) for (var a2 = -2; a2 <= 2; a2++) if (a1 || a2) corr2.push([a1 * 0.75, a2 * 0.75]);
        var ex1 = [(TR.x - TL.x) / (n - 7), (TR.y - TL.y) / (n - 7)], ey1 = [(BL.x - TL.x) / (n - 7), (BL.y - TL.y) / (n - 7)];
        corr2.forEach(function (c2) {
          var br = [BR[0] + c2[0] * ex1[0] + c2[1] * ey1[0], BR[1] + c2[0] * ex1[1] + c2[1] * ey1[1]];
          opciones.push(perspectiva([[3.5, 3.5], [n - 3.5, 3.5], [n - 3.5, n - 3.5], [3.5, n - 3.5]], [[TL.x, TL.y], [TR.x, TR.y], br, [BL.x, BL.y]]));
        });
        for (var o = 0; o < opciones.length; o++) {
          var T = opciones[o]; if (!T) continue;
          var m = muestrear(bb, w, h, T, n);
          var porProbar = [m, transpuesta(m)];
          for (var q = 0; q < porProbar.length; q++) {
            try {
              var texto = leerMatriz(porProbar[q]);
              return { texto: texto, puntos: [[TL.x, TL.y], [TR.x, TR.y], [BL.x, BL.y]] };
            } catch (e) { /* siguiente intento */ }
          }
        }
      }
    }
    return null;
  }

  /** Dibujo SVG del código (con margen de 4 módulos, como pide la norma). */
  function svg(qr, op) {
    op = op || {};
    var mg = op.margen == null ? 4 : op.margen, n = qr.tamano, t = n + 2 * mg, d = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (qr.modulos[y][x]) d += 'M' + (x + mg) + ' ' + (y + mg) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + ' ' + t + '" shape-rendering="crispEdges"' +
      (op.ancho ? ' width="' + op.ancho + '" height="' + op.ancho + '"' : '') + '>' +
      '<rect width="' + t + '" height="' + t + '" fill="' + (op.fondo || '#ffffff') + '"/><path d="' + d + '" fill="' + (op.color || '#000000') + '"/></svg>';
  }

  return {
    crear: crear, leerMatriz: leerMatriz, leerImagen: leerImagen, svg: svg,
    // para las pruebas
    _: { palabrasTotales: palabrasTotales, palabrasDeDatos: palabrasDeDatos, alineacion: alineacion, bitsFormato: bitsFormato,
      bitsVersion: bitsVersion, corregir: corregir, divisor: divisor, residuo: residuo, tramos: tramos, intercalar: intercalar }
  };
});
