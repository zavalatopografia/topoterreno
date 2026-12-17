/*
 * Abre archivos .zip (KMZ de Google Earth, Shapefile en .zip, el DXF en .zip de TopoPuntos): lee el directorio central
 * y regresa cada archivo. Los guardados sin comprimir se copian; los comprimidos (deflate) se descomprimen con
 * DecompressionStream del navegador (Chrome y Android 80 o más nuevos), sin librerías y sin internet.
 *
 *   TTLIB.unzip.leer(bytes, inflar?) → Promise<{nombre, datos: Uint8Array}[]>
 *   inflar(Uint8Array) → Promise<Uint8Array> (en Node, las pruebas pasan zlib.inflateRawSync)
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.TTLIB = raiz.TTLIB || {}; raiz.TTLIB.unzip = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function inflarNavegador(datos) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('Este teléfono no puede abrir archivos comprimidos. Descomprímelo y abre el archivo de adentro.'));
    }
    var flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flujo).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  function esZip(b) { return b && b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04; }

  function leer(bytes, inflar) {
    inflar = inflar || inflarNavegador;
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var fin = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) return Promise.reject(new Error('El archivo .zip está dañado o incompleto.'));
    var cuantos = v.getUint16(fin + 10, true), p = v.getUint32(fin + 16, true);
    var nombres = new TextDecoder('utf-8'), tareas = [];
    for (var k = 0; k < cuantos; k++) {
      if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) return Promise.reject(new Error('El archivo .zip está dañado.'));
      var metodo = v.getUint16(p + 10, true), comp = v.getUint32(p + 20, true);
      var ln = v.getUint16(p + 28, true), lx = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
      var nombre = nombres.decode(b.subarray(p + 46, p + 46 + ln));
      p += 46 + ln + lx + lc;
      if (/\/$/.test(nombre)) continue;   // carpeta
      var ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      var datos = b.subarray(ini, ini + comp);
      if (metodo === 0) tareas.push(Promise.resolve({ nombre: nombre, datos: datos }));
      else if (metodo === 8) tareas.push((function (n, d) { return Promise.resolve(inflar(d)).then(function (x) { return { nombre: n, datos: new Uint8Array(x) }; }); })(nombre, datos));
      else return Promise.reject(new Error('El .zip viene comprimido de una forma que no conozco. Descomprímelo y abre el archivo de adentro.'));
    }
    return Promise.all(tareas);
  }

  return { leer: leer, esZip: esZip };
});
