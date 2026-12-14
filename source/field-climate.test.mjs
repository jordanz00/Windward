// Moisture the ground remembers. Not a picture and not a real-GPU accept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = {
  Math, Float32Array, console,
  SUN: [0.42, 0.78, -0.46],
  smooth01(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / ((e1 - e0) || 1e-6)));
    return t * t * (3 - 2 * t);
  }
};
vm.createContext(ctx);
vm.runInContext(readFileSync(join(root, 'source/island.js'), 'utf8'), ctx, { filename: 'island.js' });
vm.runInContext(readFileSync(join(root, 'source/env.js'), 'utf8') + '\nglobalThis.env = env;\n', ctx, { filename: 'env.js' });
vm.runInContext(readFileSync(join(root, 'source/env-sim.js'), 'utf8') + '\nglobalThis.envSim = envSim; globalThis.envFieldAt = envFieldAt;\n', ctx, { filename: 'env-sim.js' });

function paintWorld(h, coast, damp) {
  const res = 8, span = 40;
  const data = new Float32Array(res * res * 4);
  for (let i = 0; i < res * res; i++) {
    data[i * 4] = h;
    data[i * 4 + 1] = damp;
    data[i * 4 + 2] = coast;
  }
  return ctx.makeWorld(res, span, data, []);
}

function rampWorld() {
  const res = 8, span = 40;
  const data = new Float32Array(res * res * 4);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const o = (j * res + i) * 4;
      data[o] = i < 3 ? 4 : 4 + (i - 2) * 8;
      data[o + 1] = 0.2;
      data[o + 2] = -70;
    }
  }
  return ctx.makeWorld(res, span, data, []);
}

function climate(rain, sunY, cover) {
  ctx.env.v[1] = rain;
  ctx.env.sun = [0, sunY, 0];
  ctx.env.cover = cover;
  ctx.env.auto = false;
}

test('a flat hour of rain is wetter than the same hour on a slope', () => {
  climate(1, 0, 1);
  const flat = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(flat);
  const wet = ctx.fieldMemoryAt(0, 0);
  const steep = rampWorld();
  ctx.fieldClimateBind(steep);
  const step = steep.step;
  const low = ctx.fieldMemoryAt(steep.org + step * 1.5, 0);
  const high = ctx.fieldMemoryAt(steep.org + step * 6.2, 0);
  assert.ok(wet > 0.9, 'flat rain equilibrium ' + wet);
  assert.ok(high < low, 'slope holds less than the flat ' + high + ' vs ' + low);
  assert.ok(low > high + 0.05);
});

test('a six hour jump matches six one hour steps', () => {
  climate(1, 0, 1);
  const a = paintWorld(4, -70, 0.2);
  const b = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(a);
  a.moist.fill(0.15);
  assert.equal(ctx.fieldClimateAdvance(6), true);
  const once = ctx.fieldMemoryAt(0, 0);
  ctx.fieldClimateBind(b);
  b.moist.fill(0.15);
  for (let i = 0; i < 6; i++) assert.equal(ctx.fieldClimateAdvance(1), true);
  const stepped = ctx.fieldMemoryAt(0, 0);
  assert.ok(Math.abs(once - stepped) < 1e-4, once + ' vs ' + stepped);
  assert.ok(once > 0.15);
});

test('moisture is not scene wetness and does not rewrite the damp channel', () => {
  climate(1, 0.4, 0.2);
  ctx.env.wet = 0.2;
  const w = paintWorld(4, -70, 0.33);
  const dampBefore = w.data[1];
  ctx.fieldClimateBind(w);
  ctx.fieldClimateAdvance(3);
  assert.equal(w.data[1], dampBefore);
  assert.equal(ctx.env.wet, 0.2);
  const m = ctx.fieldMemoryAt(0, 0);
  assert.ok(Math.abs(m - ctx.env.wet) > 0.2, 'moisture ' + m);
  assert.ok(Math.abs(ctx.fieldDamp(w, 0, 0) - dampBefore) < 1e-6);
});

test('a clock snap integrates once and clears the pending hours', () => {
  ctx.astroSync = function (e) {
    e.astro = { illum: 0.5 };
    e.moon = [0.2, -0.4, 0.1];
  };
  climate(1, 0, 1);
  const w = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(w);
  w.moist.fill(0.1);
  ctx.env.wet = 0.25;
  const hour = ctx.env.hour;
  ctx.envSnapHour(hour + 6);
  assert.equal(ctx.env.moistHours, 0);
  assert.ok(ctx.fieldMemoryAt(0, 0) > 0.4);
  assert.equal(ctx.env.wet, 0.25);
  ctx.envSnapHour(hour);
});

test('habitat classes follow coast, slope, damp, and memory', () => {
  climate(0, 0.5, 0);
  function at(h, coast, damp, memory) {
    const w = paintWorld(h, coast, damp);
    ctx.fieldClimateBind(w);
    if (memory != null) w.moist.fill(memory);
    return ctx.fieldHabitatAt(0, 0);
  }
  assert.equal(at(-12, 100, 1, 0.4), 'open ocean');
  assert.equal(at(-2, 8, 1, 0.4), 'reef');
  assert.equal(at(0.6, -8, 0.1, 0.4), 'beach');
  assert.equal(at(2, -50, 0.9, 0.4), 'fresh water');
  assert.equal(at(30, -80, 0.1, 0.2), 'ridge');
  assert.equal(at(2.2, -40, 0.2, 0.1), 'strand');
  assert.equal(at(4, -70, 0.2, 0.8), 'wet forest');
  assert.equal(at(4, -70, 0.2, 0.2), 'dry scrub');
});

test('the named field read matches the grid', () => {
  climate(0, 0.2, 0);
  const w = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(w);
  w.moist.fill(0.8);
  const sample = ctx.envFieldAt(0, 0);
  assert.equal(sample.schemaVersion, 2);
  assert.ok(Math.abs(sample.moisture - 0.8) < 1e-6);
  assert.equal(sample.habitat, 'wet forest');
  assert.ok(sample.vigor > 0.7, 'vigor ' + sample.vigor);
  assert.equal(ctx.envSim.schemaVersion, 2);
});

test('plant vigor is high near habitat ideal moisture and low in drought', () => {
  climate(0, 0.2, 0);
  const w = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(w);
  w.moist.fill(0.72);
  const lush = ctx.fieldPlantVigorAt(0, 0);
  w.moist.fill(0);
  const drought = ctx.fieldPlantVigorAt(0, 0);
  assert.ok(lush > 0.85, 'lush ' + lush);
  assert.ok(drought < 0.45, 'drought ' + drought);
  assert.ok(lush > drought + 0.4, lush + ' vs ' + drought);
});

test('a dry week then rain recovers vigor without remeshing', () => {
  climate(0, 0.5, 0);
  const w = paintWorld(4, -70, 0.2);
  ctx.fieldClimateBind(w);
  w.moist.fill(0);
  const dry = ctx.fieldPlantVigorAt(0, 0);
  climate(1, 0, 1);
  assert.equal(ctx.fieldClimateAdvance(24), true);
  const after = ctx.fieldPlantVigorAt(0, 0);
  assert.ok(after > dry + 0.2, dry + ' → ' + after);
  const sample = ctx.envFieldAt(0, 0);
  assert.equal(sample.schemaVersion, 2);
  assert.ok(Math.abs(sample.vigor - after) < 1e-9);
});
