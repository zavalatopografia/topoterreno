/*
 * Regla con la cámara: cuentas en 3D (sin interfaz).
 * Los puntos vienen de la realidad aumentada (WebXR / ARCore) en metros: {x, y, z}, con y hacia arriba.
 * Las matrices son de 4 × 4 en el orden de WebXR y WebGL (por columnas, Float32Array de 16).
 *   distancia(a, b)                 distancia en línea recta
 *   superficie(puntos)              superficie de la figura (plana) que forman, en m²
 *   proyectar(P, V, p, ancho, alto) dónde se ve un punto en la pantalla (para dibujar líneas y letreros)
 *   recortar(Va, Vb, cerca)         una línea que pasa por detrás del teléfono se corta en el plano de enfrente
 *   circulo(centro, normal, r, n)   puntos de un círculo sobre una superficie (la mira)
 *   cupo(registro, ahora, límites)  cuántos puntos gratis quedan hoy y en la semana
 *   elegir(plano, prof, opc)        qué punto usar: el de la superficie o el de la profundidad de la cámara
 *   aMundo(pose, c)                 punto de la cámara → mundo (pose = la matriz de la cámara)
 *   mediana3(puntos)                mediana por eje (la mira sin temblor), dispersion(puntos) qué tanto tiembla
 *   medianaProfundidad(valores)     profundidad de un cuadrito alrededor del centro, sin los valores sueltos
 *   movimiento(muestras, mínimos)   si ya se movió el teléfono lo suficiente para que calcule bien la escala
 *   caminar(estado, p, paso)        cuánto ha caminado (sin contar el movimiento de la mano)
 *   escala(medida, real)            factor para corregir con algo de medida conocida
 *   escalaAprendida(factores)       la corrección de este teléfono, solo si varias correcciones coinciden
 *   incidencia(camara, punto, normal)  con qué ángulo se ve la superficie (90° = de frente, 0° = de canto)
 * De dónde salen las reglas (investigación, 2026-12):
 *  - Con una sola cámara la escala se calcula con el acelerómetro y necesita movimiento variado: en línea recta
 *    9.2 % de error, en círculo 6.4 %, en forma de 8 4.8 % (Quantifying Motion Excitation for Metric Scale
 *    Observability in Monocular VIO). Por eso al empezar se pide mover el teléfono en forma de 8.
 *  - Más tiempo moviéndolo afina la escala: en ORB-SLAM3 el error de escala es de 5 % a los 2 s y de 1 % a los 15 s
 *    (Campos et al., 2021). De ahí la "calibración fina" de 15 s. Cuenta solo el tiempo en movimiento.
 *  - Al caminar o al perder la imagen la escala se puede desviar: se pide un 8 corto otra vez.
 *  - La mira se suaviza con la mediana de los últimos golpes (como meaSure, mediana de 5) y el punto se toma de lo que
 *    se veía justo antes de tocar +, porque el dedo mueve el teléfono.
 *  - Superficie contra profundidad: si coinciden a 2 cm, la superficie; si no, la más cercana (la línea de vista
 *    choca primero con lo más cercano; un plano "alargado" queda detrás).
 *  - ARCore puede equivocarse en la escala unos por ciento, distinto en cada sesión: la corrección con una medida
 *    conocida vale para esa sesión (factor entre 0.5 y 2, como meaSure).
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.regla = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function valido(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z); }
  function resta(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function cruz(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function largo(v) { return Math.hypot(v.x, v.y, v.z); }

  function distancia(a, b) {
    if (!valido(a) || !valido(b)) throw new Error('Faltan las coordenadas de un punto.');
    return largo(resta(b, a));
  }

  /**
   * Superficie de un polígono plano en 3D: la mitad del largo de la suma de productos cruz (relativos al primer
   * punto para no perder decimales). Si los puntos no están en un mismo plano, da la de su "sombra" sobre el plano
   * que mejor les queda. Menos de 3 puntos: 0.
   */
  function superficie(puntos) {
    var P = (puntos || []).filter(valido);
    if (P.length < 3) return 0;
    var o = P[0], s = { x: 0, y: 0, z: 0 };
    for (var i = 1; i < P.length - 1; i++) {
      var c = cruz(resta(P[i], o), resta(P[i + 1], o));
      s.x += c.x; s.y += c.y; s.z += c.z;
    }
    return largo(s) / 2;
  }

  /** M (por columnas) × [x, y, z, w] */
  function por(M, v) {
    return [
      M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12] * v[3],
      M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13] * v[3],
      M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14] * v[3],
      M[3] * v[0] + M[7] * v[1] + M[11] * v[2] + M[15] * v[3]
    ];
  }

  /** Punto del mundo → coordenadas de la cámara (V = matriz de vista, la inversa de la pose de la cámara). */
  function aCamara(V, p) { var r = por(V, [p.x, p.y, p.z, 1]); return { x: r[0], y: r[1], z: r[2] }; }

  /**
   * Punto en coordenadas de la cámara → pixeles de la pantalla (x a la derecha, y hacia abajo).
   * detras = true si queda detrás del teléfono (no se dibuja).
   */
  function aPantalla(P, c, ancho, alto) {
    var r = por(P, [c.x, c.y, c.z, 1]);
    if (r[3] <= 1e-9) return { x: NaN, y: NaN, detras: true };
    return { x: (r[0] / r[3] + 1) / 2 * ancho, y: (1 - r[1] / r[3]) / 2 * alto, detras: false };
  }
  function proyectar(P, V, p, ancho, alto) { return aPantalla(P, aCamara(V, p), ancho, alto); }

  /**
   * Corta una línea (en coordenadas de la cámara: se ve hacia −z) para que no pase por detrás del teléfono.
   * @returns {[a, b]|null} null si toda queda detrás
   */
  function recortar(a, b, cerca) {
    var lim = -(cerca || 0.05), da = a.z <= lim, db = b.z <= lim;
    if (da && db) return [a, b];
    if (!da && !db) return null;
    var t = (lim - a.z) / (b.z - a.z), q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: lim };
    return da ? [a, q] : [q, b];
  }

  /** n puntos de un círculo de radio r con centro en c, sobre el plano de normal dada. */
  function circulo(c, normal, r, n) {
    var nn = largo(normal) || 1, N = { x: normal.x / nn, y: normal.y / nn, z: normal.z / nn };
    var ref = Math.abs(N.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    var u = cruz(N, ref), lu = largo(u); u = { x: u.x / lu, y: u.y / lu, z: u.z / lu };
    var w = cruz(N, u), out = [];
    for (var i = 0; i < n; i++) {
      var t = 2 * Math.PI * i / n, cs = Math.cos(t) * r, sn = Math.sin(t) * r;
      out.push({ x: c.x + u.x * cs + w.x * sn, y: c.y + u.y * cs + w.y * sn, z: c.z + u.z * cs + w.z * sn });
    }
    return out;
  }

  function inicioDelDia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

  /**
   * Puntos gratis: registro = horas (ms) en que se puso cada punto. "Hoy" es el día del calendario del teléfono;
   * "la semana" son los últimos 7 días contando hoy.
   * @returns {{hoy, semana, quedan}} quedan = cuántos se pueden poner ahora (lo menor de los dos límites)
   */
  function cupo(registro, ahora, limites) {
    limites = limites || { dia: 4, semana: 12 };
    var hoy0 = inicioDelDia(ahora), sem0 = hoy0 - 6 * 86400000;
    // 6 días antes de hoy a la medianoche (con cambio de horario la cuenta puede variar una hora: no importa aquí)
    var hoy = 0, semana = 0;
    (registro || []).forEach(function (t) {
      if (!Number.isFinite(t) || t > ahora.getTime()) return;
      if (t >= hoy0) hoy++;
      if (t >= sem0) semana++;
    });
    return { hoy: hoy, semana: semana, quedan: Math.max(0, Math.min(limites.dia - hoy, limites.semana - semana)) };
  }

  /** Punto en coordenadas de la cámara → mundo; pose = matriz de la cámara (la inversa de V). */
  function aMundo(pose, c) { return aCamara(pose, c); }

  /**
   * Como el iPhone con LiDAR, pero con la profundidad que calcula la cámara (ARCore): se compara el punto de la
   * superficie (un plano que el teléfono reconoce, y que a veces "alarga" más allá de lo que ve) con la profundidad
   * medida en el centro de la imagen.
   * @param {{x,y,z}|null} plano  el punto de la superficie en coordenadas de la cámara (se ve hacia −z)
   * @param {number|null} prof  la profundidad en el centro, en metros (0 o null = no hay)
   * @param {{abs?: number, rel?: number}} [opc]  cuánto pueden diferir y seguir "de acuerdo": lo mayor de abs (2 cm)
   *   y rel (3 % de la distancia)
   * @returns {{fuente: 'plano'|'profundidad'|null, p: {x,y,z}|null, diferencia: number|null}}
   *   diferencia = (superficie − profundidad) / profundidad. De acuerdo: la superficie (es más estable). En
   *   desacuerdo: la más cercana. Si solo hay una, esa.
   */
  function elegir(plano, prof, opc) {
    opc = opc || {};
    var abs = opc.abs == null ? 0.02 : opc.abs, rel = opc.rel == null ? 0.03 : opc.rel;
    var hayP = Number.isFinite(prof) && prof > 0.05;
    var hayS = plano && valido(plano) && plano.z < -0.05;
    var porProf = hayP ? { x: 0, y: 0, z: -prof } : null;
    if (!hayS && !hayP) return { fuente: null, p: null, diferencia: null };
    if (!hayS) return { fuente: 'profundidad', p: porProf, diferencia: null };
    if (!hayP) return { fuente: 'plano', p: plano, diferencia: null };
    var ds = -plano.z, dif = (ds - prof) / prof;
    if (Math.abs(ds - prof) <= Math.max(abs, rel * prof)) return { fuente: 'plano', p: plano, diferencia: dif };
    return ds < prof ? { fuente: 'plano', p: plano, diferencia: dif } : { fuente: 'profundidad', p: porProf, diferencia: dif };
  }

  function medianaDe(v) {
    var a = v.slice().sort(function (x, y) { return x - y; }), n = a.length;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }
  /** Mediana por eje de varios puntos 3D: quita los saltos sin el retraso de un promedio. null si no hay. */
  function mediana3(puntos) {
    var P = (puntos || []).filter(valido);
    if (!P.length) return null;
    return { x: medianaDe(P.map(function (p) { return p.x; })), y: medianaDe(P.map(function (p) { return p.y; })),
      z: medianaDe(P.map(function (p) { return p.z; })) };
  }
  /** Lo más lejos que queda un punto de la mediana (qué tanto tiembla la mira), en metros. */
  function dispersion(puntos) {
    var m = mediana3(puntos); if (!m) return null;
    return puntos.filter(valido).reduce(function (s, p) { return Math.max(s, largo(resta(p, m))); }, 0);
  }
  /** Mediana de las profundidades válidas (> 5 cm) de un cuadrito; null si menos de la mitad son válidas. */
  function medianaProfundidad(valores) {
    var v = (valores || []).filter(function (x) { return Number.isFinite(x) && x > 0.05; });
    if (!v.length || v.length * 2 < (valores || []).length) return null;
    return medianaDe(v);
  }

  /**
   * ¿Ya se movió el teléfono lo suficiente para calcular bien la escala? Con una sola cámara la escala sale del
   * acelerómetro y necesita movimiento en más de una dirección (un 8 o un círculo), no en línea recta.
   * @param {{t, x, y, z}[]} muestras  posiciones de la cámara (t en ms, metros)
   * @param {{segundos?, recorrido?, ancho?, vmin?}} [min]  por omisión 2.5 s en movimiento, 0.6 m de recorrido y 15 cm
   *   de ancho (el 2.º lado más largo de la caja que envuelve el movimiento: en línea recta es 0). "En movimiento" =
   *   los tramos a más de vmin (5 cm/s); quieto no cuenta.
   * @returns {{duracion, enMovimiento, recorrido, ancho, progreso, listo}} progreso de 0 a 1
   */
  function movimiento(muestras, min) {
    min = min || {};
    var S = (min.segundos == null ? 2.5 : min.segundos), Rm = (min.recorrido == null ? 0.6 : min.recorrido), A = (min.ancho == null ? 0.15 : min.ancho);
    var vmin = min.vmin == null ? 0.05 : min.vmin;
    var M = (muestras || []).filter(function (m) { return valido(m) && Number.isFinite(m.t); });
    if (M.length < 2) return { duracion: 0, enMovimiento: 0, recorrido: 0, ancho: 0, progreso: 0, listo: false };
    var rec = 0, mov = 0, lo = { x: M[0].x, y: M[0].y, z: M[0].z }, hi = { x: M[0].x, y: M[0].y, z: M[0].z };
    for (var i = 1; i < M.length; i++) {
      var d = largo(resta(M[i], M[i - 1])), dt = (M[i].t - M[i - 1].t) / 1000;
      rec += d;
      if (dt > 0 && d / dt >= vmin) mov += dt;
      ['x', 'y', 'z'].forEach(function (k) { lo[k] = Math.min(lo[k], M[i][k]); hi[k] = Math.max(hi[k], M[i][k]); });
    }
    var lados = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z].sort(function (a, b) { return b - a; });
    var dur = (M[M.length - 1].t - M[0].t) / 1000;
    var prog = Math.min(1, mov / S, rec / Rm, lados[1] / A);
    return { duracion: dur, enMovimiento: mov, recorrido: rec, ancho: lados[1], progreso: Math.max(0, prog), listo: prog >= 1 };
  }

  /**
   * Cuánto ha caminado la persona, sin contar el movimiento de la mano al apuntar: solo cuenta cuando se aleja al
   * menos "paso" (30 cm) del último lugar contado.
   * @param {{ult, total}|null} estado  null = empezar aquí
   * @param {{x,y,z}} p  dónde está la cámara ahora
   * @returns {{ult, total}} total en metros
   */
  function caminar(estado, p, paso) {
    paso = paso == null ? 0.3 : paso;
    if (!valido(p)) return estado || null;
    if (!estado || !valido(estado.ult)) return { ult: { x: p.x, y: p.y, z: p.z }, total: 0 };
    var d = largo(resta(p, estado.ult));
    return d >= paso ? { ult: { x: p.x, y: p.y, z: p.z }, total: estado.total + d } : estado;
  }

  /**
   * Corrección con algo de medida conocida: factor k = real / medida. Las longitudes se multiplican por k y las
   * superficies por k². Fuera de 0.5–2 no es un error de escala sino una medida equivocada: se avisa.
   */
  function escala(medida, real) {
    if (!Number.isFinite(medida) || medida <= 0) throw new Error('Escoge una medida de la lista.');
    if (!Number.isFinite(real) || real <= 0) throw new Error('Escribe cuánto mide de verdad (un número mayor que cero).');
    var k = real / medida;
    if (k < 0.5 || k > 2) throw new Error('La diferencia es demasiado grande para ser de la cámara: revisa que escogiste la medida correcta.');
    return k;
  }

  /**
   * "Se va entrenando": cada corrección con una medida conocida se guarda. Si de las últimas 5 hay al menos 3 que
   * coinciden (a 2 % de la mediana), el teléfono tiene un error de escala propio y se corrige solo con la mediana de
   * esas. Si no coinciden, el error cambia de una vez a otra (así es ARCore) y no se corrige nada.
   * @param {number[]} factores  del más viejo al más nuevo
   * @returns {number|null}
   */
  function escalaAprendida(factores, opc) {
    opc = opc || {};
    var tol = opc.tol == null ? 0.02 : opc.tol, min = opc.minimo == null ? 3 : opc.minimo;
    var k = (factores || []).filter(function (x) { return Number.isFinite(x) && x >= 0.5 && x <= 2; }).slice(-5);
    if (k.length < min) return null;
    var med = medianaDe(k), juntos = k.filter(function (x) { return Math.abs(x - med) <= tol * med; });
    return juntos.length >= min ? medianaDe(juntos) : null;
  }

  /**
   * Ángulo entre la línea de vista y la superficie, en grados: 90 = de frente, 0 = de canto. De canto, un error
   * pequeño en la imagen se vuelve grande en la superficie (crece como 1 / seno del ángulo).
   * @returns {number|null}
   */
  function incidencia(camara, punto, normal) {
    if (!valido(camara) || !valido(punto) || !valido(normal)) return null;
    var v = resta(punto, camara), lv = largo(v), ln = largo(normal);
    if (lv < 1e-9 || ln < 1e-9) return null;
    var s = Math.abs((v.x * normal.x + v.y * normal.y + v.z * normal.z) / (lv * ln));
    return Math.asin(Math.min(1, s)) * 180 / Math.PI;
  }

  return { distancia: distancia, superficie: superficie, proyectar: proyectar, aCamara: aCamara, aPantalla: aPantalla,
    recortar: recortar, circulo: circulo, cupo: cupo, elegir: elegir, aMundo: aMundo,
    mediana3: mediana3, dispersion: dispersion, medianaProfundidad: medianaProfundidad, movimiento: movimiento, caminar: caminar, escala: escala,
    escalaAprendida: escalaAprendida, incidencia: incidencia };
});
