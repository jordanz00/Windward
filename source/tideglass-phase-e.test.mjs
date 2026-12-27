#!/usr/bin/env node
// TideGlass Phase E — night / weather polish contracts (stars, storm rain, whitecaps).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const sky = ['sky-lut.js','sky.js','sky-wgsl.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const uw = ['underwater-wgsl.js','underwater.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('Phase E: bloom stays a tight 4-tap, and the old star-ghost ring stays removed', () => {
  assert.match(shaders, /TideGlass Phase E/);
  assert.match(shaders, /Spatial bloom is on by default as a tight 4-tap glow/);
  assert.equal(shaders.includes('(acc + tapAcc) * (0.08 / 9.0)'), false);
});

test('Phase E: nightSky keeps catalog stars below bloom fight', () => {
  assert.match(sky, /TideGlass Phase E/);
  assert.match(sky, /catalogStars\(eq\) \* 0\.88/);
  assert.match(sky, /field \* 3\.85/);
});

test('Phase E: storm whitecaps + denser rain rings', () => {
  assert.match(shaders, /stormFoam = 1\.0 \+ 0\.88 \* sat\(F\.mood\.y\) \+ 0\.62 \* sat\(F\.wx\.x\)/);
  assert.match(shaders, /smoothstep\(0\.12, 0\.58, jacFold\)/);
  assert.match(shaders, /return s \* \(0\.5 \+ 0\.35 \* rainK\)/);
});

test('Phase E: storm cover densifies rain streaks (no FLIP cut)', () => {
  assert.match(app, /rainBoost/);
  assert.match(app, /snap\.rain \* q\.drops \* \(1\.0 \+ rainBoost\)/);
  assert.match(app, /Math\.min\(0\.10/);
});

test('Phase E: FFT caustics stay coherent (god-ray contract intact)', () => {
  assert.match(uw, /dt \* 0\.048 \* \(1\.0 \+ 0\.58 \* caveK\)/);
  assert.match(uw, /caveK = exp\(-\(\(p\.x - 204\.0\)/);
});

test('health-gate runs Phase E contract', () => {
  assert.match(health, /tideglass-phase-e\.test/);
});
