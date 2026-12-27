// Terrain, sea-disk, and far-bed meshes. Same functions that lived in app.js.
function gridMesh(n, heightAt) {
  return rectMesh(n, n, heightAt);
}
// Same exponent the sea disk solves per frame, so packed rings land on seaRadius.
function seaK(n) {
  const sRing = 0.72 * (n - 1) / 8000;
  let k = 5;
  for (let i = 0; i < 6; i++) {
    const ek = Math.exp(k), den = ek - 1;
    k -= (k / den - sRing) / ((den - k * ek) / (den * den));
    if (k < 2) k = 2;
    if (k > 12) k = 12;
  }
  return k;
}
// Continuous nearshore packing: face length eases from 0.12 m at the crash zone
// out to ~0.30 m by 130 m, then the stock radial disk. No hard 50/120 m cliff.
function seaMesh(n) {
  const k = seaK(n), ek = Math.exp(k);
  const tOf = (r) => Math.log(1 + (r / 8000) * (ek - 1)) / k * 0.72;
  const rad = (t) => t <= 0.72 ? 8000 * (Math.exp(k * t / 0.72) - 1) / (ek - 1) : 8000;
  const ts = [];
  for (let j = 0; j < n; j++) {
    const t1 = j / (n - 1);
    const r1 = rad(Math.min(t1, 0.72));
    if (j > 0 && r1 < 140) {
      const r0 = rad((j - 1) / (n - 1));
      const u = Math.min(1, Math.max(0, (r1 - 35) / 95));
      const edge = 0.12 + 0.18 * u * u * (3 - 2 * u);
      const parts = Math.max(1, Math.ceil((r1 - r0) / edge));
      for (let s = 1; s < parts; s++) ts.push(tOf(r0 + (r1 - r0) * s / parts));
    }
    ts.push(t1);
  }
  return rectMesh(n, ts.length, null, ts);
}
// Procedural open-ocean bed (matches shaders.js seaBedProc) for the abyss skirt mesh.
function hash21xz(x, z) {
  let p3x = (x * 0.1031) % 1; if (p3x < 0) p3x += 1;
  let p3y = (z * 0.1031) % 1; if (p3y < 0) p3y += 1;
  let p3z = (x * 0.1031) % 1; if (p3z < 0) p3z += 1;
  const d = p3y * p3z + 33.33;
  p3x = (p3x + d) % 1; if (p3x < 0) p3x += 1;
  p3y = (p3y + d) % 1; if (p3y < 0) p3y += 1;
  p3z = (p3z + d) % 1; if (p3z < 0) p3z += 1;
  let o = ((p3x + p3y) * p3z) % 1; if (o < 0) o += 1;
  return o;
}
function n2xz(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash21xz(ix, iz), b = hash21xz(ix + 1, iz);
  const c = hash21xz(ix, iz + 1), d = hash21xz(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
// Shared rock contract with island.js seaFloorRock / shaders.js seaFloorRockProc.
function seaFloorRockProcCPU(x, z) {
  if (typeof seaFloorRock === 'function') return seaFloorRock(x, z);
  const wx = x + (n2xz(x * 0.0041 + 9.1, z * 0.0041 + 2.7) - 0.5) * 28;
  const wz = z + (n2xz(x * 0.0037 + 1.4, z * 0.0037 + 6.3) - 0.5) * 28;
  const r1 = 1 - Math.abs(n2xz(wx * 0.0095 + 1.7, wz * 0.0095) * 2 - 1);
  const r2 = 1 - Math.abs(n2xz(wx * 0.028 + 2.1, wz * 0.031 + 0.4) * 2 - 1);
  const r2b = 1 - Math.abs(n2xz(wx * 0.055 + 0.9, wz * 0.052 + 2.2) * 2 - 1);
  const r3 = 1 - Math.abs(n2xz(wx * 0.12 + 0.6, wz * 0.13 + 1.9) * 2 - 1);
  let rock = (r1 * r1 - 0.42) * 2.9 + (n2xz(wx * 0.0062 + 4.2, wz * 0.0062 + 0.8) - 0.5) * 2.05;
  rock += (r2 * r2 - 0.45) * 2.35 + (r2b * r2b - 0.48) * 1.55;
  rock += (n2xz(wx * 0.045 + 3.3, wz * 0.042) - 0.5) * 1.25;
  rock += (n2xz(wx * 0.07 + 8.4, wz * 0.066 + 1.1) - 0.5) * 0.95;
  rock += (n2xz(wx * 0.092 + 4.7, wz * 0.088 + 2.6) - 0.5) * 0.85;
  rock += (r3 * r3 - 0.5) * 0.95 + (n2xz(wx * 0.32 + 5, wz * 0.29) - 0.5) * 0.38;
  rock += (n2xz(wx * 0.21 + 1.3, wz * 0.19 + 7.2) - 0.5) * 0.42;
  rock += (n2xz(wx * 0.18 + 2.2, wz * 0.17 + 0.4) - 0.5) * 1.15;
  rock += (n2xz(wx * 0.26 + 6.1, wz * 0.24 + 3.8) - 0.5) * 0.85;
  rock += (n2xz(wx * 0.38 + 0.7, wz * 0.35 + 4.4) - 0.5) * 0.55;
  rock += (n2xz(wx * 0.47 + 3.9, wz * 0.44 + 1.2) - 0.5) * 0.35;
  const sx = wx + (n2xz(wx * 0.011 + 12.4, wz * 0.011 + 3.1) - 0.5) * 14;
  const sz = wz + (n2xz(wx * 0.013 + 0.8, wz * 0.013 + 9.7) - 0.5) * 14;
  const fault = 1 - Math.abs(n2xz(sx * 0.017 + sz * 0.004 + 5.5, sz * 0.019 - sx * 0.003 + 2.1) * 2 - 1);
  rock += (fault * fault - 0.45) * 1.85;
  const block = 1 - Math.abs(n2xz(sx * 0.038 + 7.2, sz * 0.041 + 1.6) * 2 - 1);
  rock += (block * block - 0.5) * 1.35;
  rock += (n2xz(wx * 0.58 + 2.8, wz * 0.55 + 6.1) - 0.5) * 0.28;
  rock += (n2xz(wx * 0.71 + 4.1, wz * 0.68 + 0.3) - 0.5) * 0.18;
  rock += (n2xz(x * 0.0018 + 15.0, z * 0.0018 + 4.0) - 0.5) * 1.4;
  return rock;
}
function seaFloorSedimentProcCPU(x, z) {
  if (typeof seaFloorSediment === 'function') return seaFloorSediment(x, z);
  const wx = x + (n2xz(x * 0.0028 + 11.2, z * 0.0028 + 4.6) - 0.5) * 40;
  const wz = z + (n2xz(x * 0.0031 + 2.9, z * 0.0031 + 8.1) - 0.5) * 40;
  const basin = n2xz(wx * 0.0045 + 1.1, wz * 0.0045 + 3.7);
  const basin2 = n2xz(wx * 0.009 + 6.4, wz * 0.0085 + 0.5);
  const pocket = n2xz(wx * 0.022 + 3.8, wz * 0.02 + 9.2);
  const u = Math.max(0, Math.min(1, (basin * 0.55 + basin2 * 0.30 + pocket * 0.15 - 0.40) / 0.26));
  return u * u * (3 - 2 * u);
}
function seaFloorSandRippleProcCPU(x, z) {
  if (typeof seaFloorSandRipple === 'function') return seaFloorSandRipple(x, z);
  return (n2xz(x * 0.035 + 2.1, z * 0.032 + 4.4) - 0.5) * 0.72
    + (n2xz(x * 0.08 + 1.7, z * 0.075 + 0.9) - 0.5) * 0.38
    + (n2xz(x * 0.16 + 5.2, z * 0.15 + 3.1) - 0.5) * 0.18
    + (n2xz(x * 0.011 + 8.4, z * 0.01 + 1.5) - 0.5) * 0.7
    + (n2xz(x * 0.0055 + 12.2, z * 0.0052 + 0.7) - 0.5) * 0.5;
}
function seaFloorGeologyProcCPU(x, z) {
  if (typeof seaFloorGeology === 'function') return seaFloorGeology(x, z);
  const sed = seaFloorSedimentProcCPU(x, z);
  const rock = seaFloorRockProcCPU(x, z);
  const sand = seaFloorSandRippleProcCPU(x, z);
  return rock * (1 - sed * 0.12) + sand * sed;
}
function seaBedProcCPU(x, z) {
  const r = Math.hypot(x, z);
  // Field-like radial continuation (matches coastHeight base + shared geology) so the
  // SPAN skirt blend is continuous — closes the old ~7–10 m rim cliff.
  let fieldLike = -4.2 - Math.max(0, r - 140) * 0.072;
  fieldLike += (n2xz(x * 0.012 + 3, z * 0.012) - 0.5) * 0.55;
  fieldLike += seaFloorGeologyProcCPU(x, z);
  // Far-ocean character beyond the island domain.
  let ocean = -12.5 - r * 0.009 - Math.pow(r * 0.0011, 1.35) * 6;
  ocean += (n2xz(x * 0.0014, z * 0.0014) - 0.5) * 14;
  ocean += (n2xz(x * 0.0038 + 7.2, z * 0.0038 + 1.1) - 0.5) * 7;
  ocean += (n2xz(x * 0.0095 + 4.1, z * 0.0095 + 1.7) - 0.5) * 3.2;
  ocean += (n2xz(x * 0.028 + 2, z * 0.028 + 9) - 0.5) * 1.1;
  ocean += (n2xz(x * 0.085, z * 0.085) - 0.5) * 0.28;
  const mound = Math.max(0, Math.min(1, (n2xz(x * 0.0042 + 11, z * 0.0042 + 3) - 0.72) / 0.2));
  ocean += mound * mound * 4.5;
  ocean += seaFloorGeologyProcCPU(x, z);
  ocean = Math.min(ocean, -1.8);
  // 0 at SPAN (560), 1 by ~1100 m — prefer fieldLike across the blend, ocean farther out.
  const t = Math.max(0, Math.min(1, (r - 560) / 540));
  const toOcean = t * t * (3 - 2 * t);
  return fieldLike * (1 - toOcean) + ocean * toOcean;
}
// Annulus from r0..r1 so the open-ocean bed continues past the island terrain mesh.
function annulusMesh(nTheta, nRad, r0, r1, heightAt) {
  const nT = Math.max(8, nTheta | 0), nR = Math.max(2, nRad | 0);
  const pos = new Float32Array(nT * nR * 3);
  const idx = new Uint32Array((nT) * (nR - 1) * 6);
  let t = 0;
  for (let j = 0; j < nR; j++) {
    const v = j / (nR - 1);
    const r = r0 + (r1 - r0) * v;
    for (let i = 0; i < nT; i++) {
      const a = (i / nT) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const o = (j * nT + i) * 3;
      pos[o] = x; pos[o + 1] = heightAt(x, z); pos[o + 2] = z;
    }
  }
  for (let j = 0; j < nR - 1; j++) {
    for (let i = 0; i < nT; i++) {
      const i1 = (i + 1) % nT;
      const a = j * nT + i, b = j * nT + i1;
      const c = a + nT, d = b + nT;
      idx[t++] = a; idx[t++] = c; idx[t++] = b;
      idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
  }
  return { pos, idx };
}
// Rectangular UV grid (breaker ribbon: alongshore × cross-section). Same diagonal flip as gridMesh.
function rectMesh(nx, nz, heightAt, vs) {
  const pos = new Float32Array(nx * nz * (heightAt ? 3 : 2));
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let t = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1), v = vs ? vs[j] : j / (nz - 1);
      if (heightAt) {
        const x = heightAt.x0 + u * heightAt.size;
        const z = heightAt.z0 + v * heightAt.size;
        const o = (j * nx + i) * 3;
        pos[o] = x; pos[o + 1] = heightAt.fn(x, z); pos[o + 2] = z;
      } else {
        pos[(j * nx + i) * 2] = u; pos[(j * nx + i) * 2 + 1] = v;
      }
    }
  }
  // Alternate quad diagonals so steep faces do not stack into one jagged saw.
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      if (((i + j) & 1) === 0) {
        idx[t++] = a; idx[t++] = c; idx[t++] = b;
        idx[t++] = b; idx[t++] = c; idx[t++] = d;
      } else {
        idx[t++] = a; idx[t++] = c; idx[t++] = d;
        idx[t++] = a; idx[t++] = d; idx[t++] = b;
      }
    }
  }
  return { pos: pos, idx: idx };
}

function downhillYaw(world, x, z) {
  const e = 2.5;
  const dx = fieldSample(world, x + e, z) - fieldSample(world, x - e, z);
  const dz = fieldSample(world, x, z + e) - fieldSample(world, x, z - e);
  return Math.atan2(-dx, dz);
}

// A place to stand knee-deep in the lagoon and a way to look from it: clear water ahead with a
// shore beyond it, a wooded bank close on one side and the open sea on the other, and the sun
// behind the shoulder so that the bank is lit and the water is not glare. It is searched for,
// not drawn at random, so the planting that follows is the same whatever it finds.
function findShallows(world, at, sx, sz) {
  let best = null, bs = 0;
  for (let dz = -64; dz <= 64; dz += 4) {
    for (let dx = -64; dx <= 64; dx += 4) {
      const x = at.x + dx, z = at.z + dz, h = fieldSample(world, x, z);
      if (h > -0.2 || h < -0.45) continue;
      for (let k = 0; k < 16; k++) {
        const yaw = k * Math.PI / 8;
        // Along the middle of the frame and each side of it: how far the water runs, and how
        // much dry land stands behind where it ends, the nearer counting for more.
        const run = [0, 0, 0], bank = [0, 0, 0];
        for (let r = 0; r < 3; r++) {
          const fx = Math.sin(yaw + (r - 1) * 0.4), fz = -Math.cos(yaw + (r - 1) * 0.4);
          let shore = false;
          for (let d = 6; d <= 126; d += 6) {
            const g = fieldSample(world, x + fx * d, z + fz * d);
            if (!shore && g < -0.15) run[r] = d;
            else { shore = true; if (g > 0.5) bank[r] += 20 / d; }
          }
        }
        const n = run[0] < run[2] ? 0 : 2;
        if (run[1] < 30 || run[n] < 18 || run[n] > 36 || run[2 - n] < 120) continue;
        const sc = 2.5 - (Math.sin(yaw) * sx - Math.cos(yaw) * sz) * 1.5 - Math.abs(run[1] - 55) / 55 + Math.min(bank[1], 1.5) + Math.min(bank[n], 1.5);
        if (sc > bs) { bs = sc; best = { x: x, z: z, h: h, yaw: yaw }; }
      }
    }
  }
  return best;
}
// Look toward the water across a stretch of sand, not down the long axis of a spit.
// A real strip of sand with the sea a few meters downhill. The random hunt
// misses it: the shelf is only a handful of meters wide.
function findBeach(world) {
  const step = world.step;
  const stride = Math.max(1, (world.res / 180) | 0);
  let best = null, bs = -1e9;
  for (let j = stride; j < world.res - stride; j += stride) {
    for (let i = stride; i < world.res - stride; i += stride) {
      const x = world.org + i * step;
      const z = world.org + j * step;
      const h = fieldSample(world, x, z);
      if (h < 0.3 || h > 0.95) continue;
      const s = fieldSlope(world, x, z);
      if (s < 0.03 || s > 0.26) continue;
      const e = step * 2;
      const dx = fieldSample(world, x + e, z) - fieldSample(world, x - e, z);
      const dz = fieldSample(world, x, z + e) - fieldSample(world, x, z - e);
      const gl = Math.hypot(dx, dz) || 1;
      const fx = -dx / gl, fz = -dz / gl;
      let hit = -1;
      for (let d = 2; d <= 18; d += 2) {
        if (fieldSample(world, x + fx * d, z + fz * d) < -0.02) { hit = d; break; }
      }
      if (hit < 3 || hit > 12) continue;
      const inland = fieldSample(world, x - fx * 8, z - fz * 8);
      if (inland < h + 0.35) continue;
      const sc = (x < -80 ? 3 : 0) + (6 - Math.abs(h - 0.5) * 3) - s * 2 - Math.abs(hit - 5) * 0.08;
      if (sc > bs) { bs = sc; best = { x: x, z: z, h: h, fx: fx, fz: fz, hit: hit }; }
    }
  }
  return best;
}

function hunt(world, rnd, n, score) {
  let best = null, bs = -1e9;
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 640;
    const z = (rnd() - 0.5) * 520;
    const h = fieldSample(world, x, z);
    const s = fieldSlope(world, x, z);
    const sc = score(x, z, h, s);
    if (sc > bs) { bs = sc; best = { x: x, z: z, h: h, s: s, score: sc }; }
  }
  return best && best.score > -10 ? best : null;
}

