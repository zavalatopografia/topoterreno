/*
 * Datos · Zonas UTM y los países que abarca cada una.
 * Cada zona mide 6° de longitud; la zona 1 empieza en 180° O. Entre paréntesis, la parte del país
 * que cae en esa zona cuando no es todo el país. Lista de los países y territorios principales;
 * las islas muy pequeñas pueden no aparecer. La zona exacta de un punto siempre la calcula
 * js/cogo/utm.js a partir de su longitud.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.DATOS = raiz.DATOS || {}; raiz.DATOS.zonasUtm = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Índice = número de zona. Separador: punto y coma.
  var TEXTO = [null,
    /* 1 */ 'Fiyi (parte este); Tonga (parte); Estados Unidos (islas Aleutianas)',
    /* 2 */ 'Samoa; Samoa Americana; Tonga; Niue',
    /* 3 */ 'Estados Unidos (Alaska oeste); Islas Cook',
    /* 4 */ 'Estados Unidos (Hawái, Alaska); Islas Cook; Kiribati (parte)',
    /* 5 */ 'Estados Unidos (Hawái este, Alaska); Polinesia Francesa (parte)',
    /* 6 */ 'Estados Unidos (Alaska); Polinesia Francesa (Tahití)',
    /* 7 */ 'Estados Unidos (Alaska); Canadá (Yukón); Polinesia Francesa (Marquesas)',
    /* 8 */ 'Canadá; Estados Unidos (Alaska sureste); Islas Pitcairn',
    /* 9 */ 'Canadá; Estados Unidos (Alaska sureste)',
    /* 10 */ 'Canadá; Estados Unidos',
    /* 11 */ 'México; Estados Unidos; Canadá',
    /* 12 */ 'México; Estados Unidos; Canadá; Chile (Isla de Pascua)',
    /* 13 */ 'México; Estados Unidos; Canadá',
    /* 14 */ 'México; Estados Unidos; Canadá',
    /* 15 */ 'México; Guatemala; El Salvador (extremo oeste); Estados Unidos; Canadá; Ecuador (Galápagos)',
    /* 16 */ 'México; Guatemala; Belice; El Salvador; Honduras; Nicaragua; Costa Rica; Cuba (extremo oeste); Estados Unidos; Canadá',
    /* 17 */ 'Costa Rica (este); Panamá; Nicaragua (este); Honduras (este); Cuba; Jamaica (oeste); Islas Caimán; Colombia (oeste); Ecuador; Perú (norte); Chile (islas Juan Fernández); Estados Unidos; Canadá',
    /* 18 */ 'Colombia; Perú; Ecuador (este); Panamá (Darién); Cuba (este); Jamaica; Haití; Bahamas; Venezuela (oeste); Chile (sur y oeste); Argentina (extremo oeste); Brasil (extremo oeste); Estados Unidos; Canadá',
    /* 19 */ 'Chile; Argentina (oeste); Bolivia (oeste); Perú (sur); Venezuela; Colombia (este); Brasil (oeste); República Dominicana; Haití (este); Puerto Rico; Aruba; Curazao; Estados Unidos; Canadá',
    /* 20 */ 'Argentina; Bolivia; Venezuela (este); Brasil; Paraguay (oeste); Guyana (oeste); Trinidad y Tobago; Antillas Menores; Puerto Rico (extremo este); Islas Malvinas (oeste); Canadá; Bermudas',
    /* 21 */ 'Argentina (este); Uruguay; Paraguay; Brasil; Bolivia (este); Guyana; Surinam; Venezuela (extremo este); Islas Malvinas; Canadá (Terranova oeste)',
    /* 22 */ 'Brasil; Uruguay (extremo este); Argentina (Misiones); Guayana Francesa; Canadá (Terranova); Groenlandia',
    /* 23 */ 'Brasil; Groenlandia',
    /* 24 */ 'Brasil; Groenlandia',
    /* 25 */ 'Brasil (este); Groenlandia',
    /* 26 */ 'Portugal (Azores); Cabo Verde (oeste); Groenlandia (este)',
    /* 27 */ 'Islandia; Cabo Verde; Groenlandia (este); España (Canarias, El Hierro)',
    /* 28 */ 'España (Canarias); Portugal (Madeira); Senegal; Gambia; Mauritania; Guinea-Bisáu; Guinea; Sierra Leona; Sáhara Occidental; Marruecos (sur); Islandia (este)',
    /* 29 */ 'Portugal; España (oeste); Irlanda; Reino Unido (oeste); Marruecos; Mauritania; Mali; Guinea; Liberia; Sierra Leona; Costa de Marfil',
    /* 30 */ 'España; Reino Unido; Francia (oeste); Marruecos (este); Argelia (oeste); Mali; Burkina Faso; Ghana; Costa de Marfil (este)',
    /* 31 */ 'España (Cataluña, Baleares); Francia; Bélgica; Países Bajos; Luxemburgo; Andorra; Reino Unido (este); Argelia; Mali (este); Níger; Burkina Faso (este); Benín; Togo; Ghana (este); Nigeria (oeste); Guinea Ecuatorial (Annobón)',
    /* 32 */ 'Alemania; Francia (este); Suiza; Italia (norte y oeste); Austria (oeste); Países Bajos (este); Luxemburgo (este); Dinamarca; Noruega; Suecia (oeste); Túnez; Argelia (este); Libia (oeste); Níger; Nigeria; Camerún; Guinea Ecuatorial; Gabón; Congo; Angola (oeste); Santo Tomé y Príncipe',
    /* 33 */ 'Alemania (este); Italia; Austria; Chequia; Polonia (oeste); Eslovaquia (oeste); Hungría (oeste); Eslovenia; Croacia; Bosnia y Herzegovina; Montenegro; Malta; Suecia; Noruega; Libia; Chad; Camerún; República Centroafricana; Congo; República Democrática del Congo; Angola; Namibia; Sudáfrica (oeste)',
    /* 34 */ 'Polonia; Hungría; Eslovaquia; Serbia; Albania; Macedonia del Norte; Grecia; Bulgaria (oeste); Rumanía (oeste); Lituania; Letonia; Finlandia (oeste); Suecia (este); Rusia (Kaliningrado); Libia; Chad; Sudán; República Democrática del Congo; Zambia; Botsuana; Namibia; Sudáfrica',
    /* 35 */ 'Finlandia; Estonia; Letonia; Lituania; Bielorrusia; Ucrania (oeste); Moldavia; Rumanía; Bulgaria; Grecia (este); Turquía (oeste); Rusia; Egipto; Sudán; Uganda; Ruanda; Burundi; Tanzania; República Democrática del Congo; Zambia; Zimbabue; Botsuana; Sudáfrica; Lesoto',
    /* 36 */ 'Ucrania; Rusia; Turquía; Chipre; Siria; Líbano; Israel; Palestina; Jordania; Egipto; Sudán; Sudán del Sur; Etiopía; Kenia; Uganda; Tanzania; Malaui; Mozambique; Zimbabue; Sudáfrica (este); Esuatini',
    /* 37 */ 'Rusia; Turquía; Georgia; Siria; Irak; Jordania; Arabia Saudita; Eritrea; Etiopía; Kenia; Somalia; Tanzania; Mozambique',
    /* 38 */ 'Rusia; Georgia; Armenia; Azerbaiyán; Turquía (este); Irak; Irán; Kuwait; Arabia Saudita; Yemen; Somalia; Yibuti; Etiopía (este); Madagascar (oeste); Comoras; Kazajistán (oeste)',
    /* 39 */ 'Rusia; Kazajistán; Azerbaiyán; Irán; Arabia Saudita; Baréin; Catar; Emiratos Árabes Unidos (oeste); Omán (oeste); Yemen; Madagascar; Seychelles',
    /* 40 */ 'Rusia; Kazajistán; Turkmenistán; Uzbekistán; Irán; Emiratos Árabes Unidos; Omán; Mauricio; Reunión',
    /* 41 */ 'Rusia; Kazajistán; Uzbekistán; Turkmenistán; Afganistán; Irán (este); Pakistán (oeste)',
    /* 42 */ 'Rusia; Kazajistán; Uzbekistán; Tayikistán; Kirguistán; Afganistán; Pakistán; India (oeste)',
    /* 43 */ 'Rusia; Kazajistán; Kirguistán; Tayikistán; China (oeste); Pakistán; India; Maldivas',
    /* 44 */ 'Rusia; Kazajistán; China; India; Nepal; Sri Lanka',
    /* 45 */ 'Rusia; Kazajistán (este); China; Mongolia (oeste); India; Nepal; Bután; Bangladés',
    /* 46 */ 'Rusia; China; Mongolia; India (este); Bangladés; Bután; Birmania',
    /* 47 */ 'Rusia; China; Mongolia; Birmania; Tailandia; Malasia (península); Indonesia (Sumatra)',
    /* 48 */ 'Rusia; China; Mongolia; Laos; Vietnam; Camboya; Tailandia (este); Malasia; Singapur; Indonesia',
    /* 49 */ 'Rusia; China; Mongolia; Vietnam (este); Malasia (Borneo); Indonesia; Brunéi',
    /* 50 */ 'Rusia; China; Mongolia (este); Filipinas (Palawan); Malasia (Sabah); Brunéi; Indonesia; Australia (oeste)',
    /* 51 */ 'Rusia; China; Corea del Norte; Taiwán; Filipinas; Indonesia; Timor Oriental; Australia',
    /* 52 */ 'Rusia; China (noreste); Corea del Norte; Corea del Sur; Japón (oeste); Filipinas (este); Indonesia; Timor Oriental; Palaos; Australia',
    /* 53 */ 'Rusia; Japón; Indonesia (Papúa); Australia',
    /* 54 */ 'Rusia; Japón; Papúa Nueva Guinea (oeste); Indonesia (Papúa este); Australia; Micronesia; Guam; Islas Marianas del Norte',
    /* 55 */ 'Rusia; Japón (islas del este); Papúa Nueva Guinea; Australia; Micronesia; Islas Marianas del Norte',
    /* 56 */ 'Rusia; Papúa Nueva Guinea (este); Australia (este); Islas Salomón; Micronesia',
    /* 57 */ 'Rusia; Islas Salomón; Micronesia; Australia (isla Lord Howe)',
    /* 58 */ 'Rusia; Nueva Caledonia; Vanuatu; Islas Salomón (este); Nueva Zelanda (oeste); Islas Marshall; Nauru; Kiribati (oeste)',
    /* 59 */ 'Rusia; Nueva Zelanda; Vanuatu (este); Islas Marshall; Kiribati; Tuvalu (oeste); Wallis y Futuna',
    /* 60 */ 'Rusia (extremo este); Nueva Zelanda; Fiyi; Tuvalu; Kiribati; Wallis y Futuna; Estados Unidos (islas Aleutianas oeste)'
  ];

  var ZONAS = [null];
  for (var z = 1; z <= 60; z++) {
    ZONAS.push({
      zona: z,
      oeste: -180 + (z - 1) * 6,   // longitud donde empieza (grados, Oeste negativo)
      este: -180 + z * 6,
      meridianoCentral: -183 + z * 6,
      paises: TEXTO[z].split(';').map(function (s) {
        var t = s.trim(), m = /^(.*?)\s*\((.*)\)$/.exec(t);
        return m ? { pais: m[1], parte: m[2] } : { pais: t, parte: '' };
      })
    });
  }

  function sinAcentos(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }

  /** Longitud en texto: 102° W, 96° E, 0°, 180° (W para Oeste, como en los equipos y planos). */
  function textoLongitud(g) { return g === 0 || Math.abs(g) === 180 ? Math.abs(g) + '°' : Math.abs(g) + '° ' + (g < 0 ? 'W' : 'E'); }

  /** "102° W – 96° W" */
  function rango(zona) { var z = ZONAS[zona]; return textoLongitud(z.oeste) + ' – ' + textoLongitud(z.este); }

  /** "México, Estados Unidos, Canadá, Chile (Isla de Pascua)" */
  function paisesDeZona(zona) {
    var z = ZONAS[zona];
    return z ? z.paises.map(function (p) { return p.parte ? p.pais + ' (' + p.parte + ')' : p.pais; }).join(', ') : '';
  }

  /** Todos los países de la lista, en orden alfabético. */
  function listaPaises() {
    var vistos = {};
    for (var z = 1; z <= 60; z++) ZONAS[z].paises.forEach(function (p) { vistos[p.pais] = true; });
    return Object.keys(vistos).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }

  /** Zonas de un país (sin importar acentos ni mayúsculas): [{zona, parte}]. */
  function zonasDePais(nombre) {
    var buscado = sinAcentos(nombre), out = [];
    if (!buscado) return out;
    for (var z = 1; z <= 60; z++) {
      ZONAS[z].paises.forEach(function (p) { if (sinAcentos(p.pais) === buscado) out.push({ zona: z, parte: p.parte }); });
    }
    return out;
  }

  /** Países cuyo nombre contiene el texto (para buscar mientras se escribe). */
  function buscarPaises(texto) {
    var t = sinAcentos(texto);
    if (!t) return [];
    return listaPaises().filter(function (p) { return sinAcentos(p).indexOf(t) >= 0; });
  }

  return { ZONAS: ZONAS, rango: rango, paisesDeZona: paisesDeZona, listaPaises: listaPaises, zonasDePais: zonasDePais, buscarPaises: buscarPaises };
});
