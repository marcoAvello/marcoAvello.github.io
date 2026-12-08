/*
  Logica de la portada:
    1. Hero: Gargantua (render) + sandbox relativista (cuerpos y fotones).
    2. Controles y telemetria del sandbox.
    3. Lista de proyectos generada desde data/projects.js.
    4. Boton para copiar el email.
    5. Nav que se vuelve solida al hacer scroll.
*/
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  // ---------- 1. Gargantua + sandbox ----------
  var hero = document.querySelector('.hero');
  var bhEl = $('bh');
  var wide = window.matchMedia('(min-width: 901px)');
  var bh = null, sandbox = null;

  function disableSim() { if (hero) hero.classList.add('no-sim'); }

  if (bhEl && window.Gargantua) {
    bh = window.Gargantua.create(bhEl, {
      distance: 26,
      inclination: 0.12,
      diskOut: 13.0,
      doppler: 0.0,
      exposure: 1.05,
      bloom: 0.85,
      autoRotate: 0.006,                   // lento: los cuerpos viven en 3D y se ven girar
      shiftX: wide.matches ? 0.14 : 0,     // en escritorio el agujero va a la derecha del texto
      shiftY: wide.matches ? 0 : 0.2,      // en celular sube, para no quedar detras del texto
      zoom: false,                         // la rueda baja la pagina
      onError: function (e) { disableSim(); console.warn(e.message); }
    });
  }
  if (!bh) disableSim();

  if (bh && wide.addEventListener) {
    wide.addEventListener('change', function () { bh.set({ shiftX: wide.matches ? 0.14 : 0, shiftY: wide.matches ? 0 : 0.2 }); });
  }

  if (bh && window.GargantuaSandbox && window.GargantuaPhysics) {
    sandbox = window.GargantuaSandbox.create(bh, bhEl, { onTelemetry: telemetry });
  } else {
    disableSim();
  }

  // ---------- 2. Controles y telemetria ----------
  function fmt(n, d) { return n == null || !isFinite(n) ? '—' : n.toFixed(d); }

  var tBody = $('t-body'), tClock = $('t-clock'), tPrec = $('t-prec'),
      tEnergy = $('t-energy'), tCounts = $('t-counts');

  function telemetry(d) {
    var s = d.selected;
    tCounts.textContent = 'absorbidos ' + d.captured + ' · escapados ' + d.escaped;
    if (!s) {
      tBody.textContent = 'sin cuerpo seleccionado';
      tClock.textContent = tPrec.textContent = tEnergy.textContent = '—';
      return;
    }
    var where = s.state === 'captured' ? 'cruzó el horizonte'
              : s.state === 'escaped' ? 'escapó'
              : 'r ' + fmt(s.r, 1) + 'M';
    tBody.textContent = s.kind + ' · ' + where;
    tBody.classList.toggle('is-falling', s.state === 'free' && s.r < 6 && !s.photon);

    tClock.textContent = s.photon ? 'no aplica a la luz' : fmt(s.clock, 3);

    if (s.photon) tPrec.textContent = '—';
    else if (s.precession == null) tPrec.textContent = 'midiendo…';
    else {
      var txt = fmt(s.precession, 1) + '°/vuelta';
      if (s.newtonPrecession != null) {
        var n = s.newtonPrecession > 180 ? s.newtonPrecession - 360 : s.newtonPrecession;
        txt += ' · Newton ' + fmt(Math.abs(n), 1) + '°';
      }
      tPrec.textContent = txt;
    }
    tEnergy.textContent = fmt(s.E, 4) + ' · deriva ' + (s.drift < 1e-12 ? '<1e-12' : s.drift.toExponential(0));
  }

  var tools = document.querySelectorAll('.tool[data-tool]');
  function press(btn, on) { btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }

  tools.forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      if (!sandbox) return;
      var t = btn.getAttribute('data-tool');
      tools.forEach(function (b) { press(b, b === btn); });
      sandbox.setTool(t);
      // con teclado no hay donde apuntar: se lanza uno al azar
      if (e.detail === 0 && t !== 'camera') sandbox.spawnRandom(t);
    });
  });

  var speedBtn = $('sim-speed');
  if (speedBtn) speedBtn.addEventListener('click', function () {
    var on = speedBtn.getAttribute('aria-pressed') !== 'true';
    press(speedBtn, on);
    if (sandbox) sandbox.setSpeed(on ? 10 : 1);
  });

  var compareBtn = $('sim-compare');
  if (compareBtn) compareBtn.addEventListener('click', function () {
    var on = compareBtn.getAttribute('aria-pressed') !== 'true';
    press(compareBtn, on);
    if (sandbox) sandbox.setCompare(on);
  });

  var clearBtn = $('sim-clear');
  if (clearBtn) clearBtn.addEventListener('click', function () { if (sandbox) sandbox.clear(); });

  // en pantallas tactiles no hay arrastre ni clic derecho
  var hint = $('sim-hint');
  if (hint && window.matchMedia('(pointer: coarse)').matches) {
    hint.textContent = 'toca para poner un cuerpo en órbita · desliza para bajar';
  }

  // ---------- 3. Proyectos ----------
  // Se crean con createElement/textContent (no innerHTML) para que ningun
  // texto del JSON pueda inyectar HTML.
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function link(href, text) {
    var a = el('a', null, text);
    a.href = href;
    if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  function item(p) {
    var li = el('li', 'project');

    var body = el('div');
    body.appendChild(el('h3', null, p.titulo));
    body.appendChild(el('p', null, p.resumen));
    body.appendChild(el('div', 'project__tags', (p.tags || []).join(' · ')));
    li.appendChild(body);

    var status = el('div', 'project__status');
    if (p.demo) status.appendChild(link(p.demo, 'Ver demo →'));
    if (p.codigo) status.appendChild(link(p.codigo, 'Código'));
    if (p.nota) status.appendChild(el('span', 'note', p.nota.split('·')[0].trim()));
    else if (!p.demo && !p.codigo) status.appendChild(el('span', null, 'Repositorio privado'));
    li.appendChild(status);

    return li;
  }

  var list = $('projects');
  if (list && Array.isArray(window.PROJECTS)) {
    // los destacados primero, luego por año (mas nuevo arriba)
    window.PROJECTS.slice()
      .sort(function (a, b) { return (b.destacado - a.destacado) || ((b.anio || 0) - (a.anio || 0)); })
      .forEach(function (p) { list.appendChild(item(p)); });
    var count = $('projects-count');
    if (count) count.textContent = window.PROJECTS.length + ' proyectos';
  }

  // ---------- 4. Copiar email ----------
  // mailto: no hace nada si el equipo no tiene app de correo configurada,
  // por eso el boton principal copia la direccion al portapapeles.
  var copyBtn = $('copy-email');
  if (copyBtn) {
    var label = copyBtn.textContent;
    copyBtn.addEventListener('click', function () {
      var email = copyBtn.getAttribute('data-email');
      var done = function (msg) {
        copyBtn.textContent = msg;
        setTimeout(function () { copyBtn.textContent = label; }, 2200);
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(email).then(
          function () { done('¡Copiado!'); },
          function () { window.location.href = 'mailto:' + email; }
        );
      } else {
        window.location.href = 'mailto:' + email;
      }
    });
  }

  // ---------- 5. Nav ----------
  var nav = document.querySelector('.nav');
  if (nav) {
    var onScroll = function () { nav.classList.toggle('is-solid', window.scrollY > 40); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
})();
