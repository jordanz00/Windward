// Open-source WebGPU techniques mapped onto the existing island renderer.
// Locks chosen BRDF / GTAO / DDA traces and the standing sharpness + mesh laws.
// Not a picture. SwiftShader is not a real GPU. Look UNVERIFIED. No photoreal claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const sky = ['sky-lut.js','sky.js','sky-wgsl.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

test('Filament/Heitz height-correlated Smith GGX replaces Schlick-GGX G', () => {
  assert.match(shaders, /Heitz 2014 height-correlated Smith visibility/);
  assert.match(shaders, /let vis = 0\.5 \/ max\(lambdaV \+ lambdaL, 1e-5\)/);
  assert.equal(shaders.includes('let k = (rough + 1.0) * (rough + 1.0) * 0.125'), false);
});

test('GTAO uses both-slice horizons and keeps two spun rays', () => {
  assert.match(shaders, /for \(var s = 0; s < 2; s\+\+\)/);
  assert.match(shaders, /hPos = max\(hPos, dot\(dirP, viewV\)\)/);
  assert.match(shaders, /hNeg = max\(hNeg, dot\(dirN, viewV\)\)/);
  assert.match(shaders, /No half-res blur/);
  assert.match(shaders, /XeGTAO directional component/);
});

test('EON rough diffuse replaces wrap Lambert on solids', () => {
  assert.match(shaders, /fn eonDiffuseCos/);
  assert.match(shaders, /select\(eonDiff, wrapDiff, leaf >= 0\.05\)/);
});

test('SSR is screen-space DDA with binary refine; step budget stays paced', () => {
  assert.match(shaders, /Screen-space DDA SSR/);
  assert.match(shaders, /ssrSteps = select\(7/);
  assert.match(shaders, /for \(var i = 0; i < 7; i\+\+\)/);
  assert.match(shaders, /for \(var r = 0; r < 3; r\+\+\)/);
  assert.match(shaders, /Pixel-locked hash/);
  assert.equal(shaders.includes('F.time * 0.7, 3.1'), false);
});

test('contact shadows march the projected sun ray', () => {
  assert.match(shaders, /Pixel DDA \(McGuire\/Mara\)/);
  assert.match(shaders, /for \(var i = 0; i < 4; i\+\+\)/);
});

test('sky sampler is anisotropic; High stays native pixels', () => {
  assert.match(app, /maxAnisotropy: 4/);
  assert.match(app, /dpr: 2, maxPx: 8294400/);
  assert.equal(app.includes('dpr: 1.25'), false);
});

test('AgX display, Hillaire multi-scatter gain, probe bounce, multi-bounce AO', () => {
  assert.match(shaders, /fn agxTonemap/);
  assert.match(shaders, /Heightfield irradiance probes/);
  assert.match(shaders, /Multi-bounce AO/);
  assert.match(shore, /fn agxTonemap/);
  assert.match(sky, /1\.0 \+ 0\.45 \* \(1\.0 - sat\(tMean\)\)/);
});

test('preserve: one ocean mesh, FLIP, SSFR sharp, tight bloom, splash spheres off', () => {
  assert.match(shore, /particles: 262144/);
  assert.match(shore, /blurRad: 1/);
  assert.match(shore, /ssfrScale: 1.00/);
  assert.match(shaders, /Spatial bloom is on by default as a tight 4-tap glow/);
  assert.match(shaders, /const edgeGain = 0\.0;/);
  assert.match(shaders, /textureLoad\(airTex, p, 0\)/);
  assert.match(shaders, /fn fsPresent/);
  assert.match(app, /Shore splash spheres stay off/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.equal(app.includes("entryPoint: 'vsBreaker'"), false);
  assert.match(app, /High boots at full preset pixels/);
});
