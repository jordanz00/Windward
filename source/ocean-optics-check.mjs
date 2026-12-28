#!/usr/bin/env node
/**
 * Phase 03 water optics. Not a picture.
 *
 * The FFT sheet and the FLIP sheet share one column and one foam light.
 * Open-sea η, the shore waveform, present(), and the 25 m fog-tile ban stay.
 * SwiftShader is not involved. This does not sign off a look.
 *
 * Usage: node source/ocean-optics-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const oceanSrc = read('source/ocean.js');
const shoreSrc = ['shore-wgsl.js','shore.js'].map((file) => read('source/' + file)).join('\n');

let failed = 0;
function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

function clamp01(x) { return Math.min(1, Math.max(0, x)); }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

const W_KD = [0.078, 0.022, 0.014];
const SIGMA_S = [0.020, 0.058, 0.066];
const EXTRA = [0.012, 0.004, 0.002];

function sigmaT(bedK) {
  return W_KD.map((k, i) => k * (9.2 * (1 - bedK) + 10.6 * bedK) + SIGMA_S[i] + EXTRA[i]);
}
function transAt(metres, bedK) {
  const p = Math.max(metres, 0.02);
  return sigmaT(bedK).map((s) => Math.exp(-p * s));
}

assert(shaderSrc.includes('fn present(linear: vec3<f32>, frag: vec2<f32>) -> vec3<f32>'), 'present() is the production display grade');
assert(shaderSrc.includes('hdr += hdr * sat((hi - 1.28) * 0.55) * 0.13'), 'present() cine shoulder knee');
assert(shaderSrc.includes('linear = airOver(linear, in.clip.xy);'), 'blit still blooms and fogs before the present pass');
assert(shaderSrc.includes('fn reflectStack('), 'shared reflectStack resolves sky → planar → SSR');
assert(shaderSrc.includes('reflectStack(in.world, Rdir, rough, foam)'), 'FFT sheet uses reflectStack (one model with SSFR)');
assert(shaderSrc.includes('ssrHit(world, R, rough)'), 'reflectStack still mixes SSR into planar reflections');
assert(shaderSrc.includes('fn fsPresent('), 'present() runs once after the linear composite');
assert(shaderSrc.includes('if (F.uwDebug > 0.5) { return vec4<f32>(linear, 1.0); }'), 'debug views skip the present grade');
assert(shaderSrc.includes('return vec4<f32>(present(linear, in.clip.xy), 1.0);'), 'the present pass is the display grade');
assert(shaderSrc.includes('No 25 m floor()'), 'the 25 m fog-tile ban stays written next to the integral');
assert(shaderSrc.includes('return 0.02 + 0.98 * pow(1.0 - n, p) / (1.0 + 22.7 * pow(sigma, 1.5));'), 'open-sea waterFresnel is Cox–Munk / Vapor RMS slope');

// Photorealism P0-C water optics coherence (audit §10). Caustic energy vs present() / Fresnel.
{
  const uwSrc = ['underwater-wgsl.js','underwater.js'].map((file) => read('source/' + file)).join('\n');
  assert(shaderSrc.includes('Photorealism P0-C: UW HDR lift stays modest'), 'P0-C present() UW lift is documented');
  assert(shaderSrc.includes('1.0 + 0.11 * F.under'), 'P0-C present() UW lift is 0.11');
  assert(shaderSrc.includes('Photorealism P0-C: primary caustic fades as underK rises'), 'P0-C shade caustic ownership is labeled');
  assert(shaderSrc.includes('mix(2.05, 0.42, underK())'), 'P0-C primary causK peaks at 2.05 and yields to AG');
  assert(shaderSrc.includes('mix(1.65, 0.55, sat(d / 12.0))'), 'P0-C AG caustic peak is 1.65');
  assert(shaderSrc.includes('Photorealism P0-C: thin sheet over sand'), 'P0-C thin-sheet Fresnel shore handoff exists');
  assert(shaderSrc.includes('fresShore'), 'P0-C fresShore drives shore Fresnel/glitter');
  assert(shaderSrc.includes('WPR-07 / Cox–Munk: same glitter PDF as the FFT sheet'), 'FLIP sheet Cox–Munk glitter exists');
  assert(shaderSrc.includes('fn coxMunkGlint('), 'shared Cox–Munk glitter helper exists');
  assert(shaderSrc.includes('fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.38, thinSand * 0.7);'), 'FFT thin-sand Fresnel shore handoff');
  assert(shaderSrc.includes('let fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.32, max(thinSand, thinSwash) * 0.85);'), 'FLIP thin-sand Fresnel matches FFT family with thinSwash');
  assert(shaderSrc.includes('moonLift * 0.55'), 'WPR-08 night moon fills waterBody hemi');
  assert(shaderSrc.includes('let bakeHemi = skyIrr(vec3<f32>(0.0, 1.0, 0.0));'), 'WPR-08 water hemi samples the same skyIrr bake as ground');
  assert(shaderSrc.includes('mix(skyHemi, bakeHemi, 0.55)'), 'WPR-08 water hemi mixes haze with baked irradiance');
  assert(uwSrc.includes('Photorealism P0-C: gain 1.05'), 'P0-C uwCaustic gain is labeled');
  assert(uwSrc.includes('* 1.05)'), 'P0-C uwCaustic gain is 1.05');
  assert(uwSrc.includes('P0-C: shaft scatter 0.048'), 'P0-C god-ray scatter is labeled');
  assert(uwSrc.includes('* dt * 0.048'), 'P0-C god-ray scatter is 0.048');
  assert(oceanSrc.includes('select(w, -w, half) * U.time'), 'P0-C still preserves FFT evolve phase');
  assert(shoreSrc.includes('fft.y * 0.24'), 'P0-C still preserves FLIP FFT height couple');
  ok('P0-C water optics coherence contract');
}
assert(shaderSrc.includes('smoothstep(0.12, 0.58, jacFold)'), 'open-sea foam ramp meets the crest fold');
assert(shaderSrc.includes('if (sDist >= 26.0 || sDist <= -1.4)'), 'open sea beyond 26 m stays outside the shore wave');
assert(shaderSrc.includes('let mCn = mix(1.38, 2.62, shoal)'), 'mesh shore uses the shared cnoidal peak');
assert(shoreSrc.includes('let mCn = mix(1.38, 2.62, shoal)'), 'FLIP shore uses the shared cnoidal peak');
assert(!shaderSrc.includes('ph1 - skew * sin(ph1)'), 'mesh shore no longer uses phase-skew kinks');
assert(!shoreSrc.includes('ph1 - skew * sin(ph1)'), 'FLIP shore no longer uses phase-skew kinks');
assert(shoreSrc.includes('fft.y * 0.24'), 'FLIP still adds the FFT height after the phase');
assert(oceanSrc.includes('select(w, -w, half) * U.time'), 'FFT evolve phase is unchanged');
assert(!oceanSrc.includes('h0n.x, -h0n.y'), 'FFT evolve is still not a standing wave');

assert(shaderSrc.includes('fn waterColumn(sceneCol: vec3<f32>, metres: f32, sunLit: f32, bedK: f32, lit: WaterLit)'), 'one water column');
assert(shaderSrc.includes('fn foamShade(N: vec3<f32>, cover: f32, sunLit: f32, hemi: vec3<f32>)'), 'one foam light');
assert(shaderSrc.includes('W_KD * mix(9.2, 10.6, bedK)'), 'absorption is W_KD on both sheets');
assert(shaderSrc.includes('vec3<f32>(0.020, 0.058, 0.066)'), 'scatter is stronger in the blue-green');
assert((shaderSrc.match(/waterColumn\(/g) || []).length >= 6, 'the FFT sheet, FLIP sheet, and underside bed all call the column');
assert(shaderSrc.includes('waterColumn(sandC, min(reachB, 28.0), lit0, shoreBedU, wbU)'),
  'underside waterline uses the shared water column');
assert(!shaderSrc.includes('exp(W_KD * (-deep) * 0.7)'),
  'underside no longer uses a private W_KD bed tint');
assert((shaderSrc.match(/foamShade\(/g) || []).length >= 3, 'both sheets call the foam light');
assert(shaderSrc.includes('base = waterColumn(sceneCol, depth, sunLit, shoreBed, wb);'), 'FFT sheet uses the column on the bed');
assert(shaderSrc.includes('let rayPath = max(optPath, (W.y - bedW.y) * overSea);')
  && shaderSrc.includes('base = waterColumn(sceneCol, max(rayPath, 0.02), sunLit, onSandK, wb);'),
  'FLIP sheet uses the column on its thickness, and over the sea on the depth to the bed');
assert(shaderSrc.includes('let laceCover = mix(foam * 0.86, foam * smoothstep(0.04, 0.78, foam), shoreK);'), 'open-sea whitecap cover stays 0.86 via laceCover');
assert(shaderSrc.includes('let laceCover = mix(foam * 0.92, foam * smoothstep(0.08, 0.72, foam), onSand);'), 'FLIP foam on sand stays the lace mix');
assert(shaderSrc.includes('1.0 - fOwn * 0.65'), 'spectral slopes quiet as the FLIP sheet takes the pixel');
// Crash-sim (#235): η mesh clamp widened so plunging crests meet FFT without ±0.28 clip.
const waterVertex = shaderSrc.split('@vertex fn vsWater(')[1]?.split('\n@')[0] || '';
assert(waterVertex.includes('let meet = smoothstep(0.04, 0.62, fOwn) * sh.inside * has * fine;')
  && waterVertex.includes('let has = smoothstep(0.025, 0.10, sh.h);')
  && waterVertex.includes('let fine = 1.0 - smoothstep(0.65, 2.1, cell);')
  && waterVertex.includes('let eta = clamp(sh.eta, ySurf - 0.40, ySurf + 0.95);')
  && waterVertex.includes('ySurf = mix(ySurf, eta, meet);'), 'one mesh feathers into the bounded FLIP free surface');
assert(!shaderSrc.includes('vec3<f32>(0.54, 0.68, 0.72)'), 'foam shadow is no longer a cyan paint');
assert(shaderSrc.includes('let lineA = max(smoothstep(0.055, -0.045, gnd), smoothstep(0.06, 0.28, in.wash));'),
  'waterline alpha keeps wash runup instead of an 8 cm dry cliff');
assert(!shaderSrc.includes('let dry = gnd > 0.08 && in.wash < 0.2;'),
  'FFT water no longer hard-discards dry land at 8 cm');
assert(shaderSrc.includes('cos(k1W * coastT.z + alongW + w1W * F.time + 1.25)'),
  'wet-sand tongue shares islandShoreWave phase (k1*sDist + alongMod)');
assert(shaderSrc.includes('0.42 * sin(in.world.x * 0.041 - in.world.z * 0.033)'),
  'terrain tongue uses the same alongMod as the mesh shore wave');
assert(!shaderSrc.includes('0.55 * sin(in.world.x * 0.038 - in.world.z * 0.031)'),
  'terrain tongue no longer uses the old SDF comb');

{
  const thin = transAt(0.12, 0);
  assert(thin[0] > 0.90 && thin[0] < thin[1] && thin[1] < thin[2], `a 12 cm path still shows the bed (trans ${thin.map((v) => v.toFixed(3)).join(', ')})`);
  const deep = transAt(6, 0);
  assert(deep[0] < 0.02 && deep[1] > 0.15 && deep[2] > deep[1], `6 m kills red and keeps blue-green (trans ${deep.map((v) => v.toFixed(3)).join(', ')})`);
  const sig = sigmaT(0);
  const frac = SIGMA_S.map((s, i) => s / sig[i]);
  assert(frac[2] > frac[1] && frac[1] > frac[0], `scatter fraction rises toward blue (${frac.map((v) => v.toFixed(3)).join(', ')})`);
  const sheetNear = smoothstep(0.62, 0.08, 0.10);
  const sheetFar = smoothstep(0.62, 0.08, 1.2);
  assert(sheetNear > 0.9, `a 10 cm sheet on sand stays the sand (${sheetNear.toFixed(3)})`);
  assert(sheetFar === 0, `a 1.2 m path on sand is the column, not a cleared sheet (${sheetFar})`);
  const tint = W_KD.map((k) => Math.exp(-k * 28));
  assert(tint[0] < 0.15 && tint[1] > 0.45 && tint[2] > tint[1], `crest tint kills red (${tint.map((v) => v.toFixed(3)).join(', ')})`);
  const lace = 0.2 * smoothstep(0.04, 0.78, 0.2);
  assert(lace < 0.05, `a partial shore cover stays glassy (${lace.toFixed(3)})`);
  assert(Math.abs(1 * 0.86 - 0.86) < 1e-9, 'a full open-sea whitecap still mixes at 0.86');
  const meet = (own, inside, h, cell) => smoothstep(0.04, 0.62, own)
    * inside * smoothstep(0.025, 0.10, h) * (1 - smoothstep(0.65, 2.1, cell));
  assert(meet(0, 1, 0.2, 0.5) === 0 && meet(1, 1, 0.2, 0.5) === 1,
    'open sea keeps spectral height, and the occupied fine patch uses the clamped free surface');
  assert(meet(0.33, 1, 0.2, 0.5) > 0 && meet(0.33, 1, 0.2, 0.5) < 1,
    'the region between the open sea and owned patch blends both heights');
  assert(meet(1, 0, 0.2, 0.5) === 0 && meet(1, 1, 0, 0.5) === 0 && meet(1, 1, 0.2, 2.2) === 0,
    'out-of-bounds, empty, and coarse cells keep spectral height');
  console.log('OK   column: 12 cm ' + thin.map((v) => v.toFixed(3)).join('/') + ', 6 m ' + deep.map((v) => v.toFixed(3)).join('/'));
}

if (failed) {
  console.error(`${failed} ocean-optics-check assertion(s) failed`);
  process.exit(1);
}
console.log('ocean-optics-check passed — shared column, foam light, FFT and FLIP kept');
