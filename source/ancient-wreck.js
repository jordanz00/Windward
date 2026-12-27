// Deferred: one huge wooden wreck on the deep basin floor. Off the critical pack.
// Shelf hulls in fish.js (x 232 and x 240) are a different, smaller habitat.
// Direct-eval'd before plantReef so Mesh, tube, LEAF and fieldSample are in scope.
(function (g) {
  const WOOD = 9;
  const WX = 336, WZ = -150;
  // Must match the centre drop of ancientHollow in coastHeight.
  const HOLLOW = 0.55;
  // Bow toward the west. The heeled port side is the northern lip, toward the island.
  const YAW = Math.PI + 0.18;
  const HEEL = 1.2;

  function woodTube(m, pts, r0, r1, sides, col) {
    tube(m, pts, sides, false, (u) => [r0 + (r1 - r0) * u, col[0], col[1], col[2], 0, WOOD, u * 3, 0.4]);
  }

  const GOLD = 3;

  function basis(n) {
    const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let tx = a[1] * n[2] - a[2] * n[1], ty = a[2] * n[0] - a[0] * n[2], tz = a[0] * n[1] - a[1] * n[0];
    const l = Math.hypot(tx, ty, tz) || 1;
    tx /= l; ty /= l; tz /= l;
    return [[tx, ty, tz], [n[1] * tz - n[2] * ty, n[2] * tx - n[0] * tz, n[0] * ty - n[1] * tx]];
  }

  // A low lumpy cushion of moss or crust standing on p along n. 13 vertices.
  function moss(m, p, n, r, h, a, b, o) {
    o = o || {};
    const kind = o.kind == null ? ROCK : o.kind;
    const bs = basis(n);
    const t = bs[0], bb = bs[1];
    const g = ihash(a * 13 + 5, b * 7 + 1);
    const base = o.col || (g < 0.35 ? [0.06, 0.2, 0.05] : g < 0.7 ? [0.12, 0.27, 0.07] : [0.2, 0.32, 0.1]);
    const rot = ihash(a * 3 + 9, b * 11 + 2) * 6.28;
    const vf = o.v || ((x, y, z, nx, ny, nz, c) => m.v(x, y, z, nx, ny, nz, c[0], c[1], c[2], 0, kind, 0, 0));
    const apex = vf(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h, n[0], n[1], n[2], [base[0] * 1.25, base[1] * 1.2, base[2] * 1.1]);
    const ring = (rr, hh, sh) => {
      const ids = [];
      for (let k = 0; k < 6; k++) {
        const ang = rot + k / 6 * 6.2832 + (ihash(a + k * 3, b + 1) - 0.5) * 0.4;
        const rad = rr * (0.75 + 0.5 * ihash(a * 5 + k, b + 3));
        const c = Math.cos(ang), s = Math.sin(ang);
        const ox = t[0] * c + bb[0] * s, oy = t[1] * c + bb[1] * s, oz = t[2] * c + bb[2] * s;
        const nx = n[0] * 0.55 + ox * 0.8, ny = n[1] * 0.55 + oy * 0.8, nz = n[2] * 0.55 + oz * 0.8;
        const nl = Math.hypot(nx, ny, nz) || 1;
        ids.push(vf(p[0] + ox * rad + n[0] * hh, p[1] + oy * rad + n[1] * hh, p[2] + oz * rad + n[2] * hh, nx / nl, ny / nl, nz / nl, [base[0] * sh, base[1] * sh, base[2] * sh]));
      }
      return ids;
    };
    const r1 = ring(r * 0.62, h * 0.78, 1.1), r2 = ring(r, h * 0.1, 0.8);
    for (let k = 0; k < 6; k++) {
      const k2 = (k + 1) % 6;
      m.tri(apex, r1[k], r1[k2]);
      m.tri(r1[k], r2[k], r1[k2]); m.tri(r1[k2], r2[k], r2[k2]);
    }
  }

  function addMossPads(m, grid, padPts, rings, sides, section, missing, xf, L, depth) {
    let y0 = 1e9;
    for (let i = 1; i < m.pos.length; i += 3) if (m.pos[i] < y0) y0 = m.pos[i];
    const P = m.pos;
    let n = 0;
    for (let i = 1; i < rings - 1 && n < 190; i++) {
      const u = (i + 0.5) / rings;
      for (let k = 0; k < sides && n < 190; k++) {
        const ang = Math.PI * ((k + 0.5) / sides);
        if (ihash(i * 5 + 3, k * 7 + 1) > 0.42 || missing(i, k, u, ang)) continue;
        const a = grid[i][k] * 3, b = grid[i + 1][k] * 3, c = grid[i][k + 1] * 3, d = grid[i + 1][k + 1] * 3;
        const cx = (P[a] + P[b] + P[c] + P[d]) / 4, cy = (P[a + 1] + P[b + 1] + P[c + 1] + P[d + 1]) / 4, cz = (P[a + 2] + P[b + 2] + P[c + 2] + P[d + 2]) / 4;
        if (cy - y0 < 3.3) continue;
        let nx = (P[b + 1] - P[a + 1]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c + 1] - P[a + 1]);
        let ny = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]);
        let nz = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const ctr = xf((u - 0.46) * L, depth * 0.5, 0);
        if (nx * (cx - ctr[0]) + ny * (cy - ctr[1]) + nz * (cz - ctr[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const inner = ihash(i * 9 + 2, k * 3 + 8) < 0.42;
        const sg = inner ? -1 : 1, off = inner ? -0.12 : 0.03;
        const r = 0.34 + ihash(i + 60, k) * 0.55;
        moss(m, [cx + nx * off, cy + ny * off, cz + nz * off], [nx * sg, ny * sg, nz * sg], r, 0.12 + ihash(i, k + 70) * 0.2, i, k);
        n++;
      }
    }
    for (let j = 0; j < padPts.length; j++) {
      const p = padPts[j];
      if (p[1] - y0 < 3.3) continue;
      moss(m, [p[0], p[1] + 0.07, p[2]], [0, 1, 0], 0.26 + ihash(j, 3) * 0.3, 0.1 + ihash(j, 4) * 0.12, j, 77);
    }
  }

  // Rock with a moss felt on its top and a green film below, so a boulder reads as grown over.
  function mossRock(seed, lod) {
    const m = makeRock(seed, lod);
    const nv = m.pos.length / 3;
    for (let i = 0; i < nv; i++) {
      const ny = m.nrm[i * 3 + 1], px = m.pos[i * 3], py = m.pos[i * 3 + 1], pz = m.pos[i * 3 + 2];
      const nz = vnoise(px * 3.1 + seed, pz * 3.1 + py * 2.3);
      const w = Math.min(0.92, Math.max(0, (ny + 0.2) * 1.2) * (0.3 + 0.95 * nz));
      const g = [0.06 + 0.06 * nz, 0.17 + 0.12 * nz, 0.045 + 0.03 * nz];
      for (let c = 0; c < 3; c++) m.col[i * 3 + c] = m.col[i * 3 + c] * (1 - w) + g[c] * w;
    }
    return m;
  }

  function makeChest(lod) {
    const m = new Mesh();
    const L = 1.0, W = 0.62, H = 0.46, hx = L / 2, hz = W / 2;
    const OPEN = 0.3, cO = Math.cos(OPEN), sO = Math.sin(OPEN);
    const ROLL = 0.12, PITCH = -0.07, cR = Math.cos(ROLL), sR = Math.sin(ROLL), cP = Math.cos(PITCH), sP = Math.sin(PITCH);
    let lid = false;
    const V = (p, n, c, kind, u, v) => {
      let x = p[0], y = p[1], z = p[2], nx = n[0], ny = n[1], nz = n[2], t;
      if (lid) {
        const dy = y - H, dz = z + hz;
        y = H + dy * cO + dz * sO; z = -hz + (-dy * sO + dz * cO);
        t = ny * cO + nz * sO; nz = -ny * sO + nz * cO; ny = t;
      }
      t = x * cR - y * sR; y = x * sR + y * cR; x = t;
      t = nx * cR - ny * sR; ny = nx * sR + ny * cR; nx = t;
      t = y * cP - z * sP; z = y * sP + z * cP; y = t;
      t = ny * cP - nz * sP; nz = ny * sP + nz * cP; ny = t;
      return m.v(x, y, z, nx, ny, nz, c[0], c[1], c[2], 0, kind, u || 0, v || 0);
    };
    const quad = (a, b, c, d, n, col, kind, u) => {
      const i0 = V(a, n, col, kind, u, 0), i1 = V(b, n, col, kind, (u || 0) + 0.3, 0), i2 = V(c, n, col, kind, (u || 0) + 0.3, 1), i3 = V(d, n, col, kind, u, 1);
      m.tri(i0, i1, i2); m.tri(i0, i2, i3);
    };
    const slab = (cx, cy, cz, sx, sy, sz, col, kind, u) => {
      const x0 = cx - sx, x1 = cx + sx, y0 = cy - sy, y1 = cy + sy, z0 = cz - sz, z1 = cz + sz;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, kind, u);
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, kind, u);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, kind, u);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, kind, u);
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, kind, u);
    };
    const plank = (j, f) => {
      const g = 0.62 + 0.55 * ihash(j * 7 + f, 3), mo = ihash(j + f * 5, 9) > 0.55 ? 1 : 0;
      return mo ? [0.07 * g, 0.16 * g, 0.05 * g] : [0.2 * g, 0.12 * g, 0.065 * g];
    };
    const IRON = (j) => { const g = 0.7 + 0.6 * ihash(j, 17); return [0.1 * g, 0.075 * g, 0.06 * g]; };
    const goldC = (j, k) => { const g = 0.85 + 0.6 * ihash(j, k); return [1.25 * g, 0.55 * g, 0.05 * g]; };

    // Body: planked walls, open top, rotted lining inside.
    const nP = 5;
    for (let j = 0; j < nP; j++) {
      const xa = -hx + L * j / nP, xb = -hx + L * (j + 1) / nP;
      quad([xa, 0, hz], [xb, 0, hz], [xb, H, hz], [xa, H, hz], [0, 0, 1], plank(j, 1), WOOD, j * 0.7);
      quad([xb, 0, -hz], [xa, 0, -hz], [xa, H, -hz], [xb, H, -hz], [0, 0, -1], plank(j, 2), WOOD, j * 0.7 + 3);
    }
    for (let j = 0; j < 3; j++) {
      const za = -hz + W * j / 3, zb = -hz + W * (j + 1) / 3;
      quad([hx, 0, za], [hx, 0, zb], [hx, H, zb], [hx, H, za], [1, 0, 0], plank(j, 3), WOOD, j * 0.5);
      quad([-hx, 0, zb], [-hx, 0, za], [-hx, H, za], [-hx, H, zb], [-1, 0, 0], plank(j, 4), WOOD, j * 0.5 + 2);
    }
    const lin = [0.2, 0.06, 0.055];
    quad([-hx + 0.04, 0.05, -hz + 0.04], [hx - 0.04, 0.05, -hz + 0.04], [hx - 0.04, H, -hz + 0.04], [-hx + 0.04, H, -hz + 0.04], [0, 0, 1], lin, SOLID, 0);
    quad([hx - 0.04, 0.05, hz - 0.04], [-hx + 0.04, 0.05, hz - 0.04], [-hx + 0.04, H, hz - 0.04], [hx - 0.04, H, hz - 0.04], [0, 0, -1], lin, SOLID, 0);
    quad([hx - 0.04, 0.05, -hz + 0.04], [hx - 0.04, 0.05, hz - 0.04], [hx - 0.04, H, hz - 0.04], [hx - 0.04, H, -hz + 0.04], [-1, 0, 0], lin, SOLID, 0);
    quad([-hx + 0.04, 0.05, hz - 0.04], [-hx + 0.04, 0.05, -hz + 0.04], [-hx + 0.04, H, -hz + 0.04], [-hx + 0.04, H, hz - 0.04], [1, 0, 0], lin, SOLID, 0);
    const rimC = [0.13, 0.085, 0.05];
    quad([-hx, H, hz], [hx, H, hz], [hx, H, hz - 0.045], [-hx, H, hz - 0.045], [0, 1, 0], rimC, WOOD, 1);
    quad([hx, H, -hz], [-hx, H, -hz], [-hx, H, -hz + 0.045], [hx, H, -hz + 0.045], [0, 1, 0], rimC, WOOD, 2);
    quad([hx, H, hz], [hx, H, -hz], [hx - 0.045, H, -hz], [hx - 0.045, H, hz], [0, 1, 0], rimC, WOOD, 3);
    quad([-hx, H, -hz], [-hx, H, hz], [-hx + 0.045, H, hz], [-hx + 0.045, H, -hz], [0, 1, 0], rimC, WOOD, 4);

    // Iron bands round the body, corner posts, lock plate.
    for (let bi = 0; bi < 2; bi++) {
      const bx = bi ? 0.3 : -0.3;
      slab(bx, H * 0.5, 0, 0.035, H * 0.5 + 0.004, hz + 0.014, IRON(bx > 0 ? 1 : 2), SOLID, 0);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) slab(sx * (hx - 0.012), H * 0.5, sz * (hz - 0.012), 0.03, H * 0.5 + 0.006, 0.03, IRON(sx * 3 + sz), SOLID, 0);
    slab(0, H - 0.07, hz + 0.014, 0.075, 0.095, 0.014, [0.62, 0.46, 0.15], CORAL, GOLD);
    slab(0, H - 0.1, hz + 0.03, 0.012, 0.03, 0.006, [0.03, 0.025, 0.02], SOLID, 0);

    // Gold heap in the box, lumpy so the coins catch light at different angles.
    const heap = icosphere(lod ? 1 : 2, 1, [1, 1, 1]);
    const hn = heap.pos.length / 3, hid = [];
    for (let i = 0; i < hn; i++) {
      let x = heap.pos[i * 3], y = heap.pos[i * 3 + 1], z = heap.pos[i * 3 + 2];
      const nx = x / 0.4, ny = y / 0.13, nz = z / 0.22, nl = Math.hypot(nx, ny, nz) || 1;
      x *= 0.4; y *= 0.13; z *= 0.22;
      const lump = (vnoise(x * 11 + 3, z * 11) - 0.5) * 0.07;
      const c = goldC(i, 4);
      hid.push(V([x, H - 0.06 + y + (y > 0 ? lump : 0), z], [nx / nl, ny / nl, nz / nl], c, CORAL, GOLD, 0));
    }
    for (let i = 0; i < heap.idx.length; i += 3) m.tri(hid[heap.idx[i]], hid[heap.idx[i + 1]], hid[heap.idx[i + 2]]);

    // Coins: flat discs, each tilted its own way so some always flash.
    const coin = (cx, cy, cz, r, tx, tz, j) => {
      const c = goldC(j, 8);
      const n = [Math.sin(tx), Math.cos(tx) * Math.cos(tz), Math.sin(tz)];
      const nl = Math.hypot(n[0], n[1], n[2]);
      n[0] /= nl; n[1] /= nl; n[2] /= nl;
      const bs = basis(n), ctr = V([cx, cy, cz], n, [c[0] * 1.15, c[1] * 1.15, c[2] * 1.1], CORAL, GOLD, 0);
      const ids = [];
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * 6.2832, cc = Math.cos(a) * r, ss = Math.sin(a) * r;
        ids.push(V([cx + bs[0][0] * cc + bs[1][0] * ss, cy + bs[0][1] * cc + bs[1][1] * ss, cz + bs[0][2] * cc + bs[1][2] * ss], n, c, CORAL, GOLD, 0));
      }
      for (let k = 0; k < 7; k++) m.tri(ctr, ids[k], ids[(k + 1) % 7]);
    };
    if (!lod) {
      for (let j = 0; j < 64; j++) {
        const x = (ihash(j, 31) - 0.5) * 0.74, z = (ihash(j, 32) - 0.5) * 0.36;
        const dd = Math.max(0, 1 - (x * x) / 0.16 - (z * z) / 0.05);
        coin(x, H - 0.05 + 0.12 * Math.sqrt(dd) + 0.012, z, 0.04 + ihash(j, 33) * 0.018, (ihash(j, 34) - 0.5) * 1.2, (ihash(j, 35) - 0.5) * 1.2, j);
      }
      for (let j = 0; j < 22; j++) {
        const x = (ihash(j, 36) - 0.5) * 1.1, z = hz + 0.04 + ihash(j, 37) * 0.42;
        coin(x, 0.14 + (ihash(j, 38) - 0.5) * 0.04, z, 0.042 + ihash(j, 39) * 0.016, (ihash(j, 40) - 0.5) * 0.9, (ihash(j, 41) - 0.5) * 0.9 + 0.2, j + 90);
      }
      // A few ingots and cut stones in the pile.
      slab(0.22, H - 0.01, 0.02, 0.09, 0.025, 0.04, [0.9, 0.66, 0.13], CORAL, GOLD);
      slab(-0.12, H + 0.04, -0.06, 0.08, 0.022, 0.035, [0.82, 0.6, 0.12], CORAL, GOLD);
      const gem = (cx, cy, cz, r, c) => {
        const pts = [[r, 0, 0], [-r, 0, 0], [0, r * 1.1, 0], [0, -r * 0.5, 0], [0, 0, r], [0, 0, -r]];
        const id = pts.map((q) => { const nl = Math.hypot(q[0], q[1], q[2]) || 1; return V([cx + q[0], cy + q[1], cz + q[2]], [q[0] / nl, q[1] / nl, q[2] / nl], c, CORAL, GOLD, 0); });
        for (const f of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 4, 3], [4, 1, 3], [1, 5, 3], [5, 0, 3]]) m.tri(id[f[0]], id[f[1]], id[f[2]]);
      };
      gem(-0.2, H + 0.05, 0.04, 0.032, [0.85, 0.1, 0.12]);
      gem(0.05, H + 0.07, -0.02, 0.028, [0.1, 0.35, 0.85]);
      gem(0.3, H + 0.04, 0.07, 0.026, [0.1, 0.75, 0.35]);
    }

    // Lid: a vault, hinged on the back edge and sprung open.
    lid = true;
    const A = 7, ry = 0.84;
    const archPt = (a, rr) => [-Math.cos(a) * rr, H + Math.sin(a) * rr * ry];
    const archN = (a) => { const ny = Math.sin(a) / ry, nz = -Math.cos(a), l = Math.hypot(ny, nz); return [0, ny / l, nz / l]; };
    const strip = (xa, xb, rr, col, kind, u, flip) => {
      for (let i = 0; i < A; i++) {
        const a0 = i / A * Math.PI, a1 = (i + 1) / A * Math.PI;
        const p0 = archPt(a0, rr), p1 = archPt(a1, rr), n0 = archN(a0), n1 = archN(a1), s = flip ? -1 : 1;
        const c0 = [col[0] * (0.85 + 0.3 * ihash(i, 50 + u)), col[1] * (0.85 + 0.3 * ihash(i, 50 + u)), col[2] * (0.85 + 0.3 * ihash(i, 50 + u))];
        const v0 = V([xa, p0[1], p0[0]], [0, n0[1] * s, n0[2] * s], c0, kind, u, 0), v1 = V([xb, p0[1], p0[0]], [0, n0[1] * s, n0[2] * s], c0, kind, u + 0.3, 0);
        const v2 = V([xb, p1[1], p1[0]], [0, n1[1] * s, n1[2] * s], c0, kind, u + 0.3, 1), v3 = V([xa, p1[1], p1[0]], [0, n1[1] * s, n1[2] * s], c0, kind, u, 1);
        m.tri(v0, v1, v2); m.tri(v0, v2, v3);
      }
    };
    const nL = 4;
    for (let j = 0; j < nL; j++) {
      const xa = -hx + L * j / nL, xb = -hx + L * (j + 1) / nL;
      const mo = ihash(j, 61) > 0.5;
      strip(xa, xb, hz, mo ? [0.08, 0.18, 0.06] : [0.19, 0.115, 0.06], WOOD, j * 0.9, false);
      if (!lod) strip(xa, xb, hz - 0.035, lin, SOLID, 0, true);
    }
    for (const sx of [-1, 1]) {
      const x = sx * hx;
      const c0 = V([x, H, 0], [sx, 0, 0], [0.15, 0.1, 0.06], WOOD, 0, 0);
      const ids = [];
      for (let i = 0; i <= A; i++) { const pp = archPt(i / A * Math.PI, hz); ids.push(V([x, pp[1], pp[0]], [sx, 0, 0], [0.14, 0.09, 0.055], WOOD, 0.4, 1)); }
      for (let i = 0; i < A; i++) m.tri(c0, ids[i], ids[i + 1]);
    }
    if (!lod) {
      for (const bx of [-0.3, 0.3]) strip(bx - 0.035, bx + 0.035, hz + 0.014, IRON(bx > 0 ? 5 : 6), SOLID, 0, false);
      slab(0, H + 0.015, hz + 0.01, 0.06, 0.03, 0.012, [0.6, 0.45, 0.15], CORAL, GOLD);
    }
    lid = false;

    // 100 years of growth: moss on the lid and the back corner, pale crust, hanging weed.
    if (!lod) {
      const mossAt = (x, y, z, nx, ny, nz, r, h, j, onLid, o) => {
        const tmp = new Mesh();
        moss(tmp, [x, y, z], [nx, ny, nz], r, h, j, 5, o);
        const ids = [];
        lid = !!onLid;
        for (let i = 0; i < tmp.pos.length / 3; i++) {
          ids.push(V([tmp.pos[i * 3], tmp.pos[i * 3 + 1], tmp.pos[i * 3 + 2]], [tmp.nrm[i * 3], tmp.nrm[i * 3 + 1], tmp.nrm[i * 3 + 2]], [tmp.col[i * 3], tmp.col[i * 3 + 1], tmp.col[i * 3 + 2]], tmp.kind[i], 0, 0));
        }
        lid = false;
        for (let i = 0; i < tmp.idx.length; i += 3) m.tri(ids[tmp.idx[i]], ids[tmp.idx[i + 1]], ids[tmp.idx[i + 2]]);
      };
      for (let j = 0; j < 9; j++) {
        const a = 0.3 + ihash(j, 70) * 2.5, x = (ihash(j, 71) - 0.5) * 0.86;
        const rr = hz + 0.01;
        const pp = archPt(a, rr), nn = archN(a);
        mossAt(x, pp[1], pp[0], nn[1] * 0, nn[1], nn[2], 0.08 + ihash(j, 72) * 0.1, 0.035 + ihash(j, 73) * 0.03, j + 3, true);
      }
      for (let j = 0; j < 6; j++) mossAt((ihash(j, 74) - 0.5) * 0.9, 0.12 + ihash(j, 75) * 0.3, -hz - 0.005, 0, 0, -1, 0.07 + ihash(j, 76) * 0.08, 0.03, j + 30, false);
      for (let j = 0; j < 10; j++) mossAt((ihash(j, 77) - 0.5) * 0.95, 0.03 + ihash(j, 78) * 0.1, hz + 0.005, 0, 0, 1, 0.04 + ihash(j, 79) * 0.04, 0.022, j + 50, false, { kind: SOLID, col: [0.6, 0.58, 0.5] });
      for (let j = 0; j < 7; j++) {
        const x0 = (ihash(j, 80) - 0.5) * 0.9, a = 0.5 + ihash(j, 81) * 1.9;
        const pp = archPt(a, hz + 0.01);
        const base = [x0, pp[1], pp[0]];
        const h = 0.18 + ihash(j, 82) * 0.3, w = 0.025 + ihash(j, 83) * 0.02;
        const gc = ihash(j, 84) > 0.5 ? [0.08, 0.26, 0.09] : [0.15, 0.3, 0.1];
        lid = true;
        const l = V([base[0] - w, base[1], base[2]], [0, 1, 0], gc, LEAF, -1, 0), r = V([base[0] + w, base[1], base[2]], [0, 1, 0], gc, LEAF, 1, 0);
        const tip = V([base[0] + (ihash(j, 85) - 0.5) * 0.1, base[1] + h * 0.6, base[2] + h], [0, 1, 0], [gc[0] * 1.2, gc[1] * 1.15, gc[2]], LEAF, 0, 1);
        lid = false;
        m.tri(l, tip, r);
      }
    }

    // Silt against the back and one end, and a drift under the spilled coins.
    const silt = (cx, cy, cz, sx, sy, sz, j) => {
      const s = icosphere(lod ? 1 : 2, 1, [1, 1, 1]);
      const n = s.pos.length / 3, ids = [];
      for (let i = 0; i < n; i++) {
        const x = s.pos[i * 3] * sx, y = s.pos[i * 3 + 1] * sy, z = s.pos[i * 3 + 2] * sz;
        const lump = (vnoise(x * 5 + j, z * 5) - 0.5) * 0.05;
        const g = 0.85 + 0.3 * ihash(i, j);
        ids.push(V([cx + x, cy + y + (y > 0 ? lump : 0), cz + z], [s.nrm[i * 3] / sx * 0.5 + 0.001, s.nrm[i * 3 + 1], s.nrm[i * 3 + 2] / sz * 0.5 + 0.001], [0.3 * g, 0.275 * g, 0.18 * g], SOLID, 0, 0));
      }
      for (let i = 0; i < s.idx.length; i += 3) m.tri(ids[s.idx[i]], ids[s.idx[i + 1]], ids[s.idx[i + 2]]);
    };
    silt(0.18, 0.1, -0.3, 0.7, 0.3, 0.42, 3);
    silt(-0.52, 0.06, 0.05, 0.3, 0.22, 0.4, 8);
    if (!lod) silt(0.02, 0.0, 0.5, 0.55, 0.15, 0.3, 12);

    m.radius = 1.3;
    return m;
  }

  // Iron anchor, shank, flukes, stock and ring, laid on its side. Rust and a little moss.
  function makeAnchor(lod) {
    const m = new Mesh();
    const iron = (t, ang, len) => { const g = 0.7 + 0.5 * ihash((len * 9) | 0, (ang * 4) | 0); const rust = ihash((len * 5) | 0, 3) > 0.55; return rust ? [0.3 * g, 0.14 * g, 0.06 * g] : [0.09 * g, 0.075 * g, 0.065 * g]; };
    const bar = (pts, r0, r1, sides) => tube(m, pts, sides, false, (t, ang, len) => { const c = iron(t, ang, len); return [r0 + (r1 - r0) * t, c[0], c[1], c[2], 0, SOLID, 0, 0]; });
    const sd = lod ? 5 : 7;
    bar([[0, 0.1, 0], [0, 1.2, 0], [0, 2.5, 0]], 0.075, 0.055, sd);
    bar([[-0.8, 2.15, 0.04], [0, 2.15, 0], [0.8, 2.15, -0.04]], 0.04, 0.04, sd);
    const arm = (s) => {
      const pts = [];
      for (let i = 0; i <= (lod ? 4 : 7); i++) { const a = i / (lod ? 4 : 7) * 1.25; pts.push([s * Math.sin(a) * 0.95, 0.1 + (1 - Math.cos(a)) * 0.95, 0]); }
      bar(pts, 0.065, 0.045, sd);
      const e = pts[pts.length - 1], c = [0.11, 0.085, 0.07];
      const f0 = m.v(e[0], e[1] - 0.08, 0.14, 0, 1, 0, c[0], c[1], c[2], 0, SOLID, 0, 0), f1 = m.v(e[0], e[1] - 0.08, -0.14, 0, 1, 0, c[0], c[1], c[2], 0, SOLID, 0, 0), f2 = m.v(e[0] + s * 0.17, e[1] + 0.12, 0, 0, 1, 0, c[0] * 1.2, c[1] * 1.1, c[2], 0, SOLID, 0, 0), f3 = m.v(e[0] - s * 0.2, e[1] + 0.02, 0, 0, 1, 0, c[0], c[1], c[2], 0, SOLID, 0, 0);
      m.tri(f0, f1, f2); m.tri(f0, f3, f1); m.tri(f2, f1, f3);
    };
    arm(1); arm(-1);
    const ring = [];
    for (let i = 0; i <= (lod ? 8 : 12); i++) { const a = i / (lod ? 8 : 12) * 6.2832; ring.push([Math.cos(a) * 0.2, 2.72 + Math.sin(a) * 0.2, 0]); }
    bar(ring, 0.03, 0.03, 4);
    if (!lod) {
      moss(m, [0, 0.95, 0.08], [0, 0, 1], 0.2, 0.06, 1, 2);
      moss(m, [0.5, 0.35, 0.05], [0, 0.4, 1], 0.17, 0.05, 2, 3);
      moss(m, [-0.6, 0.5, -0.05], [0, 0.4, -1], 0.17, 0.05, 3, 4);
      moss(m, [0, 1.8, -0.08], [0, 0, -1], 0.16, 0.05, 4, 5);
    }
    // Lay it over: roll about z so the shank runs mostly along the ground.
    const R = 1.2, c = Math.cos(R), s = Math.sin(R);
    for (let i = 0; i < m.pos.length; i += 3) {
      const x = m.pos[i], y = m.pos[i + 1];
      m.pos[i] = x * c - y * s; m.pos[i + 1] = x * s + y * c;
      const nx = m.nrm[i], ny = m.nrm[i + 1];
      m.nrm[i] = nx * c - ny * s; m.nrm[i + 1] = nx * s + ny * c;
    }
    let y0 = 1e9;
    for (let i = 1; i < m.pos.length; i += 3) if (m.pos[i] < y0) y0 = m.pos[i];
    for (let i = 1; i < m.pos.length; i += 3) m.pos[i] -= y0;
    m.radius = 2.8;
    return m;
  }

  // A cask, on its side, staves gone soft, hoops rusted, mouth open.
  function makeBarrel(lod) {
    const m = new Mesh();
    const pts = [];
    const n = lod ? 4 : 7;
    for (let i = 0; i <= n; i++) pts.push([0, i / n * 0.95, 0]);
    tube(m, pts, lod ? 8 : 12, true, (t, ang, len) => {
      const g = 0.65 + 0.5 * ihash((ang * 6) | 0, 5);
      const mo = ihash((ang * 3) | 0, 9) > 0.55;
      const c = mo ? [0.07 * g, 0.17 * g, 0.05 * g] : [0.2 * g, 0.12 * g, 0.065 * g];
      return [0.3 + 0.1 * Math.sin(t * Math.PI), c[0], c[1], c[2], 0, WOOD, ang / 6.2832, len];
    });
    if (!lod) {
      for (const t of [0.14, 0.38, 0.62, 0.86]) {
        const r = 0.3 + 0.1 * Math.sin(t * Math.PI) + 0.012;
        tube(m, [[0, t * 0.95 - 0.025, 0], [0, t * 0.95 + 0.025, 0]], 12, false, () => [r, 0.28, 0.13, 0.05, 0, SOLID, 0, 0]);
      }
      moss(m, [0.1, 0.5, 0.36], [0.2, 0.4, 1], 0.18, 0.05, 6, 7);
      moss(m, [-0.2, 0.2, 0.36], [0, 0.3, 1], 0.14, 0.04, 7, 7);
    }
    const R = 1.5, c = Math.cos(R), s = Math.sin(R);
    for (let i = 0; i < m.pos.length; i += 3) {
      const y = m.pos[i + 1], z = m.pos[i + 2];
      m.pos[i + 1] = y * c - z * s; m.pos[i + 2] = y * s + z * c;
      const ny = m.nrm[i + 1], nz = m.nrm[i + 2];
      m.nrm[i + 1] = ny * c - nz * s; m.nrm[i + 2] = ny * s + nz * c;
    }
    let y0 = 1e9;
    for (let i = 1; i < m.pos.length; i += 3) if (m.pos[i] < y0) y0 = m.pos[i];
    for (let i = 1; i < m.pos.length; i += 3) m.pos[i] -= y0;
    m.radius = 1.0;
    return m;
  }

  function makeAncientHull(lod) {
    const m = new Mesh();
    const rings = lod ? 16 : 44;
    const sides = lod ? 9 : 20;
    const L = 56;
    const beam = 13.2;
    const depth = 8.4;
    const cH = Math.cos(HEEL), sH = Math.sin(HEEL);
    const anchors = [];
    const xf = (x, y, z) => [x, y * cH - z * sH, y * sH + z * cH];
    const section = (u) => {
      let f = Math.sin(Math.pow(Math.min(Math.max(u, 0), 1), 0.88) * Math.PI);
      f = 0.18 + 0.82 * Math.pow(Math.max(f, 0), 0.6);
      if (u < 0.15) f *= 0.22 + (u / 0.15) * 0.78;
      if (u > 0.9) {
        const t = (u - 0.9) / 0.1;
        f *= 1 - t * t * 0.92;
      }
      return f;
    };
    const timber = (u, ang, y) => {
      const n = ihash((u * 80) | 0, (ang * 30) | 0);
      const q = ihash((u * 17) | 0, (ang * 11 + 5) | 0);
      let c = n < 0.42 ? [0.1, 0.07, 0.045] : n < 0.68 ? [0.16, 0.11, 0.07] : [0.24, 0.16, 0.09];
      if (q > 0.78) c = [0.1, 0.2, 0.09];
      else if (q > 0.64) c = [0.22, 0.24, 0.16];
      else if (q < 0.05) c = [0.3, 0.15, 0.07];
      // Moss felt over the planks: broad patches, heavier toward the rail where light reaches.
      const mq = ihash((u * 31) | 0, (ang * 13 + 7) | 0);
      const mw = Math.max(0, Math.min(1, (mq - 0.25) * 1.7)) * (0.55 + 0.45 * Math.min(1, y / depth));
      if (mw > 0) {
        const g = ihash((u * 53) | 0, (ang * 21) | 0);
        const mc = g < 0.4 ? [0.07, 0.2, 0.06] : g < 0.75 ? [0.13, 0.27, 0.08] : [0.23, 0.31, 0.12];
        c = [c[0] + (mc[0] - c[0]) * mw, c[1] + (mc[1] - c[1]) * mw, c[2] + (mc[2] - c[2]) * mw];
      }
      const sh = 0.48 + 0.52 * Math.max(0, Math.min(1, y / depth));
      return [c[0] * sh, c[1] * sh, c[2] * sh];
    };
    const missing = (i, k, u, ang) => {
      const h = ihash(i * 3 + 1, k * 5 + 2);
      if (Math.sin(ang) < 0.2) return false;
      if (u < 0.13 && ang > 0.7 && h > 0.22) return true;
      // Amidships wound on the port (high) side — the way into the hold.
      if (u > 0.36 && u < 0.64 && ang > 1.65 && ang < 2.95) return true;
      if (u > 0.16 && u < 0.88 && h > 0.8) return true;
      if (u > 0.2 && u < 0.72 && ang < 1.05 && h > 0.88) return true;
      return false;
    };

    const grid = [];
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      const x = (u - 0.46) * L;
      const f = section(u);
      const row = [];
      for (let k = 0; k <= sides; k++) {
        const ang = Math.PI * (k / sides);
        const half = beam * 0.5 * f;
        let y = depth * (1 - Math.sin(ang)) * (0.76 + 0.24 * f);
        let z = Math.cos(ang) * half * (0.7 + 0.3 * Math.sin(ang));
        y += (ihash(i + 8, k + 3) - 0.48) * 0.28 * (0.35 + Math.sin(ang));
        z *= 1 + (ihash(i + 2, k + 9) - 0.5) * 0.05;
        if (ang < 0.9) {
          const stove = 1 - ang / 0.9;
          z *= 1 - 0.14 * stove;
          y -= 0.45 * stove;
        }
        y += Math.pow(Math.max(0, (u - 0.78) / 0.22), 1.35) * 1.15 * Math.sin(ang);
        const p = xf(x, y, z);
        const col = timber(u, ang, y);
        row.push(m.v(p[0], p[1], p[2], 0, 1, 0, col[0], col[1], col[2], 0, WOOD, u * 5, ang / Math.PI));
      }
      grid.push(row);
    }
    for (let i = 0; i < rings; i++) {
      const u = (i + 0.5) / rings;
      for (let k = 0; k < sides; k++) {
        const ang = Math.PI * ((k + 0.5) / sides);
        if (missing(i, k, u, ang)) continue;
        const a = grid[i][k], b = grid[i + 1][k], c = grid[i][k + 1], d = grid[i + 1][k + 1];
        m.tri(a, b, c);
        m.tri(c, b, d);
      }
    }

    const keelN = lod ? 6 : 11;
    const keel = [];
    for (let i = 0; i <= keelN; i++) {
      const u = 0.06 + i / keelN * 0.88;
      keel.push(xf((u - 0.46) * L, 0.02, 0));
    }
    woodTube(m, keel, 0.38, 0.2, lod ? 5 : 6, [0.09, 0.06, 0.04]);

    const ribN = lod ? 6 : 12;
    const padPts = [];
    for (let i = 0; i < ribN; i++) {
      const u = 0.14 + (i + 0.5) / ribN * 0.7;
      const f = section(u);
      const broken = ihash(i + 21, 6) > 0.62;
      const steps = lod ? 4 : 7;
      const pts = [];
      const a0 = broken ? 1.15 : 0.28;
      const a1 = 2.9;
      for (let s = 0; s <= steps; s++) {
        const ang = a0 + (a1 - a0) * (s / steps);
        const half = beam * 0.5 * f * 0.84;
        const y = depth * (1 - Math.sin(ang)) * (0.76 + 0.24 * f) * 0.9 + 0.2;
        const z = Math.cos(ang) * half * (0.7 + 0.3 * Math.sin(ang)) * 0.92;
        const x = (u - 0.46) * L;
        pts.push(xf(x, y, z));
        if (!lod && ihash(i + 40, s + 3) > 0.3) padPts.push(pts[pts.length - 1]);
        if (!lod && s > 0 && s < steps) {
          const kind = ang > 1.7 ? (ihash(i + 4, s) > 0.45 ? 0 : 2) : 1;
          anchors.push([x, y + 0.15, z * 0.9, kind]);
        }
      }
      woodTube(m, pts, 0.15, 0.08, lod ? 4 : 5, [0.11, 0.075, 0.05]);
    }

    // A few deck beams still spanning the hold. Most of the deck is gone.
    const beamN = lod ? 2 : 4;
    for (let i = 0; i < beamN; i++) {
      const u = 0.22 + i * 0.16;
      if (u > 0.4 && u < 0.6) continue;
      const f = section(u);
      const x = (u - 0.46) * L;
      const y = depth * (0.7 + 0.12 * f);
      const half = beam * 0.5 * f * 0.7;
      const span = ihash(i + 9, 2) > 0.55 ? 0.35 : 1;
      woodTube(m, [xf(x, y, half * 0.15), xf(x, y + 0.15, -half * span)], 0.12, 0.07, 4, [0.14, 0.1, 0.06]);
    }

    // Bow deck patch — a few sprung planks, not a solid lid.
    if (!lod) {
      for (let i = 0; i < 5; i++) {
        const u = 0.78 + i * 0.018;
        const f = section(u);
        const x = (u - 0.46) * L;
        const y = depth * 0.78;
        const half = beam * 0.28 * f;
        const sag = (ihash(i + 30, 1) - 0.3) * 0.6;
        const p0 = xf(x, y + sag, half);
        const p1 = xf(x, y + sag * 0.4, -half * 0.8);
        const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
        const ul = Math.hypot(ux, uy, uz) || 1;
        const nx = -uz / ul, nz = ux / ul;
        const w = 0.28;
        const col = [0.15, 0.1, 0.06];
        const v = (px, py, pz) => m.v(px, py, pz, 0, 1, 0, col[0], col[1], col[2], 0, WOOD, u * 5, 0.8);
        const a = v(p0[0] + nx * w, p0[1], p0[2] + nz * w);
        const b = v(p0[0] - nx * w, p0[1], p0[2] - nz * w);
        const c = v(p1[0] + nx * w, p1[1] + 0.05, p1[2] + nz * w);
        const d = v(p1[0] - nx * w, p1[1] + 0.05, p1[2] - nz * w);
        m.tri(a, c, b); m.tri(b, c, d);
      }
    }

    // Snapped mainmast. Heeled with the hull, so it leans instead of standing.
    const mx = 1.5;
    woodTube(m, [
      xf(mx, depth * 0.55, -0.3),
      xf(mx - 0.4, depth * 0.95, -0.5),
      xf(mx - 1.1, depth + (lod ? 6 : 9.5), -0.8)
    ], 0.42, 0.16, lod ? 5 : 6, [0.13, 0.09, 0.055]);
    // Stump of a second mast, broken short.
    if (!lod) {
      woodTube(m, [
        xf(-8, depth * 0.5, 0.2),
        xf(-8.3, depth * 0.85, 0.05),
        xf(-8.6, depth + 2.4, -0.15)
      ], 0.28, 0.12, 5, [0.12, 0.08, 0.05]);
      // Bowsprit, cracked and drooping.
      woodTube(m, [
        xf(L * 0.42, depth * 0.45, 0),
        xf(L * 0.5, depth * 0.35, 0.3),
        xf(L * 0.56, depth * 0.05, 0.55)
      ], 0.16, 0.06, 4, [0.12, 0.08, 0.05]);
    }

    // Fallen spar along the buried side.
    woodTube(m, [
      xf(-6, 0.8, beam * 0.28),
      xf(4, 0.35, beam * 0.36),
      xf(14, 0.15, beam * 0.22)
    ], 0.2, 0.1, lod ? 4 : 5, [0.12, 0.08, 0.05]);

    // Port rail — kelp and fans take these explicitly so the high side is grown over.
    if (!lod) {
      for (let i = 1; i < 8; i++) {
        const u = 0.18 + i * 0.08;
        if (u > 0.38 && u < 0.62) continue;
        const f = section(u);
        const x = (u - 0.46) * L;
        const y = depth * (0.82 + 0.08 * f);
        const z = -beam * 0.42 * f;
        anchors.push([x, y, z, i % 3 === 0 ? 1 : 0]);
        anchors.push([x, y * 0.45, z * 0.15, 2]);
      }
    }

    if (!lod) addMossPads(m, grid, padPts, rings, sides, section, missing, xf, L, depth);

    let yMin = 1e9, yMax = -1e9;
    const pc = m.pos.length;
    for (let i = 1; i < pc; i += 3) {
      if (m.pos[i] < yMin) yMin = m.pos[i];
      if (m.pos[i] > yMax) yMax = m.pos[i];
    }
    for (let i = 1; i < pc; i += 3) m.pos[i] -= yMin;
    // Rail is the port gunwale amidships, not the mast tip.
    const railP = xf(0, depth * 0.9, -beam * 0.46 * section(0.5));
    const rail = railP[1] - yMin;
    for (let i = 0; i < anchors.length; i++) {
      const p = xf(anchors[i][0], anchors[i][1], anchors[i][2]);
      anchors[i][0] = p[0];
      anchors[i][1] = p[1] - yMin;
      anchors[i][2] = p[2];
    }

    // Silt apron on the buried flank. Emitted after the wood shift so the keel stays at y = 0.
    const apronN = lod ? 8 : 16;
    let prev = null;
    for (let i = 0; i <= apronN; i++) {
      const u = 0.06 + i / apronN * 0.86;
      const f = section(u);
      const x = (u - 0.46) * L;
      const hi = xf(x, 3.1, beam * 0.12 * f);
      const mid = xf(x, 1.1, beam * 0.34 * f);
      const lo = xf(x, -0.15, beam * 0.62 * f);
      const col = [0.28, 0.26, 0.17];
      const sand = (p, sh, v) => m.v(p[0], p[1] - yMin, p[2], 0, 1, 0, col[0] * sh, col[1] * sh, col[2] * sh, 0, 0, u, v);
      const row = [sand(hi, 0.72, 0), sand(mid, 0.9, 0.5), sand(lo, 1, 1)];
      if (prev) {
        m.tri(prev[0], row[0], prev[1]); m.tri(prev[1], row[0], row[1]);
        m.tri(prev[1], row[1], prev[2]); m.tri(prev[2], row[1], row[2]);
      }
      prev = row;
    }

    // Stiff growth baked into the hull (sway 0 — live kelp is scattered on the anchors).
    const frondN = lod ? 26 : 240;
    for (let i = 0; i < frondN; i++) {
      const u = 0.12 + ihash(i, 1) * 0.76;
      const ang = 0.4 + ihash(i, 2) * 2.4;
      const f = section(u);
      const x = (u - 0.46) * L;
      const y = depth * (1 - Math.sin(ang)) * (0.76 + 0.24 * f) + 0.05;
      const z = Math.cos(ang) * beam * 0.5 * f * (0.7 + 0.3 * Math.sin(ang));
      const p = xf(x, y, z);
      const py = p[1] - yMin;
      if (py < 0.4) continue;
      const h = 0.35 + ihash(i, 3) * (ang > 1.5 ? 1.6 : 0.7);
      const lean = (ihash(i, 4) - 0.5) * 0.8;
      const gcol = ihash(i, 5) > 0.55 ? [0.08, 0.24, 0.09] : [0.14, 0.3, 0.11];
      const x0 = p[0], z0 = p[2];
      const x1 = x0 + lean * h, z1 = z0 + (ihash(i, 6) - 0.5) * h;
      const w = 0.08 + ihash(i, 7) * 0.1;
      const nx = -(z1 - z0), nz = x1 - x0;
      const nl = Math.hypot(nx, nz) || 1;
      const l = m.v(x0 - nx / nl * w, py, z0 - nz / nl * w, 0, 1, 0, gcol[0], gcol[1], gcol[2], 0, LEAF, -1, 0);
      const tip = m.v(x1, py + h, z1, 0, 1, 0, gcol[0] * 1.2, gcol[1] * 1.15, gcol[2], 0, LEAF, 0, 1);
      const r = m.v(x0 + nx / nl * w, py, z0 + nz / nl * w, 0, 1, 0, gcol[0] * 0.85, gcol[1], gcol[2], 0, LEAF, 1, 0);
      m.tri(l, tip, r);
      if (!lod && py > 3.4 && ihash(i, 11) > 0.42) anchors.push([x0, py + 0.1, z0, ihash(i, 12) < 0.52 ? 0 : ihash(i, 12) < 0.66 ? 1 : 2]);
    }

    // Soft fans and pale sheets on the high side and in the hold.
    const fanN = lod ? 5 : 18;
    for (let i = 0; i < fanN; i++) {
      const u = 0.2 + (i + 0.3) / fanN * 0.6;
      const inside = i % 2 === 0;
      const f = section(u);
      const x = (u - 0.46) * L;
      const ang = inside ? 1.9 : 2.4;
      const y = depth * (1 - Math.sin(ang)) * 0.85 * (0.7 + 0.3 * f) + 0.3;
      const z = Math.cos(ang) * beam * 0.32 * f;
      const p = xf(x, y, z);
      const py = p[1] - yMin;
      const h = 0.7 + ihash(i + 3, 8) * 1.1;
      const w = 0.45 + ihash(i + 1, 8) * 0.55;
      const tones = [[0.45, 0.28, 0.3], [0.4, 0.36, 0.22], [0.32, 0.38, 0.28], [0.42, 0.3, 0.38]];
      const col = tones[i % tones.length];
      const yaw = ihash(i, 9) * 6.28;
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const rows = [];
      const nr = 3;
      for (let ir = 0; ir <= nr; ir++) {
        const row = [];
        const t = ir / nr;
        const ww = w * Math.sin(t * Math.PI) * (0.35 + 0.65 * t);
        const yy = py + h * t;
        for (let s = -1; s <= 1; s += 2) {
          row.push(m.v(p[0] + cs * ww * s, yy, p[2] + sn * ww * s, -sn, 0.35, cs, col[0], col[1], col[2], 0, CORAL, 2, t));
        }
        rows.push(row);
      }
      // Spine plus the two edges were stored as pairs; rebuild as a simple 2-wide sheet.
      // rows[ir] = [left, right]
      for (let ir = 0; ir < nr; ir++) {
        m.tri(rows[ir][0], rows[ir + 1][0], rows[ir][1]);
        m.tri(rows[ir][1], rows[ir + 1][0], rows[ir + 1][1]);
      }
    }

    // Centre the footprint on the instance so the placement point is the wreck, not the keel.
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < m.pos.length; i += 3) {
      if (m.pos[i] < x0) x0 = m.pos[i];
      if (m.pos[i] > x1) x1 = m.pos[i];
      if (m.pos[i + 2] < z0) z0 = m.pos[i + 2];
      if (m.pos[i + 2] > z1) z1 = m.pos[i + 2];
    }
    const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
    for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= cx; m.pos[i + 2] -= cz; }
    for (let i = 0; i < anchors.length; i++) { anchors[i][0] -= cx; anchors[i][2] -= cz; }

    faceNormals(m);
    let r2 = 1;
    for (let i = 0; i < m.pos.length; i += 3) {
      const d2 = m.pos[i] * m.pos[i] + m.pos[i + 1] * m.pos[i + 1] + m.pos[i + 2] * m.pos[i + 2];
      if (d2 > r2) r2 = d2;
    }
    m.rail = rail;
    m.top = yMax - yMin;
    m.radius = Math.sqrt(r2) + 1.5;
    m.anchors = lod ? [] : anchors;
    return m;
  }

  g.__wwAncientWreck = function (ctx) {
    const fine = makeAncientHull(0);
    const far = makeAncientHull(1);
    const id = ctx.scatter.proto([fine, far], fine.radius, [170, 380]);
    const natural = fieldSample(ctx.world, WX, WZ) + HOLLOW;
    // High gunwale within a diver's reach (~6 m). Bilge stays under the surrounding bed.
    let wy = -7.15 - fine.rail;
    if (natural - wy < 2.3) wy = natural - 2.9;
    ctx.scatter.add(id, WX, wy, WZ, YAW, 1, [0.8, 0.92, 0.76], 1, 0);
    const cs = Math.cos(YAW), sn = Math.sin(YAW);
    const put = (x, y, z) => [WX + x * cs - z * sn, wy + y, WZ + x * sn + z * cs];
    for (let i = -4; i <= 4; i++) {
      const p = put(i * 5.4, 2.2, 1.1);
      ctx.blocks.push(p[0], p[1], p[2], 3.2);
    }
    ctx.wrecks.push({ x: WX, y: wy + fine.rail, z: WZ, r: fine.radius * 0.75, ancient: true, keel: wy, top: wy + fine.top });
    for (let i = 0; i < 6; i++) {
      const p = put(-18 + i * 7, fine.rail * (0.35 + (i % 3) * 0.2), -0.6);
      ctx.bubbles.push(p[0], p[1], p[2]);
    }

    const rnd = seeded(73421);
    const kelp = ctx.kelp, fans = ctx.fans, whip = ctx.whip, vine = ctx.seaVine, anem = ctx.anem;
    const growKelp = (x, y, z, sc) => {
      const room = (-0.35 - y) / 4.2;
      if (room < 0.35) return;
      const s = Math.min(sc, room);
      ctx.scatter.add(kelp[(rnd() * kelp.length) | 0], x, y, z, rnd() * 6.28, s, [0.7 + rnd() * 0.25, 1, 0.68 + rnd() * 0.2], 1);
    };
    let fansN = 0, vinesN = 0, whipsN = 0;
    for (let i = 0; i < fine.anchors.length; i++) {
      const a = fine.anchors[i];
      const p = put(a[0], a[1], a[2]);
      if (p[1] > -0.8) continue;
      const k = a[3];
      if (k === 0) growKelp(p[0], p[1], p[2], 0.9 + rnd() * 0.85);
      else if (k === 1 && fansN < 40) {
        const sc = 0.9 + rnd() * 1.3;
        const which = rnd() < 0.5 ? fans[(rnd() * fans.length) | 0] : whip[(rnd() * whip.length) | 0];
        ctx.scatter.add(which, p[0], p[1], p[2], rnd() * 6.28, sc, [0.7 + rnd() * 0.3, 0.65 + rnd() * 0.3, 0.6 + rnd() * 0.3], 0.8 + rnd() * 0.5);
        if (rnd() < 0.5) whipsN++; else fansN++;
      } else if (k === 2 && vinesN < 44) {
        ctx.scatter.add(vine[(rnd() * vine.length) | 0], p[0], p[1], p[2], rnd() * 6.28, 1.1 + rnd() * 0.8, [0.75 + rnd() * 0.2, 1, 0.7], 1);
        vinesN++;
      }
    }
    // Around the hull, on the basin floor: kelp, fans, whips, anemones.
    for (let i = 0; i < 34; i++) {
      const ang = rnd() * 6.2832, d = 6 + rnd() * 18;
      const x = WX + Math.cos(ang) * d, z = WZ + Math.sin(ang) * d;
      const b = fieldSample(ctx.world, x, z);
      if (b > -8 || b < -24) continue;
      const pick = rnd();
      if (pick < 0.34) growKelp(x, b, z, 1.1 + rnd() * 0.7);
      else if (pick < 0.62) {
        ctx.scatter.add(fans[(rnd() * fans.length) | 0], x, b, z, rnd() * 6.28, 0.8 + rnd() * 1.1, [0.65 + rnd() * 0.3, 0.6 + rnd() * 0.3, 0.55 + rnd() * 0.3], 1);
      } else if (pick < 0.84) {
        ctx.scatter.add(whip[(rnd() * whip.length) | 0], x, b, z, rnd() * 6.28, 0.7 + rnd() * 0.9, [0.55 + rnd() * 0.3, 0.6 + rnd() * 0.3, 0.7 + rnd() * 0.25], 1.1);
      } else if (anem) {
        ctx.scatter.add(anem, x, b, z, rnd() * 6.28, 0.8 + rnd() * 0.6, [0.85, 0.9, 0.8], 1);
      }
    }
    // A second pass of kelp up inside the open hold, from anchors that sit low.
    for (let i = 0; i < fine.anchors.length; i++) {
      const a = fine.anchors[i];
      if (a[3] !== 2 && a[3] !== 0) continue;
      if (a[1] > fine.rail * 0.55) continue;
      const p = put(a[0], a[1], a[2]);
      if (ihash(i + 12, 15) > 0.55) growKelp(p[0], p[1], p[2], 1.2 + rnd() * 0.6);
    }

    // Dressing added around and inside the hull: boulders, ballast, a cask, an anchor, the chest.
    const R2 = seeded(51907);
    const lxOf = (x, z) => (x - WX) * cs + (z - WZ) * sn;
    const lzOf = (x, z) => -(x - WX) * sn + (z - WZ) * cs;
    const clear = (x, z, pad) => {
      const a = lxOf(x, z), b = lzOf(x, z);
      return (a * a) / ((29 + pad) * (29 + pad)) + (b * b) / ((11.5 + pad) * (11.5 + pad)) > 1;
    };
    const bedAt = (x, z) => fieldSample(ctx.world, x, z);
    const rockP = [4, 11, 17, 23, 29, 37, 41, 52].map((sd) => ctx.scatter.proto([mossRock(sd, 0), mossRock(sd, 1)], 1.3, [90]));
    const chestP = ctx.scatter.proto([makeChest(0), makeChest(1)], 1.3, [34]);
    const anchorP = ctx.scatter.proto([makeAnchor(0), makeAnchor(1)], 2.8, [50]);
    const barrelP = ctx.scatter.proto([makeBarrel(0), makeBarrel(1)], 1.0, [40]);
    const spots = [];
    const free = (x, z, r) => {
      for (let i = 0; i < spots.length; i++) if (Math.hypot(spots[i][0] - x, spots[i][1] - z) < (spots[i][2] + r) * 0.78) return false;
      return true;
    };
    const rock = (x, z, sc, sink) => {
      const b = bedAt(x, z);
      const y = b - sc * (sink == null ? 0.34 : sink);
      ctx.scatter.add(rockP[(R2() * rockP.length) | 0], x, y, z, R2() * 6.28, sc, [0.78 + R2() * 0.22, 0.88 + R2() * 0.15, 0.72 + R2() * 0.2], 0.62 + R2() * 0.5);
      spots.push([x, z, sc * 1.1]);
      if (sc > 1.3) ctx.blocks.push(x, b + sc * 0.3, z, sc * 0.95);
      return b;
    };
    const chestL = [-6.2, -12.6];
    const chestW = put(chestL[0], 0, chestL[1]);
    spots.push([chestW[0], chestW[2], 3.2]);
    const chestB = bedAt(chestW[0], chestW[2]);

    // Boulders: a loose ring, heavier on the open port side, each with a group of smaller rocks and weed on top.
    let bigN = 0;
    for (let t = 0; t < 360 && bigN < 28; t++) {
      const a = R2() * 6.2832;
      let l0 = Math.cos(a) * (33 + R2() * 20), l1 = Math.sin(a) * (14 + R2() * 14);
      if (l1 > 0 && R2() < 0.55) l1 = -l1;
      const w = put(l0, 0, l1);
      const b = bedAt(w[0], w[2]);
      if (b > -7 || b < -24) continue;
      const sc = 2.3 + R2() * 2.7;
      if (!clear(w[0], w[2], sc * 1.3) || !free(w[0], w[2], sc * 1.1)) continue;
      rock(w[0], w[2], sc, 0.3);
      bigN++;
      const kids = 3 + ((R2() * 4) | 0);
      for (let k = 0; k < kids; k++) {
        const aa = R2() * 6.2832, dd = sc * (1.0 + R2() * 1.1);
        const x = w[0] + Math.cos(aa) * dd, z = w[2] + Math.sin(aa) * dd, ks = 0.7 + R2() * 1.3;
        if (!clear(x, z, ks) || !free(x, z, ks)) continue;
        rock(x, z, ks, 0.34);
      }
      if (R2() < 0.8) growKelp(w[0] + (R2() - 0.5) * sc, b + sc * 0.78, w[2] + (R2() - 0.5) * sc, 0.9 + R2() * 0.6);
      if (R2() < 0.6) growKelp(w[0] + (R2() - 0.5) * sc * 1.6, b + sc * 0.3, w[2] + (R2() - 0.5) * sc * 1.6, 1 + R2() * 0.7);
      if (R2() < 0.55) ctx.scatter.add(fans[(R2() * fans.length) | 0], w[0] + Math.cos(a + 1) * sc * 0.9, b + sc * 0.2, w[2] + Math.sin(a + 1) * sc * 0.9, R2() * 6.28, 0.9 + R2() * 0.8, [0.7 + R2() * 0.3, 0.6 + R2() * 0.3, 0.6 + R2() * 0.3], 1);
    }
    // Boulders framing the chest on its open (seaward) side, close enough to read as the site it was buried in.
    for (let k = 0; k < 7; k++) {
      const aa = 0.3 + k * 0.46 + R2() * 0.16, dd = 3.4 + R2() * 2.3, ks = 1.3 + R2() * 1.4;
      const x = chestW[0] + Math.cos(aa) * dd, z = chestW[2] + Math.sin(aa) * dd;
      if (!clear(x, z, ks * 0.5) || !free(x, z, ks)) continue;
      const b = rock(x, z, ks, 0.3);
      if (R2() < 0.7) growKelp(x + (R2() - 0.5) * ks, b + ks * 0.7, z + (R2() - 0.5) * ks, 0.8 + R2() * 0.5);
    }
    // A rubble line along the open flank: boulders that have rolled down off the slope and piled against the hull's lee.
    for (let k = 0, placed = 0; k < 90 && placed < 16; k++) {
      const l0 = -27 + R2() * 54, l1 = -(14.5 + R2() * 8), ks = 1.3 + R2() * 1.9;
      const w = put(l0, 0, l1);
      if (Math.hypot(w[0] - chestW[0], w[2] - chestW[2]) < 4.6 || Math.hypot(w[0] - (WX + 3.5), w[2] - (WZ + 19.5)) < 5) continue;
      if (!clear(w[0], w[2], ks * 0.4) || !free(w[0], w[2], ks)) continue;
      const b = rock(w[0], w[2], ks, 0.32);
      placed++;
      const kids = 2 + ((R2() * 3) | 0);
      for (let q = 0; q < kids; q++) {
        const aa = R2() * 6.2832, dd = ks * (0.9 + R2() * 0.9), x = w[0] + Math.cos(aa) * dd, z = w[2] + Math.sin(aa) * dd, kq = 0.45 + R2() * 0.9;
        if (clear(x, z, kq) && free(x, z, kq)) rock(x, z, kq, 0.34);
      }
      if (R2() < 0.75) growKelp(w[0] + (R2() - 0.5) * ks, b + ks * 0.7, w[2] + (R2() - 0.5) * ks, 0.8 + R2() * 0.6);
    }
    // Cobbles and gravel scattered out from the hull, thick near the chest.
    for (let t = 0; t < 320; t++) {
      let x, z;
      if (t < 36) { const aa = R2() * 6.2832, dd = 1.2 + R2() * 5; x = chestW[0] + Math.cos(aa) * dd; z = chestW[2] + Math.sin(aa) * dd; }
      else { const aa = R2() * 6.2832, l0 = Math.cos(aa) * (24 + R2() * 18), l1 = Math.sin(aa) * (12 + R2() * 12); const w = put(l0, 0, l1); x = w[0]; z = w[2]; }
      const b = bedAt(x, z), sc = 0.2 + R2() * R2() * 0.75;
      if (b > -6 || b < -24 || !clear(x, z, sc)) continue;
      if (Math.hypot(x - chestW[0], z - chestW[2]) < 1.5) continue;
      rock(x, z, sc, 0.3);
      if (sc > 0.5 && R2() < 0.35) growKelp(x, b + sc * 0.5, z, 0.6 + R2() * 0.5);
    }
    // Stone ballast spilled in the hold, under the open port side.
    for (let k = 0; k < 14; k++) {
      const w = put(-13 + R2() * 26, 0, -3.8 + R2() * 6.5);
      const sc = 0.3 + R2() * 0.5;
      rock(w[0], w[2], sc, 0.2);
    }
    // The open hold, a cask tipped out of it, and the anchor off the bow.
    const barrels = [[-9.5, -11.2, 0.4], [-1.2, -9.4, 2.4], [-3.5, -2.2, 1.1]];
    for (const bq of barrels) {
      const w = put(bq[0], 0, bq[1]);
      ctx.scatter.add(barrelP, w[0], bedAt(w[0], w[2]) - 0.18, w[2], bq[2], 1.15, [1, 1, 1], 1, 0);
      ctx.blocks.push(w[0], bedAt(w[0], w[2]) + 0.3, w[2], 0.5);
    }
    const aw = put(23.5, 0, -8.6);
    ctx.scatter.add(anchorP, aw[0], bedAt(aw[0], aw[2]) - 0.3, aw[2], 2.4, 1.25, [1, 1, 1], 1, 0);
    ctx.blocks.push(aw[0], bedAt(aw[0], aw[2]) + 0.4, aw[2], 1.0);

    // The chest: half sunk in silt, lid sprung, a cask and cobbles beside it, weed on it.
    ctx.scatter.add(chestP, chestW[0], chestB - 0.28, chestW[2], 0.2, 2.0, [1, 1, 1], 1, 0);
    ctx.blocks.push(chestW[0], chestB + 0.4, chestW[2], 0.9);
    for (let k = 0; k < 5; k++) ctx.bubbles.push(chestW[0] + (R2() - 0.5) * 0.5, chestB + 0.7 + k * 0.1, chestW[2] + (R2() - 0.5) * 0.3);
    for (let k = 0; k < 6; k++) {
      const aa = R2() * 6.2832, dd = 1.3 + R2() * 2.6;
      const x = chestW[0] + Math.cos(aa) * dd, z = chestW[2] + Math.sin(aa) * dd, b = bedAt(x, z);
      const pick = R2();
      if (pick < 0.5) growKelp(x, b, z, 0.8 + R2() * 0.5);
      else if (pick < 0.8) ctx.scatter.add(whip[(R2() * whip.length) | 0], x, b, z, R2() * 6.28, 0.7 + R2() * 0.6, [0.6 + R2() * 0.3, 0.65 + R2() * 0.3, 0.7 + R2() * 0.25], 1.1);
      else if (anem) ctx.scatter.add(anem, x, b, z, R2() * 6.28, 0.8 + R2() * 0.6, [0.85, 0.9, 0.8], 1);
    }
    // More weed on the sea floor around the whole site.
    for (let t = 0; t < 120; t++) {
      const aa = R2() * 6.2832, l0 = Math.cos(aa) * (6 + R2() * 36), l1 = Math.sin(aa) * (5 + R2() * 22);
      const w = put(l0, 0, l1), b = bedAt(w[0], w[2]);
      if (b > -7 || b < -24 || !clear(w[0], w[2], 0.8)) continue;
      const pick = R2();
      if (pick < 0.5) growKelp(w[0], b, w[2], 1 + R2() * 0.8);
      else if (pick < 0.7) ctx.scatter.add(vine[(R2() * vine.length) | 0], w[0], b, w[2], R2() * 6.28, 1 + R2() * 0.9, [0.75 + R2() * 0.2, 1, 0.7], 1);
      else if (pick < 0.85) ctx.scatter.add(whip[(R2() * whip.length) | 0], w[0], b, w[2], R2() * 6.28, 0.7 + R2() * 0.9, [0.55 + R2() * 0.3, 0.6 + R2() * 0.3, 0.7 + R2() * 0.25], 1.1);
      else ctx.scatter.add(fans[(R2() * fans.length) | 0], w[0], b, w[2], R2() * 6.28, 0.8 + R2() * 1.0, [0.65 + R2() * 0.3, 0.6 + R2() * 0.3, 0.55 + R2() * 0.3], 1);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
