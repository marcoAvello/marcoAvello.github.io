/*
  Gargantua · sandbox.js
  Capa interactiva sobre el agujero negro: lanza estrellas, planetas y fotones
  que siguen geodesicas de Schwarzschild (physics.js) y los dibuja con la misma
  camara que el render WebGL (gargantua.js).

  Uso:
    var bh = Gargantua.create(el, {...});
    var sb = GargantuaSandbox.create(bh, el, { onTelemetry: fn });
    sb.setTool('star' | 'planet' | 'photon' | 'camera');
    sb.setSpeed(10); sb.setCompare(true); sb.clear(); sb.spawnRandom();

  Interaccion:
    raton   arrastrar = lanzar (la flecha es la velocidad); click = orbita circular
            boton derecho o herramienta "camera" = orbitar la camara
    tactil  tocar = orbita circular; deslizar en vertical hace scroll
*/
(function (root) {
  'use strict';

  var P = root.GargantuaPhysics;

  var SCENE = 0.5;          // 1 M = 0.5 rs (unidades del render)
  var M_PER_SECOND = 40;    // tiempo simulado (en M) por segundo real a x1
  var LIGHT_M_PER_SECOND = 30;
  var MAX_BODIES = 40;
  var DRAG_TO_SPEED = 0.045; // M de arrastre -> rapidez dx/dtau

  var KINDS = {
    star:   { color: [255, 214, 170], r: 4.5, glow: 14, label: 'estrella' },
    planet: { color: [125, 211, 252], r: 3.5, glow: 9,  label: 'planeta' },
    photon: { color: [255, 246, 214], r: 2.0, glow: 6,  label: 'foton' }
  };

  function create(bh, container, options) {
    if (!P) throw new Error('GargantuaSandbox: falta physics.js');
    if (!bh || !bh.getCamera) return null;
    options = options || {};

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var canvas = document.createElement('canvas');
    canvas.className = 'bh-sandbox';
    canvas.setAttribute('aria-label', 'Sandbox: arrastra para lanzar un cuerpo alrededor del agujero negro');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:crosshair;';
    // la capa se posiciona sobre el contenedor; solo si este no esta ya posicionado
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.appendChild(canvas);
    var ctx = canvas.getContext('2d');

    var bodies = [];
    var nextId = 1;
    var selected = null;
    var tool = 'star';
    var speed = reduced ? 0.3 : 1;
    var compare = false;
    var counts = { captured: 0, escaped: 0 };
    var demo = true;

    var W = 1, H = 1, dpr = 1;
    var cam = null;          // camara del cuadro actual
    var aim = null;          // lanzamiento en curso
    var camDrag = null;
    var raf = 0, last = 0, running = false, visible = true;
    var lastEmit = 0;

    /* ----------------------------- camara ----------------------------- */

    function resize() {
      var rect = container.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, rect.width); H = Math.max(1, rect.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }

    function readCamera() {
      var c = bh.getCamera();
      var b = c.basis;
      cam = {
        pos: c.pos, t: c.tanHalfFov, shift: c.shiftX || 0, shiftY: c.shiftY || 0,
        R: [b[0], b[1], b[2]], U: [b[3], b[4], b[5]], F: [b[6], b[7], b[8]]
      };
      cam.dist = Math.sqrt(P.vec.dot(cam.pos, cam.pos));
      cam.cx = W * (0.5 + cam.shift);
      cam.cy = H * (0.5 - cam.shiftY);
      // radio aparente de la sombra (parametro de impacto critico)
      cam.shadowPx = (P.SHADOW * SCENE) / (cam.dist * cam.t) * (H / 2);
    }

    // fisica (M) -> pantalla (px CSS). null si queda detras de la camara.
    function project(p) {
      var s = [p[0] * SCENE - cam.pos[0], p[1] * SCENE - cam.pos[1], p[2] * SCENE - cam.pos[2]];
      var zc = P.vec.dot(s, cam.F);
      if (zc < 0.2) return null;
      var k = (H / 2) / (zc * cam.t);
      var x = cam.cx + P.vec.dot(s, cam.R) * k;
      var y = cam.cy - P.vec.dot(s, cam.U) * k;
      // tapado por la sombra si esta mas lejos que el agujero y cae sobre ella
      var dx = x - cam.cx, dy = y - cam.cy;
      var hidden = zc > cam.dist && dx * dx + dy * dy < cam.shadowPx * cam.shadowPx;
      return { x: x, y: y, hidden: hidden };
    }

    // pantalla -> punto del plano que pasa por el agujero, de frente a la camara
    function unproject(px, py, F) {
      var ux = (px - cam.cx) / (H / 2) * cam.t;
      var uy = (cam.cy - py) / (H / 2) * cam.t;
      var dir = [cam.R[0] * ux + cam.U[0] * uy + cam.F[0],
                 cam.R[1] * ux + cam.U[1] * uy + cam.F[1],
                 cam.R[2] * ux + cam.U[2] * uy + cam.F[2]];
      var n = F || cam.F;
      var den = P.vec.dot(dir, n);
      if (Math.abs(den) < 1e-6) return null;
      var s = -P.vec.dot(cam.pos, n) / den;
      return [(cam.pos[0] + dir[0] * s) / SCENE, (cam.pos[1] + dir[1] * s) / SCENE, (cam.pos[2] + dir[2] * s) / SCENE];
    }

    /* ----------------------------- cuerpos ----------------------------- */

    function normalize(v) {
      var l = P.vec.len(v) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    }

    function add(kind, x, v, extra) {
      var body = {
        id: nextId++,
        kind: kind,
        sim: P.createBody({ x: x, v: v, photon: kind === 'photon' }),
        trail: [x.slice()],
        twin: null,
        demo: !!(extra && extra.demo),
        fade: 1
      };
      if (compare && !body.demo) {
        body.twin = { sim: P.createBody({ x: x, v: v, photon: kind === 'photon', model: 'newton' }), trail: [x.slice()] };
      }
      bodies.push(body);
      while (bodies.length > MAX_BODIES) bodies.shift();
      if (!body.demo || !selected) selected = body;
      return body;
    }

    // velocidad de orbita circular en el plano de normal n (sentido antihorario en pantalla)
    function circularVelocity(x, n, kind) {
      var r = P.vec.len(x);
      var dir = normalize(P.vec.cross(n, x));
      dir = [-dir[0], -dir[1], -dir[2]];
      if (kind === 'photon') return dir;
      var s = P.circularSpeed(r);
      if (!isFinite(s)) s = 0.6;
      return [dir[0] * s, dir[1] * s, dir[2] * s];
    }

    function spawnDemo() {
      // estrella en orbita excentrica: p = 10M, e = 0.4 (cabe en pantalla y precesa ~210° por vuelta)
      var n = rotateAround(cam.F, cam.R, 0.45);
      var o = P.orbitFromPE(10, 0.4);
      var e1 = normalize(P.vec.cross(cam.U, n));
      var x = [e1[0] * o.r, e1[1] * o.r, e1[2] * o.r];
      add('star', x, circularVelocity(x, n, 'star').map(function (c) { return c / P.circularSpeed(o.r) * o.speed; }), { demo: true });
      spawnProbe();
    }

    // sonda con L^2 = 11 < 12: no tiene orbita estable y cae
    function spawnProbe() {
      var n = rotateAround(cam.F, cam.U, -0.5);
      var e1 = normalize(P.vec.cross(n, cam.R));
      var r = 17;
      var x = [e1[0] * r, e1[1] * r, e1[2] * r];
      var dir = normalize(circularVelocity(x, n, 'photon'));
      var L = Math.sqrt(11);
      add('planet', x, [dir[0] * L / r, dir[1] * L / r, dir[2] * L / r], { demo: true });
    }

    function rotateAround(v, axis, a) {
      // Rodrigues
      var c = Math.cos(a), s = Math.sin(a), k = normalize(axis);
      var kv = P.vec.cross(k, v), kd = P.vec.dot(k, v);
      return normalize([v[0] * c + kv[0] * s + k[0] * kd * (1 - c),
                        v[1] * c + kv[1] * s + k[1] * kd * (1 - c),
                        v[2] * c + kv[2] * s + k[2] * kd * (1 - c)]);
    }

    function spawnRandom(kind) {
      readCamera();
      kind = kind || (tool === 'camera' ? 'star' : tool);
      var n = rotateAround(cam.F, cam.R, (Math.random() - 0.5) * 0.9);
      var a = Math.random() * Math.PI * 2;
      var e1 = normalize(P.vec.cross(cam.U, n)), e2 = normalize(P.vec.cross(n, e1));
      var r = kind === 'photon' ? 14 + Math.random() * 6 : 7 + Math.random() * 12;
      var x = [ (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)) * r,
                (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)) * r,
                (e1[2] * Math.cos(a) + e2[2] * Math.sin(a)) * r ];
      var v = circularVelocity(x, n, kind);
      var f = kind === 'photon' ? 1 : 0.85 + Math.random() * 0.3;
      add(kind, x, [v[0] * f, v[1] * f, v[2] * f]);
    }

    function step(dt) {
      var simDt = dt * M_PER_SECOND * speed;
      for (var i = bodies.length - 1; i >= 0; i--) {
        var b = bodies[i];
        // la luz va a camara lenta (max. LIGHT_M_PER_SECOND): a velocidad real
        // cruzaria la pantalla en un instante
        var dtb = b.kind === 'photon' ? Math.min(simDt, dt * LIGHT_M_PER_SECOND) : simDt;
        stepOne(b, b.sim, b.trail, dtb);
        if (b.twin) stepOne(b, b.twin.sim, b.twin.trail, dtb);
        if (b.sim.state !== 'free') {
          if (!b.counted) {
            b.counted = true;
            counts[b.sim.state]++;
            if (b.demo && b.kind === 'planet' && demo) setTimeout(function () { if (demo && cam) spawnProbe(); }, 2500);
          }
          b.fade -= dt * 0.8;
          var twinDone = !b.twin || b.twin.sim.state !== 'free';
          if (b.fade <= 0 && twinDone) {
            bodies.splice(i, 1);
            if (selected === b) selected = lastAlive();
          }
        }
      }
    }

    // al desaparecer el seleccionado, la telemetria pasa al ultimo cuerpo vivo
    function lastAlive() {
      for (var i = bodies.length - 1; i >= 0; i--) {
        if (bodies[i].sim.state === 'free' && !bodies[i].sim.photon) return bodies[i];
      }
      return null;
    }

    function stepOne(b, sim, trail, simDt) {
      if (sim.state !== 'free') return;
      P.advance(sim, simDt);
      var lastP = trail[trail.length - 1];
      var dx = sim.x[0] - lastP[0], dy = sim.x[1] - lastP[1], dz = sim.x[2] - lastP[2];
      if (dx * dx + dy * dy + dz * dz > 0.09) {
        trail.push(sim.x.slice());
        var max = b.kind === 'photon' ? 260 : 520;
        if (trail.length > max) trail.splice(0, trail.length - max);
      }
    }

    // trayectoria prevista mientras se apunta
    function predict(kind, x, v) {
      var sim = P.createBody({ x: x, v: v, photon: kind === 'photon' });
      var pts = [x.slice()];
      for (var i = 0; i < 260 && sim.state === 'free'; i++) {
        P.advance(sim, kind === 'photon' ? 1.2 : 2.5, 0.02);
        pts.push(sim.x.slice());
      }
      return { pts: pts, state: sim.state };
    }

    /* ----------------------------- dibujo ----------------------------- */

    function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }

    function drawPath(pts, color, alpha, width, dashed) {
      // se corta donde la sombra tapa el camino; la opacidad crece hacia la cabeza
      var n = pts.length;
      if (n < 2) return;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.setLineDash(dashed ? [4, 5] : []);
      var chunks = 6, per = Math.ceil(n / chunks);
      for (var c = 0; c < chunks; c++) {
        var from = c * per, to = Math.min(n - 1, (c + 1) * per);
        if (from >= to) break;
        ctx.strokeStyle = rgba(color, alpha * (0.12 + 0.88 * (c + 1) / chunks));
        ctx.beginPath();
        var pen = false;
        for (var i = from; i <= to; i++) {
          var p = project(pts[i]);
          if (!p || p.hidden) { pen = false; continue; }
          if (pen) ctx.lineTo(p.x, p.y); else { ctx.moveTo(p.x, p.y); pen = true; }
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    function drawDot(x, kind, alpha, hollow) {
      var p = project(x);
      if (!p || p.hidden) return null;
      var k = KINDS[kind];
      var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, k.glow);
      g.addColorStop(0, rgba(k.color, 0.55 * alpha));
      g.addColorStop(1, rgba(k.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, k.glow, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, k.r, 0, Math.PI * 2);
      if (hollow) { ctx.strokeStyle = rgba([200, 200, 210], alpha); ctx.lineWidth = 1.2; ctx.stroke(); }
      else { ctx.fillStyle = rgba(k.color, alpha); ctx.fill(); }
      return p;
    }

    // brillo: se apaga y enrojece al acercarse al horizonte (corrimiento al rojo)
    function redshiftAlpha(x) {
      var r = P.vec.len(x);
      return Math.max(0, Math.min(1, (1 - 2 / r) / 0.25));
    }

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i], k = KINDS[b.kind];
        if (b.twin) {
          drawPath(b.twin.trail, [190, 190, 200], 0.55 * b.fade, 1, true);
          if (b.twin.sim.state === 'free') drawDot(b.twin.sim.x, b.kind, 0.8, true);
        }
        drawPath(b.trail, k.color, 0.85 * Math.max(0, b.fade), b.kind === 'photon' ? 1.1 : 1.6, false);
        if (b.sim.state === 'free') {
          var p = drawDot(b.sim.x, b.kind, redshiftAlpha(b.sim.x), false);
          if (p && b === selected && b.kind !== 'photon') label(p, b);
        }
      }

      if (aim) {
        var a = project(aim.x0), z = project(aim.x1);
        if (aim.preview) {
          var col = aim.preview.state === 'captured' ? [255, 138, 120] : [255, 176, 102];
          drawPath(aim.preview.pts, col, 0.9, 1.2, true);
        }
        if (a && z) {
          ctx.strokeStyle = 'rgba(255,176,102,0.95)';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke();
          ctx.fillStyle = 'rgba(255,176,102,0.95)';
          ctx.beginPath(); ctx.arc(a.x, a.y, 3, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    function label(p, b) {
      var r = P.vec.len(b.sim.x);
      var txt = 'r ' + r.toFixed(1) + 'M · τ/t ' + P.clockRate(b.sim).toFixed(2);
      ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = 'rgba(236,234,230,0.85)';
      ctx.fillText(txt, p.x + 12, p.y - 10);
    }

    /* --------------------------- telemetria --------------------------- */

    function emit(now) {
      if (!options.onTelemetry || now - lastEmit < 150) return;
      lastEmit = now;
      var s = selected && selected.sim, data = { bodies: bodies.length, captured: counts.captured, escaped: counts.escaped, selected: null };
      if (s) {
        var inv = P.invariants(s);
        data.selected = {
          kind: KINDS[selected.kind].label,
          photon: s.photon,
          state: s.state,
          r: inv.r,
          clock: P.clockRate(s),
          E: s.E,
          L: s.L,
          drift: Math.abs(inv.E - s.E) / s.E,
          precession: s.precession,
          newtonPrecession: selected.twin ? selected.twin.sim.precession : null,
          tau: s.tau,
          t: s.t
        };
      }
      options.onTelemetry(data);
    }

    /* ----------------------------- bucle ----------------------------- */

    function frame(now) {
      raf = requestAnimationFrame(frame);
      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      readCamera();
      if (demo && !bodies.length && !spawnDemo.done) { spawnDemo.done = true; spawnDemo(); }
      step(dt);
      draw();
      emit(now);
    }

    function start() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    /* --------------------------- interaccion --------------------------- */

    function local(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('pointerdown', function (e) {
      readCamera();
      var p = local(e);
      if (e.button === 2 || tool === 'camera') {
        camDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (e.button !== 0) return;
      var F = cam.F.slice();
      var x0 = unproject(p.x, p.y, F);
      if (!x0) return;
      if (P.vec.len(x0) < 2.6) return;      // dentro del horizonte no se puede soltar nada
      aim = { id: e.pointerId, sx: p.x, sy: p.y, F: F, x0: x0, x1: x0, touch: e.pointerType === 'touch', moved: false, preview: null };
      if (!aim.touch) canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', function (e) {
      if (camDrag && e.pointerId === camDrag.id) {
        bh.orbitBy(e.clientX - camDrag.x, e.clientY - camDrag.y);
        camDrag.x = e.clientX; camDrag.y = e.clientY;
        return;
      }
      if (!aim || e.pointerId !== aim.id || aim.touch) return;
      var p = local(e);
      if (Math.abs(p.x - aim.sx) + Math.abs(p.y - aim.sy) > 6) aim.moved = true;
      var x1 = unproject(p.x, p.y, aim.F);
      if (!x1) return;
      aim.x1 = x1;
      if (aim.moved) aim.preview = predict(currentKind(), aim.x0, launchVelocity());
    });

    function currentKind() { return tool === 'camera' ? 'star' : tool; }

    function launchVelocity() {
      var kind = currentKind();
      var d = [aim.x1[0] - aim.x0[0], aim.x1[1] - aim.x0[1], aim.x1[2] - aim.x0[2]];
      if (kind === 'photon') return normalize(d);
      var v = [d[0] * DRAG_TO_SPEED, d[1] * DRAG_TO_SPEED, d[2] * DRAG_TO_SPEED];
      var s = P.vec.len(v);
      if (s > 1.5) v = v.map(function (c) { return c / s * 1.5; });
      return v;
    }

    function release(e) {
      if (camDrag && e.pointerId === camDrag.id) {
        camDrag = null;
        canvas.style.cursor = 'crosshair';
        return;
      }
      if (!aim || e.pointerId !== aim.id) return;
      var kind = currentKind();
      if (e.type !== 'pointercancel') {
        var v = aim.moved ? launchVelocity() : circularVelocity(aim.x0, aim.F, kind);
        add(kind, aim.x0, v);
      }
      aim = null;
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    /* --------------------------- visibilidad --------------------------- */

    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container); else window.addEventListener('resize', resize);

    var io = window.IntersectionObserver ? new IntersectionObserver(function (en) {
      visible = en[0].isIntersecting;
      if (visible && !document.hidden) start(); else stop();
    }) : null;
    if (io) io.observe(container);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else if (visible) start();
    });

    resize();
    start();

    return {
      canvas: canvas,
      setTool: function (t) {
        tool = t;
        canvas.style.cursor = t === 'camera' ? 'grab' : 'crosshair';
      },
      setSpeed: function (s) { speed = s; },
      setCompare: function (on) { compare = !!on; },
      spawnRandom: function (kind) { spawnRandom(kind); },
      clear: function () {
        demo = false;
        bodies.length = 0;
        selected = null;
        counts.captured = counts.escaped = 0;
      },
      start: start,
      stop: stop
    };
  }

  root.GargantuaSandbox = { create: create };
})(typeof self !== 'undefined' ? self : this);
