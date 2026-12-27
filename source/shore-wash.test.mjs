// Shore FLIP+SSFR restore: #114-era particle surface, denser particles, long shore strip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shader = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

test('the shore wave still stops at the open sea and uses a C∞ cnoidal train', () => {
  assert.match(shader, /if \(sDist >= 26\.0 \|\| sDist <= -1\.4\)/);
  assert.match(shader, /let mCn = mix\(1\.38, 2\.62, shoal\)/);
  assert.match(shader, /pow\(raised, mCn\)/);
  assert.equal(shader.includes('ph1 - skew * sin(ph1)'), false);
  assert.equal(shader.includes('0.54 * shoal'), false);
});

test('the face pitches, the sheet runs up, and the throw stays bounded', () => {
  assert.match(shader, /min\(0\.30, a1 \* 0\.40\)/);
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

test('SSFR fluidShade and encode path are restored (#114 feel)', () => {
  assert.match(shader, /@fragment fn fsFluidShade/);
  assert.match(app, /pipe\('fluidShade'/);
  assert.match(app, /shoreSim\.encodeSSFR/);
  assert.match(app, /shoreSim\.drawSpray/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.equal(app.includes("entryPoint: 'vsBreaker'"), false);
});

test('FLIP spray sim runs; domain is larger than the #116 postage stamp', () => {
  assert.match(shore, /cPipes\.stepSprays/);
  assert.match(shore, /cPipes\.seedSprays/);
  assert.match(shore, /const FLUID_LU = 96\.0/);
  assert.match(shore, /const FLUID_LV = 32\.0/);
  assert.match(shore, /const FLUID_Y1 = 2\.60/);
  assert.match(shore, /let flipRatio = 0\.86/);
  assert.match(shore, /let omegaX = clamp/);
  assert.match(shore, /let fftChop = oceanTapArr\(oceanArr, 2/);
  assert.match(shore, /let surfW = smoothstep\(26\.0, 12\.0, sDist\)/);
  assert.match(shore, /let mie = pow\(mu, 5\.0\)/);
  assert.match(shore, /dist > 240\.0/);
  assert.match(shore, /dist < 200\.0/);
  assert.match(shore, /holdFarInland/);
  assert.match(shore, /let ow0 = openWaveAt\(p\.x, p\.z, p\.y, bi0\.x, bi0\.y, bi0\.z\);/);
  assert.equal(shore.includes('The body of the volume keeps the FLIP mix and does not retap it'), false);
  assert.equal(app.includes('drawFluid'), false);
  assert.equal(shader.includes('fn foldShore'), false);
  assert.match(shader, /clamp\(sh\.eta, ySurf - 0\.40, ySurf \+ 0\.95\)/);
  assert.match(shader, /ySurf = mix\(ySurf, eta, meet\);/);
  assert.match(shader, /o\.wash = wash;/);
  assert.match(shader, /let pN = normalize\(vec3<f32>\(-in\.nrm\.x, 1\.0, -in\.nrm\.z\)\);/);
  assert.match(shader, /let crestLift = front/);
  assert.match(shader, /let waveCaus = caustic\(lensPos, foot\)/);
  assert.match(shader, /let foamShadow = 1\.0 - foam/);
  assert.match(shore, /let mCn = mix\(1\.38, 2\.62, shoal\)/);
  assert.match(shore, /let a1 = 0\.78 \* amp \* grp/);
  assert.match(shader, /let a1 = 0\.78 \* amp \* grp/);
  assert.match(shore, /pRad: 0\.074/);
  assert.match(app, /r1 < 140/);
  assert.match(app, /edge = 0\.12 \+ 0\.18 \* u \* u \* \(3 - 2 \* u\)/);
});

test('default fluid is not Surf Off unless ?fluid=off', () => {
  assert.match(app, /Only \?fluid=off\|low\|med\|high overrides/);
  assert.match(app, /: 'high'/);
  assert.match(shore, /particles: 262144/);
  assert.match(app, /pipe\('fluidShade'/);
  assert.match(app, /shoreSim\.encodeSSFR/);
  assert.match(shore, /ssfrActive:/);
});

test('FLIP particles stay fine; spray/mist is not a sphere cloud', () => {
  assert.match(shore, /particles: 262144/);
  assert.match(shore, /pRad: 0\.074/);
  assert.match(shore, /blurRad: 1/);
  assert.match(shore, /sandHit = bi\.x > -0\.10/);
  assert.match(shore, /let torn = vf\.w < 0\.40/);
  assert.match(shore, /let sz = select\(0\.009 \+ r0 \* 0\.012/);
  assert.match(shore, /skipPolishBlur = true/);
  assert.match(shore, /let radH = baseR \* 1\.60/);
  assert.equal(shore.includes('blurRad: 12'), false);
  assert.equal(shore.includes('including empty silhouette pixels'), false);
  assert.equal(app.includes('shoreSim.drawDroplets'), false);
  assert.match(shader, /const edgeGain = 0\.0;/);
});

test('vsShore / vsBreaker stay in the shader but are not the drawn free surface', () => {
  assert.match(shader, /@vertex fn vsShore/);
  assert.match(shader, /@vertex fn vsBreaker/);
  assert.match(app, /vsShore \/ vsBreaker stay in the shader/);
  assert.equal(app.includes("entryPoint: 'vsShore'"), false);
  assert.equal(app.includes("entryPoint: 'vsBreaker'"), false);
  assert.equal(shader.includes('fn foldShore'), false);
  assert.equal(app.includes('drawFluid'), false);
  assert.match(shader, /dxz \+= cw\.dispXZ \* cw\.weight \* geom/);
});

test('world-space coast fluid drives the whole shoreline, not only the camera FLIP patch', () => {
  const coast = readFileSync(join(root, 'source/coast-fluid.js'), 'utf8');
  assert.match(coast, /fn advanceCoast/);
  assert.match(coast, /fn advanceCoastSpray/);
  assert.match(coast, /const COAST_CELL = 1\.25/);
  assert.match(coast, /async function createCoastFluid/);
  assert.match(app, /createCoastFluid\(device, world, ocean\.arrView\)/);
  assert.match(app, /encodeCoast\(enc, time/);
  assert.match(app, /coastFluid\.state, coastFluid\.topo, coastFluid\.uniforms/);
  assert.match(shore, /coastFlow\[coastIndex\(CGRID, cp\)\]/);
  assert.match(shore, /createShore requires coastFluid/);
  assert.match(shader, /fn coastOwnership/);
  assert.match(shader, /fn coastSurface/);
  assert.match(shader, /ySurf = mix\(ySurf, surface\.x, coastOwn\)/);
  assert.match(shader, /o\.live = coastOwn/);
  assert.match(shader, /o\.sheet = coastDepth/);
});
