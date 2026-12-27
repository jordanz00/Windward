#!/usr/bin/env node
// RIT photoreal look — foam optical depth, de-lacquered wet beach, thin SSFR→wet sand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

test('crash geometry headroom from #235 stack is present', () => {
  assert.match(shore, /FLUID_Y1 = 2\.60/);
  assert.match(shore, /particles: 262144/);
});

test('foam is optical depth with soft density, not chalk albedo', () => {
  assert.match(shaders, /fn foamOptical/);
  assert.match(shaders, /densSoft = dens \* mix/);
  assert.match(shaders, /alb = vec3<f32>\(0\.78, 0\.82, 0\.80\)/);
  assert.match(shaders, /foamOptical\(col, foamCol/);
  assert.match(shaders, /keep = mix\(1\.0, 0\.22, densSoft\)/);
});

test('wet beach is de-lacquered: waterFresnel + residual lobe, not pow5 chrome', () => {
  assert.match(shaders, /fn reflectStack/);
  assert.match(shaders, /frWet = waterFresnel\(ndvW, filmRough\)/);
  assert.match(shaders, /residual = sat\(washFilm - terrainMat\.wet/);
  assert.match(shaders, /frWet \* filmK \* residual \* 0\.26/);
  assert.match(shaders, /mix\(n, vec3<f32>\(0\.0, 1\.0, 0\.0\), 0\.40\)/);
  assert.match(shaders, /wetFog = airMix\(wetRefl/);
});

test('thin SSFR swash becomes wet dielectric film with soft Fresnel', () => {
  assert.match(shaders, /thinSwash = smoothstep\(0\.58, 0\.05, thick\)/);
  assert.match(shaders, /wetAlb = sceneCol \* vec3/);
  assert.match(shaders, /mix\(1\.0, 0\.11, thinSwash\)/);
  assert.match(health, /rit-photoreal-look\.test/);
});

test('FFT sheet uses reflectStack with SSFR (one water reflection model)', () => {
  assert.match(shaders, /reflectStack\(in\.world, Rdir, rough, foam\) \* reflK/);
});
