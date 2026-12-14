#!/usr/bin/env node
// RIT photoreal look — foam optical depth, de-lacquered wet beach, thin SSFR→wet sand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');
const shore = readFileSync(join(root, 'source/shore.js'), 'utf8');

test('crash geometry headroom from #235 stack is present', () => {
  assert.match(shore, /FLUID_Y1 = 2\.60/);
  assert.match(shore, /particles: 196608/);
});

test('foam is optical depth with soft density, not chalk albedo', () => {
  assert.match(shaders, /fn foamOptical/);
  assert.match(shaders, /densSoft = dens \* mix/);
  assert.match(shaders, /alb = vec3<f32>\(0\.78, 0\.82, 0\.80\)/);
  assert.match(shaders, /foamOptical\(col, foamCol/);
});

test('wet beach is de-lacquered: waterFresnel + residual lobe, not pow5 chrome', () => {
  assert.match(shaders, /fn reflectStack/);
  assert.match(shaders, /frWet = waterFresnel\(ndvW, filmRough\)/);
  assert.match(shaders, /residual = sat\(washFilm - terrainMat\.wet/);
  assert.match(shaders, /frWet \* filmK \* residual \* 0\.58/);
  assert.match(shaders, /mix\(n, vec3<f32>\(0\.0, 1\.0, 0\.0\), 0\.48\)/);
});

test('thin SSFR swash becomes wet dielectric film with soft Fresnel', () => {
  assert.match(shaders, /thinSwash = smoothstep\(0\.42, 0\.08, thick\)/);
  assert.match(shaders, /wetAlb = sceneCol \* vec3/);
  assert.match(shaders, /mix\(1\.0, 0\.32, thinSwash\)/);
  assert.match(health, /rit-photoreal-look\.test/);
});
