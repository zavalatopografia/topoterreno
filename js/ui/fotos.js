/*
 * TopoTerreno · Fotos con datos (pantalla 'fotos')
 * Tomar foto → se le pone un sello abajo (fecha, coordenada, hacia dónde mira, mojonera más cercana y nota) →
 * se guarda en el teléfono (IndexedDB) y también se puede guardar en la galería o compartir.
 * Reporte en PDF: básico, o completo con logo, datos de la empresa y croquis del terreno.
 * La cámara en la web es la del sistema (input capture); en Android se cambia por la cámara nativa.
 */
(function () {
  'use strict';
  var COGO = window.COGO, T = COGO.terreno, R = window.TTLIB.reporteFotos;
  var LADO_MAX = 1600, CALIDAD = 0.85, CLAVE_EMPRESA = 'topoterreno-empresa';
  var lista = [], cont = null, entrada = null;

  // ---------- almacén (IndexedDB: las fotos no caben en localStorage) ----------
  var bd = null;
  function abrirBd() {
    if (bd) return bd;
    bd = new Promise(function (ok, mal) {
      if (!window.indexedDB) return mal(new Error('Este navegador no puede guardar fotos.'));
      var r = indexedDB.open('topoterreno-fotos', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('fotos', { keyPath: 'id' }); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { mal(new Error('No se pudo abrir el almacén de fotos.')); };
    });
    return bd;
  }
  function tx(modo, f) {
    return abrirBd().then(function (db) {
      return new Promise(function (ok, mal) {
        var t = db.transaction('fotos', modo), s = t.objectStore('fotos'), r = f(s);
        t.oncomplete = function () { ok(r && r.result); };
        t.onerror = function () { mal(new Error('No se pudo guardar la foto. Revisa que el teléfono tenga espacio.')); };
      });
    });
  }
  function leerTodas() { return tx('readonly', function (s) { return s.getAll(); }).then(function (r) { return (r || []).sort(function (a, b) { return b.datos.fecha - a.datos.fecha; }); }); }
  /** La lista de la pantalla. Las direcciones de las fotos de antes se sueltan: si no, quedan ocupando memoria. */
  function cargar() {
    return leerTodas().then(function (r) {
      lista.forEach(function (f) { if (f.url) URL.revokeObjectURL(f.url); });
      lista = r;
    });
  }

  // ---------- datos del lugar ----------
  function datosAhora() {
    var m = window.MiTerreno && MiTerreno.actual, z = m && m.zona ? m : null;
    var p = TT.pos.ultimo, u = p ? TT.pos.utm(p, z && z.zona, z && z.hemisferio) : null;
    var d = { fecha: Date.now(), nota: '' };
    if (p) { d.lat = p.lat; d.lon = p.lon; d.precision = p.precision; }
    if (u) { d.e = u.e; d.n = u.n; d.zona = u.zona; d.hemisferio = u.hemisferio; }
    var rm = TT.pos.rumbo;
    if (Number.isFinite(rm)) {
      var dec = TT.ajustes().declinacion, az = COGO.brujula.normalizar(rm + (Number.isFinite(dec) ? dec : 0));
      d.rumbo = az;
      d.rumboTexto = 'Mirando al ' + T.direccion(az) + ' (' + Math.round(az) + '°' + (Number.isFinite(dec) ? '' : ' magnético') + ')';
    }
    if (u && z) {
      var v = MiTerreno.vertices(), c = T.masCercano(u, v);
      if (c) d.cercano = 'A ' + (p.precision >= 1 ? Math.round(c.d) + ' m' : TT.metros(c.d)) + ' de la mojonera ' + (v[c.i].etiqueta || c.i + 1);
      d.terreno = m.nombre || '';
    }
    return d;
  }

  // ---------- imagen con sello ----------
  function cargarImagen(archivo) {
    return new Promise(function (ok, mal) {
      var url = URL.createObjectURL(archivo), im = new Image();
      im.onload = function () { ok(im); URL.revokeObjectURL(url); };
      im.onerror = function () { URL.revokeObjectURL(url); mal(new Error('No se pudo abrir la foto.')); };
      im.src = url;
    });
  }
  /** Dibuja la foto (como máximo LADO_MAX) con el sello abajo y regresa {blob, ancho, alto}. */
  function sellar(im, datos) {
    var k = Math.min(1, LADO_MAX / Math.max(im.naturalWidth, im.naturalHeight));
    var w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.drawImage(im, 0, 0, w, h);
    var r = R.renglones(datos, true), tam = Math.max(14, Math.round(w / 48)), alto = Math.round(tam * 1.35), pad = Math.round(tam * 0.7);
    var lineas = [];
    g.font = tam + 'px "IBM Plex Sans", system-ui, sans-serif';
    r.forEach(function (l) { cortar(g, l, w - 2 * pad).forEach(function (s) { lineas.push(s); }); });
    var banda = lineas.length * alto + pad * 1.4;
    g.fillStyle = 'rgba(14,26,44,0.62)'; g.fillRect(0, h - banda, w, banda);
    g.fillStyle = '#fff'; g.textBaseline = 'top';
    lineas.forEach(function (s, i) {
      g.font = (i === 0 ? '600 ' : '') + tam + 'px "IBM Plex Sans", system-ui, sans-serif';
      g.fillText(s, pad, h - banda + pad * 0.7 + i * alto);
    });
    return new Promise(function (ok, mal) {
      c.toBlob(function (b) { if (b) ok({ blob: b, ancho: w, alto: h }); else mal(new Error('No se pudo guardar la foto.')); }, 'image/jpeg', CALIDAD);
    });
  }
  function cortar(g, texto, ancho) {
    var pal = String(texto).split(/\s+/), l = [], a = '';
    pal.forEach(function (p) { var t = a ? a + ' ' + p : p; if (g.measureText(t).width > ancho && a) { l.push(a); a = p; } else a = t; });
    if (a) l.push(a);
    return l;
  }
  function bytes(blob) { return blob.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }

  // ---------- pantalla ----------
  function cab(titulo, atras) {
    return '<div class="inicio-cab"><button class="chip" id="ft-atras"><svg class="ico ch"><use href="#i-atras"/></svg><span>' + (atras || 'Inicio') + '</span></button></div>' +
      (titulo ? '<h1 class="titulo-app" style="font-size:26px">' + titulo + '</h1>' : '');
  }
  function render() {
    var h = cab('Fotos con datos') +
      '<p class="sub">Cada foto lleva la fecha, dónde estabas, hacia dónde mirabas y la mojonera más cercana.</p>' +
      '<p><button class="chip azul" id="ft-gps" translate="no"><svg class="ico ch"><use href="#i-sat"/></svg><span>' + TT.esc(TT.pos.nombreFuente() + ' · ' + TT.pos.textoPrecision()) + '</span></button></p>' +
      '<div class="acciones"><button class="btn principal ancho" id="ft-tomar"><svg class="ico ch"><use href="#i-camara"/></svg><span>Tomar foto</span></button></div>';
    if (!lista.length) h += '<p class="discreto" style="margin-top:18px">Todavía no hay fotos.</p>';
    else {
      h += '<div class="acciones"><button class="btn ancho" id="ft-reporte"><svg class="ico ch"><use href="#i-archivo"/></svg><span>Reporte en PDF (' + lista.length + (lista.length === 1 ? ' foto' : ' fotos') + ')</span></button></div>' +
        '<ul class="lista fotos">' + lista.map(function (f, i) {
          return '<li data-i="' + i + '"><img alt="" loading="lazy" decoding="async" src="' + f.url + '"><span class="crece"><b>' + TT.esc(TT.fechaHora(f.datos.fecha)) + '</b><br><small>' +
            TT.esc(f.datos.nota || f.datos.cercano || (f.datos.zona ? 'UTM ' + f.datos.zona + f.datos.hemisferio : 'Sin GPS')) + '</small></span></li>';
        }).join('') + '</ul>';
    }
    h += '<p class="nota">Tus fotos se quedan en tu teléfono. ' + TT.esc(TT.AVISO_APROX) + '</p>';
    cont.innerHTML = h;
    TT.$('#ft-atras').onclick = TT.volver;
    TT.$('#ft-tomar').onclick = tomar;
    TT.$('#ft-gps').onclick = function () { if (TT.ventanaPosicion) TT.ventanaPosicion(); };
    var rep = TT.$('#ft-reporte'); if (rep) rep.onclick = elegirReporte;
    TT.$$('.fotos li').forEach(function (li) { li.onclick = function () { ver(+li.dataset.i); }; });
  }
  function conUrls() {
    lista.forEach(function (f) { if (!f.url) f.url = URL.createObjectURL(f.blob); });
  }
  function refrescar() { return cargar().then(function () { conUrls(); render(); }); }

  function tomar() {
    if (!entrada) {
      entrada = document.createElement('input');
      entrada.type = 'file'; entrada.accept = 'image/*'; entrada.setAttribute('capture', 'environment'); entrada.hidden = true;
      document.body.appendChild(entrada);
      entrada.onchange = function () {
        var a = entrada.files && entrada.files[0]; entrada.value = '';
        if (a) nueva(a);
      };
    }
    tomar.datos = datosAhora(); // el lugar es donde estabas al tocar el botón, no al volver de la cámara
    entrada.click();
  }
  function nueva(archivo) {
    var datos = tomar.datos || datosAhora();
    cargarImagen(archivo).then(function (im) {
      var url = URL.createObjectURL(archivo);
      var c = TT.ventana(TT.cabecera('Foto nueva') +
        '<img class="foto-previa" alt="" src="' + url + '">' +
        '<div class="sello" translate="no">' + R.renglones(datos, true).map(TT.esc).join('<br>') + '</div>' +
        '<label class="campo">Nota (opcional)<textarea id="ft-nota" maxlength="200" placeholder="Ej.: mojonera de concreto en buen estado"></textarea></label>' +
        '<div class="acciones"><button class="btn" data-cerrar>Descartar</button><button class="btn principal" id="ft-guardar">Guardar</button></div>', function () { URL.revokeObjectURL(url); });
      c.querySelector('#ft-guardar').onclick = function () {
        datos.nota = c.querySelector('#ft-nota').value.trim();
        this.disabled = true;
        sellar(im, datos).then(function (s) {
          var foto = { id: datos.fecha + '-' + Math.random().toString(36).slice(2, 7), datos: datos, blob: s.blob, ancho: s.ancho, alto: s.alto };
          return tx('readwrite', function (st) { return st.put(foto); }).then(function () {
            TT.cerrarVentana();
            enGaleria(foto);
            TT.aviso('Foto guardada.');
            return refrescar();
          });
        }).catch(function (e) { TT.aviso(e.message, 5000); });
      };
    }).catch(function (e) { TT.aviso(e.message, 5000); });
  }
  // ---------- foto rápida desde Medir: se guarda al momento y abajo sale una barra para escribirle texto ----------
  var rapida = null;
  function tomarRapida(extra) {
    if (!rapida) {
      rapida = document.createElement('input');
      rapida.type = 'file'; rapida.accept = 'image/*'; rapida.setAttribute('capture', 'environment'); rapida.hidden = true;
      document.body.appendChild(rapida);
      rapida.onchange = function () {
        var a = rapida.files && rapida.files[0]; rapida.value = '';
        if (a) guardarRapida(a, rapida.datos);
      };
    }
    var d = datosAhora();
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] != null && extra[k] !== '') d[k] = extra[k]; });
    rapida.datos = d;   // el lugar es donde estabas al tocar el botón
    rapida.click();
  }
  function guardarRapida(archivo, datos) {
    var im, foto;
    cargarImagen(archivo).then(function (i) { im = i; return sellar(im, datos); }).then(function (s) {
      foto = { id: datos.fecha + '-' + Math.random().toString(36).slice(2, 7), datos: datos, blob: s.blob, ancho: s.ancho, alto: s.alto };
      return tx('readwrite', function (st) { return st.put(foto); });
    }).then(function () {
      enGaleria(foto);
      document.dispatchEvent(new CustomEvent('tt:foto', { detail: foto }));
      barraTexto(foto, im);
    }).catch(function (e) { TT.aviso(e.message, 5000); });
  }
  function barraTexto(foto, im) {
    var viejo = document.querySelector('.barra-foto'); if (viejo) viejo.remove();
    var url = URL.createObjectURL(foto.blob), b = document.createElement('div');
    b.className = 'barra-foto';
    b.innerHTML = '<img alt="" src="' + url + '"><input maxlength="200" placeholder="Nota de la foto (opcional)">' +
      '<button class="btn principal chico">Listo</button>';
    document.body.appendChild(b);
    var inp = b.querySelector('input');
    function cerrar() { b.remove(); URL.revokeObjectURL(url); }
    b.querySelector('button').onclick = function () {
      var t = inp.value.trim();
      if (!t) return cerrar();
      foto.datos.nota = t;
      sellar(im, foto.datos).then(function (s) {   // el texto también va en el sello de la foto
        foto.blob = s.blob; foto.ancho = s.ancho; foto.alto = s.alto;
        return tx('readwrite', function (st) { return st.put(foto); });
      }).then(function () { cerrar(); enGaleria(foto); TT.aviso('Texto agregado a la foto.'); }).catch(function (e) { TT.aviso(e.message, 5000); });
    };
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') b.querySelector('button').click(); });
  }

  /** En Android, el puente guarda una copia en la galería (Imágenes/TopoTerreno). En la web se comparte desde la foto. */
  function enGaleria(f) {
    try {
      if (!window.TopoAndroid || typeof window.TopoAndroid.guardarEnGaleria !== 'function') return;
      var r = new FileReader();
      r.onload = function () { window.TopoAndroid.guardarEnGaleria(nombreFoto(f), String(r.result).split(',')[1]); };
      r.readAsDataURL(f.blob);
    } catch (e) { /* la foto ya quedó guardada en la app */ }
  }
  function nombreFoto(f) {
    var d = new Date(f.datos.fecha), dd = function (n) { return String(n).padStart(2, '0'); };
    return 'foto-' + d.getFullYear() + dd(d.getMonth() + 1) + dd(d.getDate()) + '-' + dd(d.getHours()) + dd(d.getMinutes()) + dd(d.getSeconds()) + '.jpg';
  }
  function ver(i) {
    var f = lista[i]; if (!f) return;
    var c = TT.ventana(TT.cabecera(TT.fechaHora(f.datos.fecha)) +
      '<img class="foto-previa" alt="" src="' + f.url + '">' +
      '<div class="acciones"><button class="btn" id="ft-borrar">Borrar</button><button class="btn principal" id="ft-compartir"><svg class="ico ch"><use href="#i-compartir"/></svg><span>Compartir</span></button></div>');
    c.querySelector('#ft-compartir').onclick = function () { TT.compartirArchivo(nombreFoto(f), f.blob, 'image/jpeg'); };
    c.querySelector('#ft-borrar').onclick = function () {
      var b = this;
      if (b.dataset.seguro !== '1') { b.dataset.seguro = '1'; b.textContent = '¿Borrarla? Toca otra vez'; return; }
      tx('readwrite', function (st) { return st.delete(f.id); }).then(function () {
        URL.revokeObjectURL(f.url); TT.cerrarVentana(); TT.aviso('Foto borrada.'); return refrescar();
      }).catch(function (e) { TT.aviso(e.message, 5000); });
    };
  }

  // ---------- reporte ----------
  function elegirReporte() {
    var c = TT.ventana(TT.cabecera('Reporte en PDF') +
      '<div class="menu-lista">' +
      '<button id="ft-basico"><svg class="ico"><use href="#i-archivo"/></svg><span><b>Básico</b><br><small class="discreto">Dos fotos por hoja con fecha, lugar y nota.</small></span></button>' +
      '<button id="ft-completo"><svg class="ico"><use href="#i-archivo"/></svg><span><b>Completo</b><br><small class="discreto">Con tu logo y tus datos, el croquis del terreno con dónde se tomó cada foto y las coordenadas.</small></span></button>' +
      '</div>');
    c.querySelector('#ft-basico').onclick = function () { TT.cerrarVentana(); generar(false); };
    c.querySelector('#ft-completo').onclick = function () {
      empresa(function () { generar(true); });
    };
  }
  function empresa(listo, boton) {
    var e = TT.leer(CLAVE_EMPRESA, {}) || {};
    var c = TT.ventana(TT.cabecera('Tus datos para el reporte') +
      '<label class="campo">Nombre o empresa<input id="em-nombre" maxlength="60" value="' + TT.esc(e.nombre || '') + '"></label>' +
      '<div class="rejilla"><label class="campo">Teléfono<input id="em-tel" inputmode="tel" maxlength="30" value="' + TT.esc(e.telefono || '') + '"></label>' +
      '<label class="campo">Correo<input id="em-correo" inputmode="email" maxlength="60" value="' + TT.esc(e.correo || '') + '"></label></div>' +
      '<label class="campo">Logo (opcional)<input id="em-logo" type="file" accept="image/*"></label>' +
      (e.logo ? '<p class="discreto"><img alt="" src="' + e.logo.url + '" style="max-height:40px;vertical-align:middle"> Logo guardado.</p>' : '') +
      '<div class="acciones"><button class="btn principal ancho" id="em-listo">' + TT.esc(boton || 'Hacer el reporte') + '</button></div>');
    c.querySelector('#em-listo').onclick = function () {
      var archivo = c.querySelector('#em-logo').files[0];
      var nuevoLogo = archivo ? cargarImagen(archivo).then(logoJpeg) : Promise.resolve(e.logo || null);
      nuevoLogo.then(function (logo) {
        TT.guardar(CLAVE_EMPRESA, { nombre: c.querySelector('#em-nombre').value.trim(), telefono: c.querySelector('#em-tel').value.trim(),
          correo: c.querySelector('#em-correo').value.trim(), logo: logo });
        TT.cerrarVentana(); listo();
      }).catch(function (er) { TT.aviso(er.message, 5000); });
    };
  }
  /** El logo se guarda como JPEG chico (data URL) sobre fondo blanco: el PDF no lleva transparencias. */
  function logoJpeg(im) {
    var k = Math.min(1, 480 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.round(im.naturalWidth * k), h = Math.round(im.naturalHeight * k);
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
    return { url: c.toDataURL('image/jpeg', 0.9), ancho: w, alto: h };
  }
  function deDataUrl(u) {
    var b = atob(u.split(',')[1]), a = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  }
  function generar(completo) {
    var orden = lista.slice().sort(function (a, b) { return a.datos.fecha - b.datos.fecha; });
    Promise.all(orden.map(function (f) { return bytes(f.blob).then(function (j) { return { jpeg: j, ancho: f.ancho, alto: f.alto, datos: f.datos }; }); })).then(function (fotos) {
      var m = window.MiTerreno && MiTerreno.actual, terreno = null, emp = null;
      if (m) {
        var v = MiTerreno.vertices();
        terreno = { nombre: m.nombre, vertices: v, superficie: T.superficie(v), zona: m.zona, hemisferio: m.hemisferio, marco: m.marco && m.marco !== 'LOCAL' ? m.marco : '' };
      }
      if (completo) {
        var e = TT.leer(CLAVE_EMPRESA, {}) || {};
        emp = { nombre: e.nombre, telefono: e.telefono, correo: e.correo, logo: e.logo ? { jpeg: deDataUrl(e.logo.url), ancho: e.logo.ancho, alto: e.logo.alto } : null };
      }
      var pdf = R.crear({ fotos: fotos, completo: completo, terreno: completo ? terreno : (terreno ? { nombre: terreno.nombre } : null), empresa: emp });
      TT.compartirArchivo(TT.nombreArchivo('reporte-fotos' + (m && m.nombre ? '-' + m.nombre : ''), 'pdf'), new Blob([pdf], { type: 'application/pdf' }), 'application/pdf');
    }).catch(function (e) { TT.aviso(e.message, 5000); });
  }

  TT.modo('fotos', {
    pantalla: 'fotos',
    entrar: function () {
      cont = TT.$('#fotos-contenido');
      render();
      refrescar().catch(function (e) { TT.aviso(e.message, 5000); });
    },
    salir: function () {}
  });
  window.Fotos = { tomarRapida: tomarRapida, cuantas: function () { return leerTodas().then(function (r) { return r.length; }); }, _sellar: sellar, _datosAhora: datosAhora,
    /** Para Exportar (KMZ con fotos): todas las fotos guardadas, con sus datos, su JPEG y un nombre de archivo. */
    todas: function () { return leerTodas().then(function (r) { return r.map(function (f) { return { datos: f.datos, blob: f.blob, nombre: nombreFoto(f) }; }); }); } };
  // Para otros reportes (Dividir): los mismos datos de la empresa
  window.Empresa = {
    pedir: function (listo, boton) { empresa(listo, boton); },
    datos: function () {
      var e = TT.leer(CLAVE_EMPRESA, {}) || {};
      return { nombre: e.nombre, telefono: e.telefono, correo: e.correo, logo: e.logo ? { jpeg: deDataUrl(e.logo.url), ancho: e.logo.ancho, alto: e.logo.alto } : null };
    }
  };
})();
