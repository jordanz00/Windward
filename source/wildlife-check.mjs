#!/usr/bin/env node
// Node unit checks for shared procedural wildlife helpers (no GPU required).
// Run: node source/wildlife-check.mjs
import { readFileSync } from 'fs';
import vm from 'vm';

const ctx = { Math, Number, Array, Int32Array, Float32Array, console };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./wildlife-core.js', import.meta.url), 'utf8'), ctx);

let failed = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log('ok  ' + name);
  } else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

const {
  wwWrapAngle, wwSteer3D, wwInFrustum, wwBuildDraws, wwRegisterSpecies,
  wwSimBand, wwSimScale, wwFlockStep, wwFlockStats, wwWeatherDrop,
} = ctx;

// 1. Angle wrapping
check('wrap 0', Math.abs(wwWrapAngle(0)) < 1e-12);
check('wrap +3*PI -> ~PI or -PI', Math.abs(Math.abs(wwWrapAngle(3 * Math.PI)) - Math.PI) < 1e-6);
check('wrap +2.5*PI -> +0.5*PI', Math.abs(wwWrapAngle(2.5 * Math.PI) - Math.PI * 0.5) < 1e-6);
check('wrap -2.5*PI -> -0.5*PI', Math.abs(wwWrapAngle(-2.5 * Math.PI) + Math.PI * 0.5) < 1e-6);
check('wrap NaN -> 0 (no hang)', wwWrapAngle(NaN) === 0);
check('wrap Infinity -> 0 (no hang)', wwWrapAngle(Infinity) === 0);

// 2. 3D steering convergence & finite banking
const opt = {
  slowDist: 0.8, slowSlope: 3.2, fastSlope: 5.5,
  dragNearDist: 0.35, dragNear: 3.5, dragFar: 0.8,
  minHoriz: 0.12, yawRate: 8, rollKeep: 0.85, rollGain: 1.2, rollMax: 0.65,
  pitchBias: 0.45, pitchGain: 0.55,
};
const agent = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0 };
let d0 = wwSteer3D(agent, 10, 2, 5, 6, 12, 0.05, opt);
let dLast = d0;
for (let i = 0; i < 60; i++) dLast = wwSteer3D(agent, 10, 2, 5, 6, 12, 0.05, opt);
check('steer moves toward target', dLast < d0 * 0.2, `d0=${d0.toFixed(2)} dLast=${dLast.toFixed(2)}`);
check('steer roll clamped', Math.abs(agent.roll) <= opt.rollMax + 1e-9);
check('steer state finite', Number.isFinite(agent.x) && Number.isFinite(agent.yaw) && Number.isFinite(agent.pitch));

// 3. Frustum culling (identity clip matrix: x,y in [-1,1], w=1)
const idVP = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);
check('frustum inside origin', wwInFrustum(idVP, 0, 0, 0, 0.1, 0.1) === true);
check('frustum outside x', wwInFrustum(idVP, 1.5, 0, 0, 0.1, 0.1) === false);
check('frustum edge margin includes', wwInFrustum(idVP, 1.05, 0, 0, 0.1, 0.1) === true);
const behindVP = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, -1,
  0, 0, 0, 0,
]);
check('frustum behind camera rejected', wwInFrustum(behindVP, 0, 0, 2, 0.2, 0.1) === false);

// 4. Instanced draw bucket builder
const counts = new Int32Array([0, 3, 0, 2]);
const starts = new Int32Array(4);
const ranges = [
  { first: 0, count: 12, base: 0 },
  { first: 12, count: 24, base: 10 },
  { first: 36, count: 18, base: 20 },
  { first: 54, count: 30, base: 30 },
];
const draws = [];
wwBuildDraws(counts, starts, ranges, draws, 4);
check('draws total end', draws.end === 5);
check('draws tuple count', draws.length === 10);
check('draws first tuple', draws[0] === 12 && draws[1] === 24 && draws[2] === 10 && draws[3] === 0 && draws[4] === 3);
check('draws second tuple', draws[5] === 54 && draws[6] === 30 && draws[7] === 30 && draws[8] === 3 && draws[9] === 2);
check('starts prefix sums', starts[0] === 0 && starts[1] === 0 && starts[2] === 3 && starts[3] === 3);

// 5. Species registration
const cat = [{ id: 'a' }];
const added = wwRegisterSpecies(cat, [{ id: 'b' }, null, { id: 'c' }]);
check('register species valid count', added === 2 && cat.length === 3 && cat[2].id === 'c');
check('register species ignores non-array', wwRegisterSpecies(cat, null) === 0);

// 6. Distance bands match the fish-school ternary, including the non-finite fall-through.
function oldBand(dc, near, mid) {
  return dc < near ? 0 : dc < mid ? 1 : 2;
}
const bandSamples = [0, 23.999, 24, 51.999, 52, 80, -1, NaN, Infinity, -Infinity];
let bandMiss = 0;
for (const dc of bandSamples) if (wwSimBand(dc, 24, 52) !== oldBand(dc, 24, 52)) bandMiss++;
for (let i = 0; i < 200; i++) {
  const dc = (i - 20) * 0.7, near = 10 + (i % 5), mid = near + 3 + (i % 7);
  if (wwSimBand(dc, near, mid) !== oldBand(dc, near, mid)) bandMiss++;
}
check('sim band matches fish ternary', bandMiss === 0, `mismatches=${bandMiss}`);

// 7. Stride schedule: band 1 steps on (frame + id) % 3 === 0 at 3× dt. Count the steps.
let scaleMiss = 0, band1Steps = 0, band1Skips = 0;
for (let frame = 0; frame < 30; frame++) {
  for (let id = 0; id < 12; id++) {
    for (let level = 0; level < 3; level++) {
      const got = wwSimScale(frame, id, level);
      const want = level <= 0 ? 1 : level >= 2 ? 0 : ((frame + id) % 3 === 0 ? 3 : 0);
      if (got !== want) scaleMiss++;
      if (level === 1) { if (got === 3) band1Steps++; else band1Skips++; }
    }
  }
}
check('sim scale matches fish stride', scaleMiss === 0, `mismatches=${scaleMiss}`);
check('band-1 steps one frame in three', band1Steps === 120 && band1Skips === 240, `steps=${band1Steps} skips=${band1Skips}`);

// 8. Flock kernel matches the previous bird loop on one step, then the distance policy.
function oldFlock(a, mates, lo, hi, group, dt, B) {
  let sx = 0, sy = 0, sz = 0, ax = 0, az = 0, cx = 0, cy = 0, cz = 0, n = 0;
  for (let i = lo; i < hi; i++) {
    const o = mates[i];
    if (!o.on || o.fk !== group || o === a) continue;
    const dx = a.x - o.x, dy = a.y - o.y, dz = a.z - o.z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < B.sep * B.sep && d2 > 1e-6) {
      const d = Math.sqrt(d2), k = (1 - d / B.sep) / d;
      sx += dx * k; sy += dy * k; sz += dz * k;
    }
    ax += o.vx; az += o.vz; cx += o.x; cy += o.y; cz += o.z; n++;
  }
  if (n) {
    ax /= n; az /= n; cx /= n; cy /= n; cz /= n;
    a.vx += (ax - a.vx) * B.ali * dt * 2;
    a.vz += (az - a.vz) * B.ali * dt * 2;
    a.vx += (cx - a.x) * B.coh * dt * 0.35;
    a.vy += (cy - a.y) * B.coh * dt * 0.25;
    a.vz += (cz - a.z) * B.coh * dt * 0.35;
  }
  a.vx += sx * 8 * dt; a.vy += sy * 5 * dt; a.vz += sz * 8 * dt;
  a.vx += (group.cx - a.x) * 0.15 * dt; a.vz += (group.cz - a.z) * 0.15 * dt;
  a.vy += (group.cy - a.y) * 0.2 * dt;
  return n;
}
const flockOpt = { sep: 2.2, ali: 0.95, coh: 0.9, sepGain: 8, sepUp: 5, centerH: 0.15, centerV: 0.2, skipNeighbors: false };
const group = { cx: 4, cy: 12, cz: -3, fk: null };
const mates = [];
for (let i = 0; i < 6; i++) {
  mates.push({
    on: true, fk: group, x: i * 0.8, y: 11 + (i % 3) * 0.2, z: -3 + (i - 2) * 0.4,
    vx: 1 + i * 0.1, vy: 0.05 * i, vz: -0.4,
  });
}
const left = { ...mates[2] }, right = { ...mates[2] };
const nOld = oldFlock(left, mates, 0, mates.length, group, 0.05, flockOpt);
const nNew = wwFlockStep(right, mates, 0, mates.length, group, 0.05, flockOpt);
const flockDelta = Math.abs(left.vx - right.vx) + Math.abs(left.vy - right.vy) + Math.abs(left.vz - right.vz);
check('flock step matches previous bird loop', nOld === nNew && flockDelta < 1e-9, `n ${nOld}/${nNew} d=${flockDelta}`);

// 24 birds at 8 m spacing. simNear 72, simMid 140 → 9 full, 9 centre-only, 6 carried.
wwFlockStats(true);
const census = [0, 0, 0];
const near = 72, mid = 140, nBird = 24;
for (let i = 0; i < nBird; i++) {
  const band = wwSimBand(i * 8, near, mid);
  census[band]++;
  if (band === 2) continue;
  const a = { on: true, fk: group, x: i * 8, y: 20, z: 0, vx: 1, vy: 0, vz: 0 };
  flockOpt.skipNeighbors = band >= 1;
  wwFlockStep(a, new Array(nBird).fill(a), 0, nBird, group, 0.016, flockOpt);
}
const flockStats = wwFlockStats(false);
check('species band census 9/9/6', census[0] === 9 && census[1] === 9 && census[2] === 6, census.join('/'));
check('neighbour scans only inside simNear', flockStats.iters === 9 * nBird && flockStats.skips === 9, `iters=${flockStats.iters} skips=${flockStats.skips}`);
const fullCost = nBird * nBird;
check('scan work is 216 of 576', flockStats.iters === 216 && fullCost === 576, `iters=${flockStats.iters}`);

// 9. Weather shelter. Dry gust stays on the birds' existing clamp; rain is the new term.
check('dry air does not shelter', wwWeatherDrop(0, 0, 'air') === 0);
check('drizzle is below the perch threshold', wwWeatherDrop(0.3, 0, 'air') === 0);
check('shower shelters flyers', wwWeatherDrop(1, 0, 'air') === 1);
check('sea ignores gust', wwWeatherDrop(0, 20, 'sea') === 0);
check('sea eases only in heavy rain', Math.abs(wwWeatherDrop(1, 20, 'sea') - 0.135) < 1e-9);
check('gust above 8 shelters non-sea', wwWeatherDrop(0, 15, 'coast') === 1);

// 10. Fish cull and draw packing stay equivalent to the inlined loops.
function oldFishFrustum(vp, x, y, z, L) {
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cv = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  return !(cw < -L || Math.abs(cx) > cw + L * 2 || Math.abs(cv) > cw + L * 2);
}
const frustumVP = new Float32Array([
  1.2, 0, 0, 0,
  0, 1.5, 0, 0,
  0, 0, 1, -1,
  0, 0, 0.2, 0,
]);
let frustumMiss = 0, frustumN = 0;
for (let i = 0; i < 400; i++) {
  const x = (i % 20) - 10, y = ((i * 3) % 16) - 8, z = ((i * 7) % 24) - 6, L = 0.05 + (i % 9) * 0.2;
  frustumN++;
  if (oldFishFrustum(frustumVP, x, y, z, L) !== wwInFrustum(frustumVP, x, y, z, L * 2, L)) frustumMiss++;
}
check('fish frustum matches wwInFrustum', frustumMiss === 0, `${frustumMiss}/${frustumN}`);

function oldDraws(counts, starts, ranges) {
  const draws = [];
  let run = 0;
  for (let k = 0; k < counts.length; k++) {
    starts[k] = run;
    if (counts[k]) { const g = ranges[k]; draws.push(g.first, g.count, g.base, run, counts[k]); }
    run += counts[k];
  }
  draws.end = run;
  return draws;
}
let drawMiss = 0;
for (let trial = 0; trial < 30; trial++) {
  const n = 4 + (trial % 6);
  const counts = new Int32Array(n);
  for (let k = 0; k < n; k++) counts[k] = (trial + k * 3) % 5 === 0 ? 0 : (trial + k) % 4;
  const ranges = [];
  for (let k = 0; k < n; k++) ranges.push({ first: k * 10, count: 6 + k, base: k });
  const a = oldDraws(counts, new Int32Array(n), ranges);
  const b = wwBuildDraws(counts, new Int32Array(n), ranges, [], n);
  if (a.end !== b.end || a.length !== b.length) drawMiss++;
  else for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) drawMiss++;
}
check('fish draw buckets match wwBuildDraws', drawMiss === 0, `mismatches=${drawMiss}`);

// 11. Adoption: birds, insects, and fish call the shared helpers.
const birdsSrc = readFileSync(new URL('./birds.js', import.meta.url), 'utf8');
const fishSrc = readFileSync(new URL('./fish.js', import.meta.url), 'utf8');
const bugSrc = readFileSync(new URL('./insects.js', import.meta.url), 'utf8');
check('birds call wwSimBand', birdsSrc.includes('wwSimBand('));
check('birds call wwFlockStep', birdsSrc.includes('wwFlockStep('));
check('birds call wwWeatherDrop', birdsSrc.includes('wwWeatherDrop('));
check('birds read envSimHooks', birdsSrc.includes('envSimHooks('));
check('birds use envSimWindAt', birdsSrc.includes('envSimWindAt('));
check('bird species carry sim distances', birdsSrc.includes('simNear: 72') && birdsSrc.includes('simMid: 58'));
check('fish calls wwSimBand', fishSrc.includes('wwSimBand('));
check('fish calls wwSimScale', fishSrc.includes('wwSimScale('));
check('fish calls wwInFrustum', fishSrc.includes('wwInFrustum('));
check('fish calls wwBuildDraws', fishSrc.includes('wwBuildDraws('));
check('fish calls wwWrapAngle', fishSrc.includes('wwWrapAngle('));
check('insects call wwWeatherDrop', bugSrc.includes('wwWeatherDrop('));

// 12. BirdLife: rain lowers coastal flocks more than frigates, and distance LOD skips scans.
ctx.globalThis = ctx;
ctx.mulberry32 = function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};
ctx.smooth01 = function smooth01(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
ctx.fieldSample = function fieldSample() { return 0.4; };
ctx.envCrownShift = function envCrownShift() { return [0, 0, 0]; };
ctx.env = { sun: [0, 0.6, 0], hour: 15, v: [0.08, 0, 0, 0.25, 4.5], speed: 4.5, wx0: 1, wz0: 0, cover: 0.1 };
ctx.envWindAt = function envWindAt() { return ctx.env.speed; };
ctx.envSimWindAt = function envSimWindAt(x, z) { return ctx.envWindAt(x, z); };
ctx.envSimHooks = function envSimHooks() {
  const e = ctx.env;
  return {
    hour: e.hour, rain: e.v[1], speed: e.speed, windX: e.wx0, windZ: e.wz0, cover: e.cover || 0,
    sunY: e.sun ? e.sun[1] : 0, humid: e.humid || 0
  };
};
vm.runInContext(readFileSync(new URL('./birds.js', import.meta.url), 'utf8'), ctx);

function meanCy(life, hab) {
  let s = 0, n = 0;
  for (const f of life.flocks) if (f.hab === hab) { s += f.cy; n++; }
  return n ? s / n : NaN;
}
const world = { org: -560, span: 560, res: 2, data: new Float32Array(16) };
const beach = { x: 20, z: -10 };
// x, z, base, height. Forest birds perch on these the way they do once the island is planted.
const trees = [];
for (let i = 0; i < 8; i++) trees.push(-12 + i * 4, 6 + (i % 3), 1.2, 9);
ctx.env.v[1] = 0;
const dryLife = new ctx.BirdLife(world, { birds: 8 }, beach, trees, []);
dryLife.update(0.016, 10, 0, 8, 0);
ctx.env.v[1] = 1;
const wetLife = new ctx.BirdLife(world, { birds: 8 }, beach, trees, []);
wetLife.update(0.016, 10, 0, 8, 0);
const dryCoast = meanCy(dryLife, 'coast'), wetCoast = meanCy(wetLife, 'coast');
const drySea = meanCy(dryLife, 'sea'), wetSea = meanCy(wetLife, 'sea');
const coastDrop = dryCoast - wetCoast, seaDrop = drySea - wetSea;
check('rain lowers coastal flocks', coastDrop > 1, `dry=${dryCoast.toFixed(2)} wet=${wetCoast.toFixed(2)}`);
check('frigates drop less than coastal flocks', seaDrop >= 0 && seaDrop < coastDrop, `sea=${seaDrop.toFixed(2)} coast=${coastDrop.toFixed(2)}`);

ctx.env.v[1] = 0;
ctx.env.speed = 4.5;
const life = new ctx.BirdLife(world, { birds: 8 }, beach, trees, []);
wwFlockStats(true);
const lod = [0, 0, 0];
// Far camera first, so ground birds newHome instead of walking from the origin.
// Then a camera among the flocks, where simNear / simMid / carry all occur.
for (let frame = 0; frame < 160; frame++) life.update(0.016, frame * 0.016, 200, 15, 40);
wwFlockStats(true);
for (let frame = 0; frame < 180; frame++) {
  life.update(0.016, 1 + frame * 0.016, 30, 12, 10);
  lod[0] += life.lod[0]; lod[1] += life.lod[1]; lod[2] += life.lod[2];
}
const live = wwFlockStats(false);
let finite = true, on = 0;
for (const a of life.agents) {
  if (!a.on) continue;
  on++;
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) finite = false;
}
const saved = live.potential - live.iters;
check('bird positions stay finite', finite && on > 0, `on=${on}`);
check('distance LOD skips neighbour work', lod[0] > 0 && lod[1] > 0 && live.potential > 0 && saved > live.potential * 0.5, `saved=${saved} lod=${lod.join('/')} skips=${live.skips} iters=${live.iters} potential=${live.potential}`);
console.log(`counts bands synthetic 9/9/6; bird-frames full=${lod[0]} centre=${lod[1]} carry=${lod[2]}; pair-iters=${live.iters} potential=${live.potential} saved=${saved}; rain-drop coast=${coastDrop.toFixed(2)} sea=${seaDrop.toFixed(2)}`);

// The mixed-distance run above left frigates inside simMid, so it never took the carry path.
const carrier = new ctx.BirdLife(world, { birds: 8 }, beach, trees, []);
let frig = null;
for (const a of carrier.agents) if (a.sp === 0) { frig = a; break; }
frig.on = true; frig.x = 0; frig.y = 60; frig.z = 0; frig.hx = 0; frig.hz = 0;
const x0 = frig.x;
carrier.update(0.016, 4, 160, 40, 0);
check('frigate past simMid is carried', carrier.lod[2] > 0 && frig.on, `carry=${carrier.lod[2]} on=${frig.on}`);
check('carried frigate stays finite and moves with the flock', Number.isFinite(frig.x) && Number.isFinite(frig.y) && Number.isFinite(frig.z) && frig.x !== x0, `x ${x0} -> ${frig.x}`);

if (failed) {
  console.error(`wildlife-check: ${failed} failed`);
  process.exit(1);
}
console.log('wildlife-check passed');
