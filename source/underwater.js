function makeSeaBoulder(seed, lod, style) {
  // style: 0 craggy mossy boulder, 1 flat layered reef shelf-slab, 2 encrusted coral bommie rock, 3 rubble cluster
  const rnd = seeded(seed * 41 + style * 17 + 5);
  const m = new Mesh();
  const count = style === 3 ? (lod ? 3 : 5) : 1;
  const sub = style === 3 ? (lod ? 1 : 2) : (lod === 0 ? 3 : lod === 1 ? 2 : 1);
  for (let c = 0; c < count; c++) {
    const src = icosphere(sub, 1, [0.4, 0.4, 0.4]);
    const ox = count > 1 ? (rnd() - 0.5) * 1.35 : 0;
    const oz = count > 1 ? (rnd() - 0.5) * 1.35 : 0;
    const sc = count > 1 ? (0.32 + rnd() * 0.48) : 1;
    const ax = (style === 1 ? 1.35 : 0.85) + rnd() * 0.45;
    const ay = (style === 1 ? 0.34 : style === 2 ? 0.78 : 0.62) + rnd() * (style === 1 ? 0.22 : 0.38);
    const az = (style === 1 ? 1.15 : 0.82) + rnd() * 0.45;
    const planes = [];
    const nPl = style === 1 ? 6 : 8;
    for (let i = 0; i < nPl; i++) {
      const a = rnd() * 6.2832;
      const py = style === 1 ? (i < 2 ? 0.85 : (rnd() - 0.5) * 0.7) : (rnd() * 1.6 - 0.45);
      const l = Math.hypot(1, py);
      planes.push([Math.cos(a) / l, py / l, Math.sin(a) / l, (style === 1 ? 0.32 : 0.42) + rnd() * 0.42]);
    }
    const nv = src.pos.length / 3;
    const P = new Float32Array(nv * 3);
    const sd = seed * 13 + c * 7;
    for (let i = 0; i < nv; i++) {
      let x = src.pos[i * 3] * ax, y = src.pos[i * 3 + 1] * ay, z = src.pos[i * 3 + 2] * az;
      const lump = 1 + (vnoise(x * 1.8 + sd, z * 1.8 + y * 1.5) - 0.5) * 0.68;
      x *= lump; y *= lump; z *= lump;
      for (let k = 0; k < planes.length; k++) {
        const pl = planes[k];
        const d = x * pl[0] + y * pl[1] + z * pl[2] - pl[3];
        if (d > 0) { x -= pl[0] * d; y -= pl[1] * d; z -= pl[2] * d; }
      }
      const crag = (vnoise(x * 6.5 + sd, z * 6.5 + y * 5.2) - 0.5) * 0.11;
      x = (x + src.nrm[i * 3] * crag) * sc + ox;
      y = (y + src.nrm[i * 3 + 1] * crag) * (y < 0 ? 0.38 : 0.88) * sc;
      z = (z + src.nrm[i * 3 + 2] * crag) * sc + oz;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    }
    const N = new Float32Array(nv * 3);
    for (let f = 0; f < src.idx.length; f += 3) {
      const ia = src.idx[f] * 3, ib = src.idx[f + 1] * 3, ic = src.idx[f + 2] * 3;
      const ux = P[ib] - P[ia], uy = P[ib + 1] - P[ia + 1], uz = P[ib + 2] - P[ia + 2];
      const wx = P[ic] - P[ia], wy = P[ic + 1] - P[ia + 1], wz = P[ic + 2] - P[ia + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const k of [ia, ib, ic]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    const v0 = m.pos.length / 3;
    const isBommie = style === 2;
    const baseCol = isBommie ? [0.44, 0.39, 0.35] : style === 1 ? [0.38, 0.40, 0.36] : [0.30, 0.33, 0.31];
    for (let i = 0; i < nv; i++) {
      let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const up = Math.max(0, ny);
      const moss = up * (0.45 + 0.55 * vnoise(P[i * 3] * 3.1 + sd, P[i * 3 + 2] * 3.1));
      const shadeV = 0.72 + 0.34 * up;
      const cr = baseCol[0] * shadeV * (1 - moss * 0.45) + 0.08 * moss;
      const cg = baseCol[1] * shadeV * (1 - moss * 0.25) + 0.24 * moss;
      const cb = baseCol[2] * shadeV * (1 - moss * 0.45) + 0.09 * moss;
      m.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nx, ny, nz, cr, cg, cb, 0, isBommie ? UW_CORAL : UW_ROCK, isBommie ? 4 : 0, up);
    }
    for (let f = 0; f < src.idx.length; f += 3) {
      m.tri(v0 + src.idx[f], v0 + src.idx[f + 1], v0 + src.idx[f + 2]);
    }
  }
  return m;
}

// Rich organic coral prototypes:
// type 0: Staghorn Acropora (antlered coral with pale growth tips)
// type 1: Multi-tiered Ruffled Table/Plate Coral
// type 2: Clustered Hollow Tube Sponges (warm golden-amber & violet-magenta)
// type 3: Lacy Gorgonian Sea Fan (sways gently with wave surge)
// type 4: Grooved Brain Coral Dome (sculpted meandering ridges)
// type 5: Lush Flowing Sea Anemone (swaying petal crown)
const RICH_CORAL_PALETTES = [
  // Staghorn: terracotta, coral-peach, rose-pink, golden-ochre, pale lavender, seafoam-cream
  [[0.78, 0.42, 0.24], [0.80, 0.34, 0.38], [0.76, 0.56, 0.22], [0.58, 0.42, 0.66], [0.46, 0.62, 0.50], [0.82, 0.50, 0.32]],
  // Table: warm ochre, rose-terra, muted olive-gold, dusky plum
  [[0.68, 0.46, 0.26], [0.66, 0.34, 0.34], [0.54, 0.52, 0.28], [0.54, 0.36, 0.48]],
  // Tube sponges: sunlit amber-gold, burnt-orange, deep violet-rose, warm mustard
  [[0.82, 0.56, 0.16], [0.76, 0.36, 0.18], [0.62, 0.26, 0.48], [0.72, 0.62, 0.20]],
  // Sea fans: crimson-rose, burnt coral-orange, magenta-plum, golden-ochre
  [[0.72, 0.22, 0.30], [0.78, 0.38, 0.20], [0.60, 0.26, 0.48], [0.72, 0.50, 0.22]],
  // Brain domes: honey-ochre, sage-olive, warm sienna, dusty rose
  [[0.66, 0.52, 0.28], [0.42, 0.52, 0.30], [0.62, 0.38, 0.26], [0.58, 0.36, 0.38]],
  // Anemones: rose-magenta, sunlit cream-gold, emerald-mint, coral-orange
  [[0.74, 0.28, 0.46], [0.82, 0.72, 0.44], [0.34, 0.68, 0.54], [0.82, 0.42, 0.24]],
];

function makeRichCoral(type, seed, lod) {
  const rnd = seeded(seed * 67 + type * 31 + 11);
  const m = new Mesh();
  const pal = RICH_CORAL_PALETTES[type];
  const col = pal[(rnd() * pal.length) | 0];

  if (type === 0) {
    // Staghorn Acropora: multi-stem branching thicket with pale cream/ivory tips
    const stems = lod === 0 ? 5 : lod === 1 ? 4 : 3;
    const maxD = lod === 0 ? 3 : lod === 1 ? 2 : 1;
    const sides = lod === 0 ? 5 : 4;
    const grow = (p, dir, len, rad, dLeft, t0) => {
      const segs = lod === 0 ? 3 : 2;
      const pts = [p];
      let q = p, d = dir;
      for (let i = 1; i <= segs; i++) {
        d = [d[0] + (rnd() - 0.5) * 0.34, d[1] + 0.16 + (rnd() - 0.5) * 0.14, d[2] + (rnd() - 0.5) * 0.34];
        const l = Math.hypot(d[0], d[1], d[2]) || 1;
        d = [d[0] / l, d[1] / l, d[2] / l];
        q = [q[0] + d[0] * len / segs, q[1] + d[1] * len / segs, q[2] + d[2] * len / segs];
        pts.push(q);
      }
      const t1 = Math.min(1, t0 + 0.32);
      coralTube(m, pts, rad, rad * 0.62, sides, col, t0, t1, 0, 1.0);
      if (dLeft > 0) {
        const forks = dLeft === maxD ? 3 : 2;
        for (let f = 0; f < forks; f++) {
          const a = rnd() * 6.2832;
          const sp = 0.42 + rnd() * 0.34;
          const nd = [d[0] + Math.cos(a) * sp, Math.max(0.25, d[1] + 0.12), d[2] + Math.sin(a) * sp];
          const nl = Math.hypot(nd[0], nd[1], nd[2]) || 1;
          grow(pts[pts.length - 1], [nd[0] / nl, nd[1] / nl, nd[2] / nl], len * (0.68 + rnd() * 0.16), rad * 0.62, dLeft - 1, t1);
        }
      }
    };
    for (let s = 0; s < stems; s++) {
      const a = (s / stems) * 6.2832 + rnd() * 0.6;
      const lean = 0.25 + rnd() * 0.45;
      const dir = [Math.cos(a) * lean, 0.85, Math.sin(a) * lean];
      const l = Math.hypot(dir[0], dir[1], dir[2]);
      grow([Math.cos(a) * 0.06, -0.02, Math.sin(a) * 0.06], [dir[0] / l, dir[1] / l, dir[2] / l], 0.24 + rnd() * 0.14, 0.042 + rnd() * 0.014, maxD, 0);
    }
  } else if (type === 1) {
    // Multi-tiered Ruffled Table / Plate Coral
    const tiers = lod === 0 ? 3 : 2;
    const segs = lod === 0 ? 22 : lod === 1 ? 14 : 10;
    coralTube(m, [[0, -0.05, 0], [0, 0.22, 0]], 0.14, 0.09, lod ? 5 : 7, [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72], 0, 0.3, 0, 0.4);
    for (let t = 0; t < tiers; t++) {
      const hy = 0.16 + t * 0.14;
      const rad = (0.58 - t * 0.13) * (0.85 + rnd() * 0.28);
      const ox = (t ? (rnd() - 0.5) * 0.22 : 0), oz = (t ? (rnd() - 0.5) * 0.22 : 0);
      const center = m.v(ox, hy + 0.02, oz, 0, 1, 0, col[0] * 0.88, col[1] * 0.88, col[2] * 0.88, 0, UW_CORAL, 2, 0.15);
      const botC = m.v(ox, hy - 0.05, oz, 0, -1, 0, col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 0, UW_CORAL, 2, 0.1);
      const midR = [], rimR = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * 6.2832;
        const lobe = 1 + 0.16 * Math.sin(a * 5 + seed + t * 2.1) + 0.09 * Math.cos(a * 9 - t);
        const ruff = Math.sin(a * 7 + t * 3) * 0.032;
        const rm = rad * 0.55 * lobe, rr = rad * lobe;
        const ca = Math.cos(a), sa = Math.sin(a);
        midR.push(m.v(ox + ca * rm, hy + 0.03 + ruff * 0.5, oz + sa * rm, ca * 0.12, 0.99, sa * 0.12, col[0], col[1], col[2], 0, UW_CORAL, 2, 0.55));
        rimR.push(m.v(ox + ca * rr, hy + 0.015 + ruff, oz + sa * rr, ca * 0.32, 0.94, sa * 0.32, Math.min(1, col[0] * 1.18 + 0.08), Math.min(1, col[1] * 1.14 + 0.07), Math.min(1, col[2] * 1.1 + 0.06), 0, UW_CORAL, 2, 1.0));
      }
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        m.tri(center, midR[j], midR[i]);
        m.tri(midR[i], midR[j], rimR[j]);
        m.tri(midR[i], rimR[j], rimR[i]);
        m.tri(botC, rimR[i], rimR[j]);
      }
    }
  } else if (type === 2) {
    // Clustered Hollow Tube Sponges
    const pipesN = lod === 0 ? 6 : lod === 1 ? 4 : 3;
    const sides = lod === 0 ? 8 : 6;
    const rings = lod === 0 ? 6 : 4;
    for (let p = 0; p < pipesN; p++) {
      const a = (p / pipesN) * 6.2832 + rnd() * 0.5;
      const dist = p === 0 ? 0 : 0.07 + rnd() * 0.12;
      const bx = Math.cos(a) * dist, bz = Math.sin(a) * dist;
      const h = (0.34 + rnd() * 0.46) * (p === 0 ? 1.15 : 0.85);
      const r0 = 0.042 + rnd() * 0.025;
      const lean = 0.14 + rnd() * 0.24;
      const ringIds = [];
      for (let r = 0; r <= rings; r++) {
        const t = r / rings;
        const cx = bx + Math.cos(a) * lean * h * t * t;
        const cz = bz + Math.sin(a) * lean * h * t * t;
        const cy = h * t - 0.02;
        const rad = r0 * (0.82 + 0.45 * Math.sin(t * 2.4) + 0.12 * Math.sin(t * 14.0));
        const row = [];
        for (let k = 0; k < sides; k++) {
          const ka = (k / sides) * 6.2832;
          const nx = Math.cos(ka), nz = Math.sin(ka);
          const sh = 0.65 + 0.45 * t;
          row.push(m.v(cx + nx * rad, cy, cz + nz * rad, nx, 0.15, nz, col[0] * sh, col[1] * sh, col[2] * sh, t * 0.06, UW_CORAL, 0, t));
        }
        ringIds.push(row);
      }
      for (let r = 0; r < rings; r++) {
        for (let k = 0; k < sides; k++) {
          const kn = (k + 1) % sides;
          m.tri(ringIds[r][k], ringIds[r][kn], ringIds[r + 1][kn]);
          m.tri(ringIds[r][k], ringIds[r + 1][kn], ringIds[r + 1][k]);
        }
      }
      // Dark hollow osculum opening at top of each sponge tube
      const topR = ringIds[rings];
      const topCx = bx + Math.cos(a) * lean * h, topCz = bz + Math.sin(a) * lean * h;
      const hole = m.v(topCx, h - 0.09, topCz, 0, 1, 0, col[0] * 0.16, col[1] * 0.14, col[2] * 0.16, 0.05, UW_CORAL, 0, 0.2);
      for (let k = 0; k < sides; k++) m.tri(topR[k], topR[(k + 1) % sides], hole);
    }
  } else if (type === 3) {
    // Lacy Gorgonian Sea Fan (broad flat reticulated fan that sways with wave surge)
    const maxD = lod === 0 ? 4 : lod === 1 ? 3 : 2;
    const sides = lod === 0 ? 4 : 3;
    const growFan = (p, dx, dy, len, rad, dLeft, t0) => {
      const q = [p[0] + dx * len, p[1] + dy * len, p[2] + (rnd() - 0.5) * 0.035];
      const t1 = Math.min(1, t0 + 0.24);
      coralTube(m, [p, q], rad, rad * 0.68, sides, col, t0, t1, 0.24, 0.6);
      if (dLeft > 0) {
        const spread = 0.42 + rnd() * 0.22;
        for (let sgi = 0; sgi < 2; sgi++) {
          const sg = sgi ? 1 : -1;
          const ang = Math.atan2(dy, dx) + sg * spread * (0.7 + rnd() * 0.45);
          growFan(q, Math.cos(ang), Math.max(0.18, Math.sin(ang)), len * (0.72 + rnd() * 0.14), rad * 0.68, dLeft - 1, t1);
        }
      }
    };
    growFan([0, -0.02, 0], 0, 1, 0.18, 0.028, maxD, 0);
  } else if (type === 4) {
    // Grooved Brain Coral Dome
    const src = icosphere(lod === 0 ? 3 : lod === 1 ? 2 : 1, 1, col);
    const nv = src.pos.length / 3;
    const rx = 0.48 + rnd() * 0.22, ry = 0.34 + rnd() * 0.18, rz = 0.46 + rnd() * 0.22;
    for (let i = 0; i < nv; i++) {
      let x = src.pos[i * 3] * rx, y = src.pos[i * 3 + 1] * ry, z = src.pos[i * 3 + 2] * rz;
      const g = Math.sin(x * 16 + Math.sin(z * 11 + seed) * 2.2) * 0.028;
      const rBoost = 1 + g + (vnoise(x * 4 + seed, z * 4) - 0.5) * 0.14;
      x *= rBoost; z *= rBoost; y = y < 0 ? y * 0.25 : y * rBoost;
      const l = Math.hypot(x, y, z) || 1;
      const up = Math.max(0, y / l);
      m.v(x, y, z, x / l, y / l, z / l, col[0] * (0.78 + 0.32 * up), col[1] * (0.78 + 0.32 * up), col[2] * (0.78 + 0.32 * up), 0, UW_CORAL, 1, up);
    }
    for (let f = 0; f < src.idx.length; f += 3) m.tri(src.idx[f], src.idx[f + 1], src.idx[f + 2]);
  } else {
    // Lush Flowing Sea Anemone (swaying bulbous tentacles)
    const nTent = lod === 0 ? 28 : lod === 1 ? 16 : 10;
    const segs = lod === 0 ? 4 : 3;
    for (let k = 0; k < nTent; k++) {
      const a = k * 2.39996 + seed;
      const ring = Math.sqrt((k + 0.5) / nTent);
      const bx = Math.cos(a) * ring * 0.14, bz = Math.sin(a) * ring * 0.14;
      const h = 0.18 + (1 - ring * 0.45) * 0.16 + rnd() * 0.06;
      const lean = 0.28 + ring * 0.65;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pts.push([bx + Math.cos(a) * lean * h * t * t, h * t - 0.01, bz + Math.sin(a) * lean * h * t * t]);
      }
      coralTube(m, pts, 0.024, 0.014, lod ? 3 : 4, col, 0.2, 1.0, 0.52, 1.2);
    }
  }
  return m;
}

// ---- 7 Diverse Semi-Transparent Underwater Vegetation Meshes (species encoded in kind/n.w = 0..6).
// Vertex layout: uv.x in [-1, 1] across blade width, uv.y in [0, 1] base->tip, sway in [0, 1].
// Species 6 reimplements the Abyssal Garden long-fern look (MIT Noniv/abyssal-garden idea adapt —
// arched translucent fronds with paired pinnae; Windward mesh/scatter/FFT ocean path, no AG import).
function makeUwVegMesh(species, seed, lod) {
  const rnd = seeded(seed * 89 + species * 37 + 13);
  const m = new Mesh();

  const addRibbon = (x0, y0, z0, yaw, h, w0, w1, curl, segs, col0, col1, ruffle, swayMul) => {
    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    const rx = -fz, rz = fx;
    let prevL = -1, prevM = -1, prevR = -1;
    const midrib = segs >= 6 && lod === 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bend = curl * t * t;
      const cx = x0 + fx * bend * h;
      const cz = z0 + fz * bend * h;
      const cy = y0 + h * t;
      const w = (w0 + (w1 - w0) * Math.pow(t, 0.85)) * (1 + ruffle * Math.sin(t * 14.0 + yaw * 3.0));
      const waveZ = ruffle * 0.55 * w * Math.sin(t * 11.0 + yaw * 2.0);
      const rC = col0[0] + (col1[0] - col0[0]) * t;
      const gC = col0[1] + (col1[1] - col0[1]) * t;
      const bC = col0[2] + (col1[2] - col0[2]) * t;
      const sw = Math.min(1, Math.pow(t, 1.1) * swayMul);
      const l = m.v(cx - rx * w + fx * waveZ, cy, cz - rz * w + fz * waveZ, fx, 0.28, fz, rC, gC, bC, sw, species, -1, t);
      const r = m.v(cx + rx * w - fx * waveZ, cy, cz + rz * w - fz * waveZ, fx, 0.28, fz, rC, gC, bC, sw, species, 1, t);
      if (midrib) {
        const mid = m.v(cx, cy, cz, fx, 0.35, fz, rC * 0.94, gC * 0.96, bC * 0.92, sw, species, 0, t);
        if (prevL >= 0) {
          m.tri(prevL, l, prevM); m.tri(prevM, l, mid);
          m.tri(prevM, mid, prevR); m.tri(prevR, mid, r);
        }
        prevL = l; prevM = mid; prevR = r;
      } else {
        if (prevL >= 0) { m.tri(prevL, l, prevR); m.tri(prevR, l, r); }
        prevL = l; prevR = r;
      }
    }
  };

  if (species === 0) {
    // 0: Giant Ribbon / Bull Kelp (tall 2.5 - 5.2m graceful translucent golden-olive ribbons)
    const blades = lod === 0 ? 7 : lod === 1 ? 5 : 3;
    const segs = lod === 0 ? 11 : lod === 1 ? 7 : 5;
    const hMax = 2.6 + rnd() * 2.4;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * 6.2832 + (rnd() - 0.5) * 0.55;
      const h = hMax * (0.58 + rnd() * 0.44);
      const g = 0.78 + rnd() * 0.34;
      const c0 = [0.12 * g, 0.32 * g, 0.07 * g];
      const c1 = [0.42 * g, 0.58 * g, 0.12 * g];
      addRibbon(Math.cos(a) * 0.07, -0.04, Math.sin(a) * 0.07, a, h, 0.085 + rnd() * 0.045, 0.015, 0.14 + rnd() * 0.24, segs, c0, c1, 0.28, 1.0);
    }
  } else if (species === 1) {
    // 1: Gossamer Sea Lettuce / Ulva (broad ruffled translucent bright emerald sheets)
    const sheets = lod === 0 ? 6 : lod === 1 ? 4 : 3;
    const segs = lod === 0 ? 6 : 4;
    for (let s = 0; s < sheets; s++) {
      const a = (s / sheets) * 6.2832 + rnd() * 0.5;
      const h = 0.36 + rnd() * 0.48;
      const g = 0.8 + rnd() * 0.32;
      const c0 = [0.08 * g, 0.4 * g, 0.14 * g];
      const c1 = [0.2 * g, 0.7 * g, 0.24 * g];
      addRibbon(Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05, a, h, 0.13 + rnd() * 0.08, 0.09 + rnd() * 0.05, 0.22 + rnd() * 0.32, segs, c0, c1, 0.42, 0.95);
    }
  } else if (species === 2) {
    // 2: Feathery Red Algae / Rhodophyta (delicate burgundy-rose-crimson translucent fronds)
    const fronds = lod === 0 ? 9 : lod === 1 ? 6 : 4;
    const segs = lod === 0 ? 7 : 4;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.45;
      const h = 0.42 + rnd() * 0.68;
      const g = 0.82 + rnd() * 0.32;
      const c0 = [0.28 * g, 0.05 * g, 0.10 * g];
      const c1 = [0.58 * g, 0.13 * g, 0.22 * g];
      addRibbon(Math.cos(a) * 0.06, -0.02, Math.sin(a) * 0.06, a, h, 0.055 + rnd() * 0.035, 0.012, 0.20 + rnd() * 0.35, segs, c0, c1, 0.32, 0.92);
    }
  } else if (species === 3) {
    // 3: Bushy Rockweed / Sargassum (dense olive-amber swirling rocky-habitat clusters)
    const fronds = lod === 0 ? 11 : lod === 1 ? 7 : 4;
    const segs = lod === 0 ? 7 : 5;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.5;
      const rOff = 0.04 + rnd() * 0.14;
      const h = 0.65 + rnd() * 1.15;
      const g = 0.78 + rnd() * 0.35;
      const c0 = [0.14 * g, 0.28 * g, 0.06 * g];
      const c1 = [0.38 * g, 0.5 * g, 0.12 * g];
      addRibbon(Math.cos(a) * rOff, -0.03, Math.sin(a) * rOff, a, h, 0.052 + rnd() * 0.032, 0.016, 0.18 + rnd() * 0.34, segs, c0, c1, 0.26, 0.88);
    }
  } else if (species === 4) {
    // 4: Long Flowing Eelgrass / Seagrass (lush dense meadows of long emerald-jade ribbons)
    const blades = lod === 0 ? 14 : lod === 1 ? 9 : 5;
    const segs = lod === 0 ? 7 : 5;
    for (let b = 0; b < blades; b++) {
      const a = rnd() * 6.2832;
      const rOff = Math.sqrt(rnd()) * 0.34;
      const h = 0.72 + rnd() * 1.18;
      const g = 0.75 + rnd() * 0.38;
      const c0 = [0.06 * g, 0.3 * g, 0.1 * g];
      const c1 = [0.2 * g, 0.6 * g, 0.18 * g];
      addRibbon(Math.cos(a) * rOff, -0.03, Math.sin(a) * rOff, a, h, 0.024 + rnd() * 0.018, 0.005, 0.16 + rnd() * 0.30, segs, c0, c1, 0.12, 1.0);
    }
  } else if (species === 5) {
    // 5: Benthic Sea Moss Tufts (soft translucent olive-emerald swaying turf cushions on boulders/shelves)
    const tufts = lod === 0 ? 12 : lod === 1 ? 8 : 5;
    const segs = lod === 0 ? 4 : 3;
    for (let t = 0; t < tufts; t++) {
      const a = rnd() * 6.2832;
      const rOff = Math.sqrt(rnd()) * 0.28;
      const h = 0.16 + rnd() * 0.26;
      const g = 0.76 + rnd() * 0.38;
      const c0 = [0.08 * g, 0.32 * g, 0.09 * g];
      const c1 = [0.24 * g, 0.56 * g, 0.15 * g];
      addRibbon(Math.cos(a) * rOff, -0.02, Math.sin(a) * rOff, a, h, 0.032 + rnd() * 0.024, 0.01, 0.22 + rnd() * 0.26, segs, c0, c1, 0.18, 0.72);
    }
  } else {
    // 6: Long Abyssal Ferns — AG-look reimplement.
    // Primary silhouette = AG ribbon-leaf clusters (type 2/3/4 palettes, 1–3.5 m curved strips).
    // Secondary = arched rachis with paired pinnae so close LOD reads as fern, not kelp.
    // Forms: 0 teal (type-2), 1 violet-iridescent (type-3), 2 honey-amber (type-4).
    const form = seed % 3;
    const segs = lod === 0 ? 10 : lod === 1 ? 7 : 5;
    const g = 0.95 + rnd() * 0.28;
    const pal = form === 0
      ? [[0.08 * g, 0.32 * g, 0.26 * g], [0.18 * g, 0.52 * g, 0.38 * g]]
      : form === 1
        ? [[0.06 * g, 0.08 * g, 0.14 * g], [0.16 * g, 0.1 * g, 0.28 * g]]
        : [[0.36 * g, 0.22 * g, 0.05 * g], [0.55 * g, 0.38 * g, 0.08 * g]];
    // AG-style long ribbon fronds (ground cluster look) — wide, wavy, translucent.
    const ribbons = lod === 0 ? 10 : lod === 1 ? 7 : 4;
    for (let i = 0; i < ribbons; i++) {
      const a = (i / ribbons) * 6.2832 + (rnd() - 0.5) * 0.55;
      const r = Math.sqrt(rnd()) * 0.22;
      const h = (form === 1 ? 1.4 : 1.8) + rnd() * (form === 1 ? 1.6 : 2.2);
      const w0 = (form === 1 ? 0.1 : 0.14) + rnd() * 0.12;
      addRibbon(
        Math.cos(a) * r, -0.03, Math.sin(a) * r, a, h,
        w0, w0 * 0.12, 0.2 + rnd() * 0.45, segs, pal[0], pal[1], 0.32 + rnd() * 0.18, 1.15
      );
    }
    // Fern crown: fewer tall rachises with paired pinnae (readable at near LOD).
    const fronds = lod === 0 ? 5 : lod === 1 ? 3 : 2;
    const H = 2.4 + rnd() * 2.2;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.4;
      const len = H * (0.7 + rnd() * 0.35);
      const curl = 0.18 + rnd() * 0.28;
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      addRibbon(dx * 0.05, -0.03, dz * 0.05, a, len, 0.04, 0.01, curl, segs, pal[0], pal[1], 0.1, 1.05);
      if (lod > 1) continue;
      const pins = lod === 0 ? 8 : 5;
      for (let p = 1; p < pins; p++) {
        const t = p / pins;
        const bell = Math.sin(t * Math.PI);
        const px = dx * (0.08 + t * len * 0.55);
        const pz = dz * (0.08 + t * len * 0.55);
        const py = -0.02 + t * len * 0.82 - t * t * len * 0.18;
        const pinLen = (0.18 + bell * 0.55) * (0.8 + rnd() * 0.4);
        const pinW0 = 0.035 + bell * 0.04;
        for (let side = -1; side <= 1; side += 2) {
          addRibbon(
            px + sx * side * 0.03, py, pz + sz * side * 0.03,
            a + side * (1.05 + rnd() * 0.4),
            pinLen, pinW0, 0.008, 0.1 + rnd() * 0.2, lod === 0 ? 5 : 3,
            pal[0], pal[1], 0.2, 0.9 + t * 0.2
          );
        }
      }
    }
  }
  return m;
}

// ---- Biome-clustered Underwater World Placement (boulders, organic coral reefs, heavy translucent vegetation).
// Respects wreck clearance zones (336,-150 r=32m; 232,-45 r=12m; 240,10 r=12m) and dry shore surf zone.
function uwClearOfWrecks(x, z) {
  if ((x - 336) * (x - 336) + (z + 150) * (z + 150) < 34 * 34) return false;
  if ((x - 232) * (x - 232) + (z + 45) * (z + 45) < 13 * 13) return false;
  if ((x - 240) * (x - 240) + (z - 10) * (z - 10) < 13 * 13) return false;
  return true;
}

function plantUnderwaterWorld(world, scatter, uwVegScatter, reef, q) {
  const rnd = seeded(4817);
  const f = q.forest || 1;
  const bedAt = (x, z) => fieldSample(world, x, z);
  const slopeAt = (x, z, h) => {
    if (h == null) h = bedAt(x, z);
    return Math.hypot(bedAt(x + 1.4, z) - h, bedAt(x, z + 1.4) - h) / 1.4;
  };
  const patchN = (x, z, sc) => 0.5 + 0.5 * Math.sin(x * sc + Math.cos(z * sc * 1.3) * 2.1) * Math.cos(z * sc * 0.87 - Math.sin(x * sc * 1.1) * 1.8);

  // 1) Register opaque prototypes in main `scatter`: 4 boulder/ledge styles + 6 organic coral types (x2 variants)
  const bProtos = [0, 1, 2, 3].map((st) => [0, 1].map((v) =>
    scatter.proto([0, 1, 2].map((l) => makeSeaBoulder(101 + st * 17 + v * 7, l, st)), 2.4, [24, 58, 120], [18, 44, 88])
  ));
  const cProtos = [0, 1, 2, 3, 4, 5].map((tp) => [0, 1].map((v) =>
    scatter.proto([0, 1, 2].map((l) => makeRichCoral(tp, 211 + tp * 23 + v * 9, l)), 1.3, [18, 42, 76], [14, 30, 52])
  ));

  // 2) Register translucent underwater vegetation prototypes in `uwVegScatter` (7 species x 2 variants)
  const vProtos = [0, 1, 2, 3, 4, 5, 6].map((sp) => [0, 1].map((v) => {
    const maxR = sp === 0 ? 54 : sp === 6 ? 52 : sp === 4 ? 46 : sp === 3 ? 44 : 38;
    const proxR = sp === 0 || sp === 6 ? 3.0 : 1.4;
    const farR = maxR + 16;
    return uwVegScatter.proto([0, 1, 2].map((l) => makeUwVegMesh(sp, 307 + sp * 29 + v * 11, l)), proxR, [16, 32, farR], [12, 24, farR * 0.72]);
  }));

  const pick = (arr) => arr[(rnd() * arr.length) | 0];
  const tintVar = (a, b, c) => [a * (0.86 + rnd() * 0.28), b * (0.86 + rnd() * 0.28), c * (0.86 + rnd() * 0.28)];
  const extraAnchors = []; // [x, bed, z, radius, habitatKind] for reef/boulder/vegetation clusters

  // Helper: place a full organic coral + boulder + translucent algae micro-cluster around (cx, cz)
  const dressReefCluster = (cx, cz, rich) => {
    const bed = bedAt(cx, cz);
    if (bed > -0.75 || bed < -14.5 || !uwClearOfWrecks(cx, cz)) return;
    // Anchor boulder / bommie base
    if (rnd() < (rich ? 0.85 : 0.55)) {
      const st = rnd() < 0.45 ? 2 : rnd() < 0.78 ? 0 : 1;
      const sc = (0.75 + rnd() * 1.15) * (rich ? 1.12 : 0.92);
      const sy = st === 1 ? (0.55 + rnd() * 0.4) : (0.65 + rnd() * 0.5);
      scatter.add(pick(bProtos[st]), cx, bed - 0.14 * sc, cz, rnd() * 6.2832, sc, tintVar(0.92, 0.94, 0.92), sy, 1, rnd());
      reef.blocks.push(cx, bed + 0.35 * sc, cz, sc * 0.85);
    }
    // Companion rubble cluster beside boulder
    if (rnd() < 0.72) {
      const a = rnd() * 6.2832, d = 0.8 + rnd() * 1.4;
      const rx = cx + Math.cos(a) * d, rz = cz + Math.sin(a) * d, rb = bedAt(rx, rz);
      if (rb < -0.45) {
        scatter.add(pick(bProtos[3]), rx, rb - 0.06, rz, rnd() * 6.2832, 0.65 + rnd() * 0.75, tintVar(0.95, 0.94, 0.9), 0.75, 1, rnd());
      }
    }
    // Organic coral heads: staghorn, table, brain, tube sponge, sea fan, anemone
    const nCor = rich ? (4 + ((rnd() * 5) | 0)) : (2 + ((rnd() * 3) | 0));
    for (let k = 0; k < nCor; k++) {
      const a = (k / nCor) * 6.2832 + (rnd() - 0.5) * 0.8;
      const d = 0.35 + rnd() * (rich ? 2.5 : 1.7);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, b = bedAt(x, z);
      if (b > -0.55 || b < -16) continue;
      const tp = k === 0 ? (rnd() < 0.55 ? 0 : 1) : ((rnd() * 6) | 0);
      const sc = (tp === 1 ? 0.78 + rnd() * 0.75 : tp === 0 ? 0.75 + rnd() * 0.8 : 0.68 + rnd() * 0.72) * (rich ? 1.08 : 0.92);
      const sy = 0.82 + rnd() * 0.36;
      scatter.add(pick(cProtos[tp]), x, b - 0.03, z, rnd() * 6.2832, sc, tintVar(1.0, 0.98, 0.96), sy, 1, rnd());
    }
    // Translucent swaying algae tucked right into boulder & coral edges (sea lettuce, red algae, moss, rockweed)
    const nAlg = rich ? (5 + ((rnd() * 5) | 0)) : (3 + ((rnd() * 3) | 0));
    for (let k = 0; k < nAlg; k++) {
      const a = rnd() * 6.2832, d = 0.45 + rnd() * (rich ? 3.2 : 2.2);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, b = bedAt(x, z);
      if (b > -0.52 || b < -15) continue;
      // Pick rocky/reef translucent species based on depth (incl. long abyssal ferns).
      const rSp = rnd();
      const sp = (b < -2.2 && rSp < 0.2) ? 0
        : (b < -1.6 && rSp < 0.42) ? 6
        : (rSp < 0.55 ? 1 : rSp < 0.72 ? 2 : rSp < 0.88 ? 3 : 5);
      const maxH = Math.max(0.35, -b - 0.32);
      const baseSc = sp === 0 || sp === 6
        ? Math.min(sp === 6 ? 1.12 : 1.05, maxH / (sp === 6 ? 3.8 : 3.4)) * (0.72 + rnd() * 0.45)
        : (0.78 + rnd() * 0.65);
      const stiff = sp === 0 ? 0.78 : sp === 6 ? 0.58 : sp === 1 ? 0.55 : sp === 2 ? 0.65 : sp === 3 ? 0.85 : 0.95;
      uwVegScatter.add(pick(vProtos[sp]), x, b - 0.02, z, rnd() * 6.2832, baseSc, tintVar(1.0, 1.0, 0.98), 0.85 + rnd() * 0.38, stiff, rnd());
    }
  };

  // A) Enrich ALL existing `reef.heads` (guarantees `shot=6`, close-up, and lagoon reefs burst with life!)
  for (let i = 0; i < reef.heads.length; i++) {
    const h = reef.heads[i];
    dressReefCluster(h.x, h.z, true);
    extraAnchors.push([h.x, h.top, h.z, h.r || 2.0, 0]);
  }

  // B) Biome-driven coastal boulder aprons, rocky shelves, & drop-off outcrops around the island
  const nBoulders = Math.round(140 * Math.min(f, 1.25));
  for (let i = 0; i < nBoulders; i++) {
    const ang = rnd() * 6.2832;
    const rad = 115 + rnd() * 145;
    const x = Math.cos(ang) * rad + (rnd() - 0.5) * 35;
    const z = Math.sin(ang) * rad + (rnd() - 0.5) * 35;
    if (!uwClearOfWrecks(x, z)) continue;
    const b = bedAt(x, z);
    if (b > -0.45 || b < -14.5) continue;
    // Stay clear of western surf beach shallow strip (shore.js domain)
    if (x < -112 && b > -1.8) continue;
    const sl = slopeAt(x, z, b);
    const rockyBias = patchN(x, z, 0.032) * 0.65 + Math.min(1, sl * 4.5) * 0.55;
    if (rockyBias < 0.44 && rnd() > 0.25) continue;
    // Cluster 2-5 boulders + rubble + sea moss + kelp on rocky shelves!
    const grp = 2 + ((rnd() * 4) | 0);
    for (let g = 0; g < grp; g++) {
      const gx = x + (rnd() - 0.5) * 5.5, gz = z + (rnd() - 0.5) * 5.5;
      const gb = bedAt(gx, gz);
      if (gb > -0.35 || gb < -15.5) continue;
      const st = g === 0 ? (sl > 0.14 ? 1 : 0) : (rnd() < 0.35 ? 3 : rnd() < 0.68 ? 0 : 1);
      const sc = (g === 0 ? 1.05 + rnd() * 1.45 : 0.55 + rnd() * 0.95);
      const sy = st === 1 ? (0.45 + rnd() * 0.35) : (0.58 + rnd() * 0.55);
      scatter.add(pick(bProtos[st]), gx, gb - 0.14 * sc, gz, rnd() * 6.2832, sc, tintVar(0.92, 0.95, 0.92), sy, 1, rnd());
      if (g === 0) {
        reef.blocks.push(gx, gb + 0.35 * sc, gz, sc * 0.95);
        extraAnchors.push([gx, gb, gz, sc, 1]);
      }
      // Sea moss & rockweed & red algae clinging right around every submerged boulder
      for (let m = 0; m < 2; m++) {
        const ma = rnd() * 6.2832, md = sc * (0.45 + rnd() * 0.7);
        const mx = gx + Math.cos(ma) * md, mz = gz + Math.sin(ma) * md, mb = bedAt(mx, mz);
        if (mb < -0.38 && mb > -14) {
          const sp = rnd() < 0.35 ? 5 : rnd() < 0.65 ? 3 : rnd() < 0.85 ? 1 : 2;
          uwVegScatter.add(pick(vProtos[sp]), mx, mb - 0.02, mz, rnd() * 6.2832, 0.72 + rnd() * 0.65, tintVar(1.0, 1.0, 0.98), 0.82 + rnd() * 0.38, sp === 1 ? 0.55 : 0.82, rnd());
        }
      }
    }
    // Add organic coral bommie on ~40% of sunlit boulder clusters
    if (b < -1.0 && b > -10.5 && rnd() < 0.42) dressReefCluster(x + (rnd() - 0.5) * 2.5, z + (rnd() - 0.5) * 2.5, false);
  }

  // C) Dense Heavy Underwater Vegetation Beds (Giant Kelp Forests + Seagrass Meadows + Rocky Seaweed Gardens)
  // 1) Giant Kelp Forests on deeper rocky shelves & reef edges (-2.4m to -12.5m)
  const nKelpGroves = Math.round(68 * Math.min(f, 1.25));
  for (let g = 0; g < nKelpGroves; g++) {
    let gx, gz;
    if (g < extraAnchors.length && rnd() < 0.55) {
      const a = extraAnchors[g];
      const ang = rnd() * 6.2832, d = 2.8 + rnd() * 6.5;
      gx = a[0] + Math.cos(ang) * d; gz = a[2] + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 128 + rnd() * 135;
      gx = Math.cos(ang) * rad; gz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(gx, gz)) continue;
    const gb = bedAt(gx, gz);
    if (gb > -2.1 || gb < -12.5) continue;
    // Plant a dense swaying kelp stand (5-11 tall kelp stalks + rockweed + sea lettuce understory)
    const stalks = 5 + ((rnd() * 6) | 0);
    for (let k = 0; k < stalks; k++) {
      const ka = rnd() * 6.2832, kd = Math.sqrt(rnd()) * 4.2;
      const kx = gx + Math.cos(ka) * kd, kz = gz + Math.sin(ka) * kd, kb = bedAt(kx, kz);
      if (kb > -1.9 || kb < -13) continue;
      const avail = Math.max(0.9, -kb - 0.35);
      const sc = Math.min(1.18, avail / 3.3) * (0.72 + rnd() * 0.48);
      uwVegScatter.add(pick(vProtos[0]), kx, kb - 0.04, kz, rnd() * 6.2832, sc, tintVar(0.96, 1.0, 0.94), 0.85 + rnd() * 0.35, 0.68 + rnd() * 0.22, rnd());
      // Understory: long ferns take the AG shelf look; rockweed / red / lettuce fill gaps.
      if (rnd() < 0.78) {
        const sp = rnd() < 0.48 ? 6 : rnd() < 0.7 ? 3 : rnd() < 0.88 ? 2 : 1;
        const maxH = Math.max(0.5, -kb - 0.3);
        const scU = sp === 6
          ? Math.min(1.08, maxH / 3.6) * (0.7 + rnd() * 0.45)
          : (0.75 + rnd() * 0.62);
        uwVegScatter.add(pick(vProtos[sp]), kx + (rnd() - 0.5) * 1.1, kb - 0.02, kz + (rnd() - 0.5) * 1.1, rnd() * 6.2832, scU, tintVar(1.0, 1.0, 0.98), 0.8 + rnd() * 0.4, sp === 6 ? 0.55 : sp === 1 ? 0.52 : 0.74, rnd());
      }
    }
  }

  // 1b) Long Abyssal Fern groves — AG-style dense frond stands on mid shelves & basin lips.
  // Seeded near outer-reef camera (shot 6 ~235,-4.5,20) so Places stills show the look.
  const fernAnchors = [
    [228, 12], [238, 18], [242, 28], [222, 8], [248, 6],
    [-48, -72], [8, -78], [62, -30], [-28, 88], [18, 70],
    [160, -40], [190, 40], [280, -160], [300, -180]
  ];
  const nFernGroves = Math.round(42 * Math.min(f, 1.25));
  for (let g = 0; g < nFernGroves; g++) {
    let gx, gz;
    if (g < fernAnchors.length) {
      const a = fernAnchors[g];
      gx = a[0] + (rnd() - 0.5) * 14;
      gz = a[1] + (rnd() - 0.5) * 14;
    } else if (g < extraAnchors.length + fernAnchors.length && rnd() < 0.5) {
      const a = extraAnchors[(g - fernAnchors.length) % Math.max(1, extraAnchors.length)];
      const ang = rnd() * 6.2832, d = 2.2 + rnd() * 7.5;
      gx = a[0] + Math.cos(ang) * d; gz = a[2] + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 120 + rnd() * 140;
      gx = Math.cos(ang) * rad; gz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(gx, gz)) continue;
    const gb = bedAt(gx, gz);
    if (gb > -1.5 || gb < -11.5) continue;
    if (gx < -112 && gb > -1.8) continue;
    const stalks = 9 + ((rnd() * 8) | 0);
    for (let k = 0; k < stalks; k++) {
      const ka = rnd() * 6.2832, kd = Math.sqrt(rnd()) * 3.8;
      const kx = gx + Math.cos(ka) * kd, kz = gz + Math.sin(ka) * kd, kb = bedAt(kx, kz);
      if (kb > -1.35 || kb < -12) continue;
      const avail = Math.max(0.9, -kb - 0.32);
      // Keep tips submerged: scale from available water column, but prefer fuller AG height.
      const sc = Math.min(1.35, avail / 3.2) * (0.85 + rnd() * 0.45);
      uwVegScatter.add(pick(vProtos[6]), kx, kb - 0.03, kz, rnd() * 6.2832, sc, tintVar(1.02, 1.05, 1.04), 0.92 + rnd() * 0.28, 0.48 + rnd() * 0.22, rnd());
      // Companion ground-cluster ferns at the feet (AG dense carpet without cloning AG types 5/7).
      if (rnd() < 0.72) {
        const sc2 = sc * (0.55 + rnd() * 0.4);
        uwVegScatter.add(pick(vProtos[6]), kx + (rnd() - 0.5) * 1.2, kb - 0.02, kz + (rnd() - 0.5) * 1.2, rnd() * 6.2832, sc2, tintVar(1.0, 1.02, 1.0), 0.85 + rnd() * 0.3, 0.48, rnd());
      }
    }
  }

  // 2) Lush Long Swaying Seagrass / Eelgrass Meadows across sandy & silty lagoon channels (-0.75m to -7.5m)
  const nMeadows = Math.round(92 * Math.min(f, 1.25));
  for (let m = 0; m < nMeadows; m++) {
    let mx, mz;
    if (m < reef.heads.length * 2 && reef.heads.length > 0) {
      const h = reef.heads[m % reef.heads.length];
      const ang = rnd() * 6.2832, d = 1.8 + rnd() * 7.8;
      mx = h.x + Math.cos(ang) * d; mz = h.z + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 110 + rnd() * 118;
      mx = Math.cos(ang) * rad; mz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(mx, mz)) continue;
    const mb = bedAt(mx, mz);
    if (mb > -0.7 || mb < -8.0 || (mx < -112 && mb > -1.8)) continue;
    const clumps = 6 + ((rnd() * 8) | 0);
    for (let c = 0; c < clumps; c++) {
      const ca = rnd() * 6.2832, cd = Math.sqrt(rnd()) * 4.8;
      const cx = mx + Math.cos(ca) * cd, cz = mz + Math.sin(ca) * cd, cb = bedAt(cx, cz);
      if (cb > -0.6 || cb < -8.5) continue;
      const avail = Math.max(0.42, -cb - 0.25);
      const sp = rnd() < 0.78 ? 4 : rnd() < 0.90 ? 1 : 5;
      const sc = Math.min(1.35, avail / 1.15) * (0.72 + rnd() * 0.55);
      uwVegScatter.add(pick(vProtos[sp]), cx, cb - 0.03, cz, rnd() * 6.2832, sc, tintVar(0.95, 1.02, 0.96), 0.82 + rnd() * 0.42, sp === 1 ? 0.5 : 0.62 + rnd() * 0.25, rnd());
    }
  }

  // D) Full heightfield floor cover. Existing reef / kelp / fern groves stay.
  // A jittered grid fills the rest of the submerged bed so a dive off the coral
  // garden is planted, with habitat weights that fade rather than hard-cut.
  const coverRnd = seeded(7721);
  const coverK = Math.min(((q.seagrass || 760) / 1720), 1.35);
  const step = coverK < 0.48 ? 12.4 : coverK < 0.92 ? 9.6 : 8.2;
  const extent = 528;
  const sat01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  for (let gz = -extent; gz <= extent; gz += step) {
    for (let gx = -extent; gx <= extent; gx += step) {
      const x = gx + (coverRnd() - 0.5) * step * 0.88;
      const z = gz + (coverRnd() - 0.5) * step * 0.88;
      if (Math.hypot(x, z) > 534) continue;
      if (!uwClearOfWrecks(x, z)) continue;
      const b = bedAt(x, z);
      if (b > -0.52 || b < -22.5) continue;
      if (x < -112 && b > -1.8) continue;
      const sl = slopeAt(x, z, b);
      if (sl > 0.74) continue;
      const sandMeadow = sat01((-b - 0.52) / 1.35) * sat01((8.4 + b) / 3.1) * sat01(0.58 - sl);
      const kelpShelf = sat01((-b - 1.7) / 2.1) * sat01((13.8 + b) / 4.1) * sat01(0.12 + sl * 1.5);
      const fernShelf = sat01((-b - 1.35) / 1.9) * sat01((15.0 + b) / 4.6);
      const deepTurf = sat01((-b - 7.6) / 4.2) * sat01((22.4 + b) / 6.2);
      const patch = patchN(x, z, 0.041);
      const density = sat01(0.32 + 0.58 * sandMeadow + 0.68 * fernShelf + 0.42 * kelpShelf + 0.30 * deepTurf) * (0.62 + 0.38 * patch);
      if (coverRnd() > density * Math.min(coverK + 0.22, 1.28)) continue;
      const nHere = 2 + ((coverRnd() * (2.2 + 3.4 * Math.max(sandMeadow, fernShelf))) | 0);
      for (let k = 0; k < nHere; k++) {
        const px = x + (coverRnd() - 0.5) * step * 0.72;
        const pz = z + (coverRnd() - 0.5) * step * 0.72;
        if (!uwClearOfWrecks(px, pz)) continue;
        const pb = bedAt(px, pz);
        if (pb > -0.5 || pb < -22.5) continue;
        const avail = Math.max(0.38, -pb - 0.28);
        let sp = 4;
        if (fernShelf > 0.22 && coverRnd() < 0.48 + 0.36 * fernShelf) sp = 6;
        else if (kelpShelf > 0.22 && coverRnd() < 0.42) sp = 0;
        else if (deepTurf > 0.3 && coverRnd() < 0.5) sp = coverRnd() < 0.62 ? 6 : 5;
        else if (sandMeadow > 0.25) sp = coverRnd() < 0.74 ? 4 : coverRnd() < 0.88 ? 1 : 5;
        else sp = coverRnd() < 0.4 ? 3 : coverRnd() < 0.7 ? 2 : 5;
        const sc = (sp === 0 || sp === 6)
          ? Math.min(sp === 6 ? 1.32 : 1.14, avail / (sp === 6 ? 3.2 : 3.5)) * (0.8 + coverRnd() * 0.42)
          : Math.min(1.32, avail / 1.08) * (0.72 + coverRnd() * 0.5);
        const stiff = sp === 0 ? 0.74 : sp === 6 ? 0.5 : sp === 4 ? 0.58 : 0.7;
        uwVegScatter.add(pick(vProtos[sp]), px, pb - 0.025, pz, coverRnd() * 6.2832, sc, tintVar(0.98, 1.02, 0.98), 0.86 + coverRnd() * 0.36, stiff, coverRnd());
        // Companion ferns at the feet so shelf stands read as groves, not isolated stalks.
        if (sp === 6 && coverRnd() < 0.62) {
          const fx = px + (coverRnd() - 0.5) * 1.35, fz = pz + (coverRnd() - 0.5) * 1.35;
          const fb = bedAt(fx, fz);
          if (fb < -0.55 && fb > -16 && uwClearOfWrecks(fx, fz)) {
            uwVegScatter.add(pick(vProtos[6]), fx, fb - 0.02, fz, coverRnd() * 6.2832, sc * (0.52 + coverRnd() * 0.38), tintVar(1.0, 1.02, 1.0), 0.84 + coverRnd() * 0.28, 0.48, coverRnd());
          }
        }
      }
      if (coverRnd() < 0.08 + 0.12 * kelpShelf) {
        const st = sl > 0.16 ? 1 : coverRnd() < 0.55 ? 0 : 3;
        const scB = 0.55 + coverRnd() * 0.95;
        scatter.add(pick(bProtos[st]), x, b - 0.1 * scB, z, coverRnd() * 6.2832, scB, tintVar(0.92, 0.94, 0.92), 0.62 + coverRnd() * 0.4, 1, coverRnd());
        if (coverRnd() < 0.35) extraAnchors.push([x, b, z, scB, 2]);
      }
      if (b < -1.05 && b > -11.5 && coverRnd() < 0.045 + 0.06 * fernShelf) {
        dressReefCluster(x + (coverRnd() - 0.5) * 2.2, z + (coverRnd() - 0.5) * 2.2, false);
      }
    }
  }

  return { anchors: extraAnchors };
}

// ---- Expanded Marine Life: Yellow Tang, Neon Anthias, plus Benthic Reef Crab, Sea Star, and Sea Urchin!
// Species indices appended via __wwAppendFishSpecies:
//   sp 12: Yellow Tang (vibrant lemon-gold disc tang schooling over coral)
//   sp 13: Reef Anthias (luminous coral-orange / magenta clouds hovering over coral heads)
//   sp 14: Reef Crab (benthic sideways scuttler on seabed & rocks)
//   sp 15: Reef Sea Star / Starfish (5-armed vermilion/cobalt benthic crawler clinging to rocks & sand)
//   sp 16: Purple Sea Urchin (spiny crevice grazer clustering around boulders & coral bases)
let UW_SP0 = -1;
function registerExtraMarineSpecies() {
  if (UW_SP0 >= 0) return UW_SP0;
  UW_SP0 = FISH_SPECIES.length;
  FISH_SPECIES.push(
    { name: 'yellow tang', skinId: 90, len: [0.14, 0.19], sb: 0.76, top: [0.28, 0.48, 0.95], bot: [0.27, 0.50, 0.95], wid: [0.055, 0.40, 0.75], ped: 0.042,
      tail: [0.22, 0.28, 0.15], dorsal: [0.22, 0.76, 0.095, 3], anal: [0.46, 0.76, 0.095, 3], pect: [0.28, -0.03, 0.19, 0.55], eye: [0.10, 0.05, 0.025, 0.08],
      fin: [[0.92, 0.78, 0.08], [0.98, 0.88, 0.18]],
      role: 2, cruise: 0.28, burst: 1.2, turn: 4.5, sep: 0.18, clear: 0.14, top_: 0.42, shy: 1.5, wander: 0.35, idle: 0.35, coh: 1.35, ali: 0.65, wag: 0.95, scull: 1.15, prey: 1, graze: 0.55 },
    { name: 'reef anthias', skinId: 91, len: [0.075, 0.11], sb: 0.72, top: [0.14, 0.40, 0.78], bot: [0.13, 0.44, 0.82], wid: [0.055, 0.36, 0.72], ped: 0.032,
      tail: [0.68, 0.38, 0.05], dorsal: [0.24, 0.70, 0.08, 3], anal: [0.48, 0.70, 0.07, 0], pect: [0.26, -0.03, 0.18, 0.55], eye: [0.08, 0.035, 0.026, 0.1],
      fin: [[0.94, 0.38, 0.18], [0.88, 0.24, 0.56]],
      role: 0, cruise: 0.24, burst: 1.1, turn: 6.5, sep: 0.09, clear: 0.12, top_: 0.38, shy: 1.4, wander: 0.55, idle: 0.25, coh: 1.45, ali: 0.6, wag: 1.1, scull: 1.1, prey: 1 },
    { name: 'reef crab', skinId: 92, len: [0.18, 0.28], benthic: 1, customMesh: 'crab',
      role: 3, cruise: 0.16, burst: 0.55, turn: 6.0, sep: 0.25, clear: 0, top_: 0.1, shy: 1.2, wander: 0.3, idle: 0.5, coh: 0.4, ali: 0, wag: 0.2, scull: 0.2, prey: 1 },
    { name: 'reef starfish', skinId: 93, len: [0.20, 0.32], benthic: 2, customMesh: 'starfish',
      role: 3, cruise: 0.015, burst: 0.03, turn: 1.5, sep: 0.25, clear: 0, top_: 0.1, shy: 0.1, wander: 0.1, idle: 1.0, coh: 0.2, ali: 0, wag: 0.02, scull: 0.02, prey: 0 },
    { name: 'sea urchin', skinId: 94, len: [0.14, 0.22], benthic: 3, customMesh: 'urchin',
      role: 3, cruise: 0.008, burst: 0.015, turn: 1.0, sep: 0.18, clear: 0, top_: 0.1, shy: 0.05, wander: 0.05, idle: 1.0, coh: 0.2, ali: 0, wag: 0.01, scull: 0.01, prey: 0 }
  );
  return UW_SP0;
}

// Procedural 3-LOD benthic invertebrate meshes (scaled to unit length = 1m, rendered via fish pipeline!)
function makeBenthicMesh(kind, lod) {
  const m = new Mesh();
  const addEllip = (cx, cy, cz, rx, ry, rz, segU, segV, col, vKind, uvx) => {
    const rows = [];
    for (let j = 0; j <= segV; j++) {
      const v = j / segV, th = v * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      const row = [];
      for (let i = 0; i <= segU; i++) {
        const u = i / segU, ph = u * 6.2832, cp = Math.cos(ph), sp = Math.sin(ph);
        const nx = st * cp, ny = ct, nz = st * sp;
        row.push(m.v(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, col[0], col[1], col[2], 0, vKind, uvx, ny));
      }
      rows.push(row);
    }
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        m.tri(rows[j][i], rows[j + 1][i], rows[j][i + 1]);
        m.tri(rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]);
      }
    }
  };
  const addLimb = (pts, r0, r1, sides, col, sw) => {
    tube(m, pts, sides, false, (u) => [r0 + (r1 - r0) * u, col[0], col[1], col[2], sw * u, 5, 0.5, u]);
  };

  if (kind === 'crab') {
    const sU = lod === 0 ? 10 : 6, sV = lod === 0 ? 6 : 4;
    // Broad sculpted crimson-rust carapace
    addEllip(0, 0.14, 0, 0.30, 0.13, 0.38, sU, sV, [0.76, 0.24, 0.14], 5, 0.45);
    // Two eyestalks & dark eyes
    for (let sgi = 0; sgi < 2; sgi++) {
      const sg = sgi ? 1 : -1;
      addEllip(0.24, 0.23, sg * 0.11, 0.036, 0.036, 0.036, 5, 4, [0.05, 0.05, 0.05], 7, 0);
      // Raised front pincers
      addLimb([[0.18, 0.11, sg * 0.18], [0.36, 0.16, sg * 0.32], [0.46, 0.20, sg * 0.20]], 0.055, 0.032, lod ? 4 : 5, [0.84, 0.32, 0.16], 0.12);
      // 4 splayed walking legs per side
      const nLegs = lod === 2 ? 2 : 4;
      for (let l = 0; l < nLegs; l++) {
        const lx = 0.08 - l * 0.10;
        const spread = 0.30 + l * 0.04;
        addLimb([[lx, 0.11, sg * 0.24], [lx - 0.04, 0.18, sg * (spread + 0.18)], [lx - 0.08, 0.01, sg * (spread + 0.34)]], 0.028, 0.012, lod ? 3 : 4, [0.68, 0.22, 0.12], 0.25);
      }
    }
  } else if (kind === 'starfish') {
    // 5-armed tapered textured reef starfish
    const sides = lod === 0 ? 6 : 4;
    addEllip(0, 0.055, 0, 0.18, 0.065, 0.18, lod ? 6 : 10, 4, [0.90, 0.34, 0.14], 5, 0.35);
    for (let arm = 0; arm < 5; arm++) {
      const a = (arm / 5) * 6.2832;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [
        [ca * 0.08, 0.055, sa * 0.08],
        [ca * 0.26, 0.045, sa * 0.26],
        [ca * 0.44, 0.032, sa * 0.44],
        [ca * 0.56, 0.022, sa * 0.56],
      ];
      addLimb(pts, 0.095, 0.018, sides, [0.90, 0.34, 0.14], 0.01);
    }
  } else {
    // Spiny purple-obsidian sea urchin
    addEllip(0, 0.16, 0, 0.22, 0.16, 0.22, lod ? 6 : 10, lod ? 4 : 6, [0.16, 0.08, 0.26], 5, 0.5);
    const nSp = lod === 0 ? 28 : lod === 1 ? 16 : 9;
    const sides = 3;
    for (let k = 0; k < nSp; k++) {
      const y = 0.08 + (k / nSp) * 0.90;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = k * 2.39996;
      const dx = Math.cos(a) * r, dy = y, dz = Math.sin(a) * r;
      addLimb([[dx * 0.16, 0.14 + dy * 0.13, dz * 0.16], [dx * 0.48, 0.14 + dy * 0.44, dz * 0.48]], 0.018, 0.003, sides, [0.12, 0.06, 0.22], 0.04);
    }
  }
  return m;
}

// Called at the end of FishLife constructor to enrich marine life (yellow tangs, anthias, more turtles & rays, crabs, starfish, urchins)
function spawnExtraMarineLife(ctx, world, reef, q) {
  const sp0 = registerExtraMarineSpecies();
  const { S, school, tour, heads, rnd, f } = ctx;
  const bedAt = (x, z) => fieldSample(world, x, z);
  const clampSchool = Math.min(f, 1.25);

  // 1) Vibrant Yellow Tang foraging trios & schools around reef heads
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    if (rnd() < 0.65) {
      school(sp0, Math.max(3, Math.round((4 + rnd() * 5) * clampSchool)), [h.x, Math.min(h.top + 0.55, -0.45), h.z], 1.4, tour(h, 22, 4, 0.7, 0.55), 5);
    }
    // 2) Luminous Reef Anthias clouds hovering over coral heads
    if (rnd() < 0.72) {
      school(sp0 + 1, Math.max(5, Math.round((8 + rnd() * 10) * clampSchool)), [h.x + (rnd() - 0.5) * 1.4, Math.min(h.top + 0.72, -0.45), h.z + (rnd() - 0.5) * 1.4], 1.25, null, 0);
    }
  }

  // 3) Extra Green Sea Turtles (sp 8) & Spotted Eagle Rays (sp 9) gliding gracefully over lagoon & drop-offs
  if (heads.length > 2) {
    for (let t = 0; t < 2; t++) {
      const h = heads[(t * 3 + 1) % heads.length];
      const rt = tour(h, 34, 5, 1.0, 0.9);
      if (rt.length > 2) school(8, 1, [h.x, Math.min(h.top + 1.05, -0.9), h.z], 1.2, rt, 6);
    }
    for (let r = 0; r < 2; r++) {
      const h = heads[(r * 4 + 2) % heads.length];
      const rt = tour(h, 42, 6, 1.1, 1.1);
      if (rt.length > 2) school(9, 2, [h.x, Math.min(h.top + 1.2, -1.0), h.z], 2.2, rt, 2);
    }
  }

  // 4) Benthic fauna around reef heads & lagoon shallows: Crabs (sp0+2), Starfish (sp0+3), Urchins (sp0+4)
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    // Reef crabs scuttling near reef margins
    if (rnd() < 0.78) {
      const a = rnd() * 6.2832, d = 1.0 + rnd() * 2.4;
      const cx = h.x + Math.cos(a) * d, cz = h.z + Math.sin(a) * d, cb = bedAt(cx, cz);
      if (cb < -0.5 && cb > -10) school(sp0 + 2, 2 + ((rnd() * 3) | 0), [cx, cb + 0.02, cz], 1.8, null, 0);
    }
    // Starfish clinging on sandy reef beds & rock margins
    if (rnd() < 0.88) {
      const a = rnd() * 6.2832, d = 0.75 + rnd() * 2.5;
      const sx = h.x + Math.cos(a) * d, sz = h.z + Math.sin(a) * d, sb = bedAt(sx, sz);
      if (sb < -0.45 && sb > -11) school(sp0 + 3, 2 + ((rnd() * 4) | 0), [sx, sb + 0.01, sz], 2.2, null, 0);
    }
    // Sea urchins tucked in coral & boulder crevices
    if (rnd() < 0.82) {
      const a = rnd() * 6.2832, d = 0.45 + rnd() * 1.9;
      const ux = h.x + Math.cos(a) * d, uz = h.z + Math.sin(a) * d, ub = bedAt(ux, uz);
      if (ub < -0.5 && ub > -12) school(sp0 + 4, 3 + ((rnd() * 5) | 0), [ux, ub + 0.01, uz], 1.4, null, 0);
    }
  }
}
