/*
  Tests de la fisica del sandbox. Sin dependencias:
      node --test proyectos/gargantua/
  Cada test compara la simulacion con un resultado conocido de relatividad
  general (o de Newton, en el modo de comparacion).
*/
'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var P = require('./physics.js');

var DEG = 180 / Math.PI;

function circular(r, model) {
  return P.createBody({ x: [r, 0, 0], v: [0, 0, P.circularSpeed(r, model)], model: model });
}

// avanza en trozos, como lo haria el render cuadro a cuadro
function run(b, T, chunk) {
  var c = chunk || 5;
  for (var t = 0; t < T && b.state === 'free'; t += c) P.advance(b, c);
  return b;
}

test('una orbita circular en r = 10M mantiene su radio durante 10 vueltas', function () {
  var b = circular(10, 'gr');
  var period = 2 * Math.PI * Math.pow(10, 1.5);   // periodo en tiempo lejano
  var maxDev = 0;
  for (var t = 0; t < 10 * period; t += 5) {
    P.advance(b, 5);
    maxDev = Math.max(maxDev, Math.abs(P.vec.len(b.x) - 10));
  }
  assert.equal(b.state, 'free');
  assert.ok(maxDev < 1e-6, 'desvio radial ' + maxDev);
});

test('E y L se conservan durante 10^4 M de tiempo en una orbita excentrica', function () {
  var o = P.orbitFromPE(12, 0.5);
  var b = P.createBody({ x: [o.r, 0, 0], v: [0, 0, o.speed] });
  var E0 = b.E, L0 = b.L, steps = 0;
  while (steps < 10000) { P.advance(b, 1); steps++; }
  var inv = P.invariants(b);
  assert.ok(Math.abs(inv.E - E0) < 1e-8, 'deriva de E ' + Math.abs(inv.E - E0));
  assert.ok(Math.abs(inv.L - L0) < 1e-8, 'deriva de L ' + Math.abs(inv.L - L0));
});

test('la orbita p = 12M, e = 0.5 precesa 151.8° por vuelta', function () {
  var o = P.orbitFromPE(12, 0.5);
  // vale en cualquier plano: inclinamos la orbita
  var c = Math.cos(0.7), s = Math.sin(0.7);
  var b = P.createBody({ x: [o.r, 0, 0], v: [0, o.speed * s, o.speed * c] });
  run(b, 6000);
  assert.ok(b.periapses >= 3, 'periastros ' + b.periapses);
  assert.ok(Math.abs(b.precession - 151.8) < 0.3, 'precesion ' + b.precession);
});

test('Newton no precesa: la elipse se cierra', function () {
  var b = P.createBody({ x: [8, 0, 0], v: [0, 0, Math.sqrt(1.5 / 8)], model: 'newton' }); // e = 0.5
  run(b, 6000);
  assert.ok(b.periapses >= 3);
  var p = b.precession > 180 ? b.precession - 360 : b.precession;
  assert.ok(Math.abs(p) < 0.05, 'precesion newtoniana ' + p);
});

test('la ISCO esta en 6M: un empujon saca de su orbita a r = 5.8M pero no a r = 6.5M', function () {
  function nudged(r) {
    var b = P.createBody({ x: [r, 0, 0], v: [-0.003, 0, P.circularSpeed(r)] });
    return run(b, 20000);
  }
  var outside = nudged(6.5), inside = nudged(5.8);
  assert.equal(outside.state, 'free');
  assert.ok(Math.abs(P.vec.len(outside.x) - 6.5) < 0.6, 'r = ' + P.vec.len(outside.x));
  assert.equal(inside.state, 'captured');
});

test('con L^2 = 11 < 12 M^2 no hay orbita estable: el cuerpo cruza el horizonte', function () {
  var r = 17, L = Math.sqrt(11);
  var b = P.createBody({ x: [r, 0, 0], v: [0, 0, L / r] });
  run(b, 5000);
  assert.equal(b.state, 'captured');
});

test('el reloj de una orbita circular marca dtau/dt = sqrt(1 - 3M/r)', function () {
  [6, 10, 30].forEach(function (r) {
    var b = circular(r, 'gr');
    P.advance(b, 200);
    // r = 6M es la ISCO (equilibrio marginal): deriva un poco, de ahi 1e-6
    assert.ok(Math.abs(b.tau / b.t - Math.sqrt(1 - 3 / r)) < 1e-6, 'r = ' + r);
    assert.ok(Math.abs(P.clockRate(b) - Math.sqrt(1 - 3 / r)) < 1e-6);
  });
});

test('un foton con parametro de impacto menor que 3√3 M cae; con uno mayor escapa', function () {
  function photon(bImpact) {
    var b = P.createBody({ x: [-200, bImpact, 0], v: [1, 0, 0], photon: true });
    return run(b, 4000, 10);
  }
  assert.equal(photon(P.SHADOW - 0.02).state, 'captured');
  assert.equal(photon(P.SHADOW + 0.02).state, 'escaped');
});

test('la luz lejana se desvia 4M/b; con Newton solo la mitad', function () {
  function deflection(model) {
    var bImp = 100;
    var b = P.createBody({ x: [-380, bImp, 0], v: [1, 0, 0], photon: true, model: model });
    run(b, 2000, 10);
    return Math.abs(Math.atan2(b.v[1], b.v[0]));
  }
  var gr = deflection('gr'), nw = deflection('newton');
  // a b = 100M el recorrido finito (r < 400M) pierde ~3% y, en relatividad,
  // el termino de segundo orden 15π/4 (M/b)^2 suma ~3%; comparamos al 6%
  assert.ok(Math.abs(gr / (4 / 100) - 1) < 0.06, 'relatividad ' + gr * DEG + '°');
  assert.ok(Math.abs(nw / (2 / 100) - 1) < 0.06, 'Newton ' + nw * DEG + '°');
});
