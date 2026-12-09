/*
 * COGO · Brújula y flecha
 * Hacia dónde apuntar la flecha que lleva a una mojonera.
 *  - El plano está en UTM: su norte es el de la cuadrícula. El norte verdadero (geográfico) difiere en la
 *    convergencia de meridianos γ (js/cogo/utm.js la da: es el azimut del norte de cuadrícula medido desde el
 *    norte verdadero), así que  azimut verdadero = azimut de cuadrícula + γ.
 *  - La brújula del teléfono mide desde el norte magnético. El norte verdadero difiere en la declinación magnética D
 *    (Este positiva): rumbo verdadero del teléfono = rumbo magnético + D.
 *  - La flecha gira (en sentido de las manecillas, desde lo alto del teléfono) = azimut verdadero − rumbo verdadero.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.COGO = raiz.COGO || {}; raiz.COGO.brujula = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(a) { var r = ((a % 360) + 360) % 360; return r >= 360 ? 0 : r; }

  /** Azimut verdadero a partir del de cuadrícula y la convergencia γ (grados). */
  function azimutVerdadero(azCuadricula, convergencia) {
    if (!Number.isFinite(azCuadricula)) return NaN;
    return norm(azCuadricula + (Number.isFinite(convergencia) ? convergencia : 0));
  }

  /**
   * Giro de la flecha (grados, [0, 360), en sentido de las manecillas) para que apunte al objetivo.
   * @param {number} azVerdadero  azimut verdadero hacia el objetivo
   * @param {number} rumboMagnetico  hacia dónde apunta lo alto del teléfono, según la brújula
   * @param {number|null} declinacion  declinación magnética (Este +). Sin ella la flecha puede desviarse unos grados.
   */
  function giroFlecha(azVerdadero, rumboMagnetico, declinacion) {
    if (!Number.isFinite(azVerdadero) || !Number.isFinite(rumboMagnetico)) return NaN;
    return norm(azVerdadero - (rumboMagnetico + (Number.isFinite(declinacion) ? declinacion : 0)));
  }

  /** Cómo decir el giro con palabras: 'de frente', 'a tu derecha', 'atrás de ti', 'a tu izquierda'. */
  function indicacion(giro) {
    if (!Number.isFinite(giro)) return '';
    var g = norm(giro);
    if (g <= 20 || g >= 340) return 'de frente';
    if (g < 160) return 'a tu derecha';
    if (g <= 200) return 'atrás de ti';
    return 'a tu izquierda';
  }

  return { azimutVerdadero: azimutVerdadero, giroFlecha: giroFlecha, indicacion: indicacion, normalizar: norm };
});
