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
  const arrTex = device.createTexture({
    size: [OCEAN_N, OCEAN_N, 6],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
  });
  const arrView = arrTex.createView({ dimension: '2d-array', baseArrayLayer: 0, arrayLayerCount: 6 });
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
    const dispView = arrTex.createView({ dimension: '2d', baseArrayLayer: i * 2, arrayLayerCount: 1 });
    const gradView = arrTex.createView({ dimension: '2d', baseArrayLayer: i * 2 + 1, arrayLayerCount: 1 });
    const bg = groupOf(device, oceanLayout, [
      store(sp.h0),
      store(new Float32Array(OCEAN_N * OCEAN_N * 4)),
      ub,
      dispView,
      gradView
    ]);
    return { size: sp.size, chop: sp.chop, ub, dispView, gradView, bg };
  });
  const u = new Float32Array(4);
  function encode(enc, time, ampScale, chopScale, tsWrites, efficiency) {
    const amp = Math.max(0.15, ampScale || 1.0);
    const ch = chopScale != null ? chopScale : 1.0;
    const pace = (efficiency && efficiency.pace) | 0;
    const frame = (efficiency && efficiency.frame) | 0;
    // Cascade index 2 = 4.5 m chop. Under dyn pace ≥1, alternate that cascade;
    // 180 m / 28 m stay every frame so the open sea does not go glassy.
    const skipShort = pace >= 1 && (frame & 1) === 1;
    const p = enc.beginComputePass(tsWrites ? { timestampWrites: tsWrites } : undefined);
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
  }
  return {
    arrView,
    cascades,
    encode
  };
}
