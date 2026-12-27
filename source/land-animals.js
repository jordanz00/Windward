// Tropical land animals. Procedural meshes, habitat walkers, and a skin shader.
// Birds and insects stay in their own modules. These animals occupy forest floor,
// open hillside, and rock — not the wet sand already used by shore birds and crabs.
// Animation is a vertex gait (legs, tail, head, crest). Texture is procedural in
// the fragment shader (scales, fur, hide). Drawn with the plant MeshIn layout.

const LAND_BODY = 0, LAND_LIMB = 1, LAND_TAIL = 2, LAND_HEAD = 3, LAND_CREST = 4;
const LAND_SCALE = 0, LAND_FUR = 1, LAND_HIDE = 2;

// habitat: forest | open | rock. coat: 0 scale, 1 fur, 2 hide.
// stance is metres from ground to belly. night: 1 stays out after dusk.
const LAND_SPECIES = [
  { id: 'iguana', n: 7, len: 1.18, reach: 52, cruise: 0.55, burst: 1.35, habitat: 'rock',
    coat: LAND_SCALE, stance: 0.11, body: [0.22, 0.46, 0.18], belly: [0.58, 0.62, 0.38],
    limb: [0.18, 0.36, 0.14], tail: 0.72, crest: 1, dewlap: 1, ears: 0, horns: 0, night: 0 },
  { id: 'anole', n: 12, len: 0.16, reach: 28, cruise: 0.85, burst: 2.1, habitat: 'forest',
    coat: LAND_SCALE, stance: 0.028, body: [0.28, 0.52, 0.22], belly: [0.62, 0.7, 0.4],
    limb: [0.22, 0.42, 0.18], tail: 0.62, crest: 0, dewlap: 1, ears: 0, horns: 0, night: 0 },
  { id: 'gecko', n: 10, len: 0.13, reach: 24, cruise: 0.7, burst: 1.8, habitat: 'rock',
    coat: LAND_SCALE, stance: 0.02, body: [0.55, 0.48, 0.32], belly: [0.78, 0.72, 0.58],
    limb: [0.48, 0.4, 0.28], tail: 0.55, crest: 0, dewlap: 0, ears: 0, horns: 0, night: 1 },
  { id: 'agouti', n: 8, len: 0.52, reach: 48, cruise: 1.15, burst: 3.4, habitat: 'forest',
    coat: LAND_FUR, stance: 0.16, body: [0.42, 0.28, 0.16], belly: [0.62, 0.48, 0.32],
    limb: [0.34, 0.22, 0.13], tail: 0.08, crest: 0, dewlap: 0, ears: 1, horns: 0, night: 0 },
  { id: 'mongoose', n: 6, len: 0.48, reach: 58, cruise: 1.45, burst: 3.8, habitat: 'forest',
    coat: LAND_FUR, stance: 0.1, body: [0.38, 0.3, 0.2], belly: [0.52, 0.42, 0.3],
    limb: [0.3, 0.24, 0.16], tail: 0.46, crest: 0, dewlap: 0, ears: 1, horns: 0, night: 0 },
  { id: 'goat', n: 6, len: 1.05, reach: 70, cruise: 0.7, burst: 2.2, habitat: 'open',
    coat: LAND_HIDE, stance: 0.48, body: [0.62, 0.56, 0.46], belly: [0.78, 0.74, 0.66],
    limb: [0.5, 0.44, 0.36], tail: 0.12, crest: 0, dewlap: 0, ears: 1, horns: 1, night: 0 }
];
globalThis.__wwALS = (e) => wwRegisterSpecies(LAND_SPECIES, e);

function landSat(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

// Habitat weight 0..1. Height, slope, and plant vigor. Wet sand stays empty.
function landHabitatScore(h, slope, vigor, habitat) {
  const height = Number.isFinite(h) ? h : -2;
  const sl = Number.isFinite(slope) ? slope : 1;
  const vg = Number.isFinite(vigor) ? landSat(vigor) : 0.5;
  if (height < 0.55 || height > 22 || sl > 0.72) return 0;
  const dry = landSat((height - 0.55) / 0.7);
  if (habitat === 'forest') {
    const band = landSat((height - 1.1) / 2.2) * landSat((16 - height) / 4);
    return dry * band * landSat(1.05 - sl * 1.15) * (0.35 + 0.65 * vg);
  }
  if (habitat === 'open') {
    const band = landSat((height - 1.4) / 2.4) * landSat((18 - height) / 5);
    return dry * band * landSat(1.0 - sl * 0.95) * (0.45 + 0.55 * (1 - vg * 0.45));
  }
  // Rock / sun shelf: mid elevation, a little slope is fine, vigor not required.
  const band = landSat((height - 0.7) / 1.4) * landSat((12 - height) / 3.5);
  return dry * band * landSat(1.15 - sl * 0.7);
}

function landLobe(m, z0, z1, rx, ry, yc, tone, n, kind) {
  const sides = n + 2, base = m.pos.length / 3, az = (z1 - z0) * 0.5;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * Math.PI, r = Math.sin(a);
    for (let k = 0; k < sides; k++) {
      const b = k / sides * 6.2832, cx = Math.cos(b), cy = Math.sin(b), c = tone(t, b);
      const nx = cx * r / rx, ny = cy * r / ry, nz = -Math.cos(a) / Math.max(az, 1e-4);
      const nl = Math.hypot(nx, ny, nz) || 1;
      m.v(cx * rx * r, yc + cy * ry * r, z0 + az * (1 - Math.cos(a)), nx / nl, ny / nl, nz / nl,
        c[0], c[1], c[2], 0, kind, t, (b / 6.2832));
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const a = base + i * sides + k, b = base + i * sides + (k + 1) % sides;
    m.tri(a, a + sides, b); m.tri(b, a + sides, b + sides);
  }
}

function landLimb(m, pts, r, col, phase) {
  tube(m, pts, 3, false, (t) => [r * (1 - 0.45 * t), col[0], col[1], col[2], phase * t, LAND_LIMB, t, 0]);
}

function landLegs(m, sp, lod) {
  const yHip = sp.stance * 0.92, zF = sp.len * 0.16, zB = -sp.len * 0.14;
  const x = sp.stance * (sp.coat === LAND_HIDE ? 0.22 : 0.28);
  const r = Math.max(0.006, sp.stance * 0.09);
  const drop = lod ? 0.92 : 1;
  const feet = [
    [x, yHip, zF, 1], [-x, yHip, zF, -1],
    [x * 1.05, yHip, zB, -1], [-x * 1.05, yHip, zB, 1]
  ];
  for (let fi = 0; fi < feet.length; fi++) {
    const f = feet[fi];
    const kneeY = yHip * 0.48 * drop, footY = 0.008;
    landLimb(m, [[f[0] * 0.7, yHip, f[2]], [f[0] * 1.15, kneeY, f[2] + f[3] * 0.02], [f[0] * 1.05, footY, f[2] + f[3] * 0.04]],
      r, sp.limb, f[3]);
  }
}

function landCrest(m, sp) {
  const z0 = -sp.len * 0.08, z1 = sp.len * 0.22, n = 5, base = m.pos.length / 3;
  const col = [sp.body[0] * 0.7, sp.body[1] * 0.85, sp.body[2] * 0.55];
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = z0 + (z1 - z0) * t, h = 0.035 + 0.055 * Math.sin(Math.PI * t);
    m.v(0, sp.stance + sp.len * 0.1, z, 0, 1, 0, col[0], col[1], col[2], 0, LAND_CREST, t, 0);
    m.v(0, sp.stance + sp.len * 0.1 + h, z, 0.2, 0.9, 0, col[0] * 0.85, col[1], col[2] * 0.7, 0, LAND_CREST, t, 1);
    if (i) {
      const a = base + (i - 1) * 2;
      m.tri(a, a + 2, a + 1); m.tri(a + 1, a + 2, a + 3);
    }
  }
}

function landDewlap(m, sp) {
  const col = [0.72, 0.38, 0.16];
  const y = sp.stance * 0.55, z = sp.len * 0.28;
  const a = m.v(0, y, z, 0, -0.2, 1, col[0], col[1], col[2], 0, LAND_CREST, 0, 0);
  const b = m.v(-0.03 * sp.len, y - 0.07 * sp.len, z + 0.02, 0, -1, 0.2, col[0], col[1] * 0.8, col[2], 0, LAND_CREST, 0.5, 1);
  const c = m.v(0.03 * sp.len, y - 0.07 * sp.len, z + 0.02, 0, -1, 0.2, col[0], col[1] * 0.8, col[2], 0, LAND_CREST, 1, 1);
  m.tri(a, b, c);
}

function landEar(m, side, sp) {
  const col = sp.coat === LAND_HIDE ? [0.55, 0.42, 0.34] : sp.body;
  const x = side * sp.len * 0.06, y = sp.stance + sp.len * 0.16, z = sp.len * 0.32;
  const a = m.v(x, y, z, side, 0.4, 0, col[0], col[1], col[2], 0, LAND_HEAD, 0, 0);
  const b = m.v(x + side * sp.len * 0.05, y + sp.len * 0.08, z - 0.01, side, 0.6, 0, col[0], col[1], col[2], 0, LAND_HEAD, 1, 0);
  const c = m.v(x, y + sp.len * 0.02, z + sp.len * 0.03, side, 0.2, 0.4, col[0] * 0.9, col[1] * 0.9, col[2] * 0.9, 0, LAND_HEAD, 0.5, 1);
  m.tri(a, b, c);
}

function landHorn(m, side, sp) {
  const col = [0.42, 0.36, 0.28];
  tube(m, [
    [side * sp.len * 0.04, sp.stance + sp.len * 0.18, sp.len * 0.3],
    [side * sp.len * 0.08, sp.stance + sp.len * 0.28, sp.len * 0.26],
    [side * sp.len * 0.07, sp.stance + sp.len * 0.34, sp.len * 0.22]
  ], 3, false, (t) => [0.012 * (1 - 0.45 * t), col[0], col[1], col[2], 0, LAND_HEAD, t, 0]);
}

function makeLandAnimal(sp, lod) {
  const m = new Mesh();
  const n = lod ? 4 : 8;
  const belly = (t, b) => (Math.sin(b) < -0.15 ? sp.belly : sp.body);
  landLobe(m, -sp.len * 0.22, sp.len * 0.22, sp.len * 0.09, sp.len * 0.075, sp.stance + sp.len * 0.04, belly, n, LAND_BODY);
  landLobe(m, sp.len * 0.18, sp.len * 0.38, sp.len * 0.055, sp.len * 0.05, sp.stance + sp.len * 0.08,
    (t) => (t > 0.7 ? [sp.body[0] * 0.9, sp.body[1] * 0.9, sp.body[2] * 0.85] : sp.body), lod ? 3 : 5, LAND_HEAD);
  const tailLen = Math.max(0.04, sp.tail * sp.len);
  const segs = lod ? 3 : 6, pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push([0, sp.stance * 0.7 - t * sp.stance * 0.15, -sp.len * 0.2 - tailLen * t]);
  }
  tube(m, pts, lod ? 3 : 5, false, (t) => [
    sp.len * (0.028 - 0.02 * t),
    sp.body[0] * (1 - 0.15 * t), sp.body[1] * (1 - 0.12 * t), sp.body[2] * (1 - 0.1 * t),
    t, LAND_TAIL, t, 0
  ]);
  landLegs(m, sp, lod);
  if (!lod) {
    if (sp.crest) landCrest(m, sp);
    if (sp.dewlap) landDewlap(m, sp);
    if (sp.ears) { landEar(m, -1, sp); landEar(m, 1, sp); }
    if (sp.horns) { landHorn(m, -1, sp); landHorn(m, 1, sp); }
  }
  return m;
}

function landMeshes() {
  const list = [];
  for (let si = 0; si < LAND_SPECIES.length; si++) for (let lod = 0; lod < 2; lod++) list.push(makeLandAnimal(LAND_SPECIES[si], lod));
  return list;
}

function LandLife(world, q) {
  this.world = world;
  this.rnd = mulberry32(0x1A4D0A11);
  this.time = 0;
  this.calm = false;
  const f = Math.max(0.35, (q && q.birds ? q.birds : 8) / 8);
  const A = this.agents = [];
  this.first = [];
  for (let sp = 0; sp < LAND_SPECIES.length; sp++) {
    const S = LAND_SPECIES[sp];
    this.first.push(A.length);
    const n = Math.max(1, Math.round(S.n * f));
    for (let i = 0; i < n; i++) {
      A.push({
        sp, on: false, seed: this.rnd(), sc: 0.88 + this.rnd() * 0.24,
        x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: this.rnd() * 6.28, pitch: 0, roll: 0,
        hx: 0, hz: 0, tx: 0, tz: 0, wait: this.rnd() * 2, t: this.rnd() * 3,
        ph: this.rnd() * 6.28, amp: 0.35, mode: 0, gait: 0
      });
    }
  }
  this.first.push(A.length);
  this.n = A.length;
  this.lvl = new Float32Array(LAND_SPECIES.length);
  this.slots = LAND_SPECIES.length * 2;
  this.counts = new Int32Array(this.slots);
  this.starts = new Int32Array(this.slots);
}

LandLife.prototype.ground = function (x, z) { return fieldSample(this.world, x, z); };
LandLife.prototype.slope = function (x, z) {
  return typeof fieldSlope === 'function' ? fieldSlope(this.world, x, z) : 0.1;
};

LandLife.prototype.levels = function () {
  const sim = envSimHooks();
  const sy = sim.sunY, day = smooth01(0.0, 0.22, sy), dark = smooth01(0.08, -0.05, sy);
  const dawn = smooth01(5.5, 7.5, sim.hour) * (1 - smooth01(9, 11, sim.hour));
  const dusk = smooth01(16.5, 18, sim.hour) * (1 - smooth01(19.5, 21, sim.hour));
  const dry = 1 - Math.min(1, sim.rain * 2.6);
  const L = this.lvl;
  for (let i = 0; i < LAND_SPECIES.length; i++) {
    const S = LAND_SPECIES[i];
    if (S.night) L[i] = Math.max(dusk, dark * 0.85, dawn * 0.45) * dry;
    else L[i] = day * dry * (0.55 + 0.45 * dawn + 0.25 * dusk);
  }
};

LandLife.prototype.pickHome = function (a) {
  const S = LAND_SPECIES[a.sp], rnd = this.rnd;
  let best = -1, bx = 0, bz = 0;
  for (let k = 0; k < 18; k++) {
    const ang = rnd() * 6.28, rad = 12 + rnd() * 90;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad * 0.88;
    const field = typeof envFieldAt === 'function' ? envFieldAt(x, z) : null;
    const vigor = field && field.vigor != null ? field.vigor : 0.55;
    const score = landHabitatScore(this.ground(x, z), this.slope(x, z), vigor, S.habitat);
    if (score > best) { best = score; bx = x; bz = z; }
  }
  if (best <= 0.04) return false;
  a.hx = bx; a.hz = bz; a.x = bx; a.z = bz;
  a.y = this.ground(bx, bz) + S.stance * a.sc;
  a.tx = bx; a.tz = bz; a.vx = a.vz = 0;
  a.mode = 1; a.t = 1.2 + rnd() * 2.4;
  return true;
};

LandLife.prototype.newTarget = function (a, S) {
  const rnd = this.rnd;
  for (let k = 0; k < 8; k++) {
    const x = a.hx + (rnd() - 0.5) * 14, z = a.hz + (rnd() - 0.5) * 14;
    const field = typeof envFieldAt === 'function' ? envFieldAt(x, z) : null;
    const vigor = field && field.vigor != null ? field.vigor : 0.55;
    if (landHabitatScore(this.ground(x, z), this.slope(x, z), vigor, S.habitat) > 0.08) {
      a.tx = x; a.tz = z; return;
    }
  }
  a.tx = a.hx; a.tz = a.hz;
};

LandLife.prototype.update = function (dt, time, cx, cy, cz) {
  this.time = time;
  this.levels();
  const sim = envSimHooks();
  const gust = typeof envSimWindAt === 'function' ? envSimWindAt(cx, cz) : sim.speed;
  const rnd = this.rnd, A = this.agents;
  const drop = wwWeatherDrop(sim.rain, gust, 'land');
  for (let i = 0; i < A.length; i++) {
    const a = A[i], S = LAND_SPECIES[a.sp];
    const out = a.seed < this.lvl[a.sp] * 1.05;
    const far = Math.hypot(a.hx - cx, a.hz - cz) > S.reach * 1.4 && Math.hypot(a.x - cx, a.z - cz) > S.reach * 1.25;
    if (!out || far) {
      a.on = false;
      if (!out) continue;
      a.wait -= dt;
      if (a.wait > 0) continue;
      a.wait = 0.5 + rnd();
      if (!this.pickHome(a)) continue;
      a.on = true;
    } else if (!a.on) {
      if (!a.hx && !a.hz) { if (!this.pickHome(a)) continue; }
      a.on = true;
    }

    const dCam = Math.hypot(a.x - cx, a.z - cz);
    const scare = !this.calm && dCam < 2.4;
    a.t -= dt;
    if (scare) {
      a.tx = a.x + (a.x - cx); a.tz = a.z + (a.z - cz);
      a.mode = 2; a.t = 1.1;
    } else if (a.t <= 0) {
      if (drop > 0.45 || rnd() < 0.38) {
        a.mode = 1; a.t = 1.4 + rnd() * 2.8;
        a.tx = a.x; a.tz = a.z;
      } else {
        a.mode = rnd() < 0.18 ? 2 : 0;
        a.t = 1.6 + rnd() * 3.2;
        this.newTarget(a, S);
      }
    }

    const vmax = (a.mode === 2 ? S.burst : S.cruise) * (1 - drop * 0.7) * (a.mode === 1 ? 0 : 1);
    const dx = a.tx - a.x, dz = a.tz - a.z, dist = Math.hypot(dx, dz);
    if (vmax > 0.02 && dist > 0.08) {
      const spd = Math.min(vmax, dist * 1.8);
      // Mesh faces +Z at yaw 0. landPlace rotates +Z to (-sin yaw, cos yaw).
      const want = Math.atan2(-dx, dz);
      a.yaw += wwWrapAngle(want - a.yaw) * Math.min(1, dt * 4.5);
      a.vx = -Math.sin(a.yaw) * spd; a.vz = Math.cos(a.yaw) * spd;
      a.x += a.vx * dt; a.z += a.vz * dt;
      a.amp = 0.35 + 0.55 * Math.min(1, spd / Math.max(S.cruise, 0.2));
      a.ph += dt * (6.5 + spd * 7.5);
    } else {
      a.vx *= Math.exp(-dt * 6); a.vz *= Math.exp(-dt * 6);
      a.amp = a.mode === 1 ? 0.08 : 0.12;
      a.ph += dt * (a.mode === 1 ? 1.4 : 2.2);
    }
    const h = this.ground(a.x, a.z);
    a.y = h + S.stance * a.sc + Math.abs(Math.sin(a.ph)) * a.amp * 0.012 * S.len;
    const fx = -Math.sin(a.yaw), fz = Math.cos(a.yaw);
    const hx = this.ground(a.x + fx * 0.4, a.z + fz * 0.4);
    a.pitch = Math.atan2(hx - h, 0.4) * 0.65;
    a.roll = Math.max(-0.25, Math.min(0.25, (this.ground(a.x + fz * 0.3, a.z - fx * 0.3) - h) * 0.5));
  }
};

LandLife.prototype.collect = function (out, vp, ex, ey, ez, reach, ranges) {
  const counts = this.counts, starts = this.starts;
  counts.fill(0);
  const agents = this.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    a.slot = -1;
    if (!a.on) continue;
    const S = LAND_SPECIES[a.sp], L = S.len * a.sc, x = a.x, y = a.y, z = a.z;
    const dist = Math.hypot(x - ex, y - ey, z - ez);
    if (dist > Math.min(reach, S.reach)) continue;
    if (L < dist * 0.0012) continue;
    if (!wwInFrustum(vp, x, y, z, L * 3, L)) continue;
    a.slot = a.sp * 2 + (L > dist * 0.028 ? 0 : 1);
    counts[a.slot]++;
  }
  const draws = wwBuildDraws(counts, starts, ranges, this._draws || (this._draws = []), this.slots);
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (a.slot < 0) continue;
    const t = starts[a.slot]++ * 12;
    out[t] = a.x; out[t + 1] = a.y; out[t + 2] = a.z; out[t + 3] = a.yaw;
    out[t + 4] = a.sc;
    out[t + 5] = a.pitch; out[t + 6] = a.ph; out[t + 7] = a.amp;
    out[t + 8] = a.roll; out[t + 9] = a.sp; out[t + 10] = a.seed; out[t + 11] = a.mode;
  }
  return draws;
};

const LAND_WGSL = `
struct LandV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) col: vec3<f32>,
  @location(3) kind: f32,
  @location(4) uv: vec2<f32>,
  @location(5) @interpolate(flat) who: vec3<f32>,
}
struct LandAt { p: vec3<f32>, n: vec3<f32> }
fn landPlace(in: MeshIn) -> LandAt {
  var p = in.p;
  var n = in.n.xyz;
  let kind = in.n.w;
  let ph = in.i1.z;
  let amp = in.i1.w;
  let mode = in.i2.w;
  if (kind > 0.5 && kind < 1.5) {
    let swing = sin(ph + in.c.w * 1.7) * amp;
    p.z += swing * 0.09;
    p.y += max(cos(ph + in.c.w * 1.7), 0.0) * amp * 0.055;
  } else if (kind > 1.5 && kind < 2.5) {
    p.x += sin(ph * 0.55 + in.uv.x * 4.0) * in.uv.x * 0.07 * (0.35 + amp);
  } else if (kind > 2.5 && kind < 3.5) {
    let graze = select(0.0, 0.16, mode > 0.5 && mode < 1.5);
    p.y -= graze * (0.35 + in.uv.x);
    p.z += sin(ph * 0.4) * 0.012;
  } else if (kind > 3.5) {
    p.y += sin(ph * 0.7) * 0.012 * (0.4 + amp);
    p.x += sin(ph * 0.35) * 0.01;
  }
  p.y += sin(ph) * amp * 0.018;
  p *= in.i1.x;
  let sp = sin(in.i1.y); let cp = cos(in.i1.y);
  p = vec3<f32>(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);
  n = vec3<f32>(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);
  let sr = sin(in.i2.x); let cr = cos(in.i2.x);
  p = vec3<f32>(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);
  n = vec3<f32>(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z);
  let sy = sin(in.i0.w); let cy = cos(in.i0.w);
  var o: LandAt;
  o.p = vec3<f32>(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + in.i0.xyz;
  o.n = vec3<f32>(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);
  return o;
}
fn landSkin(uv: vec2<f32>, col: vec3<f32>, nrm: vec3<f32>, sp: f32, seed: f32, dist: f32) -> vec3<f32> {
  let u = uv.x; let v = uv.y;
  let fine = sat(1.4 - dist * 0.08);
  var alb = col;
  let belly = sat(-nrm.y * 0.85 + 0.15);
  if (sp < 2.5) {
    let cell = n2(vec2<f32>(u * 18.0 + seed * 5.0, v * 11.0));
    let hex = abs(fract(u * 14.0 + v * 3.0) - 0.5) + abs(fract(v * 16.0) - 0.5);
    let plate = smoothstep(0.22, 0.08, hex) * fine;
    alb = mix(col, col * (0.72 + 0.4 * cell), 0.55);
    alb = mix(alb, alb * 0.62, plate * 0.45);
    alb = mix(alb, col * vec3<f32>(1.12, 1.08, 0.92), belly * 0.45);
    if (sp > 1.5) {
      let spot = n2(vec2<f32>(u * 22.0 + seed * 8.0, v * 14.0));
      alb = mix(alb, alb * 0.55, smoothstep(0.62, 0.82, spot) * 0.7);
    }
  } else if (sp < 4.5) {
    let fur = n2(vec2<f32>(u * 28.0 + seed * 3.0, v * 19.0));
    alb = col * (0.78 + 0.38 * fur);
    alb = mix(alb, col * vec3<f32>(1.15, 1.08, 0.95), belly * 0.4);
    let band = smoothstep(0.08, 0.02, abs(fract(u * 7.0 + seed) - 0.5)) * select(0.0, 0.35, sp > 3.5);
    alb = mix(alb, alb * 0.7, band * fine);
  } else {
    let hideN = n2(vec2<f32>(u * 6.0 + seed * 2.0, v * 4.0));
    alb = mix(col, col * vec3<f32>(0.55, 0.42, 0.32), smoothstep(0.48, 0.7, hideN) * 0.65);
    alb = mix(alb, col * vec3<f32>(1.08, 1.05, 0.98), belly * 0.35);
  }
  return alb;
}
@vertex fn vsLand(in: MeshIn) -> LandV {
  let at = landPlace(in);
  var o: LandV;
  o.world = at.p;
  o.nrm = at.n;
  o.col = in.c.rgb;
  o.kind = in.n.w;
  o.uv = in.uv;
  o.who = vec3<f32>(in.i2.y, in.i2.z, in.i1.x);
  o.clip = F.viewProj * vec4<f32>(at.p, 1.0);
  return o;
}
@fragment fn fsLand(in: LandV) -> @location(0) vec4<f32> {
  let dist = length(F.camPos - in.world);
  let alb = landSkin(in.uv, in.col, normalize(in.nrm), in.who.x, in.who.y, dist);
  let gloss = select(0.08, 0.22, in.who.x < 2.5);
  var n = normalize(in.nrm + vec3<f32>(0.0, 0.12, 0.0));
  landSpecRoughAA(n);
  let lit = shade(in.world, n, alb, 0.0, gloss);
  let V = normalize(F.camPos - in.world);
  let rim = pow(sat(1.0 - abs(dot(n, V))), 3.0);
  let fur = select(0.0, 0.35, in.who.x > 2.5 && in.who.x < 4.5);
  return vec4<f32>(lit * (1.0 + rim * fur), 1.0);
}
`;
