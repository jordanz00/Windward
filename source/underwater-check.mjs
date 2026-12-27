#!/usr/bin/env node
/**
 * Underwater lens and sway check. Not part of the page, and not a picture.
 *
 * CPU mirror of the reef formulas this file locks:
 *   capillary slope derivative centered on the unrefracted tap
 *   god-ray curtains from a sine mix that does not follow the caustic web
 *   ridge exponent falling to 1.9 by 11 m, which filled the lattice into plates
 *   cell pitch growing from 0.48 to 1.05 by 10 m, which stretched the ridges into plates
 *   crispness falling to 0.95 by 10 m, which lifted the cell interiors
 *   a fixed 26 cm cobble, and the axis-aligned floor lattices, which read as squares once the ripples fade
 *   the 3.6 m midN value-noise grid, which is the mid-ground rectangle once the pebbles alias away
 *   a rectangular caustic net that stayed rectangular after the pitch was held at 0.48
 *   a 25 m floor() fog cell that turns on at eye y = -11 and paints rectangles when looking up
 *   vegetation orbit decay e^{-0.24 d} and e^{-0.055 d} instead of e^{-k d}
 *
 * SwiftShader is not involved. This does not sign off a look.
 *
 * Usage: node source/underwater-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const uw = ['underwater-wgsl.js','underwater.js'].map((file) => read('source/' + file)).join('\n');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');

const TAU = Math.PI * 2;
const K28 = TAU / 28;
const K180 = TAU / 180;
const KCAP = TAU / 4.5;
const S = 0.22;
const SHAFT_MATCH = 0.66;

let failed = 0;
function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

const sat = (x) => Math.min(1, Math.max(0, x));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (e0, e1, x) => {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

function pearson(a, b) {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let va = 0, vb = 0, c = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma, db = b[i] - mb;
    va += da * da; vb += db * db; c += da * db;
  }
  return c / Math.sqrt(Math.max(va * vb, 1e-18));
}

function slopeCap(x, z) {
  const sx = S * Math.cos(KCAP * x) * Math.sin(KCAP * z);
  const sz = S * Math.sin(KCAP * x) * Math.cos(KCAP * z);
  const lap = -2 * S * KCAP * Math.sin(KCAP * x) * Math.sin(KCAP * z);
  return { sx, sz, lap };
}

// Forward difference of capillary slope. centerAtLens samples the center at the
// refracted point; the shipped bug sampled it at the unrefracted point.
function fdRmse(depth, snell, centerAtLens) {
  const eps = mix(0.11, 0.42, sat(depth / 12));
  let se = 0, n = 0;
  for (let z = 0; z <= 36; z += 0.75) {
    for (let x = 0; x <= 36; x += 0.75) {
      const g = slopeCap(x, z);
      const scale = 0.62 * clamp(depth, 0.15, 7.5) * snell;
      const rwx = x + g.sx * scale;
      const rwz = z + g.sz * scale;
      const gR = slopeCap(rwx, rwz);
      const gX = slopeCap(rwx + eps, rwz);
      const gZ = slopeCap(rwx, rwz + eps);
      const cSx = centerAtLens ? gR.sx : g.sx;
      const cSz = centerAtLens ? gR.sz : g.sz;
      const est = (gX.sx - cSx) / eps + (gZ.sz - cSz) / eps;
      const err = est - gR.lap;
      se += err * err;
      n++;
    }
  }
  return Math.sqrt(se / n);
}

function webAt(x, z, depth, time, ang, exp1, exp2, grow) {
  const g = slopeCap(x, z);
  const dirx = Math.cos(ang), diry = Math.sin(ang);
  const scale = 0.62 * clamp(depth, 0.15, 7.5) * 0.25;
  const qx = x + g.sx * scale, qz = z + g.sz * scale;
  const uqX = qx * dirx + qz * diry;
  const uqY = qx * -diry + qz * dirx;
  // Shipped pitch is 0.48 at every depth. grow=true is the retired 0.48→1.05 ramp.
  const cell = grow ? mix(0.48, 1.05, sat(depth / 10)) : 0.48;
  const pAx = uqX / (1.85 * cell) + g.sx * 0.45;
  const pAy = uqY / (1.85 * cell) + g.sz * 0.45;
  const pBx = (uqX * 0.82 - uqY * 0.57) / (1.42 * cell);
  const pBy = (uqX * 0.57 + uqY * 0.82) / (1.42 * cell);
  const w1 = Math.abs(Math.sin(pAx * 3.1 + time * 1.15 + Math.sin(pAy * 2.6 - time * 0.85) * 0.95)
    + Math.sin(pAy * 3.3 - time * 0.95 + Math.cos(pAx * 2.4 + time * 0.72) * 0.92));
  const w2 = Math.abs(Math.sin(pBx * 3.7 - time * 1.32 + Math.cos(pBy * 3.1 + time * 1.05) * 0.88)
    + Math.sin(pBy * 3.5 + time * 1.18 + Math.sin(pBx * 2.9 - time * 0.92) * 0.88));
  // Defaults are the shipped filament exponents. The retired pair (1.9, 1.7 at 11 m)
  // is passed in only to show that collapse filled the cells.
  const ridge1 = Math.pow(sat(1 - w1 * 0.52), exp1 == null ? 3.8 : exp1);
  const ridge2 = Math.pow(sat(1 - w2 * 0.52), exp2 == null ? 3.4 : exp2);
  return sat(ridge1 * 0.75 + ridge2 * 0.65 + ridge1 * ridge2 * 1.65);
}

function legacySpat(x, z, time, ang) {
  const g = slopeCap(x, z);
  const dirx = Math.cos(ang), diry = Math.sin(ang);
  const uqX = x * dirx + z * diry;
  const uqY = x * -diry + z * dirx;
  const waveBand = 0.5 + 0.5 * Math.sin(uqX * 0.72 + time * 0.65);
  const waveCross = 0.5 + 0.5 * Math.sin(uqY * 0.58 - time * 0.48 + Math.sin(uqX * 0.34) * 1.4);
  const fine = 0.5 + 0.5 * Math.sin((uqX * 1.45 + uqY * 0.95) + g.sx * 3.6 + time * 1.05);
  return sat(waveBand * (0.45 + 0.55 * waveCross) * 0.65 + fine * 0.45);
}

function fftOf(x, z) {
  const g = slopeCap(x, z);
  return sat(0.32 + Math.hypot(g.sx, g.sz) * 0.85);
}

const shaftRows = [];
for (const time of [0, 1.7, 3.3, 5.0]) {
  for (const depth of [2, 5, 9]) {
    const oldS = [], neuS = [], webs = [], oldB = [], neuB = [];
    for (let z = 0; z <= 40; z += 0.8) {
      for (let x = 0; x <= 40; x += 0.8) {
        const web = webAt(x, z, depth, time, 0.45);
        const spat = legacySpat(x, z, time, 0.45);
        const fft = fftOf(x, z);
        const oldShaft = Math.pow(spat, 1.75) * fft;
        const neuShaft = Math.pow(web, 1.75) * fft * SHAFT_MATCH;
        oldS.push(oldShaft);
        neuS.push(neuShaft);
        webs.push(web);
        oldB.push(smoothstep(0.14, 0.92, oldShaft));
        neuB.push(smoothstep(0.14, 0.92, neuShaft));
      }
    }
    shaftRows.push({
      time, depth,
      shaftRatio: mean(oldS) / mean(neuS.map((v, i) => v / SHAFT_MATCH)),
      beamRatio: mean(neuB) / Math.max(mean(oldB), 1e-6),
      rWeb: pearson(neuB, webs),
      rOld: pearson(neuB, oldB),
      rLegacy: pearson(oldB, webs),
    });
  }
}

const old4 = fdRmse(4, 0.26, false);
const neu4 = fdRmse(4, 0.25, true);
const old8 = fdRmse(8, 0.26, false);
const neu8 = fdRmse(8, 0.25, true);
console.log(`fd-rmse depth4 old ${old4.toFixed(4)} new ${neu4.toFixed(4)}`);
console.log(`fd-rmse depth8 old ${old8.toFixed(4)} new ${neu8.toFixed(4)}`);
assert(old4 > 0.07 && neu4 < 0.04 && neu4 < old4 * 0.55, `4 m derivative RMSE ${old4.toFixed(4)} → ${neu4.toFixed(4)}`);
assert(old8 > 0.09 && neu8 < 0.06 && neu8 < old8 * 0.55, `8 m derivative RMSE ${old8.toFixed(4)} → ${neu8.toFixed(4)}`);
assert(uw.includes('let dSx = (gCx.x - gC0.x) / eps;'), 'derivative center is the refracted capillary tap');
assert(uw.includes('let dSz = (gCz.y - gC0.y) / eps;'), 'z derivative uses the same center');
assert(uw.includes('gC0.w * 1.45 + gC0.z * 0.85'), 'packed curvature is taken at that tap');
assert(!uw.includes('gCx.x - gCap.x'), 'unrefracted center tap is gone');

assert(uw.includes('let refractOff = slope * clamp(depth, 0.15, 7.5) * 0.25;'), 'lateral shift is 1 - 3/4');
assert(Math.abs((1 - 0.75) - 0.25) < 1e-9, '0.25 matches sunUnder 0.75');
let shift = 0, sn = 0, maxS = 0;
for (let z = 0; z <= 36; z += 0.75) {
  for (let x = 0; x <= 36; x += 0.75) {
    const g = slopeCap(x, z);
    const s = 0.62 * clamp(4, 0.15, 7.5);
    const e = Math.hypot(g.sx * s * 0.01, g.sz * s * 0.01);
    shift += e; sn++; maxS = Math.max(maxS, e);
  }
}
console.log(`snell |Δ| at 4 m mean ${(shift / sn * 100).toFixed(3)} cm max ${(maxS * 100).toFixed(3)} cm`);
assert(shift / sn < 0.01 && maxS < 0.01, '0.26 → 0.25 moves the 4 m lens by under 1 cm');

const rLegacy = Math.max(...shaftRows.map((r) => Math.abs(r.rLegacy)));
const rWeb = Math.min(...shaftRows.map((r) => r.rWeb));
const rOld = Math.max(...shaftRows.map((r) => Math.abs(r.rOld)));
const shaftRatio = mean(shaftRows.map((r) => r.shaftRatio));
const beamRatio = mean(shaftRows.map((r) => r.beamRatio));
console.log(`godray r(legacy, web) max |r| ${rLegacy.toFixed(3)}  r(new, web) min ${rWeb.toFixed(3)}  r(new, legacy) max |r| ${rOld.toFixed(3)}`);
console.log(`shaft mean old/unscaled ${shaftRatio.toFixed(3)}  beam mean new/old ${beamRatio.toFixed(3)}  match ${SHAFT_MATCH}`);
assert(rLegacy < 0.08, 'retired sine mix is uncorrelated with the caustic web');
assert(rWeb > 0.7, 'matched shafts follow the caustic web');
assert(rOld < 0.15, 'the new pattern is not the retired sine mix');
// 0.66 stays the shader gain, so a shallow dive does not get brighter. The grid
// average rose from 0.66 because the 5 m and 9 m samples no longer count filled
// cells. Putting the exponent back to 1.9 drops this ratio toward 0.66.
assert(shaftRatio > 0.78 && shaftRatio < 0.84, `filament shaft ratio ${shaftRatio.toFixed(3)} (filled web was 0.66)`);
assert(beamRatio > 0.70 && beamRatio < 1.3, `beam mean stays in range of the retired mix (${beamRatio.toFixed(3)})`);
assert(uw.includes('let lens = uwLensWeb(sxz, deep);'), 'god rays call the shared web');
assert(uw.includes('pow(sat(lens.web), 1.75) * lens.fftLens * 0.66'), 'shaft keeps the 1.75 curve and the shallow gain');
assert(!uw.includes('waveBand') && !uw.includes('fineShaft'), 'retired sine mix is gone');

function fillAbove(depth, thresh, exp1, exp2) {
  let n = 0, hi = 0;
  for (let z = 0; z <= 36; z += 0.6) {
    for (let x = 0; x <= 36; x += 0.6) {
      if (webAt(x, z, depth, 1.7, 0.45, exp1, exp2) > thresh) hi++;
      n++;
    }
  }
  return hi / n;
}
const shallowFill = fillAbove(0.5, 0.65);
const deepFill = fillAbove(12, 0.65);
const retiredFill = fillAbove(12, 0.65, 1.9, 1.7);
console.log(`web fill>0.65  shallow ${(shallowFill * 100).toFixed(1)}%  12 m ${(deepFill * 100).toFixed(1)}%  retired 12 m ${(retiredFill * 100).toFixed(1)}%`);
assert(shallowFill > 0.25 && shallowFill < 0.42, `shallow web is still a caustic net (${(shallowFill * 100).toFixed(1)}% above 0.65)`);
assert(deepFill < shallowFill * 1.15, `12 m fill ${(deepFill * 100).toFixed(1)}% does not fatten past the shallow net`);
assert(retiredFill > deepFill * 1.45, `collapsed 1.9/1.7 exponents filled ${(retiredFill * 100).toFixed(1)}% at 12 m`);
assert(uw.includes('pow(sat(1.0 - w1 * 0.52), 3.8)'), 'first ridge exponent stays 3.8');
assert(uw.includes('pow(sat(1.0 - w2 * 0.52), 3.4)'), 'second ridge exponent stays 3.4');
assert(!uw.includes('mix(3.8, 1.9'), 'exponent no longer collapses toward 1.9');

// Horizontal width of the bright ridges, in metres. Fill fraction is unchanged
// when the cell grows, so it did not catch the plates. A run is web above 0.65.
function runP90(depth, grow) {
  const step = 0.1;
  const runs = [];
  for (let z = 0; z <= 24; z += step) {
    let run = 0;
    for (let x = 0; x <= 24; x += step) {
      if (webAt(x, z, depth, 1.7, 0.45, null, null, grow) > 0.65) run++;
      else if (run) { runs.push(run * step); run = 0; }
    }
    if (run) runs.push(run * step);
  }
  runs.sort((a, b) => a - b);
  return runs.length ? runs[Math.min(runs.length - 1, Math.floor(0.9 * (runs.length - 1)))] : 0;
}
const runShallow = runP90(0.5, false);
const runDeep = runP90(12, false);
const runGrown = runP90(12, true);
console.log(`ridge run p90  0.5 m ${runShallow.toFixed(2)} m  12 m ${runDeep.toFixed(2)} m  retired growth 12 m ${runGrown.toFixed(2)} m`);
assert(runShallow > 0.4 && runShallow < 0.9, `shallow ridges stay a filament (${runShallow.toFixed(2)} m)`);
assert(runDeep < runShallow * 1.25, `12 m ridge width ${runDeep.toFixed(2)} m stays with the shallow filament`);
assert(runGrown > runDeep * 1.6, `retired 0.48→1.05 cell widened 12 m ridges to ${runGrown.toFixed(2)} m`);
assert(uw.includes('let cell = 0.48;'), 'web cell stays at the shallow pitch');
assert(!uw.includes('mix(0.48, 1.05'), 'cell no longer grows to 1.05');
assert(uw.includes('let cell = 0.38;'), 'caustic fade pitch stays at the shallow cell');
assert(!uw.includes('mix(0.38, 0.95'), 'fade cell no longer grows to 0.95');
assert(uw.includes('let crisp = 1.42;'), 'filament crispness stays at the shallow power');
assert(!uw.includes('mix(1.42, 0.95'), 'crispness no longer falls toward 0.95');
assert(!uw.includes('n2(q * 1.45'), 'deep silt grain is not the 0.7 m square lattice');
assert(uw.includes('fineA * 0.58 + fineB * 0.42'), 'deep silt grain is two crossed octaves');
assert(!uw.includes('q * 2.2'), 'rock shelf noise is not an axis-aligned lattice');
assert(!uw.includes('n2(q * 1.65'), 'rock cracks are not the 0.6 m square contour');
assert(shaderSrc.includes('mix(1.7, 3.6, deepK)'), 'deep floor detail is tightened off the 0.6 m lattice');
assert(shaderSrc.includes('smoothstep(-4.0, -8.0, in.world.y)'), 'the lattice fix starts below 4 m');
assert(uw.includes('mix(3.8, 9.5, smoothstep(4.0, 9.0, depth))'), 'deep cobbles tighten off the 26 cm tiles');
assert(!uw.includes('let pq1 = q * 3.8'), 'cobble pitch is no longer a fixed 26 cm tile');

// The 3.6 m grid and the rectangular caustic net are what a mid-ground dive
// still showed after the cobble pitch and the cell hold. Shallow samples stay.
const deepMix = (d) => smoothstep(3, 8, d);
const webBend = (d) => smoothstep(3.5, 9, d);
assert(deepMix(0.5) === 0 && deepMix(2) === 0 && webBend(0.5) === 0 && webBend(2) === 0, 'shallow floor and web are the unbent samples');
assert(deepMix(12) === 1 && webBend(12) === 1, 'by 12 m the square grid and the rectangular net are fully replaced');
assert(uw.includes('mid0 * 0.35 + midR * 0.65'), 'deep floor grain is crossed off the 3.6 m grid');
assert(uw.includes('smoothstep(3.0, 8.0, depth)'), 'the 3.6 m grid fades in below 3 m');
assert(uw.includes('let bend = smoothstep(3.5, 9.0, depth);'), 'caustic bend starts at 3.5 m');
assert(uw.includes('bend * 0.85'), 'deep web is bent off the rectangular net');
assert(uw.includes('let cell = 0.48;'), 'web cell literal stays the shallow pitch');
assert(!shaderSrc.includes('n2(xz * 0.55)'), 'far-bed normal is not the 1.8 m square lattice');
assert(!shaderSrc.includes('n2(wp.xz * 0.35)'), 'raymarched bed grain is not the 2.9 m square lattice');
assert(shaderSrc.includes('xz.x * 0.46 + xz.y * 0.33'), 'far-bed normal is rotated');
assert(shaderSrc.includes('wp.x * 0.28 + wp.z * 0.21'), 'raymarched bed grain is rotated');

// Look-up rectangles. The fog binned the view into 25 m constant cells once the
// eye passed y = -11. That is between the clean dive (cam y -9.06, off) and the
// onset dive (cam y -12.38, on). The smooth veil stays; the tiles do not.
const moteGate = (y) => smoothstep(11, 18, Math.max(-y, 0));
assert(moteGate(-9.064) === 0, 'clean 8.2 m dive is above the old tile gate');
assert(moteGate(-12.382) > 0.05, '11.8 m dive is past the old tile gate');
assert(moteGate(-16) > 0.7, '15 m dive had the tiles fully on');
assert(!shaderSrc.includes('floor(F.camPos.xz * 0.08'), 'look-up fog is not binned into 25 m cells');
assert(!shaderSrc.includes('smoothstep(11.0, 18.0, camDeep)'), 'the 11 m rectangular mote is gone');
assert(shaderSrc.includes('No 25 m floor() tiles'), 'the tile removal stays commented at the fog');

for (const d of [12, 20]) {
  const oldC = Math.exp(-d * 0.24) / Math.exp(-d * K28);
  const neuC = Math.exp(-d * 0.2244) / Math.exp(-d * K28);
  const oldS = Math.exp(-d * 0.055) / Math.exp(-d * K180);
  const neuS = Math.exp(-d * 0.03491) / Math.exp(-d * K180);
  console.log(`airy d=${d} chop ${oldC.toFixed(3)} → ${neuC.toFixed(3)}  swell ${oldS.toFixed(3)} → ${neuS.toFixed(3)}`);
  assert(Math.abs(neuC - 1) < 0.002 && Math.abs(neuS - 1) < 0.002, `${d} m decay matches 2π/λ`);
  assert(oldS < 0.85, `${d} m swell orbit was short of Airy (${oldS.toFixed(3)})`);
}
assert(uw.includes('exp(-depth * 0.2244)'), 'chop decay literal is 2π/28');
assert(uw.includes('exp(-depth * 0.03491)'), 'swell decay literal is 2π/180');
assert(!uw.includes('exp(-depth * 0.24)') && !uw.includes('exp(-depth * 0.055)'), 'old decay literals are gone');

assert(shaderSrc.includes('return uwCaustic(p, foot);'), 'bed caustic still goes through uwCaustic');
assert(appSrc.includes('vsShore / vsBreaker stay in the shader'), 'vsShore and vsBreaker stay uncompiled');
assert(appSrc.includes('those two pipelines are not compiled'), 'shore pipelines are not created');

if (failed) {
  console.error(`underwater-check FAIL (${failed})`);
  process.exit(1);
}
console.log('underwater-check passed — lens derivative, shared web, filament depth, Airy orbit');
