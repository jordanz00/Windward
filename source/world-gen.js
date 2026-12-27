// Plant meshes, the forest mask, and the instance scatter.
// Moved out of app.js as the same functions, in the same packed script.
// underwater.js, birds.js, insects.js, land-animals.js, and the deferred wreck still see
// Mesh, tube, LEAF, and makeRock. Placement stays in app.js.

function smooth01(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Vertex kinds. The shader lights each one differently.
const SOLID = 0, BARK = 1, LEAF = 2, CROWN = 3, ROCK = 4, WOOD = 9, BALL = 10;
function addPlantContactDisk(m, radius, col) {
  const n = 8, cy = 0.005, r = radius || 0.18;
  const c = col || [0.07, 0.06, 0.04];
  const c0 = m.v(0, cy, 0, 0, 1, 0, c[0], c[1], c[2], 0, SOLID, 0, 0);
  const rim = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    rim.push(m.v(Math.cos(a) * r, cy, Math.sin(a) * r, 0, 1, 0, c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, 0, SOLID, 0, 0));
  }
  for (let i = 0; i < n; i++) m.tri(c0, rim[i], rim[(i + 1) % n]);
}
function Mesh() { this.pos = []; this.nrm = []; this.col = []; this.sway = []; this.kind = []; this.uv = []; this.idx = []; }
Mesh.prototype.v = function (x, y, z, nx, ny, nz, r, g, b, s, kind, u, v) {
  const i = this.pos.length / 3;
  this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.col.push(r, g, b); this.sway.push(s || 0);
  this.kind.push(kind === LEAF ? LEAF + (this.part || 0) : kind || 0); this.uv.push(u || 0, v || 0);
  return i;
};
// Starts a leaf. Every vertex of one leaf carries the same number of its own, under 0.4, on
// top of its kind, where everything that reads the kind rounds it away. Between two levels
// of detail a leaf comes and goes whole by that number (fsMesh).
Mesh.prototype.leaf = function () { this.leaves = (this.leaves || 0) + 1; this.part = (this.leaves * 0.6180339887 % 1) * 0.4; };
Mesh.prototype.tri = function (a, b, c) { this.idx.push(a, b, c); };
function appendMesh(dst, src, x, y, z, rot, sc, tint, sy) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const base = dst.pos.length / 3;
  const squash = sy || 1;
  const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
  const vc = src.pos.length / 3;
  for (let i = 0; i < vc; i++) {
    let px = src.pos[i * 3] * sc, py = src.pos[i * 3 + 1] * sc * squash, pz = src.pos[i * 3 + 2] * sc;
    const rx = px * c - pz * s, rz = px * s + pz * c;
    dst.pos.push(rx + x, py + y, rz + z);
    let nx = src.nrm[i * 3], ny = src.nrm[i * 3 + 1] / squash, nz = src.nrm[i * 3 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    dst.nrm.push(nx * c - nz * s, ny, nx * s + nz * c);
    dst.col.push(src.col[i * 3] * tr, src.col[i * 3 + 1] * tg, src.col[i * 3 + 2] * tb);
    dst.sway.push(src.sway[i]);
    dst.kind.push(src.kind[i]); dst.uv.push(src.uv[i * 2], src.uv[i * 2 + 1]);
  }
  for (let k = 0; k < src.idx.length; k++) dst.idx.push(src.idx[k] + base);
}

function icosphere(sub, rad, col) {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const norm = (p) => { const L = Math.hypot(p[0], p[1], p[2]); return [p[0] / L, p[1] / L, p[2] / L]; };
  v = v.map(norm);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const cache = Object.create(null);
    const mid = (a, b) => {
      const k = a < b ? a + '_' + b : b + '_' + a;
      if (cache[k] != null) return cache[k];
      const p = norm([(v[a][0] + v[b][0]) * 0.5, (v[a][1] + v[b][1]) * 0.5, (v[a][2] + v[b][2]) * 0.5]);
      v.push(p); cache[k] = v.length - 1; return v.length - 1;
    };
    const nf = [];
    for (let i = 0; i < f.length; i++) {
      const A = f[i][0], B = f[i][1], C = f[i][2];
      const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
      nf.push([A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca]);
    }
    f = nf;
  }
  const m = new Mesh();
  for (let i = 0; i < v.length; i++) {
    const p = v[i];
    const j = (i * 17) % 10 / 10;
    m.v(p[0] * rad, p[1] * rad, p[2] * rad, p[0], p[1], p[2], col[0] * (0.85 + j * 0.2), col[1] * (0.85 + j * 0.2), col[2] * (0.85 + j * 0.2), 0);
  }
  for (let i = 0; i < f.length; i++) m.tri(f[i][0], f[i][1], f[i][2]);
  return m;
}

// One tube, swept along a line of points, is every trunk, limb, stem, coral branch and
// insect leg on the island. at(t, ang, len, p) describes a place on it, t along and ang
// around, len metres from its foot, on the point p: [radius, r, g, b, sway, kind, u, v].
// With seam each ring repeats its first vertex, for bark whose pattern has to wrap.
// Returns the direction it ends in.
function tube(m, pts, sides, seam, at) {
  const n = pts.length, ring = sides + (seam ? 1 : 0), base = m.pos.length / 3;
  let len = 0, tx = 0, ty = 1, tz = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)];
    tx = b[0] - a[0]; ty = b[1] - a[1]; tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    // Some direction across the line, then the one square to both.
    const rx = Math.abs(tz) > 0.9 ? 1 : 0, rz = 1 - rx;
    let ux = ty * rz, uy = tz * rx - tx * rz, uz = -ty * rx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    if (i) len += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    for (let k = 0; k < ring; k++) {
      const ang = k / sides * 6.2832, c = Math.cos(ang), sn = Math.sin(ang);
      const nx = ux * c + vx * sn, ny = uy * c + vy * sn, nz = uz * c + vz * sn;
      const A = at(i / (n - 1), ang, len, p);
      m.v(p[0] + nx * A[0], p[1] + ny * A[0], p[2] + nz * A[0], nx, ny, nz, A[1], A[2], A[3], A[4], A[5], A[6], A[7]);
    }
    if (i) for (let k = 0; k < sides; k++) {
      const q = base + (i - 1) * ring + k, r = base + (i - 1) * ring + (k + 1) % ring;
      m.tri(q, q + ring, r); m.tri(r, q + ring, r + ring);
    }
  }
  return [tx, ty, tz];
}
// An upright stem in bark.
function cylinder(sides, rings, r0, r1, h, col, swayTop) {
  const m = new Mesh(), pts = [];
  for (let i = 0; i <= rings; i++) pts.push([0, h * (i / rings), 0]);
  tube(m, pts, sides + 3, true, (t, ang, len) => [r0 + (r1 - r0) * t, col[0] * 1.3, col[1] * 1.3, col[2] * 1.3, swayTop * t, WOOD, ang / 6.2832, len]);
  return m;
}

function seeded(seed) {
  let s = (seed | 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addLeaflet(m, ox, oy, oz, dirx, diry, dirz, len, wid, col, sway, twist, segs) {
  const dl = Math.hypot(dirx, diry, dirz) || 1;
  dirx /= dl; diry /= dl; dirz /= dl;
  let sx = -dirz, sz = dirx;
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl; sz /= sl;
  const tw = twist || 0;
  const tipC = [col[0] * 1.06, col[1] * 1.14, col[2] * 0.62];
  m.leaf();
  if (segs > 2) {
    // A broad blade: a stalk, then a long oval that arches over under its own weight, folded
    // along the midrib and a little wavy at the edge. Rows of three vertices, so the fold is real.
    let px = ox, py = oy, pz = oz, prev = -1;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const w = wid * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.6) * (1 - 0.2 * t) * (1 + 0.07 * Math.sin(t * 23 + tw * 9));
      // The blade's own direction here: it starts along dir and bends down.
      const bend = t * t * (0.55 + Math.abs(tw) * 0.5), ax = dirx, ay = diry - bend, az = dirz, al = Math.hypot(ax, ay, az) || 1;
      const ux = -ay * dirx / al, uy = Math.hypot(ax, az) / al + 0.2, uz = -ay * dirz / al, ul = Math.hypot(ux, uy, uz) || 1;
      const c = t > 0.8 ? tipC : col, sw = Math.max(sway||0,0.06)*(0.18+t*t*1.2), fold = w * 0.3;
      const row = m.v(px, py, pz, ux / ul, uy / ul, uz / ul, c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, sw, LEAF, 0, t);
      for (const side of [1, -1]) {
        m.v(px + sx * (w + tw * t * 0.3 * wid) * side, py + fold, pz + sz * (w + tw * t * 0.3 * wid) * side,
          ux / ul - sx * side * 0.35, uy / ul, uz / ul - sz * side * 0.35, c[0], c[1], c[2], sw, LEAF, side, t);
      }
      if (prev >= 0) {
        m.tri(prev, row, prev + 1); m.tri(prev + 1, row, row + 1);
        m.tri(prev, prev + 2, row); m.tri(prev + 2, row + 2, row);
      }
      prev = row;
      px += ax / al * len / segs; py += ay / al * len / segs; pz += az / al * len / segs;
    }
    return;
  }
  const vert = (t, side) => {
    // Taper, slight fold, midrib bias, and a soft twist along the blade.
    const w = wid * (1 - Math.pow(t, 1.15) * 0.9) * (0.92 + 0.08 * Math.sin(t * 9));
    const fold = side * (0.35 + 0.25 * t) * wid * 0.45;
    const droop = t * t * len * (0.18 + Math.abs(tw) * 0.12);
    const twistOff = tw * t * t * len * 0.12;
    const x = ox + dirx * len * t + sx * (w * side + twistOff) + dirx * fold * 0.15;
    const y = oy + diry * len * t - droop + Math.abs(side) * fold * 0.35;
    const z = oz + dirz * len * t + sz * (w * side + twistOff) + dirz * fold * 0.15;
    const c = t > 0.68 ? tipC : col;
    const nx = dirx * 0.15 + sx * side * 0.35, nz = dirz * 0.15 + sz * side * 0.35;
    return m.v(x, y, z, nx, 0.85 + 0.1 * (1 - Math.abs(side)), nz, c[0], c[1], c[2], Math.max(sway||0,0.06)*(0.18+t*t*1.2), LEAF, side, t);
  };
  const bL = vert(0.0, 1), bR = vert(0.0, -1);
  const mL = vert(0.38, 1), mR = vert(0.38, -1);
  const tip = vert(1, 0);
  m.tri(bL, mL, bR); m.tri(bR, mL, mR);
  m.tri(mL, tip, mR);
}

// A coconut palm, in metres, leaning along +x. Level 0 carries every leaflet. The
// coarser levels keep fewer, wider leaflets on the same trunk and the same fronds,
// so a palm keeps its shape as it recedes.
function makePalm(seed, lod) {
  const rnd = seeded(seed * 9973 + 17);
  const m = new Mesh();
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Four structural families — genuinely different architecture, not scaled clones.
  // 0 young upright dense · 1 classic mature · 2 coastal lean · 3 old tall sparse
  const family = ((seed * 17 + (rnd() * 97) | 0) % 4);
  const age = family === 0 ? 0.12 + rnd() * 0.22 : family === 3 ? 0.72 + rnd() * 0.28 : 0.28 + rnd() * 0.5;
  const coastal = family === 2 ? 0.65 + rnd() * 0.35 : family === 1 ? rnd() * 0.35 : rnd() * 0.2;
  const H = family === 0 ? 4.2 + rnd() * 1.8
    : family === 2 ? 5.5 + rnd() * 2.8
    : family === 3 ? 8.5 + rnd() * 3.5
    : 6.0 + rnd() * 3.2;
  const lean = family === 2 ? 0.35 + rnd() * 0.55
    : family === 3 ? 0.08 + rnd() * 0.28
    : 0.05 + coastal * 0.35 + rnd() * 0.15;
  const topSway = 0.07 + (1 - age) * 0.045 + (family === 2 ? 0.02 : 0);
  const trunkFat = (family === 0 ? 0.08 : family === 3 ? 0.12 : 0.095) + age * 0.04 + rnd() * 0.028;
  const sides = [18, 8, 4][lod], rings = [48, 14, 5][lod];
  // Trunk: out of the ground at an angle, then curving back up toward the light.
  let P = [0, -0.2, 0];
  let last = null;
  const barkTone = [0.32 + age * 0.1 + family * 0.01, 0.28 + age * 0.06, 0.24 + age * 0.05];
  // S-curve / lateral wander — stronger on coastal and old families.
  const bowZ = (rnd() - 0.5) * (family === 2 ? 0.4 : family === 3 ? 0.28 : 0.16);
  const bowX = (rnd() - 0.5) * (family === 2 ? 0.14 : 0.08);
  const taper = family === 3 ? 0.038 : 0.028;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, s = t * H;
    const th = lean * (1 - 0.92 * Math.pow(t, family === 2 ? 0.62 : 0.75));
    const T = unit([Math.sin(th) + bowX * Math.sin(t * 3.1), Math.cos(th), bowZ * Math.sin(t * 2.7)]);
    const X0 = unit(cross(T, [0, 0, 1]));
    const X = Math.hypot(X0[0], X0[1], X0[2]) < 0.2 ? unit(cross(T, [0, 1, 0])) : X0;
    const Z = unit(cross(X, T));
    // Oval cross-section + scar bumps along the height.
    const oval = 0.72 + 0.28 * Math.sin(t * 1.6 + seed);
    const scar = 1 + (family === 1 ? 0.12 : 0.055) * Math.sin(t * [12, 4, 2][lod] * 6.28);
    const r = (trunkFat - taper * t + 0.16 * Math.exp(-s / 0.45) + 0.055 * smooth01(0.92, 1, t)) * scar;
    const row = [];
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * 6.2832, ca = Math.cos(a) * oval, sa = Math.sin(a);
      const nx = X[0] * ca + Z[0] * sa, ny = X[1] * ca + Z[1] * sa, nz = X[2] * ca + Z[2] * sa;
      const shade = 0.92 + 0.1 * Math.sin(a * 3.0 + t * 8.0);
      row.push(m.v(P[0] + nx * r, P[1] + ny * r, P[2] + nz * r, nx, ny, nz, barkTone[0] * shade, barkTone[1] * shade, barkTone[2] * shade, topSway * t * t, BARK, k / sides, s));
    }
    if (last) for (let k = 0; k < sides; k++) { m.tri(last[k], row[k], last[k + 1]); m.tri(last[k + 1], row[k], row[k + 1]); }
    last = row;
    if (i < rings) P = add(P, T, H / rings);
  }
  const C = P;
  // Cap geometry so one palm stays under 65535 verts (packed as uint16).
  const nf = family === 0 ? 22 + ((rnd() * 6) | 0)
    : family === 3 ? 14 + ((rnd() * 5) | 0)
    : family === 2 ? 16 + ((rnd() * 6) | 0)
    : 18 + ((rnd() * 7) | 0);
  const nd = family === 3 ? 2 + ((rnd() * 3) | 0) : 1 + ((rnd() * 2 + age) | 0);
  const nseg = [18, 8, 4][lod], lseg = [4, 3, 2][lod];
  // Whole-crown bias — irregular but coherent attachment around the trunk tip.
  const crownBias = (rnd() - 0.5) * (family === 2 ? 0.75 : 0.5);
  const crownGap = family === 0 ? 0.1 + rnd() * 0.12
    : family === 3 ? 0.24 + rnd() * 0.28
    : 0.15 + rnd() * 0.22;
  const frondLen0 = family === 0 ? 3.2 : family === 3 ? 4.2 : 3.7;
  for (let j = 0; j < nf + nd; j++) {
    const dead = j >= nf;
    // 0 has just opened at the top of the crown. 1 is about to fall.
    const age = dead ? 1.1 : (j + rnd() * 0.7) / nf;
    // Milder azimuth/elevation jitter — extreme random el0 created spiked / broken silhouettes.
    const az0 = j * 2.39996 + crownBias + (rnd() - 0.5) * 0.85 + Math.sin(j * 1.7 + seed) * 0.28;
    // Oldest live fronds drop into a skirt so the palm's outline is a crown, not a fan.
    const skirt = !dead && age > 0.8 ? (age - 0.8) * 1.55 : 0;
    const el0 = dead ? -1.2 - rnd() * 0.25
      : (family === 0 ? 1.1 : 0.98) - Math.pow(age, family === 3 ? 0.98 : 1.08) * (family === 3 ? 2.0 : 1.82)
        - skirt + (rnd() - 0.5) * 0.28 + crownBias * 0.12;
    const L = dead ? 2.3 + rnd() * 0.8
      : frondLen0 + (family === 3 ? 2.1 : 1.85) * Math.sin(Math.min(1, age * 1.15 + 0.1) * Math.PI) + rnd() * 0.5;
    const droop = dead ? 0.12
      : Math.min(1.85, (family === 3 ? 1.0 : family === 2 ? 0.95 : 0.8) + age * 1.05 + rnd() * 0.35);
    const curl = (rnd() - 0.5) * 1.05 + crownBias * 0.35, twist = (rnd() - 0.5) * 2.2 * (0.25 + age);
    // Restrained tip sway weights — large values tore crowns under wind shaders.
    const tipSwayAmt = 0.08 + rnd() * 0.1;
    const widthK = (family === 0 ? 0.017 : 0.014) + rnd() * 0.008;
    const lenK = 0.78 + rnd() * 0.45, hang0 = rnd() * 0.35 + (family === 3 ? 0.12 : 0);
    const fr = seeded(seed * 131 + j * 977 + 5);
    // Rachis rooted at crown — continuous attachment, no floating stubs.
    const pts = [];
    let p = [C[0] + Math.cos(az0) * 0.08, C[1] - 0.18 + (1 - Math.min(age, 1)) * 0.28, C[2] + Math.sin(az0) * 0.08];
    for (let k = 0; k <= nseg; k++) {
      const t = k / nseg;
      const e = el0 - droop * Math.pow(t, 1.75), az = az0 + curl * t * t * (0.65 + t), ro = twist * t;
      const ce = Math.cos(e), se = Math.sin(e), ca = Math.cos(az), sa = Math.sin(az);
      const T = [ce * ca, se, ce * sa], S0 = [-sa, 0, ca], U0 = [-se * ca, ce, -se * sa];
      const cr = Math.cos(ro), sr = Math.sin(ro);
      const S = [S0[0] * cr + U0[0] * sr, S0[1] * cr + U0[1] * sr, S0[2] * cr + U0[2] * sr];
      const U = [U0[0] * cr - S0[0] * sr, U0[1] * cr - S0[1] * sr, U0[2] * cr - S0[2] * sr];
      pts.push({ p: p, T: T, S: S, U: U });
      p = add(p, T, L / nseg);
    }
    const rc = dead ? [0.3, 0.22, 0.12] : [0.27 - age * 0.05, 0.3 - age * 0.06, 0.1];
    const ring = lod === 0 ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : [[1, 0], [-1, 0]];
    let prev = null;
    for (let k = 0; k <= nseg; k++) {
      const q = pts[k], t = k / nseg;
      const w = 0.006 + 0.032 * (1 - t) + 0.045 * Math.max(0, 1 - t / 0.12), hgt = w * 0.5;
      const row = ring.map((ab) => {
        const o = add(add(q.p, q.S, ab[0] * w), q.U, ab[1] * hgt);
        const n0 = lod === 0 ? add(add([0, 0, 0], q.S, ab[0]), q.U, ab[1]) : q.U;
        const n = unit(n0);
        return m.v(o[0], o[1], o[2], n[0], n[1], n[2], rc[0], rc[1], rc[2], topSway + tipSwayAmt * t * t, SOLID);
      });
      if (prev) for (let i = 0; i < (ring.length > 2 ? ring.length : 1); i++) {
        const i1 = (i + 1) % ring.length;
        m.tri(prev[i], row[i], prev[i1]); m.tri(prev[i1], row[i], row[i1]);
      }
      prev = row;
    }
    // Leaflet density by LOD — avoid oversized mid/far blades that stretch under wind.
    const per = Math.max(3, Math.round(L * [13, 4.8, 1.5][lod]));
    const W = widthK * [1.35, 2.6, 4.2][lod] * (dead ? 0.55 : 1);
    const lift = dead ? -0.15 : 0.28 - age * 0.45;
    const hang = dead ? 1.8 : Math.min(1.55, 0.3 + age * 1.25 + hang0);
    const young = sat(1 - age / 0.3), old = sat((age - 0.72) / 0.28);
    const hue = ((seed * 17 + j * 13) % 97) / 97;
    const green = dead ? [0.28, 0.2, 0.1] : [
      0.07 + young * 0.1 + old * 0.08 + hue * 0.045,
      0.28 + young * 0.12 + old * 0.02 + (1 - hue) * 0.05,
      0.04 + young * 0.02 + old * 0.012];
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < per; i++) {
        if (!dead && fr() < crownGap * (0.4 + age * 0.85)) continue;
        // Stable spacing along rachis — less random stagger = fewer intersecting blades.
        const u = (i + 0.4 + (fr() - 0.5) * 0.35 + (side < 0 ? 0.06 : 0)) / per, t = 0.12 + u * 0.88;
        const f = Math.min(nseg - 1e-4, t * nseg), k0 = f | 0, A = pts[k0];
        const T = A.T;
        const len = (dead ? 0.45 : lenK) * Math.pow(Math.sin(Math.PI * (0.06 + 0.92 * Math.pow(u, 0.55))), 0.72)
          * (1 - 0.3 * u) * (0.82 + fr() * 0.28);
        if (len < 0.08) continue;
        const phi = 1.0 - u * 0.5 + (fr() - 0.5) * 0.28 + side * 0.08;
        const lu = lift + (fr() - 0.5) * 0.28 + (side < 0 ? -0.04 : 0.04);
        const cp = Math.cos(phi), sp = Math.sin(phi) * side;
        const d = unit([T[0] * cp + A.S[0] * sp + A.U[0] * lu, T[1] * cp + A.S[1] * sp + A.U[1] * lu, T[2] * cp + A.S[2] * sp + A.U[2] * lu]);
        const hg = hang * (0.8 + fr() * 0.35);
        const tone = (0.8 + fr() * 0.35) * (0.5 + 0.5 * smooth01(0.15, 2.2, t * L)) * (1 - 0.22 * Math.min(1, age));
        // Shared sway weight along this leaflet (shader phases by uv, not by random per vert).
        const sw0 = topSway + tipSwayAmt * t * t;
        const B = pts[k0 + 1].p, fk = f - k0;
        let q = [A.p[0] + (B[0] - A.p[0]) * fk, A.p[1] + (B[1] - A.p[1]) * fk, A.p[2] + (B[2] - A.p[2]) * fk];
        let pl = -1, pr = -1;
        // Mild fold shared for the whole leaflet — avoids left/right normal spikes.
        const fold0 = 0.28 + fr() * 0.12;
        const twistN = (fr() - 0.5) * 0.1;
        m.leaf();
        for (let k = 0; k <= lseg; k++) {
          const s = k / lseg;
          const dir = unit([d[0], d[1] - hg * Math.pow(s, 1.25), d[2]]);
          let n = cross(T, dir);
          n = Math.hypot(n[0], n[1], n[2]) < 0.05 ? unit(A.U) : unit([n[0] * side, n[1] * side, n[2] * side]);
          const a = unit(cross(n, dir));
          const w = W * Math.min(1, 0.45 + s * 3.2) * Math.pow(1 - Math.pow(s, 2.1), 0.85);
          const brown = old * s * s * 0.7;
          const cr = (green[0] * (1 - brown) + 0.3 * brown) * tone, cg = (green[1] * (1 - brown) + 0.2 * brown) * tone, cb = (green[2] * (1 - brown) + 0.07 * brown) * tone;
          const sw = sw0 + 0.04 * s;
          if (k === lseg) {
            if (pl < 0 || pr < 0) break;
            const tip = m.v(q[0], q[1], q[2], n[0], n[1], n[2], cr, cg, cb, sw, LEAF, 0, 1);
            m.tri(pl, tip, pr);
          } else {
            const fold = fold0 + 0.18 * s;
            const ax = a[0] + n[0] * twistN, ay = a[1] + n[1] * twistN, az = a[2] + n[2] * twistN;
            const al = Math.hypot(ax, ay, az) || 1;
            const bx = ax / al, by = ay / al, bz = az / al;
            const nl = unit([n[0] + bx * fold, n[1] + by * fold, n[2] + bz * fold]);
            const nr = unit([n[0] - bx * fold, n[1] - by * fold, n[2] - bz * fold]);
            const l = m.v(q[0] + bx * w, q[1] + by * w, q[2] + bz * w, nl[0], nl[1], nl[2], cr, cg, cb, sw, LEAF, 1, s);
            const r = m.v(q[0] - bx * w, q[1] - by * w, q[2] - bz * w, nr[0], nr[1], nr[2], cr * 0.92, cg * 0.95, cb, sw, LEAF, -1, s);
            if (pl >= 0) { m.tri(pl, l, pr); m.tri(pr, l, r); }
            pl = l; pr = r;
          }
          q = add(q, dir, len / lseg);
        }
      }
    }
  }
  if (lod < 2) {
    const nuts = 4 + ((rnd() * 7) | 0);
    for (let i = 0; i < nuts; i++) {
      const a = rnd() * 6.283, rr = 0.2 + rnd() * 0.12, from = m.sway.length;
      const nut = icosphere(1, 0.115 + rnd() * 0.03, rnd() < 0.6 ? [0.2, 0.27, 0.07] : [0.3, 0.24, 0.1]);
      appendMesh(m, nut, C[0] + Math.cos(a) * rr, C[1] - 0.45 - rnd() * 0.3, C[2] + Math.sin(a) * rr, rnd() * 6, 1, null, 1.25);
      for (let k = from; k < m.sway.length; k++) m.sway[k] = topSway;
    }
  }
  return m;
}

// Fallen palm frond litter: a single rachis with a few dry leaflets, for beach / grove floor.
function makeFallenFrond(seed) {
  const rnd = seeded(seed * 419 + 9);
  const m = new Mesh();
  const L = 1.6 + rnd() * 1.4;
  const curl = (rnd() - 0.5) * 0.9;
  const brown = [0.28 + rnd() * 0.1, 0.2 + rnd() * 0.08, 0.08 + rnd() * 0.05];
  const pts = [];
  let p = [0, 0.02, 0];
  const segs = 7;
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const yaw = curl * t * t;
    const lift = 0.04 * Math.sin(t * Math.PI) - 0.02 * t;
    const T = [Math.cos(yaw), lift * 4, Math.sin(yaw)];
    const len = Math.hypot(T[0], T[1], T[2]) || 1;
    T[0] /= len; T[1] /= len; T[2] /= len;
    const S = [-T[2], 0, T[0]];
    pts.push({ p: p.slice(), T, S });
    p = [p[0] + T[0] * (L / segs), p[1] + T[1] * (L / segs), p[2] + T[2] * (L / segs)];
  }
  let prev = null;
  for (let k = 0; k <= segs; k++) {
    const q = pts[k], t = k / segs, w = 0.012 * (1 - t * 0.7);
    const a = m.v(q.p[0] + q.S[0] * w, q.p[1], q.p[2] + q.S[2] * w, 0, 1, 0, brown[0], brown[1], brown[2], 0, SOLID);
    const b = m.v(q.p[0] - q.S[0] * w, q.p[1], q.p[2] - q.S[2] * w, 0, 1, 0, brown[0], brown[1], brown[2], 0, SOLID);
    if (prev) { m.tri(prev, a, prev + 1); m.tri(prev + 1, a, b); }
    prev = a;
  }
  const nLeaf = 5 + ((rnd() * 4) | 0);
  for (let i = 0; i < nLeaf; i++) {
    const t = 0.15 + rnd() * 0.75, f = t * segs, k0 = Math.min(segs - 1, f | 0);
    const A = pts[k0], side = rnd() < 0.5 ? -1 : 1;
    const len = 0.18 + rnd() * 0.35 * (1 - t * 0.5);
    const col = [brown[0] * (0.85 + rnd() * 0.3), brown[1] * (0.9 + rnd() * 0.25), brown[2]];
    addLeaflet(m, A.p[0], A.p[1] + 0.01, A.p[2],
      A.T[0] * 0.2 + A.S[0] * side, -0.15 - rnd() * 0.2, A.T[2] * 0.2 + A.S[2] * side,
      len, 0.018 + rnd() * 0.012, col, 0.1, (rnd() - 0.5) * 0.6);
  }
  return m;
}

// Fern seed%4.
function makeFern(seed) {
  const rnd = seeded(seed || 2);
  const m = new Mesh(), form = seed % 4;
  if (form === 1) { for (let i = 0; i < 8; i++) { const a = i * 0.785, c = Math.cos(a), s = Math.sin(a); addLeaflet(m, c * 0.05, 0.02, s * 0.05, c * 0.28, 1, s * 0.28, 0.38, 0.05, [0.06, 0.28, 0.07], 0.5, 0, 5); } addPlantContactDisk(m, 0.18); return m; }
  const tall = (seed % 5) === 0;
  const trunkH = tall ? 0.35 + rnd() * 0.55 : 0;
  if (tall) {
    const bark = cylinder(6, 5, 0.045, 0.03, trunkH, [0.22, 0.18, 0.12], 0.02);
    appendMesh(m, bark, 0, 0, 0, rnd() * 3, 1, null, 1);
  }
  const n = tall ? 5 + (seed % 3) : 6 + (seed % 4);
  const baseY = trunkH;
  for (let i = 0; i < n; i++) {
    const ang = i / n * Math.PI * 2 + rnd() * 0.7 + Math.sin(i * 1.7) * 0.2;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const sx = -dz, sz = dx;
    const len = (tall ? 0.55 : 0.38) + rnd() * (tall ? 0.35 : 0.28);
    const lift = tall ? 0.55 + rnd() * 0.35 : 0.35 + rnd() * 0.4;
    const droop = 0.55 + rnd() * 0.7;
    const steps = tall ? 9 : 8;
    const col = [0.07 + rnd() * 0.05, 0.32 + rnd() * 0.12, 0.06 + rnd() * 0.03];
    // Rachis as a thin arched stalk.
    let prev = -1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const e = lift - droop * Math.pow(t, 1.6);
      const x = dx * t * len, z = dz * t * len;
      const y = baseY + Math.sin(Math.max(0, e)) * len * 0.22 + t * len * Math.sin(e) * 0.35 - t * t * len * 0.08;
      const rr = 0.008 * (1 - t * 0.7);
      const a0 = m.v(x + sx * rr, y, z + sz * rr, sx, 0.2, sz, col[0] * 0.7, col[1] * 0.7, col[2] * 0.7, 0.25 + t * 0.4, SOLID);
      const a1 = m.v(x - sx * rr, y, z - sz * rr, -sx, 0.2, -sz, col[0] * 0.7, col[1] * 0.7, col[2] * 0.7, 0.25 + t * 0.4, SOLID);
      if (prev >= 0) { m.tri(prev, a0, prev + 1); m.tri(prev + 1, a0, a1); }
      prev = a0;
      if (s === 0 || s === steps) continue;
      // Paired pinnae, longest mid-frond, smaller toward tip and base.
      const bell = Math.sin(t * Math.PI);
      const pinLen = (0.05 + bell * (tall ? 0.14 : 0.11)) * (0.75 + rnd() * 0.5);
      const pinW = 0.008 + bell * 0.01;
      for (let side = -1; side <= 1; side += 2) {
        const stagger = (side < 0 ? 0.02 : 0) + (rnd() - 0.5) * 0.03;
        addLeaflet(m, x + dx * stagger, y, z + dz * stagger,
          dx * 0.15 + sx * side, 0.05 - t * 0.25, dz * 0.15 + sz * side,
          pinLen, pinW, col, 0.4 + t * 0.55, (rnd() - 0.5) * 0.4);
      }
    }
  }
  addPlantContactDisk(m, tall ? 0.3 : 0.22, [0.04, 0.05, 0.03]);
  return m;
}

// Small understory tree / juvenile palm-like canopy: short trunk, irregular radial leaves.
function makeCanopy(seed, lod) {
  const rnd = seeded(seed || 5);
  const m = new Mesh();
  const H = 0.55 + rnd() * 0.45;
  const trunk = cylinder(7, 7, 0.085 + rnd() * 0.04, 0.035 + rnd() * 0.02, H, [0.28 + rnd() * 0.06, 0.18 + rnd() * 0.05, 0.11], 0.035);
  appendMesh(m, trunk, 0, 0, 0, rnd() * 3, 1, null, 1);
  const form = seed % 3;
  // More leaves + arched midrib segs even on coarse LOD — less cardy stamp silhouette.
  const leaves = form === 0 ? 14 + (seed % 5) : form === 1 ? 18 + (seed % 6) : 12 + (seed % 5);
  const segs = lod ? 5 : 7;
  for (let i = 0; i < leaves; i++) {
    const ang = i * 2.399 + rnd() * 0.55;
    const reach = (form === 1 ? 0.22 : 0.3) + rnd() * (form === 2 ? 0.4 : 0.28);
    const wid = form === 2 ? 0.14 + rnd() * 0.06 : 0.08 + rnd() * 0.05;
    const col = [0.07 + rnd() * 0.05, 0.3 + rnd() * 0.12, 0.045 + rnd() * 0.035];
    const up = form === 0 ? 0.55 + rnd() * 0.35 : 0.12 + rnd() * 0.4;
    addLeaflet(m, Math.cos(ang) * 0.05, H - 0.02, Math.sin(ang) * 0.05,
      Math.cos(ang), up, Math.sin(ang), reach, wid, col, 0.22 + rnd() * 0.12, (rnd() - 0.5) * 0.5, segs);
  }
  return m;
}

// Gap-edge sapling — distinct anatomy from makeCanopy / scaled makeTree.
// Thin bark whip + 1–3 forked laterals + sparse leaflets (not a understory fan stamp).
function makeSapling(seed, lod) {
  const sd = (seed | 0) || 1, rnd = seeded(sd * 41 + 19), m = new Mesh();
  const habit = Math.abs(sd) % 4; // 0 whip · 1 forked · 2 leaning · 3 bushy tip
  const H = habit === 3 ? 0.42 + rnd() * 0.2 : 0.55 + rnd() * 0.35;
  const lean = (habit === 2 ? 0.18 : 0.05) * (rnd() - 0.5) * 2;
  const bark = [0.17 + rnd() * 0.06, 0.12 + rnd() * 0.04, 0.08 + rnd() * 0.03];
  const rings = lod ? 4 : 7;
  const pts = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    pts.push([lean * t * t + Math.sin(t * 4.2 + sd) * 0.015, H * t, Math.sin(t * 3.1) * 0.012 * (habit === 2 ? 1.4 : 1)]);
  }
  addLimb(m, pts, 0.018 + rnd() * 0.008, 0.006 + rnd() * 0.004, lod ? 5 : 8, bark, 0, 0.02, 0.35 + rnd() * 0.2);
  const arms = habit === 1 ? 2 + ((rnd() * 2) | 0) : habit === 3 ? 3 + ((rnd() * 2) | 0) : 1 + ((rnd() * 2) | 0);
  for (let a = 0; a < arms; a++) {
    const t0 = 0.45 + rnd() * 0.4;
    const base = pts[Math.min(rings, Math.round(t0 * rings))];
    const ang = a * 2.1 + rnd() * 0.8;
    const reach = 0.08 + rnd() * 0.14;
    const tip = [
      base[0] + Math.cos(ang) * reach,
      base[1] + reach * (0.35 + rnd() * 0.55),
      base[2] + Math.sin(ang) * reach
    ];
    addLimb(m, [base, tip], 0.008, 0.003, lod ? 3 : 5, bark, 0.01, 0.028, 0);
    if (!lod) {
      const nLeaf = habit === 3 ? 3 + ((rnd() * 2) | 0) : 2 + ((rnd() * 2) | 0);
      for (let k = 0; k < nLeaf; k++) {
        const col = [0.08 + rnd() * 0.05, 0.34 + rnd() * 0.1, 0.05 + rnd() * 0.03];
        const ya = ang + (k - 1) * 0.55;
        addLeaflet(m, tip[0], tip[1], tip[2],
          Math.cos(ya) * 0.5, 0.35 + rnd() * 0.45, Math.sin(ya) * 0.5,
          0.07 + rnd() * 0.08, 0.018 + rnd() * 0.014, col, 0.35 + rnd() * 0.2, (rnd() - 0.5) * 0.5, 3);
      }
    }
  }
  // A few tip leaflets even on coarse LOD so the silhouette is leafy, not a stick.
  const tip = pts[pts.length - 1];
  const tipN = lod ? 3 : 5;
  for (let k = 0; k < tipN; k++) {
    const a = k / tipN * 6.2832 + rnd() * 0.4;
    const col = [0.09 + rnd() * 0.04, 0.36 + rnd() * 0.08, 0.06];
    addLeaflet(m, tip[0], tip[1], tip[2],
      Math.cos(a) * 0.4, 0.55 + rnd() * 0.35, Math.sin(a) * 0.4,
      0.06 + rnd() * 0.05, 0.016 + rnd() * 0.01, col, 0.4, (rnd() - 0.5) * 0.4, lod ? 0 : 3);
  }
  return m;
}

// Broad-leaf understory: banana-like large blades or multi-fan tropical foliage.
function makeBroad(seed, lod) {
  const rnd = seeded(seed || 3);
  const m = new Mesh();
  const form = seed % 3;
  const H = form === 0 ? 0.28 + rnd() * 0.2 : 0.38 + rnd() * 0.28;
  const trunk = cylinder(7, 5, form === 0 ? 0.05 : 0.07, 0.03, H, [0.28, 0.2, 0.12], 0.025);
  appendMesh(m, trunk, 0, 0, 0, rnd() * 3, 1, null, 1);
  const bladeSegs = lod ? 4 : 7;
  if (form === 0) {
    // Large single blades — banana / heliconia style (arched midrib, not flat cards).
    const n = 5 + (seed % 4);
    for (let i = 0; i < n; i++) {
      const ang = i / n * Math.PI * 2 + rnd() * 0.6;
      const col = [0.1 + rnd() * 0.04, 0.36 + rnd() * 0.1, 0.07];
      addLeaflet(m, Math.cos(ang) * 0.04, H * 0.7, Math.sin(ang) * 0.04,
        Math.cos(ang) * 0.4, 0.75 + rnd() * 0.4, Math.sin(ang) * 0.4,
        0.42 + rnd() * 0.22, 0.085 + rnd() * 0.04, col, 0.4, (rnd() - 0.5) * 0.35, bladeSegs);
    }
  } else {
    const fans = 6 + (seed % 5);
    for (let i = 0; i < fans; i++) {
      const ang = i / fans * Math.PI * 2 + rnd() * 0.5;
      const reach = 0.24 + rnd() * 0.26;
      const x = Math.cos(ang) * reach * 0.35, z = Math.sin(ang) * reach * 0.35;
      const nLeaf = form === 1 ? 6 : 4 + ((rnd() * 3) | 0);
      for (let k = 0; k < nLeaf; k++) {
        const a = ang + (k - (nLeaf - 1) * 0.5) * (0.22 + rnd() * 0.12);
        const col = [0.08 + rnd() * 0.06, 0.3 + rnd() * 0.12, 0.05 + rnd() * 0.035];
        addLeaflet(m, x, H * (0.55 + rnd() * 0.3), z, Math.cos(a), 0.25 + rnd() * 0.45, Math.sin(a),
          0.18 + rnd() * 0.16, 0.035 + rnd() * 0.03, col, 0.3 + rnd() * 0.2, (rnd() - 0.5) * 0.45, lod ? 3 : 5);
      }
    }
  }
  return m;
}

function makeShrub(seed) {
  const rnd = seeded(seed || 9);
  const m = new Mesh();
  const dense = seed % 2 === 0;
  const fans = dense ? 11 + (seed % 6) : 7 + (seed % 5);
  for (let i = 0; i < fans; i++) {
    const ang = i / fans * Math.PI * 2 + rnd() * 0.9;
    const y = 0.01 + rnd() * 0.08;
    const nLeaf = dense ? 9 : 6 + ((rnd() * 3) | 0);
    for (let k = 0; k < nLeaf; k++) {
      const a = ang + (k - (nLeaf - 1) * 0.5) * (0.28 + rnd() * 0.2);
      const young = rnd() < 0.25;
      const col = young
        ? [0.22 + rnd() * 0.1, 0.4 + rnd() * 0.1, 0.1]
        : [0.12 + rnd() * 0.1, 0.28 + rnd() * 0.12, 0.06 + rnd() * 0.03];
      // Arched midrib (segs≥3) — flat 5-vert cards read as stamp cards under canopy.
      addLeaflet(m, Math.cos(ang) * (0.03 + rnd() * 0.04), y, Math.sin(ang) * (0.03 + rnd() * 0.04),
        Math.cos(a), 0.4 + rnd() * 0.55, Math.sin(a),
        0.12 + rnd() * 0.14, 0.022 + rnd() * 0.025, col, 0.45 + rnd() * 0.2, (rnd() - 0.5) * 0.5, 4);
    }
  }
  addPlantContactDisk(m, dense ? 0.24 : 0.18, [0.05, 0.05, 0.03]);
  return m;
}

// Climbing vine: woody stem spiraling up a host, with dense irregular leaflets.
function makeClimbingVine(seed) {
  const rnd = seeded((seed | 0) * 19 + 3);
  const m = new Mesh();
  const H = 1.35 + rnd() * 1.6;
  const turns = 1.4 + rnd() * 1.8;
  const rad = 0.06 + rnd() * 0.1;
  const pts = [];
  const rings = 12;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const a = t * turns * 6.2832 + rnd() * 0.08;
    pts.push([Math.cos(a) * rad * (0.55 + 0.55 * t), H * t, Math.sin(a) * rad * (0.55 + 0.55 * t)]);
  }
  const bark = [0.2 + rnd() * 0.08, 0.14 + rnd() * 0.05, 0.08 + rnd() * 0.04];
  tube(m, pts, 5, false, (t, ang, len) => [
    0.016 * (1 - t * 0.4), bark[0], bark[1], bark[2], 0.15 + t * 0.55, WOOD, ang / 6.2832, len
  ]);
  const nLeaf = 14 + ((rnd() * 10) | 0);
  for (let i = 0; i < nLeaf; i++) {
    const t = 0.08 + rnd() * 0.88;
    const a = t * turns * 6.2832;
    const px = Math.cos(a) * rad * (0.55 + 0.55 * t);
    const pz = Math.sin(a) * rad * (0.55 + 0.55 * t);
    const py = H * t;
    const dead = rnd() < 0.16;
    const col = dead
      ? [0.28 + rnd() * 0.1, 0.2 + rnd() * 0.08, 0.08 + rnd() * 0.04]
      : [0.06 + rnd() * 0.045, 0.3 + rnd() * 0.12, 0.045 + rnd() * 0.03];
    const side = rnd() < 0.5 ? -1 : 1;
    addLeaflet(m, px, py, pz,
      Math.cos(a + side) * 0.7, 0.2 - rnd() * 0.4, Math.sin(a + side) * 0.7,
      0.11 + rnd() * 0.16, 0.02 + rnd() * 0.018, col, 0.55 + rnd() * 0.35, (rnd() - 0.5) * 0.7);
  }
  return m;
}

// Hanging vine / liana cascade from an anchor height.
function makeHangingVine(seed) {
  const rnd = seeded((seed | 0) * 23 + 7);
  const m = new Mesh();
  const strands = 3 + ((rnd() * 3) | 0);
  for (let s = 0; s < strands; s++) {
    const ox = (rnd() - 0.5) * 0.28, oz = (rnd() - 0.5) * 0.28;
    const drop = 1.1 + rnd() * 1.6;
    const sway = (rnd() - 0.5) * 0.45;
    const pts = [];
    const rings = 10;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const curl = Math.sin(t * 4.2 + s) * 0.06 * t;
      pts.push([ox + sway * t * t + curl, -drop * t, oz + Math.cos(t * 3.1 + s) * 0.045 * t]);
    }
    const bark = [0.18 + rnd() * 0.07, 0.13 + rnd() * 0.05, 0.07];
    tube(m, pts, 4, false, (t, ang, len) => [
      0.012 * (1 - t * 0.45), bark[0], bark[1], bark[2], 0.4 + t * 0.7, WOOD, ang / 6.2832, len
    ]);
    const nLeaf = 8 + ((rnd() * 7) | 0);
    for (let i = 0; i < nLeaf; i++) {
      const t = 0.1 + rnd() * 0.85;
      const px = ox + sway * t * t, py = -drop * t, pz = oz;
      const dead = rnd() < 0.2;
      const col = dead
        ? [0.32 + rnd() * 0.1, 0.22 + rnd() * 0.08, 0.09]
        : [0.07 + rnd() * 0.045, 0.32 + rnd() * 0.11, 0.05];
      addLeaflet(m, px, py, pz,
        (rnd() - 0.5) * 1.2, -0.15 - rnd() * 0.55, (rnd() - 0.5) * 1.2,
        0.1 + rnd() * 0.14, 0.018 + rnd() * 0.016, col, 0.65 + rnd() * 0.3, (rnd() - 0.5) * 0.8);
    }
  }
  return m;
}

// Moss pillow / low ground cover — soft irregular mound of fronds.
function makeMossClump(seed) {
  const rnd = seeded((seed | 0) * 11 + 5);
  const m = new Mesh(), form = seed % 4;
  const tufts = 14 + form * 3 + ((rnd() * 12) | 0);
  for (let i = 0; i < tufts; i++) {
    const ang = rnd() * 6.2832;
    const r = rnd() * (0.18 + form * 0.055);
    const ox = Math.cos(ang) * r, oz = Math.sin(ang) * r;
    const dead = rnd() < 0.1;
    const bright = !dead && rnd() < 0.18;
    const col = dead
      ? [0.2 + rnd() * 0.06, 0.18 + rnd() * 0.05, 0.07]
      : bright
        ? [0.1 + rnd() * 0.05, 0.42 + rnd() * 0.1 + form * 0.015, 0.08 + rnd() * 0.04]
        : [0.045 + rnd() * 0.035, 0.38 + rnd() * 0.1 + form * 0.015, 0.055 + rnd() * 0.035];
    const nLeaf = 4 + ((rnd() * 4) | 0);
    for (let k = 0; k < nLeaf; k++) {
      const a = ang + (k - 1) * 0.35 + rnd() * 0.25;
      addLeaflet(m, ox, rnd() * 0.014, oz,
        Math.cos(a) * 0.25, 0.85 + form * 0.08 + rnd() * 0.3, Math.sin(a) * 0.25,
        0.028 + rnd() * (0.055 + form * 0.014), 0.011 + rnd() * 0.018, col, 0.18 + rnd() * 0.22, (rnd() - 0.5) * 0.35);
    }
  }
  return m;
}

// Surface root snarl — nature reclaiming bare soil / rock feet.
function makeRootSnarl(seed) {
  const rnd = seeded((seed | 0) * 31 + 2);
  const m = new Mesh();
  const arms = 3 + ((rnd() * 3) | 0);
  for (let a = 0; a < arms; a++) {
    const yaw = a / arms * 6.2832 + rnd() * 0.8;
    const len = 0.25 + rnd() * 0.45;
    const pts = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bend = Math.sin(t * 2.8 + a) * 0.08;
      pts.push([
        Math.cos(yaw) * len * t + Math.cos(yaw + 1.57) * bend,
        0.01 + Math.sin(t * 3.1) * 0.025 * (1 - t),
        Math.sin(yaw) * len * t + Math.sin(yaw + 1.57) * bend
      ]);
    }
    const bark = [0.16 + rnd() * 0.06, 0.11 + rnd() * 0.04, 0.07];
    tube(m, pts, 4, true, (t, ang, len) => [
      0.014 * (1 - t * 0.65) * (1 + 0.08 * Math.sin(ang * 3 + t * 5)),
      bark[0] * (0.9 + 0.12 * Math.sin(ang * 2)), bark[1] * 0.95, bark[2],
      0.02, BARK, ang / 6.2832, len
    ]);
  }
  return m;
}

// Fallen deadwood: a curved tapering bole with a broken stub and optional short limb.
// Forest-floor litter — not a standing tree; stay low so walk collision can ignore it.
function makeFallenLog(seed) {
  const rnd = seeded((seed | 0) * 47 + 11);
  const m = new Mesh();
  const L = 1.1 + rnd() * 1.6;
  const fat = 0.055 + rnd() * 0.04;
  const yawCurl = (rnd() - 0.5) * 0.55;
  const bark = [0.14 + rnd() * 0.07, 0.1 + rnd() * 0.05, 0.07 + rnd() * 0.03];
  const pts = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = yawCurl * t * t;
    pts.push([
      Math.cos(a) * L * t,
      0.02 + Math.sin(t * Math.PI) * 0.04 * (0.4 + rnd() * 0.2) - t * 0.01,
      Math.sin(a) * L * t * 0.35 + Math.sin(t * 4.2) * 0.03
    ]);
  }
  addLimb(m, pts, fat, fat * (0.35 + rnd() * 0.2), 8, bark, 0, 0, 0);
  // Broken tip flare / ragged end (short reverse stub).
  const tip = pts[pts.length - 1];
  const mid = pts[pts.length - 2] || tip;
  const broken = [
    tip[0] + (tip[0] - mid[0]) * 0.35,
    tip[1] + 0.01,
    tip[2] + (tip[2] - mid[2]) * 0.35
  ];
  addLimb(m, [tip, broken], fat * 0.38, fat * 0.08, 5, [
    bark[0] * 0.7, bark[1] * 0.65, bark[2] * 0.55
  ], 0, 0, 0);
  if (rnd() > 0.35) {
    const k = 2 + ((rnd() * (steps - 3)) | 0);
    const b0 = pts[k];
    const side = rnd() < 0.5 ? 1 : -1;
    const stub = [
      b0[0] + side * (0.12 + rnd() * 0.18),
      b0[1] + 0.05 + rnd() * 0.08,
      b0[2] + (rnd() - 0.5) * 0.12
    ];
    addLimb(m, [b0, stub], fat * 0.28, fat * 0.08, 5, bark, 0, 0, 0);
  }
  // Moss cushions on the upper face — same leaflets as floor moss, kept sparse.
  const tufts = 3 + ((rnd() * 4) | 0);
  for (let i = 0; i < tufts; i++) {
    const t = 0.15 + rnd() * 0.7;
    const f = t * steps, k0 = Math.min(steps - 1, f | 0);
    const A = pts[k0];
    const col = [0.05 + rnd() * 0.03, 0.32 + rnd() * 0.1, 0.06 + rnd() * 0.03];
    const nLeaf = 3 + ((rnd() * 2) | 0);
    for (let k = 0; k < nLeaf; k++) {
      const a = rnd() * 6.2832;
      addLeaflet(m, A[0], A[1] + fat * 0.55, A[2],
        Math.cos(a) * 0.3, 0.7 + rnd() * 0.4, Math.sin(a) * 0.3,
        0.035 + rnd() * 0.04, 0.014 + rnd() * 0.012, col, 0.12, (rnd() - 0.5) * 0.3);
    }
  }
  return m;
}

function makeRock(seed, lod) {
  // A boulder is a lump that has lost pieces along planes, and has then had its edges
  // worn round: the cuts give it faces, the shared normals take the knife edge off them.
  const src = icosphere(lod ? 2 : 3, 1, [0.4, 0.4, 0.4]);
  const sd = (seed | 0) || 1;
  const rnd = seeded(sd * 7 + 3);
  const planes = [];
  const count = 9 + (Math.abs(sd) % 5);
  for (let i = 0; i < count; i++) {
    const a = rnd() * 6.283, py = rnd() * 1.7 - 0.45;
    const l = Math.hypot(1, py);
    planes.push([Math.cos(a) / l, py / l, Math.sin(a) / l, 0.38 + rnd() * 0.48]);
  }
  // Stretch axes so rocks are not sphere-derived blobs.
  const ax = 0.75 + rnd() * 0.55, ay = 0.55 + rnd() * 0.5, az = 0.7 + rnd() * 0.6;
  const n = src.pos.length / 3;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x = src.pos[i * 3] * ax, y = src.pos[i * 3 + 1] * ay, z = src.pos[i * 3 + 2] * az;
    const lump = 1 + (vnoise(x * 1.6 + sd, z * 1.6 + y * 1.3) - 0.5) * 0.7;
    x *= lump; y *= lump; z *= lump;
    for (let k = 0; k < planes.length; k++) {
      const pl = planes[k];
      const d = x * pl[0] + y * pl[1] + z * pl[2] - pl[3];
      if (d > 0) { x -= pl[0] * d; y -= pl[1] * d; z -= pl[2] * d; }
    }
    const fine = (vnoise(x * 6.5 + sd, z * 6.5 + y * 5.1) - 0.5) * 0.09;
    const chip = (vnoise(x * 14 + sd * 3, z * 14 + y * 11) - 0.55) * 0.05;
    x += src.nrm[i * 3] * (fine + chip); z += src.nrm[i * 3 + 2] * (fine + chip);
    y = (y + src.nrm[i * 3 + 1] * (fine + chip)) * (y < 0 ? 0.42 : 0.78);
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
  }
  const N = new Float32Array(n * 3);
  for (let f = 0; f < src.idx.length; f += 3) {
    const ia = src.idx[f] * 3, ib = src.idx[f + 1] * 3, ic = src.idx[f + 2] * 3;
    const ux = P[ib] - P[ia], uy = P[ib + 1] - P[ia + 1], uz = P[ib + 2] - P[ia + 2];
    const wx = P[ic] - P[ia], wy = P[ic + 1] - P[ia + 1], wz = P[ic + 2] - P[ia + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const k of [ia, ib, ic]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
  }
  const m = new Mesh();
  for (let i = 0; i < n; i++) {
    const mx = P[i * 3], my = P[i * 3 + 1], mz = P[i * 3 + 2];
    const nl = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1, ny = N[i * 3 + 1] / nl;
    // Bedding lines, weathering on top, a dark tide stain at the foot.
    const strata = 0.84 + 0.16 * Math.sin(my * 11 + vnoise(mx * 2.1 + sd, mz * 2.1) * 5);
    const patch = 0.8 + 0.4 * vnoise(mx * 3.3 + sd, mz * 3.3 + my * 2.7);
    const top = ny > 0.55 ? vnoise(mx * 4 + 9, mz * 4) : 0;
    const foot = 1 - 0.45 * smooth01(0.05, -0.3, my);
    const k = strata * patch * foot;
    // Mute chroma — weathered volcanic rock, not painted grey plastic.
    const lichen = top * (0.5 + 0.5 * vnoise(mx * 7 + 2, mz * 7));
    const oxide = (1 - top) * smooth01(0.42, 0.78, patch) * 0.28;
    const salt = smooth01(0.4, -0.08, my) * (0.25 + 0.55 * vnoise(mx * 8 + sd, mz * 8));
    m.v(mx, my, mz, N[i * 3] / nl, ny, N[i * 3 + 2] / nl,
      0.27 * k * (1 - top * 0.16) * (1 - lichen * 0.1) * (1 + oxide * 0.9) * (1 - salt * 0.2) + salt * 0.2,
      0.24 * k * (1 + top * 0.05 + lichen * 0.28) * (1 - oxide * 0.22) + salt * 0.18,
      0.2 * k * (1 - top * 0.2) * (1 - lichen * 0.06) * (1 - oxide * 0.4) + salt * 0.15, 0, ROCK);
  }
  for (let f = 0; f < src.idx.length; f += 3) m.tri(src.idx[f], src.idx[f + 1], src.idx[f + 2]);
  return m;
}

// The same clearings in the tree placement and in the ground under the trees.
// Sines, so the shader can evaluate exactly what this does.
function forestNoise(x, z) {
  return Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.5)
    + 0.6 * Math.sin((x + z) * 0.053 + 2.1) * Math.sin((x - z) * 0.047 + 0.4)
    + 0.35 * Math.sin(x * 0.11 + 3.0) * Math.sin(z * 0.13 + 1.0);
}
function forestMask(x, z, h, grad) {
  return smooth01(1.9, 4.4, h) * (1 - smooth01(0.55, 1.0, grad)) * smooth01(-0.62, -0.12, forestNoise(x, z));
}

// Domain-warped multi-scale density — organic clusters, never a sow grid or noise rings.
function warpXZ(x, z, amp, freq) {
  const wx = (vnoise(x * freq + 17.1, z * freq + 3.7) - 0.5) * amp;
  const wz = (vnoise(x * freq + 9.2, z * freq + 21.4) - 0.5) * amp;
  return [x + wx, z + wz];
}
function clusterField(x, z) {
  const a = warpXZ(x, z, 14, 0.018);
  const b = warpXZ(a[0], a[1], 4.5, 0.055);
  const broad = vnoise(b[0] * 0.011 + 1.1, b[1] * 0.011);
  const mid = vnoise(b[0] * 0.038 + 4.7, b[1] * 0.038);
  const fine = vnoise(b[0] * 0.11 + 8.3, b[1] * 0.11);
  // Soft lobes, not concentric rings: product of warped scales with a low floor.
  return Math.min(1, broad * 0.48 + mid * 0.34 + fine * 0.22);
}
// Ecological preferences: moisture, shade, slope, near-water, canopy cover.
function ecoPrefs(x, z, h, sl) {
  const moist = smooth01(0.15, 2.4, h) * (1 - smooth01(0.18, 0.75, sl)) * (0.4 + 0.6 * vnoise(x * 0.021 + 3, z * 0.021));
  const shade = forestMask(x, z, h, sl);
  const nearWater = smooth01(2.8, 0.35, h) * smooth01(-0.4, 0.55, h);
  const beachEdge = smooth01(0.2, 1.1, h) * (1 - smooth01(1.6, 3.2, h));
  const jungle = clusterField(x, z) * smooth01(0.9, 3.5, h) * (1 - smooth01(0.45, 0.9, sl));
  // The six numbers above stay the placement fingerprint. memory is the rain
  // the ground still holds, habitat is the class the placers read, and vigor is
  // plant condition from that memory (not a remesh).
  const remembered = typeof fieldMemoryAt === 'function' ? fieldMemoryAt(x, z) : null;
  const memory = remembered == null ? moist : remembered;
  let habitat = h < 1.2 ? 'beach' : (sl > 0.6 ? 'ridge' : (moist > 0.55 ? 'wet forest' : 'dry scrub'));
  if (typeof fieldHabitatAt === 'function' && remembered != null) habitat = fieldHabitatAt(x, z);
  const vigor = typeof fieldPlantVigorAt === 'function' ? fieldPlantVigorAt(x, z) : memory;
  return { moist, shade, nearWater, beachEdge, jungle, cluster: clusterField(x, z), memory, habitat, vigor };
}
// 0 on open ground, 1 when the ground upwind stands well above this point.
// upNear / upFar are heights 16 m and 36 m toward the placement trades (heading 0.36).
function windShelter(h, upNear, upFar) {
  let lee = (upNear - h - 1.2) / 16;
  const far = (upFar - h - 1.2) / 36;
  if (far > lee) lee = far;
  if (lee < 0) lee = 0;
  lee *= 3.2;
  return lee > 1 ? 1 : lee;
}

// A limb: tapering bark. Cross-section is oval with spiral flute + vertical ridges.
// flare above ~1.5 climbs as four buttress lobes; below that it is a short root swell.
// Power taper keeps the bole fat longer, then narrows into the crown (not a linear cone).
function addLimb(m, pts, r0, r1, sides, col, sway0, sway1, flare) {
  tube(m, pts, sides, true, (t, ang, len) => {
    // Organic bole: power taper + oval + spiral flute + irregular bark ridges (not a lathe).
    const taperT = Math.pow(t, 0.72);
    const base = r0 + (r1 - r0) * taperT;
    const oval = 1 + 0.18 * Math.cos(ang) + 0.13 * Math.sin(ang * 3 + t * 7.4)
      + 0.06 * Math.sin(ang * 2.2 - t * 4.1);
    const ridge = 1 + 0.09 * Math.sin(ang * 5 + t * 14) + 0.055 * Math.sin(ang * 2 - t * 6.5)
      + 0.03 * Math.sin(ang * 7.1 + t * 3.3);
    const flareAmt = flare
      ? flare * Math.pow(1 - t, flare > 1.5 ? 1.85 : 4.6) * (0.5 + Math.max(0, Math.cos(ang * (flare > 1.5 ? 4 : 3))))
      : 0;
    const shade = 0.84 + 0.18 * Math.sin(ang * 3.1 + t * 9.2) * (0.55 + 0.45 * (1 - t));
    return [
      base * oval * ridge + base * flareAmt,
      col[0] * shade, col[1] * shade, col[2] * shade,
      sway0 + (sway1 - sway0) * t, BARK, ang / 6.2832, len
    ];
  });
}

// One lobed pad of a crown. Closed mesh, no cutouts: the outline is the radius, so a
// far tree is the same family as the near one and nothing on it can flicker. The belly
// tucks in and one side hangs, which is what stops the pad reading as a ball.
function addCrownShell(m, cx, cy, cz, size, flat, yaw, petals, contrast, col, sway0, lod, salt) {
  const rings = [6, 4, 3][lod];
  const sides = [14, 10, 8][lod];
  let prev = null;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const u = 0.1 + t * 0.88;
    const yk = -0.46 + u * 1.5;
    const shoulder = Math.sin(Math.pow(u, 0.58) * Math.PI);
    const tuck = u < 0.34 ? 0.42 + (u - 0.1) * 1.7 : 1;
    const row = [];
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * 6.2831853;
      const petal = 1 - contrast + contrast * Math.pow(0.5 + 0.5 * Math.cos(a * petals + yaw), 1.35);
      // Lived-in crown outline: wind-biased asym + fine grit so pads are not stamped lobes.
      const asym = 0.78 + 0.22 * Math.cos(a + yaw * 1.37 + salt)
        + 0.08 * Math.sin(a * 2.15 - yaw * 0.6 + salt * 0.31);
      const grit = 0.86 + 0.16 * Math.sin(a * (3 + (salt % 3)) + t * 3.1 + salt)
        + 0.05 * Math.sin(a * 5.3 + t * 5.7 + salt);
      const rad = Math.max(0.01, size * shoulder * tuck * petal * asym * grit);
      const hang = Math.sin(a + yaw) * size * flat * 0.22 * (1 - t)
        + Math.cos(a * 2 + salt) * size * flat * 0.05 * t;
      const px = cx + Math.cos(a) * rad;
      const py = cy + yk * size * flat + hang;
      const pz = cz + Math.sin(a) * rad;
      const ny = -0.35 + u * 1.55;
      const nx = Math.cos(a), nz = Math.sin(a);
      const nl = Math.hypot(nx, ny, nz) || 1;
      const up = Math.max(0, Math.min(1, u));
      const lightK = (0.58 + 0.5 * up * up);
      row.push(m.v(px, py, pz, nx / nl, ny / nl, nz / nl,
        col[0] * lightK, col[1] * lightK, col[2] * lightK,
        sway0 + up * 0.026, CROWN, a / 6.2831853, t));
    }
    if (prev) for (let k = 0; k < sides; k++) {
      m.tri(prev[k], row[k], prev[k + 1]);
      m.tri(prev[k + 1], row[k], row[k + 1]);
    }
    prev = row;
  }
}

// Tropical canopy. 0 rain tree, 1 kapok, 2 breadfruit, 3 fig, 4 frangipani, 5 pandanus.
// Seed drives habit (sd%6), age class, and cultivar — each prototype is a different
// architecture, not a tinted stamp of one mesh.
// Leaf masses stay CROWN for the shader leaf cells.
function makeTree(seed, lod) {
  const sd = (seed | 0) || 1, rnd = seeded(sd * 13 + 5), m = new Mesh();
  const form = Math.abs(sd) % 6;
  // 0 young · 1 mature · 2 veteran — changes height, flare, break stubs, lobe count.
  const age = Math.floor(Math.abs(sd) / 6) % 3;
  // Cultivar within habit: first-branch height, crown bias, fork hunger, trunk kink.
  const cult = Math.floor(Math.abs(sd) / 18) % 4;
  // 0 rain tree · 1 kapok · 2 breadfruit · 3 fig · 4 frangipani · 5 pandanus
  const ageH = age === 0 ? 0.78 : age === 2 ? 1.12 : 1;
  let th = (form === 1 ? 0.68 + rnd() * 0.16 : form === 5 ? 0.4 + rnd() * 0.1 : form === 2 ? 0.33 + rnd() * 0.09 : 0.37 + rnd() * 0.12) * ageH;
  if (cult === 1) th *= 0.9;
  if (cult === 3 && form !== 1) th *= 1.06;
  // Stronger lived-in lean/bow — MagIC eyes reject extruded poles.
  const leanAmp = form === 5 ? 0.42 : form === 4 ? 0.36 : age === 2 ? 0.24 : 0.16;
  const lean = (rnd() - 0.5) * leanAmp * (cult === 2 ? 1.45 : 1) * (age === 0 ? 0.65 : 1);
  const bow = (rnd() - 0.5) * (form === 4 ? 0.26 : form === 5 ? 0.2 : 0.12) * (cult === 0 ? 0.7 : 1.35);
  // Dual kink — veterans and coastal lean cultivars read as grown wood, not extruded.
  const kink = (cult === 2 || age === 2 ? 0.07 : 0.032) * (rnd() - 0.5);
  const kink2 = (0.02 + rnd() * 0.035) * (rnd() - 0.5) * (age === 0 ? 0.4 : 1);
  const kinkT = 0.28 + cult * 0.12 + rnd() * 0.2;
  const kinkT2 = 0.55 + rnd() * 0.25;
  let r0 = form === 5 ? 0.014 + rnd() * 0.005 : form === 1 ? 0.04 + rnd() * 0.008 : 0.028 + rnd() * 0.008;
  r0 *= age === 0 ? 0.72 : age === 2 ? 1.18 : 1;
  // Weathered bole: cooler/darker near the foot, warmer mid-bark (lichen lives in the shader).
  const bark = [
    (0.16 + rnd() * 0.09 + (form === 1 ? 0.02 : 0)) * (age === 2 ? 0.88 : 1),
    (0.12 + rnd() * 0.06) * (age === 2 ? 0.9 : 1),
    (0.08 + rnd() * 0.045) * (age === 2 ? 0.92 : 1)
  ];
  const tipRatio = (form === 1 ? 0.38 : form === 5 ? 0.42 : form === 2 ? 0.48 : 0.4) * (age === 0 ? 1.05 : 0.95);
  const at = (t, L) => {
    const kn = kink * Math.sin(Math.max(0, (t - kinkT) * 6.2832));
    const kn2 = kink2 * Math.sin(Math.max(0, (t - kinkT2) * 5.1));
    // Compound S-curve so the bole wanders in plan, not a quadratic lean only.
    const s1 = Math.sin(t * 3.15 + form);
    const s2 = Math.sin(t * 5.4 + cult);
    return [
      (L || lean) * t * t + bow * s1 + kn + kn2 * 0.85 + bow * 0.35 * s2 * t,
      th * t,
      bow * Math.sin(t * 2.2 + form) * 1.15 + kn * 0.7 + kn2 * 0.55 + lean * 0.12 * s1
    ];
  };
  const rings = [12, 5, 2][lod];
  const buildTrunk = (L, fat, flareK) => {
    const pts = [];
    for (let i = 0; i <= rings; i++) pts.push(at(Math.pow(i / rings, 1.28), L));
    if (lod === 2) pts.push([L || lean, th + 0.2, 0]);
    addLimb(m, pts, fat, fat * tipRatio, [16, 8, 4][lod], bark, 0, 0.012, lod < 2 ? flareK : 0);
    return pts;
  };
  const flare = ((form === 1 ? 2.55 : form === 3 ? 1.8 : 0.5) + rnd() * 0.2)
    * (age === 0 ? 0.55 : age === 2 ? 1.2 : 1) * (cult === 3 ? 1.15 : 1);
  buildTrunk(lean, r0, flare);
  // Mid-bole secondary limbs — readable forks below the crown (skip far LOD).
  // Cultivar 0 = high first fork; cultivar 3 = low heavy limbs.
  if (lod < 2 && form !== 2) {
    const nSec = (form === 1 ? 4 : form === 5 ? 2 : 3)
      + (age === 2 ? 2 : age === 0 ? 1 : 1)
      + (cult === 3 ? 2 : 0)
      + ((rnd() * 3) | 0);
    for (let s = 0; s < nSec; s++) {
      const t0 = (cult === 3 ? 0.22 : cult === 0 ? 0.48 : 0.32) + rnd() * 0.32;
      const a = s * 2.399 + rnd() * 1.1 + cult * 0.4;
      const reach = (form === 1 ? 0.12 : 0.16) + rnd() * 0.14 + (cult === 1 ? 0.06 : 0);
      const lift = 0.04 + rnd() * 0.08 + (age === 0 ? 0.03 : 0);
      const s0 = at(t0);
      const s1 = [
        s0[0] + Math.cos(a) * reach * 0.45 + lean * 0.05,
        s0[1] + lift + reach * (0.35 + rnd() * 0.35),
        s0[2] + Math.sin(a) * reach * 0.45
      ];
      const s2 = [
        s0[0] + Math.cos(a) * reach,
        s1[1] + lift * 0.6 + rnd() * 0.04,
        s0[2] + Math.sin(a) * reach
      ];
      addLimb(m, [s0, s1, s2], r0 * (0.22 + rnd() * 0.1), r0 * (0.06 + rnd() * 0.04),
        [8, 5, 3][lod], bark, 0.008, 0.022, 0);
      if (lod === 0 && (rnd() > 0.3 || age === 2)) {
        const tip = [
          s2[0] + Math.cos(a + 0.7) * reach * 0.35,
          s2[1] + 0.03 + rnd() * 0.04,
          s2[2] + Math.sin(a + 0.7) * reach * 0.35
        ];
        addLimb(m, [s2, tip], r0 * 0.07, r0 * 0.025, 4, bark, 0.018, 0.03, 0);
      }
      // Veteran break stubs — deadwood still on the bole.
      if (lod === 0 && age === 2 && rnd() > 0.55) {
        const stub = [
          s1[0] + Math.cos(a - 0.9) * reach * 0.2,
          s1[1] - 0.02,
          s1[2] + Math.sin(a - 0.9) * reach * 0.2
        ];
        addLimb(m, [s1, stub], r0 * 0.08, r0 * 0.02, 4, [
          bark[0] * 0.7, bark[1] * 0.65, bark[2] * 0.55
        ], 0.01, 0.02, 0);
      }
    }
  } else if (lod === 2) {
    // Far LOD silhouette stubs — seed/cult/age readable; break same-key collision clusters.
    const sdAbs = Math.abs(sd);
    const nFar = 1
      + (cult > 1 ? 1 : 0)
      + (age === 2 ? 1 : 0)
      + (form === 1 || form === 3 ? 1 : 0)
      + (sdAbs % 3);
    const sides = 3 + (sdAbs % 2);
    for (let s = 0; s < nFar; s++) {
      const t0 = (cult === 3 ? 0.28 : cult === 0 ? 0.52 : 0.38) + s * (0.1 + cult * 0.02) + (sdAbs % 5) * 0.012;
      const a = s * 2.15 + cult * 0.55 + age * 0.35 + form * 0.4 + (sdAbs % 7) * 0.17;
      const reach = (form === 1 ? 0.11 : form === 2 ? 0.1 : 0.14) + cult * 0.015 + age * 0.02 + (sdAbs % 4) * 0.008;
      const s0 = at(Math.min(0.85, t0));
      const s1 = [
        s0[0] + Math.cos(a) * reach * 0.55 + lean * 0.04,
        s0[1] + reach * (0.4 + age * 0.08),
        s0[2] + Math.sin(a) * reach * 0.55
      ];
      addLimb(m, [s0, s1], r0 * (0.18 + cult * 0.02), r0 * 0.05, sides, bark, 0.01, 0.02, 0);
      // Seed-parity tip — splits residual pos:idx twins without touching lod0/1 RNG.
      if (((sdAbs + s * 3) % 2) === 0) {
        const s2 = [
          s1[0] + Math.cos(a + 0.9) * reach * 0.35,
          s1[1] + reach * 0.12,
          s1[2] + Math.sin(a + 0.9) * reach * 0.35
        ];
        addLimb(m, [s1, s2], r0 * 0.08, r0 * 0.03, sides, bark, 0.012, 0.02, 0);
      }
    }
  }
  if (form === 3) {
    // Extra stems. The random draws run at every level of detail so the crown above them
    // does not jump when the far mesh (which skips the stems) takes over.
    const stems = (age === 0 ? 1 : 1 + ((rnd() * 2) | 0)) + (cult === 1 ? 1 : 0);
    for (let s = 0; s < stems; s++) {
      const a = rnd() * 6.28, off = 0.04 + rnd() * 0.05;
      const rise = [];
      for (let i = 0; i < 8; i++) rise.push(0.85 + rnd() * 0.1);
      if (lod < 2) {
        const L2 = lean + Math.cos(a) * 0.08;
        const pts = [];
        for (let i = 0; i <= rings; i++) {
          const t = Math.pow(i / rings, 1.5);
          const p = at(t, L2);
          const lift = rise[Math.min(7, Math.round(t * 7))];
          pts.push([p[0] + Math.cos(a) * off * (1 - t), p[1] * lift, p[2] + Math.sin(a) * off * (1 - t)]);
        }
        addLimb(m, pts, r0 * 0.7, r0 * tipRatio * 0.9, [10, 6, 3][lod], bark, 0, 0.014, flare * 0.6);
      }
    }
  }
  // flat: pad squash. contrast: depth of the bites in the outline. spread: plan radius.
  const fam = [
    { flat: 0.32, petals: 5, contrast: 0.4, spread: 0.44, size: 1.1, lobes: 7, stack: 0 },
    { flat: 0.8, petals: 3, contrast: 0.2, spread: 0.16, size: 0.76, lobes: 5, stack: 0.22 },
    { flat: 0.64, petals: 5, contrast: 0.16, spread: 0.26, size: 1.12, lobes: 6, stack: 0.02 },
    { flat: 0.46, petals: 4, contrast: 0.38, spread: 0.4, size: 0.98, lobes: 7, stack: 0.03 },
    { flat: 0.4, petals: 3, contrast: 0.55, spread: 0.3, size: 0.72, lobes: 4, stack: 0.05 },
    { flat: 0.5, petals: 6, contrast: 0.48, spread: 0.22, size: 0.64, lobes: 5, stack: 0.08 }
  ][form];
  // Cultivar / age reshape the crown — not just lobe jitter on one silhouette.
  const lobeBias = (age === 0 ? -2 : age === 2 ? 1 : 0) + (cult === 1 ? -1 : cult === 3 ? 1 : 0);
  const lobes = Math.max(3, fam.lobes + (Math.abs(sd) % 2) + lobeBias);
  const spread = fam.spread * (0.78 + rnd() * 0.36) * (cult === 1 ? 0.82 : cult === 0 ? 1.12 : 1) * (age === 0 ? 0.85 : 1);
  const crownBiasX = (cult === 2 ? 0.08 : cult === 0 ? -0.05 : 0) + (rnd() - 0.5) * 0.04;
  const crownBiasZ = (cult === 3 ? 0.06 : 0) + (rnd() - 0.5) * 0.05;
  const flatMul = (cult === 1 ? 1.15 : cult === 0 ? 0.88 : 1) * (age === 0 ? 0.92 : 1);
  const hue = rnd();
  const green = [
    0.055 + hue * 0.05 + (form === 4 ? 0.025 : 0) + (age === 0 ? 0.02 : 0),
    0.22 + hue * 0.07 + (form === 2 ? 0.05 : 0) + (age === 0 ? 0.04 : age === 2 ? -0.03 : 0),
    0.03 + (1 - hue) * 0.025
  ];
  const dens = (form === 2 ? 1.06 : form === 4 ? 0.86 : 1) * (age === 2 ? 0.92 : 1);
  const tone = [green[0] * dens, green[1] * dens, green[2] * dens];
  const sway0 = (form === 5 ? 0.03 : 0.022) * (age === 0 ? 1.15 : 1);
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  // A blade folded on its midrib. rich adds a drip tip (the leaves that cut the sky).
  // d points along the blade, up is the face, out is the crown's surface there.
  const leafAt = (o, d, up, out, len, wid, col, sway, rich, asym) => {
    const sd = unit(cross(up, d)), nn = unit(cross(d, sd));
    const ns = unit([nn[0] + out[0] * 0.85, nn[1] + out[1] * 0.85 + 0.28, nn[2] + out[2] * 0.85]);
    const ix = [];
    const skew = asym || 0;
    m.leaf();
    const layout = rich
      ? [[0, 0, 0.78], [0.36, 1, 1], [0.36, -1, 1], [0.68, 0.52, 1.05], [0.68, -0.46, 0.94], [1.06, 0.06, 1.08]]
      : [[0, 0, 0.8], [0.42, 1, 1], [0.42, -1, 1], [1, 0, 1.1]];
    for (const [t, side, c] of layout) {
      const sgn = side < 0 ? -1 : side > 0 ? 1 : 0;
      const mag = Math.abs(side) * (1 + skew * sgn);
      const across = mag * sgn;
      const fold = sgn ? mag * wid * 0.28 : -t * len * 0.22;
      const droop = t * t * len * (rich ? 0.34 : 0.2);
      ix.push(m.v(
        o[0] + d[0] * len * t + sd[0] * wid * across + nn[0] * fold,
        o[1] + d[1] * len * t + sd[1] * wid * across + nn[1] * fold - droop,
        o[2] + d[2] * len * t + sd[2] * wid * across + nn[2] * fold,
        ns[0] - sd[0] * sgn * 0.28, ns[1], ns[2] - sd[2] * sgn * 0.28,
        col[0] * c, col[1] * c, col[2] * c, sway * (0.82 + 0.22 * t), LEAF, Math.abs(side) > 0.75 ? sgn : side * 0.2, Math.min(1, t)));
    }
    if (rich) {
      m.tri(ix[0], ix[1], ix[2]); m.tri(ix[1], ix[3], ix[2]);
      m.tri(ix[2], ix[3], ix[4]); m.tri(ix[3], ix[5], ix[4]);
    } else {
      m.tri(ix[0], ix[3], ix[1]); m.tri(ix[0], ix[2], ix[3]);
    }
  };
  // Far pads are a little larger so they fill the leaves that level no longer draws.
  const shellK = [0.8, 0.94, 1.04][lod];
  const dark = [0.82, 0.9, 0.98][lod];
  const shellCol = [tone[0] * dark, tone[1] * dark, tone[2] * dark];
  for (let i = 0; i < lobes; i++) {
    const jA = rnd(), jR = rnd(), jS = rnd(), jY = rnd(), jLimb = rnd(), jTake = rnd();
    const tier = i === 0 ? 2 : i % 3;
    const ang = form === 4 ? jA * 6.2832 : i * 2.399 + (jA - 0.5) * (form === 2 ? 0.4 : 0.85) + cult * 0.17;
    const rr = i === 0 ? spread * (form === 2 ? 0.15 : 0.05) : spread * (0.5 + jR * 0.55);
    const size = ((i === 0 ? 0.22 : 0.15) * fam.size * (age === 0 ? 0.88 : 1) + jS * 0.05);
    const cy = th + fam.stack * (cult === 0 ? 1.25 : 1) + (i === 0 ? 0.14 : tier * 0.045) + jY * 0.05 + size * 0.15;
    const cx = Math.cos(ang) * rr + lean + crownBiasX;
    const cz = Math.sin(ang) * rr + crownBiasZ;
    const flat = fam.flat * flatMul * (0.92 + jTake * 0.16);
    // Same draw on every level, so the bough exists in the same place when the mesh changes.
    const s0 = at(i === 0 ? 1 : 0.58 + jLimb * 0.34);
    const e = [cx, cy - size * flat * 0.15, cz];
    // The bough is on every level. Without it the far pads sit off the trunk.
    if (i === 0 || form !== 2 || jTake > 0.28) {
      const q = [];
      const c = [s0[0] + (e[0] - s0[0]) * 0.28, s0[1] + (e[1] - s0[1]) * 0.72, s0[2] + (e[2] - s0[2]) * 0.28];
      for (let k = 0; k <= 3; k++) {
        const t = k / 3, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), d = t * t;
        q.push([s0[0] * a + c[0] * b + e[0] * d, s0[1] * a + c[1] * b + e[1] * d, s0[2] * a + c[2] * b + e[2] * d]);
      }
      addLimb(m, q, r0 * (i === 0 ? 0.52 : 0.28), r0 * 0.09, [5, 4, 3][lod], bark, 0.012, 0.03, 0);
      if (lod < 2) {
        const forks = lod === 0 ? (form === 4 || form === 5 ? 3 : 3) : 2;
        for (let f = 0; f < forks; f++) {
          const a2 = ang + (f === 0 ? 0.85 : f === 1 ? -0.7 : 1.45) + (jLimb - 0.5) * 0.25;
          const tip = [cx + Math.cos(a2) * size * (0.7 + f * 0.12), cy + size * flat * (0.02 + f * 0.03), cz + Math.sin(a2) * size * (0.7 + f * 0.12)];
          const mid = [(e[0] + tip[0]) * 0.5, Math.max(e[1], tip[1]) + size * 0.08, (e[2] + tip[2]) * 0.5];
          addLimb(m, [e, mid, tip], r0 * (0.085 - f * 0.012), r0 * 0.025, lod === 0 ? 4 : 3, bark, 0.02, 0.034, 0);
          if (lod === 0 && f < 2 && jTake > 0.4) {
            const tw = [
              tip[0] + Math.cos(a2 + 0.9) * size * 0.28,
              tip[1] + size * 0.04,
              tip[2] + Math.sin(a2 + 0.9) * size * 0.28
            ];
            addLimb(m, [tip, tw], r0 * 0.03, r0 * 0.012, 3, bark, 0.024, 0.036, 0);
          }
        }
      }
    }
    addCrownShell(m, cx, cy, cz, size * shellK, flat, ang + i, fam.petals, fam.contrast, shellCol, sway0, lod, sd + i * 3);
    // Sprays sit on the pad. The count and the random stream do not depend on level of
    // detail: the coarser mesh keeps the skyline and every fourth spray, leaves bigger.
    // Open habits (frangipani / pandanus) thin sprays; emergents keep denser pads.
    const lr = seeded(sd * 53 + i * 131 + 7);
    const densK = form === 4 ? 1.05 : form === 5 ? 1.1 : form === 1 ? 1.35 : 1.55;
    // Crowns must read organic mass — denser leaf sprays, still capped for LOD cost.
    const nSpray = Math.max(34, Math.min(88, Math.round(2100 * size * size * densK)));
    const big = lod ? 2.05 : 1;
    const leafW = form === 2 ? 0.36 : form === 4 ? 0.22 : form === 5 ? 0.2 : 0.28;
    const leafLenK = form === 2 ? 1.15 : form === 1 ? 0.9 : form === 5 ? 0.82 : 1;
    for (let k = 0; k < nSpray; k++) {
      const r0l = lr(), r1l = lr(), r2l = lr(), r3l = lr();
      const t = 0.32 + ((k + 0.37) / nSpray) * 0.64;
      const ga = k * 2.39996 + i + (r0l - 0.5) * 0.35;
      const petal = 1 - fam.contrast + fam.contrast * Math.pow(0.5 + 0.5 * Math.cos(ga * fam.petals + ang), 1.4);
      const skyline = Math.abs(t - 0.55) < 0.12 || petal > 0.8;
      // Mid LOD keeps denser skyline pads so the dissolve silhouette matches near crowns.
      const keep = lod === 0 || skyline || (lod === 1 ? (k % 2 === 0) : (k % 3 === 0));
      // Extra canopy gaps on open / sparse habits so pads do not read as a solid foam.
      if (form >= 4 && r3l < 0.14 && !skyline) continue;
      if (lod === 2 || !keep) continue;
      const u = 0.12 + t * 0.84;
      const shoulder = Math.sin(Math.pow(u, 0.58) * Math.PI);
      const rad = size * shellK * shoulder * petal * (0.92 + r1l * 0.12);
      const yk = -0.46 + u * 1.5;
      const o = [cx + Math.cos(ga) * rad, cy + yk * size * flat * shellK, cz + Math.sin(ga) * rad];
      const out = unit([Math.cos(ga), 0.15 + (u - 0.4), Math.sin(ga)]);
      const upK = Math.max(0, Math.min(1, out[1] * 0.5 + 0.45));
      const lightK = 0.55 + 0.55 * upK * upK;
      const sa = unit(cross(out, [0.31, 0.9, 0.29])), sb = cross(out, sa);
      const nLeaf = form === 4 ? 4 : form === 2 ? 6 : 5;
      for (let q = 0; q < nLeaf; q++) {
        const a = q / nLeaf * 6.2832 + r0l * 0.8, ca = Math.cos(a), sn = Math.sin(a);
        const d = unit([
          sa[0] * ca + sb[0] * sn + out[0] * 0.35,
          sa[1] * ca + sb[1] * sn + out[1] * 0.2 - 0.28 - r1l * 0.2,
          sa[2] * ca + sb[2] * sn + out[2] * 0.35
        ]);
        const face = unit([out[0] * 0.65, out[1] * 0.5 + 0.8, out[2] * 0.65]);
        const len = (0.024 + 0.022 * r2l) * big * leafLenK;
        const young = r3l > 0.82 ? 1 : 0;
        const aged = r3l < 0.12 ? 1 : 0;
        const col = [
          tone[0] * lightK * (0.86 + 0.4 * r2l) * (1 + 0.85 * young) * (1 - 0.18 * aged),
          tone[1] * lightK * (0.86 + 0.4 * r2l) * (1 + 0.3 * young) * (1 - 0.28 * aged),
          tone[2] * lightK * 0.9 * (1 - 0.1 * aged)
        ];
        leafAt(
          [o[0] + d[0] * 0.004, o[1] + d[1] * 0.004, o[2] + d[2] * 0.004],
          d, face, out, len, len * (leafW + 0.1 * r0l), col, sway0 + upK * 0.03, young > 0 && form !== 5, (r3l - 0.5) * 0.55);
      }
    }
    // Leaves that actually cut the sky: longer, dripping, on the shoulder of each pad.
    // Level 1 keeps every other one so the outline does not round off as you step back.
    const rim = seeded(sd * 91 + i * 17 + 3);
    const nRim = form === 4 ? 12 : form === 5 ? 13 : 18;
    for (let u = 0; u < nRim; u++) {
      const a0 = rim(), a1 = rim(), a2 = rim();
      // Keep every rim leaf on mid LOD so the crown outline does not round off mid-dissolve.
      if (lod === 2) continue;
      const a = ang + u / nRim * 6.2832 + (a0 - 0.5) * 0.4;
      const petal = 1 - fam.contrast + fam.contrast * Math.pow(0.5 + 0.5 * Math.cos(a * fam.petals + ang), 1.4);
      const rad = size * shellK * petal * (0.85 + a1 * 0.2);
      const o = [cx + Math.cos(a) * rad, cy + size * flat * shellK * (0.02 - a2 * 0.08), cz + Math.sin(a) * rad];
      // Round and emergent crowns stay up. Spreading, sparse and slender let the rim hang.
      const hang = (form === 1 || form === 2) ? 0.04 : 0.22;
      const d = unit([Math.cos(a) * 0.7, -hang - a2 * hang, Math.sin(a) * 0.7]);
      const face = unit([Math.cos(a) * 0.3, 0.85, Math.sin(a) * 0.3]);
      const len = (0.05 + 0.03 * a1) * (lod ? 1.7 : 1);
      leafAt(o, d, face, face, len, len * 0.28, [
        tone[0] * (0.7 + 0.35 * a0), tone[1] * (0.75 + 0.3 * a0), tone[2] * 0.85
      ], sway0 + 0.02, true, (a2 - 0.5) * 0.5);
    }
    // Hung under the pad: what you see looking up into the crown. Near only.
    if (lod === 0 && i > 0) {
      const hangN = 4;
      for (let u = 0; u < hangN; u++) {
        const a = ang + u * 1.57 + 0.4;
        const o = [cx + Math.cos(a) * size * 0.28, cy - size * flat * 0.22, cz + Math.sin(a) * size * 0.28];
        const d = unit([Math.cos(a) * 0.25, -0.92, Math.sin(a) * 0.25]);
        leafAt(o, d, [0, -1, 0], d, 0.045 + (u % 2) * 0.012, 0.014, [
          tone[0] * 0.55, tone[1] * 0.62, tone[2] * 0.5
        ], sway0 * 0.8, true, 0.15);
      }
    }
  }
  // The model is one unit tall and the tree stands 6 to 19 m. Sway is in metres after this.
  // Leaves share the pad's weight so a gust moves the crown as one mass; the shader's
  // own flutter is only the tip.
  for (let i = 0; i < m.sway.length; i++) m.sway[i] *= 14;
  return m;
}

// Regulation-scale volleyball (unit radius 1; place at ~0.105 m). UV sphere so
// fsMesh kind BALL can draw Cast Away “Wilson” handprint face + panel seams.
function makeVolleyball() {
  const m = new Mesh();
  const rings = 32, segs = 48;
  const white = [0.93, 0.92, 0.90];
  const rows = [];
  for (let i = 0; i <= rings; i++) {
    const v = i / rings;
    const phi = v * Math.PI;
    const sy = Math.sin(phi), cy = Math.cos(phi);
    const row = [];
    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      const th = u * Math.PI * 2;
      const x = Math.sin(th) * sy, z = Math.cos(th) * sy, y = cy;
      // Face lives near u=0.5 (local +Z). Slight panel shading in the vertex tint.
      const seam = Math.min(
        Math.abs(((u * 4) % 1) - 0.5),
        Math.abs(((v * 3) % 1) - 0.5)
      );
      const tint = 0.88 + 0.12 * Math.min(1, seam * 4);
      row.push(m.v(x, y, z, x, y, z, white[0] * tint, white[1] * tint, white[2] * tint, 0, BALL, u, v));
    }
    rows.push(row);
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j], d = rows[i + 1][j + 1];
      if (i) { m.tri(a, c, b); }
      if (i < rings - 1) { m.tri(b, c, d); }
    }
  }
  return m;
}

function makeSkiff() {
  const m = new Mesh();
  const sec = 7;
  const rings = [];
  for (let i = 0; i <= sec; i++) {
    const t = i / sec;
    const z = -1.35 + t * 3.05;
    const bow = t > 0.72 ? (t - 0.72) / 0.28 : 0;
    const mid = Math.sin(Math.min(t, 0.72) / 0.72 * Math.PI);
    const beam = (0.18 + 0.42 * mid) * (1 - bow * 0.92);
    const lift = bow * 0.62;
    const keel = 0.02 + lift;
    const gun = 0.36 + lift * 0.25;
    const wood = [0.45, 0.31, 0.16];
    const dark = [0.32, 0.22, 0.11];
    const row = [];
    row.push(m.v(0, keel, z, 0, -0.4, t - 0.5, dark[0], dark[1], dark[2], 0));
    row.push(m.v(-beam, keel + 0.06, z, -1, 0.1, 0, wood[0], wood[1], wood[2], 0));
    row.push(m.v(-beam * 0.9, gun, z, -0.6, 0.5, 0, wood[0] * 1.05, wood[1] * 1.05, wood[2], 0));
    row.push(m.v(beam * 0.9, gun, z, 0.6, 0.5, 0, wood[0] * 1.05, wood[1] * 1.05, wood[2], 0));
    row.push(m.v(beam, keel + 0.06, z, 1, 0.1, 0, wood[0], wood[1], wood[2], 0));
    rings.push(row);
  }
  for (let i = 0; i < sec; i++) {
    for (let k = 0; k < 4; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k], d = rings[i + 1][k + 1];
      m.tri(a, b, c); m.tri(b, d, c);
    }
  }
  // transom
  const r0 = rings[0];
  m.tri(r0[0], r0[2], r0[1]); m.tri(r0[0], r0[3], r0[4]); m.tri(r0[0], r0[4], r0[2] > 0 ? r0[3] : r0[3]);
  // seats
  function box(x, y, z, sx, sy, sz, col) {
    const p = [
      [-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1],
      [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]
    ];
    const id = [];
    for (let i = 0; i < 8; i++) id.push(m.v(x + p[i][0] * sx, y + p[i][1] * sy, z + p[i][2] * sz, 0, 1, 0, col[0], col[1], col[2], 0));
    const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    for (let f = 0; f < faces.length; f++) {
      const q = faces[f];
      m.tri(id[q[0]], id[q[1]], id[q[2]]); m.tri(id[q[0]], id[q[2]], id[q[3]]);
    }
  }
  box(0, 0.2, -0.35, 0.28, 0.035, 0.12, [0.38, 0.26, 0.13]);
  box(0, 0.2, 0.55, 0.24, 0.035, 0.1, [0.38, 0.26, 0.13]);
  // oars, lying across the gunwale
  box(0, 0.4, 0.1, 0.85, 0.015, 0.03, [0.55, 0.48, 0.32]);
  return m;
}

// Grass tuft.
function grassGeom() {
  const pos = [], uv = [], idx = [];
  // Five blade habits in one tuft: reed, broad tropical, arching sedge, carpet, strap.
  const H = [0.82, 0.4, 0.98, 0.18, 0.6], W = [0.011, 0.054, 0.022, 0.009, 0.032], B = [0.03, 0.11, 0.2, 0, 0.07];
  for (let a = 0; a < 12; a++) {
    const sp = a % 5, ang = a * 2.513 + (a * 0.19) % 1.2, c = Math.cos(ang), s = Math.sin(ang);
    const lean = 0.04 + sp * 0.07, h = H[sp], w0 = W[sp], bow = B[sp], foot = 0.015 + (a & 3) * 0.016;
    const base = pos.length / 3;
    for (const [tt, wk] of [[0, 1], [0.46, sp == 1 ? 0.88 : 0.52], [1, sp == 1 ? 0.24 : 0.05]]) {
      const off = foot + lean * h * tt * tt + bow * Math.sin(tt * 3.14);
      for (const side of [-1, 1]) {
        const px = side * w0 * wk;
        pos.push(px * c + off * s, h * tt * (1 - bow * tt * 0.4), px * s - off * c);
        uv.push(side > 0 ? 1 : 0, tt);
      }
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
  }
  {
    const R = 0.4, n = 8, cy = 0.003;
    const center = pos.length / 3;
    pos.push(0, cy, 0); uv.push(0.5, -1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(Math.cos(a) * R, cy, Math.sin(a) * R);
      uv.push(0.5, -0.15);
      if (i > 0) idx.push(center, center + i, center + i + 1);
    }
    idx.push(center, center + n, center + 1);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}
function packInterleaved(pos, uv) {
  const n = pos.length / 3;
  const o = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    o[i * 6] = pos[i * 3]; o[i * 6 + 1] = pos[i * 3 + 1]; o[i * 6 + 2] = pos[i * 3 + 2];
    o[i * 6 + 4] = uv[i * 2]; o[i * 6 + 5] = uv[i * 2 + 1];
  }
  return o;
}
// Every prototype mesh in one vertex buffer and one index buffer. A vertex is 32 bytes:
// the position as three floats, then eight half floats: normal and kind, colour and sway, uv.
// Indices are 16 bit and count from the start of their own mesh.
const VBYTES = 32;
const halfF = new Float32Array(1), halfU = new Uint32Array(halfF.buffer);
function half(x) {
  halfF[0] = x;
  const b = halfU[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112, m = b & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((((m | 0x800000) >> (13 - e)) + 1) >> 1);
  if (e > 30) return s | 0x7c00;
  return (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1);
}
function packMeshes(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.pos.length / 3; ni += m.idx.length; }
  const f = new Float32Array(nv * VBYTES / 4), h = new Uint16Array(f.buffer), idx = new Uint16Array(ni);
  const ranges = [];
  let v0 = 0, i0 = 0;
  for (const m of list) {
    const n = m.pos.length / 3;
    if (n > 65535) throw new Error('mesh too large for 16-bit indices');
    for (let i = 0; i < n; i++) {
      const a = (v0 + i) * 8, b = a * 2 + 6;
      f[a] = m.pos[i * 3]; f[a + 1] = m.pos[i * 3 + 1]; f[a + 2] = m.pos[i * 3 + 2];
      h[b] = half(m.nrm[i * 3]); h[b + 1] = half(m.nrm[i * 3 + 1]); h[b + 2] = half(m.nrm[i * 3 + 2]); h[b + 3] = half(m.kind[i]);
      h[b + 4] = half(m.col[i * 3]); h[b + 5] = half(m.col[i * 3 + 1]); h[b + 6] = half(m.col[i * 3 + 2]); h[b + 7] = half(m.sway[i]);
      h[b + 8] = half(m.uv[i * 2]); h[b + 9] = half(m.uv[i * 2 + 1]);
    }
    idx.set(m.idx, i0);
    ranges.push({ first: i0, count: m.idx.length, base: v0 });
    v0 += n; i0 += m.idx.length;
  }
  return { vert: f, idx: idx, ranges: ranges };
}

// Plants and rocks are a few prototype meshes drawn many times. An instance is
// 12 floats: position and yaw, scale and vertical stretch, tint.
const ISTRIDE = 12;
// Spatial cells for plant culling (Abyssal Garden cell-sort idea): skip whole regions
// outside reach instead of testing every instance every frame. Visibility leash unchanged.
const SC_OX = -560, SC_OZ = -560, SC_CW = 35, SC_N = 32, SC_CELLS = SC_N * SC_N;
// Far card baked from the same generated tree colours. Two crossed quads keep the
// silhouette without the leaf mesh. Near LODs stay the generated mesh.
function cardCover(src, axis, nx, ny) {
  let minA = Infinity, maxA = -Infinity, minY = Infinity, maxY = -Infinity;
  const vc = src.pos.length / 3;
  for (let i = 0; i < vc; i++) {
    const a = axis === 0 ? src.pos[i * 3] : src.pos[i * 3 + 2];
    const y = src.pos[i * 3 + 1];
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!(maxA > minA) || !(maxY > minY)) return null;
  const pad = 0.08;
  minA -= pad; maxA += pad; minY -= pad; maxY += pad;
  const spanA = maxA - minA, spanY = maxY - minY;
  const mask = new Uint8Array(nx * ny);
  const barkCell = new Uint8Array(nx * ny);
  const inside = (px, py, ax, ay, bx, by, cx, cy) => {
    const v0x = cx - ax, v0y = cy - ay, v1x = bx - ax, v1y = by - ay, v2x = px - ax, v2y = py - ay;
    const den = v0x * v1y - v1x * v0y;
    if (Math.abs(den) < 1e-8) return false;
    const u = (v2x * v1y - v1x * v2y) / den;
    const v = (v0x * v2y - v2x * v0y) / den;
    return u >= -0.02 && v >= -0.02 && u + v <= 1.02;
  };
  for (let t = 0; t < src.idx.length; t += 3) {
    const ia = src.idx[t], ib = src.idx[t + 1], ic = src.idx[t + 2];
    const ax = axis === 0 ? src.pos[ia * 3] : src.pos[ia * 3 + 2];
    const bx = axis === 0 ? src.pos[ib * 3] : src.pos[ib * 3 + 2];
    const cx = axis === 0 ? src.pos[ic * 3] : src.pos[ic * 3 + 2];
    const ay = src.pos[ia * 3 + 1], by = src.pos[ib * 3 + 1], cy = src.pos[ic * 3 + 1];
    const kind = Math.round(src.kind[ia] || 0);
    const woody = kind === BARK || kind === WOOD || kind === SOLID;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minA) / spanA * nx));
    const x1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - minA) / spanA * nx));
    const y0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - minY) / spanY * ny));
    const y1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - minY) / spanY * ny));
    for (let iy = y0; iy <= y1; iy++) {
      const py = minY + (iy + 0.5) / ny * spanY;
      for (let ix = x0; ix <= x1; ix++) {
        const px = minA + (ix + 0.5) / nx * spanA;
        if (!inside(px, py, ax, ay, bx, by, cx, cy)) continue;
        const cell = iy * nx + ix;
        mask[cell] = 1;
        if (woody) barkCell[cell] = 1;
      }
    }
  }
  return { mask, barkCell, minA, maxA, minY, maxY, nx, ny };
}
// Far card baked from the near mesh. Empty cells stay holes, so the silhouette
// follows the crown instead of a solid crossed quad.
function makeTreeCard(seed, height, width, bark, leaf, srcMesh) {
  const rnd = seeded((seed || 1) * 31 + 9);
  const m = new Mesh();
  const b = bark || [0.32, 0.26, 0.2];
  const c = leaf || [0.1, 0.34, 0.08];
  const src = srcMesh || makeTree(seed, 0);
  const nx = 16, ny = 24;
  let filled = 0;
  for (let axis = 0; axis < 2; axis++) {
    const cover = cardCover(src, axis, nx, ny);
    if (!cover) continue;
    const n = axis === 0 ? [0, 0.18, 1] : [1, 0.18, 0];
    const spanA = cover.maxA - cover.minA, spanY = cover.maxY - cover.minY;
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const cell = iy * nx + ix;
        if (!cover.mask[cell]) continue;
        const a0 = cover.minA + ix / nx * spanA;
        const a1 = cover.minA + (ix + 1) / nx * spanA;
        const y0 = cover.minY + iy / ny * spanY;
        const y1 = cover.minY + (iy + 1) / ny * spanY;
        const woody = cover.barkCell[cell] && y1 < cover.minY + spanY * 0.48;
        const col = woody ? b : c;
        const kind = woody ? BARK : CROWN;
        const sway = woody ? 0.05 : 0.35;
        const pt = (a, y) => axis === 0 ? [a, y, 0] : [0, y, a];
        const p0 = pt(a0, y0), p1 = pt(a1, y0), p2 = pt(a1, y1), p3 = pt(a0, y1);
        const v0 = m.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], col[0], col[1], col[2], sway, kind, 0, 0);
        const v1 = m.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], col[0], col[1], col[2], sway, kind, 1, 0);
        const v2 = m.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], col[0], col[1], col[2], sway, kind, 1, 1);
        const v3 = m.v(p3[0], p3[1], p3[2], n[0], n[1], n[2], col[0], col[1], col[2], sway, kind, 0, 1);
        m.tri(v0, v1, v2); m.tri(v0, v2, v3);
        filled++;
      }
    }
  }
  if (filled > 8) return m;
  const h = height * (0.92 + rnd() * 0.16);
  const w = width * (0.9 + rnd() * 0.2);
  for (let q = 0; q < 2; q++) {
    const ang = q * 1.5707963;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const px = (x, y) => [x * cs, y, x * sn];
    const n = [sn, 0.15, -cs];
    const trunk = [
      px(-w * 0.06, 0), px(w * 0.06, 0), px(w * 0.05, h * 0.42), px(-w * 0.05, h * 0.42)
    ];
    const crown = [
      px(-w * 0.5, h * 0.34), px(w * 0.5, h * 0.34), px(w * 0.42, h), px(-w * 0.42, h)
    ];
    const tv = trunk.map((p) => m.v(p[0], p[1], p[2], n[0], n[1], n[2], b[0], b[1], b[2], 0.05, BARK, 0, 0));
    m.tri(tv[0], tv[1], tv[2]); m.tri(tv[0], tv[2], tv[3]);
    const cv = crown.map((p, i) => m.v(p[0], p[1], p[2], n[0], 0.4, n[2], c[0], c[1], c[2], 0.35, CROWN, i & 1, i > 1 ? 1 : 0));
    m.tri(cv[0], cv[1], cv[2]); m.tri(cv[0], cv[2], cv[3]);
  }
  return m;
}
function Scatter() { this.protos = []; this.data = []; this.kind = []; }
// lods: meshes from finest to coarsest. cuts: the distance where each one hands over.
// far: the same for the mirror and the shadow maps, which start a level down; they are
// given only where the view's cuts are further out than those passes have any use for.
Scatter.prototype.proto = function (lods, radius, cuts, far) {
  this.protos.push({ lods: lods, r: radius, cuts: cuts || [], far: far || cuts || [] });
  return this.protos.length - 1;
};
// soft: wind stiffness (i1.w); bias: leaf age/hue bias packed in tint.w (i2.w).
Scatter.prototype.add = function (id, x, y, z, rot, sc, tint, sy, soft, bias) {
  const t = tint || [1, 1, 1];
  this.data.push(x, y, z, rot, sc, sy || 1, 0, soft == null ? 1 : soft, t[0], t[1], t[2], bias == null ? 0.5 : bias);
  this.kind.push(id);
};
Scatter.prototype.finish = function () {
  const meshes = [];
  this.slot0 = [];
  for (const p of this.protos) { this.slot0.push(meshes.length); for (const m of p.lods) meshes.push(m); }
  this.packed = packMeshes(meshes);
  this.n = this.kind.length;
  this.data = new Float32Array(this.data);
  this.slotOf = new Int16Array(this.n);
  this.fadeQ = new Uint8Array(this.n);
  this.counts = new Int32Array(meshes.length);
  this.starts = new Int32Array(meshes.length);
  this.cursor = new Int32Array(meshes.length);
  // Rotating draw lists for per-frame passes only. Long-lived lists (island shadow)
  // must pass their own array via `into` — never alias the pool.
  this.drawPool = [[], [], [], []];
  this.drawPoolI = 0;
  // Prefix-sum cell index: plant indices sorted by XZ cell (AG world packing).
  const hist = new Int32Array(SC_CELLS + 1);
  const d = this.data;
  for (let i = 0; i < this.n; i++) {
    const o = i * ISTRIDE;
    const cx = Math.min(SC_N - 1, Math.max(0, (d[o] - SC_OX) / SC_CW | 0));
    const cz = Math.min(SC_N - 1, Math.max(0, (d[o + 2] - SC_OZ) / SC_CW | 0));
    hist[cx + cz * SC_N + 1]++;
  }
  for (let c = 1; c <= SC_CELLS; c++) hist[c] += hist[c - 1];
  const order = new Int32Array(this.n);
  const put = hist.slice();
  for (let i = 0; i < this.n; i++) {
    const o = i * ISTRIDE;
    const cx = Math.min(SC_N - 1, Math.max(0, (d[o] - SC_OX) / SC_CW | 0));
    const cz = Math.min(SC_N - 1, Math.max(0, (d[o + 2] - SC_OZ) / SC_CW | 0));
    order[put[cx + cz * SC_N]++] = i;
  }
  this.cellStart = hist;
  this.cellOrder = order;
  this.seenGen = new Int32Array(this.n);
  this.hits = new Int32Array(this.n);
  this.epoch = 1;
};
// Cull, pick a level of detail, and group by mesh. Writes instances into out at
// offset at (in instances) and returns the draws. vp null means no frustum test.
// into: optional persistent draw list (required for lists kept across frames).
Scatter.prototype.collect = function (out, at, vp, ex, ey, ez, reach, coarser, into) {
  const d = this.data, counts = this.counts, starts = this.starts, slotOf = this.slotOf;
  const order = this.cellOrder, cellStart = this.cellStart, seenGen = this.seenGen, hits = this.hits;
  let hitN = 0;
  const cap = (out.length / ISTRIDE) | 0;
  const fadeQ = this.fadeQ;
  counts.fill(0);
  // Generation stamp avoids clearing the whole slot array each collect (AG-style).
  let epoch = this.epoch + 1;
  if (epoch > 0x7ffffffe) { seenGen.fill(0); epoch = 1; }
  this.epoch = epoch;
  // Only walk cells that can intersect the reach sphere (same leash as before).
  const pad = reach + 240;
  const x0 = Math.min(SC_N - 1, Math.max(0, ((ex - pad) - SC_OX) / SC_CW | 0));
  const x1 = Math.min(SC_N - 1, Math.max(0, ((ex + pad) - SC_OX) / SC_CW | 0));
  const z0 = Math.min(SC_N - 1, Math.max(0, ((ez - pad) - SC_OZ) / SC_CW | 0));
  const z1 = Math.min(SC_N - 1, Math.max(0, ((ez + pad) - SC_OZ) / SC_CW | 0));
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      const cell = cx + cz * SC_N;
      // Reject cells whose centre is well outside reach (still include large-plant leash margin).
      const mx = SC_OX + (cx + 0.5) * SC_CW - ex;
      const mz = SC_OZ + (cz + 0.5) * SC_CW - ez;
      if (mx * mx + mz * mz > (pad + SC_CW) * (pad + SC_CW)) continue;
      const a0 = cellStart[cell], a1 = cellStart[cell + 1];
      // Only shadow collectors use stream ring bias. Both opaque views
      // (main and mirror) must enter their distance-based dissolve first.
      const cellBias = !vp && coarser && this.stream?.enabled
        ? this.stream.vegBias(SC_OX + (cx + 0.5) * SC_CW, SC_OZ + (cz + 0.5) * SC_CW) : 0;
      for (let k = a0; k < a1; k++) {
        const i = order[k];
        const o = i * ISTRIDE, p = this.protos[this.kind[i]];
        const x = d[o], y = d[o + 1], z = d[o + 2], sc = d[o + 4], r = p.r * sc;
        const dx = x - ex, dz = z - ez;
        const reachI = reach + Math.min(220, r * 12);
        const limXZ = reachI + r;
        // Hypot decides reach. A squared length skips plants that are clearly outside.
        const distXZ = dx * dx + dz * dz > (limXZ + 0.02) * (limXZ + 0.02) ? limXZ : Math.hypot(dx, dz);
        let slot = -1, q = 0;
        if (distXZ - r < reachI) {
          const dy = y - ey;
          const dist = Math.hypot(distXZ, dy);
          if (dist - r < reachI) {
            let ok = vp || !coarser || r > 0.12 || dist < reach * 0.78;
            if (vp) {
              const hr = Math.max(r, sc * 0.55);
              const cy = y + hr * 0.55;
              const cw = vp[3] * x + vp[7] * cy + vp[11] * z + vp[15];
              const cxi = vp[0] * x + vp[4] * cy + vp[8] * z + vp[12];
              const cv = vp[1] * x + vp[5] * cy + vp[9] * z + vp[13];
              // The mirrored view (coarser) is seen only in moving water: small plants far off are not in it.
              // In the view itself a plant under a pixel and a half across is left out, whatever the
              // size of the canvas: drawn, it is a dot that comes and goes as the eye turns.
              // From a fly or aerial eye the 3D range is mostly height. Size against
              // ground distance so looking down does not erase the island canopy.
              const sizeDist = ey > 48 ? distXZ : dist;
              ok = cw > -hr && Math.abs(cxi) < cw + hr * 2.8 && Math.abs(cv) < cw + hr * 2.8 && hr > sizeDist * (coarser ? 0.03 : Math.max(0.0016, (this.pxw || 0) * 1.5));
            }
            if (ok) {
              // Near-shadow collectors stay on the coarser caster list. A hard
              // LOD0↔1 cliff at 20 m used to flicker canopy shadow while walking.
              // Depth passes cannot dissolve two silhouettes into one sample.
              let lod = coarser + (cellBias > 0 ? cellBias : 0);
              const last = p.lods.length - 1, cuts = coarser ? p.far : p.cuts;
              const bias = Math.min(28, r * 1.8);
              // The view's cuts are set for a canvas some 1400 pixels high. On a smaller one a
              // blade is under a pixel sooner, and the level with wider blades takes over sooner.
              const near = coarser ? 1 : Math.max(0.4, Math.min(1, 0.0008 / (this.pxw || 0.0008)));
              // From altitude, keep finer crowns a little longer.
              const airBias = ey > 35 ? Math.min(55, (ey - 35) * 0.45) : 0;
              // Cluster stagger: neighbors do not sync-flip at the same distance.
              const stagger = ((i * 1103515245 + 12345) >>> 0) % 1000 / 1000;
              // The same distance yields the same pair/weight in either travel
              // direction. Shadow and reflection collection cannot change it.
              while (lod < cuts.length && lod < last) {
                const c = cuts[lod] * near + bias + airBias;
                if (dist <= c) break;
                // Transparent underwater vegetation opts out: its fragment
                // shader does not decode LOD coverage.
                if (vp && this.fade !== false) {
                  // Wider LOD handoff band so crowns morph instead of popping.
                  let band = Math.min(Math.max(c * 0.95, 64), 160) * (1.0 + 0.20 * stagger);
                  // Finish one dissolve before starting the next (also on small canvases).
                  if (lod + 1 < last && lod + 1 < cuts.length) {
                    band = Math.min(band, (cuts[lod + 1] - cuts[lod]) * near * 0.90);
                  } else {
                    // Last hop: keep the band inside a finishable window past the cut.
                    band = Math.min(band, Math.max(72, c * 0.55));
                  }
                  const u = (dist - c) / band;
                  if (u < 1) {
                    // Quintic smoothstep — flatter ends so hard LOD share eases in/out.
                    const s = u * u * u * (u * (u * 6 - 15) + 10);
                    q = Math.round((1 - s) * 64);
                    if (q > 0) {
                      if (q === 64) q = 0; // Fine-only, no extra batch at full coverage.
                      break;
                    }
                  }
                }
                lod++;
              }
              slot = this.slot0[this.kind[i]] + Math.min(lod, last);
              counts[slot]++;
              if (q) counts[slot + 1]++;
            }
          }
        }
        fadeQ[i] = q;
        slotOf[i] = slot;
        seenGen[i] = epoch;
        if (slot >= 0) hits[hitN++] = i;
      }
    }
  }
  let run = at;
  const draws = into || this.drawPool[this.drawPoolI++ & 3];
  draws.length = 0;
  for (let s = 0; s < counts.length; s++) {
    starts[s] = run;
    const take = Math.min(counts[s], Math.max(0, cap - run));
    if (take) { const g = this.packed.ranges[s]; draws.push(g.first, g.count, g.base, run, take); }
    counts[s] = take;
    run += take;
  }
  const cursor = this.cursor;
  cursor.set(starts);
  // Manual copy — avoids per-instance TypedArray.subarray allocations (GC spikes).
  // Pack only the plants the first walk kept, in that same cell order.
  for (let h = 0; h < hitN; h++) {
    const i = hits[h];
    const s = slotOf[i];
    // A plant between two levels goes into both, with the finer one's share packed above
    // the wind exposure (which is under 2): 1..63 on the finer copy, 64 more on the coarser.
    const q = fadeQ[i], o = i * ISTRIDE;
    for (let b = q ? 1 : 0; b >= 0; b--) {
      const dst = cursor[s + b];
      if (dst >= starts[s + b] + counts[s + b]) continue;
      cursor[s + b] = dst + 1;
      const t = dst * ISTRIDE;
      out[t] = d[o]; out[t + 1] = d[o + 1]; out[t + 2] = d[o + 2]; out[t + 3] = d[o + 3];
      out[t + 4] = d[o + 4]; out[t + 5] = d[o + 5]; out[t + 6] = d[o + 6] + (q ? 2 * (q + b * 64) : 0); out[t + 7] = d[o + 7];
      out[t + 8] = d[o + 8]; out[t + 9] = d[o + 9]; out[t + 10] = d[o + 10]; out[t + 11] = d[o + 11];
    }
  }
  draws.end = run;
  return draws;
};

// Habitat perch catalog for wildlife: crown sites from planted trees plus blossom
// pads. Flat layout [x, y, z, kind, treeIx] where kind 0 = crown branch, 1 = bloom.
// Uses wwTreePerch (wildlife-core) so birds and insects share one geometry rule.
// Does not change plant meshes or scatter hashes.
function buildHabitatPerches(trees, blooms, rnd) {
  const out = [];
  const roll = typeof rnd === 'function' ? rnd : mulberry32(0xA81B17A7);
  const T = trees || [];
  for (let i = 0; i + 3 < T.length; i += 4) {
    const n = 2 + ((roll() * 2) | 0);
    for (let k = 0; k < n; k++) {
      const prefer = 0.35 + roll() * 0.55;
      const p = wwTreePerch(T[i], T[i + 1], T[i + 2], T[i + 3], roll(), prefer);
      out.push(p[0], p[1], p[2], 0, i);
    }
  }
  const B = blooms || [];
  for (let i = 0; i + 2 < B.length; i += 5) {
    out.push(B[i], B[i + 1], B[i + 2], 1, -1);
  }
  return out;
}
