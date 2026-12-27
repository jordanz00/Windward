#!/usr/bin/env node
// Plant mesh fingerprints, forest mask, and scatter LOD. No GPU and no picture.
import { readFileSync } from 'fs';
import vm from 'vm';

const root = new URL('./', import.meta.url);
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(new URL('./' + file, root), 'utf8')).join('\n');
const build = readFileSync(new URL('./build.mjs', root), 'utf8');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

const worldAt = build.indexOf("file: 'world-gen.js'");
const audioAt = build.indexOf("file: 'audio.js'");
const appAt = build.indexOf("file: 'app.js'");
const underAt = build.indexOf("file: 'underwater.js'");
check('world-gen and audio sit in the critical list, ahead of app.js', worldAt > 0 && audioAt > worldAt && appAt > audioAt);
check('underwater.js stays in the critical list', underAt > 0 && underAt < worldAt);
check('app.js no longer owns the mesh or audio constructors', !app.includes('function Mesh(') && !app.includes('function makePalm(') && !app.includes('function makeAudio(') && !app.includes('function smooth01('));
check('placement and the sea height stay in app.js', app.includes('new Scatter(') && app.includes('function waveY(') && app.includes('makePalm('));
check('vsShore and vsBreaker are still not compiled', app.includes('vsShore / vsBreaker stay in the shader') && !app.includes("entryPoint: 'vsShore'") && !app.includes("entryPoint: 'vsBreaker'"));
check('plant compact holds 512 draws and scatters with an atomic slot', app.includes('PLANT_DRAW_CAP = 512') && app.includes('atomicAdd(&slots[d], 1u)'));
check('plant culls test the mesh sphere, not the root point', app.includes('plantSeen(CULL.viewProj') && app.includes('plantSeen(CU.viewProj') && !app.includes('1.8 * clip.w'));

function mix(h, n) {
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  const x = BigInt(Math.round(Number(n) * 1e6)) & mask;
  return ((h ^ x) * prime) & mask;
}
function meshKey(name, m) {
  let h = 0xcbf29ce484222325n;
  const parts = m.nrm ? [m.pos, m.nrm, m.col, m.sway, m.kind, m.uv, m.idx] : [m.pos, m.uv, m.idx];
  for (const arr of parts) for (let i = 0; i < arr.length; i++) h = mix(h, arr[i]);
  return name + '|' + m.pos.length + '|' + (m.idx ? m.idx.length : 0) + '|' + h.toString(16).padStart(16, '0');
}

const ctx = {
  Math, Float32Array, Uint16Array, Uint32Array, Uint8Array, Int16Array, Int32Array, console,
};
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./island.js', root), 'utf8'), ctx, { filename: 'island.js' });
vm.runInContext(['plant-mesh.js','world-gen.js'].map((file) => readFileSync(new URL('./' + file, root), 'utf8')).join('\n'), ctx, { filename: 'world-gen.js' });

// Counts and hashes lock geometry and albedo. Tree LODs 0/1 include the denser
// crown sprays landed in 3721e02; LOD 2 and the other meshes keep their hashes.
const expected = [
  'palm3-0|77415|70158|82aae6ad9753878d',
  'palm3-1|21915|16872|f5bbe96a05508781',
  'palm3-2|5265|3375|53e0bc32ce951321',
  'palm8-0|55110|51453|66126db48bb56b26',
  'tree31-0|29379|19980|02fa09b90a62124b',
  'tree31-1|27132|16500|b0a2ccb3d847100c',
  'tree31-2|1176|1404|6c201eb121c39966',
  'fern7|2403|1590|bbab2506c6db758c',
  'rock4-0|1014|2016|cb7663bcf8ec9b68',
  'rock4-1|390|768|21ed3c03a3c5b4e9',
  'rock4-2|156|300|0e98f3a94a09716f',
  'grass|243|168|208c2c842975dbfc',
  'skiff|192|285|16c7f59a6dde2640',
];
const made = [
  ['palm3-0', ctx.makePalm(3, 0)],
  ['palm3-1', ctx.makePalm(3, 1)],
  ['palm3-2', ctx.makePalm(3, 2)],
  ['palm8-0', ctx.makePalm(8, 0)],
  ['tree31-0', ctx.makeTree(31, 0)],
  ['tree31-1', ctx.makeTree(31, 1)],
  ['tree31-2', ctx.makeTree(31, 2)],
  ['fern7', ctx.makeFern(7)],
  ['rock4-0', ctx.makeRock(4, 0)],
  ['rock4-1', ctx.makeRock(4, 1)],
  ['rock4-2', ctx.makeRock(4, 2)],
  ['grass', ctx.grassGeom()],
  ['skiff', ctx.makeSkiff()],
];
made.forEach((pair, i) => {
  check(pair[0] + ' matches the mesh fingerprint', meshKey(pair[0], pair[1]) === expected[i], meshKey(pair[0], pair[1]));
});

const ball = ctx.makeVolleyball();
check('volleyball is a UV sphere', ball.pos.length / 3 > 1000 && ball.idx.length > 3000);
check('volleyball uses BALL kind', ball.kind.every((k) => (k | 0) === 10));
check('volleyball carries 0..1 UVs', ball.uv.every((t, i) => t >= 0 && t <= 1.0001));

const maskExpect = [
  '0.410432000000',
  '0.599578460794,0.410432000000,0.000000000000,0.042968750000,0.344499967712,0.381388979120',
  '0.039744000000',
  '0.282064673772,0.039744000000,0.150549515933,0.683593750000,0.252977324523,0.505954649045',
  '0.000000000000',
  '0.713727271342,0.000000000000,0.000000000000,0.000000000000,0.536186110562,0.536186110562',
  '0.000000000000',
  '0.000000000000,0.000000000000,0.722420080069,1.000000000000,0.001678624998,0.360776653113',
];
const points = [[0, 0, 3, 0.2], [40, -10, 2.2, 0.4], [-80, 20, 5, 0.1], [12, 12, 1.2, 0.8]];
const masks = [];
for (const p of points) {
  masks.push(ctx.forestMask(p[0], p[1], p[2], p[3]).toFixed(12));
  const e = ctx.ecoPrefs(p[0], p[1], p[2], p[3]);
  masks.push([e.moist, e.shade, e.nearWater, e.beachEdge, e.jungle, e.cluster].map((v) => v.toFixed(12)).join(','));
}
check('forest mask and eco prefs match', masks.join(';') === maskExpect.join(';'));
// Grown anatomy + RETURN hard fixes (CEO / Team I).
{
  const bank = [
    72, 18, 42, 60, 48, 6,
    7, 31, 37, 55, 25, 13,
    14, 20, 50, 68, 2, 26,
    33, 45, 57, 9, 63, 39,
    40, 70, 16, 28, 52, 4,
    59, 11, 35, 41, 65, 23
  ];
  check('tree prototype bank is exactly 36', bank.length === 36 && new Set(bank).size === 36);
  const shapes = new Set();
  const kinds = new Set();
  const cults = new Set();
  const ages = new Set();
  const cultCount = [0, 0, 0, 0];
  for (const sd of bank) {
    const m = ctx.makeTree(sd, 2);
    shapes.add(m.pos.length + ':' + m.idx.length);
    for (let i = 0; i < m.kind.length; i++) kinds.add(m.kind[i] | 0);
    const c = Math.floor(Math.abs(sd) / 18) % 4;
    cults.add(c);
    cultCount[c]++;
    ages.add(Math.floor(Math.abs(sd) / 6) % 3);
  }
  check('tree lod2 silhouettes diverge across age/cultivar', shapes.size >= 28, 'unique=' + shapes.size);
  let maxCluster = 0;
  {
    const groups = new Map();
    for (const sd of bank) {
      const m = ctx.makeTree(sd, 2);
      const k = m.pos.length + ':' + m.idx.length;
      groups.set(k, (groups.get(k) || 0) + 1);
    }
    for (const n of groups.values()) maxCluster = Math.max(maxCluster, n);
  }
  // Expanded 36-seed bank: lod2 may share a silhouette twin (≤3); near/mid still diverge.
  check('tree lod2 same-key clusters stay small', maxCluster <= 3, 'maxCluster=' + maxCluster);
  check('canopy trees use BARK limbs not WOOD stamps', kinds.has(1), 'kinds=' + [...kinds].join(','));
  check('seed bank covers all three ages', ages.size === 3, 'ages=' + [...ages].join(','));
  check('seed bank covers cultivars 0-3', cults.size === 4, 'cults=' + [...cults].join(','));
  check('cultivar bank is rebalanced (no cult ≥14)', Math.max(...cultCount) <= 12 && Math.min(...cultCount) >= 6,
    'counts=' + cultCount.join(','));
  const log = ctx.makeFallenLog(7);
  check('fallen deadwood mesh exists', log.pos.length / 3 > 40 && log.idx.length > 80);
  const sap0 = ctx.makeSapling(5, 0), sap1 = ctx.makeSapling(14, 0), sap2 = ctx.makeSapling(28, 0);
  check('gap sapling has distinct anatomy', sap0.pos.length > 60 && sap0.idx.length > 60);
  check('gap saplings are not identical stamps',
    (sap0.pos.length + ':' + sap0.idx.length) !== (sap1.pos.length + ':' + sap1.idx.length)
    || (sap1.pos.length + ':' + sap1.idx.length) !== (sap2.pos.length + ':' + sap2.idx.length));
  let sapBark = false;
  for (let i = 0; i < sap0.kind.length; i++) if ((sap0.kind[i] | 0) === 1) sapBark = true;
  check('gap sapling uses BARK limbs', sapBark);
}
check('open ground is unsheltered', ctx.windShelter(1, 1.2, 1.2) === 0);
check('a rise upwind shelters', ctx.windShelter(1, 8, 2) === 1);
check('shelter saturates', ctx.windShelter(1, 40, 40) === 1);
check('a lower upwind slope does not shelter', ctx.windShelter(4, 4.5, 4.2) === 0);

const sc = new ctx.Scatter();
const id = sc.proto([ctx.makePalm(3, 0), ctx.makePalm(3, 1)], 10.5, [95, 240], [70, 210]);
sc.add(id, 12, 1.5, -8, 0.4, 1.1, [1, 0.9, 0.8], 1, 0.7, 0.5);
sc.add(id, 400, 2, 400, 0, 1, null, 1);
sc.finish();
const out = new Float32Array(64 * 12);
const draws = sc.collect(out, 0, null, 12, 2, -8, 80, 0, []);
check('one near palm draws, the far one does not', draws.end === 1 && draws.length === 5 && draws[0] === 0 && draws[1] === 70158 && draws[4] === 1);
const want = [12, 1.5, -8, 0.4, 1.1, 1, 0, 0.7, 1, 0.9, 0.8, 0.5];
let instOk = true;
for (let i = 0; i < want.length; i++) if (Math.abs(out[i] - want[i]) > 1e-5) instOk = false;
check('the drawn instance is the near palm', instOk);

{
  const tree = new ctx.Scatter();
  const mesh = ctx.makeTree(31, 2);
  const id = tree.proto([mesh, mesh, mesh], 16, [120, 260], [70, 190]);
  tree.add(id, 0, 0, 0, 0, 1);
  tree.finish();
  tree.pxw = 0.002; // Small canvas: distance cuts (and their separation) shrink.
  const vp = new Float32Array(16);
  vp[15] = 1; // Keep our test plant inside the frustum as the eye moves.
  let bias = 0;
  tree.stream = { enabled: true, vegBias: () => bias };
  const sample = (distance, coarse = 0) => {
    const draws = tree.collect(out, 0, vp, distance, 0, 0, 350, coarse, []);
    const lod = tree.packed.ranges.findIndex((r) => r.first === draws[0]);
    const share = Math.floor(out[draws[3] * 12 + 6] / 2);
    if (draws.end === 2) {
      const coarse = Math.floor(out[draws[8] * 12 + 6] / 2);
      if (coarse !== share + 64 || draws[5] !== tree.packed.ranges[lod + 1].first
          || share < 1 || share > 63) return NaN;
    } else if (draws.end !== 1 || share !== 0) return NaN;
    return lod + (share ? 1 - share / 64 : 0);
  };
  const distances = Array.from({ length: 531 }, (_, i) => 35 + i / 2);
  const outward = distances.map((d) => sample(d));
  const unchangedOnReturn = distances.slice().reverse().every((d, i) => {
    bias = 1;
    tree.collect(out, 0, vp, d, 0, 0, 350, 1, []); // reflection
    tree.collect(out, 0, null, 0, 0, 0, 350, 9, []); // coarse shadow list
    return sample(d) === outward[outward.length - 1 - i];
  });
  check('tree LOD completes both transitions without a weight jump', outward[0] === 0 && outward.at(-1) === 2
    && outward.slice(1).every((v, i) => v >= outward[i] && v - outward[i] <= 1 / 16));
  check('tree LOD is independent of travel direction, stream ring and reduced passes', unchangedOnReturn);

  bias = 0;
  const reflectionDistances = Array.from({ length: 681 }, (_, i) => 35 + i / 2);
  const reflection = reflectionDistances.map((d) => sample(d, 1));
  bias = 1;
  const reflectedOnReturn = reflectionDistances.slice().reverse().map((d) => sample(d, 1)).reverse();
  const largestRingJump = Math.max(...reflection.map((v, i) => Math.abs(v - reflectedOnReturn[i])));
  check('reflection dissolves without a ring flip bypassing coverage', largestRingJump === 0
    && reflection[0] === 1 && reflection.at(-1) === 2
    && reflection.slice(1).every((v, i) => v >= reflection[i] && v - reflection[i] <= 1 / 16),
    `max ring jump=${largestRingJump} LOD`);

  // The translucent underwater pipeline doesn't implement the opaque dissolve.
  const inBand = outward.findIndex((v) => v > 0 && v < 1);
  tree.fade = false;
  const draw = tree.collect(out, 0, vp, distances[inBand], 0, 0, 350, 0, []);
  check('a non-fading pass submits one unweighted LOD in the dissolve band', inBand >= 0
    && draw.end === 1 && out[draw[3] * 12 + 6] === 0);
}

{
  const shrub = new ctx.Scatter(), mesh = ctx.makeTree(31, 2);
  const id = shrub.proto([mesh, mesh, mesh], 3, [120, 260], [70, 190]);
  shrub.add(id, 0, 0, 0, 0, 1);
  shrub.finish();
  const depths = [19.9, 20.1].map((d) => {
    const draws = shrub.collect(out, 0, null, d, 0, 0, 29, 1, []);
    return { lod: shrub.packed.ranges.findIndex((r) => draws[0] === r.first),
      single: draws.end === 1 && out[draws[3] * 12 + 6] === 0 };
  });
  // Former hard LOD0↔1 cliff at 20 m is gone: near-shadow stays on one coarser LOD.
  check('near-shadow casters stay on one unweighted LOD across the former 20 m cliff',
    depths.every((d) => d.single) && depths[0].lod === depths[1].lod,
    `selected LODs=${depths.map((d) => d.lod).join('/')}`);
}

let ph = 0xcbf29ce484222325n;
const prime = 0x100000001b3n;
const mask64 = 0xffffffffffffffffn;
const bytes = new Uint8Array(sc.packed.vert.buffer);
for (let i = 0; i < bytes.length; i++) ph = ((ph ^ BigInt(bytes[i])) * prime) & mask64;
for (let i = 0; i < sc.packed.idx.length; i++) {
  ph = ((ph ^ BigInt(sc.packed.idx[i] & 255) ^ BigInt(sc.packed.idx[i] >>> 8)) * prime) & mask64;
}
check('packed palm bytes match', ph.toString(16).padStart(16, '0') === '13ccb3f00415893e', ph.toString(16));

{
  const near = ctx.makeTree(31, 0);
  const card = ctx.makeTreeCard(31, 8.2, 5.4, [0.3, 0.22, 0.15], [0.09, 0.33, 0.07], near);
  const verts = card.pos.length / 3;
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < verts; i++) {
    minY = Math.min(minY, card.pos[i * 3 + 1]);
    maxY = Math.max(maxY, card.pos[i * 3 + 1]);
    minX = Math.min(minX, card.pos[i * 3]);
    maxX = Math.max(maxX, card.pos[i * 3]);
  }
  check('far tree card is a baked silhouette, not two solid quads', verts > 80 && card.idx.length > 120, 'verts ' + verts);
  let nearMinY = Infinity, nearMaxY = -Infinity, nearMinX = Infinity, nearMaxX = -Infinity;
  for (let i = 0; i < near.pos.length / 3; i++) {
    nearMinY = Math.min(nearMinY, near.pos[i * 3 + 1]);
    nearMaxY = Math.max(nearMaxY, near.pos[i * 3 + 1]);
    nearMinX = Math.min(nearMinX, near.pos[i * 3]);
    nearMaxX = Math.max(nearMaxX, near.pos[i * 3]);
  }
  const cardH = maxY - minY, nearH = nearMaxY - nearMinY;
  const cardW = maxX - minX, nearW = nearMaxX - nearMinX;
  check('far tree card keeps the near tree bounds', Math.abs(cardH - nearH) < nearH * 0.2 && Math.abs(cardW - nearW) < nearW * 0.35,
    `card ${cardW.toFixed(2)} x ${cardH.toFixed(2)} near ${nearW.toFixed(2)} x ${nearH.toFixed(2)}`);
}

if (failed) {
  console.error('world-gen-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('world-gen-check passed (' + (expected.length + 8) + ' locks)');
