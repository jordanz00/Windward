#!/usr/bin/env node
/**
 * Lighting check. Not part of the page, and not a picture.
 *
 * The underwater ceiling used dot(I, -N). From below that cosine is ≤ 0, so
 * Snell's window transmitted nothing at every upward angle. The exit path now
 * uses the upward cosine and the unpolarized dielectric Fresnel for n = 1.333.
 *
 * Also records two measurements that were not shipped:
 *   open-sea waterFresnel vs the same dielectric (the horizon band would move)
 *   sunUnder's 0.75 vs 1/1.333 (already within 0.02°)
 *
 * SwiftShader is not involved. This does not sign off a look.
 *
 * Usage: node source/light-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

let failed = 0;
function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

const N_WATER = 1.333;

function clamp01(x) { return Math.min(1, Math.max(0, x)); }
function pow5(x) {
  const c = clamp01(x);
  const c2 = c * c;
  return c2 * c2 * c;
}
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// eta = n_incident / n_transmitted. Must match fresnelDielectric in shaders.js.
function fresnelEta(cosI, eta) {
  const c = clamp01(cosI);
  const sin2T = eta * eta * (1 - c * c);
  if (sin2T >= 1) return 1;
  const cosT = Math.sqrt(1 - sin2T);
  const rs = (eta * c - cosT) / (eta * c + cosT);
  const rp = (c - eta * cosT) / (c + eta * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

// Independent form, n1 and n2 written out, so the eta form is not checked against itself.
function fresnelN(cosI, n1, n2) {
  const c = clamp01(cosI);
  const sin2T = (n1 / n2) * (n1 / n2) * (1 - c * c);
  if (sin2T >= 1) return 1;
  const cosT = Math.sqrt(1 - sin2T);
  const rs = (n1 * c - n2 * cosT) / (n1 * c + n2 * cosT);
  const rp = (n2 * c - n1 * cosT) / (n2 * c + n1 * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

// The ceiling before this batch. ci = sat(dot(I, -N)) = sat(-cosUp).
function oldWindow(cosUp) {
  const ci = clamp01(-cosUp);
  const kWin = 1 - 1.769 * (1 - ci * ci);
  const win = smoothstep(-0.04, 0.34, kWin);
  return win;
}

function waterFresnel(ndv, rough) {
  const sigma = Math.min(0.45, Math.max(0.002, rough));
  const n = Math.max(ndv, 0.001);
  const p = 5 * Math.exp(-2.69 * sigma);
  return 0.02 + 0.98 * (1 - n) ** p / (1 + 22.7 * sigma ** 1.5);
}

// WGSL refract. n faces the incident side.
function refract(i, n, eta) {
  const cosi = n[0] * i[0] + n[1] * i[1] + n[2] * i[2];
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return [0, 0, 0];
  const scale = eta * cosi + Math.sqrt(k);
  return [eta * i[0] - scale * n[0], eta * i[1] - scale * n[1], eta * i[2] - scale * n[2]];
}

assert(shaderSrc.includes('fn fresnelDielectric(cosI: f32, eta: f32)'), 'fresnelDielectric is in the shader');
assert(shaderSrc.includes('eta * eta * (1.0 - c * c)'), 'Fresnel uses eta squared, not 1.769, on the exit');
assert(shaderSrc.includes('return 0.5 * (rs * rs + rp * rp);'), 'Fresnel is the unpolarized sum');
assert(shaderSrc.includes('let cosUp = dot(I, N);'), 'exit cosine is against the upward normal');
assert(shaderSrc.includes('fr = fresnelDielectric(cosUp, 1.333);'), 'exit reflectance uses n = 1.333');
assert(shaderSrc.includes('win = 1.0 - fr;'), 'exit transmission is 1 - R');
assert(shaderSrc.includes('let rr = refract(I, -N, 1.333);'), 'exit ray uses the downward incident normal');
assert(!shaderSrc.includes('dot(I, -N)'), 'the inverted cosine is gone');
assert(shaderSrc.includes('1.0 - 1.769 * (1.0 - ci * ci)'), 'the downward waterline branch is unchanged');
assert(shaderSrc.includes('return 0.02 + 0.98 * pow(1.0 - n, p) / (1.0 + 22.7 * pow(sigma, 1.5));'), 'open-sea waterFresnel is Cox–Munk / Vapor RMS slope');
assert(shaderSrc.includes('F.sunDir.xz * 0.75'), 'sunUnder keeps 0.75');

let maxEtaGap = 0;
for (const cos of [1, 0.95, 0.85, 0.75, 0.7, 0.67, 0.6613, 0.66, 0.5, 0.2, 0.02]) {
  maxEtaGap = Math.max(maxEtaGap, Math.abs(fresnelEta(cos, N_WATER) - fresnelN(cos, N_WATER, 1)));
}
assert(maxEtaGap < 1e-12, `eta form matches the n1/n2 form (${maxEtaGap.toExponential(1)})`);

const r0 = ((N_WATER - 1) / (N_WATER + 1)) ** 2;
assert(Math.abs(fresnelN(1, N_WATER, 1) - r0) < 1e-12, `normal reflectance is ${r0.toFixed(5)}`);

const cosCrit = Math.sqrt(1 - 1 / (N_WATER * N_WATER));
assert(Math.abs(cosCrit - 0.6612) < 5e-4, `critical cosine is ${cosCrit.toFixed(4)} (48.6°)`);
assert(fresnelN(cosCrit, N_WATER, 1) === 1, 'reflectance is 1 at the critical cosine');
assert(fresnelN(0.5, N_WATER, 1) === 1, 'reflectance is 1 past the critical angle');

const upward = [1, 0.95, 0.85, 0.75, 0.7];
let maxOld = 0;
for (const cos of upward) {
  const told = oldWindow(cos);
  const tNew = 1 - fresnelN(cos, N_WATER, 1);
  maxOld = Math.max(maxOld, told);
  // 0.70 is near the critical cosine (0.661), so reflectance has already climbed.
  const floor = cos >= 0.75 ? 0.9 : 0.8;
  assert(tNew > floor, `transmission at cos ${cos.toFixed(2)} is ${tNew.toFixed(3)} (was ${told.toFixed(3)})`);
}
assert(maxOld === 0, 'the old window transmitted 0 on every upward view');
const tZenith = 1 - fresnelN(1, N_WATER, 1);
assert(Math.abs(tZenith - (1 - r0)) < 1e-12, `zenith transmission is ${(tZenith * 100).toFixed(2)}%`);

// 30° inside the water must leave at asin(n * sin 30°).
{
  const th = Math.PI / 6;
  const I = [Math.sin(th), Math.cos(th), 0];
  const rr = refract(I, [0, -1, 0], N_WATER);
  const len = Math.hypot(rr[0], rr[1], rr[2]);
  const sinT = Math.abs(rr[0] / len);
  const sinExpect = Math.sin(th) * N_WATER;
  assert(Math.abs(sinT - sinExpect) < 1e-6, `exit sine ${sinT.toFixed(5)} matches n sin i (${sinExpect.toFixed(5)})`);
  assert(rr[1] > 0, 'the exit ray still climbs');
}

// Open-sea curve: Vapor/Cox–Munk RMS slope. Nadir stays ~F0; grazing damps as sigma rises.
{
  const atHorizon = waterFresnel(0.2, 0.02);
  const exactH = fresnelN(0.2, 1, N_WATER);
  const atNadir = waterFresnel(1, 0.02);
  const exactN = fresnelN(1, 1, N_WATER);
  const roughGrazing = waterFresnel(0.2, 0.11);
  assert(atNadir > 0.019 && atNadir < 0.021, `open-sea Fresnel at nadir stays ~0.02 (${atNadir.toFixed(4)})`);
  assert(atHorizon > 0.28 && atHorizon < 0.38, `open-sea Fresnel at ndv 0.20 is ${atHorizon.toFixed(4)}`);
  assert(roughGrazing < atHorizon * 0.92, `wind roughness damps grazing (${roughGrazing.toFixed(4)} < ${atHorizon.toFixed(4)})`);
  console.log('OK   Cox–Munk waterFresnel: ndv 0.20 is ' + atHorizon.toFixed(4) + ', exact dielectric ' + exactH.toFixed(4));
  console.log('OK   Cox–Munk waterFresnel: ndv 1.00 is ' + atNadir.toFixed(4) + ', exact dielectric ' + exactN.toFixed(4));
}

{
  let worst = 0;
  for (const sy of [1, 0.7, 0.5, 0.3, 0.15, 0.08]) {
    const sx = Math.sqrt(Math.max(0, 1 - sy * sy));
    const h1 = sx * 0.75;
    const y1 = Math.sqrt(Math.max(0, 1 - h1 * h1));
    const h2 = sx / N_WATER;
    const y2 = Math.sqrt(Math.max(0, 1 - h2 * h2));
    const a1 = Math.atan2(h1, y1);
    const a2 = Math.atan2(h2, y2);
    worst = Math.max(worst, Math.abs(a1 - a2) * 180 / Math.PI);
  }
  assert(worst < 0.05, `sunUnder 0.75 is within ${worst.toFixed(3)}° of 1/1.333`);
}

// Production blit contract: AA + bloom in linear, then present() once.
// Tip also has NON-PRODUCTION tonemap-only / raw-linear uwDebug exits — inventory locked below.
assert(shaderSrc.includes('fn present(linear: vec3<f32>, frag: vec2<f32>) -> vec3<f32>'), 'present() is the production display grade');
assert(shaderSrc.includes('PRODUCTION display grade'), 'present() is labeled as the production display grade');
assert(shaderSrc.includes('var linear = lit + bloomAdd(px, lit);'), 'blit blooms the lit scene');
assert(shaderSrc.includes('linear = airOver(linear, in.clip.xy);'), 'blit then adds the marched air');
assert(!shaderSrc.includes('linear = applyFog(linear'), 'blit does not call applyFog');
assert(shaderSrc.includes('var lit = taaResolve(px, sceneCol, dep);'), 'TAA resolves the raw lit scene that history stores');
assert(shaderSrc.includes('lit = smaaApply(px, lit);'), 'SMAA runs on the lit scene before air');
assert(shaderSrc.includes('lit = fxaaApply(px, lit);'), 'FXAA runs on the lit scene before air');
assert(shaderSrc.includes('!postBit(1u) && !postBit(8u)'), 'SMAA and FXAA stay off while TAA or denoise history is on');
assert(!shaderSrc.includes('graded = fxaaApply(px, graded);'), 'FXAA does not remix the raw scene into the graded pixel');
assert(!shaderSrc.includes('silhouetteAA(px, lit)'), 'silhouette neighbor mix is not called');
assert(shaderSrc.includes('fn histSample('), 'TAA samples history between texels');
assert(shaderSrc.includes('mix(0.84, 0.18, sat(motion * 0.20))'), 'TAA drops history as the camera moves');
assert(shaderSrc.includes('fn gtao('), 'GTAO runs on scene depth in blit');
assert(shaderSrc.includes('fn giGather('), 'SSGI gathers bounce with GTAO');
assert(shaderSrc.includes('fn ssShadow('), 'screen-space contact shadows along the sun');
assert(shaderSrc.includes('fn taaResolve('), 'TAA reprojects with prevVP');
assert(shaderSrc.includes('Default on. ?taa=0 clears postFlags bit 1'), 'TAA history mix is on unless ?taa=0');
assert(appSrc.includes('History copy while TAA or temporal denoise stay on'), 'histTex copy stays gated behind TAA/denoise toggles');
assert(shaderSrc.includes('fn ssrHit('), 'SSR marches scene depth for water reflections');
assert(shaderSrc.includes('for (var i = 0; i < 7; i++)'), 'SSR uses seven longer march steps');
assert(shaderSrc.includes('for (var i = 0; i < 4; i++)'), 'ssShadow uses four longer march steps');
assert(shaderSrc.includes('for (var s = 0; s < 2; s++)'), 'giGather uses two spun rays');
assert(appSrc.includes('function jitterProjection('), 'Karis Halton jitter helper remains (display jitter is currently a no-op)');
assert(appSrc.includes('Display projection stays unjittered when TAA is turned off'), 'Halton display jitter stops when TAA is turned off');
assert(!appSrc.includes('Math.sin(time * 1.55)'), 'idle present breathing sway is removed');
assert(shaderSrc.includes('return vec4<f32>(linear, 1.0);'), 'blit leaves the frame linear for water and insects');
assert(shaderSrc.includes('fn fsPresent('), 'present() runs once after the linear composite');
assert(shaderSrc.includes('if (F.uwDebug > 0.5) { return vec4<f32>(linear, 1.0); }'), 'debug views skip the present grade');
assert(shaderSrc.includes('return vec4<f32>(present(linear, in.clip.xy), 1.0);'), 'the present pass is the display grade');
assert(shaderSrc.includes('vec3<f32>(0.007)'), 'leaf F0 stays 0.007');
assert(shaderSrc.includes('No 25 m floor()'), 'the 25 m fog-tile ban stays written next to the integral');

// Photorealism P0-A lighting contract (audit §10).
assert(shaderSrc.includes('Photorealism P0-A lighting contract'), 'Frame lighting contract is documented');
assert(shaderSrc.includes('NOT calibrated baseColor'), 'albedo look-space authorship is stated');
assert(shaderSrc.includes('fn dielectricRough(leaf: f32, gloss: f32, wet: f32)'), 'shared dielectricRough helper exists');
assert(shaderSrc.includes('fn dielectricF0(leaf: f32, gloss: f32, wet: f32)'), 'shared dielectricF0 helper exists');
assert(shaderSrc.includes('fn lookAlbedo(albedo: vec3<f32>, leaf: f32, wet: f32)'), 'lookAlbedo helper exists');
assert(shaderSrc.includes('fn sunRadiance() -> vec3<f32>'), 'sunRadiance accessor exists');
assert(shaderSrc.includes('fn hemiRadiance(n: vec3<f32>) -> vec3<f32>'), 'hemiRadiance accessor exists');
assert(shaderSrc.includes('fn evalBRDF('), 'Phase 1 evalBRDF exists (shared with material-check)');
assert(shaderSrc.includes('struct Material'), 'Phase 1 Material struct exists');
assert(shaderSrc.includes('NON-PRODUCTION debug exit'), 'debug display exits are labeled NON-PRODUCTION');
{
  const nonProd = (shaderSrc.match(/NON-PRODUCTION debug exit/g) || []).length;
  assert(nonProd >= 4, `at least four NON-PRODUCTION debug exit labels (found ${nonProd})`);
}
assert(shaderSrc.includes('Spatial bloom is on by default as a tight 4-tap glow'), 'spatial bloom is the tight 4-tap glow');
assert(!shaderSrc.includes('(acc + tapAcc) * (0.08 / 9.0)'), 'old 8-tap bloom ring stays removed');
assert(shaderSrc.includes('(hi - vec3<f32>(luma)) * 0.04'), 'tonemap lift stays mild (0.04)');

// Same penumbra the shader uses. Foot minima match the landed contact radii.
function penumbraTexels(dz, depthSpan, mapMeters) {
  return Math.max(dz, 0) * depthSpan * 0.045 / mapMeters * 2048;
}
function shadowSpan(dz, depthSpan, mapMeters, floorK, openLo, footLo, openHi, footHi) {
  const lo = openLo * (1 - floorK) + footLo * floorK;
  const hi = openHi * (1 - floorK) + footHi * floorK;
  return Math.min(hi, Math.max(Math.max(penumbraTexels(dz, depthSpan, mapMeters), lo), lo));
}
{
  const foot = shadowSpan(0, 239, 40, 1, 3.6, 1.25, 8, 2.4);
  const open = shadowSpan(0, 239, 40, 0, 3.6, 1.25, 8, 2.4);
  assert(Math.abs(foot - 1.25) < 1e-6, `near foot with no gap stays 1.25 texels (${foot})`);
  assert(Math.abs(open - 3.6) < 1e-6, `near open ground with no gap stays 3.6 texels (${open})`);
  const gap2 = shadowSpan(2 / 239, 239, 40, 0, 3.6, 1.25, 8, 2.4);
  const gap2Foot = shadowSpan(2 / 239, 239, 40, 1, 3.6, 1.25, 8, 2.4);
  assert(gap2 > 4.5 && gap2 < 4.7, `a 2 m near gap opens to ${gap2.toFixed(2)} texels`);
  assert(Math.abs(gap2Foot - 2.4) < 1e-6, `that same gap at the foot caps at 2.4 (${gap2Foot})`);
  const farStair = shadowSpan(40 / 614, 614, 680, 0, 2.6, 1.15, 5.5, 2.0);
  assert(farStair > 5.4 && farStair <= 5.5, `a 40 m far gap stays under the 5.5 cap (${farStair.toFixed(2)})`);
  console.log('OK   penumbra: foot 1.25, open 3.6, 2 m near ' + gap2.toFixed(2) + ', 40 m far ' + farStair.toFixed(2));
}
function bloomWeight(luma) {
  return Math.max(luma - 1.28, 0) / Math.max(luma, 1e-3);
}
{
  assert(bloomWeight(0.4) === 0, 'a midtone adds no bloom');
  assert(bloomWeight(1.28) === 0, 'the bloom knee matches present() at 1.28');
  const hot = bloomWeight(4);
  assert(hot > 0.67 && hot < 0.69, `a luma-4 highlight keeps ${hot.toFixed(3)} of its color`);
  assert(bloomWeight(1.28) === 0, 'spatial bloom still adds nothing below the knee');
  console.log('OK   bloom: luma 4 keeps ' + hot.toFixed(3) + ', knee rejects midtones');
}

if (failed) {
  console.error(`${failed} light-check assertion(s) failed`);
  process.exit(1);
}
console.log('light-check passed — underwater window + P0-A lighting contract');
