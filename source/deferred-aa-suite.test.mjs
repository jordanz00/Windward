// Deferred lighting + AA/post toggles. Defaults are on; query flags turn each off.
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

test('defaults turn deferred lighting, post, MSAA 4x, and GPU cull on', () => {
  assert.match(app, /function lookOff\(name\)/);
  assert.match(app, /const TAA_ON = !lookOff\('taa'\)/);
  assert.match(app, /const FXAA_ON = !lookOff\('fxaa'\)/);
  assert.match(app, /const SMAA_ON = !lookOff\('smaa'\)/);
  assert.match(app, /const BLOOM_ON = !lookOff\('bloom'\)/);
  assert.match(app, /const TDENOISE_ON = !lookOff\('tdenoise'\)/);
  assert.match(app, /const FSR_ON = !lookOff\('fsr'\)/);
  assert.match(app, /const HIZ_ON = !lookOff\('hiz'\)/);
  assert.match(app, /const DEFERRED_ON = qstr\.get\('light'\) !== 'forward'/);
  assert.match(app, /const GCULL_ON = !lookOff\('gcull'\)/);
  assert.match(app, /qstr\.get\('msaa'\) === '1' \|\| qstr\.get\('msaa'\) === '0'\) \? 1 : 4/);
  assert.match(app, /Display projection stays unjittered when TAA is turned off/);
  assert.match(shaders, /Spatial bloom is on by default/);
  assert.match(shaders, /Default on\. \?taa=0 clears postFlags bit 1/);
});

test('deferred path writes a G-buffer and lights with shadeWet', () => {
  assert.match(shaders, /struct GBuf/);
  assert.match(shaders, /fn fsDeferredLit/);
  assert.match(shaders, /shadeWet\(world, n, g0\.rgb, g0\.a, g1\.z, g1\.w\)/);
  assert.match(app, /qstr\.get\('light'\) !== 'forward'/);
  assert.match(app, /fsDeferredLit/);
  // Lighting must not sample the colour or depth attachment of its own pass.
  assert.match(app, /litSkyTex/);
  assert.match(app, /litDepthTex/);
  assert.match(app, /copyTextureToTexture\(\{ texture: sceneDepth \}, \{ texture: litDepthTex \}/);
  assert.match(app, /litPass\.depthStencilAttachment\.view = litDepthTex\.createView\(\)/);
  assert.match(shaders, /Sampling the lighting pass colour or depth attachment is a WebGPU hazard/);
});

test('TAA FXAA SMAA bloom FSR temporal denoise and Hi-Z stay query-offable', () => {
  assert.match(app, /return v === '0' \|\| v === 'off'/);
  assert.match(shaders, /fn fxaaApply/);
  assert.match(shaders, /fn smaaApply/);
  assert.match(shaders, /fn fsFsr/);
  assert.match(shaders, /AMD FSR 1/);
  assert.match(shaders, /fn hizCell/);
  assert.match(shaders, /textureLoad\(cloudTex, p, lod\)/);
  assert.match(app, /function hizCode/);
  assert.match(app, /fn fsHizCopy/);
  assert.match(app, /const waterLayout = layoutOf\(device, VS \| FS, 't' \+ zLetter \+ 'fs---t-----t'\)/);
  assert.match(app, /const fluidGeoLayout = layoutOf\(device, VS \| FS, 'ut-dcuttasdfrarru'\)/);
  assert.match(build, /Look extras \(on by default\)/);
  assert.match(build, /data-look="smaa"/);
  assert.match(build, /data-look="hiz"/);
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
