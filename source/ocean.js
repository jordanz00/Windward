// 3D Multi-Cascade Spectral Ocean (Tessendorf JONSWAP + Donelan-Banner + Swell).
// Computes true 3D spectral displacement (Dx, Dy, Dz), Jacobian J, displaced slopes
// (sx, sz), whitecap fold, and crest curvature across 3 cascades (180m / 28m / 4.5m)
// packed into a single 6-layer rgba16float 2D array texture.

const OCEAN_N = 128;
const OCEAN_CHOP = 1.15;
const OCEAN_SIZES = [180.0, 28.0, 4.5];
const OCEAN_CHOPS = [1.15, 0.92, 0.50];

const OCEAN_TAP_WGSL = `
fn oceanTapArr(tex: texture_2d_array<f32>, layer: i32, p: vec2<f32>) -> vec4<f32> {
  let q = fract(p) * ${OCEAN_N}.0;
  let i = vec2<i32>(floor(q));
  let f = fract(q);
  let j = (i + 1) & vec2<i32>(${OCEAN_N - 1});
  let k = i & vec2<i32>(${OCEAN_N - 1});
  return mix(
    mix(textureLoad(tex, k, layer, 0), textureLoad(tex, vec2<i32>(j.x, k.y), layer, 0), f.x),
    mix(textureLoad(tex, vec2<i32>(k.x, j.y), layer, 0), textureLoad(tex, j, layer, 0), f.x),
    f.y
  );
}
fn oceanVecWorld(g: vec2<f32>, ang: f32) -> vec2<f32> {
  let cs = cos(ang);
  let sn = sin(ang);
  return vec2<f32>(cs * g.x + sn * g.y, -sn * g.x + cs * g.y);
}
`;

const OCEAN_WGSL = `
struct OceanU {
  time: f32,
  size: f32,
  chop: f32,
  amp: f32,
}
@group(0) @binding(0) var<storage, read> h0s: array<vec2<f32>>;
@group(0) @binding(1) var<storage, read_write> spec: array<vec2<f32>>;
@group(0) @binding(2) var<uniform> U: OceanU;
@group(0) @binding(3) var dispOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var gradOut: texture_storage_2d<rgba16float, write>;

const ON: u32 = 128u;
const ON2: u32 = 16384u;
const OLOG: u32 = 7u;
const TAU: f32 = 6.28318530718;
const GRAV: f32 = 9.81;
const SURF: f32 = 7.4e-5;

fn cmul(a: vec2<f32>, b: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
}
fn brev7(x: u32) -> u32 {
  var v = x & 0xffu;
  v = ((v & 0x55u) << 1u) | ((v & 0xaau) >> 1u);
  v = ((v & 0x33u) << 2u) | ((v & 0xccu) >> 2u);
  v = ((v & 0x0fu) << 4u) | ((v & 0xf0u) >> 4u);
  return (v >> 1u) & 0x7fu;
}
fn kOf(i: u32, size: f32) -> f32 {
  var n = i32(i);
  if (n >= 64) { n = n - 128; }
  return f32(n) * TAU / size;
}
fn omegaOf(k: f32) -> f32 { return sqrt(GRAV * k + SURF * k * k * k); }

@compute @workgroup_size(16, 16)
fn evolve(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let z = id.y;
  if (x >= ON || z >= ON) { return; }
  let idx = z * ON + x;
  let nx = (ON - x) % ON;
  let nz = (ON - z) % ON;
  let h0 = h0s[idx];
  let kv = vec2<f32>(kOf(x, U.size), kOf(z, U.size));
  let klen = length(kv);
  let w = select(0.0, omegaOf(klen), klen > 1e-5);
  // h0 is already conjugate-symmetric, and the old evolve added the partner on
  // top of that, so every component was 2 h0 cos(ωt): a standing wave whose
  // height breathed (swell RMS 0.48 at t=0, 0.25 at t=4). A traveling wave
  // keeps that t=0 height (the rendered open-sea η) and advances +k and -k
  // with opposite phase. Self-inverse bins (DC, Nyquist) stay real.
  let nyq = (nx == x) && (nz == z);
  let half = !nyq && (kv.x > 1.0e-8 || (abs(kv.x) <= 1.0e-8 && kv.y > 0.0));
  let ph = select(w, -w, half) * U.time * select(0.0, 1.0, !nyq);
  let e = vec2<f32>(cos(ph), sin(ph));
  let spun = cmul(h0, e) * 2.0;
  let hSpec = select(vec2<f32>(h0.x * 2.0, 0.0), spun, !nyq);
  spec[idx] = hSpec;
  let invK = select(0.0, 1.0 / klen, klen > 1e-5);
  // Complex-packed horizontal displacement: IFFT(dSpec) = (Dx, Dz) with crest sharpening.
  let dSpec = cmul(vec2<f32>(-kv.y * invK, kv.x * invK), hSpec);
  spec[ON2 + idx] = dSpec;
}

var<workgroup> col: array<vec2<f32>, 128>;

fn butterfly(tid: u32) {
  for (var stage = 0u; stage < OLOG; stage++) {
    workgroupBarrier();
    let span = 1u << (stage + 1u);
    let half = span >> 1u;
    let inGroup = tid & (span - 1u);
    if (inGroup < half) {
      let i0 = tid;
      let i1 = tid + half;
      let ang = TAU * f32(inGroup) / f32(span);
      let w = vec2<f32>(cos(ang), sin(ang));
      let a = col[i0];
      let b = cmul(col[i1], w);
      col[i0] = a + b;
      col[i1] = a - b;
    }
  }
  workgroupBarrier();
}

@compute @workgroup_size(128)
fn ifft_rows(@builtin(workgroup_id) gid: vec3<u32>, @builtin(local_invocation_index) tid: u32) {
  let row = gid.x;
  let base = gid.y * ON2;
  col[tid] = spec[base + row * ON + brev7(tid)];
  butterfly(tid);
  spec[base + row * ON + tid] = col[tid] / f32(ON);
}

@compute @workgroup_size(128)
fn ifft_cols(@builtin(workgroup_id) gid: vec3<u32>, @builtin(local_invocation_index) tid: u32) {
  let c = gid.x;
  let base = gid.y * ON2;
  col[tid] = spec[base + brev7(tid) * ON + c];
  butterfly(tid);
  spec[base + tid * ON + c] = col[tid] / f32(ON);
}

@compute @workgroup_size(16, 16)
fn pack_fields(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let y = id.y;
  if (x >= ON || y >= ON) { return; }
  let xp = (x + 1u) % ON;
  let xm = (x + ON - 1u) % ON;
  let yp = (y + 1u) % ON;
  let ym = (y + ON - 1u) % ON;

  let idx = y * ON + x;
  let h = spec[idx].x * U.amp;
  let hr = spec[y * ON + xp].x * U.amp;
  let hl = spec[y * ON + xm].x * U.amp;
  let hu = spec[yp * ON + x].x * U.amp;
  let hd = spec[ym * ON + x].x * U.amp;

  let dScale = U.chop * U.amp;
  let d0 = spec[ON2 + idx] * dScale;
  let dr = spec[ON2 + y * ON + xp] * dScale;
  let dl = spec[ON2 + y * ON + xm] * dScale;
  let du = spec[ON2 + yp * ON + x] * dScale;
  let dd = spec[ON2 + ym * ON + x] * dScale;

  let inv2e = f32(ON) / (2.0 * U.size);
  let invE2 = (f32(ON) * f32(ON)) / (U.size * U.size);
  let dhdx = (hr - hl) * inv2e;
  let dhdz = (hu - hd) * inv2e;
  let dDxDx = (dr.x - dl.x) * inv2e;
  let dDxDz = (du.x - dd.x) * inv2e;
  let dDzDx = (dr.y - dl.y) * inv2e;
  let dDzDz = (du.y - dd.y) * inv2e;

  let J = (1.0 + dDxDx) * (1.0 + dDzDz) - dDxDz * dDzDx;
  let sx = dhdx / max(1.0 + dDxDx, 0.35);
  let sz = dhdz / max(1.0 + dDzDz, 0.35);
  // Jacobian fold stays for the short cascades, where J actually drops.
  // The 180 m swell's Jacobian bottoms near 0.76, so that test never paints
  // a whitecap, and the crest cell itself is flat (the steepness is on the
  // face). The top of that cascade is h > ~1 m, about 1.5% of texels. Foam
  // there, not in the troughs. Height and horizontal displacement above
  // are unchanged.
  let foldJ = smoothstep(0.76, 0.14, J);
  let fold = max(foldJ, smoothstep(0.82, 1.25, h));
  let curv = clamp(-(hr + hl + hu + hd - 4.0 * h) * invE2 * 0.42, -1.0, 2.5);

  let ip = vec2<i32>(i32(x), i32(y));
  textureStore(dispOut, ip, vec4<f32>(d0.x, h, d0.y, J));
  textureStore(gradOut, ip, vec4<f32>(sx, sz, fold, curv));
}
`;

// Stored foam history and LEAN slope-moment mips. Cascade pack stays on the
// original 6 layers. Layers 6-7 and 8-9 are the two foam ping-pong pairs.
// Layers 10, 11, and 12 hold slope moments for the three cascades.
const OCEAN_HIST_WGSL = `
struct HistU {
  time: f32,
  dt: f32,
  windX: f32,
  windZ: f32,
  srcFoam: f32,
  dstFoam: f32,
  pad0: f32,
  pad1: f32,
}
@group(0) @binding(0) var<uniform> H: HistU;
// Cascade layers 0-5 only. Foam and moment writes land on later layers of the
// same texture, so this view must not include those destination layers.
@group(0) @binding(1) var oceanSrc: texture_2d_array<f32>;
@group(0) @binding(2) var foamNear: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var foamFar: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var mom0: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var mom1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var mom2: texture_storage_2d<rgba16float, write>;
// One source mip of one moment layer. The destination mip is a different view.
@group(0) @binding(7) var momSrc: texture_2d<f32>;
@group(0) @binding(8) var momDst: texture_storage_2d<rgba16float, write>;
// The foam pair being read. The pair being written is bound only as storage.
@group(0) @binding(9) var foamSrc: texture_2d_array<f32>;

const HN: i32 = 128;

fn wrapi(v: i32) -> i32 { return (v % HN + HN) % HN; }

fn oceanSpace(xz: vec2<f32>) -> vec2<f32> {
  let cs = cos(H.pad0);
  let sn = sin(H.pad0);
  return vec2<f32>(xz.x * cs - xz.y * sn, xz.x * sn + xz.y * cs);
}

fn foldAt(layer: i32, xz: vec2<f32>, size: f32) -> f32 {
  let uv = xz / size;
  let q = fract(uv) * 128.0;
  let i = vec2<i32>(floor(q));
  let g = textureLoad(oceanSrc, vec2<i32>(wrapi(i.x), wrapi(i.y)), layer, 0);
  return g.z;
}

// Bilinear read of the previous foam map. A frame step is a fraction of a texel,
// so rounding the wind shift to a whole texel leaves the map standing still.
fn foamTap(layer: i32, p: vec2<f32>) -> f32 {
  let i0 = vec2<i32>(floor(p));
  let f = fract(p);
  let x0 = wrapi(i0.x);
  let y0 = wrapi(i0.y);
  let x1 = wrapi(i0.x + 1);
  let y1 = wrapi(i0.y + 1);
  let a = textureLoad(foamSrc, vec2<i32>(x0, y0), layer, 0).x;
  let b = textureLoad(foamSrc, vec2<i32>(x1, y0), layer, 0).x;
  let c = textureLoad(foamSrc, vec2<i32>(x0, y1), layer, 0).x;
  let d = textureLoad(foamSrc, vec2<i32>(x1, y1), layer, 0).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

@compute @workgroup_size(8, 8)
fn foamStep(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= 128u || id.y >= 128u) { return; }
  let ip = vec2<i32>(i32(id.x), i32(id.y));
  let uv = (vec2<f32>(ip) + vec2<f32>(0.5)) / 128.0;
  let wind = vec2<f32>(H.windX, H.windZ);
  // Near map covers 256 m. Far map covers 1024 m. Both advect downwind and decay in about 1.9 s.
  let nearXZ = (uv - vec2<f32>(0.5)) * 256.0 - wind * H.dt;
  let farXZ = (uv - vec2<f32>(0.5)) * 1024.0 - wind * H.dt;
  // Near map: 256 m / 128 texels = 2 m. Far map: 1024 m / 128 = 8 m.
  let nearPrev = foamTap(0, vec2<f32>(ip) - wind * H.dt / 2.0);
  let farPrev = foamTap(1, vec2<f32>(ip) - wind * H.dt / 8.0);
  // Cascades are stored in the rotated ocean frame. The foam map itself stays in world xz.
  let nearSp = oceanSpace(nearXZ);
  let farSp = oceanSpace(farXZ);
  // A texel is only fed by waves it can hold. The 4.5 m tile under a 2 m texel, or the 28 m
  // tile under an 8 m one, comes back as a dotted grid of foam across the whole sea.
  let nearInj = 0.25 * (foldAt(3, nearSp, 28.0) + foldAt(3, nearSp + vec2<f32>(0.9, 0.3), 28.0)
    + foldAt(3, nearSp + vec2<f32>(-0.3, 0.9), 28.0) + foldAt(3, nearSp - vec2<f32>(0.6, 0.6), 28.0));
  let farInj = 0.5 * (foldAt(1, farSp + vec2<f32>(1.8, 0.7), 180.0) + foldAt(1, farSp - vec2<f32>(1.8, 0.7), 180.0));
  let decay = exp(-H.dt / 1.9);
  let nearFoam = max(nearPrev * decay, smoothstep(0.18, 0.72, nearInj));
  let farFoam = max(farPrev * decay, smoothstep(0.22, 0.78, farInj));
  textureStore(foamNear, ip, vec4<f32>(nearFoam, nearFoam, nearFoam, 1.0));
  textureStore(foamFar, ip, vec4<f32>(farFoam, farFoam, farFoam, 1.0));
}

fn momentOf(layer: i32, ip: vec2<i32>) -> vec4<f32> {
  let g = textureLoad(oceanSrc, vec2<i32>(wrapi(ip.x), wrapi(ip.y)), layer, 0);
  return vec4<f32>(g.x, g.y, g.x * g.x, g.y * g.y);
}

@compute @workgroup_size(8, 8)
fn momentBase(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= 128u || id.y >= 128u) { return; }
  let ip = vec2<i32>(i32(id.x), i32(id.y));
  let keepU = H.pad0 * 0.0;
  textureStore(mom0, ip, momentOf(1, ip) + vec4<f32>(keepU));
  textureStore(mom1, ip, momentOf(3, ip));
  textureStore(mom2, ip, momentOf(5, ip));
}

@compute @workgroup_size(8, 8)
fn momentDown(@builtin(global_invocation_id) id: vec3<u32>) {
  let dim = textureDimensions(momDst);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  let ip = vec2<i32>(i32(id.x), i32(id.y));
  let base = ip * 2;
  let a = textureLoad(momSrc, base, 0);
  let b = textureLoad(momSrc, base + vec2<i32>(1, 0), 0);
  let c = textureLoad(momSrc, base + vec2<i32>(0, 1), 0);
  let d = textureLoad(momSrc, base + vec2<i32>(1, 1), 0);
  textureStore(momDst, ip, (a + b + c + d) * 0.25);
}
`;

function oceanRand(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function oceanGauss(rnd) {
  const u = Math.max(1e-7, rnd());
  const v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * v);
}
function oceanBreve(x, bits) {
  let y = 0;
  for (let i = 0; i < bits; i++) y = (y << 1) | ((x >> i) & 1);
  return y;
}
function oceanIfft2(h0, n) {
  const bits = Math.log2(n) | 0;
  const spec = new Float32Array(h0);
  const col = new Float32Array(n * 2);
  const runAxis = (read, write, count) => {
    for (let g = 0; g < count; g++) {
      for (let tid = 0; tid < n; tid++) {
        const src = read(g, oceanBreve(tid, bits));
        col[tid * 2] = src[0];
        col[tid * 2 + 1] = src[1];
      }
      for (let stage = 0; stage < bits; stage++) {
        const span = 1 << (stage + 1);
        const half = span >> 1;
        const next = new Float32Array(col);
        for (let tid = 0; tid < n; tid++) {
          const inGroup = tid & (span - 1);
          if (inGroup < half) {
            const i0 = tid, i1 = tid + half;
            const ang = Math.PI * 2 * inGroup / span;
            const wr = Math.cos(ang), wi = Math.sin(ang);
            const br = col[i1 * 2] * wr - col[i1 * 2 + 1] * wi;
            const bi = col[i1 * 2] * wi + col[i1 * 2 + 1] * wr;
            next[i0 * 2] = col[i0 * 2] + br;
            next[i0 * 2 + 1] = col[i0 * 2 + 1] + bi;
            next[i1 * 2] = col[i0 * 2] - br;
            next[i1 * 2 + 1] = col[i0 * 2 + 1] - bi;
          }
        }
        col.set(next);
      }
      for (let tid = 0; tid < n; tid++) write(g, tid, col[tid * 2] / n, col[tid * 2 + 1] / n);
    }
  };
  const row = new Float32Array(spec);
  runAxis(
    (g, i) => [spec[g * n * 2 + i * 2], spec[g * n * 2 + i * 2 + 1]],
    (g, i, re, im) => { row[g * n * 2 + i * 2] = re; row[g * n * 2 + i * 2 + 1] = im; },
    n
  );
  runAxis(
    (g, i) => [row[i * n * 2 + g * 2], row[i * n * 2 + g * 2 + 1]],
    (g, i, re, im) => { spec[i * n * 2 + g * 2] = re; spec[i * n * 2 + g * 2 + 1] = im; },
    n
  );
  return spec;
}

// JONSWAP wind sea + Donelan-Banner directional spreading + cos^{2s} swell.
function makeOceanH0(n, size, wind, A, band, target, slopeTarget, seed, tilt) {
  const rnd = oceanRand(seed);
  const h0 = new Float32Array(n * n * 2);
  const g = 9.81;
  const surf = 7.4e-5;
  const wx = wind[0], wz = wind[1];
  const U10 = Math.hypot(wx, wz) || 1;
  const wDir = Math.atan2(wz, wx);
  const fetch = 95000;
  const gamma = 3.3;
  const swellHs = 1.65;
  const swellDir = wDir + 0.18;
  const swellLen = Math.max(band[1] * 0.72, band[0] * 2.1);
  const swellWp = Math.sqrt(g * 2 * Math.PI / swellLen);
  const swellSpread = 42;
  const omegaOf = (k) => Math.sqrt(g * k + surf * k * k * k);
  const dOmegaOf = (k) => (g + 3 * surf * k * k) / (2 * omegaOf(k));
  const wrap = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  const jonswap = (w, wp, alpha, gam) => {
    const sigma = w <= wp ? 0.07 : 0.09;
    const d = (w - wp) / (sigma * wp);
    const r = Math.exp(-0.5 * d * d);
    const q = wp / w;
    const q2 = q * q;
    return alpha * g * g / (w * w * w * w * w) * Math.exp(-1.25 * q2 * q2) * Math.pow(gam, r);
  };
  const donelanBanner = (theta, w, wp) => {
    const ratio = w / wp;
    let beta;
    if (ratio < 0.95) beta = 2.61 * Math.pow(ratio, 1.3);
    else if (ratio < 1.6) beta = 2.28 * Math.pow(ratio, -1.3);
    else beta = Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(ratio * ratio)));
    const sh = 1 / Math.cosh(Math.min(20, Math.max(-20, beta * theta)));
    return beta / (2 * Math.tanh(beta * Math.PI)) * sh * sh;
  };
  const cosSpread = (theta, s) => {
    const q = Math.sqrt(s + 0.25) / (2 * Math.sqrt(Math.PI));
    return q * Math.pow(Math.abs(Math.cos(theta * 0.5)), 2 * s);
  };
  const kOf = (i) => {
    let k = i;
    if (k >= n / 2) k -= n;
    return k * Math.PI * 2 / size;
  };
  const shortCut = 0.0014;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const kx = kOf(x), kz = kOf(z);
      const k2 = kx * kx + kz * kz;
      const o = (z * n + x) * 2;
      if (k2 < 1e-8) { h0[o] = 0; h0[o + 1] = 0; continue; }
      const k = Math.sqrt(k2);
      const lambda = Math.PI * 2 / k;
      if (lambda < band[0] || lambda > band[1]) { h0[o] = 0; h0[o + 1] = 0; continue; }
      const w = omegaOf(k);
      const theta = Math.atan2(kz, kx);
      let Sw = 0;
      if (U10 > 0.1) {
        const alpha = 0.076 * Math.pow(U10 * U10 / (fetch * g), 0.22);
        const wp = 22 * Math.pow(g * g / (U10 * fetch), 1 / 3);
        Sw = jonswap(w, wp, alpha, gamma) * donelanBanner(wrap(theta - wDir), w, wp);
      }
      if (swellHs > 0.001) {
        const gs = 6;
        const hs4 = swellHs * 0.25;
        const alphaS = hs4 * hs4 * 5 * Math.pow(swellWp, 4) / (g * g) * (1 - 0.287 * Math.log(gs));
        Sw += jonswap(w, swellWp, alphaS, gs) * cosSpread(wrap(theta - swellDir), swellSpread);
      }
      Sw *= Math.exp(-k2 * shortCut * shortCut);
      Sw *= dOmegaOf(k) / k;
      Sw *= Math.max(A, 1e-8) * 1e4 * (tilt ? Math.pow(k, tilt) : 1);
      const dk = 2 * Math.PI / size;
      let amp = Math.sqrt(Math.max(Sw, 0)) * dk * 0.5;
      const u = Math.max(0, Math.min(1, (lambda - band[1] * 0.45) / (band[1] * 0.55)));
      amp *= 1 - u * u * (3 - 2 * u);
      h0[o] = oceanGauss(rnd) * amp;
      h0[o + 1] = oceanGauss(rnd) * amp;
    }
  }
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const nx = (n - x) % n, nz = (n - z) % n;
      if (nz * n + nx < z * n + x) continue;
      const o = (z * n + x) * 2;
      const p = (nz * n + nx) * 2;
      h0[p] = h0[o];
      h0[p + 1] = -h0[o + 1];
    }
  }
  h0[0] = 0; h0[1] = 0;
  const spatial = oceanIfft2(h0, n);
  let hs = 0, hn = 0, ss = 0, sn = 0;
  const e = size / n;
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const h = spatial[(z * n + x) * 2];
      hs += h * h; hn++;
      const hr = spatial[(z * n + ((x + 1) % n)) * 2];
      const hl = spatial[(z * n + ((x + n - 1) % n)) * 2];
      const dx = (hr - hl) / (2 * e);
      ss += dx * dx; sn++;
    }
  }
  const hStd = Math.sqrt(hs / hn) || 1;
  const sStd = Math.sqrt(ss / sn) || 1;
  const scale = slopeTarget ? (slopeTarget / sStd) : (target / hStd);
  for (let i = 0; i < h0.length; i++) h0[i] *= scale;
  return h0;
}

function createSpectralOcean(device, oceanMod, oceanLayout, pipes) {
  const OCEAN_LAYERS = 17;
  const OCEAN_MIPS = 8;
  const arrTex = device.createTexture({
    size: [OCEAN_N, OCEAN_N, OCEAN_LAYERS],
    mipLevelCount: OCEAN_MIPS,
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
  });
  const arrView = arrTex.createView({ dimension: '2d-array', baseArrayLayer: 0, arrayLayerCount: OCEAN_LAYERS });
  // History passes sample this cascade view. It stops before the foam and moment layers they write.
  const cascadeView = arrTex.createView({ dimension: '2d-array', baseArrayLayer: 0, arrayLayerCount: 6, baseMipLevel: 0, mipLevelCount: 1 });
  const layerView = (layer, mip) => arrTex.createView({
    dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: mip || 0, mipLevelCount: 1
  });
  const foamSrcView = (srcNear) => arrTex.createView({
    dimension: '2d-array', baseArrayLayer: srcNear, arrayLayerCount: 2, baseMipLevel: 0, mipLevelCount: 1
  });
  const specs = [
    { size: OCEAN_SIZES[0], chop: OCEAN_CHOPS[0], h0: makeOceanH0(OCEAN_N, OCEAN_SIZES[0], [7.5, 1.2], 0.00055, [8.0, 96.0], 0.24, 0, 11) },
    { size: OCEAN_SIZES[1], chop: OCEAN_CHOPS[1], h0: makeOceanH0(OCEAN_N, OCEAN_SIZES[1], [7.5, 1.2], 0.0009, [1.1, 12.0], 0.055, 0, 47, 0.8) },
    { size: OCEAN_SIZES[2], chop: OCEAN_CHOPS[2], h0: makeOceanH0(OCEAN_N, OCEAN_SIZES[2], [7.5, 1.2], 0.0018, [0.09, 1.3], 0, 0.22, 29) }
  ];
  const store = (data) => {
    const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true });
    new Float32Array(b.getMappedRange()).set(data);
    b.unmap();
    return b;
  };
  const cascades = specs.map((sp, i) => {
    const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const dispView = layerView(i * 2, 0);
    const gradView = layerView(i * 2 + 1, 0);
    const bg = groupOf(device, oceanLayout, [
      store(sp.h0),
      store(new Float32Array(OCEAN_N * OCEAN_N * 4)),
      ub,
      dispView,
      gradView
    ]);
    return { size: sp.size, chop: sp.chop, ub, dispView, gradView, bg };
  });
  const histMod = device.createShaderModule({ code: OCEAN_HIST_WGSL });
  const histPipe = (entry) => device.createComputePipeline({
    layout: 'auto',
    compute: { module: histMod, entryPoint: entry }
  });
  const foamPipe = histPipe('foamStep');
  const momPipe = histPipe('momentBase');
  const downPipe = histPipe('momentDown');
  const histU = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const histF = new Float32Array(8);
  let foamFlip = 0;
  let lastOceanT = 0;
  const foamBG = (srcLayer, dstNear, dstFar) => device.createBindGroup({
    layout: foamPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: histU } },
      { binding: 1, resource: cascadeView },
      { binding: 2, resource: layerView(dstNear, 0) },
      { binding: 3, resource: layerView(dstFar, 0) },
      { binding: 9, resource: foamSrcView(srcLayer) }
    ]
  });
  // Foam only ping-pongs two layer pairs. Build both groups once.
  const foamBGs = [foamBG(6, 8, 9), foamBG(8, 6, 7)];
  const momBG = device.createBindGroup({
    layout: momPipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: histU } },
      { binding: 1, resource: cascadeView },
      { binding: 4, resource: layerView(10, 0) },
      { binding: 5, resource: layerView(11, 0) },
      { binding: 6, resource: layerView(12, 0) }
    ]
  });
  // Moment mips read a fixed cascade texture. Cache each downsample bind group.
  const momDownBGs = [];
  for (let layer = 10; layer <= 12; layer++) {
    for (let mip = 1; mip < OCEAN_MIPS; mip++) {
      momDownBGs.push(device.createBindGroup({
        layout: downPipe.getBindGroupLayout(0),
        entries: [
          { binding: 7, resource: layerView(layer, mip - 1) },
          { binding: 8, resource: layerView(layer, mip) }
        ]
      }));
    }
  }
  const u = new Float32Array(4);
  const evolvePass = { timestampWrites: undefined };
  const foamPass = {};
  const mipPass = {};
  function encode(enc, time, ampScale, chopScale, tsWrites, efficiency) {
    const amp = Math.max(0.15, ampScale || 1.0);
    const ch = chopScale != null ? chopScale : 1.0;
    const pace = (efficiency && efficiency.pace) | 0;
    const frame = (efficiency && efficiency.frame) | 0;
    // Cascade index 2 = 4.5 m chop. Under dyn pace ≥1, alternate that cascade;
    // 180 m / 28 m stay every frame so the open sea does not go glassy.
    const skipShort = pace >= 1 && (frame & 1) === 1;
    let p;
    if (tsWrites) { evolvePass.timestampWrites = tsWrites; p = enc.beginComputePass(evolvePass); }
    else p = enc.beginComputePass();
    for (let i = 0; i < cascades.length; i++) {
      if (skipShort && i === 2) continue;
      const c = cascades[i];
      u[0] = time;
      u[1] = c.size;
      // Short cascade (4.5 m) takes extra chop under storm-scaled ch so whitecaps read without
      // over-steepening the 180 m swell. ch≈1 → near identity; ch≈1.7 → ~1.35× on cascade 2.
      const shortBoost = i === 2 ? Math.min(1.4, 0.82 + 0.35 * ch) : 1.0;
      u[2] = c.chop * ch * shortBoost;
      u[3] = amp;
      device.queue.writeBuffer(c.ub, 0, u);
      p.setBindGroup(0, c.bg);
      p.setPipeline(pipes.evolve);
      p.dispatchWorkgroups(OCEAN_N / 16, OCEAN_N / 16);
      p.setPipeline(pipes.ifftRows);
      p.dispatchWorkgroups(OCEAN_N, 2);
      p.setPipeline(pipes.ifftCols);
      p.dispatchWorkgroups(OCEAN_N, 2);
      p.setPipeline(pipes.pack);
      p.dispatchWorkgroups(OCEAN_N / 16, OCEAN_N / 16);
    }
    p.end();
    const dt = Math.min(0.05, Math.max(0.0, time - lastOceanT) || 0.016);
    lastOceanT = time;
    const windX = (efficiency && efficiency.windX) || 2.4;
    const windZ = (efficiency && efficiency.windZ) || 0.6;
    const ang = (efficiency && efficiency.ang) || 0;
    const srcNear = foamFlip ? 8 : 6;
    const dstNear = foamFlip ? 6 : 8;
    const foamWG = OCEAN_N / 8;
    histF[0] = time; histF[1] = dt; histF[2] = windX; histF[3] = windZ;
    histF[4] = srcNear; histF[5] = dstNear; histF[6] = ang; histF[7] = 0;
    device.queue.writeBuffer(histU, 0, histF);
    const hp = enc.beginComputePass(foamPass);
    hp.setPipeline(foamPipe);
    hp.setBindGroup(0, foamBGs[foamFlip]);
    hp.dispatchWorkgroups(foamWG, foamWG);
    hp.setPipeline(momPipe);
    hp.setBindGroup(0, momBG);
    hp.dispatchWorkgroups(foamWG, foamWG);
    hp.end();
    // Moment mips. Each level reads the level above. One pass keeps that order
    // and avoids opening a compute pass per mip.
    let momDownI = 0;
    const dp = enc.beginComputePass(mipPass);
    dp.setPipeline(downPipe);
    for (let layer = 10; layer <= 12; layer++) {
      let dim = OCEAN_N;
      for (let mip = 1; mip < OCEAN_MIPS; mip++) {
        dim = Math.max(1, dim >> 1);
        dp.setBindGroup(0, momDownBGs[momDownI++]);
        dp.dispatchWorkgroups(Math.ceil(dim / 8), Math.ceil(dim / 8));
      }
    }
    dp.end();
    foamFlip = 1 - foamFlip;
  }
  return {
    arrView,
    arrTex,
    cascades,
    encode,
    foamLayer() { return foamFlip ? 6 : 8; }
  };
}
