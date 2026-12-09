/*
 * TopoTerreno · permisos (window.Permisos)
 * Como cualquier app: al abrirla por primera vez explica para qué usa la ubicación, la cámara y la brújula, y con un
 * botón aparece la ventana del propio teléfono para permitirlos. Si después falta uno, la función que lo necesita
 * vuelve a mostrar esa ventana con "Permitir" (nunca manda a buscar en los ajustes, salvo que la persona lo haya
 * bloqueado: entonces el navegador ya no deja volver a preguntar y solo queda desbloquearlo ahí).
 * En la app de Android esto lo harán los permisos del sistema (la misma idea).
 */
(function () {
  'use strict';
  var CLAVE = 'topoterreno-permisos-vistos';
  var NOMBRES = { ubicacion: 'la ubicación', camara: 'la cámara', brujula: 'la brújula' };
  var DE_NAVEGADOR = { ubicacion: 'geolocation', camara: 'camera' };

  /** 'granted' | 'prompt' | 'denied' | 'desconocido' */
  function estado(nombre) {
    if (nombre === 'brujula') return Promise.resolve(necesitaBrujula() ? 'prompt' : 'granted');
    try {
      return navigator.permissions.query({ name: DE_NAVEGADOR[nombre] }).then(function (r) { return r.state; }, function () { return 'desconocido'; });
    } catch (e) { return Promise.resolve('desconocido'); }
  }
  // solo el iPhone pide permiso para la brújula
  function necesitaBrujula() { return typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function'; }

  /** Muestra la ventana del teléfono para un permiso. Regresa una promesa con true si quedó permitido. */
  function pedir(nombre) {
    if (nombre === 'ubicacion') {
      if (!navigator.geolocation) return Promise.resolve(false);
      return new Promise(function (ok) {
        navigator.geolocation.getCurrentPosition(function () { ok(true); },
          function (e) { ok(e.code !== 1); },            // 2 o 3: sí hay permiso, solo falta señal
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
      });
    }
    if (nombre === 'camara') {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        .then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); return true; }, function (e) { return !(e && e.name === 'NotAllowedError'); });
    }
    if (nombre === 'brujula') {
      if (!necesitaBrujula()) return Promise.resolve(true);
      return DeviceOrientationEvent.requestPermission().then(function (r) { return r === 'granted'; }, function () { return false; });
    }
    return Promise.resolve(false);
  }

  /** Pide varios, uno tras otro (cada uno con su ventana del teléfono). */
  function pedirVarios(lista) {
    var r = {};
    return lista.reduce(function (p, n) { return p.then(function () { return pedir(n).then(function (si) { r[n] = si; }); }); }, Promise.resolve()).then(function () { return r; });
  }

  /** Qué hacer si lo bloquearon: el navegador ya no deja volver a preguntar. */
  function textoBloqueado(nombre) {
    return 'Bloqueaste ' + NOMBRES[nombre] + ' para TopoTerreno, y el teléfono ya no deja que la app vuelva a preguntar. ' +
      'Para activarlo: abre TopoTerreno en Chrome, toca el candado junto a la dirección, luego Permisos, y permite ' + NOMBRES[nombre] + '.';
  }

  /**
   * Para una función que necesita un permiso: si falta, muestra por qué y el botón "Permitir" (ventana del teléfono).
   * @returns {Promise<boolean>} true cuando ya está permitido
   */
  function asegurar(nombre, paraQue) {
    return estado(nombre).then(function (e) {
      if (e === 'granted') return true;
      return new Promise(function (listo) {
        var c = TT.ventana(TT.cabecera('Falta un permiso') +
          '<p>' + TT.esc(paraQue) + '</p>' +
          (e === 'denied' ? '<div class="aviso">' + TT.esc(textoBloqueado(nombre)) + '</div>' : '') +
          '<div class="acciones"><button class="btn" data-cerrar>Ahora no</button><button class="btn principal" id="pm-permitir">Permitir</button></div>',
          function () { listo(false); });
        c.querySelector('#pm-permitir').onclick = function () {
          pedir(nombre).then(function (si) {
            if (si) { TT.cerrarVentana(); listo(true); return; }
            var av = c.querySelector('.aviso');
            if (!av) { av = document.createElement('div'); av.className = 'aviso'; c.querySelector('.acciones').before(av); }
            av.textContent = textoBloqueado(nombre);
          });
        };
      });
    });
  }

  /** La primera vez que se abre la app: para qué usa cada permiso y un solo botón. */
  function bienvenida() {
    if (TT.leer(CLAVE, false)) return;
    Promise.all([estado('ubicacion'), estado('camara')]).then(function (e) {
      var faltan = [];
      if (e[0] !== 'granted') faltan.push('ubicacion');
      if (e[1] !== 'granted') faltan.push('camara');
      if (necesitaBrujula()) faltan.push('brujula');
      if (!faltan.length) { TT.guardar(CLAVE, true); return; }
      var QUE = {
        ubicacion: ['i-pin', 'Ubicación', 'Para saber dónde estás en tu terreno, medir y trazar.'],
        camara: ['i-camara', 'Cámara', 'Para leer el QR del plano, tomar fotos y medir con la cámara.'],
        brujula: ['i-flecha', 'Brújula', 'Para que la flecha apunte hacia la mojonera.']
      };
      var c = TT.ventana(TT.cabecera('Antes de empezar') +
        '<p class="sub">Para funcionar bien, la app necesita:</p><ul class="lista">' + faltan.map(function (n) {
          return '<li><svg class="ico" style="color:var(--accent)"><use href="#' + QUE[n][0] + '"/></svg><span class="crece"><b>' + QUE[n][1] + '</b><br><small>' + QUE[n][2] + '</small></span></li>';
        }).join('') + '</ul>' +
        '<p class="discreto">Tu ubicación y tus fotos se quedan en tu teléfono: no se mandan a ningún lado.</p>' +
        '<div class="acciones"><button class="btn principal ancho" id="pm-todos">Permitir</button></div>', function () { TT.guardar(CLAVE, true); });
      c.querySelector('#pm-todos').onclick = function () {
        this.disabled = true;
        pedirVarios(faltan).then(function (r) {
          TT.guardar(CLAVE, true); TT.cerrarVentana();
          if (r.ubicacion) TT.pos.iniciar();
          var no = faltan.filter(function (n) { return !r[n]; });
          TT.aviso(no.length ? 'Sin ' + no.map(function (n) { return NOMBRES[n]; }).join(' ni ') + ' algunas funciones no van a servir. Te lo vuelvo a pedir cuando las uses.' : 'Listo, ya puedes usar todo.', 5000);
        });
      };
    });
  }

  window.Permisos = { estado: estado, pedir: pedir, pedirVarios: pedirVarios, asegurar: asegurar, bienvenida: bienvenida, textoBloqueado: textoBloqueado };
})();
