#!/usr/bin/env node
/**
 * Permanent rocky seafloor coverage gate (Phase 1 geological foundation).
 *
 * Asserts continuous irregular submerged heightfield relief, shared rock twin,
 * rim continuity, densified abyss skirt, and no flat coarse LOD. CPU only —
 * not a picture, not Mac / discrete-GPU sign-off. Does not certify worldwide
 * permanent acceptance.
 *
 * Usage: node source/seafloor-coverage-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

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

const islandSrc = read('source/island.js');
const shaderSrc = read('source/shaders.js');
const appSrc = read('source/app.js');
const streamSrc = read('source/stream.js');
const healthSrc = read('source/health-gate.mjs');

assert(/function seaFloorRock\s*\(/.test(islandSrc), 'island.js defines seaFloorRock');
assert(/seaFloorRock\s*\(/.test(islandSrc.replace(/function seaFloorRock[\s\S]*?^}/m, '')), 'coastHeight applies seaFloorRock to the bed');
assert(/fn seaFloorRockProc/.test(shaderSrc) && /seaFloorRockProc\(xz\)/.test(shaderSrc), 'shaders.js seaBedProc adds seaFloorRockProc');
assert(/function seaFloorRockProcCPU/.test(appSrc), 'app.js defines seaFloorRockProcCPU');
assert(/typeof seaFloorRock === 'function'/.test(appSrc), 'CPU proc delegates to shared seaFloorRock when present');
assert(!/flat deep plain/.test(islandSrc), 'no "flat deep plain" unfinished-floor language left in island.js');
assert(/seafloor-coverage-check\.mjs/.test(healthSrc), 'health-gate wires seafloor-coverage-check');
assert(/\(maxY - minY\) < 0\.22/.test(streamSrc) && /\(maxY - minY\) < 0\.55/.test(streamSrc),
  'stream coarse LOD thresholds require near-planar beds only');
assert(/annulusMesh\(\s*160\s*,\s*84\s*,/.test(appSrc), 'abyss skirt densified to 160×84 (Phase 3 rocky silhouette LOD)');
assert(/fieldLike/.test(appSrc) && /fieldLike/.test(shaderSrc) && /smoothstep\(560\.0, 1100\.0, r\)/.test(shaderSrc),
  'rim field-like continuation wired in CPU + WGSL seaBedProc');

const island = new Function(`${islandSrc}\nreturn { coastHeight, seaFloorRock, islandSdf };`)();

// Eval app helpers with shared seaFloorRock in scope (production pack order).
const appCtx = { Math, console, seaFloorRock: island.seaFloorRock };
vm.createContext(appCtx);
const start = appSrc.indexOf('function hash21xz');
const end = appSrc.indexOf('// Annulus from r0..r1');
assert(start >= 0 && end > start, 'app.js sea-bed helper block located');
vm.runInContext(
  `${appSrc.slice(start, end)}\nthis.__seaBedProcCPU = seaBedProcCPU;\nthis.__seaFloorRockProcCPU = seaFloorRockProcCPU;`,
  appCtx,
);
const seaBedProcCPU = appCtx.__seaBedProcCPU;
const seaFloorRockProcCPU = appCtx.__seaFloorRockProcCPU;
assert(typeof seaBedProcCPU === 'function' && typeof seaFloorRockProcCPU === 'function', 'CPU far-bed rock helpers evaluate');

function localRange(fn, x, z, half = 8, step = 4) {
  let mn = Infinity, mx = -Infinity;
  for (let dz = -half; dz <= half; dz += step) {
    for (let dx = -half; dx <= half; dx += step) {
      const y = fn(x + dx, z + dz);
      if (y < mn) mn = y;
      if (y > mx) mx = y;
    }
  }
  return mx - mn;
}

const SAMPLES = [
  { name: 'shallow-west', x: -250, z: 30, minRange: 0.85, maxH: -0.2 },
  { name: 'shallow-north', x: 40, z: 200, minRange: 0.85, maxH: -0.2 },
  { name: 'reef-shelf', x: 210, z: -40, minRange: 1.1, maxH: -0.2 },
  { name: 'mid-east', x: 260, z: 20, minRange: 1.4, maxH: -1 },
  { name: 'mid-south', x: 100, z: -220, minRange: 1.2, maxH: -1 },
  { name: 'deep-basin', x: 320, z: -200, minRange: 1.6, maxH: -8 },
  { name: 'deep-trench', x: 300, z: -50, minRange: 1.6, maxH: -8 },
  { name: 'open-NE', x: 420, z: 180, minRange: 1.20, maxH: -5 },
  { name: 'open-SW', x: -380, z: -220, minRange: 1.20, maxH: -5 },
  { name: 'open-SE', x: 450, z: -150, minRange: 1.20, maxH: -8 },
  { name: 'distant-S', x: 0, z: -480, minRange: 1.20, maxH: -8 },
  { name: 'distant-E', x: 500, z: 50, minRange: 1.20, maxH: -8 },
  { name: 'wreck-scour', x: 336, z: -150, minRange: 1.20, maxH: -8 },
  { name: 'open-far-SW', x: -240, z: -480, minRange: 1.20, maxH: -8 },
  { name: 'inv-400-50', x: 400, z: 50, minRange: 1.20, maxH: -5, pre: 0.603 },
  { name: 'inv-150-150', x: 150, z: 150, minRange: 1.20, maxH: -1, pre: 0.462 },
  { name: 'inv-450--150', x: 450, z: -150, minRange: 1.20, maxH: -8, pre: 1.018 },
  { name: 'inv-0--400', x: 0, z: -400, minRange: 1.20, maxH: -8, pre: 1.167 },
  // Documented lagoon sand: softer than open rock, but not a plane; context asserted below.
  { name: 'lagoon-sand', x: 120, z: 10, minRange: 0.55, maxH: -0.4, lagoon: true },
];

let flatHits = 0;
let dryHits = 0;
for (const s of SAMPLES) {
  const h = island.coastHeight(s.x, s.z);
  const range = localRange(island.coastHeight, s.x, s.z, 8, 4);
  if (!(h < s.maxH)) {
    dryHits++;
    fail(`${s.name}: expected submerged (h=${h.toFixed(3)} maxH=${s.maxH})`);
    continue;
  }
  if (range + 1e-6 < s.minRange) {
    flatHits++;
    fail(`${s.name}: flat/featureless window range ${range.toFixed(3)} m < ${s.minRange} m at (${s.x},${s.z}) h=${h.toFixed(3)}`);
  } else {
    ok(`${s.name}: rocky relief range ${range.toFixed(3)} m (h=${h.toFixed(3)})`);
  }
}
assert(flatHits === 0 && dryHits === 0, `all ${SAMPLES.length} coverage samples keep submerged rocky relief`);

// Lagoon sand must sit in rocky context (surrounding 40 m ring still irregular).
{
  const cx = 120, cz = 10;
  let ringMin = Infinity;
  for (const ang of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const x = cx + Math.cos(ang * Math.PI / 4) * 40;
    const z = cz + Math.sin(ang * Math.PI / 4) * 40;
    const h = island.coastHeight(x, z);
    if (h >= -0.15) continue;
    ringMin = Math.min(ringMin, localRange(island.coastHeight, x, z, 8, 4));
  }
  assert(ringMin > 0.85, `lagoon sand has rocky surrounding context (min ring range ${ringMin === Infinity ? 'n/a' : ringMin.toFixed(3)} m)`);
}

// Primary grid + denser adversarial sweep (CEO/red-team rigor).
// 10 m is a first-class contract (not residual debt) — same needs as 20/40 m.
for (const [label, step] of [['40m', 40], ['20m', 20], ['10m', 10]]) {
  let underwater = 0, tooFlat = 0, worstFlat = null;
  for (let z = -520; z <= 520; z += step) {
    for (let x = -520; x <= 520; x += step) {
      const h = island.coastHeight(x, z);
      if (h >= -0.15) continue;
      underwater++;
      const range = localRange(island.coastHeight, x, z, 8, 4);
      // Phase 3: tighter shallow/structural floors — soft sediment cannot rubber-stamp as rock.
      const need = h < -8 ? 0.90 : h < -3 ? 0.75 : 0.65;
      if (range < need) {
        tooFlat++;
        if (!worstFlat || range < worstFlat.range) worstFlat = { x, z, h, range, need };
      }
    }
  }
  assert(underwater > 200, `${label} grid found underwater samples (${underwater})`);
  assert(tooFlat === 0,
    tooFlat === 0
      ? `${label} grid: 0 flat underwater cells / ${underwater}`
      : `${label} grid: ${tooFlat} flat cells; worst (${worstFlat.x},${worstFlat.z}) range=${worstFlat.range.toFixed(3)} need=${worstFlat.need}`);
}

// Shared rock twin — island seaFloorRock ≡ CPU proc (and WGSL formula locked by source mirror).
{
  let maxD = 0;
  for (let i = 0; i < 64; i++) {
    const x = (i * 97) % 900 - 450;
    const z = (i * 53) % 900 - 450;
    maxD = Math.max(maxD, Math.abs(island.seaFloorRock(x, z) - seaFloorRockProcCPU(x, z)));
  }
  assert(maxD < 1e-9, `seaFloorRock twin lockstep with ProcCPU (max|Δ|=${maxD})`);
  assert(/seaFloorRockProc\(xz\)/.test(shaderSrc) && /n2\(w \* 0\.26/.test(shaderSrc),
    'WGSL seaFloorRockProc keeps matching octave structure');
}

// Rim continuity band: |coastHeight − seaBedProcCPU| across SPAN skirt (stated band).
{
  const SPAN = 560;
  let sum = 0, maxD = 0, n = 0;
  for (let a = 0; a < 24; a++) {
    const th = (a / 24) * Math.PI * 2;
    for (const r of [520, 540, 560, 580]) {
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      // Outside texture, coastHeight still evaluates; compare continuous formulas.
      const d = Math.abs(island.coastHeight(x, z) - seaBedProcCPU(x, z));
      sum += d;
      maxD = Math.max(maxD, d);
      n++;
    }
  }
  const avg = sum / n;
  // Stated band: avg must kill the old ~8 m cliff; max allows SE trench/basin macros
  // that fieldLike radial+rock does not fully reproduce (documented residual, not a plate).
  assert(avg < 3.0, `rim |field−proc| avg ${avg.toFixed(2)} m < 3.0 (SPAN=${SPAN})`);
  // Phase 3: shrink macro residual band (was <9.0 with observed max 8.50).
  assert(maxD < 7.5, `rim |field−proc| max ${maxD.toFixed(2)} m < 7.5 (24-angle gate ring; was ~8.5)`);
  ok(`rim continuity: avg ${avg.toFixed(2)} m max ${maxD.toFixed(2)} m over ${n} samples`);
}

// Dense 144-angle rim — same radii; must clear the same residual band (not gate-ring-only).
{
  let sum = 0, maxD = 0, n = 0, ge75 = 0;
  for (let a = 0; a < 144; a++) {
    const th = (a / 144) * Math.PI * 2;
    for (const r of [520, 540, 560, 580]) {
      const x = Math.cos(th) * r, z = Math.sin(th) * r;
      const d = Math.abs(island.coastHeight(x, z) - seaBedProcCPU(x, z));
      sum += d;
      maxD = Math.max(maxD, d);
      n++;
      if (d >= 7.5) ge75++;
    }
  }
  assert(sum / n < 3.0, `dense rim avg ${ (sum / n).toFixed(2) } m < 3.0`);
  assert(maxD < 7.5, `dense 144-angle rim max ${maxD.toFixed(2)} m < 7.5`);
  assert(ge75 === 0, `dense rim has 0 samples ≥7.5 m (${ge75})`);
  ok(`dense rim: avg ${(sum / n).toFixed(2)} m max ${maxD.toFixed(2)} m over ${n} samples`);
}

// Phase 3: mid-shelf terrace benches — measurable flats + steps (not absolute Y locks).
{
  const zs = -2;
  let flats = 0, steps = 0;
  let prev = null;
  for (let x = 220; x <= 270; x += 2) {
    const h = island.coastHeight(x, zs);
    const h0 = island.coastHeight(x - 3, zs);
    const h1 = island.coastHeight(x + 3, zs);
    const slope = Math.abs(h1 - h0) / 6;
    // Wider depth band — benches blend into ambient wall/slope (not absolute Y locks).
    if (slope < 0.14 && h < -5 && h > -24) flats++;
    if (prev != null && Math.abs(h - prev) > 1.2) steps++;
    prev = h;
  }
  assert(flats >= 4, `shelf terrace flats present along east corridor (${flats} samples)`);
  assert(steps >= 2, `shelf terrace risers present along east corridor (${steps} steps)`);
  ok(`terrace profile: flats=${flats} steps=${steps} (flats+steps, not absolute bench Y)`);
}

// Documented sand classes: lagoon + channel softer than open rock, still non-planar.
{
  const lagR = localRange(island.coastHeight, 120, 10, 8, 4);
  const chanR = localRange(island.coastHeight, 110, 18, 8, 4);
  const openR = localRange(island.coastHeight, 400, 50, 8, 4);
  assert(lagR > 0.55 && lagR < openR * 0.85, `lagoon sand class softer than open rock (${lagR.toFixed(2)} vs ${openR.toFixed(2)})`);
  assert(chanR > 0.45, `sand channel keeps non-planar relief (${chanR.toFixed(2)} m)`);
  ok(`sand classes: lagoon ${lagR.toFixed(2)} channel ${chanR.toFixed(2)} open ${openR.toFixed(2)}`);
}

// Far procedural bed must keep rock.
{
  const farPts = [[700, 0], [900, -200], [0, 800], [-750, 300], [1100, 400], [600, 600]];
  let bad = 0;
  for (const [x, z] of farPts) {
    const rock = Math.abs(seaFloorRockProcCPU(x, z));
    const range = localRange(seaBedProcCPU, x, z, 12, 6);
    if (rock < 0.05 || range < 0.95) {
      bad++;
      fail(`far bed (${x},${z}): rock=${rock.toFixed(3)} range=${range.toFixed(3)}`);
    } else {
      ok(`far bed (${x},${z}): rock geology range ${range.toFixed(3)} m`);
    }
  }
  assert(bad === 0, 'distant seaBedProcCPU keeps rocky geology');
}

{
  let amp = 0;
  for (let i = 0; i < 48; i++) {
    const x = (i * 97) % 900 - 450;
    const z = (i * 53) % 900 - 450;
    amp = Math.max(amp, Math.abs(island.seaFloorRock(x, z)));
  }
  assert(amp > 1.2, `seaFloorRock amplitude reaches ${amp.toFixed(3)} m (>1.2)`);
}

{
  const x = 400, z = 50;
  const rLarge = localRange(island.seaFloorRock, x, z, 48, 16);
  const rFine = localRange(island.seaFloorRock, x, z, 8, 4);
  assert(rLarge > 1.5, `large-scale rock structure ${rLarge.toFixed(3)} m over ~96 m window`);
  assert(rFine > 1.0, `fine-scale rock structure ${rFine.toFixed(3)} m over 16 m window`);
}

{
  let wouldCoarse = 0;
  const sites = [[400, 50], [150, 150], [450, -150], [0, -400], [-240, -480], [420, 180], [300, -50]];
  for (const [x, z] of sites) {
    let mn = Infinity, mx = -Infinity;
    for (let dz = -56; dz <= 56; dz += 14) {
      for (let dx = -56; dx <= 56; dx += 14) {
        const y = island.coastHeight(x + dx, z + dz);
        if (y < mn) mn = y;
        if (y > mx) mx = y;
      }
    }
    const range = mx - mn;
    const deepFlat = (mx < -1.2 && range < 0.22) || (mx < -8.0 && range < 0.55);
    if (deepFlat) {
      wouldCoarse++;
      fail(`LOD: (${x},${z}) would use flat coarse plate (range ${range.toFixed(3)} mx=${mx.toFixed(2)})`);
    } else {
      ok(`LOD: (${x},${z}) keeps fine/rocky mesh eligibility (cell range ${range.toFixed(3)} m)`);
    }
  }
  assert(wouldCoarse === 0, 'rocky open-floor cells never classified as flat coarse LOD');
}

assert(/seaBedProcCPU\(x, z\)/.test(appSrc), 'abyss height path uses rocky seaBedProcCPU');
assert(/fn seaBedAt/.test(shaderSrc), 'WGSL seaBedAt rim path stays wired to rocky seaBedProc');

if (failed) {
  console.error(`seafloor-coverage-check FAIL (${failed})`);
  process.exit(1);
}
console.log('seafloor-coverage-check passed');
