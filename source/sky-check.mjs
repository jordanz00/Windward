#!/usr/bin/env node
/**
 * Atmosphere check. Not part of the page, and not a picture.
 *
 * Two measurements, both against a fine integral:
 *   Rayleigh column — chapScale vs an 8000-step integral of exp(-h/8 km),
 *     and the sea-level sun colour in env.js must match that shader sum.
 *   Cloud light column — stretches that widen to the cloud's crest vs a 200-step integral
 *     of a smooth slab. The old fixed-length march is the baseline it replaces.
 *     Tap count is unchanged. The framed mid-cloud column stays within 3%, at the panorama's
 *     fixed tap and on average over the volume pass's per-pixel taps.
 *
 * SwiftShader is not involved. This does not sign off a look.
 *
 * Usage: node source/sky-check.mjs
 */
import { readFileSync } from 'fs';
import { createContext, runInContext } from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const skySrc = ['sky-lut.js','sky.js','sky-wgsl.js'].map((file) => read('source/' + file)).join('\n');
const envSrc = read('source/env.js');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');

let failed = 0;
function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

const RE = 6360;
const RTOP = 6420;
const BRB = 0.0333; // Rayleigh blue + the ozone share, per km, same as BR.b + BO.b

function chapBare(X, h, c) {
  const q = Math.sqrt(X + h);
  if (c >= 0) return (q / (q * c + 1)) * Math.exp(-h);
  const x0 = Math.sqrt(Math.max(0, 1 - c * c)) * (X + h);
  return 2 * Math.sqrt(x0) * Math.exp(Math.min(X - x0, 60)) - (q / (1 - q * c)) * Math.exp(-h);
}
// Must match chapScale in sky.js and envChapScale in env.js.
function chapScale(c) {
  const u = Math.max(0, Math.min(1, 1 - c));
  const s = 1 + u * u * (0.16 + 0.13 * u);
  const t = c <= -0.015 ? 0 : c >= 0.02 ? 1 : (c + 0.015) / 0.035;
  const w = t * t * (3 - 2 * t);
  return 1 + (s - 1) * w;
}
function airHit(h0, dy) {
  const oy = RE + h0;
  const b = oy * dy;
  return -b + Math.sqrt(Math.max(b * b - oy * oy + RTOP * RTOP, 0));
}
// Vertical integral of exp(-h/H) along the sun ray, in km. H = 8 is Rayleigh.
function columnKm(hKm, sy, H) {
  const c = sy;
  const horiz = Math.sqrt(Math.max(0, 1 - c * c));
  const L = airHit(hKm, Math.max(c, 0));
  const n = 8000;
  let od = 0;
  for (let i = 0; i < n; i++) {
    const t = L * (i + 0.5) / n;
    const y = RE + hKm + c * t;
    const x = horiz * t;
    const r = Math.hypot(y, x);
    const h = r - RE;
    if (h < -1e-4) break;
    od += Math.exp(-Math.max(h, 0) / H) * (L / n);
  }
  return od;
}
function tBlue(odKm) { return Math.exp(-Math.min(BRB * odKm, 60)); }

assert(skySrc.includes('u * u * (0.16 + 0.13 * u)'), 'sky chapScale keeps the fitted polynomial');
assert(skySrc.includes('fn marchOD(h: f32, c: f32)'), 'transmittance LUT marches optical depth');
assert(!skySrc.includes('(vec3<f32>(1.0) - t) * 0.18'), 'multi-scatter LUT is no longer the (1-t)*0.18 stand-in');
assert(skySrc.includes('let dist = f32(id.z) * 6.0;'), 'aerial slices sit at z*6 km, matching the 6000 m sample');
assert(skySrc.includes('sum * 72.0'), 'phased sky march keeps the solar scale');
assert(skySrc.includes('smoothstep(-0.015, 0.02, c)'), 'sky chapScale fades out under the horizon');
assert(skySrc.includes('chap(795.0, h / 8.0, c) * chapScale(c)'), 'Rayleigh column uses chapScale');
assert(!/mieB\(\) \* 1\.2 \* chap\(5300\.0, h \/ 1\.2, c\) \* chapScale/.test(skySrc), 'Mie column stays on the bare Chapman');
assert(envSrc.includes('envChap(795, sy) * envChapScale(sy)'), 'ground sun colour scales the Rayleigh column only');
assert(envSrc.includes('1 + u * u * (0.16 + 0.13 * u)'), 'envChapScale uses the same polynomial');

// Blue transmittance, sea level, haze 0. The scale must be closer than the bare
// approximation wherever the bare error was large, and stay close overhead.
const rays = [
  { sy: 1, maxNew: 0.02, mustBeat: false },
  { sy: 0.507, maxNew: 0.02, mustBeat: true },
  { sy: 0.3, maxNew: 0.04, mustBeat: true },
  { sy: 0.15, maxNew: 0.06, mustBeat: true },
  { sy: 0.08, maxNew: 0.08, mustBeat: true },
  { sy: 0.04, maxNew: 0.22, mustBeat: true },
];
for (const row of rays) {
  const ref = columnKm(0, row.sy, 8);
  const bare = 8 * chapBare(795, 0, row.sy);
  const scaled = bare * chapScale(row.sy);
  const refT = tBlue(ref);
  const e0 = Math.abs(tBlue(bare) - refT) / Math.max(refT, 1e-6);
  const e1 = Math.abs(tBlue(scaled) - refT) / Math.max(refT, 1e-6);
  assert(e1 <= row.maxNew + 1e-6, `blue T sy ${row.sy} error ${(100 * e1).toFixed(1)}% <= ${(100 * row.maxNew).toFixed(0)}% (was ${(100 * e0).toFixed(1)}%)`);
  if (row.mustBeat) assert(e1 < e0, `blue T sy ${row.sy} is closer than bare Chapman`);
}

// The ratio barely moves with height, so one scale(c) is enough.
{
  const h0 = columnKm(0, 0.15, 8) / (8 * chapBare(795, 0, 0.15));
  const h8 = columnKm(8, 0.15, 8) / (8 * chapBare(795, 8 / 8, 0.15));
  assert(Math.abs(h0 - h8) < 0.01, `scale at 0 km and 8 km agree (${h0.toFixed(3)} vs ${h8.toFixed(3)})`);
}

// Ground light and the shader sum. env.js loaded the way the page loads it.
{
  const ctx = { console, Math, Date };
  ctx.globalThis = ctx;
  createContext(ctx);
  runInContext(`
    const SUN = (function () {
      const v = [-0.74, 0.50, -0.42];
      const L = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / L, v[1] / L, v[2] / L];
    })();
    function smooth01(e0, e1, x) {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
      return t * t * (3 - 2 * t);
    }
    function astroSync(e) {
      e.astro = e.astro || { illum: 1, rad: 0.0045, real: 1, sun: [0, -1, 0], moonK: 0, lst: 0, ex: 1, ez: 0, nx: 0, nz: 1 };
    }
  `, ctx);
  runInContext(envSrc, ctx, { filename: 'env.js' });
  const grab = (expr) => runInContext(expr, ctx);
  const sunY = grab('SUN[1]');
  assert(Math.abs(grab('envChapScale(0.15)') - chapScale(0.15)) < 1e-12, 'envChapScale matches the shader polynomial');
  assert(Math.abs(grab('envChapScale(-0.05)') - 1) < 1e-12, 'below the fade the twilight branch is unscaled');
  for (const sy of [1, 0.507, 0.15, 0.04, -0.02]) {
    const haze = 0.25;
    const js = grab(`envSunT(${sy}, ${haze})`);
    const mie = 0.0231 * (0.7 + 1.7 * haze) * 1.2 * chapBare(5300, 0, sy);
    const ray = 8 * chapBare(795, 0, sy) * chapScale(sy);
    const mirror = [0.0071, 0.0173, 0.0333].map((b) => Math.exp(-Math.min(b * ray + mie, 60)));
    const d = Math.max(...js.map((v, i) => Math.abs(v - mirror[i])));
    assert(d < 1e-9, `envSunT matches sunT at sy ${sy} (d ${d.toExponential(1)})`);
  }
  grab('env.hour = ENV_H0; env.haze = 0; envLight(0);');
  const key = grab('env.keyCol');
  const want = [1.98, 1.82, 1.51];
  const kd = Math.max(...key.map((v, i) => Math.abs(v - want[i])));
  assert(kd < 1e-3, `framed afternoon ground colour stays [${want.join(', ')}] (d ${kd.toExponential(1)})`);
  assert(Math.abs(grab('env.sun[1]') - sunY) < 1e-6, 'ENV_H0 still places the framed sun');
  ok(`framed sun cosine ${sunY.toFixed(4)}`);
  // Blue hour and night: the sun is down, and the shadow key stays up. The sky bake
  // has to follow the sun, or those hours stay lit as if the light were still high.
  grab('env.hour = 18.55; env.haze = 0; envLight(0);');
  assert(grab('env.sun[1]') < -0.1, `blue hour sun is below the horizon (${grab('env.sun[1]').toFixed(3)})`);
  assert(grab('env.key[1]') >= 0.2 - 1e-6, `blue hour shadow key stays lifted (${grab('env.key[1]').toFixed(3)})`);
  grab('env.hour = 22.5; env.haze = 0; envLight(0);');
  assert(grab('env.sun[1]') < -0.5, `night sun is well below the horizon (${grab('env.sun[1]').toFixed(3)})`);
  assert(grab('env.key[1]') >= 0.2 - 1e-6, `night shadow key stays lifted (${grab('env.key[1]').toFixed(3)})`);
  grab('env.hour = ENV_H0; env.haze = 0; envLight(0);');
}

// Cloud self-shadow column. Analytic sine slab, no noise texture.
assert(skySrc.includes('fn lightColumn('), 'lightColumn is the shared sun march');
assert(shaderSrc.includes('lightColumn(pm, ld, max(nLight, 2))'), 'volume pass keeps its tap count');
assert(shaderSrc.includes('let bakeHemi = skyIrr(vec3<f32>(0.0, 1.0, 0.0));'), 'waterBody hemi uses skyIrr');
assert(!shaderSrc.includes('crownLeaf * 0.28 * back'), 'crown mesh does not add a second RGB SSS lobe');
assert(skySrc.includes('lightColumn(p, ld, i32(2.0 + cq))'), 'panorama bake keeps its tap count');
assert(skySrc.includes('fn sunTLut('), 'cloud sun colour can read the transmittance LUT');
assert(skySrc.slice(skySrc.indexOf('function skyWGSL')).includes('fn transUV(h: f32, c: f32)'), 'render sky carries the transmittance UV');
assert(skySrc.includes('sunTLut(p.y, sy)'), 'panorama clouds use the transmittance LUT');
assert(shaderSrc.includes('sunTLut(pm.y, F.sunTrue.y)'), 'volume clouds use the transmittance LUT');
assert(skySrc.includes('0.08, 3.2'), 'light march length is clamped');
assert(skySrc.includes('let s1 = room * f * f;') && skySrc.includes('ld * mix(s0, s1, lightJit)'), 'column() below mirrors the shader spacing');
const TAP = Number(/var<private> lightJit: f32 = ([\d.]+);/.exec(skySrc)?.[1]);
assert(TAP > 0 && TAP < 1, 'fixed light tap read from the shader');
assert(appSrc.includes('sky.encode(enc, pipes, bgUB, uf[192], uf[193], uf[194], camY)'), 'sky LUTs bake from the true sun');
assert(!appSrc.includes('sky.encode(enc, pipes, bgUB, uf[52], uf[53], uf[54], camY)'), 'sky LUTs do not bake from the lifted shadow key');

function slab(y, y0, y1) {
  if (y <= y0 || y >= y1) return 0;
  const u = (y - y0) / (y1 - y0);
  return Math.sin(Math.PI * u);
}
function roomOf(y, sunY, top) {
  const rise = Math.max(sunY, 0.1);
  const span = Math.max(top, y + 0.05) - y;
  return Math.min(3.2, Math.max(0.08, span / rise));
}
function column(y, sunY, top, taps, jit = TAP) {
  const room = roomOf(y, sunY, top);
  const n = Math.max(2, Math.min(6, taps));
  let sum = 0, s0 = 0;
  for (let k = 1; k <= n; k++) {
    const s1 = room * (k / n) ** 2;
    sum += slab(y + sunY * (s0 + (s1 - s0) * jit), 1, top) * (s1 - s0);
    s0 = s1;
  }
  return sum;
}
function columnJittered(y, sunY, top, taps) {
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += column(y, sunY, top, taps, (i + 0.5) / 64);
  return sum / 64;
}
function fine(y, sunY, top) {
  const room = roomOf(y, sunY, top);
  const n = 200;
  const sl = room / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += slab(y + sunY * (i + 0.5) * sl, 1, top) * sl;
  return sum;
}
function oldMarch(y, sunY, top) {
  let sl = 0.055, ll = 0, sum = 0;
  for (let k = 0; k < 4; k++) {
    sum += slab(y + sunY * (ll + sl * 0.5), 1, top) * sl;
    ll += sl;
    sl *= 1.85;
  }
  return sum;
}

const TOP = 1.8;
let worst = 0, worstJit = 0;
for (const sunY of [0.85, 0.507, 0.22]) {
  for (const y of [1.15, 1.4, 1.65]) {
    const a = column(y, sunY, TOP, 4);
    const b = fine(y, sunY, TOP);
    const e = Math.abs(a - b) / Math.max(b, 1e-4);
    worst = Math.max(worst, e);
    worstJit = Math.max(worstJit, Math.abs(columnJittered(y, sunY, TOP, 4) - b) / Math.max(b, 1e-4));
  }
}
assert(worst < 0.03, `4-tap slant column within 3% of 200-step (worst ${(100 * worst).toFixed(2)}%)`);
assert(worstJit < 0.03, `jittered 4-tap column averages within 3% (worst ${(100 * worstJit).toFixed(2)}%)`);

{
  const y = 1.15, sunY = 0.22;
  const phys = fine(y, sunY, TOP);
  const old = oldMarch(y, sunY, TOP);
  const neu = column(y, sunY, TOP, 4);
  assert(old / phys < 0.4, `old low-sun base kept ${(100 * old / phys).toFixed(0)}% of the column`);
  assert(Math.abs(neu - phys) / phys < 0.05, `new low-sun base is within 5% (got ${(100 * neu / phys).toFixed(1)}%)`);
  ok(`low sun base column ${(100 * old / phys).toFixed(0)}% → ${(100 * neu / phys).toFixed(0)}% of the integral`);
}
{
  const y = 1.4, sunY = 0.507;
  const old = oldMarch(y, sunY, TOP);
  const neu = column(y, sunY, TOP, 4);
  const d = Math.abs(neu - old) / old;
  assert(d < 0.03, `framed mid-cloud column moves ${(100 * d).toFixed(2)}% (< 3%)`);
}
{
  // Two taps still integrate a high sun; the caller may ask for only two.
  const e = Math.abs(column(1.4, 0.85, TOP, 2) - fine(1.4, 0.85, TOP, 2)) / fine(1.4, 0.85, TOP);
  assert(e < 0.05, `2 taps at a high sun stay within 5% (${(100 * e).toFixed(2)}%)`);
}

if (failed) {
  console.error(`${failed} sky-check assertion(s) failed`);
  process.exit(1);
}
console.log('sky-check passed — Rayleigh transmittance and cloud light column');
