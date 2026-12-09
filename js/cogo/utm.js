/*
 * COGO · UTM ↔ geográficas
 * Proyección transversa de Mercator con las series de Krüger hasta n⁶ (Karney 2011):
 * error menor a 0.1 mm dentro de la zona. Mismo método que GeographicLib.
 *
 * Elipsoides: GRS80 (el de los marcos oficiales de casi toda América y Europa: ITRF, SIRGAS, NAD83,
 * ETRS89; en México, ITRF2008 de INEGI) y WGS84 (GPS). Entre ellos hay menos de 1 mm.
 * Otro elipsoide se puede pasar como { a, f }. Ojo: cambiar de elipsoide NO cambia de datum;
 * NAD27 u otros datums viejos necesitan una transformación aparte.
 *
 * Latitud y longitud en grados decimales (Sur y Oeste negativos). Metros.
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var enNode = typeof module === 'object' && module.exports;
  var modulo = fabrica(enNode ? require('./angulos.js') : raiz.COGO.angulos);
  if (enNode) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.utm = modulo; }
})(typeof self !== 'undefined' ? self : this, function (angulos) {
  'use strict';

  var RAD = Math.PI / 180;
  var K0 = 0.9996, FALSO_ESTE = 500000, FALSO_NORTE_SUR = 10000000;
  var ELIPSOIDES = {
    GRS80: { a: 6378137, f: 1 / 298.257222101, nombre: 'GRS80 (ITRF, SIRGAS, NAD83, ETRS89…)' },
    WGS84: { a: 6378137, f: 1 / 298.257223563, nombre: 'WGS84 (GPS)' }
  };

  function elipsoide(e) {
    if (!e) return ELIPSOIDES.GRS80;
    if (typeof e === 'string') {
      if (!ELIPSOIDES[e]) throw new Error('Elipsoide desconocido: ' + e + '.');
      return ELIPSOIDES[e];
    }
    if (!Number.isFinite(e.a) || !Number.isFinite(e.f)) throw new Error('El elipsoide necesita semieje mayor (a) y aplanamiento (f).');
    return e;
  }

  /** Constantes de las series de Krüger para un elipsoide (se guardan para no recalcular). */
  var cache = [];
  function constantes(el) {
    for (var i = 0; i < cache.length; i++) if (cache[i].a === el.a && cache[i].f === el.f) return cache[i].c;
    var n = el.f / (2 - el.f), n2 = n * n, n3 = n2 * n, n4 = n3 * n, n5 = n4 * n, n6 = n5 * n;
    var c = {
      e: Math.sqrt(el.f * (2 - el.f)),
      A: el.a / (1 + n) * (1 + n2 / 4 + n4 / 64 + n6 / 256),
      alfa: [null,
        n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180 - 127 * n5 / 288 + 7891 * n6 / 37800,
        13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440 + 281 * n5 / 630 - 1983433 * n6 / 1935360,
        61 * n3 / 240 - 103 * n4 / 140 + 15061 * n5 / 26880 + 167603 * n6 / 181440,
        49561 * n4 / 161280 - 179 * n5 / 168 + 6601661 * n6 / 7257600,
        34729 * n5 / 80640 - 3418889 * n6 / 1995840,
        212378941 * n6 / 319334400],
      beta: [null,
        n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360 - 81 * n5 / 512 + 96199 * n6 / 604800,
        n2 / 48 + n3 / 15 - 437 * n4 / 1440 + 46 * n5 / 105 - 1118711 * n6 / 3870720,
        17 * n3 / 480 - 37 * n4 / 840 - 209 * n5 / 4480 + 5569 * n6 / 90720,
        4397 * n4 / 161280 - 11 * n5 / 504 - 830251 * n6 / 7257600,
        4583 * n5 / 161280 - 108847 * n6 / 3991680,
        20648693 * n6 / 638668800]
    };
    cache.push({ a: el.a, f: el.f, c: c });
    return c;
  }

  /** Zona UTM (1–60) de una longitud. En el límite exacto entre zonas se toma la del Este. */
  function zonaDeLongitud(lon) {
    var z = Math.floor((lon + 180) / 6) + 1;
    return Math.min(Math.max(z, 1), 60);
  }
  function meridianoCentral(zona) { return zona * 6 - 183; }

  /**
   * @param {number} lat  grados decimales (Sur negativo)
   * @param {number} lon  grados decimales (Oeste negativo)
   * @param {{zona?: number, elipsoide?: 'GRS80'|'WGS84'|{a,f}}} [opciones]
   * @returns {{este, norte, zona, hemisferio, factorEscala, convergencia, fueraDeZona}}
   *   convergencia en grados (ángulo del norte de cuadrícula al norte geográfico).
   */
  function geograficasAUtm(lat, lon, opciones) {
    opciones = opciones || {};
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error('Revisa la latitud.');
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error('Revisa la longitud.');
    if (lat < -80 || lat > 84) throw new Error('UTM solo cubre de 80° S a 84° N.');
    var el = elipsoide(opciones.elipsoide), c = constantes(el), e = c.e;
    var zona = opciones.zona != null ? opciones.zona : zonaDeLongitud(lon);
    if (!(zona >= 1 && zona <= 60 && Math.floor(zona) === zona)) throw new Error('La zona UTM debe ser un número del 1 al 60.');
    var dLon = lon - meridianoCentral(zona);
    if (dLon > 180) dLon -= 360; else if (dLon < -180) dLon += 360;

    var fi = lat * RAD, la = dLon * RAD;
    var cosLa = Math.cos(la), sinLa = Math.sin(la);
    var tau = Math.tan(fi);
    var sigma = Math.sinh(e * Math.atanh(e * tau / Math.sqrt(1 + tau * tau)));
    var tauP = tau * Math.sqrt(1 + sigma * sigma) - sigma * Math.sqrt(1 + tau * tau);
    var xiP = Math.atan2(tauP, cosLa);
    var etaP = Math.asinh(sinLa / Math.sqrt(tauP * tauP + cosLa * cosLa));

    var xi = xiP, eta = etaP, p = 1, q = 0;
    for (var j = 1; j <= 6; j++) {
      var a = c.alfa[j];
      xi += a * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
      eta += a * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
      p += 2 * j * a * Math.cos(2 * j * xiP) * Math.cosh(2 * j * etaP);
      q += 2 * j * a * Math.sin(2 * j * xiP) * Math.sinh(2 * j * etaP);
    }
    var x = K0 * c.A * eta, y = K0 * c.A * xi;

    var gamma = Math.atan(tauP / Math.sqrt(1 + tauP * tauP) * Math.tan(la)) + Math.atan2(q, p);
    var sinFi = Math.sin(fi);
    var k = K0 * (Math.sqrt(1 - e * e * sinFi * sinFi) * Math.sqrt(1 + tau * tau) / Math.sqrt(tauP * tauP + cosLa * cosLa)) *
      (c.A / el.a * Math.sqrt(p * p + q * q));

    return {
      este: x + FALSO_ESTE,
      norte: lat < 0 ? y + FALSO_NORTE_SUR : y,
      zona: zona,
      hemisferio: lat < 0 ? 'S' : 'N',
      factorEscala: k,
      convergencia: gamma / RAD,
      fueraDeZona: Math.abs(dLon) > 3 + 1e-9
    };
  }

  /**
   * @param {number} este  @param {number} norte  @param {number} zona  @param {'N'|'S'} hemisferio
   * @returns {{lat, lon, factorEscala, convergencia}}
   */
  function utmAGeograficas(este, norte, zona, hemisferio, opciones) {
    opciones = opciones || {};
    if (!Number.isFinite(este)) throw new Error('Revisa el Este (X).');
    if (!Number.isFinite(norte)) throw new Error('Revisa el Norte (Y).');
    if (!(zona >= 1 && zona <= 60 && Math.floor(zona) === zona)) throw new Error('La zona UTM debe ser un número del 1 al 60.');
    hemisferio = String(hemisferio || 'N').toUpperCase();
    if (hemisferio !== 'N' && hemisferio !== 'S') throw new Error('El hemisferio debe ser Norte (N) o Sur (S).');
    var el = elipsoide(opciones.elipsoide), c = constantes(el), e = c.e;

    var x = este - FALSO_ESTE, y = hemisferio === 'S' ? norte - FALSO_NORTE_SUR : norte;
    var eta = x / (K0 * c.A), xi = y / (K0 * c.A);
    var xiP = xi, etaP = eta, p = 1, q = 0;
    for (var j = 1; j <= 6; j++) {
      var b = c.beta[j];
      xiP -= b * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      etaP -= b * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      p -= 2 * j * b * Math.cos(2 * j * xi) * Math.cosh(2 * j * eta);
      q += 2 * j * b * Math.sin(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var sinhEtaP = Math.sinh(etaP), sinXiP = Math.sin(xiP), cosXiP = Math.cos(xiP);
    var tauP = sinXiP / Math.sqrt(sinhEtaP * sinhEtaP + cosXiP * cosXiP);

    // Newton-Raphson para pasar de la latitud conforme a la geodésica
    var tau = tauP, d = 1, vueltas = 0;
    while (Math.abs(d) > 1e-12 && vueltas++ < 20) {
      var s = Math.sinh(e * Math.atanh(e * tau / Math.sqrt(1 + tau * tau)));
      var ti = tau * Math.sqrt(1 + s * s) - s * Math.sqrt(1 + tau * tau);
      d = (tauP - ti) / Math.sqrt(1 + ti * ti) * (1 + (1 - e * e) * tau * tau) / ((1 - e * e) * Math.sqrt(1 + tau * tau));
      tau += d;
    }
    var fi = Math.atan(tau);
    var la = Math.atan2(sinhEtaP, cosXiP);

    var gamma = Math.atan(Math.tan(xiP) * Math.tanh(etaP)) + Math.atan2(q, p);
    var sinFi = Math.sin(fi);
    var k = K0 * (Math.sqrt(1 - e * e * sinFi * sinFi) * Math.sqrt(1 + tau * tau) * Math.sqrt(sinhEtaP * sinhEtaP + cosXiP * cosXiP)) *
      (c.A / el.a / Math.sqrt(p * p + q * q));

    var lon = meridianoCentral(zona) + la / RAD;
    if (lon > 180) lon -= 360; else if (lon < -180) lon += 360;
    return { lat: fi / RAD, lon: lon, factorEscala: k, convergencia: gamma / RAD };
  }

  /* ---------- lectura de latitud y longitud escritas a mano ---------- */

  function separarLetra(texto, letras) {
    var t = String(texto == null ? '' : texto).trim().toUpperCase();
    var m = new RegExp('^([' + letras + '])\\s*(.*)$').exec(t) || new RegExp('^(.*?)\\s*([' + letras + '])$').exec(t);
    if (!m) return { letra: '', resto: t };
    return /^[A-Z]$/.test(m[1]) ? { letra: m[1], resto: m[2] } : { letra: m[2], resto: m[1] };
  }

  /*
   * Reglas para leer latitud y longitud, iguales en cualquier país (no se supone ningún hemisferio):
   *   - Con letra (N/S, E/O/W): manda la letra.                   "19 02 38 N", "S 33 27 00", "98 11 54 O"
   *   - Número decimal sin letra: convención del GPS, + = N/E, − = S/O.   "19.0439", "-98.1983"
   *   - Grados-minutos-segundos sin letra: solo con signo "−"; si no, falta la letra (faltaLetra = true),
   *     porque "98 11 54" puede ser Este u Oeste y adivinar daría un punto al otro lado del mundo.
   * Regresan {valor, faltaLetra}; valor es NaN si no se entiende.
   */
  function leerGeografica(texto, letras, negativas, contrarias, maximo) {
    var t = String(texto == null ? '' : texto);
    if (new RegExp('^\\s*[' + contrarias + ']|[' + contrarias + ']\\s*$', 'i').test(t)) return { valor: NaN, faltaLetra: false };
    var s = separarLetra(t, letras);
    var v = angulos.leerAngulo(s.resto);
    if (!Number.isFinite(v)) return { valor: NaN, faltaLetra: false };
    if (s.letra) {
      v = negativas.indexOf(s.letra) >= 0 ? -Math.abs(v) : Math.abs(v);
    } else {
      var conSigno = /^\s*[-+−]/.test(s.resto);
      var decimal = /^\s*[-+−]?(\d+([.,]\d+)?|[.,]\d+)\s*$/.test(s.resto);
      if (!conSigno && !decimal) return { valor: NaN, faltaLetra: true };
    }
    return Math.abs(v) <= maximo ? { valor: v, faltaLetra: false } : { valor: NaN, faltaLetra: false };
  }
  function leerLatitud(texto) { return leerGeografica(texto, 'NS', 'S', 'EWO', 90); }

  /**
   * Zona como la escriben GeoConvert, EPSG y los programas de SIG/CAD: número + hemisferio N o S
   * ("15N", "15 N", "19S", "14n"). Las letras de banda de MGRS ("15Q") NO se interpretan: son otra
   * notación y la S sería ambigua (banda S del norte o Sur); se reporta para avisar al usuario.
   * @returns {{zona, hemisferio: 'N'|'S'|''}|{zona, banda: string}|null}
   *   hemisferio '' = falta la letra; banda = escribió una letra de banda; null = no se entiende
   */
  function leerZona(texto) {
    var m = /^\s*(\d{1,2})\s*([A-Za-z]?)\s*$/.exec(String(texto == null ? '' : texto));
    if (!m) return null;
    var zona = +m[1], letra = m[2].toUpperCase();
    if (zona < 1 || zona > 60) return null;
    if (!letra || letra === 'N' || letra === 'S') return { zona: zona, hemisferio: letra };
    if (/[C-X]/.test(letra) && letra !== 'I' && letra !== 'O') return { zona: zona, banda: letra };
    return null;
  }
  function leerLongitud(texto) { return leerGeografica(texto, 'EWO', 'WO', 'NS', 180); }

  return {
    ELIPSOIDES: ELIPSOIDES,
    zonaDeLongitud: zonaDeLongitud,
    meridianoCentral: meridianoCentral,
    geograficasAUtm: geograficasAUtm,
    utmAGeograficas: utmAGeograficas,
    leerLatitud: leerLatitud,
    leerLongitud: leerLongitud,
    leerZona: leerZona
  };
});
