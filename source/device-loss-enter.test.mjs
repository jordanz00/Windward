#!/usr/bin/env node
// Enter-black / ~3s black: unexpected destroyed recovers; mid-stream GPU destroy avoided.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');
const gate = readFileSync(join(root, 'source/wgsl-gate.mjs'), 'utf8');

test('unexpected destroyed recovers; intentional stays down', () => {
  assert.match(app, /intentional\s*=\s*reason === 'destroyed' && \/intentional\/i\.test\(message\)/);
  assert.match(app, /recover:\s*!intentional/);
  assert.match(app, /if \(intentional \|\| lossHandled\) return/);
  assert.doesNotMatch(app, /if \(reason === 'destroyed' \|\| lossHandled\) return/);
});

test('Enter refuses a dead device instead of playing over black', () => {
  assert.match(app, /frameStop \|\| window\.__gpuLost/);
  assert.match(app, /Graphics device lost\. Reload to try again/);
  assert.match(app, /classList\.remove\('playing'/);
});

test('wwgln survives past ready so early-frame loss cannot loop forever', () => {
  assert.match(app, /if \(frames === 90\) \{\s*try \{ sessionStorage\.removeItem\('wwgln'\)/);
  const readyStart = app.indexOf("mark('ready')");
  const readyEnd = app.indexOf('if (frames === 90)', readyStart);
  assert.ok(readyEnd > readyStart);
  const readyBlock = app.slice(readyStart, readyEnd);
  assert.match(readyBlock, /removeItem\('ww-boot'\)/);
  assert.doesNotMatch(readyBlock, /sessionStorage\.removeItem\('wwgln'\)/);
});

test('reliability gate still pins intentional destroy', () => {
  assert.match(gate, /message: 'intentional'/);
  assert.match(gate, /lost\.recover === false/);
});

test('health-gate runs device-loss-enter test', () => {
  assert.match(health, /device-loss-enter\.test/);
});

test('early dyn will not destroy live GPU targets', () => {
  assert.match(app, /queueDynResize/);
  assert.match(app, /keep-resolution/);
  assert.match(app, /keep-fidelity/);
  assert.match(app, /applyShoreEfficiency/);
});
