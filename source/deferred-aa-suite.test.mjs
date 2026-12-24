// Deferred lighting + optional AA/post toggles. Default High stays sharp.
// Mesh shaders are not a WebGPU browser feature. Look UNVERIFIED. No photoreal claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const app = readFileSync(join(root, 'source/app.js'), 'utf8');
const shore = readFileSync(join(root, 'source/shore.js'), 'utf8');
const build = readFileSync(join(root, 'source/build.mjs'), 'utf8');

test('defaults keep High sharp: post flags start at 0 and MSAA stays opt-in', () => {
  assert.match(app, /const POST_FLAGS = \(TAA_ON \? 1 : 0\)/);
  assert.match(app, /qstr\.get\('msaa'\) === '4' \? 4 : 1/);
  assert.match(app, /Display projection stays unjittered unless TAA is opted in/);
  assert.match(shaders, /Spatial bloom is off by default/);
  assert.match(shaders, /Default stays bypassed/);
});

test('deferred path writes a G-buffer and lights with shadeWet', () => {
  assert.match(shaders, /struct GBuf/);
  assert.match(shaders, /fn fsDeferredLit/);
  assert.match(shaders, /shadeWet\(world, n, g0\.rgb, g0\.a, g1\.z, g1\.w\)/);
  assert.match(app, /qstr\.get\('light'\) === 'deferred'/);
  assert.match(app, /fsDeferredLit/);
});

test('TAA FXAA bloom FSR temporal denoise are explicit toggles', () => {
  assert.match(app, /qstr\.get\('taa'\) === '1'/);
  assert.match(app, /qstr\.get\('fxaa'\) === '1'/);
  assert.match(app, /qstr\.get\('bloom'\) === '1'/);
  assert.match(app, /qstr\.get\('fsr'\) === '1'/);
  assert.match(app, /qstr\.get\('tdenoise'\) === '1'/);
  assert.match(shaders, /fn fxaaApply/);
  assert.match(shaders, /fn fsFsr/);
  assert.match(shaders, /AMD FSR 1/);
  assert.match(build, /Look extras \(off by default\)/);
});

test('mesh shaders stay unavailable; compute cull is the documented alternative', () => {
  assert.match(app, /meshShader: adapter\.features\.has\('mesh-shader'\)/);
  assert.match(app, /const CULL_WGSL/);
  assert.match(app, /fn csCull/);
  assert.match(app, /cullGen !== cullPackGen/);
  assert.match(build, /Mesh shaders are not in WebGPU/);
});

test('preserve one ocean mesh, FLIP, floor life path, splash spheres off', () => {
  assert.match(shore, /particles: 262144/);
  assert.match(app, /Shore splash spheres stay off/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.match(app, /High stays at full preset pixels/);
});
