// Pack plant meshes and scatter instances.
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
  for (let pi = 0; pi < this.protos.length; pi++) {
    const p = this.protos[pi];
    this.slot0.push(meshes.length);
    for (let mi = 0; mi < p.lods.length; mi++) meshes.push(p.lods[mi]);
  }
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
  const protos = this.protos, kinds = this.kind;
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
        const o = i * ISTRIDE, p = protos[kinds[i]];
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
