/*
  Gargantua · physics.js
  Geodesicas de Schwarzschild para cuerpos de prueba (con masa) y fotones.

  Unidades geometricas: G = c = 1 y M = 1. Asi el horizonte queda en r = 2,
  la esfera de fotones en r = 3 y la ISCO en r = 6.
  (El render usa radios de Schwarzschild: 1 rs = 2M.)

  El truco: en coordenadas de Schwarzschild tratadas como cartesianas, una
  geodesica cumple, respecto del tiempo propio tau (o parametro afin lambda
  para la luz),

      con masa:  a = -M x / r^3  -  3 M L^2 x / r^5
      luz:       a =              -  3 M L^2 x / r^5

  con L = |x × v|. Es una fuerza central, asi que conserva L, y su parte radial
  es exactamente la ecuacion radial de Schwarzschild:
      d2r/dtau2 = -M/r^2 + L^2/r^3 - 3 M L^2 / r^4.
  El primer termino es Newton; el ultimo es la correccion relativista que
  produce la precesion, la ISCO y la caida inevitable con L^2 < 12 M^2.

  El reloj del observador lejano avanza segun dt/dtau = E / (1 - 2M/r).

  Sin dependencias: funciona en el navegador (window.GargantuaPhysics) y en
  Node (require), donde corren los tests (node --test).
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GargantuaPhysics = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var M = 1;
  var HORIZON = 2 * M;
  var PHOTON_SPHERE = 3 * M;
  var ISCO = 6 * M;
  var SHADOW = 3 * Math.sqrt(3) * M;   // parametro de impacto critico de la luz
  var ESCAPE_R = 400 * M;              // mas alla de esto el cuerpo se da por escapado
  var CAPTURE = 0.02;                  // se absorbe cuando 1 - 2M/r < CAPTURE (r ≈ 2.04M)

  /* ------------------------------ vectores ------------------------------ */

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function len(a) { return Math.sqrt(dot(a, a)); }

  /* --------------------------- aceleraciones --------------------------- */

  // a(x, v) para cada modelo; devuelve [ax, ay, az]
  function accel(model, photon, x, v) {
    var r2 = dot(x, x), r = Math.sqrt(r2), r3 = r2 * r;
    var k = 0;
    if (model === 'newton') {
      // Newton: la luz tambien "cae" (asi se obtiene la desviacion de la luz a medias)
      k = -M / r3;
    } else {
      var c = cross(x, v), L2 = dot(c, c);
      k = -3 * M * L2 / (r3 * r2);
      if (!photon) k -= M / r3;
    }
    return [k * x[0], k * x[1], k * x[2]];
  }

  // un paso RK4 de tamano h (en tau o lambda) sobre el estado (x, v)
  function rk4(b, h) {
    var x = b.x, v = b.v, m = b.model, p = b.photon;
    function add(a, d, s) { return [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s]; }

    var k1x = v,                    k1v = accel(m, p, x, v);
    var x2 = add(x, k1x, h / 2),    v2 = add(v, k1v, h / 2);
    var k2x = v2,                   k2v = accel(m, p, x2, v2);
    var x3 = add(x, k2x, h / 2),    v3 = add(v, k2v, h / 2);
    var k3x = v3,                   k3v = accel(m, p, x3, v3);
    var x4 = add(x, k3x, h),        v4 = add(v, k3v, h);
    var k4x = v4,                   k4v = accel(m, p, x4, v4);

    for (var i = 0; i < 3; i++) {
      x[i] += h / 6 * (k1x[i] + 2 * k2x[i] + 2 * k3x[i] + k4x[i]);
      v[i] += h / 6 * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i]);
    }
  }

  /* --------------------------- invariantes --------------------------- */

  // Energia especifica E y momento angular L del estado actual.
  // E^2 = (dr/dtau)^2 + (1 - 2M/r)(eps + L^2/r^2), eps = 1 con masa, 0 la luz.
  function invariants(b) {
    var r = len(b.x);
    var vr = dot(b.x, b.v) / r;
    var c = cross(b.x, b.v), L2 = dot(c, c);
    var E;
    if (b.model === 'newton') {
      E = 0.5 * dot(b.v, b.v) - M / r;   // energia newtoniana (no es la misma E)
    } else {
      var eps = b.photon ? 0 : 1;
      E = Math.sqrt(vr * vr + (1 - 2 * M / r) * (eps + L2 / (r * r)));
    }
    return { r: r, vr: vr, L: Math.sqrt(L2), E: E };
  }

  // dt/dtau: cuanto avanza el reloj lejano por cada unidad de tiempo propio
  function dtdtau(b, r) {
    if (b.model === 'newton') return 1;
    return b.E / (1 - 2 * M / r);
  }

  /* ------------------------------ cuerpos ------------------------------ */

  /**
   * opts: { x: [x,y,z], v: [vx,vy,vz], photon: bool, model: 'gr' | 'newton' }
   * v es dx/dtau con masa y dx/dlambda para la luz (se normaliza a |v| = 1).
   */
  function createBody(opts) {
    var b = {
      x: opts.x.slice(),
      v: opts.v.slice(),
      photon: !!opts.photon,
      model: opts.model === 'newton' ? 'newton' : 'gr',
      t: 0,          // tiempo del observador lejano
      tau: 0,        // tiempo propio (reloj de abordo); para la luz no aplica
      state: 'free', // 'free' | 'captured' | 'escaped'
      periapses: 0,
      precession: null, // grados que avanza el periastro por vuelta (medido)
      _lastPeri: null,
      _lastVr: null
    };
    if (b.photon) {
      var s = len(b.v) || 1;
      b.v = [b.v[0] / s, b.v[1] / s, b.v[2] / s];
    }
    var inv = invariants(b);
    b.E = inv.E;
    b.L = inv.L;
    b._lastVr = inv.vr;
    // si nace justo en el periastro (vr = 0 y la aceleracion radial lo aleja),
    // ese punto cuenta como el primero y la precesion se mide desde la 1a vuelta
    if (!b.photon && Math.abs(inv.vr) < 1e-12) {
      var L2 = inv.L * inv.L, r = inv.r;
      var rdd = -M / (r * r) + L2 / (r * r * r) - (b.model === 'gr' ? 3 * M * L2 / (r * r * r * r) : 0);
      if (rdd > 0) b._lastPeri = b.x.slice();
    }
    checkState(b, inv.r);
    return b;
  }

  function checkState(b, r) {
    if (b.state !== 'free') return;
    if (b.model === 'gr' ? (1 - 2 * M / r) < CAPTURE : r < HORIZON) b.state = 'captured';
    else if (r > ESCAPE_R) b.state = 'escaped';
  }

  // Detecta el paso por el periastro (vr pasa de negativo a positivo) y mide
  // cuanto giro su direccion respecto del anterior, en el plano de la orbita.
  function trackPeriapsis(b, prevX, prevVr, r) {
    var vr = dot(b.x, b.v) / r;
    // el umbral evita contar el ruido numerico de una orbita circular (vr ~ 1e-16)
    if (prevVr < -1e-9 && vr >= 0) {
      // interpolacion lineal del punto donde vr = 0
      var f = prevVr / (prevVr - vr);
      var p = [prevX[0] + (b.x[0] - prevX[0]) * f,
               prevX[1] + (b.x[1] - prevX[1]) * f,
               prevX[2] + (b.x[2] - prevX[2]) * f];
      if (b._lastPeri) {
        var n = cross(b.x, b.v), nl = len(n) || 1;
        var c = cross(b._lastPeri, p);
        var ang = Math.atan2(dot(c, n) / nl, dot(b._lastPeri, p));
        if (ang < 0) ang += 2 * Math.PI;
        b.precession = ang * 180 / Math.PI;
      }
      b._lastPeri = p;
      b.periapses++;
    }
    b._lastVr = vr;
  }

  /**
   * Avanza el cuerpo hasta que el reloj lejano haya avanzado dt.
   * stepFactor controla la precision: h = stepFactor * r^1.5 (una fraccion
   * fija del periodo orbital local).
   */
  function advance(b, dt, stepFactor) {
    if (b.state !== 'free') return b;
    var sf = stepFactor || 0.01;
    var remaining = dt, guard = 0;
    while (remaining > 1e-12 && b.state === 'free' && guard++ < 5000) {
      var r = len(b.x);
      var h = sf * Math.pow(r, 1.5);
      if (b.photon) h = Math.min(h, 0.05 * r);
      var rate = dtdtau(b, r);
      if (h * rate > remaining) h = remaining / rate;
      var prevX = b.x.slice(), prevVr = b._lastVr;
      rk4(b, h);
      remaining -= h * rate;
      b.t += h * rate;
      if (!b.photon) b.tau += h;
      var nr = len(b.x);
      if (!b.photon) trackPeriapsis(b, prevX, prevVr, nr);
      checkState(b, nr);
    }
    return b;
  }

  /* ----------------------- condiciones iniciales ----------------------- */

  // Rapidez tangencial (dx/dtau) de la orbita circular de radio r.
  // En relatividad solo existe para r > 3M y es estable solo para r >= 6M.
  function circularSpeed(r, model) {
    if (model === 'newton') return Math.sqrt(M / r);
    if (r <= PHOTON_SPHERE) return NaN;
    return Math.sqrt(M / (r - 3 * M));     // L / r con L^2 = M r^2 / (r - 3M)
  }

  // Orbita de semilatus rectum p y excentricidad e, empezando en el periastro.
  // L^2 = p^2 M / (p - 3 - e^2)  (solo existe si p > 6 + 2e)
  function orbitFromPE(p, e) {
    var L = Math.sqrt(p * p * M / (p - 3 - e * e));
    var rp = p / (1 + e);
    return { r: rp, speed: L / rp, L: L };
  }

  // dtau/dt de un cuerpo: cuanto avanza su reloj por cada segundo lejano
  function clockRate(b) {
    if (b.photon) return 0;
    if (b.model === 'newton') return 1;
    var r = len(b.x);
    return (1 - 2 * M / r) / b.E;
  }

  return {
    M: M,
    HORIZON: HORIZON,
    PHOTON_SPHERE: PHOTON_SPHERE,
    ISCO: ISCO,
    SHADOW: SHADOW,
    createBody: createBody,
    advance: advance,
    invariants: invariants,
    circularSpeed: circularSpeed,
    orbitFromPE: orbitFromPE,
    clockRate: clockRate,
    vec: { dot: dot, cross: cross, len: len }
  };
});
