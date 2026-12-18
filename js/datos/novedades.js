/*
 * Datos · Versión y novedades de TopoTerreno (mayor.menor.parche).
 * parche = arreglos; menor = algo nuevo; mayor = algo deja de servir. Cada entrada dice directo qué se hizo.
 * sw.js usa el mismo número en su CACHE ('topoterreno-1.0.0'); la prueba lo revisa.
 *
 * Sin interfaz, sin internet.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = modulo;
  else { raiz.DATOS = raiz.DATOS || {}; raiz.DATOS.novedades = modulo; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LISTA = [
    { version: '2.2.2', fecha: '2026-12-18', cambios: [
      'La app abre al instante aunque tengas poca señal: ya no espera al internet para arrancar.',
      'Gasta menos batería: el GPS y la brújula solo trabajan en las pantallas que los usan (el croquis y Fotos) y se apagan solos al salir.',
      'Midiendo caminando, y mientras te lleva a una mojonera, la pantalla ya no se apaga: con la pantalla apagada se perdían puntos.',
      'Arreglado: en Mi terreno y midiendo caminando, un toque en un botón a veces no hacía nada porque la hoja se rehacía con cada posición del GPS.',
      'Medir con la cámara y la lista de Fotos gastan menos memoria y van más fluidas.',
      'Cuando hay versión nueva se pone sola al volver al inicio, y arriba te avisa.',
      'Arreglado: al actualizarse, TopoTerreno borraba la copia guardada de TopoPuntos y TopoPuntos dejaba de abrir sin señal. Ahora solo borra sus propias copias viejas.'
    ] },
    { version: '2.2.1', fecha: '2026-12-17', cambios: [
      'Arreglado: Medir con la cámara volvió a abrir. En la 2.2.0, en algunos teléfonos decía "No se pudo abrir la cámara para medir".',
      'Exportar ya no muestra el mapa: tiene su propia pantalla, como el inicio, con tu archivo arriba (con su dibujo) y los formatos en tarjetas.'
    ] },
    { version: '2.2.0', fecha: '2026-12-17', cambios: [
      'Exportar ahora es para pasar un archivo a otro formato: al entrar eliges el archivo y tocas el formato que quieres.',
      'Ya no aparece el formato que ya tiene tu archivo, ni los de mapas cuando el archivo no tiene ubicación.',
      'Si para llegar a un formato hay que pasar por otro (por ejemplo, de KMZ a KML y luego a UTM para el DXF), se hace solo y arriba sale un aviso chico de por dónde pasó.',
      'Ahora abre también KMZ, GPX, GeoJSON y Shapefile (.zip o .shp, con su sistema de coordenadas si trae .prj).',
      'Nuevos formatos de salida: Civil 3D (PNEZD), CSV con latitud y longitud (para Google My Maps) y respaldo de TopoTerreno.',
      'Si el archivo no dice la zona UTM, la escribes ahí mismo y aparecen los formatos de mapas.',
      'En un CSV sin encabezados cambias el orden de las columnas (Norte, Este o Este, Norte) con un toque, sin volver a abrirlo.',
      'Medir con la cámara: mientras se abre la cámara ya no se quedan los botones encima de la app; sale "Abriendo la cámara…" con Cancelar y, si no abre, qué revisar.',
      'Arreglado: después de actualizar, la app podía mezclar archivos de la versión anterior y la nueva.'
    ] },
    { version: '2.1.0', fecha: '2026-12-17', cambios: [
      'Medir con la cámara ahora tiene 9 herramientas: Distancia, Área, Altura, Ángulo, Volumen, Camino, Qué tan lejos, Regla en pantalla y Altura de lejos.',
      'Dentro de la cámara cambias de herramienta con la barra de abajo, sin salir ni volver a calibrar.',
      'Altura: pon un punto en el piso y apunta a la punta. Sirve para puertas, muros y también postes o árboles cercanos.',
      'Ángulo: toca la esquina y un punto en cada lado, y te dice si está a escuadra.',
      'Volumen: marca la base y sube la vista hasta la orilla de arriba, o escribe el espesor (para un colado). Sale en m³ y en litros.',
      'Camino: mide un recorrido por varios puntos y te da el total.',
      'Si mides lo mismo 2 o 3 veces, la app lo reconoce y saca el promedio sola.',
      'Al terminar ves el croquis de cada figura con sus medidas y las esquinas a escuadra; lo puedes copiar, compartir como imagen o guardar en Tus trabajos.',
      'Regla en pantalla: para cosas chicas, en centímetros y pulgadas. Se calibra una vez con una tarjeta de banco o credencial.',
      'Altura de lejos: la altura de un árbol, un poste o una casa apuntando a la base y a la punta. Sirve en cualquier teléfono, aunque no tenga realidad aumentada.',
      'Medir con GPS caminando ahora sirve también en cuatrimoto, tractor o camioneta: usa la velocidad del GPS para quitar los saltos.',
      'Medir con GPS: en una línea abierta ahora sale el largo total.',
      'Exportar: reporte del terreno en PDF con el dibujo y sus medidas, superficie en m² y hectáreas, perímetro, rumbo y distancia de cada lado y coordenadas (UTM y latitud y longitud). Con tu logo si lo pusiste en Fotos.',
      'Exportar: nuevos formatos GPX (para llegar a las esquinas con un GPS de mano) y Shapefile (QGIS, ArcGIS y catastro, con superficie y perímetro; con su sistema de coordenadas cuando se sabe el marco).',
      'Exportar: KMZ con fotos, para ver en Google Earth el terreno y las fotos que tomaste ahí, cada una en su lugar.',
      'Exportar: el KML de una línea abierta ya no se dibuja como terreno cerrado.',
      'Exportar: los formatos van agrupados por para qué sirven: ver o imprimir, programas de topografía y mapas.'
    ] },
    { version: '2.0.0', fecha: '2026-12-17', cambios: [
      'TopoTerreno ahora es gratis por completo: se quitó Pro. Sin pagos, sin límites y sin marcas de agua. Medir con la cámara, varios terrenos, la lista de mojoneras, el receptor RTK, los reportes con tu logo y Exportar son para todos.',
      'Nuevo: Dividir terreno. Parte tu terreno en partes iguales o separa los m² que quieras (por ejemplo, para repartirlo o vender una parte).',
      'Escoges el terreno (el de tu plano, uno que mediste o escribes frente y fondo), tocas el lado de la calle y ves el dibujo con cada parte y su superficie al momento.',
      'Cada parte puede quedar con frente a la calle o una detrás de otra, y al separar m² escoges de qué lado. Si alguna parte se queda sin salida a la calle, te avisa.',
      'Te dice dónde clavar cada estaca con una cinta: en qué lindero y a cuántos metros de qué esquina. Y lo puedes compartir en PDF.',
      'En Dividir terreno puedes abrir tu plano de un archivo (KML de Google Earth, CSV, DXF o LandXML).',
      'En Dividir terreno puedes trazar tú las líneas donde quieras, por ejemplo para ver los cuartos de una casa: con el mapa fijo deslizas el dedo y ves las medidas a cada mojonera.',
      '"Medir" ahora se llama "Medir con GPS".',
      'El inicio tiene dos partes, Funciones y Tus trabajos: toca la pestaña o desliza el dedo. En Tus trabajos están tus terrenos y mediciones guardadas.',
      'Nueva opción Exportar: pasa tu terreno, lo que mediste o un archivo tuyo a CSV, DXF, LandXML, KML o GeoJSON.',
      'El PDF de Dividir terreno sale sencillo o con tu logo y tus datos.',
      'Se quitó Trazar. La app queda con lo que se usa: Medir, Dividir terreno y Medir con la cámara.'
    ] },
    { version: '1.8.0', fecha: '2026-12-09', cambios: [
      'Medir: los botones para terminar ahora dicen qué hacen: "Terminar en la esquina 1" (corrige lo que el GPS se movió y te dice si salió bien) o "Terminar aquí" (más rápido, sin revisar).',
      'Medir: al final te dice en palabras si salió bien, regular o si mejor lo repites, y si las dos vueltas coinciden.'
    ] },
    { version: '1.7.0', fecha: '2026-12-09', cambios: [
      'Medir: mientras el GPS se prepara, la pantalla se difumina y un círculo cuenta el minuto que falta. Mientras tanto solo puedes salir.',
      'Medir: si el GPS se movió mucho mientras tomabas un punto (por rebotes en bardas o edificios), te avisa y te deja repetirlo ahí mismo.'
    ] },
    { version: '1.6.0', fecha: '2026-12-09', cambios: [
      'Medir con el GPS del teléfono: antes de medir espera a que el GPS se estabilice (alrededor de un minuto, como los equipos de topografía). Con internet se prepara más rápido.',
      'Medir con el GPS del teléfono: cada punto se promedia sin los saltos del GPS (cuando se pasa a Wi-Fi o a antenas) y dando más peso a las lecturas más precisas.',
      'Esquinas: "Cerrar en la esquina 1". Al terminar regresas a la esquina 1, y lo que el GPS se movió mientras medías se reparte en las esquinas según la hora de cada una. Te dice de cuánto fue el cierre.',
      'Esquinas: "Dar otra vuelta" mide cada esquina otra vez, usa el promedio de las dos vueltas y dice cuánto difiere la forma.',
      'Caminando: se quitan los saltos del GPS, y si terminas en el punto de inicio se corrige lo que el GPS se movió.',
      'El margen de la superficie ahora usa el error real del GPS del teléfono (antes salía más optimista).',
      'Medir con la cámara: la calibración fina de 15 segundos ahora es de Pro. La normal y la corta son iguales para todos.'
    ] },
    { version: '1.5.0', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: si caminas más de 4 m o se pierde la imagen más de 2 segundos, pide un 8 corto antes del siguiente punto para no perder la escala.',
      'Medir con la cámara: "Calibración fina" de 15 segundos para medidas largas o importantes. La normal sigue tardando unos segundos.'
    ] },
    { version: '1.4.0', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: antes de medir pide mover el teléfono haciendo un 8; así calcula mejor la escala.',
      'Medir con la cámara: la mira ya no tiembla y el punto se toma de lo que veías justo antes de tocar +, no del movimiento del dedo.',
      'Medir con la cámara: la profundidad se lee de un cuadrito alrededor del centro y no de un solo punto, y avisa si ves la superficie muy de lado.',
      'Medir con la cámara: avisa a más de 3 m y no deja poner puntos a más de 6 m.',
      'Medir con la cámara: "Corregir con algo que sé cuánto mide" corrige todas las medidas. Si varias correcciones salen parecidas, tu teléfono las aprende y corrige solo.'
    ] },
    { version: '1.3.0', fecha: '2026-12-09', cambios: [
      'Esquina por esquina: escoge cuánto tiempo quedarte en cada punto (5, 10, 15, 30 o 60 segundos). Más tiempo, más preciso.',
      'Con Pro: cualquier tiempo por punto (Otro).'
    ] },
    { version: '1.2.2', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: si el teléfono da la profundidad de la imagen, la compara con la superficie y usa la correcta.',
      'Medir con la cámara: no deja poner puntos hasta que el teléfono reconoce bien el lugar, y avisa si estás a más de 5 m.'
    ] },
    { version: '1.2.1', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: la mira vuelve a pegarse solo a superficies; así medía bien las distancias cortas.',
      'Medir: junto a Tomar punto está Foto. La foto se guarda con sus datos y abajo sale una barra para escribirle una nota.',
      'Las fotos y su reporte en PDF están en el menú.'
    ] },
    { version: '1.2.0', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: cada medida se queda fija en su lugar, como en el iPhone. Para seguir desde un punto, pon la mira encima y toca +.',
      'Medir con la cámara: la mira se pega a lo que la cámara reconoce, para que las medidas largas no salgan de más.',
      'Caminando: dice cada cuántos metros guarda un punto y con "Tomar punto aquí" pones uno cuando quieras.',
      'Esquina por esquina: avisa si un punto quedó en el mismo lugar que el anterior.',
      'Al terminar una medición se ve el plano de los puntos, y con "Continuar midiendo" sigues agregando puntos.',
      'Con cinta: con 4 lados la diagonal es opcional (cuadrado o rectángulo a escuadra).',
      'El inicio quedó más sencillo: tu terreno guardado aparece abajo y un plano nuevo se abre desde el menú. El GPS se elige dentro de Fotos con datos.',
      'Los botones del croquis dicen qué hacen: "Dónde estoy" y "Ver todos los puntos".'
    ] },
    { version: '1.1.1', fecha: '2026-12-09', cambios: [
      'TopoTerreno Pro se puede activar con una clave (menú → TopoTerreno Pro → Tengo una clave).'
    ] },
    { version: '1.1.0', fecha: '2026-12-09', cambios: [
      'Medir con la cámara: como una regla, pones un punto y otro y te da la distancia; si cierras la figura, la superficie. Funciona en Android con Chrome.',
      'Al abrir la app por primera vez te pide los permisos de ubicación y cámara con la ventana del teléfono, y te los vuelve a pedir si una función los necesita.'
    ] },
    { version: '1.0.0', fecha: '2026-12-09', cambios: [
      'Primera versión de TopoTerreno.',
      'Mi terreno: se abre el plano con su QR o un archivo (KML, CSV, LandXML, DXF) y dice si estás dentro, a cuántos metros está el lindero y hacia dónde queda cada mojonera.',
      'Medir: esquina por esquina con el GPS, caminando o con cinta (lados y diagonales). Superficie en m², ha y tu unidad local.',
      'Trazar: rectángulos y líneas; la flecha lleva a cada esquina para clavar la estaca.',
      'Fotos con datos: fecha, coordenada, dirección y nota en cada foto, y reporte en PDF.',
      'Receptor RTK (Pro): puntos con precisión de centímetros y "Estoy aquí" para comprobar el plano en una mojonera.'
    ] }
  ];
  return { VERSION: LISTA[0].version, LISTA: LISTA };
});
