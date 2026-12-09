#!/usr/bin/env node
// Plant meshes and the forest mask, after they left app.js.
// Same seeds as the pre-split fingerprint. No GPU and no picture.
import { readFileSync } from 'fs';
import vm from 'vm';

const root = new URL('./', import.meta.url);
const app = readFileSync(new URL('./app.js', root), 'utf8');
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
vm.runInContext(readFileSync(new URL('./world-gen.js', root), 'utf8'), ctx, { filename: 'world-gen.js' });

// Counts are the geometry lock. The hash includes albedo, so it moved with the
// tropical leaf colours. Rocks, grass, and the skiff stay on the previous hash.
const expected = [
  'palm3-0|77415|70158|82aae6ad9753878d',
  'palm3-1|21915|16872|f5bbe96a05508781',
  'palm3-2|5265|3375|53e0bc32ce951321',
  'palm8-0|55110|51453|66126db48bb56b26',
  'tree31-0|11787|10440|5b181fcdda312d00',
  'tree31-1|8496|6336|a6ca0a654ef64439',
  'tree31-2|1176|1404|65eacd827076b033',
  'fern7|2403|1590|bbab2506c6db758c',
  'rock4-0|1926|3840|f577020842128bdc',
  'rock4-1|486|960|8126821e5fa95c51',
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
  ['grass', ctx.grassGeom()],
  ['skiff', ctx.makeSkiff()],
];
made.forEach((pair, i) => {
  check(pair[0] + ' matches the pre-split mesh', meshKey(pair[0], pair[1]) === expected[i], meshKey(pair[0], pair[1]));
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
    72, 18, 42, 60, 48,
    7, 31, 37, 55, 25,
    14, 20, 50, 68, 2,
    33, 45, 57, 9, 63,
    40, 70, 16, 28, 52,
    59, 11, 35, 41, 65
  ];
  check('tree prototype bank is exactly 30', bank.length === 30 && new Set(bank).size === 30);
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
  check('tree lod2 silhouettes diverge across age/cultivar', shapes.size >= 24, 'unique=' + shapes.size);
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
  check('tree lod2 same-key clusters stay small', maxCluster <= 2, 'maxCluster=' + maxCluster);
  check('canopy trees use BARK limbs not WOOD stamps', kinds.has(1), 'kinds=' + [...kinds].join(','));
  check('seed bank covers all three ages', ages.size === 3, 'ages=' + [...ages].join(','));
  check('seed bank covers cultivars 0-3', cults.size === 4, 'cults=' + [...cults].join(','));
  check('cultivar bank is rebalanced (no cult ≥12)', Math.max(...cultCount) <= 9 && Math.min(...cultCount) >= 6,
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
check('Scatter allocates lodHold for hysteresis', sc.lodHold && sc.lodHold.length === 2);
const out = new Float32Array(64 * 12);
const draws = sc.collect(out, 0, null, 12, 2, -8, 80, 0, []);
check('one near palm draws, the far one does not', draws.end === 1 && draws.length === 5 && draws[0] === 0 && draws[1] === 70158 && draws[4] === 1);
const want = [12, 1.5, -8, 0.4, 1.1, 1, 0, 0.7, 1, 0.9, 0.8, 0.5];
let instOk = true;
for (let i = 0; i < want.length; i++) if (Math.abs(out[i] - want[i]) > 1e-5) instOk = false;
check('the drawn instance is the near palm', instOk);
// Frustum + fade path: sticky LOD should retain fine mesh when eye oscillates near a cut.
sc.pxw = 0.0008;
sc.fade = true;
const vpId = new Float32Array(16);
// Identity-ish clip matrix so near palm stays in frustum (cw≈1, cxi≈0, cv≈0).
vpId[0] = 1; vpId[5] = 1; vpId[10] = 1; vpId[15] = 1;
const out2 = new Float32Array(128 * 12);
sc.collect(out2, 0, vpId, 12, 2, -8, 200, 0, []);
const holdA = sc.lodHold[0];
sc.collect(out2, 0, vpId, 12.2, 2, -8.15, 200, 0, []);
check('lodHold sticky across small eye move', sc.lodHold[0] === holdA);

let ph = 0xcbf29ce484222325n;
const prime = 0x100000001b3n;
const mask64 = 0xffffffffffffffffn;
const bytes = new Uint8Array(sc.packed.vert.buffer);
for (let i = 0; i < bytes.length; i++) ph = ((ph ^ BigInt(bytes[i])) * prime) & mask64;
for (let i = 0; i < sc.packed.idx.length; i++) {
  ph = ((ph ^ BigInt(sc.packed.idx[i] & 255) ^ BigInt(sc.packed.idx[i] >>> 8)) * prime) & mask64;
}
check('packed palm bytes match', ph.toString(16).padStart(16, '0') === '13ccb3f00415893e', ph.toString(16));

if (failed) {
  console.error('world-gen-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('world-gen-check passed (' + (expected.length + 7) + ' locks)');
