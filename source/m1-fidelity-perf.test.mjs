// Fidelity-preserving M1 Pro FPS: skip dead work, pace spray, no particle/mesh cuts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const coast = readFileSync(join(root, 'source/coast-fluid.js'), 'utf8');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const scale = readFileSync(join(root, 'source/scale.js'), 'utf8');

test('FLIP high particle / crash-zone density targets stay intact', () => {
  assert.match(shore, /particles: 262144/);
  assert.match(app, /edge = 0\.12 \+ 0\.18 \* u \* u \* \(3 - 2 \* u\)/);
  assert.equal(shore.includes('particles: 196608'), false);
  assert.equal(shore.includes('particles: 98304'), false);
});

test('SSFR and fluidShade skip when FLIP is paused deep inland', () => {
  assert.match(shore, /isSimLive: \(\) => simLive/);
  assert.match(shore, /if \(!simLive \|\| !ssfrBG \|\| !ssfrZViewA\) return/);
  assert.match(app, /shoreSim\.isSimLive\(\)/);
  assert.match(shore, /dist > 240\.0/);
  assert.match(shore, /dist < 200\.0/);
});

test('coast spray is paced; hist stays full-res while TAA or denoise are on', () => {
  assert.match(coast, /\(tick & 1\) === 1/);
  assert.match(app, /size: \[1, 1\], format: sceneFmt/);
  assert.match(app, /Full-res history while TAA or temporal denoise stay on/);
  assert.match(app, /size: \[w, h\], format: sceneFmt/);
});

test('blit skips GI/contact-shadow on sky; High keeps the full pass list', () => {
  assert.match(shaders, /if \(dep < SKY_DEPTH\)/);
  assert.match(shaders, /dynPace: f32/);
  // Pace 0 keeps GTAO and contact. High must boot there.
  assert.match(shaders, /F\.dynPace < 1\.0/);
  assert.match(shaders, /cheap sky-facing fill/);
  assert.match(shaders, /ssrSteps = select\(7/);
  assert.match(app, /uf\[267\] = costPace/);
  assert.match(scale, /WW_FPS_TARGET = 30/);
  assert.match(scale, /fps < WW_FPS_TARGET && s\.pace < 3/);
  assert.match(app, /keep-fidelity/);
  assert.match(app, /High keeps the full pass list/);
  assert.match(app, /ww-dyn30/);
  assert.match(app, /dynSlow >= 3/);
  assert.match(app, /costPace >= 3\) skyPace = Math\.min\(skyPace, 1\.05\)/);
});

test('coast one-step and ocean short-cascade follow dyn pace', () => {
  assert.match(coast, /oneStep = pace >= 1 && capped <= 0\.02/);
  assert.match(coast, /f\[5\] = 0/);
  assert.match(app, /pace: costPace/);
  assert.match(app, /ocean\.encode\([\s\S]*pace: costPace/);
  const oceanSrc = readFileSync(join(root, 'source/ocean.js'), 'utf8');
  assert.match(oceanSrc, /skipShort = pace >= 1 && \(frame & 1\) === 1/);
  assert.match(oceanSrc, /skipShort && i === 2/);
});

test('SSFR efficiency follows dyn pace without particle cuts', () => {
  assert.match(shore, /function setEfficiency\(pace\)/);
  assert.match(shore, /skipPolishBlur = true/);
  assert.match(shore, /blurRad: 1/);
  assert.match(shore, /ssfrScale: 1.00/);
  assert.match(shore, /if \(preset.name === 'high'\) return 1;/);
  assert.match(shore, /ssfrScaleEff/);
  assert.match(shore, /base \* 0\.64/);
  assert.match(app, /applyShoreEfficiency\(costPace\)/);
  assert.match(app, /queueDynResize/);
  assert.match(shore, /Do NOT reallocate SSFR here/);
  assert.match(shore, /particles: 262144/);
  // Pace ≥3 reuses last thickness every other frame (no particle cut).
  assert.match(shore, /needsThickRedraw/);
  assert.match(shore, /effPace < 3 \|\| \(thickTick & 1\) === 0/);
  assert.match(shore, /loadOp: redrawThick \? 'clear' : 'load'/);
});

test('dyn pace shortens plant reach and near-shadow cadence under floor', () => {
  assert.match(app, /plantReachBase/);
  assert.match(app, /reachMul = costPace >= 3 \? 0\.70/);
  assert.match(app, /reachFloor = qName === 'lite' \? 320 : 480/);
  assert.match(app, /Math\.min\(1100, 720 \+ eyeH \* 8\)/);
  assert.match(app, /Math\.max\(reachFloor, plantReachBase \* reachMul\)/);
  assert.match(app, /Math\.hypot\(Math\.max\(plantReach, Math\.hypot\(camX, camZ\) \+ 640\), Math\.max\(0, camY\)\)/);
  assert.match(app, /period = costPace >= 3 \? 6/);
  assert.match(app, /costPace < 1/);
  assert.match(app, /dpr: 2, maxPx: 8294400/);
  assert.match(app, /if \(w \* h > q\.maxPx\)/);
  assert.equal(app.includes("qName !== 'high' && w * h > q.maxPx"), false);
  assert.equal(app.includes('dpr: 1.25'), false);
  assert.equal(app.includes('maxPx: 1512000'), false);
  assert.equal(app.includes('dpr: 1.1,  maxPx: 2073600'), false);
  assert.equal(app.includes('maxPx: 1680000'), false);
});

test('High opens with the full look; lower tiers may still shed passes', () => {
  assert.match(app, /qName === 'high'[\s\S]*?scaleCtl\.pace = 0/);
  assert.match(app, /qName === 'high'[\s\S]*?costPace = 0/);
  assert.match(app, /qName === 'med'[\s\S]*?scaleCtl\.pace = 1/);
  assert.match(app, /qName === 'low'[\s\S]*?scaleCtl\.pace = 1/);
  assert.match(app, /qName === 'lite'[\s\S]*?scaleCtl\.pace = 2/);
  assert.match(app, /kind === 'refl'\) return costPace < 1/);
  assert.match(app, /kind === 'air'\) return costPace < 2/);
  assert.match(app, /qName !== 'high'/);
});

test('High boots sharp: full pixels, no silhouette ghost mix', () => {
  assert.equal(app.includes('scaleCtl.scale, 0.94'), false);
  assert.match(app, /High boots at full preset pixels/);
  assert.match(app, /High keeps the canvas at preset pixels/);
  assert.match(app, /keep-resolution/);
  assert.match(app, /Resolution stays at the preset/);
  assert.equal(app.includes('High stays at full preset pixels'), false);
  assert.match(shaders, /const edgeGain = 0\.0;/);
  assert.equal(shaders.includes('samples > 1 ? 0.14 : 0.48'), false);
  assert.match(shaders, /textureLoad\(airTex, p, 0\)/);
  assert.match(shaders, /tap whose transmittance disagrees/);
  assert.match(app, /High stays at canvas pixels unless \?fsr=1/);
  assert.equal(shaders.includes('(acc + tapAcc) * (0.08 / 9.0)'), false);
  assert.match(shaders, /Spatial bloom is on by default as a tight 4-tap glow/);
  assert.match(app, /maxAnisotropy: 4/);
  assert.match(app, /bgBlitFsr/);
  assert.equal(app.includes('refreshWaterBinds();\n        }'), false);
});

test('resolution, MSAA 4x, and march counts stay; hot GPU objects are cached', () => {
  assert.match(app, /qstr\.get\('msaa'\) === '1' \|\| qstr\.get\('msaa'\) === '0'\) \? 1 : 4/);
  assert.match(app, /uf\[348\] = POST_FLAGS/);
  assert.equal(shaders.includes('samples = min(samples, 10)'), false);
  assert.equal(shaders.includes('cq = min(cq, 2.0)'), false);
  const ocean = readFileSync(join(root, 'source/ocean.js'), 'utf8');
  assert.match(ocean, /foamBGs\[foamFlip\]/);
  assert.match(ocean, /momDownBGs\[momDownI\+\+\]/);
  assert.match(app, /!plantDrawN && !window\.__cullBusy/);
  assert.match(app, /reflDownBGs\[mip\]/);
  assert.match(shore, /waveAxis/);
  assert.match(app, /keep-fidelity/);
  const world = ['plant-mesh.js','world-gen.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
  assert.match(world, /hits\[hitN\+\+\] = i/);
  assert.match(world, /for \(let h = 0; h < hitN; h\+\+\)/);
  assert.match(app, /uwVegReady/);
  assert.match(app, /heardMix/);
});
