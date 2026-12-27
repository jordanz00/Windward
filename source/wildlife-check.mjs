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
  wwTreePerch, wwBeachFoot, wwTakeoffClear, wwBedClear, wwSchoolBedCy,
  wwBreachPeak, wwBreachBallistic,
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

// 9b. Habitat geometry: crown perch, beach footing, takeoff clear, bed clear.
{
  const p0 = wwTreePerch(10, -4, 2, 12, 0.21, 0.7);
  const p1 = wwTreePerch(10, -4, 2, 12, 0.88, 0.7);
  check('tree perch leaves trunk axis', Math.hypot(p0[0] - 10, p0[2] + 4) > 1.5, `rad=${Math.hypot(p0[0] - 10, p0[2] + 4).toFixed(2)}`);
  check('tree perch stays in crown height', p0[1] > 2 + 12 * 0.4 && p0[1] < 2 + 12 * 1.05, `y=${p0[1].toFixed(2)}`);
  check('tree perch seed varies azimuth', Math.abs(p0[3] - p1[3]) > 0.2, `ang ${p0[3].toFixed(2)} vs ${p1[3].toFixed(2)}`);
  const out = [0, 0, 0, 0, 0];
  wwTreePerch(0, 0, 1, 8, 0.5, 0.5, out);
  check('tree perch writes into out buffer', out[1] > 1 && out[4] > 0);
  check('beach rejects dry high ground', wwBeachFoot(1.4, 0.1, 'beach') === 0);
  check('beach rejects submerged', wwBeachFoot(-0.2, 0.8, 'beach') === 0);
  check('beach prefers damp sand', wwBeachFoot(0.25, 0.6, 'beach') > wwBeachFoot(0.9, 0.05, 'beach'));
  check('shallow prefers nearshore band', wwBeachFoot(0.05, 0.4, 'shallow') > wwBeachFoot(0.7, 0.1, 'shallow'));
  check('takeoff clear scales with tall', wwTakeoffClear(16, 0.5) > wwTakeoffClear(4, 0.5));
  check('bed clear lifts below floor', Math.abs(wwBedClear(-3, -2, 0.5) - (-1.5)) < 1e-9);
  check('bed clear keeps above floor', wwBedClear(-0.5, -2, 0.5) === -0.5);
  check('bed clear treats clear 0 as zero', Math.abs(wwBedClear(-3, -2, 0) - (-2)) < 1e-9);
  // Anemone seat: role 1 must not leave the authored host (Grok RETURN residual).
  const anemoneSeat = -2.0 + 0.15;
  check('school bed skips anemone role', wwSchoolBedCy(anemoneSeat, -2.0, -2.0, 0.03, 0.3, 1, anemoneSeat) === anemoneSeat);
  check('school bed skips goby role', wwSchoolBedCy(-1.5, -1.6, -1.6, 0, 0.7, 3, -1.5) === -1.5);
  // Shallow chromis: plantReef bed≈-0.85, r≈1.15, home Math.min(top+0.45,-0.5).
  // Floor would be above −0.5 — leave the authored underwater seat alone.
  const shallowHome = -0.5;
  const shallowCy = wwSchoolBedCy(shallowHome, -0.85, -0.85, 0.1, 1.15, 0, shallowHome);
  check('school bed keeps shallow chromis under surface', shallowCy === shallowHome && shallowCy <= -0.5, `cy=${shallowCy}`);
  // Upslope lookahead that would push above sea: ignore the floor.
  const upslope = wwSchoolBedCy(-0.5, -0.85, -0.19, 0.1, 1.15, 0, -0.5);
  check('school bed ignores upslope above-sea floor', upslope === -0.5, `cy=${upslope}`);
  // Deep free-swim: lift off the rocky bed when floor still fits under the cap.
  const deep = wwSchoolBedCy(-2.9, -3.0, -3.0, 0.1, 0.9, 0, -0.5);
  check('school bed lifts deep free-swim off rock', deep > -2.9 && deep <= -0.5, `cy=${deep}`);
  // Never ratchet hy: helper returns cy only; call sites must not rewrite hy.
  check('school bed does not imply hy rewrite', wwSchoolBedCy(-0.5, -0.85, -0.85, 0.1, 1.15, 0, -0.5) === -0.5);
  // Cetacean role keeps a near-surface home ceiling (−0.35) without ratcheting hy.
  const cet = wwSchoolBedCy(-1.2, -5.0, -5.0, 0.55, 3.4, 6, -1.35);
  check('school bed cetacean near-surface home', cet <= -0.35 && cet >= -1.35, `cy=${cet}`);
}

// 9b. Breach ballistics — peak height and surface crossings (mean sea y=0; FFT untouched).
{
  check('breach peak 4.9 m/s ~ 1.225 m', Math.abs(wwBreachPeak(4.9, 9.8) - 1.225) < 1e-6);
  check('breach peak zero launch', wwBreachPeak(0, 9.8) === 0);
  const st = { x: 0, y: -0.05, z: 0, vx: 3, vy: 5, vz: 0 };
  let up = false, down = false, maxY = st.y;
  for (let k = 0; k < 120; k++) {
    const hit = wwBreachBallistic(st, 0.016, 9.8);
    if (hit.crossedUp) up = true;
    if (hit.crossedDown) down = true;
    if (st.y > maxY) maxY = st.y;
  }
  check('breach arc leaves water', up === true);
  check('breach arc returns', down === true && st.y < 0);
  check('breach arc peak finite and modest', Number.isFinite(maxY) && maxY > 0.5 && maxY < 2.5, `maxY=${maxY}`);
  check('breach state stays finite', Number.isFinite(st.x) && Number.isFinite(st.vy));
}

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
const fishSrc = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => readFileSync(new URL('./' + file, import.meta.url), 'utf8')).join('\n');
const bugSrc = readFileSync(new URL('./insects.js', import.meta.url), 'utf8');
check('birds call wwSimBand', birdsSrc.includes('wwSimBand('));
check('birds call wwFlockStep', birdsSrc.includes('wwFlockStep('));
check('birds call wwWeatherDrop', birdsSrc.includes('wwWeatherDrop('));
check('birds read envSimHooks', birdsSrc.includes('envSimHooks('));
check('birds use envSimWindAt', birdsSrc.includes('envSimWindAt('));
check('birds call wwTreePerch', birdsSrc.includes('wwTreePerch('));
check('birds call wwBeachFoot', birdsSrc.includes('wwBeachFoot('));
check('birds call wwTakeoffClear', birdsSrc.includes('wwTakeoffClear('));
check('bird species carry sim distances', birdsSrc.includes('simNear: 72') && birdsSrc.includes('simMid: 58'));
check('fish calls wwSimBand', fishSrc.includes('wwSimBand('));
check('fish calls wwSimScale', fishSrc.includes('wwSimScale('));
check('fish calls wwInFrustum', fishSrc.includes('wwInFrustum('));
check('fish calls wwBuildDraws', fishSrc.includes('wwBuildDraws('));
check('fish calls wwWrapAngle', fishSrc.includes('wwWrapAngle('));
check('fish calls wwSchoolBedCy', fishSrc.includes('wwSchoolBedCy('));
check('fish does not ratchet hy via bed clear', !/s\.hy\s*=\s*wwBedClear|s\.hy\s*=\s*wwSchoolBedCy/.test(fishSrc));
check('insects call wwWeatherDrop', bugSrc.includes('wwWeatherDrop('));
const worldGenSrc = ['plant-mesh.js','world-gen.js'].map((file) => readFileSync(new URL('./' + file, import.meta.url), 'utf8')).join('\n');
check('world-gen builds habitat perches', worldGenSrc.includes('function buildHabitatPerches('));
check('world-gen habitat uses wwTreePerch', worldGenSrc.includes('wwTreePerch('));
check('shaders.js not owning habitat wildlife', !['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8')).join('\n').includes('wwTreePerch'));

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
ctx.buildHabitatPerches = function buildHabitatPerches(trees, blooms, rnd) {
  const out = [], roll = rnd || (() => 0.37);
  for (let i = 0; i + 3 < trees.length; i += 4) {
    const p = wwTreePerch(trees[i], trees[i + 1], trees[i + 2], trees[i + 3], roll(), 0.55 + roll() * 0.3);
    out.push(p[0], p[1], p[2], 0, i);
  }
  return out;
};
const life = new ctx.BirdLife(world, { birds: 8 }, beach, trees, []);
check('birdlife builds habitat catalog', life.habitats.length >= 5, `n=${life.habitats.length}`);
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
let finite = true, on = 0, perched = 0, offAxis = 0, beachOk = 0, beachN = 0;
for (const a of life.agents) {
  if (!a.on) continue;
  on++;
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) finite = false;
  // Forest perch: mode 3 + tree index. Beach walker: grounded mode 2 without a flock.
  if (a.mode === 3 && a.st === 3 && a.perch >= 0 && trees.length > a.perch + 1) {
    perched++;
    const tx = trees[a.perch], tz = trees[a.perch + 1];
    if (Math.hypot(a.x - tx, a.z - tz) > 0.8) offAxis++;
  }
  if (a.mode === 2 && !a.fk) {
    beachN++;
    if (wwBeachFoot(ctx.fieldSample(world, a.x, a.z), life.wash(a.x, a.z), 'beach') > 0) beachOk++;
  }
}
const saved = live.potential - live.iters;
check('bird positions stay finite', finite && on > 0, `on=${on}`);
check('forest birds perch off trunk axis', perched === 0 || offAxis >= Math.max(1, (perched * 0.5) | 0), `off=${offAxis}/${perched}`);
check('beach walkers keep wet-sand footing', beachN === 0 || beachOk === beachN, `ok=${beachOk}/${beachN}`);
check('distance LOD skips neighbour work', lod[0] > 0 && lod[1] > 0 && live.potential > 0 && saved > live.potential * 0.5, `saved=${saved} lod=${lod.join('/')} skips=${live.skips} iters=${live.iters} potential=${live.potential}`);
console.log(`counts bands synthetic 9/9/6; bird-frames full=${lod[0]} centre=${lod[1]} carry=${lod[2]}; pair-iters=${live.iters} potential=${live.potential} saved=${saved}; rain-drop coast=${coastDrop.toFixed(2)} sea=${seaDrop.toFixed(2)}; perch off-axis ${offAxis}/${perched}; beach ${beachOk}/${beachN}`);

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
