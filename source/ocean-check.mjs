#!/usr/bin/env node
/**
 * Spectral ocean + shoreline coupling check.
 *
 * Mirrors the GPU evolve / pack and the shared shore waveform, and locks the
 * WGSL to those formulas. Open-sea height at t = 0 must match the previous
 * standing-wave field. Later times must travel instead of breathe. Whitecaps
 * are a derived fold channel: they do not change η. SwiftShader is not involved.
 *
 * Usage: node source/ocean-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const oceanSrc = read('source/ocean.js');
const shoreSrc = ['shore-wgsl.js','shore.js'].map((file) => read('source/' + file)).join('\n');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const api = new Function(`${oceanSrc}\nreturn { makeOceanH0, oceanIfft2 };`)();

const N = 128;
const N2 = N * N;
const TAU = Math.PI * 2;
const G = 9.81;
const SURF = 7.4e-5;
let failed = 0;

function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) {
  console.log('OK  ', msg);
}
function assert(cond, msg) {
  if (cond) ok(msg);
  else fail(msg);
}

const kOf = (i, size) => {
  let n = i;
  if (n >= N / 2) n -= N;
  return n * TAU / size;
};
const omegaOf = (k) => Math.sqrt(G * k + SURF * k * k * k);
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function heightOf(h0, size, time, mode) {
  const spec = new Float32Array(N2 * 2);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const idx = z * N + x;
      const nx = (N - x) % N;
      const nz = (N - z) % N;
      const h0v = [h0[idx * 2], h0[idx * 2 + 1]];
      const kv = [kOf(x, size), kOf(z, size)];
      const klen = Math.hypot(kv[0], kv[1]);
      const w = klen > 1e-5 ? omegaOf(klen) : 0;
      let hs;
      if (mode === 'legacy') {
        const h0n = [h0[(nz * N + nx) * 2], h0[(nz * N + nx) * 2 + 1]];
        const ph = -w * time;
        const e = [Math.cos(ph), Math.sin(ph)];
        const en = [e[0], -e[1]];
        const a = cmul(h0v, e);
        const b = cmul([h0n[0], -h0n[1]], en);
        hs = [a[0] + b[0], a[1] + b[1]];
      } else {
        const nyq = nx === x && nz === z;
        const half = !nyq && (kv[0] > 1e-8 || (Math.abs(kv[0]) <= 1e-8 && kv[1] > 0));
        const ph = (half ? -w : w) * time * (nyq ? 0 : 1);
        const e = [Math.cos(ph), Math.sin(ph)];
        const spun = cmul(h0v, e);
        hs = nyq ? [h0v[0] * 2, 0] : [spun[0] * 2, spun[1] * 2];
      }
      spec[idx * 2] = hs[0];
      spec[idx * 2 + 1] = hs[1];
    }
  }
  const f = api.oceanIfft2(spec, N);
  const h = new Float32Array(N2);
  let imag = 0;
  let real = 0;
  for (let i = 0; i < N2; i++) {
    h[i] = f[i * 2];
    imag += f[i * 2 + 1] * f[i * 2 + 1];
    real += f[i * 2] * f[i * 2];
  }
  return { h, imagOverReal: Math.sqrt(imag / Math.max(real, 1e-12)) };
}

function rms(h) {
  let s = 0;
  for (let i = 0; i < h.length; i++) s += h[i] * h[i];
  return Math.sqrt(s / h.length);
}
function maxAbs(a, b) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}
function travel(h0, size, mode) {
  const a = heightOf(h0, size, 0, mode).h;
  const b = heightOf(h0, size, 1.6, mode).h;
  const windX = 7.5 / Math.hypot(7.5, 1.2);
  const windZ = 1.2 / Math.hypot(7.5, 1.2);
  let best = -2;
  let bestLag = 0;
  let lag0 = 0;
  for (let lag = -16; lag <= 16; lag++) {
    const dx = Math.round(windX * lag);
    const dz = Math.round(windZ * lag);
    let c = 0;
    let aa = 0;
    let bb = 0;
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        const j = ((z + dz + N) % N) * N + ((x + dx + N) % N);
        c += a[i] * b[j];
        aa += a[i] * a[i];
        bb += b[j] * b[j];
      }
    }
    const corr = c / Math.sqrt(aa * bb);
    if (lag === 0) lag0 = corr;
    if (corr > best) { best = corr; bestLag = lag; }
  }
  return { lag0, bestLag, bestCorr: best };
}

function swellFold(h0, size, chop) {
  const time = 2.2;
  const heightSpec = new Float32Array(N2 * 2);
  const dispSpec = new Float32Array(N2 * 2);
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const idx = z * N + x;
      const nx = (N - x) % N;
      const nz = (N - z) % N;
      const h0v = [h0[idx * 2], h0[idx * 2 + 1]];
      const kv = [kOf(x, size), kOf(z, size)];
      const klen = Math.hypot(kv[0], kv[1]);
      const w = klen > 1e-5 ? omegaOf(klen) : 0;
      const nyq = nx === x && nz === z;
      const half = !nyq && (kv[0] > 1e-8 || (Math.abs(kv[0]) <= 1e-8 && kv[1] > 0));
      const ph = (half ? -w : w) * time * (nyq ? 0 : 1);
      const e = [Math.cos(ph), Math.sin(ph)];
      const spun = cmul(h0v, e);
      const hs = nyq ? [h0v[0] * 2, 0] : [spun[0] * 2, spun[1] * 2];
      heightSpec[idx * 2] = hs[0];
      heightSpec[idx * 2 + 1] = hs[1];
      const invK = klen > 1e-5 ? 1 / klen : 0;
      const d = cmul([-kv[1] * invK, kv[0] * invK], hs);
      dispSpec[idx * 2] = d[0];
      dispSpec[idx * 2 + 1] = d[1];
    }
  }
  const hF = api.oceanIfft2(heightSpec, N);
  const dF = api.oceanIfft2(dispSpec, N);
  const h = new Float32Array(N2);
  const dx = new Float32Array(N2);
  const dz = new Float32Array(N2);
  for (let i = 0; i < N2; i++) {
    h[i] = hF[i * 2];
    dx[i] = dF[i * 2] * chop;
    dz[i] = dF[i * 2 + 1] * chop;
  }
  const inv2e = N / (2 * size);
  let foldN = 0;
  let troughN = 0;
  let sumH = 0;
  let sumF = 0;
  let sumHF = 0;
  let sumH2 = 0;
  let sumF2 = 0;
  const folds = new Float32Array(N2);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const xp = y * N + (x + 1) % N;
      const xm = y * N + (x + N - 1) % N;
      const yp = ((y + 1) % N) * N + x;
      const ym = ((y + N - 1) % N) * N + x;
      const dhdx = (h[xp] - h[xm]) * inv2e;
      const dhdz = (h[yp] - h[ym]) * inv2e;
      const dDxDx = (dx[xp] - dx[xm]) * inv2e;
      const dDxDz = (dx[yp] - dx[ym]) * inv2e;
      const dDzDx = (dz[xp] - dz[xm]) * inv2e;
      const dDzDz = (dz[yp] - dz[ym]) * inv2e;
      const J = (1 + dDxDx) * (1 + dDzDz) - dDxDz * dDzDx;
      const foldJ = smooth(0.76, 0.14, J);
      const fold = Math.max(foldJ, smooth(0.82, 1.25, h[i]));
      folds[i] = fold;
      if (fold > 0.35) foldN++;
      if (fold > 0.35 && h[i] < 0) troughN++;
    }
  }
  for (let i = 0; i < N2; i++) {
    sumH += h[i];
    sumF += folds[i];
    sumHF += h[i] * folds[i];
    sumH2 += h[i] * h[i];
    sumF2 += folds[i] * folds[i];
  }
  const mh = sumH / N2;
  const mf = sumF / N2;
  const sdH = Math.sqrt(Math.max(sumH2 / N2 - mh * mh, 0));
  const sdF = Math.sqrt(Math.max(sumF2 / N2 - mf * mf, 0));
  const corr = sdH > 1e-8 && sdF > 1e-8 ? (sumHF / N2 - mh * mf) / (sdH * sdF) : 0;
  return { frac: foldN / N2, troughFrac: troughN / N2, corr };
}

function shoreWave(sDist, ph1, ph2, a1, a2) {
  const shoal = smooth(18, 4.5, sDist) * smooth(-0.2, 2.2, sDist);
  const c1 = Math.cos(ph1);
  const c2 = Math.cos(ph2);
  const mCn = 1.38 + (2.62 - 1.38) * shoal;
  const raised = Math.max(0.5 + 0.5 * c1, 1e-4);
  const cn = Math.pow(raised, mCn);
  return a1 * (1.68 * cn - 0.50) + a2 * c2 * 0.42;
}
function legacyShore(sDist, ph1, ph2, a1, a2) {
  const c1 = Math.cos(ph1);
  const s1 = Math.sin(ph1);
  const c2 = Math.cos(ph2);
  return a1 * (c1 + 0.28 * (c1 * c1 - s1 * s1)) + a2 * c2;
}
function shoreRmse(fn) {
  let se = 0;
  let n = 0;
  let mx = 0;
  const a1 = 0.64;
  const a2 = 0.18;
  for (let s = 4; s <= 18; s += 0.5) {
    for (let p = 0; p < 64; p++) {
      const ph1 = (p / 64) * TAU;
      const ph2 = ph1 * 1.5 + 1.4;
      const d = shoreWave(s, ph1, ph2, a1, a2) - fn(s, ph1, ph2, a1, a2);
      se += d * d;
      n++;
      mx = Math.max(mx, Math.abs(d));
    }
  }
  return { rmse: Math.sqrt(se / n), max: mx };
}

const swell = api.makeOceanH0(N, 180, [7.5, 1.2], 0.00055, [8, 96], 0.24, 0, 11);
const legacy0 = heightOf(swell, 180, 0, 'legacy');
const now0 = heightOf(swell, 180, 0, 'travel');
const now4 = heightOf(swell, 180, 4, 'travel');
const legacy4 = heightOf(swell, 180, 4, 'legacy');
const t0 = maxAbs(legacy0.h, now0.h);
const rms0 = rms(now0.h);
const rms4 = rms(now4.h);
const rmsL4 = rms(legacy4.h);
const tr = travel(swell, 180, 'travel');
const trL = travel(swell, 180, 'legacy');
const foam = swellFold(swell, 180, 1.15);
const aligned = shoreRmse(shoreWave);
const legacyS = shoreRmse(legacyShore);

assert(t0 === 0, `open-sea η at t=0 unchanged (max abs ${t0})`);
assert(rms4 / rms0 > 0.97, `traveling swell RMS holds (${rms0.toFixed(3)} → ${rms4.toFixed(3)})`);
assert(rmsL4 / rms0 < 0.7, `legacy standing wave still breathes in the reference (${rms0.toFixed(3)} → ${rmsL4.toFixed(3)})`);
assert(now4.imagOverReal < 1e-5, `traveling field stays real (imag/real ${now4.imagOverReal.toExponential(2)})`);
assert(tr.bestCorr > 0.8 && tr.bestLag > 0, `swell travels downwind (lag ${tr.bestLag}, corr ${tr.bestCorr.toFixed(3)}; legacy lag0 ${trL.lag0.toFixed(3)})`);
assert(foam.frac > 0.008 && foam.frac < 0.03, `swell whitecap coverage ${(foam.frac * 100).toFixed(2)}% of texels`);
assert(foam.corr > 0.25, `whitecaps sit on crests (corr ${foam.corr.toFixed(3)})`);
assert(foam.troughFrac < foam.frac * 0.05, `whitecaps miss troughs (trough share ${foam.troughFrac.toFixed(4)})`);
assert(aligned.rmse < 1e-9, `shared shore waveform is one formula (rmse ${aligned.rmse})`);
assert(legacyS.rmse > 0.1, `legacy FLIP waveform disagreed with the mesh (rmse ${legacyS.rmse.toFixed(3)} m, max ${legacyS.max.toFixed(3)} m)`);

const shared = ['let mCn = mix(1.38, 2.62, shoal)', 'pow(raised, mCn)', '1.68 * cn - 0.50'];
for (const token of shared) {
  assert(shaderSrc.includes(token), `mesh shore keeps ${token}`);
  assert(shoreSrc.includes(token), `FLIP shore uses ${token}`);
}
assert(oceanSrc.includes('select(w, -w, half) * U.time'), 'evolve uses opposite phase on the two halves');
assert(!oceanSrc.includes('h0n.x, -h0n.y'), 'evolve no longer sums the partner into a standing wave');
assert(oceanSrc.includes('smoothstep(0.82, 1.25, h)'), 'whitecap fold is the tall crest and does not rewrite η');
assert(shaderSrc.includes('if (sDist >= 26.0 || sDist <= -1.4)'), 'open sea beyond 26 m is still outside the shore wave');
assert(shaderSrc.includes('smoothstep(0.12, 0.58, jacFold)'), 'open-sea foam ramp meets the crest fold');
assert(!oceanSrc.includes('round(wind.x * H.dt'), 'foam advection keeps a fractional texel step');
assert(oceanSrc.includes('foamTap(0, vec2<f32>(ip) - wind * H.dt / 2.0)'), 'near foam advects by the metre step');
assert(oceanSrc.includes('oceanSpace(nearXZ)'), 'foam injection reads the rotated cascade');
assert(shaderSrc.includes('in.xz0 / 256.0 + vec2<f32>(0.5)'), 'foam sample is centred on the world origin');
assert(shoreSrc.includes('let mu = 0.18;') && shoreSrc.includes('let depthThreshold = 0.42;'), 'narrow-range filter follows particle scale');
assert(shoreSrc.includes('let rad = max(B.rad, 1);'), 'the blur kernel stays at the locked radius');
assert(!shoreSrc.includes('groundFoam = max(groundFoam, wet0.z)'), 'wet sand does not freeze shore residue');
{
  const foamAt = (j) => smooth(0.12, 0.58, j);
  assert(foamAt(0.05) === 0, 'a mild Jacobian does not foam');
  assert(foamAt(0.34) > 0.2, `a crest fold of 0.34 reads as foam (${foamAt(0.34).toFixed(3)})`);
}
assert(shaderSrc.includes('@vertex fn vsShore') && shaderSrc.includes('@vertex fn vsBreaker'), 'vsShore and vsBreaker remain in the shader');
assert(!appSrc.includes("'vsShore'") && !appSrc.includes("'vsBreaker'"), 'vsShore and vsBreaker are not compiled as pipelines');
assert(read('source/build.mjs').includes("file: 'underwater.js'"), 'underwater.js stays in the module manifest');

if (failed) {
  console.error(`${failed} ocean-check assertion(s) failed`);
  process.exit(1);
}
console.log(`ocean-check passed — travel corr ${tr.bestCorr.toFixed(3)}, whitecap ${(foam.frac * 100).toFixed(2)}%, shore rmse ${legacyS.rmse.toFixed(3)} → ${aligned.rmse}`);
