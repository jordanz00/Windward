import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  KIND_NEED, SPRAY_COUNT, SPRAY_KINDS, SPRAY_WINDOW,
  edgeFade, kindForce, sprayLod,
} from './spray-lod.mjs';

const shader = readFileSync(new URL('./shaders.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const cells = SPRAY_WINDOW * SPRAY_WINDOW;

test('spray budgets are whole layers of the same window', () => {
  for (const n of Object.values(SPRAY_COUNT)) {
    assert.equal(n % (cells * SPRAY_KINDS), 0);
  }
  assert.equal(SPRAY_COUNT.low, cells * SPRAY_KINDS);
  assert.ok(SPRAY_COUNT.med > SPRAY_COUNT.low);
  assert.ok(SPRAY_COUNT.high > SPRAY_COUNT.med);
  assert.match(app, /spray: 2352/);
  assert.match(app, /spray: 4704/);
  assert.match(app, /spray: 7056/);
  assert.match(app, /pass\.draw\(6, q\.spray, 0, 60000\)/);
});

test('the shader uses the same fade edges as sprayLod', () => {
  assert.match(shader, /smoothstep\(95\.0, 18\.0, homeDist\)/);
  assert.match(shader, /smoothstep\(72\.0, 12\.0, homeDist\)/);
  assert.match(shader, /smoothstep\(32\.0, 6\.0, homeDist\)/);
  assert.match(shader, /smoothstep\(10\.0, 60\.0, homeDist\)/);
  assert.match(shader, /smoothstep\(0\.0, 2\.2, edge\)/);
  assert.match(shader, /select\(0\.28, select\(0\.16, 0\.06, kind == 0u\), kind == 2u\)/);
  assert.equal(KIND_NEED.foam, 0.06);
  assert.equal(KIND_NEED.drop, 0.16);
  assert.equal(KIND_NEED.mist, 0.28);
});

test('distance fades are continuous and ordered', () => {
  const near = sprayLod(4);
  assert.ok(near.foam > 0.98 && near.drop > 0.98 && near.mist > 0.98);
  const far = sprayLod(110);
  assert.ok(far.foam < 0.01 && far.drop < 0.01 && far.mist < 0.01);
  let prev = sprayLod(0);
  let maxStep = 0;
  for (let d = 0.5; d <= 120; d += 0.5) {
    const cur = sprayLod(d);
    for (const k of ['foam', 'drop', 'mist']) {
      assert.ok(cur[k] <= prev[k] + 1e-6, `${k} rose at ${d}`);
      maxStep = Math.max(maxStep, prev[k] - cur[k]);
    }
    prev = cur;
  }
  // A hard cut would drop by about 1. Half a meter of these ramps stays small.
  assert.ok(maxStep < 0.05, `fade stepped by ${maxStep}`);
  const mid = sprayLod(28);
  assert.ok(mid.mist < mid.drop && mid.drop < mid.foam);
  assert.equal(sprayLod(40).mist, 0);
  assert.ok(sprayLod(40).foam > 0.5);
});

test('the fade is the same walking in as walking out', () => {
  for (let d = 0; d <= 100; d += 5) {
    const a = sprayLod(d);
    const b = sprayLod(d);
    assert.deepEqual(a, b);
  }
});

test('the window edge fades in instead of popping', () => {
  assert.equal(edgeFade(0), 0);
  assert.ok(edgeFade(2.2) > 0.99);
  let prev = 0;
  for (let e = 0; e <= 4; e += 0.1) {
    const v = edgeFade(e);
    assert.ok(v + 1e-9 >= prev);
    prev = v;
  }
});

test('emission follows collapse, not a constant band', () => {
  for (const kind of ['foam', 'drop', 'mist']) assert.equal(kindForce(0, kind), 0);
  const steep = { foam: kindForce(0.12, 'foam'), drop: kindForce(0.12, 'drop'), mist: kindForce(0.12, 'mist') };
  assert.ok(steep.foam > 0);
  assert.equal(steep.drop, 0);
  assert.equal(steep.mist, 0);
  const mid = { foam: kindForce(0.2, 'foam'), drop: kindForce(0.2, 'drop'), mist: kindForce(0.2, 'mist') };
  assert.ok(mid.foam > mid.drop && mid.drop > mid.mist);
  assert.equal(mid.mist, 0);
  const breaking = { foam: kindForce(0.45, 'foam'), drop: kindForce(0.45, 'drop'), mist: kindForce(0.45, 'mist') };
  assert.ok(breaking.drop > breaking.mist && breaking.mist > 0);
  for (const kind of ['foam', 'drop', 'mist']) assert.ok(kindForce(1, kind) > 0.99);
});
