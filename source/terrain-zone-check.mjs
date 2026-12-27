#!/usr/bin/env node
/**
 * Stage 7 terrain morphology and forest zoning.
 *
 * CPU only. Locks open-sea and waterline heights, checks that dry-beach detail
 * is not the old east-west sine, and checks that pandanus and frangipani stay
 * on the coast. SwiftShader is not involved. Not a picture and not a GPU timing.
 *
 * Usage: node source/terrain-zone-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const islandSrc = read('source/island.js');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const worldSrc = ['plant-mesh.js','world-gen.js'].map((file) => read('source/' + file)).join('\n');
const buildSrc = read('source/build.mjs');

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

function extractFn(src, name) {
  const start = src.indexOf('function ' + name);
  if (start < 0) throw new Error('missing function ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let k = brace; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, k + 1);
    }
  }
  throw new Error('unclosed function ' + name);
}

const island = new Function(`${islandSrc}\nreturn { coastHeight, beachDetail, islandSdf, vnoise, fbm };`)();
const zoneStart = appSrc.indexOf('// ZONE-TREE-BEGIN');
const zoneEnd = appSrc.indexOf('// ZONE-TREE-END');
if (zoneStart < 0 || zoneEnd < zoneStart) throw new Error('zone tree block missing');
const zone = new Function(`${appSrc.slice(zoneStart, zoneEnd)}\nreturn { zoneTreeForms, pickZonedTree, nearestTreeForm, hash01, localFormFrac, treeAgeOf, deadwoodChance, nearbySeedUsed };`)();
const forest = new Function(`${extractFn(worldSrc, 'forestNoise')}\n${extractFn(worldSrc, 'forestMask')}\n${extractFn(worldSrc, 'smooth01')}\nreturn { forestMask, smooth01 };`)();

const H = island.coastHeight;

// coastHeight locks — dry high-ground frozen; submerged + wet-strand refreshed for
// dynamic rocky seafloor + organic sand provinces (full-world 5 m + far-annulus contract).
const LOCKS = [
  [400, 0, -2.7437241076e+1],
  [450, -100, -3.3166471005e+1],
  [500, 200, -3.4850837693e+1],
  [-400, 300, -3.0883415291e+1],
  [0, -450, -2.6952081597e+1],
  [336, -150, -1.8764525862e+1],
  [232, -45, -8.4872113878e+0],
  [310, -190, -1.5002418414e+1],
  [240, 10, -1.2616033612e+1],
  [196, 2, -1.4205765445e+0],
  [-200, 0, -1.4655121065e+0],
  [120, 0, -3.5054086900e+0],
  [80, 40, -3.1253071480e-1],
  [220, -80, -7.0509358889e+0],
  [0, 0, 3.8310582858e+1],
  [-40, 10, 4.0097020483e+1],
  [-20, 80, 2.6766127485e+1],
  [10, -20, 3.1871509350e+1],
  [-150, 6, 1.0463152673e+1],
  [-90, 8, 2.5263414418e+1],
  [-150, -60, -5.1612501395e-2],
  [-162, -48, 7.1598528593e-2],
  [-184, -28, -4.4884982346e-1],
  [-188, -20, -2.2695965345e-1],
];

// East beach run, z = -68, the old sine's 29 m lag. Heights from 0fe3aa4.
const BEACH = [
  [76, -68, 1.641891929170e+0],
  [80, -68, 1.363171305978e+0],
  [84, -68, 1.159106621352e+0],
  [88, -68, 9.965909887568e-1],
  [92, -68, 9.007090331945e-1],
  [96, -68, 9.094851395722e-1],
  [100, -68, 1.023297856517e+0],
  [104, -68, 1.189227998818e+0],
  [108, -68, 1.329006907788e+0],
  [112, -68, 1.383591186472e+0],
  [116, -68, 1.381212222646e+0],
  [120, -68, 1.347300553832e+0],
  [124, -68, 1.308464412919e+0],
  [128, -68, 1.298042618161e+0],
  [132, -68, 1.303272538394e+0],
  [136, -68, 1.298038835938e+0],
  [140, -68, 1.277342197824e+0],
  [144, -68, 1.202213840439e+0],
  [148, -68, 1.042843298795e+0],
  [152, -68, 7.906151495153e-1],
  [156, -68, 4.344602097289e-1],
];

function acf(arr, lag) {
  const n = arr.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += arr[i];
  mean /= n;
  let v0 = 0;
  let vl = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const d = arr[i] - mean;
    v0 += d * d;
    if (i + lag < n) {
      vl += d * (arr[i + lag] - mean);
      c++;
    }
  }
  return c && v0 ? (vl / c) / (v0 / n) : 0;
}

function legacyDune(x, z) {
  return Math.sin(x * 0.22 + island.fbm(z * 0.05, x * 0.02) * 4) * 0.06;
}

{
  let maxDiff = 0;
  for (const [x, z, h0] of LOCKS) {
    maxDiff = Math.max(maxDiff, Math.abs(H(x, z) - h0));
  }
  assert(maxDiff < 1e-4, `open sea, wreck hollows, high ground, and wet strand unchanged (max abs ${maxDiff.toExponential(2)})`);
}

{
  const xs = [];
  for (let x = 76; x <= 156; x++) xs.push(x);
  const detail = xs.map((x) => island.beachDetail(x, -68, 1, island.islandSdf(x, -68)));
  const legacy = xs.map((x) => legacyDune(x, -68));
  const newAcf = acf(detail, 29);
  const oldAcf = acf(legacy, 29);
  let maxAbs = 0;
  for (const d of detail) maxAbs = Math.max(maxAbs, Math.abs(d));
  assert(oldAcf > 0.75, `legacy beach sine repeats at 29 m (acf ${oldAcf.toFixed(3)})`);
  assert(newAcf < oldAcf - 0.25, `shore-following beach detail is less periodic at 29 m (acf ${newAcf.toFixed(3)} vs ${oldAcf.toFixed(3)})`);
  assert(maxAbs <= 0.0601, `beach detail stays within ±6 cm (max ${maxAbs.toFixed(4)})`);
  assert(island.beachDetail(0, 0, 0.1, island.islandSdf(0, 0)) === 0, 'detail is zero on the wet strand');
  assert(island.beachDetail(0, 0, 4, island.islandSdf(0, 0)) === 0, 'detail is zero above the backshore');
  let rms = 0;
  let peak = 0;
  for (const [x, z, h0] of BEACH) {
    const d = H(x, z) - h0;
    rms += d * d;
    peak = Math.max(peak, Math.abs(d));
  }
  rms = Math.sqrt(rms / BEACH.length);
  assert(rms > 0.012 && peak < 0.13, `east beach height changed without a step (rms ${rms.toFixed(4)} m, peak ${peak.toFixed(4)} m)`);
}

// Keep in sync with treeSeeds in app.js — 36 prototypes (6 per habit).
const SEEDS = [
  72, 18, 42, 60, 48, 6,
  7, 31, 37, 55, 25, 13,
  14, 20, 50, 68, 2, 26,
  33, 45, 57, 9, 63, 39,
  40, 70, 16, 28, 52, 4,
  59, 11, 35, 41, 65, 23
];

function legacyForms(h, slope, inland, moist, fm) {
  const coast = h < 4.5 && inland < 0.35;
  const ridge = !coast && slope > 0.22 && h > 3.2;
  const wet = !coast && !ridge && moist > 0.62 && slope < 0.16;
  if (coast) return [5, 4];
  if (ridge) return [4, 1, 5];
  if (wet) return [2, 3];
  if (fm > 0.65 && inland > 0.45) return [1, 2, 3];
  return [0, 1, 2, 3, 4, 5];
}

function beachFrac(forms) {
  let n = 0;
  for (let i = 0; i < forms.length; i++) if (forms[i] === 4 || forms[i] === 5) n++;
  return n / forms.length;
}

{
  const cells = [];
  for (let z = -180; z <= 180; z += 8) {
    for (let x = -200; x <= 200; x += 8) {
      const h = H(x, z);
      if (h < 1.9) continue;
      const e = 2;
      const sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
      const inland = forest.smooth01(3, 14, h);
      const fm = forest.forestMask(x, z, h, sl);
      if (fm < 0.28) continue;
      const moist = forest.smooth01(0.2, 2.2, h) * (1 - forest.smooth01(0.2, 0.7, sl)) * (0.45 + 0.55 * island.vnoise(x * 0.02 + 3, z * 0.02));
      cells.push({ x, z, h, sl, inland, moist, fm });
    }
  }
  assert(cells.length > 200, `forest sample is large enough (${cells.length} cells)`);

  let legacyBeach = 0;
  let newBeach = 0;
  let coastN = 0;
  let coastOk = 0;
  let inlandBeach = 0;
  let inlandN = 0;
  cells.sort((a, b) => zone.hash01(a.x | 0, a.z | 0) - zone.hash01(b.x | 0, b.z | 0));
  const sites = [];
  const placed = [];
  const placedSd = [];
  const pickState = { seeds: placedSd, forms: placed, sites: sites };
  const ids = SEEDS.map((_, i) => i);
  const ageCount = [0, 0, 0];
  const planted = [];
  let tryN = 0;
  let skipN = 0;
  for (const c of cells) {
    const legacy = legacyForms(c.h, c.sl, c.inland, c.moist, c.fm);
    const forms = zone.zoneTreeForms(c.h, c.sl, c.inland, c.moist, c.fm);
    legacyBeach += beachFrac(legacy);
    const coast = c.h < 4.5 && c.inland < 0.35;
    if (coast) {
      coastN++;
      if (forms.length === 2 && forms.indexOf(5) >= 0 && forms.indexOf(4) >= 0) coastOk++;
    } else {
      inlandN++;
      if (forms.indexOf(4) >= 0 || forms.indexOf(5) >= 0) inlandBeach++;
    }
    // Age heuristic mirrors planter (hash stands in for rnd): gaps → young; deep inland often veteran.
    const hx = zone.hash01((c.x * 3.1 + 9) | 0, (c.z * 2.7 - 4) | 0);
    let wantAge = 1;
    if (c.fm < 0.4 || c.inland < 0.28) wantAge = 0;
    else if (c.fm > 0.72 && c.inland > 0.55) wantAge = hx < 0.55 ? 2 : 1;
    else if (hx < 0.22) wantAge = 2;
    else if (hx < 0.50) wantAge = 0;
    const near = zone.nearestTreeForm(sites, placed, c.x, c.z);
    tryN++;
    const picked = zone.pickZonedTree(ids, SEEDS, c.x, c.z, forms, near, wantAge, pickState);
    const again = zone.pickZonedTree(ids, SEEDS, c.x, c.z, forms, near, wantAge, pickState);
    if (!picked) {
      skipN++;
      c.form = -1;
      c.age = -1;
      c.legacyForm = legacy[(zone.hash01((c.x * 1.3) | 0, (c.z * 1.7) | 0) * legacy.length) | 0];
      continue;
    }
    if (!again || picked.id !== again.id || picked.form !== again.form) newBeach = -1;
    if (picked.form === 4 || picked.form === 5) newBeach++;
    ageCount[picked.age]++;
    sites.push(c.x, c.z, c.h, 1);
    placed.push(picked.form);
    placedSd.push(picked.seed);
    planted.push(c);
    c.form = picked.form;
    c.age = picked.age;
    c.seed = picked.seed;
    c.legacyForm = legacy[(zone.hash01((c.x * 1.3) | 0, (c.z * 1.7) | 0) * legacy.length) | 0];
  }
  legacyBeach /= cells.length;
  const newBeachShare = planted.length ? newBeach / planted.length : 0;

  let nnNew = 0;
  let nnOld = 0;
  let nnN = 0;
  let hotLocal = 0;
  let minSameSeed = 1e12;
  for (let i = 0; i < planted.length; i++) {
    let best = -1;
    let bd = 1e12;
    for (let j = 0; j < planted.length; j++) {
      if (i === j) continue;
      const dx = planted[i].x - planted[j].x;
      const dz = planted[i].z - planted[j].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = j; }
      if (planted[i].seed === planted[j].seed) minSameSeed = Math.min(minSameSeed, Math.sqrt(d2));
    }
    if (best < 0) continue;
    nnN++;
    if (planted[i].form === planted[best].form) nnNew++;
    if (planted[i].legacyForm === planted[best].legacyForm) nnOld++;
    // Align hotspot metric with picker threshold (0.42 / 18 m), not a looser 0.5.
    const frac = zone.localFormFrac(planted[i].x, planted[i].z, planted[i].form, 324, pickState);
    if (frac > 0.42) hotLocal++;
  }
  nnNew /= nnN;
  nnOld /= nnN;
  const ageTotal = ageCount[0] + ageCount[1] + ageCount[2];
  const youngShare = ageCount[0] / ageTotal;
  const vetShare = ageCount[2] / ageTotal;
  const hotShare = hotLocal / nnN;
  // softShare is tautological after hard-ban (returns always soft:false). Real evidence:
  // skip count, plantShare, and the mono-form null probe below.
  const plantShare = planted.length / Math.max(1, tryN);

  assert(coastOk === coastN && coastN > 0, `coastal forest stays pandanus and frangipani (${coastOk}/${coastN})`);
  assert(inlandBeach === 0, `inland forest has no beach species (${inlandBeach} of ${inlandN})`);
  assert(legacyBeach > 0.4, `legacy zoning put beach species on ${legacyBeach.toFixed(3)} of the forest`);
  assert(newBeachShare < 0.2, `zoned forest beach-species share is ${newBeachShare.toFixed(3)}`);
  assert(newBeach >= 0, 'zone pick is deterministic');
  assert(nnNew < nnOld - 0.05, `neighbours repeat a form less often (${nnNew.toFixed(3)} vs ${nnOld.toFixed(3)})`);
  // CEO RETURN ecology locks: age mix + local same-form ceiling (stricter than global nnSame).
  assert(youngShare > 0.15 && youngShare < 0.55, `young age mix in band (${youngShare.toFixed(3)})`);
  assert(vetShare > 0.12 && vetShare < 0.55, `veteran age mix in band (${vetShare.toFixed(3)})`);
  assert(ageCount[1] / ageTotal > 0.12, `mature age present (${(ageCount[1] / ageTotal).toFixed(3)})`);
  assert(hotShare < 0.12, `local same-form hotspots < 12% at picker threshold (${hotShare.toFixed(3)})`);
  assert(plantShare > 0.45, `hard-ban still plants a majority of zone cells (${plantShare.toFixed(3)}; skips ${skipN})`);
  assert(minSameSeed >= 18, `same-seed spacing ≥ 18 m (min ${minSameSeed.toFixed(2)} m)`);
  assert(zone.deadwoodChance(2, 14) > zone.deadwoodChance(0, 6) * 3,
    `veteran deadwood chance dominates young (${zone.deadwoodChance(2, 14).toFixed(2)} vs ${zone.deadwoodChance(0, 6).toFixed(2)})`);

  // Adversarial mono-form neighborhood must hard-null (not soft twin) — replaces softShare tautology.
  // Each probe sits inside a local form-0 ring so localFormFrac → 1 and diverse pool empties.
  {
    let monoNull = 0;
    for (let i = 0; i < 30; i++) {
      const x = 100 + i * 3;
      const z = 100;
      const monoState = { seeds: [], forms: [], sites: [] };
      for (let k = 0; k < 10; k++) {
        const a = k * 0.6283;
        monoState.sites.push(x + Math.cos(a) * 8, z + Math.sin(a) * 8, 5, 1);
        monoState.forms.push(0);
        monoState.seeds.push(SEEDS[k % 5]); // rain bank (form 0)
      }
      const p = zone.pickZonedTree(ids, SEEDS, x, z, [0], 0, 1, monoState);
      if (!p) monoNull++;
    }
    assert(monoNull === 30, `mono-form neighborhood hard-nulls (${monoNull}/30)`);
  }

  // Planted-litter spatial gate: Bernoulli logs from deadwoodChance; most must sit near veterans.
  {
    const logs = [];
    for (let i = 0; i < planted.length; i++) {
      const age = planted[i].age;
      const tall = age === 2 ? 14 : age === 1 ? 10 : 6;
      const p = zone.deadwoodChance(age, tall);
      const hx = zone.hash01((planted[i].x * 5.3 + 3) | 0, (planted[i].z * 4.1 - 7) | 0);
      if (hx > p) continue;
      const a = hx * 6.2832;
      const r = 0.9 + hx * 1.4;
      logs.push({
        x: planted[i].x + Math.cos(a) * r,
        z: planted[i].z + Math.sin(a) * r,
      });
    }
    let nearVet = 0;
    for (const L of logs) {
      let best = 1e12;
      for (let i = 0; i < planted.length; i++) {
        if (planted[i].age !== 2) continue;
        const dx = L.x - planted[i].x, dz = L.z - planted[i].z;
        best = Math.min(best, dx * dx + dz * dz);
      }
      if (best < 16) nearVet++; // within 4 m of a veteran bole
    }
    const nearShare = logs.length ? nearVet / logs.length : 0;
    assert(logs.length > 20, `planted litter sample large enough (${logs.length})`);
    assert(nearShare > 0.55, `most planted litter sits near veterans (${nearShare.toFixed(3)} of ${logs.length})`);
    console.log(`deadwood litter ${logs.length} nearVet ${nearShare.toFixed(3)}`);
  }

  console.log(`forest cells ${cells.length} planted ${planted.length} coast ${coastN} legacyBeach ${legacyBeach.toFixed(3)} newBeach ${newBeachShare.toFixed(3)} nnSame ${nnNew.toFixed(3)} vs ${nnOld.toFixed(3)} ages ${ageCount.join('/')} hotLocal ${hotShare.toFixed(3)} skip ${skipN} plantShare ${plantShare.toFixed(3)} minSameSeed ${minSameSeed.toFixed(2)}`);
}

// Measurable clearing fraction on forest-mask cells — matches planter skip thresholds
// (gapField < 0.22 / clearField < 0.26), not the wider young-age wantAge band.
{
  let forestN = 0;
  let gapN = 0;
  for (let z = -180; z <= 180; z += 6) {
    for (let x = -200; x <= 200; x += 6) {
      const h = H(x, z);
      if (h < 1.9) continue;
      const e = 2;
      const sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
      const fm = forest.forestMask(x, z, h, sl);
      if (fm < 0.28) continue;
      forestN++;
      const gapField = island.vnoise(x * 0.018 + 7, z * 0.018);
      const clearField = island.vnoise(x * 0.045 + 2, z * 0.045);
      if (gapField < 0.22 || clearField < 0.26) gapN++;
    }
  }
  const gapFrac = gapN / Math.max(1, forestN);
  assert(forestN > 200, `gap scan forest sample large enough (${forestN})`);
  assert(gapFrac > 0.18 && gapFrac < 0.48, `clearing/gap fraction in band (${gapFrac.toFixed(3)})`);
  console.log(`gap fraction ${gapFrac.toFixed(3)} of ${forestN} forest-mask cells`);
}

assert(buildSrc.includes("file: 'underwater.js'"), 'underwater.js stays in the inline module list');
assert(!appSrc.includes("'vsShore'") && !appSrc.includes("'vsBreaker'"), 'vsShore and vsBreaker stay uncompiled');
assert(appSrc.includes('The discarded draw keeps the scatter RNG aligned'), 'forest pick still consumes one scatter draw');
assert(islandSrc.includes('H += beachDetail('), 'beach detail is applied in the heightfield');

// Photorealism P0-B shoreline silhouette contract (audit §10). No Phase 1 PBR/textures.
{
  const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
  assert(islandSrc.includes('function shoreSilhouette('), 'P0-B shoreSilhouette helper exists');
  assert(islandSrc.includes('H = shoreSilhouette('), 'P0-B shoreSilhouette is applied in the heightfield');
  assert(islandSrc.includes('noseToe'), 'P0-B headland nose toe fade exists');
  assert(islandSrc.includes('wetMeso'), 'P0-B wet-sand meso cusp exists in beachDetail');
  assert(shaderSrc.includes('Photorealism P0-B: shoreline silhouette'), 'P0-B fsTerrain contract is labeled');
  assert(shaderSrc.includes('cliffToe'), 'P0-B cliff-toe normal bevel exists in fsTerrain');
  assert(shaderSrc.includes('wetMeso'), 'P0-B wet-sand meso exists in fsTerrain');
  assert(!islandSrc.includes('createImageBitmap') && !islandSrc.includes('.png'), 'P0-B island path adds no texture packs');
  // Northern headland toe is softer than a knife edge: still a cliff inland, gentler at the strand.
  const hIn = H(-20, 155);
  const hToe = H(-20, 170);
  const hSea = H(-20, 178);
  assert(hIn > 8.0, `north headland stays a cliff inland (H=${hIn.toFixed(2)})`);
  assert(hToe > -0.5 && hToe < 3.5, `north headland toe is bevelled near the strand (H=${hToe.toFixed(2)})`);
  assert(hSea < -2.0, `north headland still drops into the sea (H=${hSea.toFixed(2)})`);
  ok('P0-B shoreline silhouette contract');
}

if (failed) {
  console.error(`terrain-zone-check FAIL (${failed})`);
  process.exit(1);
}
console.log('terrain-zone-check passed');
