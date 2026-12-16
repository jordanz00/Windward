#!/usr/bin/env node
// TideGlass Phase A — beach stills honesty contracts (optics + storm chop + gull).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(root, 'source/app.js'), 'utf8');
const ocean = readFileSync(join(root, 'source/ocean.js'), 'utf8');
const shaders = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const shore = readFileSync(join(root, 'source/shore.js'), 'utf8');
const birds = readFileSync(join(root, 'source/birds.js'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('storm lifts FFT chop scale, not only amplitude', () => {
  assert.match(app, /stormChop/);
  assert.match(app, /seaChop/);
  assert.match(app, /OCEAN_CHOP \* \(1\.0 \+ 0\.72 \* stormChop\)/);
  assert.match(ocean, /shortBoost/);
  assert.match(ocean, /i === 2/);
});

test('wash tip thinSwash / flatter SSFR kernels (no particle cut)', () => {
  assert.match(shaders, /thinSwash = smoothstep\(0\.58, 0\.05, thick\)/);
  assert.match(shaders, /mix\(1\.0, 0\.11, thinSwash\)/);
  assert.match(shore, /mix\(0\.72, 0\.36, thinSwash\)/);
  assert.match(shore, /particles: 196608/);
});

test('wet sand residual is softer than clearcoat', () => {
  assert.match(shaders, /residual \* 0\.26/);
  assert.match(shaders, /mix\(n, vec3<f32>\(0\.0, 1\.0, 0\.0\), 0\.40\)/);
  assert.match(shaders, /materialLook\(alb, 0\.0, 0\.55, 0\.88\)/);
});

test('coastal gull soar + beach walk species exist', () => {
  assert.match(birds, /id: 'gull', role: 1/);
  assert.match(birds, /id: 'gull-walk', role: 2/);
  assert.match(birds, /habitat: 'coast'/);
  assert.match(birds, /habitat: 'beach'/);
});

test('health-gate runs Phase A contract', () => {
  assert.match(health, /tideglass-phase-a\.test/);
});
