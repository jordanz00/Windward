#!/usr/bin/env node
// Low-power / Lite preset pass — weak GPU & CPU machines (still requires WebGPU).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const build = readFileSync(join(root, 'source/build.mjs'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('lite preset exists and is lighter than low', () => {
  assert.match(app, /lite:\s*\{\s*name:\s*'lite'/);
  assert.match(app, /maxPx:\s*720000/);
  assert.match(app, /refl:\s*0/);
  const liteMax = app.match(/lite:[\s\S]*?maxPx:\s*(\d+)/);
  const lowMax = app.match(/low:\s*\{[\s\S]*?maxPx:\s*(\d+)/);
  assert.ok(liteMax && lowMax);
  assert.ok(+liteMax[1] < +lowMax[1], 'lite maxPx under low');
});

test('detectQuality can select lite for weak machines and ?lite', () => {
  assert.match(app, /qstr\.has\('lite'\)/);
  assert.match(app, /power'\) === 'low'/);
  assert.match(app, /return 'lite'/);
  assert.match(app, /isLowPowerPreset/);
  assert.match(app, /powerPreference:\s*isLowPowerPreset\(qName\) \? 'low-power'/);
});

test('boot drop ladder includes lite; fluid defaults softer on lite', () => {
  assert.match(app, /\['high', 'med', 'low', 'lite'\]/);
  assert.match(app, /fluidDefault = qName === 'lite' \? 'low'/);
  assert.match(app, /qName === 'lite'[\s\S]*?scaleCtl\.pace = 2/);
  assert.match(app, /reachFloor = qName === 'lite' \? 320/);
  assert.match(app, /NEAR_RES = qName === 'lite' \? 1024 : 2048/);
});

test('UI and fail path document WebGPU + Lite', () => {
  assert.match(build, /data-q="lite">Lite</);
  assert.match(app, /failNoGpu/);
  assert.match(app, /no CPU-only \/ software-rasterizer path/);
  assert.match(health, /low-power-pass\.test/);
});

test('detectQuality logic: weak → lite, strong → high', () => {
  // Extract and eval detectQuality with a stub PRESETS + qstr environment.
  const snip = app.slice(app.indexOf('function detectQuality'), app.indexOf('function isLowPowerPreset'));
  const ctx = {
    PRESETS: { lite: 1, low: 1, med: 1, high: 1 },
    DEMO_MODE: false,
    qstr: new URLSearchParams(''),
    navigator: { deviceMemory: 4, hardwareConcurrency: 4, connection: { saveData: false } },
    matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null }
  };
  vm.createContext(ctx);
  vm.runInContext(snip + '\nthis.detectQuality = detectQuality;', ctx);
  assert.equal(ctx.detectQuality(), 'lite');
  ctx.navigator = { deviceMemory: 16, hardwareConcurrency: 10, connection: null };
  assert.equal(ctx.detectQuality(), 'high');
  ctx.qstr = new URLSearchParams('lite');
  assert.equal(ctx.detectQuality(), 'lite');
});
