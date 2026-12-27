#!/usr/bin/env node
// Crashing shoreline sim upgrades — 262144 fine particles / 0.12 m crash edge; raise η + couple.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const coast = readFileSync(join(root, 'source/coast-fluid.js'), 'utf8');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('FLIP density and crash-zone pack stay intact', () => {
  assert.match(shore, /particles: 262144/);
  assert.match(app, /edge = 0\.12 \+ 0\.18 \* u \* u \* \(3 - 2 \* u\)/);
});

test('vertical domain and η clamps allow plunging lips', () => {
  assert.match(shore, /FLUID_Y1 = 2\.60/);
  assert.match(shore, /clamp\([\s\S]*?-0\.70, 1\.85\)/);
  assert.match(shaders, /clamp\(a1 \* \(1\.68 \* cn - 0\.50\)[\s\S]*?-0\.70, 1\.85\)/);
  assert.match(shaders, /clamp\(sh\.eta, ySurf - 0\.40, ySurf \+ 0\.95\)/);
});

test('seed/respawn fill a real water column under free surface', () => {
  assert.match(shore, /topY - 1\.35/);
  assert.match(shore, /min\(ow\.x, U\.y0 \+ U\.ly - 0\.18\)/);
});

test('break-band couple + orbital lip pitch; coast incident is cnoidal', () => {
  assert.match(shore, /brkCouple = smoothstep\(14\.0, 4\.0, sDist\)/);
  assert.match(shore, /cWave = sqrt\(9\.81 \* Dloc\)/);
  assert.match(coast, /Phase-lock to shore\.openWaveAt/);
  assert.match(coast, /let mCn = mix\(1\.38, 2\.62, shoal\)/);
  assert.match(health, /shore-crash-sim\.test/);
});
