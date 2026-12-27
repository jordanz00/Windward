// Real 3D GPU FLIP/PIC Shoreline Fluid Solver + Continuous Multi-Pass SSFR Surface
// + Fine Sea-Mist Spray + Shoreline Anchor Remap (all beaches / coves).
// Crashing SSFR sheet from denser, finer FLIP particles (screen-space fuse, not
// visible spheres), plus Ihmsen-style spray/mist on lip, plunge, and sand impact.
// Long alongshore volume; Tier-B whole-island surf hands off to 3-cascade FFT.

const SHORE_NX = 128;
const SHORE_NZ = 64;
// Active FLIP volume: well past #116's 48×24 stamp and longer than #114's 64×28 —
// a long alongshore crash strip that remaps across beach anchors (Tier B fills gaps).
const FLUID_LU = 96.0;
const FLUID_LV = 32.0;
const FLUID_Y0 = -0.95;
// Vertical headroom for plunging lips (~2.6 m lid). Old 1.90 m clipped breaker arcs.
const FLUID_Y1 = 2.60;
const FLUID_LY = FLUID_Y1 - FLUID_Y0;
const FLUID_MAX_P = 262144;
const FLUID_MAX_SPRAY = 8192;
const FLUID_MAX_GX = 120;
const FLUID_MAX_GY = 30;
const FLUID_MAX_GZ = 56;
const FLUID_MAX_CELLS = FLUID_MAX_GX * FLUID_MAX_GY * FLUID_MAX_GZ;

// Fine overlapping kernels + denser counts. A tight local depth fuse hides
// sphere curvature; a wide SSFR blur sheet and polish pass smear the frame.
// pRad stays large enough that neighboring kernels still overlap after the
// density raise; 0.05-class radii read as isolated glass beads.
// Isolated spray/mist is Ihmsen-style diffuse material: tiny ballistic droplets.
const FLUID_PRESETS = {
  off:  { name: 'off',  particles: 0,      spray: 0,    gx: 0,   gy: 0,  gz: 0,  iters: 0, ssfrScale: 0,    blurRad: 0, pRad: 0.072 },
  low:  { name: 'low',  particles: 110592, spray: 4096, gx: 88,  gy: 24, gz: 44, iters: 5, ssfrScale: 0.78, blurRad: 1, pRad: 0.090 },
  med:  { name: 'med',  particles: 163840, spray: 6144, gx: 104, gy: 26, gz: 48, iters: 7, ssfrScale: 0.90, blurRad: 1, pRad: 0.082 },
  high: { name: 'high', particles: 262144, spray: 8192, gx: 120, gy: 30, gz: 56, iters: 9, ssfrScale: 1.00, blurRad: 1, pRad: 0.074 }
};

function fluidSimWgsl() {
  return `
struct FluidU {
  origin: vec2<f32>,
  lu: f32,
  lv: f32,
  along: vec2<f32>,
  sea: vec2<f32>,
  y0: f32,
  ly: f32,
  time: f32,
  dt: f32,
  amp: f32,
  spd: f32,
  dir: f32,
  frq: f32,
  gx: u32,
  gy: u32,
  gz: u32,
  pCount: u32,
  sprayCount: u32,
  stepSeed: u32,
  windX: f32,
  windZ: f32,
  oldOrigin: vec2<f32>,
  oldAlong: vec2<f32>,
  oldSea: vec2<f32>,
  padA: f32,
  padB: f32,
}
struct Particle {
  posFoam: vec4<f32>,
  velFlag: vec4<f32>,
}
struct SprayP {
  posLife: vec4<f32>,
  velSize: vec4<f32>,
}
struct GridAcc {
  vx: atomic<i32>,
  vy: atomic<i32>,
  vz: atomic<i32>,
  w: atomic<i32>,
}

@group(0) @binding(0) var<uniform> U: FluidU;
@group(0) @binding(1) var<storage, read_write> parts: array<Particle>;
@group(0) @binding(2) var<storage, read_write> sprays: array<SprayP>;
@group(0) @binding(3) var<storage, read_write> acc: array<GridAcc>;
@group(0) @binding(4) var<storage, read_write> gVel: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read_write> gOld: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> pBufA: array<f32>;
@group(0) @binding(7) var<storage, read_write> pBufB: array<f32>;
@group(0) @binding(8) var bedTex: texture_2d<f32>;
@group(0) @binding(9) var oceanArr: texture_2d_array<f32>;
@group(0) @binding(10) var srcW: texture_2d<f32>;
@group(0) @binding(11) var dstW: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var dstS: texture_storage_2d<rgba16float, write>;
${COAST_GRID_WGSL}
@group(0) @binding(13) var<storage, read> coastFlow: array<vec4<f32>>;
@group(0) @binding(14) var<uniform> CGRID: CoastGrid;

const FP_SCALE: f32 = 4096.0;
const INV_FP: f32 = 1.0 / 4096.0;
const BED_NX: f32 = ${SHORE_NX}.0;
const BED_NZ: f32 = ${SHORE_NZ}.0;

${OCEAN_TAP_WGSL}

fn fHash(n: u32) -> f32 {
  var x = n;
  x = (x ^ 61u) ^ (x >> 16u);
  x = x + (x << 3u);
  x = x ^ (x >> 4u);
  x = x * 0x27d4eb2du;
  x = x ^ (x >> 15u);
  return f32(x & 0x00ffffffu) / 16777216.0;
}

fn toWorldXZ(u: f32, v: f32) -> vec2<f32> {
  return U.origin + U.along * u + U.sea * v;
}

fn rotSea(xz: vec2<f32>) -> vec2<f32> {
  let cs = cos(U.dir);
  let sn = sin(U.dir);
  return vec2<f32>(xz.x * cs - xz.y * sn, xz.x * sn + xz.y * cs);
}

// Returns vec3(bed, sDist, shoreExp) from the local high-res bathymetry + exact island SDF.
fn bedInfo(u: f32, v: f32) -> vec3<f32> {
  let fx = clamp(u / U.lu, 0.0, 0.9999) * (BED_NX - 1.0);
  let fz = clamp(v / U.lv, 0.0, 0.9999) * (BED_NZ - 1.0);
  let i0 = i32(floor(fx));
  let j0 = i32(floor(fz));
  let i1 = min(i0 + 1, ${SHORE_NX - 1});
  let j1 = min(j0 + 1, ${SHORE_NZ - 1});
  let tx = fract(fx);
  let tz = fract(fz);
  let a = textureLoad(bedTex, vec2<i32>(i0, j0), 0).xyz;
  let b = textureLoad(bedTex, vec2<i32>(i1, j0), 0).xyz;
  let c = textureLoad(bedTex, vec2<i32>(i0, j1), 0).xyz;
  let d = textureLoad(bedTex, vec2<i32>(i1, j1), 0).xyz;
  return mix(mix(a, b, tx), mix(c, d, tx), tz);
}

fn bedNormalLocal(u: f32, v: f32) -> vec3<f32> {
  let e = 0.45;
  let bx = bedInfo(u + e, v).x - bedInfo(u - e, v).x;
  let bz = bedInfo(u, v + e).x - bedInfo(u, v - e).x;
  return normalize(vec3<f32>(-bx, 2.0 * e, -bz));
}

// Universal phase-locked coastal wave train: matches islandShoreWave() in shaders.js identically
// using world XZ and exact signed shoreline distance sDist so Tier A (3D FLIP) and Tier B
// (whole-island procedural surf) lock crests and troughs with zero seam around all 360 degrees.
fn openWaveAt(u: f32, v: f32, y: f32, bed: f32, sDist: f32, shoreExp: f32) -> vec4<f32> {
  let xz = toWorldXZ(u, v);
  let rSea = rotSea(xz);
  let fft = oceanTapArr(oceanArr, 0, rSea / 180.0);
  let fftChop = oceanTapArr(oceanArr, 2, rSea / 28.0);
  let amp = max(U.amp, 0.25) * clamp(shoreExp, 0.55, 1.05);
  let spd = max(U.spd, 0.4);
  let frq = clamp(U.frq, 0.5, 1.8);
  let D = clamp(-bed, 0.35, 6.0);

  let alongMod = 0.42 * sin(xz.x * 0.041 - xz.y * 0.033)
    + 0.28 * sin(xz.x * 0.073 + xz.y * 0.058 + 1.1)
    + 0.16 * sin(xz.x * 0.118 - xz.y * 0.092 + 2.4);
  let alongMod2 = -0.22 * sin(xz.x * 0.056 + xz.y * 0.047)
    + 0.18 * cos(xz.x * 0.089 - xz.y * 0.071);

  let k1 = 0.44 * frq;
  let w1 = sqrt(9.81 * k1 * tanh(min(k1 * max(D, 1.3), 6.0))) * spd;
  let grp = 0.78 + 0.24 * sin(0.065 * sDist + 0.16 * U.time + alongMod * 0.6);
  // Phase-locked with islandShoreWave crash energy (C∞ cnoidal).
  // Stronger crash energy so plunging lips read on Mac (still C∞ cnoidal, phase-locked Tier B).
  let a1 = 0.78 * amp * grp;
  let ph1 = k1 * sDist + alongMod + w1 * U.time;

  let k2 = 0.66 * frq;
  let w2 = sqrt(9.81 * k2 * tanh(min(k2 * max(D, 1.0), 6.0))) * spd;
  let a2 = 0.18 * amp;
  let ph2 = k2 * sDist + alongMod2 + w2 * U.time + 1.4;

  // Same C∞ cnoidal train as islandShoreWave. No Stokes saw / phase-skew kink.
  // Spectral fft.y is added after so it does not slide the phase; seaward of 12 m
  // smoothly hand off into the multi-cascade FFT open ocean (matches spectralSurf).
  let shoal = smoothstep(18.0, 4.5, sDist) * smoothstep(-0.2, 2.2, sDist);
  let surfW = smoothstep(26.0, 12.0, sDist);
  let c1 = cos(ph1);
  let s1 = sin(ph1);
  let c2 = cos(ph2);
  let s2 = sin(ph2);
  let mCn = mix(1.38, 2.62, shoal);
  let raised = max(0.5 + 0.5 * c1, 1e-4);
  let cn = pow(raised, mCn);
  let etaSwell = a1 * (1.68 * cn - 0.50) + a2 * c2 * 0.42;
  let seaE = clamp(mix(0.32, 1.12, clamp(U.amp, 0.0, 1.0)), 0.32, 1.12);
  let dFade = smoothstep(0.02, 1.6, max(-bed, 0.05));
  let ySpec = (fft.y + fftChop.y * 0.52) * seaE * dFade;
  let etaNear = etaSwell + fft.y * 0.24;
  // Match islandShoreWave crash envelope — prior 1.12 m ceiling killed plunging lips.
  let eta = clamp(mix(ySpec, ySpec * 0.28 + etaNear * 0.94, surfW * 0.88 + 0.12 * smoothstep(14.0, 6.0, sDist)), -0.70, 1.85);

  let relH = clamp((y - bed) / max(eta - bed, 0.35), 0.0, 1.25);
  let orbDecay = mix(0.45, 1.25, relH);
  let dCn = mCn * pow(raised, mCn - 1.0) * (-0.5 * s1);
  // Stronger shoaling orbital so onshore pitch carries through Jacobi projection.
  let vvOrb = -(a1 * 1.68 * dCn * w1 + a2 * w2 * c2 * 0.42) * orbDecay * 1.38 * mix(0.42, 1.0, surfW);
  let vyOrb = -(a1 * w1 * s1 + a2 * w2 * s2) * orbDecay * 1.05 * mix(0.45, 1.0, surfW);
  let crest = smoothstep(0.18, 0.92, cn) * smoothstep(0.8, 13.0, sDist);
  return vec4<f32>(eta, vyOrb, vvOrb, crest);
}

fn cIdx(ix: u32, iy: u32, iz: u32) -> u32 {
  return (iz * U.gy + iy) * U.gx + ix;
}

@compute @workgroup_size(256)
fn seedParts(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= ${FLUID_MAX_P}u) { return; }
  if (i >= U.pCount) {
    parts[i].posFoam = vec4<f32>(-10.0, -10.0, -10.0, 0.0);
    parts[i].velFlag = vec4<f32>(0.0, 0.0, 0.0, -1.0);
    return;
  }
  let h0 = fHash(i * 3u + 17u);
  let h1 = fHash(i * 3u + 31u);
  let h2 = fHash(i * 3u + 59u);
  let u = (0.01 + 0.98 * h0) * U.lu;
  var v = (0.14 + 0.85 * pow(h1, 0.82)) * U.lv;
  var bi = bedInfo(u, v);
  for (var tries = 0; tries < 6; tries++) {
    if (bi.x < 0.03 && bi.y > -0.25) { break; }
    v = clamp(v + 3.0, 0.5, U.lv - 0.35);
    bi = bedInfo(u, v);
  }
  let ow = openWaveAt(u, v, 0.0, bi.x, bi.y, bi.z);
  // Fill toward free surface (not a 0.90 m postage stamp); ~1.35 m column under crests.
  let topY = max(bi.x + 0.06, min(ow.x, U.y0 + U.ly - 0.18));
  let floorY = max(max(bi.x + 0.02, U.y0 + 0.04), topY - 1.35);
  let y = mix(floorY, topY, pow(h2, 0.52));
  let owY = openWaveAt(u, v, y, bi.x, bi.y, bi.z);
  let vv = owY.z * smoothstep(-0.5, 4.0, bi.y);
  let vy = owY.y * smoothstep(-0.5, 4.0, bi.y);
  parts[i].posFoam = vec4<f32>(u, y, v, owY.w * 0.20);
  parts[i].velFlag = vec4<f32>(0.0, vy, vv, 1.0);
}

// Smoothly remap particles into a shifted camera-following shoreline patch frame with zero pop.
@compute @workgroup_size(256)
fn remapParts(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= U.pCount) { return; }
  let pf = parts[i].posFoam;
  let vf = parts[i].velFlag;
  if (vf.w < 0.0) { return; }

  let wxz = U.oldOrigin + U.oldAlong * pf.x + U.oldSea * pf.z;
  let rel = wxz - U.origin;
  let nu = dot(rel, U.along);
  let nv = dot(rel, U.sea);
  if (nu >= 0.4 && nu <= U.lu - 0.4 && nv >= 0.6 && nv <= U.lv - 0.4) {
    let wv = U.oldAlong * vf.x + U.oldSea * vf.z;
    let bi = bedInfo(nu, nv);
    let ny = max(pf.y, bi.x + 0.025);
    parts[i].posFoam = vec4<f32>(nu, ny, nv, pf.w);
    parts[i].velFlag = vec4<f32>(dot(wv, U.along), vf.y, dot(wv, U.sea), vf.w);
  } else {
    let r0 = fHash(i * 11u + U.stepSeed * 17u + 23u);
    let r1 = fHash(i * 11u + U.stepSeed * 31u + 67u);
    let r2 = fHash(i * 11u + U.stepSeed * 53u + 109u);
    let su = (0.015 + 0.97 * r0) * U.lu;
    var sv = (0.20 + 0.78 * pow(r1, 0.85)) * U.lv;
    var bi = bedInfo(su, sv);
    for (var tries = 0; tries < 5; tries++) {
      if (bi.x < 0.02 && bi.y > -0.2) { break; }
      sv = clamp(sv + 3.0, 0.5, U.lv - 0.35);
      bi = bedInfo(su, sv);
    }
    let ow = openWaveAt(su, sv, 0.0, bi.x, bi.y, bi.z);
    let nTop = max(bi.x + 0.06, min(ow.x, 0.90));
    let nFloor = max(max(bi.x + 0.02, U.y0 + 0.04), nTop - 0.58);
    let sy = mix(nFloor, nTop, pow(r2, 0.52));
    let owY = openWaveAt(su, sv, sy, bi.x, bi.y, bi.z);
    parts[i].posFoam = vec4<f32>(su, sy, sv, owY.w * 0.18);
    parts[i].velFlag = vec4<f32>(0.0, owY.y, owY.z, 1.0);
  }
}

@compute @workgroup_size(256)
fn seedSprays(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= ${FLUID_MAX_SPRAY}u) { return; }
  sprays[i].posLife = vec4<f32>(0.0, -50.0, 0.0, 0.0);
  sprays[i].velSize = vec4<f32>(0.0, 0.0, 0.0, 0.025);
}

@compute @workgroup_size(8, 8)
fn clearWet(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let z = id.y;
  if (x >= ${SHORE_NX}u || z >= ${SHORE_NZ}u) { return; }
  let ip = vec2<i32>(i32(x), i32(z));
  let bed = textureLoad(bedTex, ip, 0).x;
  textureStore(dstW, ip, vec4<f32>(select(0.0, 1.0, bed < 0.05), bed, 0.0, 0.0));
  textureStore(dstS, ip, vec4<f32>(0.0, 0.0, 0.0, 0.0));
}

@compute @workgroup_size(256)
fn clearGrid(@builtin(global_invocation_id) id: vec3<u32>) {
  let total = U.gx * U.gy * U.gz;
  let i = id.x;
  if (i >= total) { return; }
  atomicStore(&acc[i].vx, 0);
  atomicStore(&acc[i].vy, 0);
  atomicStore(&acc[i].vz, 0);
  atomicStore(&acc[i].w, 0);
}

@compute @workgroup_size(256)
fn p2g(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= U.pCount) { return; }
  let pf = parts[i].posFoam;
  let vf = parts[i].velFlag;
  if (vf.w < 0.0) { return; }

  let fx = clamp(pf.x / U.lu * f32(U.gx) - 0.5, 0.0, f32(U.gx) - 1.001);
  let fy = clamp((pf.y - U.y0) / U.ly * f32(U.gy) - 0.5, 0.0, f32(U.gy) - 1.001);
  let fz = clamp(pf.z / U.lv * f32(U.gz) - 0.5, 0.0, f32(U.gz) - 1.001);
  let ix = u32(floor(fx));
  let iy = u32(floor(fy));
  let iz = u32(floor(fz));
  let tx = fx - f32(ix);
  let ty = fy - f32(iy);
  let tz = fz - f32(iz);

  let vx = clamp(vf.x, -10.0, 10.0);
  let vy = clamp(vf.y, -10.0, 10.0);
  let vz = clamp(vf.z, -10.0, 10.0);

  for (var dz = 0u; dz < 2u; dz++) {
    let wz = select(1.0 - tz, tz, dz == 1u);
    let cz = min(iz + dz, U.gz - 1u);
    for (var dy = 0u; dy < 2u; dy++) {
      let wy = select(1.0 - ty, ty, dy == 1u);
      let cy = min(iy + dy, U.gy - 1u);
      for (var dx = 0u; dx < 2u; dx++) {
        let wx = select(1.0 - tx, tx, dx == 1u);
        let cx = min(ix + dx, U.gx - 1u);
        let w = wx * wy * wz;
        if (w > 1e-4) {
          let idx = cIdx(cx, cy, cz);
          atomicAdd(&acc[idx].vx, i32(round(vx * w * FP_SCALE)));
          atomicAdd(&acc[idx].vy, i32(round(vy * w * FP_SCALE)));
          atomicAdd(&acc[idx].vz, i32(round(vz * w * FP_SCALE)));
          atomicAdd(&acc[idx].w, i32(round(w * FP_SCALE)));
        }
      }
    }
  }
}

@compute @workgroup_size(4, 4, 4)
fn gridForces(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= U.gx || id.y >= U.gy || id.z >= U.gz) { return; }
  let idx = cIdx(id.x, id.y, id.z);
  let du = U.lu / f32(U.gx);
  let dy = U.ly / f32(U.gy);
  let dv = U.lv / f32(U.gz);
  let u = (f32(id.x) + 0.5) * du;
  let y = U.y0 + (f32(id.y) + 0.5) * dy;
  let v = (f32(id.z) + 0.5) * dv;

  let bi = bedInfo(u, v);
  let bed = bi.x;
  let sDist = bi.y;
  let shoreExp = bi.z;
  let floorY = max(bed, U.y0 + 0.05);

  let isSolid = (y < floorY) || (id.y == 0u) || (sDist < -6.0) || (bed > 1.25);
  let wSum = f32(atomicLoad(&acc[idx].w)) * INV_FP;

  var vel = vec3<f32>(0.0);
  var cType = 0.0; // 0 = AIR, 1 = FLUID, 2 = SOLID
  if (isSolid) {
    cType = 2.0;
  } else if (wSum > 0.025) {
    cType = 1.0;
    let invW = 1.0 / wSum;
    vel = vec3<f32>(
      f32(atomicLoad(&acc[idx].vx)) * INV_FP * invW,
      f32(atomicLoad(&acc[idx].vy)) * INV_FP * invW,
      f32(atomicLoad(&acc[idx].vz)) * INV_FP * invW
    );
    gOld[idx] = vec4<f32>(vel, wSum);

    let ow = openWaveAt(u, v, y, bed, sDist, shoreExp);
    let eqSurf = mix(max(bed + 0.04, 0.0), max(ow.x, -0.05), smoothstep(-0.5, 4.2, sDist));
    let aboveFree = smoothstep(-0.12, 0.06, y - eqSurf);
    vel.y -= 9.81 * aboveFree * U.dt;
    let subDef = max(eqSurf - 0.08 - y, 0.0) * smoothstep(-0.02, -0.32, bed);
    vel.y += min(subDef * 3.8, 1.9) * U.dt;

    // Rim + break-band free-surface couple: interior cells track cnoidal/coast η, not only the outer 9 m.
    let seaRim = smoothstep(U.lv - 9.0, U.lv - 1.2, v);
    let deepRim = smoothstep(10.5, 17.0, sDist);
    let brkCouple = smoothstep(14.0, 4.0, sDist) * smoothstep(-0.5, 2.2, sDist);
    let couple = max(seaRim, max(deepRim * 0.72, brkCouple * 0.85));
    if (couple > 0.01) {
      var targetV = vec3<f32>(0.0, ow.y, ow.z);
      var targetY = ow.x;
      if (CGRID.enabled != 0u && sDist < 34.0) {
        let cp = vec2<i32>(round(coastCoord(CGRID, toWorldXZ(u, v))));
        let flow = coastFlow[coastIndex(CGRID, cp)];
        let w = smoothstep(0.06, 0.24, flow.x) * (1.0 - smoothstep(25.0, 34.0, sDist));
        let worldVel = flow.yz / max(flow.x, 0.06);
        targetV = mix(targetV, vec3<f32>(dot(worldVel, U.along), ow.y, dot(worldVel, U.sea)), w);
        targetY = mix(targetY, bed + flow.x, w);
      }
      let pull = clamp(couple * U.dt * 9.4, 0.0, 0.92);
      vel = mix(vel, targetV, pull);
      let surfErr = targetY - y;
      vel.y += clamp(surfErr, -0.70, 0.95) * couple * U.dt * 6.4;
    }

    // Shoaling, undertow shear & plunging breaker vorticity over the rising beach slope
    let depthAboveBed = max(y - bed, 0.0);
    let bedDrag = smoothstep(0.38, 0.0, depthAboveBed) * smoothstep(12.0, -2.5, sDist);
    vel.x *= max(0.0, 1.0 - bedDrag * U.dt * 3.6);
    vel.z *= max(0.0, 1.0 - bedDrag * U.dt * 3.6);

    let brkBand = smoothstep(0.3, 2.2, sDist) * smoothstep(14.5, 5.2, sDist);
    // Lower-column seaward undertow under shoaling crests drives natural overturning shear (dvz/dy < 0)
    let lowerCol = smoothstep(0.45, 0.06, depthAboveBed) * smoothstep(-0.08, -0.55, bed);
    if (brkBand * lowerCol > 0.01) {
      vel.z += brkBand * lowerCol * (0.45 + 0.55 * ow.w) * 3.6 * U.dt;
    }

    let upperCrest = smoothstep(0.14, 0.44, depthAboveBed) * smoothstep(-0.02, 0.24, y) * smoothstep(2.05, 0.88, y);
    let movingIn = smoothstep(0.25, -1.0, vel.z);
    if (brkBand * upperCrest > 0.01) {
      let curlDrive = brkBand * upperCrest * (0.45 + 0.55 * movingIn) * clamp(U.amp * shoreExp, 0.55, 1.45);
      // Spanwise barrel vorticity boost from P2G neighbors preserves rolling plunging curl on coarse grid
      let ym = select(id.y - 1u, 0u, id.y == 0u);
      let yp = min(id.y + 1u, U.gy - 1u);
      let zm = select(id.z - 1u, 0u, id.z == 0u);
      let zp = min(id.z + 1u, U.gz - 1u);
      let iU = cIdx(id.x, yp, id.z);
      let iD = cIdx(id.x, ym, id.z);
      let iF = cIdx(id.x, id.y, zp);
      let iB = cIdx(id.x, id.y, zm);
      let wU = f32(atomicLoad(&acc[iU].w)) * INV_FP;
      let wD = f32(atomicLoad(&acc[iD].w)) * INV_FP;
      let wF = f32(atomicLoad(&acc[iF].w)) * INV_FP;
      let wB = f32(atomicLoad(&acc[iB].w)) * INV_FP;
      let vzU = select(vel.z, f32(atomicLoad(&acc[iU].vz)) * INV_FP / max(wU, 1e-4), wU > 0.025);
      let vzD = select(vel.z, f32(atomicLoad(&acc[iD].vz)) * INV_FP / max(wD, 1e-4), wD > 0.025);
      let vyF = select(vel.y, f32(atomicLoad(&acc[iF].vy)) * INV_FP / max(wF, 1e-4), wF > 0.025);
      let vyB = select(vel.y, f32(atomicLoad(&acc[iB].vy)) * INV_FP / max(wB, 1e-4), wB > 0.025);
      let omegaX = clamp((vzU - vzD) / (2.0 * dy) - (vyF - vyB) / (2.0 * dv), -6.0, 6.0);
      let rollK = clamp(-omegaX * 0.14, 0.0, 0.9);
      vel.z -= curlDrive * (10.4 + rollK * 3.8) * U.dt;
      let liftMask = smoothstep(-0.35, 0.65, vel.y) * smoothstep(1.18, 0.22, y);
      vel.y += curlDrive * (liftMask * 7.8 + rollK * 2.2 * smoothstep(1.05, 0.35, y)) * U.dt;
    }

    let inSwash = smoothstep(2.8, -0.2, sDist) * smoothstep(-3.8, -0.8, sDist);
    if (inSwash > 0.01 && bed > -0.10) {
      vel.z += 2.9 * inSwash * smoothstep(0.0, 0.34, bed) * U.dt;
    }

    if (depthAboveBed < dy * 1.2) {
      let bn = bedNormalLocal(u, v);
      let vn = dot(vel, bn);
      if (vn < 0.0) { vel -= bn * vn; }
    }
  } else {
    gOld[idx] = vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }
  // Allow plunging lip speed through the pressure solve (old ±6.2 / vy≤3.8 clipped arcs).
  vel = clamp(vel, vec3<f32>(-8.5, -6.5, -9.0), vec3<f32>(8.5, 5.6, 8.5));
  gVel[idx] = vec4<f32>(vel, cType);
  pBufA[idx] = 0.0;
  pBufB[idx] = 0.0;
}

@compute @workgroup_size(4, 4, 4)
fn computeDiv(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= U.gx || id.y >= U.gy || id.z >= U.gz) { return; }
  let idx = cIdx(id.x, id.y, id.z);
  let c = gVel[idx];
  if (c.w < 0.5 || c.w > 1.5) {
    pBufA[idx] = 0.0;
    return;
  }
  let xm = select(id.x - 1u, 0u, id.x == 0u);
  let xp = min(id.x + 1u, U.gx - 1u);
  let ym = select(id.y - 1u, 0u, id.y == 0u);
  let yp = min(id.y + 1u, U.gy - 1u);
  let zm = select(id.z - 1u, 0u, id.z == 0u);
  let zp = min(id.z + 1u, U.gz - 1u);

  let vxL = gVel[cIdx(xm, id.y, id.z)];
  let vxR = gVel[cIdx(xp, id.y, id.z)];
  let vyD = gVel[cIdx(id.x, ym, id.z)];
  let vyU = gVel[cIdx(id.x, yp, id.z)];
  let vzB = gVel[cIdx(id.x, id.y, zm)];
  let vzF = gVel[cIdx(id.x, id.y, zp)];

  let du = U.lu / f32(U.gx);
  let dy = U.ly / f32(U.gy);
  let dv = U.lv / f32(U.gz);

  let uR = select(vxR.x, 0.0, vxR.w > 1.5);
  let uL = select(vxL.x, 0.0, vxL.w > 1.5);
  let vU = select(vyU.y, 0.0, vyU.w > 1.5);
  let vD = select(vyD.y, 0.0, vyD.w > 1.5);
  let wF = select(vzF.z, 0.0, vzF.w > 1.5);
  let wB = select(vzB.z, 0.0, vzB.w > 1.5);

  var div = (uR - uL) / (2.0 * du) + (vU - vD) / (2.0 * dy) + (wF - wB) / (2.0 * dv);
  let dens = gOld[idx].w;
  let activeCells = max(f32(U.gx * U.gy * U.gz) * 0.24, 1.0);
  let restDens = max(4.2, f32(U.pCount) / activeCells * 2.1);
  let comp = clamp(dens - restDens, 0.0, 1.4) * 0.18;
  div = clamp(div - comp, -6.0, 6.0);
  gOld[idx].w = div;
}

@compute @workgroup_size(4, 4, 4)
fn jacobiAtoB(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= U.gx || id.y >= U.gy || id.z >= U.gz) { return; }
  let idx = cIdx(id.x, id.y, id.z);
  let c = gVel[idx];
  if (c.w < 0.5 || c.w > 1.5) {
    pBufB[idx] = 0.0;
    return;
  }
  let xm = select(id.x - 1u, 0u, id.x == 0u);
  let xp = min(id.x + 1u, U.gx - 1u);
  let ym = select(id.y - 1u, 0u, id.y == 0u);
  let yp = min(id.y + 1u, U.gy - 1u);
  let zm = select(id.z - 1u, 0u, id.z == 0u);
  let zp = min(id.z + 1u, U.gz - 1u);

  let du = U.lu / f32(U.gx);
  let dy = U.ly / f32(U.gy);
  let dv = U.lv / f32(U.gz);
  let idx2 = 1.0 / (du * du);
  let idy2 = 1.0 / (dy * dy);
  let idz2 = 1.0 / (dv * dv);

  let iL = cIdx(xm, id.y, id.z);
  let iR = cIdx(xp, id.y, id.z);
  let iD = cIdx(id.x, ym, id.z);
  let iU = cIdx(id.x, yp, id.z);
  let iB = cIdx(id.x, id.y, zm);
  let iF = cIdx(id.x, id.y, zp);

  var rhs = -gOld[idx].w;
  var diag = 0.0;
  if (gVel[iL].w < 1.5) { diag += idx2; rhs += pBufA[iL] * idx2; }
  if (gVel[iR].w < 1.5) { diag += idx2; rhs += pBufA[iR] * idx2; }
  if (gVel[iD].w < 1.5) { diag += idy2; rhs += pBufA[iD] * idy2; }
  if (gVel[iU].w < 1.5) { diag += idy2; rhs += pBufA[iU] * idy2; }
  if (gVel[iB].w < 1.5) { diag += idz2; rhs += pBufA[iB] * idz2; }
  if (gVel[iF].w < 1.5) { diag += idz2; rhs += pBufA[iF] * idz2; }
  pBufB[idx] = select(0.0, rhs / max(diag, 1e-4), diag > 1e-4);
}

@compute @workgroup_size(4, 4, 4)
fn jacobiBtoA(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= U.gx || id.y >= U.gy || id.z >= U.gz) { return; }
  let idx = cIdx(id.x, id.y, id.z);
  let c = gVel[idx];
  if (c.w < 0.5 || c.w > 1.5) {
    pBufA[idx] = 0.0;
    return;
  }
  let xm = select(id.x - 1u, 0u, id.x == 0u);
  let xp = min(id.x + 1u, U.gx - 1u);
  let ym = select(id.y - 1u, 0u, id.y == 0u);
  let yp = min(id.y + 1u, U.gy - 1u);
  let zm = select(id.z - 1u, 0u, id.z == 0u);
  let zp = min(id.z + 1u, U.gz - 1u);

  let du = U.lu / f32(U.gx);
  let dy = U.ly / f32(U.gy);
  let dv = U.lv / f32(U.gz);
  let idx2 = 1.0 / (du * du);
  let idy2 = 1.0 / (dy * dy);
  let idz2 = 1.0 / (dv * dv);

  let iL = cIdx(xm, id.y, id.z);
  let iR = cIdx(xp, id.y, id.z);
  let iD = cIdx(id.x, ym, id.z);
  let iU = cIdx(id.x, yp, id.z);
  let iB = cIdx(id.x, id.y, zm);
  let iF = cIdx(id.x, id.y, zp);

  var rhs = -gOld[idx].w;
  var diag = 0.0;
  if (gVel[iL].w < 1.5) { diag += idx2; rhs += pBufB[iL] * idx2; }
  if (gVel[iR].w < 1.5) { diag += idx2; rhs += pBufB[iR] * idx2; }
  if (gVel[iD].w < 1.5) { diag += idy2; rhs += pBufB[iD] * idy2; }
  if (gVel[iU].w < 1.5) { diag += idy2; rhs += pBufB[iU] * idy2; }
  if (gVel[iB].w < 1.5) { diag += idz2; rhs += pBufB[iB] * idz2; }
  if (gVel[iF].w < 1.5) { diag += idz2; rhs += pBufB[iF] * idz2; }
  pBufA[idx] = select(0.0, rhs / max(diag, 1e-4), diag > 1e-4);
}

@compute @workgroup_size(4, 4, 4)
fn projectVel(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= U.gx || id.y >= U.gy || id.z >= U.gz) { return; }
  let idx = cIdx(id.x, id.y, id.z);
  let c = gVel[idx];
  if (c.w < 0.5 || c.w > 1.5) { return; }

  let xm = select(id.x - 1u, 0u, id.x == 0u);
  let xp = min(id.x + 1u, U.gx - 1u);
  let ym = select(id.y - 1u, 0u, id.y == 0u);
  let yp = min(id.y + 1u, U.gy - 1u);
  let zm = select(id.z - 1u, 0u, id.z == 0u);
  let zp = min(id.z + 1u, U.gz - 1u);

  let pc = pBufA[idx];
  let pL = select(pBufA[cIdx(xm, id.y, id.z)], pc, gVel[cIdx(xm, id.y, id.z)].w > 1.5);
  let pR = select(pBufA[cIdx(xp, id.y, id.z)], pc, gVel[cIdx(xp, id.y, id.z)].w > 1.5);
  let pD = select(pBufA[cIdx(id.x, ym, id.z)], pc, gVel[cIdx(id.x, ym, id.z)].w > 1.5);
  let pU = select(pBufA[cIdx(id.x, yp, id.z)], pc, gVel[cIdx(id.x, yp, id.z)].w > 1.5);
  let pB = select(pBufA[cIdx(id.x, id.y, zm)], pc, gVel[cIdx(id.x, id.y, zm)].w > 1.5);
  let pF = select(pBufA[cIdx(id.x, id.y, zp)], pc, gVel[cIdx(id.x, id.y, zp)].w > 1.5);

  let du = U.lu / f32(U.gx);
  let dy = U.ly / f32(U.gy);
  let dv = U.lv / f32(U.gz);
  var vel = c.xyz - vec3<f32>(
    (pR - pL) / (2.0 * du),
    (pU - pD) / (2.0 * dy),
    (pF - pB) / (2.0 * dv)
  );
  vel = clamp(vel, vec3<f32>(-6.2, -5.2, -6.5), vec3<f32>(6.2, 3.8, 6.2));
  gVel[idx] = vec4<f32>(vel, c.w);
  gOld[idx] = vec4<f32>(vel - gOld[idx].xyz, gOld[idx].w);
}

fn trilinGrid(u: f32, y: f32, v: f32) -> mat2x3<f32> {
  let fx = clamp(u / U.lu * f32(U.gx) - 0.5, 0.0, f32(U.gx) - 1.001);
  let fy = clamp((y - U.y0) / U.ly * f32(U.gy) - 0.5, 0.0, f32(U.gy) - 1.001);
  let fz = clamp(v / U.lv * f32(U.gz) - 0.5, 0.0, f32(U.gz) - 1.001);
  let ix = u32(floor(fx));
  let iy = u32(floor(fy));
  let iz = u32(floor(fz));
  let tx = fx - f32(ix);
  let ty = fy - f32(iy);
  let tz = fz - f32(iz);

  var vPic = vec3<f32>(0.0);
  var vDel = vec3<f32>(0.0);
  var wTot = 0.0;
  for (var dz = 0u; dz < 2u; dz++) {
    let wz = select(1.0 - tz, tz, dz == 1u);
    let cz = min(iz + dz, U.gz - 1u);
    for (var dy = 0u; dy < 2u; dy++) {
      let wy = select(1.0 - ty, ty, dy == 1u);
      let cy = min(iy + dy, U.gy - 1u);
      for (var dx = 0u; dx < 2u; dx++) {
        let wx = select(1.0 - tx, tx, dx == 1u);
        let cx = min(ix + dx, U.gx - 1u);
        let w = wx * wy * wz;
        let idx = cIdx(cx, cy, cz);
        let gv = gVel[idx];
        if (gv.w > 0.5 && gv.w < 1.5) {
          vPic += gv.xyz * w;
          vDel += gOld[idx].xyz * w;
          wTot += w;
        }
      }
    }
  }
  if (wTot > 1e-4) {
    vPic /= wTot;
    vDel /= wTot;
  }
  return mat2x3<f32>(vPic, vDel);
}

fn nbrFluidMass(u: f32, y: f32, v: f32) -> f32 {
  let fx = clamp(u / U.lu * f32(U.gx) - 0.5, 0.0, f32(U.gx) - 1.001);
  let fy = clamp((y - U.y0) / U.ly * f32(U.gy) - 0.5, 0.0, f32(U.gy) - 1.001);
  let fz = clamp(v / U.lv * f32(U.gz) - 0.5, 0.0, f32(U.gz) - 1.001);
  let ix = u32(floor(fx));
  let iy = u32(floor(fy));
  let iz = u32(floor(fz));
  var total = 0.0;
  for (var dz = 0u; dz < 2u; dz++) {
    let cz = min(iz + dz, U.gz - 1u);
    for (var dy = 0u; dy < 2u; dy++) {
      let cy = min(iy + dy, U.gy - 1u);
      for (var dx = 0u; dx < 2u; dx++) {
        let cx = min(ix + dx, U.gx - 1u);
        total += f32(atomicLoad(&acc[cIdx(cx, cy, cz)].w)) * INV_FP;
      }
    }
  }
  return total;
}

@compute @workgroup_size(256)
fn g2pAdvect(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= U.pCount) { return; }
  let pf0 = parts[i].posFoam;
  let vf0 = parts[i].velFlag;
  if (vf0.w < 0.0) { return; }

  var p = pf0.xyz;
  var vel = vf0.xyz;
  var foam = pf0.w;

  let tr = trilinGrid(p.x, p.y, p.z);
  let vPic = tr[0];
  let vDel = tr[1];
  let flipRatio = 0.86;
  // Real-time FLIP plunging wave lip: body rides the divergence-free grid while
  // crest particles detach into a forward-pitching ballistic arc that curls over
  // the hollow face and crashes into the trough and beach sand.
  let bi0 = bedInfo(p.x, p.z);
  let ow0 = openWaveAt(p.x, p.z, p.y, bi0.x, bi0.y, bi0.z);
  let airborne = p.y > ow0.x + 0.07 && p.y > bi0.x + 0.20;
  let ballistic = airborne || vf0.y > 1.35 || vf0.y < -0.95;
  if (ballistic) {
    vel.y -= 9.81 * U.dt;
    // Slight air resistance + onshore wind push on airborne water ligaments
    vel.x = mix(vel.x, U.windX * 0.15, U.dt * 0.35);
    vel.z = mix(vel.z, U.windZ * 0.15, U.dt * 0.35);
  } else {
    vel = mix(vPic, vel + vDel, flipRatio);
  }
  let brk = smoothstep(1.0, 3.0, bi0.y) * smoothstep(13.0, 6.0, bi0.y);
  let skin = smoothstep(-0.04, 0.26, p.y - (ow0.x - 0.22));
  let lipVar = fHash(i * 13u + 7u);
  if (!ballistic && brk * skin > 0.14 && ow0.w > 0.16 && vel.y < 1.85) {
    // Forward-arching plunging lip: vertical lift + onshore pitch from local wave orbital / depth.
    let arcK = clamp(brk * skin * ow0.w * 2.45, 0.28, 1.0);
    let Dloc = max(-bi0.x, 0.35);
    let cWave = sqrt(9.81 * Dloc);
    let pitch = max(-(3.15 + 1.55 * lipVar) * (0.74 + 0.26 * arcK), ow0.z * 1.18 - cWave * (0.58 + 0.42 * ow0.w));
    vel.y = mix(vel.y, (2.35 + 1.65 * lipVar) * arcK + 0.62, 0.72);
    vel.z = min(vel.z, pitch);
    vel.x += (fHash(i * 17u + 3u) - 0.5) * 1.05 * arcK;
  }
  if (p.y > U.y0 + U.ly - 0.18) { vel.y = min(vel.y, 0.0); }
  vel = clamp(vel, vec3<f32>(-8.5, -6.8, -9.2), vec3<f32>(8.5, 5.8, 8.5));

  // Direct beach-slope drainage so thin swash sheets flow smoothly down sand instead of clumping
  let above0 = p.y - bi0.x;
  if (bi0.x > -0.18 && above0 < 0.24 && vel.y < 2.0) {
    let bn0 = bedNormalLocal(p.x, p.z);
    let sandMask = smoothstep(-0.18, 0.05, bi0.x);
    vel.x += bn0.x * 9.81 * sandMask * U.dt;
    vel.z += (max(bn0.z, 0.24) * 9.81 * sandMask + 3.4 * smoothstep(-0.04, 0.18, bi0.x)) * U.dt;
    vel.y -= 9.81 * 0.45 * sandMask * U.dt;
  }

  let mid = p + vel * (0.5 * U.dt);
  let trMid = trilinGrid(mid.x, mid.y, mid.z);
  let vAdv = select(mix(vel, trMid[0], 0.35), vel, ballistic);
  p += vAdv * U.dt;

  let bi = bedInfo(p.x, p.z);
  let bed = bi.x;
  let sDist = bi.y;
  let onSand = smoothstep(-0.18, 0.06, bed);
  let floorY = max(bed + mix(0.03, 0.008, onSand), U.y0 + 0.04);

  var impacted = 0.0;
  // Trough splash-down: plunging lip slams back into the water surface, creating aerated bore + rebound
  if (ballistic && p.y <= ow0.x + 0.06 && vel.y < -0.85) {
    let splashE = clamp((-vel.y - 0.85) * 0.42, 0.0, 1.0);
    impacted = max(impacted, splashE);
    vel.z -= splashE * 1.15;
    vel.x += (lipVar - 0.5) * splashE * 1.3;
    if (lipVar > 0.72) {
      vel.y = 0.75 + splashE * 1.35;
    } else {
      vel.y *= 0.25;
    }
  }
  if (p.y < floorY) {
    p.y = floorY;
    let bn = bedNormalLocal(p.x, p.z);
    let vn = dot(vel, bn);
    if (vn < -0.45) {
      let imp = clamp(-vn * 0.48, 0.0, 1.0);
      impacted = max(impacted, imp);
      // Deflect downward plunge energy into onshore bore surge & lateral fan
      vel.z -= imp * 0.95 * (1.0 - onSand * 0.4);
      vel.x += (lipVar - 0.5) * imp * 1.1;
      // Sand impact throws a short splash crown (trapped-air / Weber-style).
      if (onSand > 0.35 && imp > 0.18) {
        vel.y = max(vel.y, 0.55 + imp * 1.55);
        vel.z -= imp * 0.55;
      }
    }
    if (vn < 0.0) { vel -= bn * vn; }
    let receding = smoothstep(-0.15, 0.35, vel.z);
    let dragRate = mix(mix(0.60, 1.45, onSand), 0.42, receding);
    let drag = exp(-U.dt * dragRate);
    vel.x *= drag;
    vel.z *= drag;
  }
  if (p.y > (U.y0 + U.ly) - 0.12) {
    p.y = (U.y0 + U.ly) - 0.12;
    vel.y = min(vel.y, 0.0);
  }

  // Scale neighborhood cohesion threshold to active particle density so lone droplets dissolve
  // smoothly into wet sand instead of appearing as discrete glassy spheres.
  let activeCells = max(f32(U.gx * U.gy * U.gz) * 0.24, 1.0);
  let densScale = clamp(f32(U.pCount) / activeCells * 0.85, 1.0, 3.2);
  let nbrMass = nbrFluidMass(p.x, p.y, p.z);
  let dryThin = smoothstep(0.32, 0.01, bed);
  let cohesion = clamp(smoothstep(1.9 * densScale, 4.4 * densScale, nbrMass) * mix(1.0, dryThin, onSand), 0.0, 1.0);

  let sp = length(vel);
  let aboveBed = p.y - bed;
  let plunge = smoothstep(0.14, 0.48, aboveBed) * smoothstep(-0.30, -1.4, vel.y) * smoothstep(0.95, 2.9, sp);
  let lipCrest = smoothstep(0.16, 0.52, p.y) * smoothstep(-0.9, -2.4, vel.z) * smoothstep(13.0, 1.0, sDist);
  let bore = smoothstep(0.30, 0.02, aboveBed) * smoothstep(-0.22, 0.26, bed) * smoothstep(0.60, 2.2, sp);
  let foamAdd = (plunge * 3.1 + lipCrest * 2.1 + impacted * 2.4 + bore * 1.95) * U.dt;
  let decayRate = mix(0.46, 0.22, smoothstep(0.28, 0.04, aboveBed));
  foam = clamp(foam * exp(-U.dt * decayRate) + foamAdd, 0.0, 1.0);

  let strandedOnSand = (bed > 0.0 && aboveBed < 0.14 && nbrMass < 3.0 * densScale && vel.z > -0.45)
    || (bed > 0.10 && sp < 0.36 && aboveBed < 0.14);
  let outOfBounds = (p.x < 0.35) || (p.x > U.lu - 0.35)
    || (p.z < 0.4) || (p.z > U.lv - 0.35)
    || (bed > 0.44) || (sDist < -3.6) || (p.y > U.y0 + U.ly - 0.14) || strandedOnSand;
  var outCoh = cohesion;
  if (outOfBounds) {
    let r0 = fHash(i * 7u + U.stepSeed * 13u + 19u);
    let r1 = fHash(i * 7u + U.stepSeed * 29u + 73u);
    let r2 = fHash(i * 7u + U.stepSeed * 43u + 131u);
    let nu = (0.015 + 0.97 * r0) * U.lu;
    let nv = U.lv - 0.5 - r1 * 6.2;
    let nbi = bedInfo(nu, nv);
    let ow = openWaveAt(nu, nv, 0.0, nbi.x, nbi.y, nbi.z);
    let nTop = max(nbi.x + 0.06, min(ow.x, U.y0 + U.ly - 0.18));
    let nFloor = max(max(nbi.x + 0.02, U.y0 + 0.04), nTop - 1.35);
    let ny = mix(nFloor, nTop, pow(r2, 0.52));
    let owY = openWaveAt(nu, nv, ny, nbi.x, nbi.y, nbi.z);
    p = vec3<f32>(nu, ny, nv);
    vel = vec3<f32>(0.0, owY.y, owY.z);
    foam = owY.w * 0.15;
    outCoh = 1.0;
  }

  parts[i].posFoam = vec4<f32>(p, foam);
  parts[i].velFlag = vec4<f32>(vel, outCoh);
}

@compute @workgroup_size(256)
fn stepSprays(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = id.x;
  if (i >= U.sprayCount) { return; }
  var pl = sprays[i].posLife;
  var vs = sprays[i].velSize;

  if (pl.w > 0.0) {
    let isMist = vs.w < 0.0;
    let grav = select(9.81, 3.4, isMist);
    let drag = select(0.45, 1.85, isMist);
    let windK = select(0.32, 0.78, isMist);
    vs.y -= grav * U.dt;
    vs.x = mix(vs.x, U.windX * windK, U.dt * drag);
    vs.z = mix(vs.z, U.windZ * windK, U.dt * drag);
    let lifeRate = select(1.05, 0.68, isMist);
    pl = vec4<f32>(pl.xyz + vs.xyz * U.dt, pl.w - U.dt * lifeRate);
    if (pl.y < -0.35) { pl.w = 0.0; }
  }

  if (pl.w <= 0.0 && U.pCount > 0u) {
    // Probe FLIP particles so lip, plunge, bore, and sand impact burst as spray/mist.
    for (var probe = 0u; probe < 4u; probe++) {
      let pIdx = (i * 11u + U.stepSeed * 97u + probe * 3571u) % U.pCount;
      let pf = parts[pIdx].posFoam;
      let vf = parts[pIdx].velFlag;
      if (vf.w < 0.15) { continue; }
      let sp = length(vf.xyz);
      let bi = bedInfo(pf.x, pf.z);
      let lip = pf.w > 0.28 && pf.y > bi.x + 0.08 && sp > 1.00 && vf.z < -0.35 && bi.y > -1.0 && bi.y < 12.0;
      let plungeImp = (vf.y < -0.70 || pf.w > 0.44) && sp > 1.25 && bi.y > -1.8 && bi.y < 13.0;
      let boreCrash = pf.w > 0.38 && pf.y > bi.x + 0.04 && sp > 1.50 && bi.y > -2.4 && bi.y < 8.0;
      let sandHit = bi.x > -0.10 && pf.y < bi.x + 0.18 && sp > 1.15 && (vf.y < -0.35 || pf.w > 0.30);
      // Torn ligaments: low cohesion + kinetic energy (Ihmsen trapped-air / spray class).
      let torn = vf.w < 0.40 && sp > 1.30 && pf.y > bi.x + 0.10 && pf.w > 0.16;
      if ((lip || plungeImp || boreCrash || sandHit || torn) && pf.y < 1.85) {
        let r0 = fHash(i * 5u + U.stepSeed * 19u + probe * 7u + 11u);
        let r1 = fHash(i * 5u + U.stepSeed * 37u + probe * 13u + 53u);
        let r2 = fHash(i * 5u + U.stepSeed * 61u + probe * 23u + 97u);
        let wxz = toWorldXZ(pf.x, pf.z);
        let isMist = r2 > 0.52;
        let fanX = (r0 - 0.5) * select(2.8, 1.9, isMist);
        let fanZ = select(vf.z * 0.78 - 0.70 - r1 * 1.55, vf.z * 0.45 - 0.38 - r1 * 0.80, isMist);
        let wVelXZ = U.along * (vf.x * 0.85 + fanX) + U.sea * fanZ;
        let wy = max(pf.y + 0.05, bi.x + 0.08);
        let impLift = max(-vf.y, 0.0) * 0.72 + smoothstep(1.2, 3.8, sp) * 1.2;
        let wvy = select(1.55 + r1 * 2.25 + impLift, 0.80 + r1 * 1.30 + impLift * 0.48, isMist);
        let life = select(0.34 + r1 * 0.48, 0.58 + r1 * 0.68, isMist);
        // Positive size = tiny ballistic splash droplet; negative size = soft sea-mist plume.
        let sz = select(0.009 + r0 * 0.012, -(0.038 + r0 * 0.048), isMist);
        pl = vec4<f32>(wxz.x, wy, wxz.y, life);
        vs = vec4<f32>(wVelXZ.x, wvy, wVelXZ.y, sz);
        break;
      }
    }
  }
  sprays[i].posLife = pl;
  sprays[i].velSize = vs;
}

@compute @workgroup_size(8, 8)
fn updateWet(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let z = id.y;
  if (x >= ${SHORE_NX}u || z >= ${SHORE_NZ}u) { return; }
  let ip = vec2<i32>(i32(x), i32(z));
  let u = (f32(x) + 0.5) / BED_NX * U.lu;
  let v = (f32(z) + 0.5) / BED_NZ * U.lv;
  let bi = textureLoad(bedTex, ip, 0).xyz;
  let bed = bi.x;
  let wet0 = textureLoad(srcW, ip, 0);

  let gx = min(u32(floor(u / U.lu * f32(U.gx))), U.gx - 1u);
  let gz = min(u32(floor(v / U.lv * f32(U.gz))), U.gz - 1u);
  let dy = U.ly / f32(U.gy);
  var topY = bed;
  var colW = 0.0;
  var meanV = vec2<f32>(0.0);
  var maxSp = 0.0;
  var colMass = 0.0;
  for (var iy = 0u; iy < U.gy; iy++) {
    let idx = cIdx(gx, iy, gz);
    let gv = gVel[idx];
    let mass = f32(atomicLoad(&acc[idx].w)) * INV_FP;
    let yCell = U.y0 + (f32(iy) + 0.5) * dy;
    if (yCell >= bed - dy * 0.5 && mass > 0.15) {
      colMass += mass;
    }
    if (gv.w > 0.5 && gv.w < 1.5) {
      topY = max(topY, yCell + 0.5 * dy);
      colW += 1.0;
      meanV += vec2<f32>(gv.x, gv.z);
      maxSp = max(maxSp, length(gv.xyz));
    }
  }
  var hCol = max(topY - bed, 0.0);
  if (colW > 0.0) { meanV /= colW; } else { hCol = 0.0; }
  if (hCol < 0.04 && colMass > 0.55 && bed > -0.15 && bed < 0.36) {
    hCol = max(hCol, min(colMass * 0.025, 0.08));
  }
  let wVel = U.along * meanV.x + U.sea * meanV.y;
  let foamCol = clamp(smoothstep(1.0, 3.4, maxSp) * smoothstep(0.015, 0.14, hCol) + smoothstep(0.7, 2.8, colMass) * smoothstep(-0.08, 0.12, bed) * 0.45, 0.0, 1.0);

  // Wet sand dries over about 28 s. Stranded foam residue lives about 5 s.
  var wet = wet0.x * exp(-U.dt / 28.0);
  if (hCol > 0.012) { wet = max(wet, smoothstep(0.01, 0.09, hCol)); }
  if (bed < 0.0) { wet = 1.0; }
  let stepW = vec2<i32>(i32(round(wVel.x * U.dt * BED_NX / max(U.lu, 1.0))), i32(round(wVel.y * U.dt * BED_NZ / max(U.lv, 1.0))));
  let adv = textureLoad(srcW, clamp(ip - stepW, vec2<i32>(0), vec2<i32>(i32(BED_NX) - 1, i32(BED_NZ) - 1)), 0);
  var groundFoam = max(wet0.z, adv.z) * exp(-U.dt / 5.0);
  if (bed > -0.15 && hCol > 0.012 && hCol < 0.32) {
    groundFoam = max(groundFoam, foamCol * 0.82);
  }
  // Residue decays on the 5 s clock even while the sand is still wet.

  textureStore(dstS, ip, vec4<f32>(hCol, wVel.x, wVel.y, foamCol));
  textureStore(dstW, ip, vec4<f32>(wet, bed, groundFoam, length(wVel)));
}

@compute @workgroup_size(8, 8)
fn copyWet(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = id.x;
  let z = id.y;
  if (x >= ${SHORE_NX}u || z >= ${SHORE_NZ}u) { return; }
  let ip = vec2<i32>(i32(x), i32(z));
  textureStore(dstW, ip, textureLoad(srcW, ip, 0));
}
`;
}

function fluidSsfrWgsl(msaaSamples, acesOn) {
  const depthType = msaaSamples > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d';
  const aces = !!acesOn;
  return `
// AgX stays the spray display curve. ?aces=1 compiles the Hill fit in beside it.
const ACES_ON: bool = ${aces ? 'true' : 'false'};

struct FrameMin {
  viewProj: mat4x4<f32>,
  invViewProj: mat4x4<f32>,
  reflVP: mat4x4<f32>,
  camPos: vec3<f32>,
  time: f32,
  sunDir: vec3<f32>,
  under: f32,
  sunCol: vec3<f32>,
  exposure: f32,
  horiz: vec3<f32>,
  tanHalf: f32,
  right: vec3<f32>,
  aspect: f32,
  upv: vec3<f32>,
  clipBelow: f32,
  fwd: vec3<f32>,
  steps: f32,
  reflPos: vec3<f32>,
  cloudOct: f32,
  gridO: vec2<f32>,
  cover: f32,
  camDamp: f32,
  res: vec2<f32>,
  reflOn: f32,
  pad0: f32,
}
struct SplatU {
  origin: vec2<f32>,
  lu: f32,
  lv: f32,
  along: vec2<f32>,
  sea: vec2<f32>,
  pRad: f32,
  ssfrW: f32,
  ssfrH: f32,
  blurRad: f32,
}
struct Particle {
  posFoam: vec4<f32>,
  velFlag: vec4<f32>,
}
struct SprayP {
  posLife: vec4<f32>,
  velSize: vec4<f32>,
}

@group(0) @binding(0) var<uniform> F: FrameMin;
@group(1) @binding(0) var<uniform> S: SplatU;
@group(1) @binding(1) var<storage, read> parts: array<Particle>;
@group(1) @binding(2) var<storage, read> sprays: array<SprayP>;
@group(1) @binding(3) var sceneDepth: ${depthType};

struct SplatV {
  @builtin(position) clip: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) worldC: vec3<f32>,
  @location(2) info: vec4<f32>, // radH, foam, speed, edgeFade
  @location(3) radV: f32,
}

@vertex fn vsSplat(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SplatV {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let c = quad[vi];
  let pf = parts[ii].posFoam;
  let vf = parts[ii].velFlag;
  var o: SplatV;
  o.uv = c;
  let coh = vf.w;
  // Soft immersion fade (F.under is continuous immersion); avoid a binary under cut.
  if (coh < 0.10 || F.under > 0.88) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.worldC = vec3<f32>(0.0);
    o.info = vec4<f32>(0.0);
    o.radV = 0.0;
    return o;
  }
  let wxz = S.origin + S.along * pf.x + S.sea * pf.z;
  let worldC = vec3<f32>(wxz.x, pf.y, wxz.y);
  let dist = dot(worldC - F.camPos, F.fwd);
  // Soft near/far LOD bands — hard 1.3 / 230 cuts made the sheet pop when approaching
  // from altitude or any angle. Cull only past the fade floor/ceiling.
  let nearFade = smoothstep(0.55, 2.8, dist);
  let farFade = smoothstep(360.0, 140.0, dist);
  let rangeFade = nearFade * farFade;
  if (rangeFade < 0.01 || dist < 0.35) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.worldC = vec3<f32>(0.0);
    o.info = vec4<f32>(0.0);
    o.radV = 0.0;
    return o;
  }
  // Overlapping oblate kernels. Density carries thickness; blur removes sphere curvature.
  let baseR = min(S.pRad * mix(0.88, 1.06, coh) * (1.0 + clamp(dist * 0.0032, 0.0, 0.28)), dist * 0.022);
  // Phase A: flatter kernels on the wash tip so SSFR reads as a sheet into wet sand.
  let thinSwash = smoothstep(0.24, 0.02, abs(pf.y));
  let radH = baseR * 1.60;
  let radV = baseR * mix(0.60, 0.30, thinSwash);
  let wp = worldC + F.right * (c.x * radH) + F.upv * (c.y * radV);
  o.clip = F.viewProj * vec4<f32>(wp, 1.0);
  o.worldC = worldC;
  let edgeU = smoothstep(0.5, 8.5, pf.x) * smoothstep(S.lu - 0.5, S.lu - 8.5, pf.x);
  let edgeV = smoothstep(S.lv - 0.5, S.lv - 8.5, pf.z);
  let underFade = 1.0 - smoothstep(0.45, 0.82, F.under);
  let speed = clamp(length(vf.xyz) * 0.22, 0.0, 1.5);
  o.info = vec4<f32>(radH, pf.w, speed, edgeU * edgeV * coh * rangeFade * underFade);
  o.radV = radV;
  return o;
}

struct SplatOut {
  @builtin(frag_depth) zNdc: f32,
  @location(0) linZ: f32,
  @location(1) attr: vec4<f32>,
}

@fragment fn fsSplat(in: SplatV) -> SplatOut {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0 || in.info.w < 0.01) { discard; }
  let radH = in.info.x;
  let radV = in.radV;
  // Flat billboard depth. A hemisphere offset (nz) reads as a field of water spheres.
  let wSurf = in.worldC + F.right * (in.uv.x * radH) + F.upv * (in.uv.y * radV);
  let cp = F.viewProj * vec4<f32>(wSurf, 1.0);
  if (cp.w <= 0.05) { discard; }
  let zNdc = cp.z / cp.w;
  if (zNdc < 0.0 || zNdc >= 1.0) { discard; }
  let uvFull = in.clip.xy / vec2<f32>(S.ssfrW, S.ssfrH);
  let pxScene = vec2<i32>(clamp(uvFull * F.res, vec2<f32>(0.0), F.res - 1.0));
  let scZ = textureLoad(sceneDepth, pxScene, 0);
  if (zNdc >= scZ) { discard; }
  var res: SplatOut;
  res.zNdc = zNdc;
  res.linZ = cp.w;
  res.attr = vec4<f32>(in.info.y, in.info.z, in.info.w, 1.0);
  return res;
}

@vertex fn vsThick(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SplatV {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let c = quad[vi];
  let pf = parts[ii].posFoam;
  let vf = parts[ii].velFlag;
  var o: SplatV;
  o.uv = c;
  let coh = vf.w;
  if (coh < 0.10 || F.under > 0.88) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.worldC = vec3<f32>(0.0);
    o.info = vec4<f32>(0.0);
    o.radV = 0.0;
    return o;
  }
  let wxz = S.origin + S.along * pf.x + S.sea * pf.z;
  let worldC = vec3<f32>(wxz.x, pf.y, wxz.y);
  let dist = dot(worldC - F.camPos, F.fwd);
  let nearFade = smoothstep(0.55, 2.8, dist);
  let farFade = smoothstep(360.0, 140.0, dist);
  let rangeFade = nearFade * farFade;
  if (rangeFade < 0.01 || dist < 0.35) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.worldC = vec3<f32>(0.0);
    o.info = vec4<f32>(0.0);
    o.radV = 0.0;
    return o;
  }
  let baseR = min(S.pRad * 1.20 * mix(0.88, 1.06, coh) * (1.0 + clamp(dist * 0.0032, 0.0, 0.28)), dist * 0.024);
  let thinSwash = smoothstep(0.24, 0.02, abs(pf.y));
  let radH = baseR * 1.64;
  let radV = baseR * mix(0.62, 0.32, thinSwash);
  let wp = worldC + F.right * (c.x * radH) + F.upv * (c.y * radV);
  o.clip = F.viewProj * vec4<f32>(wp, 1.0);
  o.worldC = worldC;
  let edgeU = smoothstep(0.5, 8.5, pf.x) * smoothstep(S.lu - 0.5, S.lu - 8.5, pf.x);
  let edgeV = smoothstep(S.lv - 0.5, S.lv - 8.5, pf.z);
  let underFade = 1.0 - smoothstep(0.45, 0.82, F.under);
  o.info = vec4<f32>(baseR, pf.w, 0.0, edgeU * edgeV * coh * rangeFade * underFade);
  o.radV = radV;
  return o;
}

@fragment fn fsThick(in: SplatV) -> @location(0) vec4<f32> {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0 || in.info.w < 0.01) { discard; }
  let cp = F.viewProj * vec4<f32>(in.worldC, 1.0);
  if (cp.w <= 0.05) { discard; }
  let zNdc = cp.z / cp.w;
  let uvFull = in.clip.xy / vec2<f32>(S.ssfrW, S.ssfrH);
  let pxScene = vec2<i32>(clamp(uvFull * F.res, vec2<f32>(0.0), F.res - 1.0));
  let scZ = textureLoad(sceneDepth, pxScene, 0);
  if (zNdc >= scZ) { discard; }
  let k = (1.0 - r2);
  // Broad kernel so neighboring particles merge into one sheet instead of beads.
  let w = k * (0.42 + 0.58 * k);
  let thick = w * in.info.x * 0.78;
  return vec4<f32>(thick, thick * in.info.y, thick * in.info.w, w);
}

struct SprayV {
  @builtin(position) clip: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) alpha: f32,
  @location(2) dist: f32,
  @location(3) foam: f32,
  @location(4) viewDir: vec3<f32>,
}

@vertex fn vsSpray(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SprayV {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let c = quad[vi];
  let pl = sprays[ii].posLife;
  let vs = sprays[ii].velSize;
  var o: SprayV;
  o.uv = c;
  o.foam = 0.0;
  o.viewDir = vec3<f32>(0.0, 0.0, -1.0);
  if (pl.w <= 0.01 || F.under > 0.65) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.alpha = 0.0;
    o.dist = 0.0;
    return o;
  }
  let toP = pl.xyz - F.camPos;
  let d = dot(toP, F.fwd);
  if (d < 0.75 || d > 195.0) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.alpha = 0.0;
    o.dist = 0.0;
    return o;
  }
  let isMist = vs.w < 0.0;
  let rawSz = abs(vs.w);
  let age = clamp(1.0 - pl.w * select(1.4, 0.9, isMist), 0.0, 1.0);
  let lifeFade = smoothstep(0.0, 0.16, pl.w) * smoothstep(0.0, 0.10, age + 0.08);
  // Ballistic liquid droplets stretch along projected screen-space velocity; sea-mist expands softly.
  let vxS = dot(vs.xyz, F.right);
  let vyS = dot(vs.xyz, F.upv);
  let vLenS = length(vec2<f32>(vxS, vyS));
  var axA = F.right;
  var axB = F.upv;
  if (!isMist && vLenS > 0.25) {
    let dirS = vec2<f32>(vxS, vyS) / vLenS;
    axA = F.right * dirS.x + F.upv * dirS.y;
    axB = -F.right * dirS.y + F.upv * dirS.x;
  }
  let capRad = select(d * 0.0042, d * 0.011, isMist);
  let rad = min(rawSz * (1.0 + age * select(0.18, 0.42, isMist)), capRad);
  let stretch = select(clamp(1.0 + vLenS * 0.38, 1.0, 2.9), 1.15, isMist);
  let wp = pl.xyz + axA * (c.x * rad * stretch) + axB * (c.y * rad * select(0.75, 0.85, isMist));
  o.clip = F.viewProj * vec4<f32>(wp, 1.0);
  o.alpha = lifeFade * select(0.82, 0.42, isMist) * smoothstep(200.0, 18.0, d);
  o.dist = d;
  // foam channel encodes mist class (1.0 = sea-mist wisp, 0.0 = crisp ballistic droplet streak)
  o.foam = select(0.0, 1.0, isMist);
  o.viewDir = normalize(toP);
  return o;
}

// Spray module is compiled alone. AgX matches tonemap() in the island shader.
fn agxCurve(v: vec3<f32>) -> vec3<f32> {
  let x2 = v * v;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
}
fn agxTonemap(color: vec3<f32>) -> vec3<f32> {
  let inset = mat3x3<f32>(
    vec3<f32>(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3<f32>(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3<f32>(0.0482516061458583, 0.101439036467562, 0.811302368396859)
  );
  let outset = mat3x3<f32>(
    vec3<f32>(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3<f32>(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3<f32>(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405)
  );
  let rec2020 = mat3x3<f32>(
    vec3<f32>(0.6274, 0.0691, 0.0164),
    vec3<f32>(0.3293, 0.9195, 0.0880),
    vec3<f32>(0.0433, 0.0113, 0.8956)
  );
  let rec709 = mat3x3<f32>(
    vec3<f32>(1.6605, -0.1246, -0.0182),
    vec3<f32>(-0.5876, 1.1329, -0.1006),
    vec3<f32>(-0.0728, -0.0083, 1.1187)
  );
  var mapped = inset * (rec2020 * max(color, vec3<f32>(0.0)));
  mapped = clamp(log2(max(mapped, vec3<f32>(1e-10))), vec3<f32>(-12.47393), vec3<f32>(4.026069));
  mapped = (mapped + 12.47393) / 16.5;
  mapped = agxCurve(mapped);
  mapped = rec709 * pow(max(outset * mapped, vec3<f32>(0.0)), vec3<f32>(2.2));
  return clamp(mapped, vec3<f32>(0.0), vec3<f32>(1.0));
}
// Hill fit of ACES (BakingLab). Matches acesHill() in the island shader.
fn acesHill(color: vec3<f32>) -> vec3<f32> {
  let acesIn = mat3x3<f32>(
    vec3<f32>(0.59719, 0.07600, 0.02840),
    vec3<f32>(0.35458, 0.90834, 0.13383),
    vec3<f32>(0.04823, 0.01566, 0.83777)
  );
  let acesOut = mat3x3<f32>(
    vec3<f32>(1.60475, -0.10208, -0.00327),
    vec3<f32>(-0.53108, 1.10813, -0.07276),
    vec3<f32>(-0.07367, -0.00605, 1.07602)
  );
  let v = acesIn * max(color, vec3<f32>(0.0));
  let num = v * (v + vec3<f32>(0.0245786)) - vec3<f32>(0.000090537);
  let den = v * (vec3<f32>(0.983729) * v + vec3<f32>(0.4329510)) + vec3<f32>(0.238081);
  return clamp(acesOut * (num / den), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment fn fsSpray(in: SprayV) -> @location(0) vec4<f32> {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0 || in.alpha < 0.01) { discard; }
  let pxScene = vec2<i32>(clamp(in.clip.xy, vec2<f32>(0.0), F.res - 1.0));
  let scZ = textureLoad(sceneDepth, pxScene, 0);
  if (in.clip.z >= scZ) { discard; }
  let isMist = in.foam > 0.5;
  let core = select(exp(-r2 * 4.4), exp(-r2 * 2.6), isMist) * (1.0 - r2 * r2);
  // Physical Mie forward-scatter backlit glow + sun diffuse + sky ambient fill
  let mu = max(dot(in.viewDir, F.sunDir), 0.0);
  let mie = pow(mu, 5.0) * 1.35 + pow(mu, 18.0) * 1.15;
  let sunVis = smoothstep(-0.04, 0.14, F.sunDir.y);
  let skyFill = F.horiz * mix(0.68, 0.58, in.foam) * (0.55 + 0.45 * sunVis);
  let sunLit = F.sunCol * (0.48 + mie * mix(0.65, 1.05, in.foam)) * sunVis;
  let tint = mix(vec3<f32>(0.88, 0.95, 0.96), vec3<f32>(0.96, 0.98, 0.99), in.foam);
  // Linear HDR. The frame is graded once after spray is in the composite.
  let hdr = (skyFill + sunLit * 0.72) * tint;
  return vec4<f32>(hdr, clamp(core * in.alpha, 0.0, 0.88));
}

// Free droplets. The body of the water stays the one mesh. These are the
// particles a height cannot hold: the lip, the bore, and the thin wash.
@vertex fn vsBreak(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> SprayV {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
  );
  let c = quad[vi];
  var o: SprayV;
  o.uv = c;
  o.foam = 0.0;
  o.viewDir = vec3<f32>(0.0, 0.0, -1.0);
  let n = arrayLength(&parts);
  let ii = inst * 6u;
  if (ii >= n || F.under > 0.82) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.alpha = 0.0;
    o.dist = 0.0;
    return o;
  }
  let pf = parts[ii].posFoam;
  let vf = parts[ii].velFlag;
  let spd = length(vf.xyz);
  let foam0 = clamp(pf.w, 0.0, 1.0);
  // The lip is the throw and the fall. The wash is the sheet on the sand.
  let lip = vf.y > 1.2 || vf.y < -0.9;
  let wash = pf.y > -0.04 && pf.y < 0.22 && spd > 0.5 && foam0 > 0.25;
  if (!(vf.w > 0.08 && pf.y > -0.08 && (lip || wash))) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.alpha = 0.0;
    o.dist = 0.0;
    return o;
  }
  let wxz = S.origin + S.along * pf.x + S.sea * pf.z;
  let world = vec3<f32>(wxz.x, pf.y, wxz.y);
  let d = dot(world - F.camPos, F.fwd);
  let far = smoothstep(150.0, 18.0, d);
  if (d < 0.6 || far < 0.02) {
    o.clip = vec4<f32>(2.0, 2.0, 2.0, 1.0);
    o.alpha = 0.0;
    o.dist = 0.0;
    return o;
  }
  let foam = foam0;
  let lod = smoothstep(55.0, 16.0, d);
  let air = smoothstep(0.4, 1.6, abs(vf.y));
  let rad = min(mix(0.16, 0.36, air), d * 0.035) * lod;
  let flat = mix(0.7, 0.95, air);
  let wp = world + F.right * (c.x * rad) + F.upv * (c.y * rad * flat);
  o.clip = F.viewProj * vec4<f32>(wp, 1.0);
  o.alpha = (0.78 + 0.16 * foam) * far * lod * clamp(vf.w, 0.0, 1.0);
  o.dist = d;
  // The throwing lip stays water. White is the wash on the sand.
  o.foam = select(foam, foam * 0.2, lip);
  return o;
}

@fragment fn fsBreak(in: SprayV) -> @location(0) vec4<f32> {
  let r2 = dot(in.uv, in.uv);
  if (r2 > 1.0 || in.alpha < 0.02) { discard; }
  let pxScene = vec2<i32>(clamp(in.clip.xy, vec2<f32>(0.0), F.res - 1.0));
  let scZ = textureLoad(sceneDepth, pxScene, 0);
  if (in.clip.z >= scZ) { discard; }
  let core = exp(-r2 * 2.6);
  let foam = clamp(in.foam, 0.0, 1.0);
  let water = vec3<f32>(0.42, 0.62, 0.58);
  let white = vec3<f32>(0.94, 0.97, 0.96);
  let sunLift = clamp(F.sunDir.y * 1.4 + 0.4, 0.35, 1.15);
  let col = mix(water, white, smoothstep(0.2, 0.8, foam)) * sunLift;
  return vec4<f32>(col, core * in.alpha * (1.0 - r2));
}
`;
}

function fluidBlurWgsl() {
  return `
struct BlurU {
  dirX: i32,
  dirY: i32,
  rad: i32,
  w: i32,
  h: i32,
  stride: i32,
  pad1: i32,
  pad2: i32,
}
@group(0) @binding(0) var<uniform> B: BlurU;
@group(0) @binding(1) var srcZ: texture_2d<f32>;
@group(0) @binding(2) var srcA: texture_2d<f32>;
@group(0) @binding(3) var srcT: texture_2d<f32>;
@group(0) @binding(4) var dstZ: texture_storage_2d<r32float, write>;
@group(0) @binding(5) var dstA: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var dstT: texture_storage_2d<rgba16float, write>;

// Narrow-range depth fuse. Empty silhouette pixels stay empty so thickness
// cannot bleed a hazy halo around the crashing sheet. Samples closer than the
// depth threshold are dropped; samples farther than the range are clamped to
// depth + mu, following the Truong–Yuksel narrow-range rule.
@compute @workgroup_size(8, 8)
fn blurAxis(@builtin(global_invocation_id) id: vec3<u32>) {
  let x = i32(id.x);
  let y = i32(id.y);
  if (x >= B.w || y >= B.h) { return; }
  let ip = vec2<i32>(x, y);
  let z0 = textureLoad(srcZ, ip, 0).x;
  let a0 = textureLoad(srcA, ip, 0);
  let t0 = textureLoad(srcT, ip, 0);
  if (z0 <= 0.001) {
    textureStore(dstZ, ip, vec4<f32>(0.0, 0.0, 0.0, 0.0));
    textureStore(dstA, ip, vec4<f32>(0.0, 0.0, 0.0, 0.0));
    textureStore(dstT, ip, vec4<f32>(0.0, 0.0, 0.0, 0.0));
    return;
  }
  // The preset locks the fuse at blurRad. View depth does not widen that kernel.
  let rad = max(B.rad, 1);
  let stepPx = max(B.stride, 1);
  let sigS = max(f32(rad) * 0.72, 1.05);
  let inv2S2 = 0.5 / (sigS * sigS);
  // Narrow range in the splat's view-depth units (clip.w, metres). A few particle radii.
  let mu = 0.18;
  let depthThreshold = 0.42;
  let bound = z0 + mu;

  var sumZ = z0;
  var sumA = a0;
  var sumT = t0;
  var sumW = 1.0;
  var sumWT = 1.0;

  for (var k = -rad; k <= rad; k++) {
    if (k == 0) { continue; }
    let off = k * stepPx;
    let np = clamp(ip + vec2<i32>(B.dirX * off, B.dirY * off), vec2<i32>(0), vec2<i32>(B.w - 1, B.h - 1));
    let fk = f32(k);
    let wS = exp(-fk * fk * inv2S2);
    var zn = textureLoad(srcZ, np, 0).x;
    if (zn <= 0.001) { continue; }
    // A closer surface is a different sheet. Leave it out so the silhouette stays.
    if (zn < z0 - depthThreshold) { continue; }
    // Far samples stay inside the narrow range instead of punching a hole.
    if (zn > z0 + depthThreshold) { zn = bound; }
    let dz = zn - z0;
    let w = wS * exp(-dz * dz * 0.35);
    sumZ += zn * w;
    sumA += textureLoad(srcA, np, 0) * w;
    sumT += textureLoad(srcT, np, 0) * w;
    sumW += w;
    sumWT += w;
  }
  let invW = 1.0 / sumW;
  let invWT = 1.0 / sumWT;
  textureStore(dstZ, ip, vec4<f32>(sumZ * invW, 0.0, 0.0, 0.0));
  textureStore(dstA, ip, sumA * invW);
  textureStore(dstT, ip, sumT * invWT);
}
`;
}

async function createShore(device, world, anchor, oceanArrView, rocks, opts) {
  const nx = SHORE_NX, nz = SHORE_NZ;
  const lu = FLUID_LU, lv = FLUID_LV;
  const dx = lu / nx, dv = lv / nz;

  let curAnchor = anchor || { x: -193, z: 0, fx: -1, fz: 0, exp: 1.0, h: 0 };
  let seaX = curAnchor.fx, seaZ = curAnchor.fz;
  let alongX = -seaZ, alongZ = seaX;
  let originX = curAnchor.x - alongX * (lu * 0.5) - seaX * 9.0;
  let originZ = curAnchor.z - alongZ * (lu * 0.5) - seaZ * 9.0;
  let oldOriginX = originX, oldOriginZ = originZ;
  let oldAlongX = alongX, oldAlongZ = alongZ;
  let oldSeaX = seaX, oldSeaZ = seaZ;

  const msaa = (opts && opts.msaa) || 1;
  // Spray lands on the linear scene target, not the swapchain. The display grade runs after.
  const swapFmt = (opts && opts.swapFormat) || 'rgba16float';
  const geoLayout = opts && opts.geoLayout;
  const coastFluid = opts && opts.coastFluid;
  if (!coastFluid) throw new Error('createShore requires coastFluid (world shoreline flow)');
  const initQ = (opts && opts.fluidQuality) || 'med';

  const bedData = new Float32Array(nx * nz * 4);
  const bedTex = device.createTexture({
    size: [nx, nz],
    format: 'rgba32float',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
  });

  function uploadBedForAnchor(anc) {
    curAnchor = anc;
    seaX = anc.fx; seaZ = anc.fz;
    alongX = -seaZ; alongZ = seaX;
    // ~9 m of beach inland + ~21 m of surf (matches #114 beach bias on a longer strip).
    originX = anc.x - alongX * (lu * 0.5) - seaX * 9.0;
    originZ = anc.z - alongZ * (lu * 0.5) - seaZ * 9.0;

    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = originX + alongX * (i + 0.5) * dx + seaX * (j + 0.5) * dv;
        const z = originZ + alongZ * (i + 0.5) * dx + seaZ * (j + 0.5) * dv;
        let h = fieldSample(world, x, z);
        const band = smooth01(1.1, 0.15, h) * smooth01(-1.1, -0.15, h);
        const cusp = (vnoise(x * 0.11, z * 0.11 + 3.0) - 0.5) * 0.16
          + (vnoise(x * 0.29, z * 0.29 + 8.0) - 0.5) * 0.07;
        h += cusp * band;
        const o = (j * nx + i) * 4;
        bedData[o] = h;
        bedData[o + 1] = fieldSDist(world, x, z);
        bedData[o + 2] = fieldShoreExp(world, x, z);
        bedData[o + 3] = 0;
      }
    }
    if (rocks && rocks.length) {
      for (let r = 0; r < rocks.length; r += 4) {
        const rx = rocks[r], rz = rocks[r + 1], peak = rocks[r + 2], rad = Math.max(rocks[r + 3], 0.25);
        const dOx = rx - originX, dOz = rz - originZ;
        const fi = (dOx * alongX + dOz * alongZ) / dx;
        const fj = (dOx * seaX + dOz * seaZ) / dv;
        if (fi < -rad / dx - 2 || fi > nx + rad / dx + 2 || fj < -rad / dv - 2 || fj > nz + rad / dv + 2) continue;
        const i0 = Math.max(0, Math.floor(fi - rad / dx - 1));
        const i1 = Math.min(nx - 1, Math.ceil(fi + rad / dx + 1));
        const j0 = Math.max(0, Math.floor(fj - rad / dv - 1));
        const j1 = Math.min(nz - 1, Math.ceil(fj + rad / dv + 1));
        const r2 = rad * rad;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const x = originX + alongX * (i + 0.5) * dx + seaX * (j + 0.5) * dv;
            const z = originZ + alongZ * (i + 0.5) * dx + seaZ * (j + 0.5) * dv;
            const d2 = (x - rx) * (x - rx) + (z - rz) * (z - rz);
            if (d2 >= r2) continue;
            const t = 1 - d2 / r2;
            const mound = peak * (t * t * (3 - 2 * t));
            const o = (j * nx + i) * 4;
            if (mound > bedData[o]) bedData[o] = mound;
          }
        }
      }
    }
    device.queue.writeTexture(
      { texture: bedTex },
      bedData,
      { bytesPerRow: nx * 16, rowsPerImage: nz },
      { width: nx, height: nz }
    );
  }
  uploadBedForAnchor(curAnchor);

  // One live FLIP+SSFR volume follows coast anchors (~7.5 m apart: beaches, coves,
  // lagoon, islet). Box is 96 m along × 32 m across (~9 m beach + ~23 m surf) —
  // larger than the #116 postage stamp, longer than #114's 64×28. Short slides
  // remap the same fine particles (zero pop); long jumps reseed. Tier B carries
  // breaking on every other beach until the eye remaps here. One volume is the
  // cost bound; a dense grid on every anchor at once is not.
  function findBestAnchor(camX, camY, camZ, fwdX, fwdZ) {
    const list = world.shoreAnchors;
    if (!list || !list.length) return curAnchor;
    // Continuous elev→reach (no hard height cut). Walking stay ~18 m ahead; altitude
    // morphs the focus out so the patch does not teleport when camY crosses 22 m.
    const elev = Math.max(camY, 0.5);
    const highK = Math.min(1, Math.max(0, (elev - 12) / 28));
    const highK3 = highK * highK * (3 - 2 * highK);
    const highReach = Math.min(elev * 1.4, 85);
    const reach = 18 + (highReach - 18) * highK3;
    const fx = camX + fwdX * reach;
    const fz = camZ + fwdZ * reach;
    let best = curAnchor;
    let bestScore = 1e18;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const dFocus2 = (a.x - fx) * (a.x - fx) + (a.z - fz) * (a.z - fz);
      const dCam2 = (a.x - camX) * (a.x - camX) + (a.z - camZ) * (a.z - camZ);
      // Prefer staying on the current anchor when scores are close (hysteresis).
      const stick = (a === curAnchor) ? 0.82 : 1.0;
      const score = (dFocus2 * 0.65 + dCam2 * 0.35) * stick;
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  const simUsage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const stateTex = device.createTexture({ size: [nx, nz], format: 'rgba16float', usage: simUsage });
  const wetTex = [0, 1].map(() => device.createTexture({ size: [nx, nz], format: 'rgba16float', usage: simUsage }));
  const wetShow = device.createTexture({ size: [nx, nz], format: 'rgba16float', usage: simUsage });

  const mkStorage = (bytes) => device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const partBuf = mkStorage(FLUID_MAX_P * 32);
  const sprayBuf = mkStorage(FLUID_MAX_SPRAY * 32);
  const accBuf = mkStorage(FLUID_MAX_CELLS * 16);
  const velBuf = mkStorage(FLUID_MAX_CELLS * 16);
  const oldBuf = mkStorage(FLUID_MAX_CELLS * 16);
  const pBufA = mkStorage(FLUID_MAX_CELLS * 4);
  const pBufB = mkStorage(FLUID_MAX_CELLS * 4);

  const fluidUBuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const splatUBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blurUBufH1 = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blurUBufV1 = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blurUBufH2 = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blurUBufV2 = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const shoreUBuf = device.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

  const simMod = device.createShaderModule({ code: fluidSimWgsl() });
  const acesOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('aces') === '1';
  const ssfrMod = device.createShaderModule({ code: fluidSsfrWgsl(msaa, acesOn) });
  const blurMod = device.createShaderModule({ code: fluidBlurWgsl() });

  for (const [label, mod] of [['fluidSim', simMod], ['fluidSsfr', ssfrMod], ['fluidBlur', blurMod]]) {
    const info = await mod.getCompilationInfo();
    const errs = info.messages.filter((m) => m.type === 'error');
    if (errs.length) throw new Error(label + ': ' + errs.map((e) => e.lineNum + ':' + e.message).join('\n'));
  }

  const CS = GPUShaderStage.COMPUTE;
  const simLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: CS, buffer: { type: 'storage' } },
      { binding: 2, visibility: CS, buffer: { type: 'storage' } },
      { binding: 3, visibility: CS, buffer: { type: 'storage' } },
      { binding: 4, visibility: CS, buffer: { type: 'storage' } },
      { binding: 5, visibility: CS, buffer: { type: 'storage' } },
      { binding: 6, visibility: CS, buffer: { type: 'storage' } },
      { binding: 7, visibility: CS, buffer: { type: 'storage' } },
      { binding: 8, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
      { binding: 9, visibility: CS, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 10, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
      { binding: 11, visibility: CS, storageTexture: { access: 'write-only', format: 'rgba16float' } },
      { binding: 12, visibility: CS, storageTexture: { access: 'write-only', format: 'rgba16float' } },
      { binding: 13, visibility: CS, buffer: { type: 'read-only-storage' } },
      { binding: 14, visibility: CS, buffer: { type: 'uniform' } }
    ]
  });
  const simPL = device.createPipelineLayout({ bindGroupLayouts: [simLayout] });
  const mkCP = (mod, ep, pl) => device.createComputePipeline({ layout: pl, compute: { module: mod, entryPoint: ep } });
  const cPipes = {
    seedParts: mkCP(simMod, 'seedParts', simPL),
    remapParts: mkCP(simMod, 'remapParts', simPL),
    seedSprays: mkCP(simMod, 'seedSprays', simPL),
    clearWet: mkCP(simMod, 'clearWet', simPL),
    clearGrid: mkCP(simMod, 'clearGrid', simPL),
    p2g: mkCP(simMod, 'p2g', simPL),
    gridForces: mkCP(simMod, 'gridForces', simPL),
    computeDiv: mkCP(simMod, 'computeDiv', simPL),
    jacobiAtoB: mkCP(simMod, 'jacobiAtoB', simPL),
    jacobiBtoA: mkCP(simMod, 'jacobiBtoA', simPL),
    projectVel: mkCP(simMod, 'projectVel', simPL),
    g2pAdvect: mkCP(simMod, 'g2pAdvect', simPL),
    stepSprays: mkCP(simMod, 'stepSprays', simPL),
    updateWet: mkCP(simMod, 'updateWet', simPL),
    copyWet: mkCP(simMod, 'copyWet', simPL)
  };

  const bedView = bedTex.createView();
  const stateView = stateTex.createView();
  const wetViews = [wetTex[0].createView(), wetTex[1].createView()];
  const wetShowView = wetShow.createView();
  const makeSimBG = (srcW, dstW) => device.createBindGroup({
    layout: simLayout,
    entries: [
      { binding: 0, resource: { buffer: fluidUBuf } },
      { binding: 1, resource: { buffer: partBuf } },
      { binding: 2, resource: { buffer: sprayBuf } },
      { binding: 3, resource: { buffer: accBuf } },
      { binding: 4, resource: { buffer: velBuf } },
      { binding: 5, resource: { buffer: oldBuf } },
      { binding: 6, resource: { buffer: pBufA } },
      { binding: 7, resource: { buffer: pBufB } },
      { binding: 8, resource: bedView },
      { binding: 9, resource: oceanArrView },
      { binding: 10, resource: srcW },
      { binding: 11, resource: dstW },
      { binding: 12, resource: stateView },
      { binding: 13, resource: { buffer: coastFluid.state } },
      { binding: 14, resource: { buffer: coastFluid.uniforms } }
    ]
  });
  const simBGs = [makeSimBG(wetViews[0], wetViews[1]), makeSimBG(wetViews[1], wetViews[0])];
  const wetCopyBG = [makeSimBG(wetViews[0], wetShowView), makeSimBG(wetViews[1], wetShowView)];

  // SSFR bilateral blur compute layout & pipeline (blurs depth + attr + thickness together!)
  const blurLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
      { binding: 3, visibility: CS, texture: { sampleType: 'unfilterable-float' } },
      { binding: 4, visibility: CS, storageTexture: { access: 'write-only', format: 'r32float' } },
      { binding: 5, visibility: CS, storageTexture: { access: 'write-only', format: 'rgba16float' } },
      { binding: 6, visibility: CS, storageTexture: { access: 'write-only', format: 'rgba16float' } }
    ]
  });
  const blurPipe = mkCP(blurMod, 'blurAxis', device.createPipelineLayout({ bindGroupLayouts: [blurLayout] }));

  const VS = GPUShaderStage.VERTEX, FS = GPUShaderStage.FRAGMENT;
  const ssfrLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VS | FS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: VS, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: FS, texture: { sampleType: 'depth', multisampled: msaa > 1 } }
    ]
  });
  const ssfrPL = device.createPipelineLayout({ bindGroupLayouts: [geoLayout, ssfrLayout] });
  const splatPipe = device.createRenderPipeline({
    layout: ssfrPL,
    vertex: { module: ssfrMod, entryPoint: 'vsSplat' },
    fragment: { module: ssfrMod, entryPoint: 'fsSplat', targets: [{ format: 'r32float' }, { format: 'rgba16float' }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }
  });
  const thickPipe = device.createRenderPipeline({
    layout: ssfrPL,
    vertex: { module: ssfrMod, entryPoint: 'vsThick' },
    fragment: {
      module: ssfrMod,
      entryPoint: 'fsThick',
      targets: [{
        format: 'rgba16float',
        blend: {
          color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' }
  });
  const sprayPipe = device.createRenderPipeline({
    layout: ssfrPL,
    vertex: { module: ssfrMod, entryPoint: 'vsSpray' },
    fragment: {
      module: ssfrMod,
      entryPoint: 'fsSpray',
      targets: [{
        format: swapFmt,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' }
  });
  const breakPipe = device.createRenderPipeline({
    layout: ssfrPL,
    vertex: { module: ssfrMod, entryPoint: 'vsBreak' },
    fragment: {
      module: ssfrMod,
      entryPoint: 'fsBreak',
      targets: [{
        format: swapFmt,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
        }
      }]
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' }
  });

  let ssfrW = 2, ssfrH = 2;
  let ssfrDepthTex = null, ssfrDepthView = null;
  let ssfrZA = null, ssfrZB = null, ssfrZViewA = null, ssfrZViewB = null;
  let ssfrAA = null, ssfrAB = null, ssfrAViewA = null, ssfrAViewB = null;
  let ssfrTA = null, ssfrTB = null, ssfrTViewA = null, ssfrTViewB = null;
  let ssfrBG = null, coastSprayBG = null, blurBGH1 = null, blurBGV1 = null, blurBGH2 = null, blurBGV2 = null;
  let lastSceneDepth = null, lastViewW = 2, lastViewH = 2;

  let preset = FLUID_PRESETS[initQ] || FLUID_PRESETS.med;
  let debugMode = (opts && opts.fdebug) || 0; // 0=normal, 1=depth, 2=pos, 3=cov
  let needsReseed = false;
  let needsRemap = false;
  let needsClearWet = false;
  let needsThickRedraw = true;
  let thickTick = 0;
  let warmSubsteps = 0;
  let wetPing = 0;
  let stepCounter = 0;

  const fuBuf = new ArrayBuffer(128);
  const fuF = new Float32Array(fuBuf);
  const fuU = new Uint32Array(fuBuf);
  const suF = new Float32Array(12);
  const shF = new Float32Array(36);
  const bH1 = new Int32Array(8), bV1 = new Int32Array(8);
  const bH2 = new Int32Array(8), bV2 = new Int32Array(8);
  // WAVES is a constant table. Normalize the four shore axes once.
  const waveAxis = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const w = WAVES[i];
    const L = Math.hypot(w[0], w[1]) || 1;
    waveAxis[i * 4] = w[0] / L;
    waveAxis[i * 4 + 1] = w[1] / L;
    waveAxis[i * 4 + 2] = w[2];
    waveAxis[i * 4 + 3] = w[3];
  }

  function allocateSSFR(viewW, viewH, sceneDepthView) {
    lastViewW = viewW;
    lastViewH = viewH;
    lastSceneDepth = sceneDepthView;
    const sc = ssfrScaleEff();
    const nw = Math.max(8, Math.round(viewW * sc));
    const nh = Math.max(8, Math.round(viewH * sc));
    const sizeChanged = (nw !== ssfrW || nh !== ssfrH || !ssfrZA);
    if (sizeChanged) {
      ssfrW = nw; ssfrH = nh;
      for (const t of [ssfrDepthTex, ssfrZA, ssfrZB, ssfrAA, ssfrAB, ssfrTA, ssfrTB]) {
        if (t) t.destroy();
      }
      ssfrDepthTex = device.createTexture({ size: [ssfrW, ssfrH], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
      ssfrDepthView = ssfrDepthTex.createView();
      const zUsage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING;
      ssfrZA = device.createTexture({ size: [ssfrW, ssfrH], format: 'r32float', usage: zUsage });
      ssfrZB = device.createTexture({ size: [ssfrW, ssfrH], format: 'r32float', usage: zUsage });
      ssfrZViewA = ssfrZA.createView();
      ssfrZViewB = ssfrZB.createView();
      ssfrAA = device.createTexture({ size: [ssfrW, ssfrH], format: 'rgba16float', usage: zUsage });
      ssfrAB = device.createTexture({ size: [ssfrW, ssfrH], format: 'rgba16float', usage: zUsage });
      ssfrAViewA = ssfrAA.createView();
      ssfrAViewB = ssfrAB.createView();
      ssfrTA = device.createTexture({ size: [ssfrW, ssfrH], format: 'rgba16float', usage: zUsage });
      ssfrTB = device.createTexture({ size: [ssfrW, ssfrH], format: 'rgba16float', usage: zUsage });
      ssfrTViewA = ssfrTA.createView();
      ssfrTViewB = ssfrTB.createView();

      const mkBlurBG = (ubuf, sZ, sA, sT, dZ, dA, dT) => device.createBindGroup({
        layout: blurLayout,
        entries: [
          { binding: 0, resource: { buffer: ubuf } },
          { binding: 1, resource: sZ },
          { binding: 2, resource: sA },
          { binding: 3, resource: sT },
          { binding: 4, resource: dZ },
          { binding: 5, resource: dA },
          { binding: 6, resource: dT }
        ]
      });
      blurBGH1 = mkBlurBG(blurUBufH1, ssfrZViewA, ssfrAViewA, ssfrTViewA, ssfrZViewB, ssfrAViewB, ssfrTViewB);
      blurBGV1 = mkBlurBG(blurUBufV1, ssfrZViewB, ssfrAViewB, ssfrTViewB, ssfrZViewA, ssfrAViewA, ssfrTViewA);
      blurBGH2 = mkBlurBG(blurUBufH2, ssfrZViewA, ssfrAViewA, ssfrTViewA, ssfrZViewB, ssfrAViewB, ssfrTViewB);
      blurBGV2 = mkBlurBG(blurUBufV2, ssfrZViewB, ssfrAViewB, ssfrTViewB, ssfrZViewA, ssfrAViewA, ssfrTViewA);
      // New thickness targets must not loadOp:'load' an undefined prior frame.
      needsThickRedraw = true;
    }
    if (sceneDepthView) {
      const sprayGroup = (spray) => device.createBindGroup({
        layout: ssfrLayout,
        entries: [
          { binding: 0, resource: { buffer: splatUBuf } },
          { binding: 1, resource: { buffer: partBuf } },
          { binding: 2, resource: { buffer: spray } },
          { binding: 3, resource: sceneDepthView }
        ]
      });
      ssfrBG = sprayGroup(sprayBuf);
      coastSprayBG = sprayGroup(coastFluid.spray);
    }
    return sizeChanged;
  }

  // Hysteresis state: prefer continuous remap over hard reseed so the sheet never pops.
  let holdReseed = false;
  let holdRemap = false;
  let holdFarInland = false;
  let simLive = true;
  let blurCacheKey = '';
  // Dyn pace from the frame loop: cut SSFR fill before particle density (showcase M1).
  // Polish blur stays off — it smeared the shoreline into haze.
  let effPace = 0;
  let skipPolishBlur = true;

  function ssfrScaleEff() {
    const base = preset.ssfrScale > 0 ? preset.ssfrScale : 0.5;
    // High stays at scene resolution. Pace-1 used to drop SSFR to ~84% and
    // bilinear-upsample the crash sheet, which smeared the shoreline.
    if (preset.name === 'high') return 1;
    if (effPace >= 3) return base * 0.64;
    if (effPace >= 2) return base * 0.76;
    if (effPace >= 1) return base * 0.86;
    return base;
  }

  function setEfficiency(pace) {
    const p = Math.max(0, Math.min(3, pace | 0));
    if (p === effPace) return false;
    effPace = p;
    // Wide polish stays off at every pace. A radius-3 fluid fuse is separate and stays on.
    // Do NOT reallocate SSFR here: destroying textures while a prior submit still
    // references them blacks the swapchain (~2–4 s in when dyn pace first moves).
    skipPolishBlur = true;
    return true;
  }

  function syncCamera(camX, camY, camZ, fwdX, fwdZ, immediate) {
    const best = findBestAnchor(camX, camY, camZ, fwdX, fwdZ);
    if (!best) return;
    const dist = Math.hypot(best.x - curAnchor.x, best.z - curAnchor.z);
    const cosA = best.fx * curAnchor.fx + best.fz * curAnchor.fz;
    if (immediate) {
      if (dist > 1.0) uploadBedForAnchor(best);
      holdReseed = false;
      holdRemap = false;
      holdFarInland = false;
      return;
    }
    // Extra-wide hysteresis so the 96 m FLIP patch slides instead of popping.
    // Enter reseed only on a large jump / reverse look; exit once settled.
    // Enter remap on a moderate slide; keep remapping until back inside the deadband.
    if (dist > 55.0 || cosA < 0.32) holdReseed = true;
    else if (dist < 22.0 && cosA > 0.82) holdReseed = false;
    if (dist > 7.0) holdRemap = true;
    else if (dist < 3.2) holdRemap = false;
    // Enter/exit bands so deep-inland pause does not thrash remap/warm at one cliff.
    if (dist > 240.0) holdFarInland = true;
    else if (dist < 200.0) holdFarInland = false;

    if (holdReseed) {
      uploadBedForAnchor(best);
      needsReseed = true;
      needsClearWet = true;
      needsRemap = false;
      warmSubsteps = 8;
      holdReseed = false; // one-shot; remap hysteresis continues from the new anchor
      holdRemap = false;
    } else if (holdRemap) {
      oldOriginX = originX; oldOriginZ = originZ;
      oldAlongX = alongX; oldAlongZ = alongZ;
      oldSeaX = seaX; oldSeaZ = seaZ;
      uploadBedForAnchor(best);
      needsRemap = true;
    }
  }

  function writeUniforms(time, dt) {
    const seaAmp = wp.amp * (typeof env !== 'undefined' ? env.sea : 1);
    const windSpd = typeof env !== 'undefined' ? env.wind : 4;
    const windAng = wp.dir;
    fuF[0] = originX; fuF[1] = originZ; fuF[2] = lu; fuF[3] = lv;
    fuF[4] = alongX; fuF[5] = alongZ; fuF[6] = seaX; fuF[7] = seaZ;
    fuF[8] = FLUID_Y0; fuF[9] = FLUID_LY; fuF[10] = time; fuF[11] = dt;
    fuF[12] = seaAmp; fuF[13] = wp.spd; fuF[14] = wp.dir; fuF[15] = Math.max(wp.frq, 0.25);
    fuU[16] = preset.gx; fuU[17] = preset.gy; fuU[18] = preset.gz; fuU[19] = preset.particles;
    fuU[20] = preset.spray; fuU[21] = (++stepCounter) >>> 0;
    fuF[22] = Math.cos(windAng) * windSpd; fuF[23] = Math.sin(windAng) * windSpd;
    fuF[24] = oldOriginX; fuF[25] = oldOriginZ; fuF[26] = oldAlongX; fuF[27] = oldAlongZ;
    fuF[28] = oldSeaX; fuF[29] = oldSeaZ; fuF[30] = 0; fuF[31] = 0;
    device.queue.writeBuffer(fluidUBuf, 0, fuBuf);

    // SSFR splat + tight stride-1 local fuse. No polish pass.
    const isPosDbg = debugMode === 2;
    suF[0] = originX; suF[1] = originZ; suF[2] = lu; suF[3] = lv;
    suF[4] = alongX; suF[5] = alongZ; suF[6] = seaX; suF[7] = seaZ;
    suF[8] = isPosDbg ? 0.06 : preset.pRad; suF[9] = ssfrW; suF[10] = ssfrH; suF[11] = isPosDbg ? 0 : preset.blurRad;
    device.queue.writeBuffer(splatUBuf, 0, suF);

    // Blur radii only change with quality / debug / resize / pace — skip four writes per FLIP frame.
    const r1 = isPosDbg ? 0 : preset.blurRad;
    // Second local fuse, still fluid-only. The wide polish pass stays off.
    const r2 = isPosDbg ? 0 : 3;
    const blurKey = `${ssfrW}x${ssfrH}:${r1}:${r2}:${isPosDbg | 0}:${effPace}`;
    if (blurKey !== blurCacheKey) {
      blurCacheKey = blurKey;
      bH1[0] = 1; bH1[1] = 0; bH1[2] = r1; bH1[3] = ssfrW; bH1[4] = ssfrH; bH1[5] = 1;
      bV1[0] = 0; bV1[1] = 1; bV1[2] = r1; bV1[3] = ssfrW; bV1[4] = ssfrH; bV1[5] = 1;
      bH2[0] = 1; bH2[1] = 0; bH2[2] = r2; bH2[3] = ssfrW; bH2[4] = ssfrH; bH2[5] = 1;
      bV2[0] = 0; bV2[1] = 1; bV2[2] = r2; bV2[3] = ssfrW; bV2[4] = ssfrH; bV2[5] = 1;
      device.queue.writeBuffer(blurUBufH1, 0, bH1);
      device.queue.writeBuffer(blurUBufV1, 0, bV1);
      device.queue.writeBuffer(blurUBufH2, 0, bH2);
      device.queue.writeBuffer(blurUBufV2, 0, bV2);
    }

    shF[0] = originX; shF[1] = originZ; shF[2] = dx; shF[3] = nx;
    shF[4] = alongX; shF[5] = alongZ; shF[6] = seaX; shF[7] = seaZ;
    shF[8] = time; shF[9] = dt; shF[10] = seaAmp; shF[11] = wp.spd;
    shF[12] = wp.dir; shF[13] = nz; shF[14] = Math.max(wp.frq, 0.25);
    // SH.pad: 0 = fluid off (or 4.0 if cov debug with off), 1 = normal, 2 = depth dbg, 3 = pos dbg, 4 = coverage overlay
    shF[15] = debugMode === 3 ? 4.0 : (preset.particles > 0 ? (debugMode ? (1.0 + debugMode) : 1.0) : 0.0);
    for (let i = 0; i < 4; i++) {
      shF[16 + i * 4] = waveAxis[i * 4]; shF[17 + i * 4] = waveAxis[i * 4 + 1];
      shF[18 + i * 4] = waveAxis[i * 4 + 2]; shF[19 + i * 4] = waveAxis[i * 4 + 3];
      shF[32 + i] = WAVES[i][4];
    }
    device.queue.writeBuffer(shoreUBuf, 0, shF);
  }

  function runOneFlipSubstep(cp, wgCells, wgParts, gx4, gy4, gz4, pairs) {
    cp.setPipeline(cPipes.clearGrid); cp.dispatchWorkgroups(wgCells);
    cp.setPipeline(cPipes.p2g); cp.dispatchWorkgroups(wgParts);
    cp.setPipeline(cPipes.gridForces); cp.dispatchWorkgroups(gx4, gy4, gz4);
    cp.setPipeline(cPipes.computeDiv); cp.dispatchWorkgroups(gx4, gy4, gz4);
    for (let k = 0; k < pairs; k++) {
      cp.setPipeline(cPipes.jacobiAtoB); cp.dispatchWorkgroups(gx4, gy4, gz4);
      cp.setPipeline(cPipes.jacobiBtoA); cp.dispatchWorkgroups(gx4, gy4, gz4);
    }
    cp.setPipeline(cPipes.projectVel); cp.dispatchWorkgroups(gx4, gy4, gz4);
    cp.setPipeline(cPipes.g2pAdvect); cp.dispatchWorkgroups(wgParts);
  }

  function encodeStep(enc, time, dt, cam) {
    if (cam) syncCamera(cam.x, cam.y, cam.z, cam.fx, cam.fz, false);
    // Keep FLIP+SSFR live while the eye is near any beach. Far inland the coast
    // in view is Tier B + FFT / coast FV until remapped; pause only deep inland.
    const farInland = !!(cam && holdFarInland && !needsReseed && !needsRemap && !needsClearWet);
    simLive = preset.particles > 0 && !farInland;
    if (!simLive) {
      writeUniforms(time, dt);
      return;
    }
    const subDt = Math.min(dt, 0.024);
    writeUniforms(time, subDt);
    const cp = enc.beginComputePass();
    const bg = simBGs[wetPing];
    cp.setBindGroup(0, bg);
    if (needsClearWet) {
      cp.setPipeline(cPipes.clearWet);
      cp.dispatchWorkgroups(nx / 8, nz / 8);
      cp.setBindGroup(0, simBGs[1 - wetPing]);
      cp.dispatchWorkgroups(nx / 8, nz / 8);
      cp.setBindGroup(0, bg);
      needsClearWet = false;
    }
    if (needsReseed) {
      cp.setPipeline(cPipes.seedParts);
      // Full buffer: deactivate slots above U.pCount after quality changes.
      cp.dispatchWorkgroups(Math.ceil(FLUID_MAX_P / 256));
      if (preset.spray > 0) {
        cp.setPipeline(cPipes.seedSprays);
        cp.dispatchWorkgroups(Math.ceil(FLUID_MAX_SPRAY / 256));
      }
      needsReseed = false;
    } else if (needsRemap) {
      cp.setPipeline(cPipes.remapParts);
      cp.dispatchWorkgroups(Math.ceil(preset.particles / 256));
      needsRemap = false;
    }

    const totalCells = preset.gx * preset.gy * preset.gz;
    const wgCells = Math.ceil(totalCells / 256);
    const wgParts = Math.ceil(preset.particles / 256);
    const gx4 = Math.ceil(preset.gx / 4), gy4 = Math.ceil(preset.gy / 4), gz4 = Math.ceil(preset.gz / 4);
    // Keep the quality ceiling; shave jacobi pairs when settled / under dyn pace
    // (pressure already near-converged — look stays the same, Metal saves dispatches).
    let pairs = Math.max(2, Math.floor(preset.iters / 2));
    // M1 ≥30: shave jacobi earlier/harder under pace; never below 2 pairs (fidelity floor).
    if (warmSubsteps === 0 && (subDt < 0.014 || effPace >= 1)) pairs = Math.max(2, pairs - 1);
    if (warmSubsteps === 0 && effPace >= 1) pairs = Math.max(2, pairs - 1);
    if (warmSubsteps === 0 && effPace >= 2) pairs = Math.max(2, pairs - 1);
    if (warmSubsteps === 0 && effPace >= 3) pairs = Math.max(2, pairs - 1);

    const nSteps = 1 + warmSubsteps;
    warmSubsteps = 0;
    for (let s = 0; s < nSteps; s++) {
      runOneFlipSubstep(cp, wgCells, wgParts, gx4, gy4, gz4, pairs);
    }
    if (preset.spray > 0) {
      cp.setPipeline(cPipes.stepSprays);
      cp.dispatchWorkgroups(Math.ceil(preset.spray / 256));
    }
    cp.setPipeline(cPipes.updateWet);
    cp.dispatchWorkgroups(nx / 8, nz / 8);
    wetPing = 1 - wetPing;
    cp.setBindGroup(0, wetCopyBG[wetPing]);
    cp.setPipeline(cPipes.copyWet);
    cp.dispatchWorkgroups(nx / 8, nz / 8);
    cp.end();
  }

  function seed(enc) {
    needsReseed = true;
    needsClearWet = false;
    needsRemap = false;
    warmSubsteps = 0;
    writeUniforms(0, 0.02);
    if (preset.particles === 0) return;
    const cp = enc.beginComputePass();
    cp.setBindGroup(0, simBGs[0]);
    cp.setPipeline(cPipes.clearWet);
    cp.dispatchWorkgroups(nx / 8, nz / 8);
    cp.setBindGroup(0, simBGs[1]);
    cp.dispatchWorkgroups(nx / 8, nz / 8);
    cp.setBindGroup(0, simBGs[0]);
    cp.setPipeline(cPipes.seedParts);
    cp.dispatchWorkgroups(Math.ceil(FLUID_MAX_P / 256));
    if (preset.spray > 0) {
      cp.setPipeline(cPipes.seedSprays);
      cp.dispatchWorkgroups(Math.ceil(FLUID_MAX_SPRAY / 256));
    }
    cp.end();
    needsReseed = false;
  }

  function encodeSSFR(enc, geoBG) {
    // Deep inland: skip splat+blur (FLIP encode already paused). Avoids clearing
    // and blurring an empty 262k sheet every frame on M1-class GPUs.
    if (!simLive || !ssfrBG || !ssfrZViewA) return;
    const sp = enc.beginRenderPass({
      colorAttachments: [
        { view: ssfrZViewA, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
        { view: ssfrAViewA, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }
      ],
      depthStencilAttachment: { view: ssfrDepthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' }
    });
    if (preset.particles > 0) {
      sp.setPipeline(splatPipe);
      sp.setBindGroup(0, geoBG);
      sp.setBindGroup(1, ssfrBG);
      sp.draw(6, preset.particles);
    }
    sp.end();

    // Keep thickness live every frame while the crash sheet is in view — odd-frame
    // reuse under pace made plunging lips flicker thin / disappear on Mac.
    // Only shed thickness fill at the hardest dyn pace (≥3).
    thickTick = (thickTick + 1) | 0;
    const redrawThick = needsThickRedraw || effPace < 3 || (thickTick & 1) === 0;
    needsThickRedraw = false;
    const tp = enc.beginRenderPass({
      colorAttachments: [{
        view: ssfrTViewA,
        loadOp: redrawThick ? 'clear' : 'load',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0]
      }]
    });
    if (redrawThick && preset.particles > 0) {
      tp.setPipeline(thickPipe);
      tp.setBindGroup(0, geoBG);
      tp.setBindGroup(1, ssfrBG);
      tp.draw(6, preset.particles);
    }
    tp.end();

    if (preset.particles > 0 && preset.blurRad > 0 && debugMode !== 2) {
      const bp = enc.beginComputePass();
      bp.setPipeline(blurPipe);
      const bx = Math.ceil(ssfrW / 8), by = Math.ceil(ssfrH / 8);
      // Local fuse, then a second fluid-only pass. Polish stays off so the frame is not smeared.
      bp.setBindGroup(0, blurBGH1); bp.dispatchWorkgroups(bx, by);
      bp.setBindGroup(0, blurBGV1); bp.dispatchWorkgroups(bx, by);
      bp.setBindGroup(0, blurBGH2); bp.dispatchWorkgroups(bx, by);
      bp.setBindGroup(0, blurBGV2); bp.dispatchWorkgroups(bx, by);
      bp.end();
    }
  }

  function drawSpray(pass, geoBG, coastEnabled) {
    // #114-era fine sea-mist spray from plunging lips (not shore splash spheres).
    if (debugMode === 3) return;
    const flipSpray = simLive && preset.spray > 0 && ssfrBG;
    const coastSpray = coastEnabled && coastSprayBG;
    if (!flipSpray && !coastSpray) return;
    pass.setPipeline(sprayPipe);
    pass.setBindGroup(0, geoBG);
    if (flipSpray) {
      pass.setBindGroup(1, ssfrBG);
      pass.draw(6, preset.spray);
    }
    if (coastSpray) {
      pass.setBindGroup(1, coastSprayBG);
      pass.draw(6, COAST_SPRAY);
    }
  }

  function drawDroplets() {
    // Crest overturn is SSFR + spray. Billboard droplet spheres stay off.
  }

  function setQuality(level) {
    const next = FLUID_PRESETS[level];
    if (!next) return false;
    if (next.name === preset.name) return false;
    preset = next;
    needsReseed = preset.particles > 0;
    if (lastSceneDepth) allocateSSFR(lastViewW, lastViewH, lastSceneDepth);
    return true;
  }

  function getStats() {
    return {
      quality: preset.name,
      particles: preset.particles,
      sprayParticles: preset.spray,
      pRad: preset.pRad,
      grid: [preset.gx, preset.gy, preset.gz],
      cells: preset.gx * preset.gy * preset.gz,
      jacobiIters: preset.iters,
      ssfrRes: [ssfrW, ssfrH],
      ssfrEffPace: effPace,
      ssfrPolish: !skipPolishBlur,
      ssfrActive: !!(simLive && preset.particles > 0 && ssfrBG),
      simLive: !!simLive,
      domainMeters: [lu, FLUID_LY, lv],
      anchor: [+curAnchor.x.toFixed(1), +curAnchor.z.toFixed(1)],
      shoreAnchors: world.shoreAnchors ? world.shoreAnchors.length : 0
    };
  }

  async function dumpParticles(camPos) {
    const n = preset.particles;
    if (!n) return null;
    const bytes = n * 32;
    const stg = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(partBuf, 0, stg, 0, bytes);
    device.queue.submit([enc.finish()]);
    await stg.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(stg.getMappedRange().slice(0));
    stg.unmap(); stg.destroy();
    const ys = [], foams = [], dists = [], spds = [], vs = [];
    let active = 0, gt1 = 0, gt15 = 0, gt2 = 0, gt25 = 0, near5 = 0, near10 = 0;
    for (let i = 0; i < n; i++) {
      const u = f[i * 8], y = f[i * 8 + 1], v = f[i * 8 + 2], fm = f[i * 8 + 3];
      const vx = f[i * 8 + 4], vy = f[i * 8 + 5], vz = f[i * 8 + 6], fl = f[i * 8 + 7];
      if (fl < 0) continue;
      active++;
      const wx = originX + alongX * u + seaX * v;
      const wz = originZ + alongZ * u + seaZ * v;
      const d = camPos ? Math.hypot(wx - camPos[0], y - camPos[1], wz - camPos[2]) : 0;
      ys.push(y); foams.push(fm); dists.push(d); spds.push(Math.hypot(vx, vy, vz)); vs.push(v);
      if (y > 1.0) gt1++; if (y > 1.5) gt15++; if (y > 2.0) gt2++; if (y > 2.5) gt25++;
      if (d < 5) near5++; if (d < 10) near10++;
    }
    const pct = (arr, p) => { arr.sort((a, b) => a - b); return +arr[Math.min(arr.length - 1, Math.floor(arr.length * p))].toFixed(3); };
    const stat = (arr) => arr.length ? { min: pct(arr, 0), p10: pct(arr, 0.1), p50: pct(arr, 0.5), p90: pct(arr, 0.9), p99: pct(arr, 0.99), max: pct(arr, 1) } : null;
    return {
      active, n,
      origin: [+originX.toFixed(2), +originZ.toFixed(2)],
      anchor: [+curAnchor.x.toFixed(2), +curAnchor.z.toFixed(2)],
      along: [+alongX.toFixed(3), +alongZ.toFixed(3)],
      sea: [+seaX.toFixed(3), +seaZ.toFixed(3)],
      camPos: camPos ? camPos.map((x) => +x.toFixed(2)) : null,
      y: stat(ys), v: stat(vs), foam: stat(foams), speed: stat(spds), distToCam: stat(dists),
      counts: { gt1, gt15, gt2, gt25, near5, near10 }
    };
  }

  return {
    ubuf: shoreUBuf,
    stateView: stateView,
    wetView: wetShowView,
    get zView() { return ssfrZViewA; },
    get attrView() { return ssfrAViewA; },
    get thickView() { return ssfrTViewA; },
    module: simMod,
    solverSteps: ['p2g', 'gridForces', 'jacobi', 'projectVel', 'g2pAdvect'],
    seed: seed,
    syncCamera: syncCamera,
    encode: encodeStep,
    resize: allocateSSFR,
    encodeSSFR: encodeSSFR,
    drawSpray: drawSpray,
    drawDroplets: drawDroplets,
    setQuality: setQuality,
    setEfficiency: setEfficiency,
    isEnabled: () => preset.particles > 0,
    isSimLive: () => simLive,
    getStats: getStats,
    dumpParticles: dumpParticles,
    setDebug: (m) => { debugMode = m | 0; }
  };
}
