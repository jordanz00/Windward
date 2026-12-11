// The shore height pitches, runs up, and drains back. Not a picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shader = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const app = readFileSync(join(root, 'source/app.js'), 'utf8');
const shore = readFileSync(join(root, 'source/shore.js'), 'utf8');

test('the shore wave still stops at the open sea and the shared skew', () => {
  assert.match(shader, /if \(sDist >= 26\.0 \|\| sDist <= -1\.4\)/);
  assert.match(shader, /0\.54 \* shoal/);
  assert.match(shader, /ph1 - skew \* sin\(ph1\)/);
  assert.match(shader, /0\.18 \* shoal/);
});

test('the face pitches, the sheet runs up, and the throw is clamped', () => {
  assert.match(shader, /min\(0\.28, a1 \* 0\.42\)/);
  assert.match(shader, /o\.dispXZ -= seaN \* lean/);
  assert.match(shader, /o\.dispXZ \+= seaN \* drain/);
  assert.match(shader, /sheetH/);
});

test('shore foam is broken patches, not a swash stripe', () => {
  assert.match(shader, /let foamGap = smoothstep/);
  assert.equal(shader.includes('cw.swash * 0.95'), false);
  assert.equal(shader.includes('smoothstep(0.42, 0.86, shoreFoam)'), false);
  assert.match(shader, /let foam = foamCover\(in\.xz0, foamDens, foot\)/);
});

test('the second fluid sheet is not shaded', () => {
  assert.match(shader, /@fragment fn fsFluidShade/);
  assert.equal(/pipe\('fluidShade'/.test(app), false);
  assert.equal(app.includes('encodeSSFR'), false);
  assert.match(app, /vsShore \/ vsBreaker stay in the shader/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.equal(app.includes("entryPoint: 'vsBreaker'"), false);
});

test('splash spheres are off; the fluid stays on the one mesh', () => {
  assert.equal(app.includes('shoreSim.drawDroplets'), false);
  assert.equal(app.includes('shoreSim.drawSpray'), false);
  assert.equal(app.includes('pass.draw(6, 2304, 0, 60000)'), false);
  assert.equal(shore.includes('pass.draw(6, 8192)'), false);
  assert.equal(shore.includes('cPipes.stepSprays'), false);
  assert.equal(shore.includes('cPipes.seedSprays'), false);
  assert.match(shore, /vel\.y = 3\.6/);
  // Inland pause stays; crest skin still retaps openWaveAt for every particle.
  assert.match(shore, /dCam > 110/);
  assert.match(shore, /let ow0 = openWaveAt\(p\.x, p\.z, p\.y, bi0\.x, bi0\.y, bi0\.z\);/);
  assert.equal(shore.includes('The body of the volume keeps the FLIP mix and does not retap it'), false);
  assert.equal(app.includes('drawFluid'), false);
  assert.equal(app.includes('encodeSSFR'), false);
  assert.equal(shader.includes('fn foldShore'), false);
  assert.match(shader, /clamp\(sh\.eta, ySurf - 0\.28, ySurf \+ 0\.28\)/);
  assert.match(shader, /ySurf = mix\(ySurf, eta, meet\);/);
  assert.match(shader, /o\.wash = wash;/);
  assert.match(shader, /let pN = normalize\(vec3<f32>\(-in\.nrm\.x, 1\.0, -in\.nrm\.z\)\);/);
  assert.match(shader, /let crestLift = front/);
  assert.equal(shader.includes('(1.0 - smoothstep(0.55, 0.88, fOwn))'), false);
});

test('the overturn is spray on the one mesh, not a second surface', () => {
  assert.match(shader, /@vertex fn vsShore/);
  assert.match(shader, /@vertex fn vsBreaker/);
  assert.match(shader, /kind == 0u/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.equal(app.includes("entryPoint: 'vsBreaker'"), false);
  assert.equal(shader.includes('fn foldShore'), false);
  assert.equal(app.includes('drawFluid'), false);
  assert.match(shader, /dxz \+= cw\.dispXZ \* cw\.weight \* geom/);
});
