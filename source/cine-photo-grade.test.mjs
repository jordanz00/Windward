#!/usr/bin/env node
// Cinematography photographic grade contracts — not a Look Gate pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const sky = ['sky-lut.js','sky.js','sky-wgsl.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const env = readFileSync(join(root, 'source/env.js'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('cine tonemap: AgX shoulder, split toning, deeper contrast', () => {
  assert.match(shaders, /fn agxTonemap/);
  assert.match(shaders, /var soft = agxTonemap\(x\)/);
  assert.match(shaders, /0\.010, 0\.005, -0\.012/);
  assert.match(shaders, /0\.012, 0\.006, -0\.016/);
  assert.match(shaders, /mix\(lift, lift \* lift \* \(3\.0 - 2\.0 \* lift\), 0\.18\)/);
  assert.match(shore, /Linear HDR\. The frame is graded once after spray is in the composite/);
  assert.match(shore, /fn agxTonemap/);
});

test('cine present: higher bloom knee, vignette, mid sat', () => {
  assert.match(shaders, /hi - 1\.28\) \* 0\.55\) \* 0\.13/);
  assert.match(shaders, /smoothstep\(0\.45, 0\.96, rad\) \* 0\.12/);
  assert.match(shaders, /\(col - vec3<f32>\(midL\)\) \* 0\.08/);
});

test('cine air + haze clarity', () => {
  assert.match(shaders, /0\.11 \* humid \* humid \+ 1\.05 \* sat\(F\.wx\.z\)/);
  assert.match(shaders, /0\.11 \* \(1\.0 - keep\)/);
  assert.match(sky, /smoothstep\(0\.20, 0\.02, abs\(d\.y\)\)/);
});

test('cine exposure meter', () => {
  assert.match(env, /expo = 0\.68 \*/);
  assert.match(env, /mix\(1, 0\.90, env\.low\)/);
  assert.match(env, /1\.2 : 1\.8/);
});

test('health-gate runs cine grade contract', () => {
  assert.match(health, /cine-photo-grade\.test/);
});
