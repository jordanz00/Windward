// Tropical birds: species profiles, meshes (LOD), flocks, beach walkers, insect hunters,
// and perch on vegetation. Behaviour is CPU-side for the local set; the vertex shader flaps,
// banks and glides from per-instance phase/amplitude. Drawn with the plant MeshIn layout.

const BIRD_BODY = 0, BIRD_WING = 1, BIRD_BEAK = 2, BIRD_LEG = 3;

// role: 0 soar flock, 1 coastal flap-glide, 2 beach walker, 3 wader, 4 forest perch/hop,
//       5 insect hunter, 6 aerial insectivore flock
const BIRD_SPECIES = [
  { id: 'frigate', role: 0, n: 18, len: 0.95, reach: 220, cruise: 9, burst: 14, flap: 2.8, glide: 0.72,
    sep: 4.5, coh: 0.55, ali: 0.85, alt: [38, 95], habitat: 'sea', simNear: 72, simMid: 140,
    body: [0.08, 0.08, 0.09], belly: [0.55, 0.52, 0.5], tip: [0.04, 0.04, 0.045], beak: [0.55, 0.22, 0.08],
    span: 1.35, fork: 0.55, neck: 0.12 },
  { id: 'pelican', role: 1, n: 6, len: 1.15, reach: 160, cruise: 7.5, burst: 11, flap: 3.4, glide: 0.55,
    sep: 6, coh: 0.4, ali: 0.5, alt: [8, 28], habitat: 'coast', simNear: 56, simMid: 110,
    body: [0.72, 0.7, 0.62], belly: [0.88, 0.86, 0.8], tip: [0.12, 0.12, 0.14], beak: [0.55, 0.42, 0.12],
    span: 1.45, fork: 0.08, neck: 0.35, pouch: 1 },
  { id: 'tern', role: 1, n: 22, len: 0.38, reach: 140, cruise: 10, burst: 16, flap: 7.5, glide: 0.35,
    sep: 2.2, coh: 0.9, ali: 0.95, alt: [6, 32], habitat: 'coast', simNear: 36, simMid: 84,
    body: [0.86, 0.87, 0.88], belly: [0.94, 0.94, 0.93], tip: [0.12, 0.12, 0.14], beak: [0.75, 0.35, 0.08],
    span: 0.85, fork: 0.4, neck: 0.08, cap: 1 },
  { id: 'sandpiper', role: 2, n: 16, len: 0.2, reach: 55, cruise: 7, burst: 12, flap: 9, glide: 0.15,
    sep: 0.7, coh: 0.7, ali: 0.4, alt: [0.05, 0.2], habitat: 'beach',
    body: [0.42, 0.38, 0.32], belly: [0.78, 0.74, 0.66], tip: [0.28, 0.26, 0.22], beak: [0.35, 0.28, 0.18],
    span: 0.55, fork: 0.05, neck: 0.06, legs: 1 },
  { id: 'egret', role: 3, n: 4, len: 0.72, reach: 70, cruise: 6, burst: 10, flap: 4.2, glide: 0.4,
    sep: 5, coh: 0.15, ali: 0.1, alt: [0.08, 0.35], habitat: 'shallow',
    body: [0.92, 0.93, 0.94], belly: [0.96, 0.96, 0.95], tip: [0.55, 0.55, 0.52], beak: [0.72, 0.55, 0.12],
    span: 1.05, fork: 0.05, neck: 0.55, legs: 1 },
  { id: 'parrot', role: 4, n: 10, len: 0.32, reach: 45, cruise: 6.5, burst: 11, flap: 8, glide: 0.12,
    sep: 1.4, coh: 0.35, ali: 0.2, alt: [4, 18], habitat: 'forest',
    body: [0.12, 0.55, 0.22], belly: [0.85, 0.55, 0.08], tip: [0.08, 0.35, 0.55], beak: [0.75, 0.35, 0.05],
    span: 0.55, fork: 0.15, neck: 0.05 },
  { id: 'flycatcher', role: 5, n: 12, len: 0.16, reach: 40, cruise: 7, burst: 13, flap: 11, glide: 0.2,
    sep: 1.8, coh: 0.2, ali: 0.15, alt: [3, 16], habitat: 'forest',
    body: [0.28, 0.42, 0.22], belly: [0.72, 0.7, 0.55], tip: [0.18, 0.28, 0.14], beak: [0.2, 0.18, 0.12],
    span: 0.42, fork: 0.12, neck: 0.04, hunt: 1 },
  // TideGlass Phase B: denser swallow murmuration (LOD via simNear/simMid; no GPU boids).
  { id: 'swallow', role: 6, n: 42, len: 0.15, reach: 90, cruise: 11, burst: 18, flap: 10, glide: 0.45,
    sep: 1.1, coh: 1.35, ali: 1.25, alt: [10, 55], habitat: 'air', simNear: 26, simMid: 58,
    body: [0.18, 0.28, 0.42], belly: [0.72, 0.55, 0.35], tip: [0.08, 0.1, 0.14], beak: [0.12, 0.1, 0.08],
    span: 0.5, fork: 0.5, neck: 0.03, hunt: 1 },
  // TideGlass Phase A: coastal gulls — soar flock + beach walkers (sandpiper walk path).
  // Phase B: shore visit loops (fly ↔ wet-sand walk) on the soar row; walkers lift more often.
  { id: 'gull', role: 1, n: 14, len: 0.48, reach: 150, cruise: 9.5, burst: 14, flap: 5.2, glide: 0.48,
    sep: 2.8, coh: 0.75, ali: 0.8, alt: [4, 28], habitat: 'coast', simNear: 40, simMid: 90,
    body: [0.72, 0.74, 0.76], belly: [0.92, 0.92, 0.90], tip: [0.18, 0.18, 0.20], beak: [0.85, 0.45, 0.12],
    span: 1.05, fork: 0.12, neck: 0.10, legs: 1, shoreLoop: 1 },
  { id: 'gull-walk', role: 2, n: 12, len: 0.42, reach: 60, cruise: 6.5, burst: 11, flap: 6, glide: 0.2,
    sep: 1.2, coh: 0.55, ali: 0.35, alt: [0.06, 0.28], habitat: 'beach',
    body: [0.70, 0.72, 0.74], belly: [0.90, 0.90, 0.88], tip: [0.16, 0.16, 0.18], beak: [0.85, 0.45, 0.12],
    span: 0.95, fork: 0.10, neck: 0.09, legs: 1, shoreLoop: 1 }
];
globalThis.__wwABS = (e) => wwRegisterSpecies(BIRD_SPECIES, e);

const BIRD_STEER_OPT = {
  slowDist: 0, slowSlope: 4, fastSlope: 4,
  dragNearDist: 1, dragNear: 2.5, dragFar: 0.6,
  minHoriz: 0.4, yawRate: 5, rollKeep: 0.82, rollGain: 2.1, rollMax: 0.95,
  pitchBias: 0.5, pitchGain: 0.72
};
// Reused flock weights. sep/ali/coh are filled from the species row each call.
const BIRD_FLOCK_OPT = {
  sep: 1, ali: 1, coh: 1, sepGain: 8, sepUp: 5, centerH: 0.15, centerV: 0.2, skipNeighbors: false
};

function birdWing(m, side, span, chord, sweep, col, lod) {
  const n = lod ? 2 : 5, base = m.pos.length / 3;
  for (let i = 0; i <= n; i++) {
    const u = i / n, w = chord * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.02)), 0.65) * (1 - u * 0.15);
    const x = side * (0.04 + span * u), z0 = 0.06 - sweep * u - w * 0.35, z1 = 0.06 - sweep * u + w * 0.65;
    const tip = u > 0.72 ? 0.35 : 0;
    const c0 = [col[0] * (1 - tip), col[1] * (1 - tip), col[2] * (1 - tip)];
    m.v(x, 0.02, z0, 0, 1, 0, c0[0], c0[1], c0[2], side, BIRD_WING, u, 0);
    m.v(x, 0.02, z1, 0, 1, 0, c0[0], c0[1], c0[2], side, BIRD_WING, u, 1);
    if (i) {
      const a = base + (i - 1) * 2;
      m.tri(a, a + 2, a + 1); m.tri(a + 1, a + 2, a + 3);
    }
  }
}

function birdLeg(m, side, long, col) {
  const hip = [0.02, -0.02, side * 0.02], knee = [0.04, -long * 0.45, side * 0.03], foot = [0.07, -long, side * 0.02];
  const pts = [hip, knee, foot], r = 0.006;
  tube(m, pts, 3, false, () => [r, col[0], col[1], col[2], 0, BIRD_LEG, 0, 0]);
}

function makeBird(sp, lod) {
  const m = new Mesh();
  const tail = -0.28 - sp.fork * 0.12;
  const add = (x, y, z, nx, ny, nz, c, sway, kind) => m.v(x, y, z, nx, ny, nz, c[0], c[1], c[2], sway || 0, kind || BIRD_BODY, 0, 0);
  const ring = (z, ry, rz, yc, c, nn) => {
    const base = m.pos.length / 3, sides = nn + 2;
    for (let k = 0; k < sides; k++) {
      const b = k / sides * 6.2832, cy = Math.cos(b), cz = Math.sin(b);
      const col = Math.cos(b) < -0.2 ? sp.belly : c;
      add(cz * rz, yc + cy * ry, z, cz, cy, 0, col, 0, BIRD_BODY);
    }
    return { base, sides };
  };
  const stitch = (a, b) => {
    for (let k = 0; k < a.sides; k++) {
      const i0 = a.base + k, i1 = a.base + (k + 1) % a.sides, j0 = b.base + k, j1 = b.base + (k + 1) % a.sides;
      m.tri(i0, j0, i1); m.tri(i1, j0, j1);
    }
  };
  const nn = lod ? 4 : 8;
  const r0 = ring(0.32 + sp.neck * 0.2, 0.018, 0.016, 0.02, sp.body, nn);
  const r1 = ring(0.22 + sp.neck * 0.1, 0.04, 0.038, 0.025, sp.cap ? [0.08, 0.08, 0.09] : sp.body, nn);
  const r2 = ring(0.06, 0.07, 0.065, 0.02, sp.body, nn);
  const r3 = ring(-0.08, 0.06, 0.055, 0.015, sp.body, nn);
  const r4 = ring(-0.22, 0.035, 0.03, 0.02, sp.body, nn);
  const r5 = ring(tail, 0.012 + sp.fork * 0.02, 0.01 + sp.fork * 0.04, 0.015, sp.body, nn);
  stitch(r0, r1); stitch(r1, r2); stitch(r2, r3); stitch(r3, r4); stitch(r4, r5);
  const tip = add(0, 0.015, 0.38 + sp.neck * 0.15 + (sp.pouch ? 0.06 : 0), 0, 0, 1, sp.beak, 0, BIRD_BEAK);
  for (let k = 0; k < r0.sides; k++) m.tri(tip, r0.base + k, r0.base + (k + 1) % r0.sides);
  if (sp.pouch) {
    const pb = m.pos.length / 3;
    for (const q of [[-0.03, -0.02, 0.28], [0.03, -0.02, 0.28], [0, -0.08, 0.34]]) {
      add(q[0], q[1], q[2], 0, -1, 0, [0.55, 0.42, 0.28], 0, BIRD_BODY);
    }
    m.tri(pb, pb + 1, pb + 2);
  }
  if (sp.fork > 0.2) {
    for (const s of [-1, 1]) {
      const a = add(s * 0.04 * sp.fork, 0.01, tail - 0.02, 0, 1, 0, sp.body, 0, BIRD_BODY);
      const b = add(s * (0.08 + 0.12 * sp.fork), 0.0, tail - 0.18 * sp.fork, 0, 1, 0, sp.tip, 0, BIRD_BODY);
      const c = add(s * 0.02, 0.02, tail + 0.02, 0, 1, 0, sp.body, 0, BIRD_BODY);
      m.tri(a, b, c);
    }
  }
  for (const s of [-1, 1]) birdWing(m, s, sp.span * 0.5, 0.14 + sp.span * 0.04, 0.35 + sp.fork * 0.15, sp.body, lod);
  if (sp.legs && !lod) {
    birdLeg(m, -1, 0.14 + sp.len * 0.08, [0.55, 0.45, 0.2]);
    birdLeg(m, 1, 0.14 + sp.len * 0.08, [0.55, 0.45, 0.2]);
  }
  const sc = sp.len / 0.55;
  for (let i = 0; i < m.pos.length; i++) m.pos[i] *= sc;
  return m;
}

function birdMeshes() {
  const list = [];
  for (const sp of BIRD_SPECIES) for (let lod = 0; lod < 2; lod++) list.push(makeBird(sp, lod));
  return list;
}

function BirdLife(world, q, beach, trees, blooms, habitats) {
  this.world = world; this.beach = beach; this.trees = trees || []; this.blooms = blooms || [];
  this.rnd = mulberry32(0xB1ED5); this.time = 0; this.calm = false; this.bugLife = null;
  this.heard = {}; this.singers = [];
  // Habitat perch catalog [x,y,z,kind,treeIx]. Prefer world-gen builder; fall back locally.
  this.habitats = habitats && habitats.length
    ? habitats
    : (typeof buildHabitatPerches === 'function'
      ? buildHabitatPerches(this.trees, this.blooms, this.rnd)
      : []);
  const f = Math.max(0.35, (q.birds || 8) / 8);
  const A = this.agents = [];
  this.first = [];
  for (let sp = 0; sp < BIRD_SPECIES.length; sp++) {
    const B = BIRD_SPECIES[sp];
    this.first.push(A.length);
    const n = Math.max(1, Math.round(B.n * f));
    for (let i = 0; i < n; i++) {
      A.push({
        sp, on: false, seed: this.rnd(), sc: 0.88 + this.rnd() * 0.28,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: this.rnd() * 6.28, pitch: 0, roll: 0,
        st: 0, t: this.rnd() * 4, ph: this.rnd() * 6.28, amp: 0.4, mode: 0,
        hx: 0, hy: 0, hz: 0, flock: (i / Math.max(3, (n / 3) | 0)) | 0,
        wait: this.rnd() * 2, perch: -1, prey: -1, gait: 0,
        poffX: 0, poffZ: 0, pLift: 0, pTall: 8, take: 0
      });
    }
  }
  this.first.push(A.length);
  this.n = A.length;
  this.lvl = new Float32Array(BIRD_SPECIES.length);
  this.frame = 0;
  // lod[0] full neighbour scans, lod[1] centre-only steps, lod[2] frigate carries.
  this.lod = new Int32Array(3);
  this.slots = BIRD_SPECIES.length * 2;
  this.counts = new Int32Array(this.slots);
  this.starts = new Int32Array(this.slots);
  // Flock centroids for soar/swallow groups.
  this.flocks = [];
  for (let sp = 0; sp < BIRD_SPECIES.length; sp++) {
    const B = BIRD_SPECIES[sp];
    if (B.role !== 0 && B.role !== 1 && B.role !== 6) continue;
    const lo = this.first[sp], hi = this.first[sp + 1];
    const groups = {};
    for (let i = lo; i < hi; i++) {
      const g = A[i].flock, key = sp * 100 + g;
      if (!groups[key]) {
        const ang = this.rnd() * 6.28, rad = B.habitat === 'sea' ? 60 + this.rnd() * 100 : 30 + this.rnd() * 70;
        const cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad * 0.85;
        const alt = B.alt[0] + this.rnd() * (B.alt[1] - B.alt[0]);
        groups[key] = { sp, cx, cy: alt, cz, vx: 0, vz: 0, face: ang + 1.4, r: 6 + this.rnd() * 10 };
        this.flocks.push(groups[key]);
      }
      A[i].fk = groups[key];
    }
  }
}

BirdLife.prototype.ground = function (x, z) { return fieldSample(this.world, x, z); };

BirdLife.prototype.wash = function (x, z) {
  // Synthetic swash line: wet sand near sea level retreats as a travelling wash.
  const h = this.ground(x, z);
  if (h > 1.2 || h < -0.4) return 0;
  const phase = Math.sin(this.time * 0.85 + x * 0.08 + z * 0.05);
  return Math.max(0, 0.35 + phase * 0.55 - h * 0.8);
};

BirdLife.prototype.levels = function () {
  const sim = this.hooks || envSimHooks();
  const sy = sim.sunY, day = smooth01(0.0, 0.22, sy), dark = smooth01(0.08, -0.05, sy);
  const dawn = smooth01(5.5, 7.5, sim.hour) * (1 - smooth01(9, 11, sim.hour));
  const dusk = smooth01(16.5, 18, sim.hour) * (1 - smooth01(19.5, 21, sim.hour));
  const dry = 1 - Math.min(1, sim.rain * 2.8), calm = 1 - smooth01(9, 14, sim.speed);
  // Forest birds track plant vigor → insect food at the observer. Sea/coast keep the clock.
  const field = typeof envFieldAt === 'function' ? envFieldAt(this.cx || 0, this.cz || 0) : null;
  const vigor = field && field.vigor != null ? field.vigor : 0.55;
  const forage = 0.35 + 0.65 * vigor;
  const L = this.lvl;
  L[0] = Math.max(day, dusk * 0.7) * dry; // frigate
  L[1] = day * dry * (0.6 + 0.4 * calm); // pelican
  L[2] = day * dry; // tern
  L[3] = day * dry * (0.5 + 0.5 * calm); // sandpiper
  L[4] = day * dry * calm; // egret
  L[5] = day * dry * calm * (0.45 + 0.55 * dawn + 0.35 * dusk) * forage; // parrot
  L[6] = day * dry * calm * (0.5 + 0.8 * dawn) * forage; // flycatcher
  L[7] = Math.max(day, dusk) * dry * (0.4 + 0.6 * dawn + 0.5 * dusk); // swallow
  L[8] = day * dry * (0.55 + 0.45 * calm); // gull soar
  L[9] = day * dry * (0.5 + 0.5 * calm); // gull beach walk
  for (let i = 10; i < L.length; i++) L[i] = day * dry * calm;
  if (dark > 0.7) for (let i = 0; i < L.length; i++) L[i] *= 1 - dark * 0.92;
};

// Pick a crown / bloom perch into agent fields. Returns true when a site was found.
BirdLife.prototype.pickPerch = function (a, preferBloom) {
  const H = this.habitats, T = this.trees, rnd = this.rnd;
  if (H.length >= 5) {
    const n = (H.length / 5) | 0;
    for (let tries = 0; tries < 8; tries++) {
      const j = ((rnd() * n) | 0) * 5;
      const kind = H[j + 3];
      if (preferBloom && kind !== 1 && tries < 4) continue;
      if (!preferBloom && kind === 1 && tries < 3) continue;
      a.x = H[j]; a.y = H[j + 1]; a.z = H[j + 2];
      a.hx = a.x; a.hy = a.y; a.hz = a.z;
      a.perch = H[j + 4];
      a.poffX = 0; a.poffZ = 0; a.pLift = 0;
      if (kind === 0 && a.perch >= 0 && T.length > a.perch + 3) {
        a.poffX = a.x - T[a.perch];
        a.poffZ = a.z - T[a.perch + 1];
        a.pLift = a.y - T[a.perch + 2];
        a.pTall = T[a.perch + 3];
        a.hx = T[a.perch]; a.hz = T[a.perch + 1]; a.hy = a.y;
      } else a.pTall = 4;
      return true;
    }
  }
  if (T.length >= 4) {
    const i = ((rnd() * (T.length / 4)) | 0) * 4;
    const prefer = 0.45 + rnd() * 0.4;
    const p = wwTreePerch(T[i], T[i + 1], T[i + 2], T[i + 3], a.seed + prefer, prefer);
    a.x = p[0]; a.y = p[1]; a.z = p[2];
    a.hx = T[i]; a.hz = T[i + 1]; a.hy = a.y;
    a.perch = i; a.poffX = p[0] - T[i]; a.poffZ = p[2] - T[i + 1];
    a.pLift = p[1] - T[i + 2]; a.pTall = T[i + 3];
    return true;
  }
  return false;
};

BirdLife.prototype.newHome = function (a) {
  const B = BIRD_SPECIES[a.sp], rnd = this.rnd, beach = this.beach;
  a.vx = a.vy = a.vz = 0; a.st = 0; a.t = 1 + rnd() * 3; a.prey = -1; a.perch = -1; a.take = 0;
  if (a.fk) {
    const f = a.fk;
    a.x = f.cx + (rnd() - 0.5) * f.r; a.z = f.cz + (rnd() - 0.5) * f.r;
    a.y = f.cy + (rnd() - 0.5) * 3; a.yaw = f.face; a.mode = 0; a.hx = f.cx; a.hz = f.cz; a.hy = f.cy;
    return true;
  }
  if (B.habitat === 'beach' || B.habitat === 'shallow') {
    let bestX = beach.x, bestZ = beach.z, best = -1;
    for (let k = 0; k < 16; k++) {
      const ang = rnd() * 6.28, rad = 3 + rnd() * 30;
      const x = beach.x + Math.cos(ang) * rad, z = beach.z + Math.sin(ang) * rad;
      const h = this.ground(x, z), wash = this.wash(x, z);
      const score = wwBeachFoot(h, wash, B.habitat);
      if (score > best) { best = score; bestX = x; bestZ = z; }
    }
    a.x = bestX; a.z = bestZ;
    a.y = Math.max(this.ground(a.x, a.z), B.habitat === 'shallow' ? -0.12 : 0) + 0.06;
    a.mode = 2; a.hx = a.x; a.hz = a.z; a.hy = a.y;
    a.st = 2; // standing / feeding
    return true;
  }
  // Forest: perch on a crown branch (or bloom pad for hunters).
  if (this.pickPerch(a, !!B.hunt && rnd() < 0.35)) {
    a.mode = 3; a.st = 3;
    return true;
  }
  const ang = rnd() * 6.28, rad = 20 + rnd() * 80;
  a.x = Math.cos(ang) * rad; a.z = Math.sin(ang) * rad * 0.85;
  a.y = B.alt[0] + rnd() * (B.alt[1] - B.alt[0]); a.mode = 0;
  a.hx = a.x; a.hz = a.z; a.hy = a.y;
  return true;
};

BirdLife.prototype.steer = function (a, tx, ty, tz, vmax, acc, dt) {
  return wwSteer3D(a, tx, ty, tz, vmax, acc, dt, BIRD_STEER_OPT);
};

BirdLife.prototype.flockForces = function (a, B, dt) {
  if (!a.fk) return 0;
  const o = BIRD_FLOCK_OPT;
  o.sep = B.sep; o.ali = B.ali; o.coh = B.coh; o.skipNeighbors = !!this._skipFlock;
  return wwFlockStep(a, this.agents, this.first[a.sp], this.first[a.sp + 1], a.fk, dt, o);
};

// Distant frigates ride the flock displacement. Their state machine does not draw from the
// shared random stream, so skipping it does not reshuffle the birds behind them.
BirdLife.prototype.carryFlock = function (a, dt, B) {
  const f = a.fk;
  a.x += f._dx || 0; a.z += f._dz || 0;
  a.y += (f.cy - a.y) * Math.min(1, dt * 0.35);
  a.ph += dt * B.flap * 0.12;
  a.mode = 1; a.amp = 0.1;
};

BirdLife.prototype.updateFlocks = function (dt) {
  // Shared env-sim: same rain/wind the palms and the audio beds read.
  const sim = this.hooks || envSimHooks();
  const rain = sim.rain;
  const flocks = this.flocks;
  for (let fi = 0; fi < flocks.length; fi++) {
    const f = flocks[fi];
    const B = BIRD_SPECIES[f.sp];
    f.hab = B.habitat;
    const px = f.cx, pz = f.cz;
    f.face += Math.sin(this.time * 0.17 + f.cx * 0.01) * 0.85 * dt;
    // Swallow murmuration: sharper ribbon folds so the sheet reads as one turning field.
    if (B.role === 6) {
      f.face += Math.sin(this.time * 0.55 + f.cx * 0.04) * 2.4 * dt;
      f.face += Math.sin(this.time * 1.1 + f.cz * 0.03) * 1.6 * dt;
      f.r = 4 + 6 * (0.5 + 0.5 * Math.sin(this.time * 0.4 + f.cx * 0.02));
    }
    // Wide orbit / cruise; wind drift.
    const sp = B.cruise * (B.role === 6 ? 0.72 : 0.55);
    f.vx = Math.cos(f.face) * sp; f.vz = Math.sin(f.face) * sp;
    const gust = envSimWindAt(f.cx, f.cz);
    const drift = gust * 0.25;
    f.cx += (f.vx + sim.windX * drift) * dt;
    f.cz += (f.vz + sim.windZ * drift) * dt;
    let band = 0.38 + 0.42 * Math.sin(this.time * 0.13 + f.cx * 0.02);
    // Coastal flocks drop into the same blow that folds the palms. Frigates stay up and ride it.
    if (gust > 8 && B.habitat !== 'sea') band = Math.min(band, 0.28);
    // Rain lowers the band further. Gust 0 here so the blow clamp above stays the dry-gust path.
    const drop = wwWeatherDrop(rain, 0, B.habitat);
    if (drop > 0) band *= (1 - 0.45 * drop);
    f.cy = B.alt[0] + (B.alt[1] - B.alt[0]) * band;
    const dist = Math.hypot(f.cx, f.cz);
    if (dist > 180) {
      const home = Math.atan2(-f.cz, -f.cx);
      f.face += wwWrapAngle(home - f.face) * 0.4 * dt;
    }
    f._dx = f.cx - px; f._dz = f.cz - pz;
  }
};

BirdLife.prototype.soar = function (a, dt, B) {
  this.flockForces(a, B, dt);
  const f = a.fk;
  const pulse = 0.75 + 0.35 * Math.sin(this.time * 0.22 + f.cx * 0.01);
  const w = this.time * (0.15 + a.seed * 0.1) + a.seed * 40;
  this.steer(a, f.cx + Math.sin(w) * f.r * 0.9 * pulse, f.cy + Math.sin(w * 1.7) * 4.2, f.cz + Math.cos(w * 0.7) * f.r * 0.9 * pulse, B.cruise * (0.8 + 0.4 * pulse), 5, dt);
  const ground = this.ground(a.x, a.z);
  if (a.y < ground + 6) { a.y = ground + 6; if (a.vy < 0) a.vy = 0; }
  const beat = Math.sin(this.time * B.flap * 0.35 + a.seed * 20);
  const sim = this.hooks || envSimHooks();
  const gust = envSimWindAt(a.x, a.z);
  const flick = Math.max(0, gust - sim.speed);
  a.mode = gust > 8 ? 1 : (beat > B.glide * 2 - 1 ? 0 : 1);
  a.amp = a.mode === 0 ? 0.72 + 0.38 * Math.max(0, beat) : 0.1 + 0.08 * Math.abs(a.roll);
  a.ph += dt * (a.mode === 0 ? B.flap : B.flap * 0.12);
  const cross = sim.windZ * Math.cos(a.yaw) - sim.windX * Math.sin(a.yaw);
  a.roll = Math.max(-0.9, Math.min(0.9, a.roll * 0.9 + Math.sin(w * 0.5) * 0.08 + cross * Math.min(0.35, flick * 0.1)));
  a.x += sim.windX * flick * 0.85 * dt; a.z += sim.windZ * flick * 0.85 * dt;
  if (gust > 10 && B.habitat !== 'sea' && a.y > B.alt[0] + 2) a.vy -= dt * 3;
};

BirdLife.prototype.beachWalk = function (a, dt, B) {
  const rnd = this.rnd;
  a.t -= dt;
  const wash = this.wash(a.x, a.z);
  if (wash > 0.55 && a.st === 2) {
    // Retreat from the wash, then return to feed.
    a.st = 1; a.t = 1.2 + rnd();
    const away = Math.atan2(a.z - this.beach.z, a.x - this.beach.x) || a.yaw;
    a.tx = a.x + Math.cos(away) * (2 + rnd() * 3);
    a.tz = a.z + Math.sin(away) * (2 + rnd() * 3);
    a.ty = Math.max(this.ground(a.tx, a.tz), 0) + 0.5;
    a.mode = 0; a.amp = 0.7;
  }
  if (a.st === 1) {
    if (this.steer(a, a.tx, a.ty, a.tz, B.burst * 0.7, 14, dt) < 0.3 || a.t < 0) {
      a.st = 2; a.t = 2 + rnd() * 5; a.vx = a.vy = a.vz = 0; a.mode = 2; a.amp = 0;
    }
    a.ph += dt * B.flap; a.amp = 0.65;
  } else if (a.st === 2) {
    // Probe wet sand: short runs along the strand, biased to damp footing.
    if (a.t < 0) {
      const along = Math.atan2(this.beach.z - a.z, this.beach.x - a.x) + Math.PI * 0.5;
      let bx = a.x, bz = a.z, best = -1;
      for (let k = 0; k < 5; k++) {
        const tx = a.x + Math.cos(along + (rnd() - 0.5)) * (0.6 + rnd() * 1.8);
        const tz = a.z + Math.sin(along + (rnd() - 0.5)) * (0.6 + rnd() * 1.8);
        const score = wwBeachFoot(this.ground(tx, tz), this.wash(tx, tz), B.habitat);
        if (score > best) { best = score; bx = tx; bz = tz; }
      }
      a.tx = bx; a.tz = bz;
      a.ty = Math.max(this.ground(a.tx, a.tz), 0) + 0.05;
      a.t = 0.6 + rnd() * 1.4;
      // Phase B gull walk/fly loop: lift more often along the wet strand (gust still pins them).
      const lift = B.shoreLoop ? 0.28 : 0.12;
      if (rnd() < lift && envSimWindAt(a.x, a.z) < 9) { a.st = 0; a.t = 3 + rnd() * 4; a.mode = 0; a.ty = a.y + 4 + rnd() * 6; }
    }
    const sp = 0.55 + a.seed * 0.4;
    const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    if (d > 0.05) {
      a.yaw += (Math.atan2(dz, dx) - a.yaw) * Math.min(1, dt * 6);
      a.x += Math.cos(a.yaw) * sp * dt; a.z += Math.sin(a.yaw) * sp * dt;
      a.gait += dt * sp / 0.04;
    }
    a.y = Math.max(this.ground(a.x, a.z), 0) + 0.05;
    a.pitch = envSimWindAt(a.x, a.z) > 8 ? 0.28 : 0.05; a.roll = 0; a.mode = 2; a.amp = 0; a.ph = a.gait;
  } else {
    // Short flight relocate along beach — land on the wettest of a few candidates.
    if (a.t > 2.5 || a.tx == null) {
      let bx = this.beach.x, bz = this.beach.z, best = -1;
      for (let k = 0; k < 6; k++) {
        const tx = this.beach.x + (rnd() - 0.5) * 36, tz = this.beach.z + (rnd() - 0.5) * 28;
        const score = wwBeachFoot(this.ground(tx, tz), this.wash(tx, tz), B.habitat);
        if (score > best) { best = score; bx = tx; bz = tz; }
      }
      a.tx = bx; a.tz = bz;
      a.ty = Math.max(this.ground(a.tx, a.tz), 0) + 3 + rnd() * 4;
    }
    if (this.steer(a, a.tx, a.ty, a.tz, B.cruise, 10, dt) < 0.5 || a.t < 0) {
      a.st = 2; a.t = 2 + rnd() * 4; a.mode = 2; a.y = Math.max(this.ground(a.x, a.z), 0) + 0.05;
      a.vx = a.vy = a.vz = 0;
    }
    a.ph += dt * B.flap; a.amp = 0.7; a.mode = 0;
  }
};

BirdLife.prototype.wader = function (a, dt, B) {
  const rnd = this.rnd; a.t -= dt;
  if (a.st === 3 || a.st === 2) {
    a.y = Math.max(this.ground(a.x, a.z), -0.15) + 0.12;
    a.mode = 2; a.amp = 0; a.pitch = 0.15 + 0.1 * Math.sin(this.time * 0.7 + a.seed); a.roll = 0;
    // A strike into the shallows: the school under the bill bolts and drops.
    if (this.fishLife && a.t < 4 && a.t > 3.65) {
      const S = this.fishLife.schools;
      for (let i = 0; i < S.length; i++) {
        const s = S[i];
        if (s.cy < -1.2) continue;
        if (Math.hypot(s.cx - a.x, s.cz - a.z) < 3.5) {
          s.alarm = Math.max(s.alarm, 1.3);
          if (s.cy > -0.9) s.cy -= 0.12;
          a.pitch = 1.05; a.amp = 0.25;
          break;
        }
      }
    }
    if (a.t < 0) {
      if (rnd() < 0.55) {
        a.st = 0; a.t = 4 + rnd() * 5; a.mode = 0; a.amp = 0.9; a.vy = B.burst * 0.45;
        a.tx = this.beach.x + (rnd() - 0.5) * 40; a.tz = this.beach.z + (rnd() - 0.5) * 30; a.ty = 5 + rnd() * 8;
      } else a.t = 3 + rnd() * 8;
    }
  } else {
    const d = Math.hypot(a.tx - a.x, a.ty - a.y, a.tz - a.z);
    a.mode = d < 1 ? 1 : 0; a.amp = d < 1 ? 0.2 : 0.55; a.ph += dt * B.flap;
    if (this.steer(a, a.tx, a.ty, a.tz, B.cruise * (d < 2.5 ? 0.55 : 1), 7, dt) < 0.55 || a.t < 0) {
      a.st = 2; a.t = 5 + rnd() * 10; a.vx = a.vy = a.vz = 0;
      a.y = Math.max(this.ground(a.x, a.z), -0.15) + 0.12; a.mode = 2;
    }
  }
};

BirdLife.prototype.forest = function (a, dt, B) {
  const rnd = this.rnd;
  a.t -= dt;
  if (a.st === 3) {
    // Perched on a crown offset: ride the same crown shift the foliage shader uses.
    const T = this.trees, i = a.perch;
    if (i >= 0 && T.length > i + 3) {
      const tw = this.treeWind, ti = i >> 2;
      let sx = 0, sy = 0, sz = 0;
      if (tw && (ti + 1) * 3 <= tw.length) {
        const o = ti * 3;
        const sh = envCrownShift(T[i], T[i + 1], tw[o], tw[o + 1], tw[o + 2], 0.46, this.time, a.seed * 1.7);
        sx = sh[0]; sy = sh[1]; sz = sh[2];
      }
      const ox = a.poffX || 0, oz = a.poffZ || 0;
      const lift = a.pLift > 0 ? a.pLift : T[i + 3] * (0.55 + a.seed * 0.2);
      a.x = T[i] + ox + sx; a.z = T[i + 1] + oz + sz;
      a.y = T[i + 2] + lift + sy;
      a.hx = T[i]; a.hz = T[i + 1]; a.hy = a.y;
      const sim = this.hooks || envSimHooks();
      let face = Math.atan2(-sim.windZ, -sim.windX) - a.yaw;
      face -= Math.round(face / 6.2831853) * 6.2831853;
      a.yaw += face * Math.min(1, dt * 0.8);
    }
    a.mode = 3; a.amp = 0; a.pitch = 0.12; a.roll = 0;
    a.vx = a.vy = a.vz = 0;
    // Grip the branch while the gust that bends it is still up.
    if ((a.t < 0 || a.scare) && !a.scare && envSimWindAt(a.x, a.z) > 9) a.t = 1.5 + rnd() * 3;
    if (a.t < 0 || a.scare) {
      if (B.hunt && rnd() < 0.55) { a.st = 4; a.t = 2 + rnd() * 3; a.mode = 0; this.pickPrey(a); }
      else {
        // Takeoff: climb clear of the crown before committing to the next perch.
        a.st = 7; a.t = 0.55 + rnd() * 0.35; a.mode = 0; a.amp = 0.95;
        a.vy = B.burst * 0.55; a.take = wwTakeoffClear(a.pTall || 8, a.seed);
        a.tx = a.x; a.tz = a.z; a.ty = a.y + a.take;
      }
    }
  } else if (a.st === 7) {
    // Vertical clear after leaving the branch, then pick the next perch.
    a.mode = 0; a.amp = 0.85; a.ph += dt * B.flap * 1.1;
    this.steer(a, a.tx, a.ty, a.tz, B.burst * 0.7, 12, dt);
    if (a.y >= a.ty - 0.35 || a.t < 0) {
      const sx = a.x, sy = a.y, sz = a.z;
      a.st = 0; a.t = 2 + rnd() * 4; a.amp = 0.9;
      if (this.pickPerch(a, !!B.hunt && rnd() < 0.3)) {
        a.tx = a.x; a.ty = a.y; a.tz = a.z;
      } else {
        a.tx = sx + (rnd() - 0.5) * 20; a.tz = sz + (rnd() - 0.5) * 20; a.ty = sy + 2;
      }
      a.x = sx; a.y = sy; a.z = sz;
    }
  } else if (a.st === 4) { this.chasePrey(a, dt, B); }
  else if (a.st === 5) {
    a.mode = 0; a.amp = 0.35; a.ph += dt * B.flap * 0.5;
    a.vx *= Math.exp(-dt * 4); a.vy *= Math.exp(-dt * 4); a.vz *= Math.exp(-dt * 4);
    a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
    if (a.t < 0) { a.st = 3; a.t = 2 + rnd() * 6; a.mode = 3; }
  } else {
    const d = Math.hypot(a.tx - a.x, a.ty - a.y, a.tz - a.z), land = d < 2.2;
    if (envSimWindAt(a.x, a.z) > 9) a.t = Math.min(a.t, 0.35);
    a.mode = land && d < 0.9 ? 1 : 0; a.amp = land && d < 0.9 ? 0.15 : 0.65;
    if (land) a.pitch = 0.35 + (1.2 - Math.min(d, 1.2)) * 0.35;
    a.ph += dt * B.flap * (land && d < 0.9 ? 0.4 : 1);
    if (this.steer(a, a.tx, a.ty, a.tz, B.cruise * (land ? 0.55 : 1), land ? 7 : 9, dt) < 0.45 || a.t < 0) {
      a.st = 3; a.t = 3 + rnd() * 12; a.mode = 3; a.vx = a.vy = a.vz = 0;
      a.y = a.ty; a.x = a.tx; a.z = a.tz; a.pitch = 0.1; a.roll = 0;
    }
  }
};

BirdLife.prototype.pickPrey = function (a) {
  const bugs = this.bugLife && this.bugLife.agents;
  if (!bugs) { a.prey = -1; return; }
  let best = -1, bd = 25;
  for (let i = 0; i < bugs.length; i++) {
    const b = bugs[i];
    if (!b.on || b.amp < 0.2) continue;
    const id = BUGS[b.sp].id;
    if (id !== 'gnat' && id !== 'mosquito' && id !== 'bee' && id !== 'dragonfly' && id !== 'damselfly') continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (d < bd) { bd = d; best = i; }
  }
  a.prey = best;
};

BirdLife.prototype.chasePrey = function (a, dt, B) {
  const bugs = this.bugLife && this.bugLife.agents;
  const p = a.prey >= 0 && bugs ? bugs[a.prey] : null;
  if (!p || !p.on) {
    this.pickPrey(a);
    if (a.prey < 0) { a.st = 3; a.t = 2; a.mode = 3; return; }
  }
  const prey = bugs[a.prey];
  a.mode = 0; a.amp = 0.85; a.ph += dt * B.flap * 1.2;
  const d = this.steer(a, prey.x, prey.y + 0.05, prey.z, B.burst, 16, dt);
  if (d < 0.25) {
    // Feed: brief hover, prey scatters.
    prey.scare = true; prey.wait = 0.01;
    a.st = 5; a.t = 0.4 + this.rnd() * 0.5; a.amp = 0.4; a.prey = -1;
  }
  if (a.t < 0) { a.st = 3; a.t = 2 + this.rnd() * 5; a.mode = 3; }
};

// Terns and pelicans drop on a school in the shallows. The fish sim reads alarm next step.
BirdLife.prototype.maybeFish = function (a, dt) {
  if (!this.fishLife) return;
  if (a.cool == null) a.cool = 1 + a.seed * 5;
  a.cool -= dt;
  if (a.cool > 0) return;
  a.cool = 5 + this.rnd() * 7;
  const S = this.fishLife.schools;
  let best = null, bd = 18;
  for (let i = 0; i < S.length; i++) {
    const s = S[i];
    if (s.level > 1 || s.cy > -0.05 || s.cy < -3) continue;
    const d = Math.hypot(s.cx - a.x, s.cz - a.z);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best || this.ground(best.cx, best.cz) > 0.35) return;
  a.st = 6; a.t = 2.2; a.school = best; a.mode = 0; a.amp = 0.95;
};
BirdLife.prototype.diveFish = function (a, dt, B) {
  const s = a.school;
  a.t -= dt;
  if (!s) { a.st = 0; return; }
  a.mode = 0; a.amp = 0.9; a.ph += dt * B.flap * 1.25;
  const d = this.steer(a, s.cx, 0.25, s.cz, B.burst, 16, dt);
  if (a.y < 0.7 || d < 1.1 || a.t < 0) {
    if (a.y < 1.4) {
      s.alarm = Math.max(s.alarm, 1.8);
      if (s.cy > -1.3) s.cy -= 0.28;
    }
    a.st = 0; a.school = null; a.vy = Math.max(a.vy, B.burst * 0.5); a.mode = 0;
  }
};
BirdLife.prototype.aerialHunt = function (a, dt, B) {
  this.soar(a, dt, B);
  a.t -= dt;
  if (a.t < 0 && B.hunt) {
    a.t = 1.5 + this.rnd() * 3;
    if (this.rnd() < 0.35) {
      this.pickPrey(a);
      if (a.prey >= 0) a.st = 4;
    }
  }
  if (a.st === 4) this.chasePrey(a, dt, B);
};

// TideGlass Phase B: flying gulls drop onto wet sand, shuffle, then lift again.
BirdLife.prototype.maybeShoreLand = function (a, dt, B) {
  if (!B.shoreLoop || B.habitat !== 'coast' || a.st === 6 || a.st === 9) return;
  a.landT = (a.landT == null ? 4 + this.rnd() * 8 : a.landT) - dt;
  if (a.landT > 0) return;
  a.landT = 10 + this.rnd() * 14;
  const bx = this.beach.x, bz = this.beach.z;
  if (Math.hypot(a.x - bx, a.z - bz) > 58) return;
  if (this.rnd() > 0.32) return;
  let tx = bx, tz = bz, best = -1;
  for (let k = 0; k < 5; k++) {
    const x = bx + (this.rnd() - 0.5) * 28, z = bz + (this.rnd() - 0.5) * 22;
    const score = wwBeachFoot(this.ground(x, z), this.wash(x, z), 'beach');
    if (score > best) { best = score; tx = x; tz = z; }
  }
  a.st = 9; a.t = 3.5 + this.rnd() * 4.5;
  a.tx = tx; a.tz = tz;
  a.ty = Math.max(this.ground(tx, tz), 0) + 0.08;
};

BirdLife.prototype.shoreVisit = function (a, dt, B) {
  const rnd = this.rnd;
  a.t -= dt;
  const g = Math.max(this.ground(a.x, a.z), 0);
  if (a.y > g + 0.55) {
    this.steer(a, a.tx, a.ty, a.tz, B.cruise * 0.9, 11, dt);
    a.mode = 0; a.amp = 0.7; a.ph += dt * B.flap;
    if (a.t < 0) { a.st = 0; a.mode = 0; }
    return;
  }
  a.y = g + 0.05; a.vx = a.vy = a.vz = 0; a.mode = 2; a.amp = 0; a.pitch = 0.08; a.roll = 0;
  if (a.t < 1.8 || a.tx == null) {
    const along = Math.atan2(this.beach.z - a.z, this.beach.x - a.x) + Math.PI * 0.5;
    a.tx = a.x + Math.cos(along + (rnd() - 0.5)) * (0.8 + rnd() * 2.2);
    a.tz = a.z + Math.sin(along + (rnd() - 0.5)) * (0.8 + rnd() * 2.2);
  }
  const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
  if (d > 0.06) {
    a.yaw += (Math.atan2(dz, dx) - a.yaw) * Math.min(1, dt * 6);
    const sp = 0.6 + a.seed * 0.35;
    a.x += Math.cos(a.yaw) * sp * dt; a.z += Math.sin(a.yaw) * sp * dt;
    a.gait += dt * sp / 0.04; a.ph = a.gait;
  }
  a.y = Math.max(this.ground(a.x, a.z), 0) + 0.05;
  if (a.t < 0 || this.wash(a.x, a.z) > 0.7) {
    a.st = 0; a.mode = 0; a.amp = 0.85; a.vy = B.burst * 0.42;
    a.ty = B.alt[0] + 2 + rnd() * 6;
    a.landT = 8 + rnd() * 10;
  }
};

BirdLife.prototype.update = function (dt, time, cx, cy, cz) {
  if (dt <= 0) return;
  dt = Math.min(dt, 0.05);
  this.time = time; this.cx = cx; this.cy = cy; this.cz = cz;
  this.hooks = envSimHooks();
  this.frame = (this.frame + 1) | 0;
  if (typeof fieldHabitatAt === 'function') this.place = fieldHabitatAt(cx, cz);
  this.levels();
  this.updateFlocks(dt);
  const rnd = this.rnd, heard = this.heard;
  for (const k in heard) delete heard[k];
  this.singers.length = 0;
  const tally = this.lod;
  tally[0] = tally[1] = tally[2] = 0;
  const A = this.agents;
  for (let i = 0; i < A.length; i++) {
    const a = A[i];
    const B = BIRD_SPECIES[a.sp], out = a.seed < this.lvl[a.sp] * 1.05;
    const far = Math.hypot(a.hx - cx, a.hz - cz) > B.reach * 1.35 && Math.hypot(a.x - cx, a.z - cz) > B.reach * 1.2;
    if (!out || far) {
      a.on = false;
      if (!out) continue;
      a.wait -= dt;
      if (a.wait > 0) continue;
      a.wait = 0.4 + rnd();
      if (!this.newHome(a)) continue;
      a.on = true;
    } else if (!a.on) a.on = true;

    const d = Math.hypot(a.x - cx, a.y - cy, a.z - cz);
    a.scare = !this.calm && d < 2.2 && a.mode >= 2;
    if (d < 35 && (heard[B.id] == null || d < heard[B.id])) heard[B.id] = d;
    if (a.mode >= 2 && d < 40 && B.role >= 4) this.singers.push(a);

    // Flocking roles only. Ground birds stay on the full state machine: they are close,
    // and skipping them would consume a different number of shared random draws.
    const flockRole = B.role === 0 || B.role === 1 || B.role === 6;
    const busy = a.st === 6 || a.st === 4 || a.st === 7 || a.st === 9;
    const near = B.simNear != null ? B.simNear : 48;
    const mid = B.simMid != null ? B.simMid : 110;
    const band = (flockRole && !busy) ? wwSimBand(d, near, mid) : 0;
    // Role 0 (frigate) soar does not draw from this.rnd. Carry those past simMid.
    if (band === 2 && B.role === 0 && a.fk) {
      this.carryFlock(a, dt, B);
      tally[2]++;
      continue;
    }
    this._skipFlock = band >= 1;
    if (band >= 1) tally[1]++; else if (flockRole) tally[0]++;

    if (B.role === 0 || B.role === 1) {
      if (a.st !== 6 && a.st !== 9 && B.habitat === 'coast') this.maybeFish(a, dt);
      if (a.st !== 6 && a.st !== 9 && B.shoreLoop) this.maybeShoreLand(a, dt, B);
      if (a.st === 9) this.shoreVisit(a, dt, B);
      else if (a.st === 6) this.diveFish(a, dt, B);
      else this.soar(a, dt, B);
    } else if (B.role === 2) this.beachWalk(a, dt, B);
    else if (B.role === 3) this.wader(a, dt, B);
    else if (B.role === 6) this.aerialHunt(a, dt, B);
    else this.forest(a, dt, B);

    if (a.scare && a.mode >= 2) {
      a.st = 0; a.mode = 0; a.t = 2; a.ty = a.y + 5; a.tx = a.x + (a.x - cx); a.tz = a.z + (a.z - cz);
    }
  }
};

BirdLife.prototype.collect = function (out, vp, ex, ey, ez, reach, ranges) {
  const counts = this.counts, starts = this.starts;
  counts.fill(0);
  const agents = this.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    a.slot = -1;
    if (!a.on) continue;
    const B = BIRD_SPECIES[a.sp], L = B.len * a.sc, x = a.x, y = a.y, z = a.z;
    const dist = Math.hypot(x - ex, y - ey, z - ez);
    if (dist > Math.min(reach, B.reach)) continue;
    if (L < dist * 0.0015) continue;
    if (!wwInFrustum(vp, x, y, z, L * 3, L)) continue;
    a.slot = a.sp * 2 + (L > dist * 0.03 ? 0 : 1);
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

BirdLife.prototype.find = function (id, nth) {
  let seen = 0;
  const agents = this.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a.on || BIRD_SPECIES[a.sp].id !== id) continue;
    if (seen++ === (nth || 0)) return a;
  }
  return null;
};

BirdLife.prototype.nearest = function (ex, ey, ez) {
  let best = null, bd = 1e9;
  const agents = this.agents;
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (!a.on) continue;
    const d = Math.hypot(a.x - ex, a.y - ey, a.z - ez);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
};

// Instance: pos+yaw; scale, pitch, flap phase, flap amp; roll, species, seed, mode.
const BIRD_WGSL = `
struct BirdV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) col: vec3<f32>,
  @location(3) kind: f32,
  @location(4) @interpolate(flat) who: vec3<f32>,
}
struct BirdAt { p: vec3<f32>, n: vec3<f32> }
fn birdPlace(in: MeshIn) -> BirdAt {
  var p = in.p;
  var n = in.n.xyz;
  let mode = in.i2.w;
  let amp = in.i1.w;
  let ph = in.i1.z;
  // Wings: sway holds side (±1). Flap folds about the body axis; glide holds a dihedral.
  if (abs(in.c.w) > 0.5) {
    let side = sign(in.c.w);
    var flap = 0.0;
    if (mode < 0.5) { flap = sin(ph) * amp; }
    else if (mode < 1.5) { flap = 0.08 + amp * 0.3; }
    else { flap = -0.42; }
    let hand = flap * (0.25 + 0.95 * in.uv.x);
    let ct = cos(hand); let st = sin(hand);
    let y1 = p.y * ct - p.x * side * st;
    let x1 = p.x * side * ct + p.y * st;
    p = vec3<f32>(x1 * side, y1, p.z - abs(p.x) * 0.08 * max(flap, 0.0));
    n = normalize(vec3<f32>(n.x * ct - n.y * side * st, n.x * side * st + n.y * ct, n.z));
  }
  p *= in.i1.x;
  let sp = sin(in.i1.y); let cp = cos(in.i1.y);
  p = vec3<f32>(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);
  n = vec3<f32>(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);
  let sr = sin(in.i2.x); let cr = cos(in.i2.x);
  p = vec3<f32>(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);
  n = vec3<f32>(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z);
  let sy = sin(in.i0.w); let cy = cos(in.i0.w);
  var o: BirdAt;
  o.p = vec3<f32>(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + in.i0.xyz;
  o.n = vec3<f32>(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);
  return o;
}
@vertex fn vsBird(in: MeshIn) -> BirdV {
  let at = birdPlace(in);
  var o: BirdV;
  o.world = at.p;
  o.nrm = at.n;
  o.col = in.c.rgb;
  o.kind = in.n.w;
  o.who = vec3<f32>(in.i2.y, in.i2.z, in.i1.x);
  o.clip = F.viewProj * vec4<f32>(at.p, 1.0);
  return o;
}
@fragment fn fsBird(in: BirdV) -> @location(0) vec4<f32> {
  let below = step(F.camPos.y, in.world.y);
  let col = mix(in.col, in.col * vec3<f32>(0.92, 0.93, 0.95), below * 0.55);
  let n = normalize(in.nrm + vec3<f32>(0.0, 0.2, 0.0));
  landSpecRoughAA(n);
  return vec4<f32>(shade(in.world, n, col, 0.15, 0.0) * (1.0 - 0.22 * below), 1.0);
}
`;
