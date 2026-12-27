// Marine life: the reef the fish live on, the fish themselves, and how they behave.
// Everything is built from numbers in this file. Meshes are prototypes drawn as
// instances; a fish instance is 12 floats and its swimming is done in the vertex shader.

const FISH = 5, FIN = 6, EYE = 7, CORAL = 8;

// Shapes are in body lengths, snout at s = 0 and tail tip at s = 1.
//   sb    where the body ends and the tail fin starts
//   top, bot, wid   [size, where along the body it is greatest, nose: under 1 blunt, over 1 drawn out]
//   ped   half-height of the tail stalk
//   tail  [fork depth, span, roundness]
//   dorsal, anal    [start, end, height, shape]  shape 0 arch, 1 rising streamer, 2 front lobe, 3 even
//   pect  [where, height on the flank, length, spread]
//   eye   [where, height, radius, how far it looks upward]
//   fin   colour at the base and at the edge
// Behaviour is in metres and seconds.
//   role  0 hovers over one coral head in a school, 1 lives in an anemone, 2 forages from
//         coral to coral, 3 sits on the sand, 4 patrols and is feared, 5 travels in a school,
//         6 cetacean (surface travel + ballistic breach)
//   flukeH 1 builds a horizontal caudal fluke (dolphins) instead of a vertical fish tail
const FISH_SPECIES = [
  { name: 'reef chromis', len: [0.07, 0.1], sb: 0.72, top: [0.15, 0.42, 0.8], bot: [0.15, 0.45, 0.85], wid: [0.06, 0.38, 0.7], ped: 0.036,
    tail: [0.6, 0.4, 0], dorsal: [0.24, 0.7, 0.085, 3], anal: [0.47, 0.7, 0.075, 0], pect: [0.27, -0.03, 0.17, 0.5], eye: [0.085, 0.035, 0.026, 0.1],
    fin: [[0.16, 0.36, 0.36], [0.08, 0.17, 0.19]],
    // Phase B: denser reef-school cohesion (CPU; no GPU boids).
    role: 0, cruise: 0.2, burst: 1.0, turn: 6, sep: 0.085, clear: 0.1, top_: 0.3, shy: 1.5, wander: 0.5, idle: 0.3, coh: 1.45, ali: 0.85, wag: 1, scull: 1, prey: 1 },
  { name: 'ember anemonefish', len: [0.07, 0.1], sb: 0.78, top: [0.16, 0.42, 0.65], bot: [0.16, 0.45, 0.7], wid: [0.075, 0.36, 0.6], ped: 0.05,
    tail: [0.0, 0.27, 0.5], dorsal: [0.22, 0.76, 0.08, 3], anal: [0.5, 0.76, 0.085, 0], pect: [0.28, -0.04, 0.2, 0.75], eye: [0.09, 0.04, 0.025, 0.1],
    fin: [[0.62, 0.20, 0.04], [0.10, 0.03, 0.02]],
    role: 1, cruise: 0.12, burst: 0.7, turn: 7, sep: 0.07, clear: 0.03, top_: 0.3, shy: 0.9, wander: 0.5, idle: 0.6, coh: 2.2, ali: 0.1, wag: 1.25, scull: 1.4, prey: 1 },
  { name: 'saddled butterflyfish', len: [0.12, 0.16], sb: 0.8, top: [0.27, 0.52, 1.15], bot: [0.25, 0.55, 1.2], wid: [0.05, 0.4, 0.8], ped: 0.045,
    tail: [0.05, 0.2, 0.25], dorsal: [0.3, 0.8, 0.07, 3], anal: [0.52, 0.8, 0.075, 3], pect: [0.3, -0.04, 0.16, 0.5], eye: [0.115, 0.04, 0.028, 0.05],
    fin: [[0.80, 0.60, 0.08], [0.85, 0.72, 0.20]],
    role: 2, cruise: 0.22, burst: 0.9, turn: 4, sep: 0.2, clear: 0.12, top_: 0.35, shy: 1.4, wander: 0.25, idle: 0.3, coh: 1, ali: 0.3, wag: 0.8, scull: 1, prey: 1, graze: 0.5 },
  { name: 'ringed angelfish', len: [0.2, 0.27], sb: 0.78, top: [0.26, 0.5, 0.7], bot: [0.26, 0.52, 0.72], wid: [0.06, 0.4, 0.7], ped: 0.055,
    tail: [0.0, 0.26, 0.45], dorsal: [0.22, 0.78, 0.13, 1], anal: [0.44, 0.78, 0.13, 1], pect: [0.27, -0.05, 0.17, 0.55], eye: [0.085, 0.07, 0.026, 0.05],
    fin: [[0.05, 0.09, 0.28], [0.25, 0.42, 0.62]],
    role: 2, cruise: 0.2, burst: 0.9, turn: 2.6, sep: 0.4, clear: 0.2, top_: 0.5, shy: 1.6, wander: 0.2, idle: 0.35, coh: 0.8, ali: 0.2, wag: 0.7, scull: 1.2, prey: 0, graze: 0.3 },
  { name: 'dawn parrotfish', len: [0.3, 0.42], sb: 0.8, top: [0.15, 0.34, 0.55], bot: [0.14, 0.4, 0.6], wid: [0.085, 0.36, 0.55], ped: 0.05,
    tail: [0.28, 0.3, 0.1], dorsal: [0.24, 0.76, 0.034, 3], anal: [0.54, 0.76, 0.03, 3], pect: [0.26, -0.01, 0.2, 0.6], eye: [0.1, 0.065, 0.02, 0.05],
    fin: [[0.10, 0.36, 0.38], [0.50, 0.36, 0.34]],
    role: 2, cruise: 0.32, burst: 1.5, turn: 2.4, sep: 0.5, clear: 0.16, top_: 0.5, shy: 1.9, wander: 0.2, idle: 0.3, coh: 0.9, ali: 0.3, wag: 0.45, scull: 1.8, prey: 0, graze: 0.75 },
  { name: 'sand goby', len: [0.045, 0.07], sb: 0.82, top: [0.07, 0.25, 0.5], bot: [0.05, 0.3, 0.55], wid: [0.07, 0.22, 0.5], ped: 0.03,
    tail: [0.0, 0.17, 0.6], dorsal: [0.3, 0.78, 0.07, 3], anal: [0.52, 0.78, 0.045, 3], pect: [0.26, -0.02, 0.2, 0.9], eye: [0.07, 0.062, 0.028, 0.75],
    fin: [[0.55, 0.50, 0.40], [0.72, 0.68, 0.58]],
    role: 3, cruise: 0.1, burst: 0.75, turn: 9, sep: 0.1, clear: 0, top_: 0.15, shy: 0.8, wander: 0, idle: 0, coh: 1, ali: 0, wag: 1.3, scull: 0.3, prey: 1 },
  { name: 'steel trevally', len: [0.48, 0.66], sb: 0.76, top: [0.165, 0.42, 0.7], bot: [0.14, 0.45, 0.8], wid: [0.06, 0.36, 0.7], ped: 0.017,
    tail: [0.86, 0.44, 0], dorsal: [0.34, 0.75, 0.11, 2], anal: [0.5, 0.75, 0.09, 2], pect: [0.25, -0.03, 0.27, 0.22], eye: [0.075, 0.05, 0.022, 0.05],
    fin: [[0.30, 0.34, 0.30], [0.42, 0.40, 0.18]],
    role: 4, cruise: 0.75, burst: 2.6, turn: 1.6, sep: 0.7, clear: 0.35, top_: 0.5, shy: 2.6, wander: 0.12, idle: 0.8, coh: 0.7, ali: 0.5, wag: 0.8, scull: 0.2, prey: 0 },
  { name: 'gold-line fusilier', len: [0.17, 0.24], sb: 0.76, top: [0.1, 0.42, 0.9], bot: [0.095, 0.45, 0.95], wid: [0.055, 0.38, 0.8], ped: 0.022,
    tail: [0.74, 0.3, 0], dorsal: [0.3, 0.74, 0.036, 0], anal: [0.54, 0.74, 0.03, 0], pect: [0.25, -0.02, 0.15, 0.35], eye: [0.07, 0.03, 0.023, 0.05],
    fin: [[0.30, 0.42, 0.50], [0.12, 0.17, 0.22]],
    // Phase B bait-ball: tighter sep, stronger coh/ali, faster turns under alarm.
    role: 5, cruise: 0.45, burst: 1.8, turn: 4.2, sep: 0.12, clear: 0.4, top_: 0.5, shy: 2.2, wander: 0.2, idle: 0.9, coh: 1.45, ali: 1.35, wag: 0.9, scull: 0.2, prey: 1, baitBall: 1 },
  // Large animals (approx body-of-revolution meshes) — affordable landmarks in the reef.
  { name: 'green turtle', len: [0.75, 0.95], sb: 0.88, top: [0.14, 0.38, 0.55], bot: [0.1, 0.4, 0.6], wid: [0.22, 0.4, 0.7], ped: 0.04,
    tail: [0.0, 0.12, 0.8], dorsal: [0.35, 0.7, 0.02, 3], anal: [0.55, 0.75, 0.015, 3], pect: [0.22, -0.02, 0.28, 0.9], eye: [0.08, 0.05, 0.028, 0.15],
    fin: [[0.28, 0.42, 0.22], [0.45, 0.52, 0.28]],
    // Phase C: Ostional-class wet-sand crawl when the bed is intertidal.
    role: 2, cruise: 0.28, burst: 0.85, turn: 1.4, sep: 1.2, clear: 0.35, top_: 0.55, shy: 2.8, wander: 0.15, idle: 0.7, coh: 0.4, ali: 0.1, wag: 0.25, scull: 1.6, prey: 0, graze: 0.4, shoreCrawl: 1 },
  { name: 'spotted eagle ray', len: [0.9, 1.2], sb: 0.82, top: [0.06, 0.35, 0.7], bot: [0.05, 0.38, 0.75], wid: [0.42, 0.32, 0.55], ped: 0.02,
    tail: [0.2, 0.08, 0.9], dorsal: [0.4, 0.7, 0.02, 3], anal: [0.5, 0.72, 0.015, 3], pect: [0.2, 0.0, 0.35, 1.1], eye: [0.1, 0.04, 0.022, 0.2],
    fin: [[0.32, 0.28, 0.22], [0.55, 0.48, 0.35]],
    role: 5, cruise: 0.55, burst: 1.6, turn: 1.8, sep: 1.6, clear: 0.45, top_: 0.7, shy: 3.2, wander: 0.18, idle: 0.85, coh: 0.9, ali: 0.7, wag: 0.35, scull: 0.4, prey: 0 },
  { name: 'reef blacktip', len: [1.1, 1.45], sb: 0.78, top: [0.12, 0.4, 0.65], bot: [0.1, 0.42, 0.7], wid: [0.07, 0.35, 0.65], ped: 0.025,
    tail: [0.9, 0.38, 0], dorsal: [0.28, 0.55, 0.16, 2], anal: [0.52, 0.72, 0.06, 2], pect: [0.24, -0.04, 0.32, 0.35], eye: [0.07, 0.04, 0.02, 0.05],
    fin: [[0.18, 0.2, 0.22], [0.08, 0.08, 0.1]],
    role: 4, cruise: 0.85, burst: 3.2, turn: 1.3, sep: 1.8, clear: 0.5, top_: 0.65, shy: 4.0, wander: 0.1, idle: 0.75, coh: 0.5, ali: 0.4, wag: 0.7, scull: 0.15, prey: 0 },
  // Deep lanternfish — small midwater school; skin shader adds a soft belly photophore glow.
  { name: 'lanternfish', len: [0.055, 0.08], sb: 0.8, top: [0.09, 0.38, 0.7], bot: [0.08, 0.4, 0.75], wid: [0.05, 0.34, 0.65], ped: 0.022,
    tail: [0.55, 0.28, 0.1], dorsal: [0.32, 0.72, 0.04, 3], anal: [0.5, 0.74, 0.035, 3], pect: [0.26, -0.02, 0.14, 0.4], eye: [0.08, 0.04, 0.024, 0.2],
    fin: [[0.08, 0.14, 0.22], [0.12, 0.28, 0.38]],
    role: 5, cruise: 0.18, burst: 0.9, turn: 4.5, sep: 0.07, clear: 0.25, top_: 0.4, shy: 1.8, wander: 0.35, idle: 0.5, coh: 1.3, ali: 0.85, wag: 1.1, scull: 0.35, prey: 1 }
];

let FISH_SHAPE_SLOT = null;
function fishShapeSrc(i) {
  const s = FISH_SPECIES[i];
  return s.shapeOf != null ? s.shapeOf : i;
}
globalThis.__wwAppendFishSpecies = function (extra) {
  for (let i = 0; i < extra.length; i++) FISH_SPECIES.push(extra[i]);
};

// Spinner dolphin — always appended at the catalog tail so deferred deep-sea indices
// 12–20 (twins / sixgills) stay stable. Call only after ensureDeepSea() has run.
let DOLPHIN_SP = -1;
const DOLPHIN_SPEC = {
  name: 'spinner dolphin', skinId: 95, len: [1.55, 2.05], sb: 0.78,
  top: [0.11, 0.36, 0.72], bot: [0.095, 0.38, 0.78], wid: [0.072, 0.34, 0.68], ped: 0.02,
  tail: [0.52, 0.44, 0.18], dorsal: [0.30, 0.52, 0.145, 2], anal: [0.55, 0.7, 0.0, 0],
  pect: [0.22, -0.02, 0.24, 0.42], eye: [0.085, 0.028, 0.017, 0.08],
  fin: [[0.42, 0.46, 0.50], [0.22, 0.26, 0.30]],
  // Cruise ~1.4 m/s, modest burst: reads as a living pod, not a chase loop.
  flukeH: 1, role: 6, cruise: 1.42, burst: 4.9, turn: 0.92, sep: 3.2, clear: 0.55,
  top_: 0.45, shy: 5.2, wander: 0.07, idle: 0.7, coh: 1.05, ali: 1.15, wag: 1.08,
  scull: 0.1, prey: 0, breach: 1
};
function registerDolphinSpecies() {
  if (DOLPHIN_SP >= 0) return DOLPHIN_SP;
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    if (FISH_SPECIES[i].name === 'spinner dolphin') { DOLPHIN_SP = i; return DOLPHIN_SP; }
  }
  // Never append before the deferred deep-sea pack — that would steal indices 12–20
  // (twins / sixgills) if something calls __wwDolphinSp during early boot.
  if (!globalThis.__wwDeepSeaReady && typeof document !== 'undefined') {
    const el = document.getElementById('ww-deferred-deep-sea');
    if (el) {
      try { (0, eval)(el.textContent); } catch (e) { /* leave ready false */ }
    }
  }
  if (!globalThis.__wwDeepSeaReady) return -1;
  if (typeof registerExtraMarineSpecies === 'function') registerExtraMarineSpecies();
  DOLPHIN_SP = FISH_SPECIES.length;
  FISH_SPECIES.push(DOLPHIN_SPEC);
  return DOLPHIN_SP;
}
globalThis.__wwDolphinSp = function () { return registerDolphinSpecies(); };

// TideGlass Phase C megafauna — catalog-tail after deep-sea + dolphin (stable skinIds).
let MANTA_SP = -1, WHALE_SP = -1;
const MANTA_SPEC = {
  name: 'reef manta', skinId: 96, shapeOf: 9,
  len: [1.85, 2.45], sb: 0.84, top: [0.05, 0.34, 0.72], bot: [0.045, 0.36, 0.78], wid: [0.58, 0.30, 0.55], ped: 0.018,
  tail: [0.15, 0.06, 0.92], dorsal: [0.42, 0.68, 0.015, 3], anal: [0.52, 0.7, 0.01, 3], pect: [0.18, 0.0, 0.42, 1.15],
  eye: [0.09, 0.035, 0.02, 0.18], fin: [[0.18, 0.16, 0.16], [0.42, 0.40, 0.38]],
  role: 5, cruise: 0.62, burst: 1.35, turn: 1.35, sep: 2.4, clear: 0.55, top_: 0.65, shy: 4.0,
  wander: 0.12, idle: 0.8, coh: 0.75, ali: 0.85, wag: 0.28, scull: 0.35, prey: 0
};
const WHALE_SPEC = {
  name: 'humpback pass', skinId: 97,
  len: [4.6, 5.8], sb: 0.8, top: [0.13, 0.38, 0.7], bot: [0.11, 0.4, 0.75], wid: [0.095, 0.36, 0.65], ped: 0.028,
  tail: [0.48, 0.55, 0.22], dorsal: [0.42, 0.58, 0.08, 2], anal: [0.6, 0.72, 0.0, 0],
  pect: [0.26, -0.03, 0.32, 0.55], eye: [0.1, 0.03, 0.02, 0.06],
  fin: [[0.28, 0.30, 0.34], [0.14, 0.16, 0.18]],
  // Surface pass + rare soft breach; mesh/motion only (no whale audio).
  flukeH: 1, role: 6, cruise: 1.05, burst: 2.6, turn: 0.55, sep: 6.5, clear: 0.85,
  top_: 0.55, shy: 8.0, wander: 0.04, idle: 0.75, coh: 0.9, ali: 1.0, wag: 0.95,
  scull: 0.08, prey: 0, breach: 1
};
function registerTideglassMega() {
  if (MANTA_SP >= 0) return { manta: MANTA_SP, whale: WHALE_SP };
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    if (FISH_SPECIES[i].name === 'reef manta') MANTA_SP = i;
    if (FISH_SPECIES[i].name === 'humpback pass') WHALE_SP = i;
  }
  if (MANTA_SP >= 0 && WHALE_SP >= 0) return { manta: MANTA_SP, whale: WHALE_SP };
  if (!globalThis.__wwDeepSeaReady && typeof document !== 'undefined') {
    const el = document.getElementById('ww-deferred-deep-sea');
    if (el) {
      try { (0, eval)(el.textContent); } catch (e) { /* leave ready false */ }
    }
  }
  if (!globalThis.__wwDeepSeaReady) return { manta: -1, whale: -1 };
  if (typeof registerExtraMarineSpecies === 'function') registerExtraMarineSpecies();
  registerDolphinSpecies();
  if (MANTA_SP < 0) { MANTA_SP = FISH_SPECIES.length; FISH_SPECIES.push(MANTA_SPEC); }
  if (WHALE_SP < 0) { WHALE_SP = FISH_SPECIES.length; FISH_SPECIES.push(WHALE_SPEC); }
  return { manta: MANTA_SP, whale: WHALE_SP };
}
globalThis.__wwTideglassMega = registerTideglassMega;

function fishProfile(sp, s) {
  const u = Math.min(Math.max(s / sp.sb, 0), 1);
  // The head swells from the snout to the deepest point; behind it the body draws in to the tail stalk.
  const f = (c, ped) => u < c[1] ? c[0] * Math.pow(Math.sin(1.5708 * u / c[1]), c[2])
    : ped + (c[0] - ped) * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow((u - c[1]) / (1 - c[1]), 1.15)));
  return { top: f(sp.top, sp.ped), bot: f(sp.bot, sp.ped), wid: f(sp.wid, sp.ped * 0.4) };
}
// Half-width of the body at a given height: the section is a lens, narrow at the back and the belly.
function fishHalfWidth(pr, y) {
  const sn = Math.max(-1, Math.min(1, y / (y > 0 ? pr.top : pr.bot)));
  const cs = Math.sqrt(1 - sn * sn);
  return pr.wid * cs * (0.7 + 0.3 * cs * cs);
}

// A fin is a sheet: rows of [x, y, z, u, v, sway], with one normal for the whole sheet.
function finSheet(m, rows, nrm, c0, c1) {
  const ids = [];
  for (const row of rows) {
    const r = [];
    for (const p of row) {
      const k = p[4];
      r.push(m.v(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2],
        c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k, p[5] || 0, FIN, p[3], p[4]));
    }
    ids.push(r);
  }
  for (let i = 0; i + 1 < ids.length; i++) {
    for (let k = 0; k + 1 < ids[i].length; k++) {
      m.tri(ids[i][k], ids[i + 1][k], ids[i][k + 1]);
      m.tri(ids[i][k + 1], ids[i + 1][k], ids[i + 1][k + 1]);
    }
  }
}

// Normals from the faces around each vertex, for a shape that was pushed about after it was made.
function faceNormals(m) {
  const P = m.pos, nv = P.length / 3, acc = new Float32Array(nv * 3);
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const o of [a, b, c]) { acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz; }
  }
  let outward = 0;
  for (let i = 0; i < nv * 3; i++) outward += acc[i] * P[i];
  const flip = outward < 0 ? -1 : 1;
  for (let i = 0; i < nv; i++) {
    const L = (Math.hypot(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]) || 1) * flip;
    m.nrm[i * 3] = acc[i * 3] / L; m.nrm[i * 3 + 1] = acc[i * 3 + 1] / L; m.nrm[i * 3 + 2] = acc[i * 3 + 2] / L;
  }
}

function makeFish(sp, lod) {
  const m = new Mesh();
  const rings = (sp.coarse ? [14, 8, 4] : [24, 11, 5])[lod];
  const sides = (sp.coarse ? [10, 6, 4] : [14, 8, 4])[lod];
  const X = (s) => 0.5 - s;

  // Body: rings of a lens-shaped section, closer together toward the head.
  const grid = [];
  const nose = m.v(0.5, 0, 0, 1, 0, 0, 1, 1, 1, 0, FISH, 0, 0);
  for (let i = 0; i <= rings; i++) {
    const s = sp.sb * (0.006 + 0.994 * Math.pow(i / rings, 1.35));
    const pr = fishProfile(sp, s);
    const row = [];
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2;
      const sn = Math.sin(a), cs = Math.cos(a);
      const y = sn * (sn > 0 ? pr.top : pr.bot);
      const z = pr.wid * cs * (0.7 + 0.3 * cs * cs);
      row.push(m.v(X(s), y, z, 0, sn, cs, 1, 1, 1, 0, FISH, s / sp.sb, sn));
    }
    grid.push(row);
  }
  const end = m.v(X(sp.sb) - 0.004, 0, 0, -1, 0, 0, 1, 1, 1, 0, FISH, 1, 0);
  for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides;
    m.tri(nose, grid[0][k1], grid[0][k]);
    m.tri(end, grid[rings][k], grid[rings][k1]);
    for (let i = 0; i < rings; i++) {
      m.tri(grid[i][k], grid[i][k1], grid[i + 1][k]);
      m.tri(grid[i][k1], grid[i + 1][k1], grid[i + 1][k]);
    }
  }
  // Normals from the faces, so the head and the tail stalk shade as the solid they are.
  faceNormals(m);

  const c0 = sp.fin[0], c1 = sp.fin[1];
  const side = [0, 0, 1];

  // Tail fin: a fan from the tail stalk. A deep fork leaves the middle rays short.
  // Cetaceans (flukeH) span left–right in Z with the sheet facing up.
  {
    const na = [12, 6, 2][lod], nr = [4, 2, 1][lod];
    const xb = X(sp.sb) + 0.012, Lf = 1 - sp.sb + 0.012;
    const flukeH = !!sp.flukeH;
    const rows = [];
    for (let ir = 0; ir <= nr; ir++) {
      const r = ir / nr, row = [];
      for (let ia = 0; ia <= na; ia++) {
        const v = -1 + 2 * ia / na, av = Math.abs(v);
        const len = Lf * (1 - sp.tail[0] * (1 - Math.pow(av, 1.6))) * (1 - sp.tail[2] * av * av * av);
        const a0 = v * sp.ped * 0.95, a1 = v * sp.tail[1] * 0.5;
        const span = a0 + (a1 - a0) * Math.pow(r, 0.72);
        if (flukeH) row.push([xb - len * r, span * 0.04, span, v * 0.5 + 0.5, r]);
        else row.push([xb - len * r, span, 0, v * 0.5 + 0.5, r]);
      }
      rows.push(row);
    }
    finSheet(m, rows, flukeH ? [0, 1, 0] : side, c0, c1);
  }

  // Dorsal and anal fins: a strip standing on the back and one hanging from the belly.
  const strip = (spec, sign) => {
    if (!spec || !(spec[2] > 0)) return;
    const n = [12, 5, 1][lod], nr = lod ? 1 : 2;
    const rows = [];
    for (let ir = 0; ir <= nr; ir++) {
      const r = ir / nr, row = [];
      for (let it = 0; it <= n; it++) {
        const t = it / n, s = spec[0] + (spec[1] - spec[0]) * t;
        const pr = fishProfile(sp, s);
        let h, lean = 0.35;
        if (spec[3] === 1) { h = 0.3 + 0.7 * Math.pow(t, 1.6); lean = 0.25 + 1.3 * t; }
        else if (spec[3] === 2) { h = 0.22 + 0.78 * Math.exp(-Math.pow((t - 0.1) / 0.13, 2)); lean = 0.7; }
        else if (spec[3] === 3) h = (0.72 + 0.28 * Math.sin(t * Math.PI)) * smooth01(0, 0.08, t) * (1 - 0.55 * smooth01(0.88, 1, t));
        else h = Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + 0.92 * t)), 0.6);
        h *= spec[2];
        const base = (sign > 0 ? pr.top : pr.bot) * 0.94;
        row.push([X(s) - h * lean * r, sign * (base + h * r), 0, t, r]);
      }
      rows.push(row);
    }
    finSheet(m, rows, side, c0, c1);
  };
  strip(sp.dorsal, 1);
  strip(sp.anal, -1);

  if (lod < 2) {
    // Pectoral fins: a fan on each flank behind the gill, held out and back. Pelvic fins below.
    const fan = (ax, ay, az, dx, dy, dz, len, spread, sway, nj) => {
      const dl = Math.hypot(dx, dy, dz);
      dx /= dl; dy /= dl; dz /= dl;
      // The fan opens in the plane of its direction and "up".
      let ex = -dy * dx, ey = 1 - dy * dy, ez = -dy * dz;
      const el = Math.hypot(ex, ey, ez) || 1;
      ex /= el; ey /= el; ez /= el;
      const nrm = [dy * ez - dz * ey, dz * ex - dx * ez, dx * ey - dy * ex];
      const rows = [];
      for (let ir = 0; ir <= 2; ir++) {
        const r = ir / 2, row = [];
        for (let j = 0; j <= nj; j++) {
          const u = j / nj, a = (u - 0.5) * 2 * spread;
          const L = len * (0.68 + 0.32 * Math.sin(Math.PI * (0.15 + 0.7 * u))) * r;
          const ca = Math.cos(a), sa = Math.sin(a);
          row.push([ax + (dx * ca + ex * sa) * L, ay + (dy * ca + ey * sa) * L, az + (dz * ca + ez * sa) * L, u + (sway === 1 ? 2 : 0), r, sway * r * r]);
        }
        rows.push(row);
      }
      finSheet(m, rows, nrm, c0, c1);
    };
    const pe = sp.pect, pr = fishProfile(sp, pe[0]);
    const pz = fishHalfWidth(pr, pe[1]) * 0.96;
    for (const sg of [-1, 1]) {
      // Fish pectorals are clear rowing film (sway === 1 → uv.x += 2). Cetacean
      // flippers are solid flesh; the clear discard path rainbow-sparks when the
      // leap rolls skin 95, so keep sway off the clear marker.
      fan(X(pe[0]), pe[1], sg * pz, -0.8, -0.3, sg * 0.55, pe[2], pe[3], sp.flukeH ? 0.35 : 1, lod ? 3 : 6);
      // Cetaceans have pectorals only — no pelvic pair under the belly.
      if (!lod && !sp.flukeH) {
        const pv = fishProfile(sp, pe[0] + 0.07);
        fan(X(pe[0] + 0.07), -pv.bot * 0.9, sg * pv.wid * 0.3, -0.75, -0.62, sg * 0.22, pe[2] * 0.62, 0.3, 0.35, 3);
      }
    }
    // Eyes: a shallow dome on each side of the head.
    const e = sp.eye, er = fishProfile(sp, e[0]);
    const ez = fishHalfWidth(er, e[1]);
    const seg = lod ? 6 : 12;
    for (const sg of [-1, 1]) {
      let nx = 0.22, ny = e[3], nz = sg * (1 - e[3] * 0.6);
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl; ny /= nl; nz /= nl;
      // Two directions across the eye.
      let tx = nz, ty = 0, tz = -nx;
      const tl = Math.hypot(tx, tz);
      tx /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const cx = X(e[0]), cy = e[1], cz = sg * (ez - e[2] * 0.2);
      const mid = m.v(cx + nx * e[2] * 0.26, cy + ny * e[2] * 0.26, cz + nz * e[2] * 0.26, nx, ny, nz, 1, 1, 1, 0, EYE, 0, 0);
      const ring = [];
      for (let k = 0; k < seg; k++) {
        const a = k / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const rx = tx * ca + bx * sa, ry = ty * ca + by * sa, rz = tz * ca + bz * sa;
        const qx = nx * 0.5 + rx * 0.85, qy = ny * 0.5 + ry * 0.85, qz = nz * 0.5 + rz * 0.85, ql = Math.hypot(qx, qy, qz);
        ring.push(m.v(cx + rx * e[2], cy + ry * e[2], cz + rz * e[2], qx / ql, qy / ql, qz / ql, 1, 1, 1, 0, EYE, 1, 0));
      }
      for (let k = 0; k < seg; k++) m.tri(mid, ring[k], ring[(k + 1) % seg]);
    }
  }
  return m;
}

// ---- The reef. Sizes in metres; the instance scale varies each piece.

function coralTube(m, pts, r0, r1, sides, col, t0, t1, sw, cap) {
  // A tapering branch with a rounded end. sw: how far it sways per metre of height.
  const sway = (p) => (sw || 0) * Math.max(p[1], 0);
  const d = tube(m, pts, sides, false, (u, ang, len, p) => {
    const t = t0 + (t1 - t0) * u, sh = 0.5 + 0.5 * t;
    return [r0 + (r1 - r0) * u, col[0] * sh, col[1] * sh, col[2] * sh, sway(p), CORAL, 0, t];
  });
  const e = pts[pts.length - 1], c = r1 * (cap == null ? 1 : cap), ring = m.pos.length / 3 - sides;
  const tip = m.v(e[0] + d[0] * c, e[1] + d[1] * c, e[2] + d[2] * c, d[0], d[1], d[2], col[0], col[1], col[2], sway(e), CORAL, 0, t1);
  for (let k = 0; k < sides; k++) m.tri(ring + k, tip, ring + (k + 1) % sides);
}

const CORAL_TONES = [
  // Muted underwater reef: ochre, rose, coral, olive, mauve, dusty peach — never neon.
  [0.62, 0.38, 0.22], [0.58, 0.30, 0.28], [0.66, 0.46, 0.24], [0.52, 0.28, 0.18],
  [0.44, 0.40, 0.22], [0.46, 0.34, 0.48], [0.55, 0.36, 0.34], [0.48, 0.42, 0.36],
  [0.60, 0.44, 0.30], [0.40, 0.34, 0.40], [0.52, 0.32, 0.26], [0.58, 0.48, 0.28]
];

// kind 0: forking branches. form 0 thin antlers, 1 blunt fingers, 2 soft sea fan (surge sway),
// 3 tall pillar, 4 soft whip/plume.
// kind 1: boulder with grooves. 2: table on a stalk. 3: mound a head grows on.
function makeCoral(kind, seed, lod, form) {
  const rnd = seeded(seed * 53 + 7);
  const m = new Mesh();
  // Boulders and tables keep to the browns and ochres; the branching kinds have the whole range.
  let col = CORAL_TONES[(rnd() * (kind ? 7 : CORAL_TONES.length)) | 0];
  if (kind === 0) {
    const fan = form === 2, finger = form === 1, pillar = form === 3, whip = form === 4;
    if (fan) {
      const fans = [[0.50, 0.24, 0.34], [0.58, 0.32, 0.20], [0.44, 0.30, 0.40], [0.54, 0.36, 0.26]];
      col = fans[(rnd() * fans.length) | 0];
    }
    const sides = [4, 3, 3][lod];
    const segs = finger ? 2 : whip ? [5, 3, 2][lod] : pillar ? [4, 3, 2][lod] : [3, 2, 1][lod];
    const depth = finger ? [1, 1, 0][lod] : fan ? [4, 3, 2][lod] : whip ? [2, 1, 0][lod] : pillar ? [1, 1, 0][lod] : [3, 2, 1][lod];
    const swayAmt = fan ? 0.16 : whip ? 0.22 : pillar ? 0.04 : 0;
    const grow = (p, d, len, rad, left, t) => {
      const pts = [p];
      let q = p, dir = d;
      for (let i = 1; i <= segs; i++) {
        dir = [dir[0] + (rnd() - 0.5) * (whip ? 0.45 : 0.3), dir[1] + 0.12 + (rnd() - 0.5) * 0.2, fan ? dir[2] * 0.5 : dir[2] + (rnd() - 0.5) * (whip ? 0.45 : 0.3)];
        const l = Math.hypot(dir[0], dir[1], dir[2]);
        dir = [dir[0] / l, dir[1] / l, dir[2] / l];
        q = [q[0] + dir[0] * len / segs, q[1] + dir[1] * len / segs, q[2] + dir[2] * len / segs];
        pts.push(q);
      }
      const t1 = t + (1 - t) / (left + 1);
      coralTube(m, pts, rad, rad * (left ? 0.72 : finger ? 0.8 : whip ? 0.35 : pillar ? 0.7 : 0.45), sides, col, t, t1, swayAmt);
      if (!left || pillar) return;
      const forks = whip ? 1 + (rnd() < 0.35 ? 1 : 0) : 2 + (!fan && rnd() < 0.45 ? 1 : 0);
      const turn = rnd() * 6.28;
      for (let f = 0; f < forks; f++) {
        const a = fan ? f * 3.1416 : turn + f / forks * 6.28, sp = 0.55 + rnd() * 0.35;
        // A direction tilted away from the parent, around it.
        let sx = dir[1], sy = -dir[0], sz = 0;
        if (Math.hypot(sx, sy) < 0.2) { sx = 1; sy = 0; }
        const sl = Math.hypot(sx, sy, sz);
        sx /= sl; sy /= sl;
        const ux = dir[1] * sz - dir[2] * sy, uy = dir[2] * sx - dir[0] * sz, uz = dir[0] * sy - dir[1] * sx;
        const nd = [dir[0] + (sx * Math.cos(a) + ux * Math.sin(a)) * sp, dir[1] + (sy * Math.cos(a) + uy * Math.sin(a)) * sp, dir[2] + (sz * Math.cos(a) + uz * Math.sin(a)) * sp];
        grow(q, nd, len * (0.66 + rnd() * 0.16), rad * (fan ? 0.8 : whip ? 0.65 : 0.72), left - 1, t1);
      }
    };
    if (pillar) {
      const stems = 3 + ((rnd() * 3) | 0);
      for (let i = 0; i < stems; i++) {
        const a = i / stems * 6.28 + rnd() * 0.4, off = 0.02 + rnd() * 0.06;
        grow([Math.cos(a) * off, -0.04, Math.sin(a) * off], [Math.cos(a) * 0.15, 1, Math.sin(a) * 0.15], 0.28 + rnd() * 0.14, 0.04 + rnd() * 0.02, 0, 0);
      }
    } else if (whip) {
      col = [[0.55, 0.22, 0.38], [0.48, 0.28, 0.44], [0.62, 0.30, 0.28]][(rnd() * 3) | 0];
      const stems = 5 + ((rnd() * 4) | 0);
      for (let i = 0; i < stems; i++) {
        const a = rnd() * 6.28, off = rnd() * 0.08;
        grow([Math.cos(a) * off, -0.03, Math.sin(a) * off], [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.22 + rnd() * 0.16, 0.01 + rnd() * 0.006, depth, 0);
      }
    } else {
      const stems = fan ? 3 : finger ? 13 + ((rnd() * 6) | 0) : 9 + ((rnd() * 5) | 0);
      for (let i = 0; i < stems; i++) {
        const a = fan ? (i - 1) * 0.5 + 1.5708 : i / stems * 6.28 + rnd() * 0.6, lean = fan ? 1 : 0.35 + rnd() * 0.5;
        const off = fan ? 0.01 : finger ? rnd() * 0.16 : 0.03 + rnd() * 0.1;
        const from = [Math.cos(a) * off, -0.03, fan ? 0 : Math.sin(a) * off];
        if (fan) grow(from, [Math.cos(a), 1.6, 0], 0.2 + rnd() * 0.06, 0.013, depth, 0);
        else if (finger) grow(from, [Math.cos(a) * lean * (0.3 + off * 5), 1, Math.sin(a) * lean * (0.3 + off * 5)], 0.09 + rnd() * 0.07, 0.03 + rnd() * 0.012, depth, 0);
        else grow(from, [Math.cos(a) * lean, 1, Math.sin(a) * lean], 0.13 + rnd() * 0.07, 0.016 + rnd() * 0.006, depth, 0);
      }
    }
  } else if (kind === 1) {
    const s = icosphere([3, 2, 1][lod], 0.5, [1, 1, 1]);
    const p1 = rnd() * 6, p2 = rnd() * 6, p3 = rnd() * 6;
    for (let i = 0; i < s.pos.length / 3; i++) {
      let x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      const lump = 1 + 0.14 * Math.sin(x * 7 + p1) * Math.sin(z * 6 + p2) + 0.1 * Math.sin(y * 9 + x * 4 + p3);
      // Below its widest it draws in, so it sits on whatever is under it without a lip.
      const tuck = y > 0 ? lump : 1 + y * 1.2;
      x *= tuck; z *= tuck;
      y = y > 0 ? y * 0.72 * lump : y * 0.3;
      const sh = 0.55 + 0.45 * smooth01(-0.1, 0.3, y);
      const ny = s.nrm[i * 3 + 1] * 1.4, nl = Math.hypot(s.nrm[i * 3], ny, s.nrm[i * 3 + 2]);
      m.v(x, y, z, s.nrm[i * 3] / nl, ny / nl, s.nrm[i * 3 + 2] / nl, col[0] * sh, col[1] * sh, col[2] * sh, 0, CORAL, 1, 0);
    }
    for (let i = 0; i < s.idx.length; i++) m.idx.push(s.idx[i]);
  } else if (kind === 3) {
    // The mound a coral head grows on. One unit across the base, half a unit high.
    // It is old coral, grown and broken and overgrown, so it is knobs and hollows at every size.
    const s = icosphere([4, 3, 2][lod], 1, [1, 1, 1]);
    const o = rnd() * 40;
    const rock = [0.56, 0.42, 0.28];
    for (let i = 0; i < s.pos.length / 3; i++) {
      let x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      const lump = 0.74 + 0.34 * vnoise(x * 1.7 + o, z * 1.7 + y * 1.3) + 0.22 * vnoise(x * 4.3 + y * 2.1 + o, z * 4.3 - y * 1.7) + 0.1 * vnoise(x * 11 + y * 5, z * 11 - y * 4 + o);
      x *= lump; z *= lump;
      y = y > 0 ? y * 0.5 * lump : y * 0.12;
      const sh = 0.5 + 0.5 * smooth01(-0.05, 0.3, y);
      m.v(x, y, z, 0, 1, 0, rock[0] * sh, rock[1] * sh, rock[2] * sh, 0, CORAL, 4, 0);
    }
    for (let i = 0; i < s.idx.length; i++) m.idx.push(s.idx[i]);
    faceNormals(m);
  } else {
    // A plate, thick at the middle where it joins a short stalk and thin at the rim.
    const na = [36, 16, 8][lod], nr = [6, 3, 2][lod];
    const R = 0.5, h = 0.2 + rnd() * 0.1, ph = rnd() * 6, ph2 = rnd() * 6, ph3 = rnd() * 6;
    coralTube(m, [[0, -0.05, 0], [0.01, h * 0.5, 0], [0, h - 0.04, 0]], 0.1, 0.17, [6, 5, 4][lod], col, 0, 0.3, 0, 0);
    for (const sg of [1, -1]) {
      const rows = [];
      for (let ir = 0; ir <= nr; ir++) {
        const row = [];
        for (let ia = 0; ia <= na; ia++) {
          const a = ia / na * 6.2832, rr = ir / nr;
          const rim = R * (0.8 + 0.13 * Math.sin(3 * a + ph) + 0.07 * Math.sin(7 * a + ph2) + 0.035 * Math.sin(13 * a + ph3));
          const wave = 0.02 * Math.sin(5 * a + ph2) * rr;
          const y = h + 0.05 * rr * rr + wave + (sg > 0 ? 0.01 : -0.012 - 0.17 * Math.pow(1 - rr, 1.3));
          const sh = sg > 0 ? 0.78 + 0.22 * rr : 0.34 + 0.2 * rr;
          const ca = Math.cos(a), sa = Math.sin(a);
          const nx = sg > 0 ? -ca * 0.1 : ca * 0.5, nz = sg > 0 ? -sa * 0.1 : sa * 0.5, ny = sg > 0 ? 1 : -0.85, nl = Math.hypot(nx, ny, nz);
          row.push(m.v(ca * rim * rr, y, sa * rim * rr, nx / nl, ny / nl, nz / nl, col[0] * sh, col[1] * sh, col[2] * sh, 0, CORAL, 2, rr));
        }
        rows.push(row);
      }
      for (let ir = 0; ir < nr; ir++) {
        for (let ia = 0; ia < na; ia++) {
          m.tri(rows[ir][ia], rows[ir + 1][ia], rows[ir][ia + 1]);
          m.tri(rows[ir][ia + 1], rows[ir + 1][ia], rows[ir + 1][ia + 1]);
        }
      }
    }
  }
  return m;
}

// A sea anemone: a squat column all but hidden under a crown of tentacles that lean with the surge.
function makeAnemone(seed, lod) {
  const rnd = seeded(seed * 71 + 3);
  const m = new Mesh();
  const base = [0.40, 0.17, 0.32], tent = [0.50, 0.38, 0.20], tip = [0.80, 0.72, 0.56];
  coralTube(m, [[0, -0.04, 0], [0, 0.005, 0], [0, 0.03, 0]], 0.12, 0.16, lod ? 6 : 12, base, 0.6, 1, 0, 0.1);
  for (let i = 0; i < m.uv.length; i += 2) m.uv[i] = 3;
  const n = lod ? 80 : 230;
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.2832, rr = Math.pow(rnd(), 0.4) * 0.17;
    const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr;
    const len = 0.07 + rnd() * 0.07, out = 0.25 + rr * 8, bow = (rnd() - 0.5) * 0.02;
    const first = m.pos.length / 3;
    const pts = [];
    for (let j = 0; j <= (lod ? 2 : 4); j++) {
      const t = j / (lod ? 2 : 4), d = len * 0.55 * out * t * t + bow * Math.sin(t * 3.1416);
      pts.push([ox + Math.cos(a) * d - Math.sin(a) * bow * t, 0.025 + len * t * (1 - 0.35 * t * rr * 5), oz + Math.sin(a) * d + Math.cos(a) * bow * t]);
    }
    coralTube(m, pts, 0.007, 0.005, lod ? 3 : 5, [1, 1, 1], 0, 1);
    for (let k = first; k < m.pos.length / 3; k++) {
      const t = Math.min(1, Math.max(0, (m.pos[k * 3 + 1] - 0.025) / len));
      m.col[k * 3] = tent[0] + (tip[0] - tent[0]) * t * t;
      m.col[k * 3 + 1] = tent[1] + (tip[1] - tent[1]) * t * t;
      m.col[k * 3 + 2] = tent[2] + (tip[2] - tent[2]) * t * t;
      m.sway[k] = t * t * 0.035;
      m.uv[k * 2] = 3;
    }
  }
  return m;
}

// Seagrass (seed%3).
function makeSeagrass(seed, lod) {
  const rnd = seeded(seed * 37 + 11);
  const m = new Mesh();
  const form = seed % 3, blades = lod ? 8 : 16, segs = lod ? 3 : 6;
  for (let b = 0; b < blades; b++) {
    const a = rnd() * 6.2832, r0 = rnd() * 0.09;
    const h = 0.28 + rnd() * 0.42, w = (lod ? 0.015 : 0.009) + rnd() * 0.005 + form * 0.003;
    const lean = 0.12 + rnd() * 0.42, la = rnd() * 6.2832;
    const fx = Math.cos(a), fz = Math.sin(a);
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const cx = Math.cos(a) * r0 + Math.cos(la) * lean * h * t * t;
      const cz = Math.sin(a) * r0 + Math.sin(la) * lean * h * t * t;
      const ww = w * (1 - 0.55 * t * t * t);
      const g = 0.75 + rnd() * 0.3;
      const c = [(0.03 + 0.1 * t) * g, (0.16 + 0.22 * t) * g, (0.05 + 0.05 * t) * g];
      const sw = t * t * (0.3 + form * 0.05);
      const l = m.v(cx - fz * ww, h * t - 0.02, cz + fx * ww, fx, 0.15, fz, c[0], c[1], c[2], sw, LEAF, -1, t);
      const r = m.v(cx + fz * ww, h * t - 0.02, cz - fx * ww, fx, 0.15, fz, c[0], c[1], c[2], sw, LEAF, 1, t);
      if (prev) { m.tri(prev[0], l, prev[1]); m.tri(prev[1], l, r); }
      prev = [l, r];
    }
  }
  return m;
}

// Flow weed (seed%3).
function makeFlowingWeed(seed, lod) {
  const rnd = seeded(seed * 53 + 29);
  const m = new Mesh();
  const form = seed % 3, strands = lod ? 4 : 8, segs = lod ? 4 : 8;
  for (let s = 0; s < strands; s++) {
    const a0 = rnd() * 6.2832, leanA = a0 + (rnd() - 0.5) * 0.8;
    const h = 0.55 + rnd() * 0.95, w0 = 0.018 + rnd() * 0.022 + form * 0.006;
    const curl = 0.12 + rnd() * 0.28;
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bend = curl * t * t;
      const cx = Math.cos(leanA) * bend * h, cz = Math.sin(leanA) * bend * h;
      const ww = w0 * (1 - 0.6 * t);
      const g = 0.65 + rnd() * 0.4;
      const c = [0.03 * g, (0.2 + 0.32 * t) * g, (0.1 + 0.08 * t) * g];
      const sw = t * t * (0.45 + 0.16 * rnd());
      const fx = Math.cos(a0), fz = Math.sin(a0);
      const l = m.v(cx - fz * ww, h * t - 0.015, cz + fx * ww, fx, 0.25, fz, c[0], c[1], c[2], sw, LEAF, -1, t);
      const r = m.v(cx + fz * ww, h * t - 0.015, cz - fx * ww, fx, 0.25, fz, c[0], c[1], c[2], sw, LEAF, 1, t);
      if (prev) { m.tri(prev[0], l, prev[1]); m.tri(prev[1], l, r); }
      prev = [l, r];
    }
  }
  return m;
}

// Underwater climbing vine: spiral stipe + leaflets. Sits on submerged rock / reef
// (never dry beach) — the "vines growing up" that used to sit on shoreline sand.
function makeSeaVine(seed, lod) {
  const rnd = seeded(seed * 71 + 13);
  const m = new Mesh();
  const H = 0.95 + rnd() * 1.35;
  const turns = 1.1 + rnd() * 1.6;
  const rad = 0.05 + rnd() * 0.09;
  const rings = lod ? 8 : 12;
  const stipe = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const a = t * turns * 6.2832;
    stipe.push([Math.cos(a) * rad * (0.5 + 0.55 * t), H * t - 0.03, Math.sin(a) * rad * (0.5 + 0.55 * t)]);
  }
  coralTube(m, stipe, 0.018, 0.01, lod ? 4 : 6, [0.1, 0.26, 0.12], 0, 1, 0.2, 0.55);
  for (let k = 0; k < m.pos.length / 3; k++) {
    m.uv[k * 2] = 3;
    m.sway[k] = Math.max(m.sway[k], Math.max(0, m.pos[k * 3 + 1]) / H * 0.28);
  }
  const nLeaf = lod ? 8 : 16;
  for (let i = 0; i < nLeaf; i++) {
    const t = 0.1 + rnd() * 0.85;
    const a = t * turns * 6.2832;
    const px = Math.cos(a) * rad * (0.5 + 0.55 * t);
    const pz = Math.sin(a) * rad * (0.5 + 0.55 * t);
    const py = H * t;
    const g = 0.7 + rnd() * 0.35;
    const c = [0.04 * g, (0.22 + 0.2 * t) * g, 0.08 * g];
    const side = rnd() < 0.5 ? -1 : 1;
    const lw = 0.07 + rnd() * 0.1, lh = 0.015 + rnd() * 0.012;
    const dx = Math.cos(a + side) * 0.55, dz = Math.sin(a + side) * 0.55;
    const sw = t * t * 0.3;
    const fx = dx, fz = dz;
    const L = Math.hypot(fx, fz) || 1;
    const nx = fx / L, nz = fz / L;
    const l = m.v(px - nz * lh, py, pz + nx * lh, nx, 0.3, nz, c[0], c[1], c[2], sw, LEAF, -1, t);
    const tip = m.v(px + nx * lw, py + 0.02, pz + nz * lw, nx, 0.35, nz, c[0] * 1.05, c[1] * 1.1, c[2], sw * 1.1, LEAF, 0, t + 0.05);
    const r = m.v(px + nz * lh, py, pz - nx * lh, nx, 0.3, nz, c[0], c[1], c[2], sw, LEAF, 1, t);
    m.tri(l, tip, r);
  }
  return m;
}

// Tall kelp / vine: stipe + ribbon blades. Vertex sway grows with height (along-length bend
// is finished in the meshPlace underwater current path).
function makeKelp(seed, lod) {
  const rnd = seeded(seed * 91 + 19);
  const m = new Mesh();
  const blades = lod ? 3 : 6, segs = lod ? 5 : 10;
  const h = 1.7 + rnd() * 2.2;
  // Central stipe.
  const stipe = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    stipe.push([(rnd() - 0.5) * 0.025 * t, h * t - 0.04, (rnd() - 0.5) * 0.025 * t]);
  }
  coralTube(m, stipe, 0.028, 0.012, lod ? 4 : 6, [0.12, 0.28, 0.1], 0, 1, 0.22, 0.5);
  for (let k = 0; k < m.pos.length / 3; k++) {
    m.uv[k * 2] = 3;
    m.sway[k] = Math.max(m.sway[k], Math.max(0, m.pos[k * 3 + 1]) / h * 0.32);
  }
  for (let b = 0; b < blades; b++) {
    const a = b / blades * 6.2832 + rnd() * 0.45, lean = 0.18 + rnd() * 0.42;
    let prev = null;
    const bh = h * (0.55 + rnd() * 0.42), w0 = 0.045 + rnd() * 0.035;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const cx = Math.cos(a) * lean * t * t * bh * 0.18, cz = Math.sin(a) * lean * t * t * bh * 0.18;
      const ww = w0 * (1 - 0.55 * t);
      const g = 0.7 + rnd() * 0.35;
      const c = [0.04 * g, (0.22 + 0.3 * t) * g, 0.08 * g];
      const sw = t * t * 0.48;
      const fx = Math.cos(a), fz = Math.sin(a);
      const l = m.v(cx - fz * ww, bh * t - 0.02, cz + fx * ww, fx, 0.2, fz, c[0], c[1], c[2], sw, LEAF, -1, t);
      const r = m.v(cx + fz * ww, bh * t - 0.02, cz - fx * ww, fx, 0.2, fz, c[0], c[1], c[2], sw, LEAF, 1, t);
      if (prev) { m.tri(prev[0], l, prev[1]); m.tri(prev[1], l, r); }
      prev = [l, r];
    }
  }
  return m;
}

// Aged 1800s shipwreck: broken hull, ribs, deck stubs, bowsprit — partially buried via plant y offset.
// Soft coral / kelp colonise it at plant time; kind 9 reads as dark timber in the mesh shader.
function makeWreck(seed, lod) {
  const rnd = seeded(seed * 113 + 5);
  const m = new Mesh();
  const wood = [0.28, 0.2, 0.12], dark = [0.16, 0.12, 0.08], algae = [0.22, 0.32, 0.2];
  const rust = [0.34, 0.22, 0.12], encrust = [0.3, 0.36, 0.28];
  const sides = lod ? 6 : 10, rings = lod ? 5 : 9;
  // Hull shell: elongated half-tube, crushed on one side — brig / schooner silhouette.
  const grid = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings, x = (u - 0.5) * 3.6;
    const row = [];
    for (let k = 0; k <= sides; k++) {
      const a = -0.15 + k / sides * (Math.PI + 0.3);
      let r = 0.55 + 0.12 * Math.sin(u * 6.28) + 0.08 * Math.sin(a * 3 + seed);
      if (u > 0.72) r *= 1 - (u - 0.72) * 2.2; // broken stern
      if (u < 0.12) r *= 0.55 + u * 4;
      const y = Math.sin(a) * r, z = -Math.cos(a) * r * (0.7 + 0.3 * (1 - Math.abs(u - 0.5)));
      const crush = u > 0.35 && u < 0.55 && a > 1.2 ? 0.55 : 1;
      const pick = rnd();
      const col = pick < 0.14 ? algae : pick < 0.22 ? encrust : pick < 0.32 ? rust : pick < 0.55 ? dark : wood;
      const sh = 0.65 + 0.35 * sat(y + 0.2);
      row.push(m.v(x, y * crush + 0.15, z, Math.sin(a), Math.cos(a) * 0.4, -Math.cos(a), col[0] * sh, col[1] * sh, col[2] * sh, 0, 9, u, a / Math.PI));
    }
    grid.push(row);
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < sides; k++) {
      m.tri(grid[i][k], grid[i + 1][k], grid[i][k + 1]);
      m.tri(grid[i][k + 1], grid[i + 1][k], grid[i + 1][k + 1]);
    }
  }
  // Ribs across the hold.
  const ribN = lod ? 3 : 6;
  for (let i = 0; i < ribN; i++) {
    const u = 0.18 + i / ribN * 0.55, x = (u - 0.5) * 3.2;
    coralTube(m, [[x, 0.05, -0.35], [x, 0.55, 0], [x, 0.08, 0.35]], 0.04, 0.03, lod ? 4 : 6, dark, 0, 1, 0, 0.2);
  }
  // Mast stump + broken bowsprit (near LOD only).
  if (!lod) {
    coralTube(m, [[0.1, 0.2, 0], [0.12, 1.1, 0.02], [0.08, 1.6, -0.01]], 0.07, 0.035, 6, wood, 0, 1, 0, 0.5);
    coralTube(m, [[-1.55, 0.25, 0], [-1.9, 0.55, 0.05], [-2.25, 0.35, 0.02]], 0.045, 0.02, 5, dark, 0, 1, 0, 0.35);
    // Deck beam stubs along the gunwales.
    for (let i = 0; i < 4; i++) {
      const u = 0.2 + i * 0.18, x = (u - 0.5) * 3.0;
      coralTube(m, [[x, 0.45, -0.4], [x, 0.55, 0], [x, 0.42, 0.38]], 0.03, 0.025, 4, wood, 0, 1, 0, 0.15);
    }
  }
  faceNormals(m);
  return m;
}

// Biome weight helpers for underwater planting (0..1). Zones run reef garden → wall →
// kelp shelf → mid deep → abyss. Depth gates keep life out of the wrong band.
function reefBiome(x, z, bed) {
  const crest = Math.exp(-((x - 196) * (x - 196)) / 1100 - ((z + 2) * (z + 2)) / 5200);
  const wall = Math.exp(-((x - 218) * (x - 218)) / 900 - ((z + 2) * (z + 2)) / 4800);
  const shelf = Math.exp(-((x + 120) * (x + 120)) / 7000 - ((z - 80) * (z - 80)) / 5200)
    + Math.exp(-((x - 40) * (x - 40)) / 8000 - ((z - 170) * (z - 170)) / 4200);
  const basin = Math.exp(-((x - 310) * (x - 310)) / 30000 - ((z + 190) * (z + 190)) / 26000);
  const mount = Math.exp(-((x - 340) * (x - 340)) / 2800 - ((z + 210) * (z + 210)) / 2400)
    + Math.exp(-((x - 290) * (x - 290)) / 2200 - ((z + 250) * (z + 250)) / 2000);
  const shallow = sat((-bed - 0.6) / 2.2) * sat((3.2 + bed) / 2.4);
  const garden = crest * shallow;
  const drop = wall * sat((-bed - 2.5) / 4.0);
  const kelp = sat(shelf) * sat((-bed - 1.8) / 3.5) * sat((8.5 + bed) / 4.0);
  const deep = sat((-bed - 7.0) / 6.0) * (0.35 + 0.65 * basin) * sat((16 + bed) / 8.0);
  const abyss = sat((-bed - 12.0) / 8.0) * (0.4 + 0.6 * basin + 0.5 * mount);
  return { garden: garden, wall: drop, kelp: kelp, deep: deep, abyss: abyss, crest: crest };
}

// Where the reef grows. Biome zones: shallow coral garden, reef-wall drop-off,
// kelp rocky shelf, deep basin, abyss soft coral, and 1800s wreck habitats.
// Returns fish homes + blocks + bubbles + wrecks.
function plantReef(world, scatter, q) {
  const rnd = seeded(4401);
  const forms = (f, list) => list.map((s) => scatter.proto([makeCoral(0, s, 0, f), makeCoral(0, s, 1, f), makeCoral(0, s, 2, f)], 0.5, [9, 26]));
  const branch = forms(0, [1, 2, 3]), finger = forms(1, [11, 12]), fans = forms(2, [13, 14]);
  const pillar = forms(3, [21, 22]), whip = forms(4, [23, 24, 25]);
  const dome = [4, 5, 6].map((s) => scatter.proto([makeCoral(1, s, 0), makeCoral(1, s, 1), makeCoral(1, s, 2)], 0.6, [10, 30]));
  const table = [7, 8].map((s) => scatter.proto([makeCoral(2, s, 0), makeCoral(2, s, 1), makeCoral(2, s, 2)], 0.6, [10, 30]));
  const mound = [9, 10].map((s) => scatter.proto([makeCoral(3, s, 0), makeCoral(3, s, 1), makeCoral(3, s, 2)], 1.2, [14, 40]));
  const anem = scatter.proto([makeAnemone(1, 0), makeAnemone(1, 1)], 0.25, [5]);
  const grass = [1, 2, 3, 4].map((s) => scatter.proto([makeSeagrass(s, 0), makeSeagrass(s, 1)], 0.5, [8]));
  const flow = [1, 2, 3, 5].map((s) => scatter.proto([makeFlowingWeed(s, 0), makeFlowingWeed(s, 1)], 0.7, [12, 28]));
  const seaVine = [2, 6, 9, 14].map((s) => scatter.proto([makeSeaVine(s, 0), makeSeaVine(s, 1)], 0.95, [14, 32]));
  const kelpN = Math.max(8, Math.round((q.reef || 40) * 1.15));
  const kelp = [1, 2, 3, 4, 5].map((s) => scatter.proto([makeKelp(s, 0), makeKelp(s, 1)], 1.25, [18, 40]));
  const wreckA = scatter.proto([makeWreck(1, 0), makeWreck(1, 1)], 3.2, [40, 90]);
  const wreckB = scatter.proto([makeWreck(7, 0), makeWreck(7, 1)], 3.4, [42, 95]);
  const heads = [], blocks = [], sand = [], bubbles = [], wrecks = [];
  const reefBudget = Math.round(q.reef * 1.15);
  for (let i = 0; i < 11000 && heads.length < reefBudget; i++) {
    const x = 20 + rnd() * 260, z = (rnd() - 0.5) * 260;
    const bed = fieldSample(world, x, z);
    if (bed > -0.85 || bed < -9.5 || fieldSlope(world, x, z) > 0.55) continue;
    const bio = reefBiome(x, z, bed);
    const chance = 0.08 + 0.75 * bio.garden + 0.55 * bio.wall + 0.25 * bio.kelp + 0.12 * bio.deep;
    if (rnd() > chance) continue;
    let ok = true;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < (bio.wall > 0.4 ? 4.2 : 5.5)) { ok = false; break; }
    if (!ok) continue;
    const r = 1.0 + rnd() * (bio.wall > 0.35 ? 1.2 : 1.5);
    const head = { x: x, z: z, bed: bed, r: r, top: bed + 0.4, anemone: null, branchy: false, biome: bio };
    // The mound first, no taller than the water allows; the living coral grows over it and around its foot.
    const mr = r * 0.8, mh = Math.min(0.5 * mr, -bed - 0.55), msy = mh / Math.max(0.5 * mr, 0.05), br = mr * 1.12;
    const mg = 0.75 + rnd() * 0.3;
    scatter.add(mound[(rnd() * 2) | 0], x, bed - 0.03, z, rnd() * 6.28, mr, [mg, mg, mg], msy);
    const ms = (br * br + mh * mh) / (2 * Math.max(mh, 0.05));
    blocks.push(x, bed + mh * 1.06 - ms, z, ms);
    head.top = bed + mh;
    const pieces = 12 + ((rnd() * (bio.garden > 0.4 ? 16 : 10)) | 0);
    for (let k = 0; k < pieces; k++) {
      const a = rnd() * 6.2832, d = Math.sqrt(rnd()) * r, dn = d / Math.max(mr, 0.1);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      let pb = fieldSample(world, px, pz);
      if (dn < 0.97) pb = Math.max(pb, bed + mh * Math.sqrt(Math.max(0, 1 - dn * dn)) * 0.82 - 0.03);
      if (pb > -0.45) continue;
      const pick = rnd();
      // Nothing grows up through the surface: the shallower the bed, the smaller the piece.
      const room = Math.min(1, (-pb - 0.25) / 0.9);
      // Per-piece tint: warm/cool shift within a muted band so heads read as mixed colonies.
      const warm = rnd();
      const tint = [
        0.72 + rnd() * 0.28 + warm * 0.08,
        0.68 + rnd() * 0.26 - warm * 0.04,
        0.62 + rnd() * 0.28 - warm * 0.1
      ];
      if (bio.wall > 0.45 && pick < 0.35) {
        const sc = (0.7 + rnd() * 0.8) * room;
        scatter.add(pillar[(rnd() * 2) | 0], px, pb, pz, rnd() * 6.28, sc, tint, 1.1 + rnd() * 0.5);
        blocks.push(px, pb + 0.35 * sc, pz, 0.22 * sc);
        head.top = Math.max(head.top, pb + 0.7 * sc);
        head.branchy = true;
      } else if (pick < 0.48) {
        const sc = (0.6 + rnd() * 0.7) * room;
        let which;
        if (pick < 0.14) which = branch[(rnd() * 3) | 0];
        else if (pick < 0.26) which = finger[(rnd() * 2) | 0];
        else if (pick < 0.38) which = fans[(rnd() * 2) | 0];
        else which = whip[(rnd() * 3) | 0];
        scatter.add(which, px, pb, pz, rnd() * 6.28, sc, tint, 0.8 + rnd() * 0.4);
        blocks.push(px, pb + 0.2 * sc, pz, 0.26 * sc);
        head.top = Math.max(head.top, pb + 0.45 * sc);
        if (pick < 0.14 || pick >= 0.38) head.branchy = true;
      } else if (pick < 0.82) {
        const sc = (0.35 + rnd() * 0.75) * room;
        scatter.add(dome[(rnd() * 3) | 0], px, pb - 0.03 * sc, pz, rnd() * 6.28, sc, tint, 0.8 + rnd() * 0.5);
        blocks.push(px, pb + 0.1 * sc, pz, 0.46 * sc);
        head.top = Math.max(head.top, pb + 0.4 * sc);
      } else {
        const sc = (0.7 + rnd() * 0.9) * room;
        scatter.add(table[(rnd() * 2) | 0], px, pb, pz, rnd() * 6.28, sc, tint, 1);
        blocks.push(px, pb + 0.2 * sc, pz, 0.36 * sc);
        head.top = Math.max(head.top, pb + 0.3 * sc);
      }
    }
    if (rnd() < 0.45) {
      // On the sand at the foot of the mound, clear of it.
      const a = rnd() * 6.2832, px = x + Math.cos(a) * r * 1.08, pz = z + Math.sin(a) * r * 1.08, pb = fieldSample(world, px, pz);
      if (pb < -0.9) {
        const sc = 1 + rnd() * 0.8;
        scatter.add(anem, px, pb, pz, rnd() * 6.28, sc, [0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2], 1);
        head.anemone = [px, pb + 0.15 * sc, pz];
      }
    }
    if (rnd() < 0.2 + 0.35 * bio.garden) bubbles.push(x, Math.min(head.top + 0.15, -0.35), z);
    heads.push(head);
  }
  // Kelp forest on rocky shelves (current-driven sway via mesh sway weights).
  let kelps = 0;
  for (let i = 0; i < kelpN * 22 && kelps < kelpN; i++) {
    const x = -180 + rnd() * 220, z = -40 + rnd() * 240;
    const bed = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
    const bio = reefBiome(x, z, bed);
    if (bio.kelp < 0.14 || bed > -1.6 || bed < -7.5 || sl > 0.55) continue;
    let near = false;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < h.r + 1.0) { near = true; break; }
    if (near) continue;
    const sc = 0.9 + rnd() * 0.85;
    scatter.add(kelp[(rnd() * kelp.length) | 0], x, bed, z, rnd() * 6.28, sc, [0.85 + rnd() * 0.25, 1, 0.8 + rnd() * 0.2], 1);
    blocks.push(x, bed + 0.7 * sc, z, 0.18 * sc);
    if (rnd() < 0.4) bubbles.push(x, bed + 1.1 * sc, z);
    // Satellite stipes for denser shelf thickets.
    if (rnd() < 0.55 && kelps + 1 < kelpN) {
      const a = rnd() * 6.28, d = 0.45 + rnd() * 1.1;
      const x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d;
      const b2 = fieldSample(world, x2, z2);
      if (b2 < -1.7 && b2 > -7.2 && fieldSlope(world, x2, z2) < 0.55) {
        const sc2 = sc * (0.55 + rnd() * 0.45);
        scatter.add(kelp[(rnd() * kelp.length) | 0], x2, b2, z2, rnd() * 6.28, sc2, [0.85 + rnd() * 0.2, 1, 0.8 + rnd() * 0.15], 1);
        blocks.push(x2, b2 + 0.6 * sc2, z2, 0.15 * sc2);
        kelps++;
      }
    }
    kelps++;
  }
  // Sea vines climb submerged rock / reef feet — upward growth stays underwater, off dry sand.
  let vinesUw = 0;
  const vineBudget = Math.max(10, Math.round((q.reef || 40) * 1.4));
  for (let i = 0; i < vineBudget * 28 && vinesUw < vineBudget; i++) {
    const nearReef = rnd() < 0.62;
    const x = nearReef ? 40 + rnd() * 220 : -160 + rnd() * 200;
    const z = nearReef ? (rnd() - 0.5) * 220 : -30 + rnd() * 220;
    const bed = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
    // Fully submerged only — never dry beach / intertidal sand.
    if (bed > -0.95 || bed < -7.5 || sl > 0.62) continue;
    const bio = reefBiome(x, z, bed);
    const chance = 0.15 + 0.55 * bio.garden + 0.4 * bio.wall + 0.35 * bio.kelp;
    if (rnd() > chance) continue;
    let host = false;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < h.r + 2.4 && Math.hypot(h.x - x, h.z - z) > h.r * 0.35) { host = true; break; }
    if (!nearReef && bio.kelp < 0.2 && !host) continue;
    if (nearReef && !host && bio.garden < 0.2 && bio.wall < 0.25) continue;
    const sc = 0.85 + rnd() * 0.9;
    const tint = [0.8 + rnd() * 0.25, 0.95 + rnd() * 0.2, 0.75 + rnd() * 0.2];
    scatter.add(seaVine[(rnd() * seaVine.length) | 0], x, bed, z, rnd() * 6.28, sc, tint, 1);
    blocks.push(x, bed + 0.45 * sc, z, 0.14 * sc);
    vinesUw++;
  }
  // Flowing seaweed ribbons in lagoon / reef shallows (current sway).
  let flows = 0;
  const flowBudget = Math.max(28, Math.round((q.seagrass || 1000) * 0.34));
  for (let i = 0; i < flowBudget * 16 && flows < flowBudget; i++) {
    const x = 25 + rnd() * 200, z = (rnd() - 0.5) * 210;
    const bed = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
    if (bed > -0.7 || bed < -4.2 || sl > 0.4) continue;
    if (fieldDamp(world, x, z) > 0.6) continue;
    const patch = vnoise(x * 0.05 + 4.2, z * 0.05);
    if (patch < 0.32) continue;
    let near = false;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < h.r + 0.4) { near = true; break; }
    if (near) continue;
    const sc = 0.75 + rnd() * 0.85;
    scatter.add(flow[(rnd() * flow.length) | 0], x, bed, z, rnd() * 6.28, sc, [0.85 + rnd() * 0.25, 1, 0.8 + rnd() * 0.2], 1);
    if (rnd() < 0.45 && flows + 1 < flowBudget) {
      const a = rnd() * 6.28, d = 0.3 + rnd() * 0.7;
      const x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d;
      const b2 = fieldSample(world, x2, z2);
      if (b2 < -0.75 && b2 > -4.0) {
        scatter.add(flow[(rnd() * flow.length) | 0], x2, b2, z2, rnd() * 6.28, sc * (0.55 + rnd() * 0.4), [0.85, 1, 0.85], 1);
        flows++;
      }
    }
    flows++;
  }
  // 1800s wreck habitats — partially buried hulls colonised by soft coral, whip, kelp, fish.
  const placeWreck = (proto, wx, wz, yaw, scale) => {
    const bed = fieldSample(world, wx, wz);
    if (bed > -1.0) return;
    const wy = Math.min(bed + 0.35, -1.2);
    scatter.add(proto, wx, wy - 0.55, wz, yaw, scale, [0.95, 0.9, 0.85], 1);
    blocks.push(wx, wy + 0.4, wz, 1.8 * scale);
    wrecks.push({ x: wx, y: wy, z: wz, r: 2.4 * scale });
    bubbles.push(wx - 0.6, wy + 0.2, wz, wx + 0.8, wy + 0.5, wz + 0.4, wx, wy + 1.0, wz - 0.3);
    for (let k = 0; k < 9; k++) {
      const a = rnd() * 6.28, d = 0.5 + rnd() * 1.9;
      const px = wx + Math.cos(a) * d, pz = wz + Math.sin(a) * d;
      const pb = fieldSample(world, px, pz);
      if (pb > -0.8) continue;
      const sc = 0.4 + rnd() * 0.6;
      const which = rnd() < 0.55 ? fans[(rnd() * 2) | 0] : whip[(rnd() * 3) | 0];
      scatter.add(which, px, pb, pz, rnd() * 6.28, sc, [0.75 + rnd() * 0.3, 0.7 + rnd() * 0.25, 0.65 + rnd() * 0.25], 0.85 + rnd() * 0.25);
      blocks.push(px, pb + 0.15 * sc, pz, 0.2 * sc);
    }
    for (let k = 0; k < 2; k++) {
      const a = rnd() * 6.28, d = 1.2 + rnd() * 1.4;
      const px = wx + Math.cos(a) * d, pz = wz + Math.sin(a) * d;
      const pb = fieldSample(world, px, pz);
      if (pb < -1.4 && pb > -8) scatter.add(kelp[(rnd() * 4) | 0], px, pb, pz, rnd() * 6.28, 0.8 + rnd() * 0.35, [0.85, 1, 0.85], 1);
    }
  };
  placeWreck(wreckA, 232, -45, 0.35, 1.15);
  placeWreck(wreckB, 240, 10, 1.1, 1.05);
  // Huge deep-basin wreck. Own mesh and own rng — does not move the shelf hulls or this sequence.
  if (globalThis.__wwAncientWreck) globalThis.__wwAncientWreck({ scatter: scatter, world: world, blocks: blocks, bubbles: bubbles, wrecks: wrecks, kelp: kelp, fans: fans, whip: whip, seaVine: seaVine, anem: anem });
  // Abyss soft coral on deep seamounts / basin floor — sparse whip and fans, no garden coral.
  let abyssN = 0;
  const abyssBudget = Math.max(6, Math.round((q.reef || 40) * 0.35));
  for (let i = 0; i < abyssBudget * 40 && abyssN < abyssBudget; i++) {
    const x = 240 + rnd() * 140, z = -280 + rnd() * 200;
    const bed = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
    const bio = reefBiome(x, z, bed);
    if (bio.abyss < 0.2 || bed > -11 || bed < -22 || sl > 0.65) continue;
    let near = false;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < 6) { near = true; break; }
    for (const w of wrecks) if (Math.hypot(w.x - x, w.z - z) < (w.ancient ? 26 : 5)) { near = true; break; }
    if (near) continue;
    const sc = 0.55 + rnd() * 0.7;
    const tint = [0.45 + rnd() * 0.25, 0.55 + rnd() * 0.3, 0.7 + rnd() * 0.25];
    const which = rnd() < 0.55 ? whip[(rnd() * 3) | 0] : fans[(rnd() * 2) | 0];
    scatter.add(which, x, bed, z, rnd() * 6.28, sc, tint, 0.9 + rnd() * 0.35);
    blocks.push(x, bed + 0.25 * sc, z, 0.18 * sc);
    if (rnd() < 0.4) bubbles.push(x, bed + 0.6 * sc, z);
    abyssN++;
  }
  // Seagrass meadows on lagoon sand — denser beds, away from coral and out of the surf.
  // Never on dry beach: bed must stay clearly submerged.
  let tufts = 0;
  for (let i = 0; i < q.seagrass * 16 && tufts < q.seagrass; i++) {
    const x = 20 + rnd() * 190, z = (rnd() - 0.5) * 210;
    const bed = fieldSample(world, x, z);
    if (bed > -0.65 || bed < -3.0 || fieldSlope(world, x, z) > 0.32) continue;
    if (fieldDamp(world, x, z) > 0.55) continue;
    const patch = vnoise(x * 0.06 + 9, z * 0.06) * 0.55 + vnoise(x * 0.11 + 2, z * 0.11) * 0.45;
    if (patch < 0.38) { if (sand.length < 400 && bed > -1.9 && rnd() < 0.18) sand.push(x, bed, z); continue; }
    let near = false;
    for (const h of heads) if (Math.hypot(h.x - x, h.z - z) < h.r + 0.5) { near = true; break; }
    if (near) continue;
    const g = 0.8 + rnd() * 0.4;
    const sc = 0.85 + rnd() * 0.85 + patch * 0.35;
    scatter.add(grass[(rnd() * grass.length) | 0], x, bed, z, rnd() * 6.28, sc, [g, g, g * 0.9], 1, 0.95 + rnd() * 0.55);
    tufts++;
    // Meadow fill — neighbouring blades for denser lagoon beds.
    if (patch > 0.55 && rnd() < 0.6 && tufts < q.seagrass) {
      const a = rnd() * 6.28, d = 0.2 + rnd() * 0.55;
      const x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d;
      const b2 = fieldSample(world, x2, z2);
      if (b2 < -0.7 && b2 > -2.9 && fieldSlope(world, x2, z2) < 0.32) {
        scatter.add(grass[(rnd() * grass.length) | 0], x2, b2, z2, rnd() * 6.28, sc * (0.5 + rnd() * 0.45), [g, g, g * 0.9], 0.8);
        tufts++;
      }
    }
  }
  return { heads: heads, blocks: blocks, sand: sand, bubbles: bubbles, wrecks: wrecks };
}

// ---- Behaviour.
//
// A school is the unit that knows where it is going: it holds a home, a route, an alarm.
// A fish knows its place in the school, its neighbours, the bottom, the surface, whatever
// stands in the way, and who frightens it. Near the viewer every fish is stepped every
// frame against all of its schoolmates. Further out it is stepped one frame in three and
// ignores its neighbours. Beyond sight only the school moves, and its fish are carried
// along with it when they come back into range.

