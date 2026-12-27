const PRESETS = {
  // Shore density held (not raised for continuity). breaker: existing #52 ribbon mesh only.
  // textent ≈ span so the heightfield bed fills the open ocean; fsSky seaBedAt continues past the rim.
  // Pixel budget only (scale, dpr, maxPx). Density counts stay the scene. High uses
  // native device pixels so a retina window is not CSS-upscaled soft.
  // Forest understory budgets raised so BB-02/03 read dense floor + mid-layer (Crytek P0 RETURN).
  // Hostile image RETURN: BB stills must read unmistakable canopy + living floor at q=low.
  // Lite = low-power pass: weak integrated GPUs / low-core CPUs. Still WebGPU (no GPU ⇒ no 3D island).
  // RIT foliage pass: denser forest/understory. M1 fps still UNVERIFIED — dyn scale defends.
  lite: { name: 'lite', hres: 256, span: 420, terrain: 160, textent: 408, water: 128, shore: 224, breaker: [40, 6],  grass: 4200, weed: 420, palms: 80,  broad: 140, forest: 900,  rocks: 22, vines: 280, moss: 520, stacks: 3,  birds: 3,  fish: 0.35, reef: 14, seagrass: 380,  shadow: 2, clouds: 1, sky: [1024, 256, 8, 128], drops: 2200, refl: 0, scale: 0.72, dpr: 1,    maxPx: 720000 },
  low:  { name: 'low',  hres: 384, span: 560, terrain: 240, textent: 548, water: 200, shore: 320, breaker: [64, 8],  grass: 8400, weed: 840, palms: 150, broad: 280, forest: 1700, rocks: 40, vines: 520, moss: 980, stacks: 6,  birds: 6,  fish: 0.6, reef: 26, seagrass: 760,  shadow: 4, clouds: 1, sky: [1536, 384, 16, 256], drops: 5000, refl: 1, scale: 0.85, dpr: 1,    maxPx: 1100000 },
  med:  { name: 'med',  hres: 512, span: 560, terrain: 210, textent: 552, water: 268, shore: 384, breaker: [96, 10], grass: 9999, weed: 1800, palms: 230, broad: 340, forest: 2600, rocks: 70, vines: 720, moss: 1400, stacks: 9,  birds: 9,  fish: 1,   reef: 40, seagrass: 1720, shadow: 6, clouds: 2, sky: [2048, 512, 16, 384], drops: 9000, refl: 1, scale: 0.9,  dpr: 1.1,  maxPx: 1500000 },
  // Showcase High draws at native device pixels. A 1.25 dpr cap plus 1.51M maxPx
  // CSS-upscaled the canvas and softened trees, shore, ocean, and sky.
  // High keeps the preset picture. Frame cost is cached work, not a smaller backing store. M1 FPS UNVERIFIED.
  high: { name: 'high', hres: 640, span: 560, terrain: 300, textent: 556, water: 304, shore: 448, breaker: [128, 12], grass: 9999, weed: 2600, palms: 300, broad: 420, forest: 3600, rocks: 100, vines: 960, moss: 1900, stacks: 12, birds: 14, fish: 1.5, reef: 56, seagrass: 2800, shadow: 10, clouds: 3, sky: [2560, 640, 32, 512], drops: 14000, refl: 1, scale: 1,   dpr: 2, maxPx: 8294400 }
};

const WAVES = [
  [1.00, 0.02, 1.5, 48, 0.72],
  [1.00, 0.02, 0.42, 24, 0.85],
  [0.996, 0.09, 0.1, 68, 0.28],
  [0.996, -0.09, 0.06, 33, 0.18],
  [0.86, 0.42, 0.022, 17, 0.1],
  [0.72, -0.62, 0.014, 11, 0.07],
  [0.22, 0.97, 0.16, 52, 0.28],
  [-0.38, 0.92, 0.1, 29, 0.2]
];

// Metres. Above the cirrus sheet (10.5 km) and the tallest convective top, so fly
// can enter the deck and come out above it. The old cap was 320 m, under the base.
const FLY_TOP = 16500;
const SUN = (function () {
  const v = [-0.74, 0.50, -0.42];
  const L = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / L, v[1] / L, v[2] / L];
})();

const qstr = new URLSearchParams(location.search);
// Capture aid: ?no=water,shore,drops,air leaves those draws out, to see which one owns a fault.
const NO = {};
(qstr.get('no') || '').split(',').forEach((k) => { NO[k] = 1; });
// Startup phases in ms since script start. Read as window.__perf, or printed with ?perf.
const PERF = { t0: performance.now() };
function mark(k) { PERF[k] = Math.round(performance.now() - PERF.t0); }
window.__perf = PERF;
// RIT / friends demo: ?rit or ?demo — Chrome WebGPU path, clear messaging, beach start.
const DEMO_MODE = qstr.has('rit') || qstr.has('demo');

function detectQuality() {
  const q = (qstr.get('q') || '').toLowerCase();
  if (PRESETS[q]) return q;
  if (qstr.has('lite') || qstr.get('power') === 'low') return 'lite';
  let saved = null;
  try { saved = localStorage.getItem('ww-q'); } catch (e) {}
  // Demo URL ignores a stale localStorage quality so friends see the intended tier.
  if (!DEMO_MODE && PRESETS[saved]) return saved;
  // From here on the level is a guess. The frame loop may soften the picture; it keeps this preset.
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  // Low-power pass: phones, ≤4 GB, ≤4 cores, or Save-Data — open on lite, not showcase high.
  if (saveData || (coarse && mem <= 4) || mem <= 4 || cores <= 4) return 'lite';
  if (coarse || mem <= 8 || cores <= 6) return DEMO_MODE ? 'med' : 'low';
  // Apple Silicon MacBook / discrete: still open on high; dyn + SSFR efficiency hold ≥30.
  return 'high';
}

function isLowPowerPreset(name) {
  return name === 'lite' || name === 'low';
}

function isSafariLike() {
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|CriOS|FxiOS|Firefox/i.test(ua);
}

function browserWebGpuHint() {
  // RIT Golisano graphics courses still center WebGL/p5; friends often open Safari first.
  // Chrome/Edge WebGPU on Apple Silicon (Metal) is the supported demo path.
  if (isSafariLike()) {
    return 'Open this in Google Chrome (or Edge) on your Mac — Safari is not the Windward demo path.';
  }
  return 'Use Chrome or Edge with WebGPU (Metal on Apple Silicon).';
}

function isFallbackAdapter(adapter) {
  // MDN/Chrome: prefer GPUAdapterInfo.isFallbackAdapter; legacy adapter.isFallbackAdapter.
  try {
    if (adapter.info && adapter.info.isFallbackAdapter === true) return true;
  } catch (e) {}
  try {
    if (adapter.isFallbackAdapter === true) return true;
  } catch (e) {}
  return false;
}

function deviceDescriptor(adapter) {
  // Chrome requestDevice() without requiredLimits keeps *spec defaults* (e.g. 8192 tex,
  // 256 MiB buffers) even when the Apple Silicon adapter exposes higher tiers (WWDC25 / MDN).
  const requiredFeatures = [];
  if (adapter.features.has('timestamp-query')) requiredFeatures.push('timestamp-query');
  // Plant compact draws pass a nonzero firstInstance. Without this feature those draws are skipped.
  if (adapter.features.has('indirect-first-instance')) requiredFeatures.push('indirect-first-instance');
  const requiredLimits = {};
  const L = adapter.limits || {};
  for (const name of [
    'maxTextureDimension2D',
    'maxBufferSize',
    'maxStorageBufferBindingSize',
    'maxComputeInvocationsPerWorkgroup',
    'maxStorageBuffersPerShaderStage'
  ]) {
    if (typeof L[name] === 'number') requiredLimits[name] = L[name];
  }
  const desc = { label: 'windward' };
  if (requiredFeatures.length) desc.requiredFeatures = requiredFeatures;
  if (Object.keys(requiredLimits).length) desc.requiredLimits = requiredLimits;
  return desc;
}

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const barEl = $('bar');
const goEl = $('go');
const hintEl = $('hint');
const statsEl = $('stats');
const failEl = $('fail');
const menuBtn = $('menubtn');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function coarseOnly() {
  return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
}

function setStatus(text, t) {
  if (statusEl) statusEl.textContent = text;
  if (barEl) barEl.style.transform = 'scaleX(' + Math.max(0.02, t) + ')';
}
function fail(msg) {
  if (failEl) { failEl.hidden = false; failEl.textContent = msg; }
  if (goEl) goEl.hidden = true;
  if (statusEl) statusEl.textContent = 'This coast needs WebGPU.';
}
function failNoGpu() {
  fail(
    'Windward needs WebGPU on a real GPU.\n' +
    browserWebGpuHint() + '\n' +
    'There is no CPU-only / software-rasterizer path for this island.\n' +
    'Weak laptop with WebGPU: ?q=lite (Lite in the panel). Demo: ?rit'
  );
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const P = new Float32Array(16);
const V = new Float32Array(16);
const VP = new Float32Array(16);
const INV = new Float32Array(16);
const RVP = new Float32Array(16);
const SHVP = new Float32Array(16);
function ortho(out, l, r, b, t, n, f) {
  out.fill(0);
  out[0] = 2 / (r - l);
  out[5] = 2 / (t - b);
  out[10] = 1 / (n - f);
  out[12] = (l + r) / (l - r);
  out[13] = (t + b) / (b - t);
  out[14] = n / (n - f);
  out[15] = 1;
}
function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy * 0.5);
  const ri = 1 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = far * ri; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = near * far * ri; out[15] = 0;
}
// Karis 2014 Halton-23 subpixel jitter. Default on with TAA; ?taa=0 leaves the projection still.
const HALTON23 = [
  [0.5, 1 / 3], [0.25, 2 / 3], [0.75, 1 / 9], [0.125, 4 / 9],
  [0.625, 7 / 9], [0.375, 2 / 9], [0.875, 5 / 9], [0.0625, 8 / 9]
];
function lookOff(name) {
  const v = qstr.get(name);
  return v === '0' || v === 'off';
}
const TAA_ON = !lookOff('taa');
const FXAA_ON = !lookOff('fxaa');
const BLOOM_ON = !lookOff('bloom');
const TDENOISE_ON = !lookOff('tdenoise');
const FSR_ON = !lookOff('fsr');
// High draws the scene at canvas pixels. ?fsr=1 opts High into the 0.77 upsample.
// Lower tiers keep the default upsample. ?fsr=0 still turns the upsample off everywhere.
const FSR_SHRINK = FSR_ON && (detectQuality() !== 'high' || qstr.get('fsr') === '1' || qstr.get('fsr') === 'on');
const SMAA_ON = !lookOff('smaa');
const HIZ_ON = !lookOff('hiz');
const DEFERRED_ON = qstr.get('light') !== 'forward';
const ACES_ON = qstr.get('aces') === '1';
const GCULL_ON = !lookOff('gcull');
const POST_FLAGS = (TAA_ON ? 1 : 0) | (FXAA_ON ? 2 : 0) | (BLOOM_ON ? 4 : 0) | (TDENOISE_ON ? 8 : 0) | (FSR_ON ? 16 : 0) | (SMAA_ON ? 32 : 0) | (HIZ_ON ? 64 : 0);
function jitterProjection(out, w, h, frame) {
  // Display projection stays unjittered when TAA is turned off.
  if (!TAA_ON) return;
  const j = HALTON23[frame % HALTON23.length];
  out[8] += (j[0] - 0.5) * 2 / Math.max(w, 1);
  out[9] += (j[1] - 0.5) * 2 / Math.max(h, 1);
}
// A plant is kept while the sphere around its mesh touches the frustum (clip space 0 <= z <= w).
// Testing only the root dropped whole crowns when the camera looked up. The sphere grows by
// the furthest the vertex shader can move the mesh. Land: under 8 m per unit of sway weight in
// the strongest storm, plus 2 m for body push and leaf bob. Underwater: up to 1.3 times a
// vertex's height above the root. Revisit these if meshPlace or uwVegSway move plants further.
const PLANT_SEEN_WGSL = `
fn plantSeen(m: mat4x4<f32>, root: vec3<f32>, sc: f32, sy: f32, centreY: f32, radius: f32, sway: f32) -> bool {
  let h = radius * sc * max(sy, 1.0);
  let mid = centreY * sc * sy;
  let r = h + select(8.0 * sway + 2.0, 1.3 * max(mid + h, 0.0) + 0.5, root.y < -0.3);
  let c = vec3<f32>(root.x, root.y + mid, root.z);
  let t = transpose(m);
  var planes = array<vec4<f32>, 6>(t[3] + t[0], t[3] - t[0], t[3] + t[1], t[3] - t[1], t[2], t[3] - t[2]);
  for (var k = 0; k < 6; k++) {
    let p = planes[k];
    if (dot(p.xyz, c) + p.w < -r * length(p.xyz)) { return false; }
  }
  return true;
}
`;
const CULL_WGSL = PLANT_SEEN_WGSL + `
struct CullU { viewProj: mat4x4<f32>, count: u32, pad0: u32, pad1: u32, pad2: u32 }
struct CullIn { root: vec3<f32>, sc: f32, sy: f32, centreY: f32, radius: f32, sway: f32 }
@group(0) @binding(0) var<uniform> CULL: CullU;
@group(0) @binding(1) var<storage, read> cullIn: array<CullIn>;
@group(0) @binding(2) var<storage, read_write> cullVis: array<u32>;
@compute @workgroup_size(64)
fn csCull(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= CULL.count) { return; }
  let p = cullIn[i];
  cullVis[i] = select(0u, 1u, plantSeen(CULL.viewProj, p.root, p.sc, p.sy, p.centreY, p.radius, p.sway));
}
`;
// Compact visible plant instances and write indirect draw args. CPU collect still
// chooses LOD. This pass drops frustum misses and packs the survivors.
const COMPACT_WGSL = PLANT_SEEN_WGSL + `
struct CompactU { viewProj: mat4x4<f32>, count: u32, draws: u32, pad0: u32, pad1: u32 }
struct DrawRec { indexCount: u32, firstIndex: u32, baseVertex: i32, firstInst: u32, instCount: u32, outBase: u32, kept: u32, centreY: f32, radius: f32, sway: f32 }
@group(0) @binding(0) var<uniform> CU: CompactU;
@group(0) @binding(1) var<storage, read> instIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> draws: array<DrawRec>;
@group(0) @binding(3) var<storage, read_write> instOut: array<f32>;
@group(0) @binding(4) var<storage, read_write> indirect: array<u32>;
@group(0) @binding(5) var<storage, read_write> slots: array<atomic<u32>>;

fn drawOf(i: u32) -> u32 {
  var lo = 0u;
  var hi = CU.draws;
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (draws[mid].firstInst <= i) { lo = mid + 1u; } else { hi = mid; }
  }
  return lo - 1u;
}
fn seen(i: u32, d: u32) -> bool {
  let o = i * 12u;
  let root = vec3<f32>(instIn[o], instIn[o + 1u], instIn[o + 2u]);
  return plantSeen(CU.viewProj, root, instIn[o + 4u], instIn[o + 5u], draws[d].centreY, draws[d].radius, draws[d].sway);
}
@compute @workgroup_size(64)
fn csCount(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= CU.count || CU.draws == 0u) { return; }
  let d = drawOf(i);
  if (!seen(i, d)) { return; }
  // kept is filled by a single thread after this pass. Count into pad via atomics is unavailable
  // on a plain u32 field, so the scatter pass recounts. This entry only marks visibility in outBase.
    draws[d].kept = draws[d].kept;
}
@compute @workgroup_size(1)
fn csPrefix(@builtin(global_invocation_id) gid: vec3<u32>) {
  var run = 0u;
    for (var d = 0u; d < CU.draws; d++) {
    var kept = 0u;
    let a = draws[d].firstInst;
    let b = min(a + draws[d].instCount, CU.count);
    for (var i = a; i < b; i++) {
      if (seen(i, d)) { kept++; }
    }
    draws[d].kept = kept;
    draws[d].outBase = run;
    run += kept;
    atomicStore(&slots[d], 0u);
  }
}
@compute @workgroup_size(64)
fn csScatter(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= CU.count || CU.draws == 0u) { return; }
  let d = drawOf(i);
  if (!seen(i, d)) { return; }
  // One atomic slot per draw. The old scan recounted every earlier instance.
  let slot = atomicAdd(&slots[d], 1u);
  let dst = (draws[d].outBase + slot) * 12u;
  let src = i * 12u;
  for (var c = 0u; c < 12u; c++) { instOut[dst + c] = instIn[src + c]; }
}
@compute @workgroup_size(64)
fn csIndirect(@builtin(global_invocation_id) gid: vec3<u32>) {
  let d = gid.x;
  if (d >= CU.draws) { return; }
  let o = d * 5u;
  indirect[o] = draws[d].indexCount;
  indirect[o + 1u] = draws[d].kept;
  indirect[o + 2u] = draws[d].firstIndex;
  indirect[o + 3u] = bitcast<u32>(draws[d].baseVertex);
  indirect[o + 4u] = draws[d].outBase;
}
`;
// Centre height, radius and largest sway weight of each plant mesh, keyed by its first index.
// meshes is the list packed was built from, in the same order.
function plantMeshSpheres(packed, meshes) {
  const out = new Map(), v = packed.vert, ranges = packed.ranges;
  for (let s = 0; s < ranges.length; s++) {
    const end = s + 1 < ranges.length ? ranges[s + 1].base : v.length / 8;
    let lo = Infinity, hi = -Infinity, r2 = 0;
    for (let i = ranges[s].base; i < end; i++) { lo = Math.min(lo, v[i * 8 + 1]); hi = Math.max(hi, v[i * 8 + 1]); }
    const cy = (lo + hi) / 2;
    for (let i = ranges[s].base; i < end; i++) {
      const x = v[i * 8], y = v[i * 8 + 1] - cy, z = v[i * 8 + 2];
      r2 = Math.max(r2, x * x + y * y + z * z);
    }
    let sway = 0;
    for (const w of meshes[s].sway) sway = Math.max(sway, w);
    out.set(ranges[s].first, { cy: cy, r: Math.sqrt(r2), sway: sway });
  }
  return out;
}
function hizCode(samples) {
  const depthTy = samples > 1 ? 'texture_depth_multisampled_2d' : 'texture_depth_2d';
  return `
struct HizV { @builtin(position) clip: vec4<f32> }
@vertex fn vsHiz(@builtin(vertex_index) id: u32) -> HizV {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: HizV;
  o.clip = vec4<f32>(p[id], 0.0, 1.0);
  return o;
}
@group(0) @binding(0) var hizDepth: ${depthTy};
@fragment fn fsHizCopy(in: HizV) -> @location(0) vec4<f32> {
  let d = textureLoad(hizDepth, vec2<i32>(in.clip.xy), 0);
  return vec4<f32>(d, d, 0.0, 1.0);
}
@group(0) @binding(1) var hizSrc: texture_2d<f32>;
@fragment fn fsHizDown(in: HizV) -> @location(0) vec4<f32> {
  let px = vec2<i32>(in.clip.xy);
  let srcDim = vec2<i32>(textureDimensions(hizSrc));
  let base = px * 2;
  var mn = 1.0;
  var mx = 0.0;
  for (var y = 0; y < 2; y++) {
    for (var x = 0; x < 2; x++) {
      let q = clamp(base + vec2<i32>(x, y), vec2<i32>(0), srcDim - vec2<i32>(1));
      let v = textureLoad(hizSrc, q, 0);
      mn = min(mn, v.r);
      mx = max(mx, v.g);
    }
  }
  return vec4<f32>(mn, mx, 0.0, 1.0);
}
`;
}
// Box-average the planar mirror into the next mip. Rough water samples that chain.
function reflMipCode() {
  return `
struct ReflV { @builtin(position) clip: vec4<f32> }
@vertex fn vsReflMip(@builtin(vertex_index) id: u32) -> ReflV {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: ReflV;
  o.clip = vec4<f32>(p[id], 0.0, 1.0);
  return o;
}
@group(0) @binding(1) var reflSrc: texture_2d<f32>;
@fragment fn fsReflDown(in: ReflV) -> @location(0) vec4<f32> {
  let px = vec2<i32>(in.clip.xy);
  let srcDim = vec2<i32>(textureDimensions(reflSrc));
  let base = px * 2;
  var sum = vec4<f32>(0.0);
  for (var y = 0; y < 2; y++) {
    for (var x = 0; x < 2; x++) {
      let q = clamp(base + vec2<i32>(x, y), vec2<i32>(0), srcDim - vec2<i32>(1));
      sum += textureLoad(reflSrc, q, 0);
    }
  }
  return sum * 0.25;
}
`;
}
function viewFrom(eye, right, up, fwd, out) {
  const zx = -fwd[0], zy = -fwd[1], zz = -fwd[2];
  out[0] = right[0]; out[1] = up[0]; out[2] = zx; out[3] = 0;
  out[4] = right[1]; out[5] = up[1]; out[6] = zy; out[7] = 0;
  out[8] = right[2]; out[9] = up[2]; out[10] = zz; out[11] = 0;
  out[12] = -(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]);
  out[13] = -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
}
function matmul(a, b, o) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}
function invert(a, o) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return;
  det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
}

function cameraVectors(yaw, pitch, fwd, right, up) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  fwd[0] = sy * cp; fwd[1] = sp; fwd[2] = -cy * cp;
  right[0] = cy; right[1] = 0; right[2] = sy;
  up[0] = right[1] * fwd[2] - right[2] * fwd[1];
  up[1] = right[2] * fwd[0] - right[0] * fwd[2];
  up[2] = right[0] * fwd[1] - right[1] * fwd[0];
}
// Positive roll drops the right side of the frame (bank into a right turn).
function rollBasis(fwd, right, up, roll) {
  if (!roll) return;
  const c = Math.cos(roll), s = Math.sin(roll);
  const rx = right[0], ry = right[1], rz = right[2];
  const ux = up[0], uy = up[1], uz = up[2];
  right[0] = rx * c + ux * s; right[1] = ry * c + uy * s; right[2] = rz * c + uz * s;
  up[0] = ux * c - rx * s; up[1] = uy * c - ry * s; up[2] = uz * c - rz * s;
}
// View-only. Collision, spots, and the shadow eye stay on the logical camera.
const present = { y: 0, pitch: 0, roll: 0 };
// Play feel: aim* takes look deltas; yaw/pitch ease toward them (adaptive rate).
// xyz eases the picture only. Wish uses eased yaw so move turns with the look.
// Captures / Places / orbit / trips snap via snapCamFeel().
const camFeel = { x: 0, y: 0, z: 0, aimYaw: 0, aimPitch: 0, ready: 0 };
function snapCamFeel() {
  camFeel.x = camX; camFeel.y = camY; camFeel.z = camZ;
  camFeel.aimYaw = yaw; camFeel.aimPitch = pitch;
  camFeel.ready = 1;
}
function lookYP(dx, dy, dz) {
  const horiz = Math.hypot(dx, dz) || 1e-4;
  return [Math.atan2(dx, -dz), Math.atan2(dy, horiz)];
}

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

// Card copy lives in a deferred chunk so the critical pack stays under the ceiling.
// Direct eval so it can see WEATHER / ENV_OPEN and publish PLACES and SPACES here.
eval(document.getElementById('ww-deferred-places').textContent);
// The water the island opens with and keeps.
// amp 1.18: stronger cnoidal crash energy into FLIP/coast (still C∞; density unchanged).
const WATER = { amp: 1.18, spd: 0.98, frq: 0.88, dir: 0.08, layers: 7, cx: 0.9, rough: 0.09, refl: 0.82, refr: 1.15, alpha: 1, depthK: 0.55, sun: 1.02, sky: 1.02, sunAng: -0.1, sim: 1, rip: 0.75, ripSpd: 0.95, disturb: 0.85, ripSize: 1.15, deep: [0.012, 0.08, 0.11], shal: [0.05, 0.26, 0.24], mood: [0.55, 0.15, 0.12, 0.95] };
const WP_KEYS = ['amp', 'spd', 'frq', 'dir', 'layers', 'cx', 'rough', 'refl', 'refr', 'alpha', 'depthK', 'sun', 'sky', 'sunAng', 'sim', 'rip', 'ripSpd', 'disturb', 'ripSize'];
const wp = {
  amp: 1, spd: 1, frq: 1, dir: 0, layers: 8, cx: 1, rough: 0, refl: 1, refr: 1, alpha: 1, depthK: 1,
  sun: 1, sky: 1, sunAng: 0, sim: 1, rip: 1, ripSpd: 1, disturb: 1, ripSize: 1.3, paused: 0,
  deep: [0.01, 0.05, 0.11], shal: [0.02, 0.13, 0.16], mood: [0, 0, 0, 1]
};
let orbit = false;
let orbitYaw = 0.5, orbitPitch = 0.38, orbitDist = 28;
let targetX = 0, targetZ = 0;
let simOx = -60, simOz = -60;
const simDomain = 120;
let pendingSplat = null;
let ripClear = 0;
let trip = null;
let capTimer = 0;
let downX = 0, downY = 0, moved = 0;

const waveScratch = { dir: NaN, frq: NaN, n: 0, dx: new Float32Array(8), dz: new Float32Array(8), k: new Float32Array(8), len: new Float32Array(8), kP: 0, wP: 0 };
const heardScratch = {};
function heardMix(bugs, birds) {
  for (const k in heardScratch) delete heardScratch[k];
  if (bugs) for (const k in bugs) heardScratch[k] = bugs[k];
  if (birds) for (const k in birds) heardScratch[k] = birds[k];
  return heardScratch;
}
function waveAxes(n, frq) {
  if (waveScratch.dir === wp.dir && waveScratch.frq === frq && waveScratch.n === n) return;
  const cs = Math.cos(wp.dir), sn = Math.sin(wp.dir);
  waveScratch.kP = Math.PI * 2 / WAVES[0][3] * frq;
  waveScratch.wP = Math.sqrt(9.81 * waveScratch.kP);
  for (let i = 0; i < n; i++) {
    const w = WAVES[i];
    const len0 = Math.hypot(w[0], w[1]) || 1;
    const dx0 = w[0] / len0, dz0 = w[1] / len0;
    waveScratch.dx[i] = dx0 * cs - dz0 * sn;
    waveScratch.dz[i] = dx0 * sn + dz0 * cs;
    waveScratch.len[i] = w[3] / frq;
    waveScratch.k[i] = Math.PI * 2 / waveScratch.len[i];
  }
  waveScratch.dir = wp.dir;
  waveScratch.frq = frq;
  waveScratch.n = n;
}
function waveY(world, x, z, time) {
  // CPU walk/swim surface — track GPU seaAt height family (not tip XZ throw).
  // Dry / barely-wet bed must not invent a high Gerstner free surface (underwater false +).
  const damp0 = fieldDamp(world, x, z);
  const bed = fieldSample(world, x, z);
  const D = Math.max(-bed, 0.25);
  const damp = Math.max(damp0, 0.7 * smooth01(5, 0.6, D));
  const frq = Math.max(wp.frq, 0.2);
  let y = 0;
  const n = Math.max(1, Math.min(WAVES.length, wp.layers | 0));
  waveAxes(n, frq);
  const kP = waveScratch.kP, wP = waveScratch.wP;
  for (let i = 0; i < n; i++) {
    const w = WAVES[i];
    const dx = waveScratch.dx[i], dz = waveScratch.dz[i];
    const len = waveScratch.len[i];
    const k = waveScratch.k[i];
    const feel = 1 - smooth01(len * 0.08, len * 0.45, D);
    let As = w[2] * wp.amp * env.sea * damp * (1 + feel * 0.55);
    if (i < 2) As *= 1 - 0.58 * smooth01(1.6, 7.5, D);
    if (i >= 4) As *= wp.cx;
    if (i >= 3 && i < 6) As *= 0.22;
    const Q = Math.min(w[4] + feel * 0.45, 1.05);
    const steep = k * As * Q;
    if (steep > 0.72) As *= 0.72 / steep;
    As *= 1 - (1 - smooth01(0.35, 2.2, D)) * 0.18;
    const kh = Math.min(k * D, 8);
    const th = Math.max(Math.tanh(kh), 0.045);
    const kUse = k / Math.max(Math.sqrt(th), 0.2);
    if (i < 3) {
      const kh2 = Math.min(kUse * D * 2, 10);
      const cgFrac = 0.5 * (1 + kh2 / Math.max(Math.sinh(kh2), 1e-3));
      const cgRel = Math.max(Math.sqrt(th) * cgFrac, 0.08) / 0.5;
      const grow = Math.min(1.4, Math.max(1, Math.sqrt(1 / Math.min(cgRel, 1))));
      As *= 1 + (grow - 1) * smooth01(1.95, 0.15, Math.min(kUse * D, 6));
    }
    // Helio/Rockstar depth amp cap — match GPU seaAt / shore couple.
    As = Math.min(As, 0.42 * D + 0.14);
    const omega = (i === 1 ? wP * (kUse / kP) : Math.sqrt(9.81 * kUse)) * wp.spd * Math.sqrt(th);
    const s = Math.sin(kUse * (dx * x + dz * z) - omega * time);
    y += As * s;
    if (i <= 2 && kUse * D < 2.35) {
      const tip = Math.pow(Math.max(0, Math.min(1, s)), 2.05);
      const bandK = i === 0 ? 0.55 : i === 1 ? 0.38 : 0.28;
      const plunge = tip * smooth01(2.8, 0.5, D) * 0.28;
      y += As * tip * plunge * (0.18 + 0.28 * tip) * bandK;
    }
  }
  // Walkable foreshore: collapse phantom crest toward bed/film so dry sand ≠ underwater.
  if (bed > -0.15) {
    const dryK = smooth01(-0.15, 0.12, bed);
    const filmCap = Math.max(bed - 0.02, -0.08);
    y = y * (1 - dryK) + Math.min(y, filmCap) * dryK;
  }
  return y;
}

function lerpAng(a, b, u) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * u;
}
function ease01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
function smoother01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}
function putPlace(p) {
  WP_KEYS.forEach((k) => { wp[k] = p[k]; });
  wp.deep[0] = p.deep[0]; wp.deep[1] = p.deep[1]; wp.deep[2] = p.deep[2];
  wp.shal[0] = p.shal[0]; wp.shal[1] = p.shal[1]; wp.shal[2] = p.shal[2];
  wp.mood[0] = p.mood[0]; wp.mood[1] = p.mood[1]; wp.mood[2] = p.mood[2]; wp.mood[3] = p.mood[3];
}
// The view the island opens on: a slow look round the lagoon from a little above it.
function openOrbit() {
  const s = spots[3] || spots[0];
  putPlace(WATER);
  trip = null;
  orbit = true;
  targetX = s.x + Math.sin(s.yaw) * 14;
  targetZ = s.z - Math.cos(s.yaw) * 14;
  orbitYaw = s.yaw + Math.PI; orbitPitch = 0.36; orbitDist = 22;
  applyOrbitPose();
  markPlace(-1);
}
function applyOrbitPose() {
  const op = -orbitPitch;
  const cp = Math.cos(op), sp = Math.sin(op);
  const fx = Math.sin(orbitYaw) * cp;
  const fy = sp;
  const fz = -Math.cos(orbitYaw) * cp;
  camX = targetX - fx * orbitDist;
  camY = 0.4 - fy * orbitDist;
  camZ = targetZ - fz * orbitDist;
  yaw = orbitYaw;
  pitch = op;
}
function showCaption(p) {
  const el = $('caption');
  if (!el) return;
  el.replaceChildren();
  const b = document.createElement('b');
  b.textContent = p.title;
  const s = document.createElement('span');
  s.textContent = p.line;
  el.append(b, s);
  el.classList.add('show');
  capTimer = 3.6;
}
function markPlace(i) {
  // Places strip lists SPACES; highlight every card whose spot matches this place.
  document.querySelectorAll('#places button').forEach((b, n) => {
    const s = SPACES[n];
    const on = !!(s && s.spot === i);
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}
function markSpace(i) {
  document.querySelectorAll('#places button').forEach((b, n) => {
    const on = n === i;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}
function syncPlacesOpen() {
  const b = $('placebtn');
  if (!b) return;
  b.setAttribute('aria-controls', 'places');
  b.setAttribute('aria-expanded', document.body.classList.contains('places-open') ? 'true' : 'false');
}
function releaseSpace() {
  envCineRelease();
  markSpace(-1);
}
function spaceSpec(i) {
  const s = SPACES[i];
  const spec = { hour: s.hour, wx: s.wx, v: s.v, wet: s.wet, dur: s.dur, id: i, astroDay: 0, spaceId: 0 };
  // Moonlit Island keeps its weather row and its ease, and lands on the hour tonight's
  // real moon stands highest, once the island sun is below the twilight.
  if (i === 6 && typeof astroMoonlitHour === 'function') {
    const pick = astroMoonlitHour();
    spec.hour = pick.hour;
    spec.astroDay = pick.day;
    spec.spaceId = 7;
  }
  return spec;
}
// Apply space i. By default eases hour/weather; snap jumps them. keepEnv leaves weather,
// clouds, and time of day alone (Places strip + number keys). cam snaps to the composed
// framing (shots[]) on this frame: position, exposure, and immersion. No fly arc.
function applySpace(i, opt) {
  const s = SPACES[i];
  if (!s) return;
  const o = opt || {};
  if (!o.keepEnv) {
    const same = env.spacePick === i && (env._cine || env.pin);
    if (o.snap) envCineSnap(spaceSpec(i));
    else if (!same) envCineBegin(spaceSpec(i));
  }
  markSpace(i);
  if (o.cam && (s.cave || (s.spot != null && spots[s.spot]))) { trip = null; goShot(i); }
  if (!o.quiet) showCaption(s);
}
// Go to place i. animate=true still flies the scenic arc (spacecam / legacy); chrome snaps.
function goPlace(i, animate) {
  const s = spots[i];
  if (!s || !PLACES[i]) return;
  markPlace(i);
  showCaption(PLACES[i]);
  if (!animate) { trip = null; goSpot(i); return; }
  orbit = false;
  mode = 2;
  setFlyMode(true);
  const apart = Math.hypot(s.x - camX, s.y - camY, s.z - camZ);
  // One smooth arc, as high as it has to be to pass over the ground and the trees between.
  const clear = Math.min(22, apart * 0.25);
  let lift = Math.min(72, apart * 0.28);
  for (let k = 1; k < 48 && apart > 2; k++) {
    const u = ease01(k / 48), arc = Math.sin(Math.PI * u);
    const g = fieldSample(world, camX + (s.x - camX) * u, camZ + (s.z - camZ) * u);
    // Close to either end only the ground matters: one end may be under water.
    const need = arc > 0.2 ? Math.max(g, 0) + clear * Math.min(1, arc * 1.2) : g + 0.4;
    lift = Math.max(lift, Math.min(150, (need - camY - (s.y - camY) * u) / arc));
  }
  trip = { t: 0, dur: Math.min(7, 2 + (apart + lift) / 80), i: i, x: camX, y: camY, z: camZ, yaw: yaw, pitch: pitch, lift: lift, far: apart > 2 };
}
function advanceTrip(dt) {
  const s = spots[trip.i];
  trip.t += dt;
  const u = smoother01(trip.t / trip.dur);
  if (u >= 1) { const i = trip.i; trip = null; goSpot(i); return; }
  const arc = Math.sin(Math.PI * u);
  camX = trip.x + (s.x - trip.x) * u;
  camZ = trip.z + (s.z - trip.z) * u;
  camY = trip.y + (s.y - trip.y) * u + arc * trip.lift;
  // Never through the ground, whatever the arc missed. Both ends are exact: one is under water.
  const d = Math.min(2, fieldSample(world, camX, camZ) + 0.5 - camY);
  if (d > -2 && trip.far) camY += (d + 2) * (d + 2) / 8 * Math.min(1, arc * 8);
  // The look arrives a little before the body, so the flight feels aimed.
  const look = smoother01(Math.min(1, (trip.t / trip.dur) * 1.22));
  yaw = lerpAng(trip.yaw, s.yaw, look);
  // Looking a little down at the island while high over it.
  pitch = trip.pitch + (s.pitch - trip.pitch) * look - arc * Math.min(0.3, trip.lift / 150);
}
function dropRipple(cx, cy) {
  const canvas = $('c');
  const rect = canvas.getBoundingClientRect();
  const nx = ((cx - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((cy - rect.top) / rect.height) * 2;
  cameraVectors(yaw, pitch, fwd, right, up);
  const th = Math.tan((60 * Math.PI / 180) * 0.5);
  const aspect = rect.width / Math.max(rect.height, 1);
  let dx = fwd[0] + right[0] * nx * th * aspect + up[0] * ny * th;
  let dy = fwd[1] + right[1] * nx * th * aspect + up[1] * ny * th;
  let dz = fwd[2] + right[2] * nx * th * aspect + up[2] * ny * th;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  if (dy > -0.0008) return;
  const t = -camY / dy;
  if (t < 0.2 || t > 500) return;
  const x = camX + dx * t;
  const z = camZ + dz * t;
  const half = simDomain * 0.5;
  if (Math.abs(x - (simOx + half)) > half * 0.9 || Math.abs(z - (simOz + half)) > half * 0.9) {
    simOx = x - half;
    simOz = z - half;
    ripClear = 1;
  }
  pendingSplat = { x: x, z: z, s: 0.34 * wp.disturb, r: Math.max(0.35, wp.ripSize) };
}
function bindStudio() {
  const nav = $('places');
  if (!nav) return;
  // One Places strip: keys 1–9. Click snaps the camera; weather/clouds/hour stay put.
  SPACES.forEach((p, id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card';
    const sw = document.createElement('i');
    sw.style.background = p.swatch;
    sw.textContent = String(id + 1);
    const name = document.createElement('b');
    name.textContent = p.title;
    const line = document.createElement('span');
    line.textContent = p.line;
    b.append(sw, name, line);
    b.addEventListener('click', () => {
      document.body.classList.remove('hour-open', 'weather-open');
      document.body.classList.add('places-open');
      applySpace(id, { cam: true, keepEnv: true });
    });
    nav.append(b);
  });
  markSpace(env.spacePick);
  $('placebtn').addEventListener('click', () => {
    document.body.classList.remove('hour-open', 'weather-open');
    document.body.classList.toggle('places-open');
    syncPlacesOpen();
  });
  bindPickMenus();
  bindDepthHold('sinkbtn', 1);
  bindDepthHold('risebtn', -1);
  $('walkbtn').addEventListener('click', () => {
    trip = null;
    orbit = false;
    setFlyMode(false);
    mode = 2;
    document.body.classList.add('playing', 'studio');
    document.body.classList.remove('places-open', 'cinema');
    syncPlacesOpen();
    showModeHint(false);
    if (!coarseOnly()) tryLockPointer();
  });
  const flyBtn = $('flybtn');
  if (flyBtn) flyBtn.addEventListener('click', () => {
    trip = null;
    orbit = false;
    mode = 2;
    document.body.classList.add('playing', 'studio');
    document.body.classList.remove('places-open', 'cinema');
    syncPlacesOpen();
    setFlyMode(true);
    showModeHint(true);
    if (!coarseOnly()) tryLockPointer();
  });
  const musicBtn = $('musicbtn');
  if (musicBtn) musicBtn.addEventListener('click', () => { musicOn = !musicOn; paintMusic(); });
  const sfxBtn = $('sfxbtn');
  if (sfxBtn) sfxBtn.addEventListener('click', () => setSfx(!sfxOn));
  paintSfx();
  $('watchbtn').addEventListener('click', () => {
    const on = !document.body.classList.contains('cinema');
    document.body.classList.toggle('cinema', on);
    document.body.classList.remove('places-open', 'cinema-peek');
    syncPlacesOpen();
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) document.body.classList.remove('cinema', 'cinema-peek');
  });
  addEventListener('mousemove', (e) => {
    if (!document.body.classList.contains('cinema')) return;
    document.body.classList.toggle('cinema-peek', e.clientY > innerHeight - 88);
  });
}

const SIM_WGSL = `struct Sim {
  splat: vec4<f32>,
  k: vec4<f32>,
  origin: vec2<f32>,
  pad: vec2<f32>,
}
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> S: Sim;
struct SV { @builtin(position) clip: vec4<f32> }
@vertex fn vs(@builtin(vertex_index) i: u32) -> SV {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: SV;
  o.clip = vec4<f32>(p[i], 0.0, 1.0);
  return o;
}
@fragment fn fs(in: SV) -> @location(0) vec4<f32> {
  let dim = 256;
  let p = vec2<i32>(in.clip.xy);
  let c = textureLoad(srcTex, p, 0);
  let h = c.r;
  let v = c.g;
  let L = textureLoad(srcTex, clamp(p + vec2<i32>(-1, 0), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let R = textureLoad(srcTex, clamp(p + vec2<i32>(1, 0), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let U = textureLoad(srcTex, clamp(p + vec2<i32>(0, -1), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let D = textureLoad(srcTex, clamp(p + vec2<i32>(0, 1), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let lap = L + R + U + D - 4.0 * h;
  let edge = f32(p.x == 0 || p.y == 0 || p.x == dim - 1 || p.y == dim - 1);
  var nv = v * mix(S.k.y, 0.8, edge) + lap * S.k.x;
  var nh = h + nv;
  let uv = (vec2<f32>(p) + vec2<f32>(0.5)) / f32(dim);
  let xz = S.origin + uv * S.k.z;
  let d = length(xz - S.splat.xy);
  let rad = max(S.splat.w, 0.35);
  if (S.splat.z != 0.0 && d < rad * 3.2) {
    let g = exp(-(d * d) / (rad * rad));
    let ring = exp(-(d * d) / (rad * rad * 2.6));
    nh += S.splat.z * (g * 1.15 - ring * 0.62);
  }
  return vec4<f32>(clamp(nh, -1.6, 1.6), clamp(nv, -0.8, 0.8), 0.0, 1.0);
}
`;

let audio = null;
let score = null;
let muted = false;
let musicOn = true;
// Everything the island makes by itself: surf, wind, rain, birds, insects, frogs, bubbles.
// The music is not one of them and has its own switch.
let sfxOn = true;
try { sfxOn = localStorage.getItem('ww-sfx') !== '0'; } catch (e) {}
let musicVol = 0.88;

function setSfx(on) {
  sfxOn = on;
  try { localStorage.setItem('ww-sfx', on ? '1' : '0'); } catch (e) {}
  // A short ramp, so that the switch is not itself a click.
  if (audio) audio.sfx.gain.setTargetAtTime(on ? 1 : 0, audio.ac.currentTime, 0.03);
  paintSfx();
}
function paintSfx() {
  const b = $('sfxbtn');
  if (!b) return;
  b.textContent = sfxOn ? 'Sound' : 'Muted';
  b.setAttribute('aria-pressed', sfxOn ? 'true' : 'false');
}
function paintMusic() {
  const b = $('musicbtn');
  if (!b) return;
  b.textContent = musicOn ? 'Music' : 'Quiet';
  b.setAttribute('aria-pressed', musicOn ? 'true' : 'false');
}

const K = Object.create(null);
const ARROWS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].forEach((c) => { K[c] = 0; });
let lookX = 0, lookY = 0, lookYawAdd = 0, lookPitchAdd = 0, dragging = false, touchN = 0;
let stickX = 0, stickZ = 0, stickSprint = 0, touchDive = 0, wet = false;
const finger = new Map();
let moveId = null, lookId = null;
let velX = 0, velY = 0, velZ = 0, hop = 0, hopV = 0;
// What a walker cannot pass through: trunks, boulders and the skiff as upright columns,
// coral and sea stacks as domes. Each is a circle on the plan at the eye's height.
let walkHits = []; // x, z, radius of each column, as it is planted
let reefBlocks = null;
let walkC = null, walkL = null, walkGrid = null; // x, z, radius, centre height, dome?; links; 4 m cells of both
// The pad keeps the near plane out of the bark and no more: a walker fits between any two
// trunks that stand apart.
const WALK_PAD = 0.22, WALK_CELL = 4;
const walkOut = [0, 0];
// The height the eye came to stand at on the last step, before any easing toward it.
let walkEye = 1e9;

// T / Hour and R / Weather open pickers. Shift+T / Shift+R still step for capture.
function stepHour(back) {
  releaseSpace();
  envNextStop(back);
  envSnapHour(env.goal != null ? env.goal : env.hour);
  showCaption(envLabel());
  paintPickMenus();
}
function stepWeather(back) {
  releaseSpace();
  const names = Object.keys(WEATHER), i = names.indexOf(env.wx) + (back ? -1 : 1);
  env.auto = i < 0 || i >= names.length;
  if (env.auto) {
    env.hold = 240;
  } else {
    envSet(names[(i + names.length) % names.length], true);
    env.hold = 1e9;
  }
  showCaption(envLabel());
  paintPickMenus();
}
function syncPickOpen() {
  const hourBtn = $('hourbtn'), skyBtn = $('skybtn');
  if (hourBtn) hourBtn.setAttribute('aria-expanded', document.body.classList.contains('hour-open') ? 'true' : 'false');
  if (skyBtn) skyBtn.setAttribute('aria-expanded', document.body.classList.contains('weather-open') ? 'true' : 'false');
  syncPlacesOpen();
}
// Close Hour / Weather pick trays and return to the chrome dock.
function closePickMenus() {
  document.body.classList.remove('hour-open', 'weather-open');
  syncPickOpen();
}
function pickHour(stopH) {
  releaseSpace();
  envSnapHour(stopH);
  // Leave the Hour menu open next to the chrome so another stop can be chosen.
  document.body.classList.remove('weather-open', 'places-open');
  document.body.classList.add('hour-open');
  showCaption(envLabel());
  paintPickMenus();
  syncPickOpen();
}
function pickWeather(wx) {
  releaseSpace();
  if (wx === 'auto') {
    env.auto = true;
    env.hold = 240;
  } else {
    env.auto = false;
    envSet(wx, true);
    env.hold = 1e9;
  }
  // Leave the Weather menu open next to the chrome so another kind can be chosen.
  document.body.classList.remove('hour-open', 'places-open');
  document.body.classList.add('weather-open');
  showCaption(envLabel());
  paintPickMenus();
  syncPickOpen();
}
function paintPickMenus() {
  const hourMenu = $('hourmenu');
  if (hourMenu) {
    const from = env.goal != null ? env.goal : env.hour;
    hourMenu.querySelectorAll('button[data-h]').forEach((b) => {
      const h = +b.dataset.h;
      b.classList.toggle('on', Math.abs(h - from) < 0.2);
    });
  }
  const wxMenu = $('weathermenu');
  if (wxMenu) {
    wxMenu.querySelectorAll('button[data-wx]').forEach((b) => {
      const id = b.dataset.wx;
      const held = !!(env.pin || env._cine);
      b.classList.toggle('on', !held && (id === 'auto' ? env.auto : (!env.auto && id === env.wx)));
    });
  }
}
function makePickBack(menu) {
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'back';
  back.textContent = 'Back';
  back.setAttribute('aria-label', 'Back to menu');
  back.addEventListener('click', (e) => {
    e.stopPropagation();
    closePickMenus();
  });
  menu.prepend(back);
  return back;
}
function bindPickMenus() {
  const hourMenu = $('hourmenu'), wxMenu = $('weathermenu');
  if (hourMenu && !hourMenu.dataset.ready) {
    hourMenu.dataset.ready = '1';
    makePickBack(hourMenu);
    DAY_STOPS.forEach(([h, name]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.h = String(h);
      b.textContent = name;
      b.addEventListener('click', () => pickHour(h));
      hourMenu.append(b);
    });
  }
  if (wxMenu && !wxMenu.dataset.ready) {
    wxMenu.dataset.ready = '1';
    makePickBack(wxMenu);
    const auto = document.createElement('button');
    auto.type = 'button';
    auto.dataset.wx = 'auto';
    auto.textContent = 'Auto';
    auto.addEventListener('click', () => pickWeather('auto'));
    wxMenu.append(auto);
    Object.keys(WEATHER).forEach((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.wx = id;
      b.textContent = WEATHER[id][0];
      b.addEventListener('click', () => pickWeather(id));
      wxMenu.append(b);
    });
  }
  const hourBtn = $('hourbtn'), skyBtn = $('skybtn');
  if (hourBtn) {
    hourBtn.setAttribute('aria-controls', 'hourmenu');
    hourBtn.setAttribute('aria-expanded', 'false');
    hourBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      document.body.classList.remove('places-open', 'weather-open');
      document.body.classList.toggle('hour-open');
      paintPickMenus();
      syncPickOpen();
    });
  }
  if (skyBtn) {
    skyBtn.setAttribute('aria-controls', 'weathermenu');
    skyBtn.setAttribute('aria-expanded', 'false');
    skyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      document.body.classList.remove('places-open', 'hour-open');
      document.body.classList.toggle('weather-open');
      paintPickMenus();
      syncPickOpen();
    });
  }
  paintPickMenus();
  syncPickOpen();
}
function paintMoveMode() {
  const w = $('walkbtn'), f = $('flybtn');
  if (w) w.setAttribute('aria-pressed', fly ? 'false' : 'true');
  if (f) f.setAttribute('aria-pressed', fly ? 'true' : 'false');
}
function paintDepthButtons() {
  const show = coarseOnly() && (fly || wet);
  const s = $('sinkbtn'), r = $('risebtn');
  if (s) s.hidden = !show;
  if (r) r.hidden = !show;
  if (!show) touchDive = 0;
}
function bindDepthHold(id, dir) {
  const b = $(id);
  if (!b || b.dataset.ready) return;
  b.dataset.ready = '1';
  const down = (e) => {
    e.preventDefault();
    e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch (err) {}
    touchDive = dir;
    b.setAttribute('aria-pressed', 'true');
  };
  const up = () => {
    if (touchDive === dir) touchDive = 0;
    b.setAttribute('aria-pressed', 'false');
  };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
}
function setFlyMode(on) {
  fly = !!on;
  if (fly) { dive = 0; wet = false; }
  velX = velY = velZ = 0;
  paintMoveMode();
  paintDepthButtons();
}
function showModeHint(flying) {
  hintEl.textContent = coarseOnly()
    ? (flying
      ? 'Drag the left side to fly. Drag the right side to look. Down and Up are in the bar.'
      : 'Drag the left side to move. Drag the right side to look. In the water, Down and Up are in the bar.')
    : (flying
      ? 'Mouse looks. W flies. Space up, Q down. F walks.'
      : 'Mouse looks. WASD moves. Shift runs. F flies.');
  showHint = 6;
  hintEl.classList.add('show');
}
function tryLockPointer() {
  const canvas = $('c');
  if (!canvas || document.pointerLockElement === canvas || qstr.has('shot')) return;
  const fail = () => {
    hintEl.textContent = 'Click the picture to look';
    showHint = 4;
    hintEl.classList.add('show');
  };
  try {
    const req = canvas.requestPointerLock({ unadjustedMovement: true });
    if (req && typeof req.then === 'function') req.catch(fail);
  } catch (err) {
    try { canvas.requestPointerLock(); } catch (e2) { fail(); }
  }
}
// Opaque swapchain paints black on configure — cover hides that gap until first present.
// Do NOT keep this until Enter: the cover is sky blue (#8eb0c4) and reads as a dead solid screen.
function dismissBootCover() {
  const bootCover = $('bootcover');
  if (!bootCover || bootCover.dataset.dismissed === '1') return;
  bootCover.dataset.dismissed = '1';
  bootCover.classList.add('gone');
  setTimeout(() => { try { bootCover.remove(); } catch (e) {} }, 400);
}
function walkBuild() {
  const B = reefBlocks || [], nc = walkHits.length / 3, n = nc + B.length / 4;
  walkC = new Float32Array(n * 5);
  for (let i = 0; i < nc; i++) walkC.set([walkHits[i * 3], walkHits[i * 3 + 1], walkHits[i * 3 + 2], 0, 0], i * 5);
  for (let i = 0; i < B.length / 4; i++) walkC.set([B[i * 4], B[i * 4 + 2], B[i * 4 + 3], B[i * 4 + 1], 1], (nc + i) * 5);
  // Two columns too close to walk between are one obstacle: the gap is closed by a link from
  // one to the other, so the pair is walked round like a wall and has no notch to stop in.
  // A link is the two circles and the straight sides that touch both; its last number is
  // the slant of those sides, which is how far along the link the nearest side leans.
  const L = [], linked = new Uint8Array(n);
  for (let i = 0; i < nc * 3; i += 3) {
    for (let j = i + 3; j < nc * 3; j += 3) {
      const dx = walkHits[j] - walkHits[i];
      if (Math.abs(dx) > 7) continue;
      const ri = walkHits[i + 2], rj = walkHits[j + 2], d = Math.hypot(dx, walkHits[j + 1] - walkHits[i + 1]);
      if (d >= ri + rj + WALK_PAD * 2 + 0.15) continue;
      // A column standing wholly within another adds nothing to it.
      if (d <= Math.abs(ri - rj)) { linked[(ri < rj ? i : j) / 3] = 1; continue; }
      const s = (ri - rj) / d;
      linked[i / 3] = linked[j / 3] = 1;
      L.push(walkHits[i], walkHits[i + 1], walkHits[j], walkHits[j + 1], ri, rj, s / Math.sqrt(1 - s * s));
    }
  }
  walkL = new Float32Array(L);
  // Everything is listed in every cell it reaches into, so a step reads one cell. Links are
  // listed as -1 - their offset. A link's ends are its columns, which are then not listed
  // themselves: the two would push a walker different ways where they meet.
  walkGrid = new Map();
  const list = (id, xa, xb, za, zb) => {
    const x1 = Math.floor(xb / WALK_CELL), z1 = Math.floor(zb / WALK_CELL);
    for (let cz = Math.floor(za / WALK_CELL); cz <= z1; cz++) {
      for (let cx = Math.floor(xa / WALK_CELL); cx <= x1; cx++) {
        const key = (cx + 512) * 1024 + cz + 512, cell = walkGrid.get(key);
        if (cell) cell.push(id); else walkGrid.set(key, [id]);
      }
    }
  };
  for (let i = 0; i < n * 5; i += 5) {
    const r = walkC[i + 2] + WALK_PAD;
    if (!linked[i / 5]) list(i, walkC[i] - r, walkC[i] + r, walkC[i + 1] - r, walkC[i + 1] + r);
  }
  for (let j = 0; j < L.length; j += 7) {
    const r = Math.max(L[j + 4], L[j + 5]) + WALK_PAD;
    list(-1 - j, Math.min(L[j], L[j + 2]) - r, Math.max(L[j], L[j + 2]) + r, Math.min(L[j + 1], L[j + 3]) - r, Math.max(L[j + 1], L[j + 3]) + r);
  }
}
// Moves a point out of whatever it stands in, to the nearest edge: walking into a trunk
// slides round it, and an eye set down inside one is put beside it, never held there.
// Returns 0 if the point stood free, 1 if it was moved and came to rest, 2 if it was still
// being moved after six rounds, as it is in a nook where two obstacles meet at a sharp angle.
function walkFree(x, z, y) {
  let pass = 0;
  for (; pass < 6 && walkGrid; pass++) {
    const cell = walkGrid.get((Math.floor(x / WALK_CELL) + 512) * 1024 + Math.floor(z / WALK_CELL) + 512);
    if (!cell) break;
    let hit = false;
    for (let k = 0; k < cell.length; k++) {
      const i = cell[k];
      let ox, oz, R;
      if (i < 0) {
        // The circle of a link that the point is nearest to: found along the slant of the
        // link's side, not straight across, or the wider end would stand out of its link.
        const j = -1 - i, bx = walkL[j + 2] - walkL[j], bz = walkL[j + 3] - walkL[j + 1], px = x - walkL[j], pz = z - walkL[j + 1];
        const t = Math.max(0, Math.min(1, (px * bx + pz * bz - Math.abs(px * bz - pz * bx) * walkL[j + 6]) / (bx * bx + bz * bz)));
        ox = walkL[j] + bx * t; oz = walkL[j + 1] + bz * t; R = walkL[j + 4] + (walkL[j + 5] - walkL[j + 4]) * t + WALK_PAD;
      } else {
        ox = walkC[i]; oz = walkC[i + 1]; R = walkC[i + 2] + WALK_PAD;
        // Coral and sea stacks are domes: straight-sided below their middle, so there is
        // no going in under one, and round above it, where an eye higher up passes closer.
        const dy = y - walkC[i + 3];
        if (walkC[i + 4] && dy > 0) {
          R = R * R - dy * dy;
          if (R <= 0) continue;
          R = Math.sqrt(R);
        }
      }
      // A point put on an edge is out of it, whichever side of the edge rounding leaves it.
      const dx = x - ox, dz = z - oz, d2 = dx * dx + dz * dz;
      if (d2 >= R * (R - 2e-6)) continue;
      const d = Math.sqrt(d2);
      if (d > 1e-4) { x = ox + dx / d * R; z = oz + dz / d * R; } else x = ox + R;
      hit = true;
    }
    if (!hit) break;
  }
  walkOut[0] = x; walkOut[1] = z;
  return pass > 5 ? 2 : pass ? 1 : 0;
}
// The top of the coral or sea stack under a point. It is a floor to the eye: a diver comes
// to rest on a dome and does not sink into it from above.
function walkTop(x, z) {
  const cell = walkGrid && walkGrid.get((Math.floor(x / WALK_CELL) + 512) * 1024 + Math.floor(z / WALK_CELL) + 512);
  let top = -1e9;
  for (let k = 0; cell && k < cell.length; k++) {
    const i = cell[k];
    if (i < 0 || !walkC[i + 4]) continue;
    const R = walkC[i + 2] + WALK_PAD, dx = x - walkC[i], dz = z - walkC[i + 1], h2 = R * R - dx * dx - dz * dz;
    if (h2 > 0) top = Math.max(top, walkC[i + 3] + Math.sqrt(h2));
  }
  return top;
}
// One walking step of dt seconds at the velocity held in velX, velZ.
function walkStep(dt, time) {
  const speed = Math.hypot(velX, velZ);
  let held = false;
  if (speed * dt > 1e-5) {
    const x0 = camX, z0 = camZ;
    // Short steps: a run at a low frame rate neither passes through a trunk nor steps over a bank.
    const n = Math.ceil(speed * dt / 0.12), h = dt / n, e = 0.4;
    const wl = waveY(world, camX, camZ, time) - 0.25;
    for (let s = 0; s < n; s++) {
      let mx = velX * h, mz = velZ * h;
      // Ground too steep to climb takes the climb out of a step and leaves the rest, so a
      // cliff is walked along and never holds the walker. Water counts as level.
      const gx = (Math.max(fieldSample(world, camX + e, camZ), wl) - Math.max(fieldSample(world, camX - e, camZ), wl)) / (2 * e);
      const gz = (Math.max(fieldSample(world, camX, camZ + e), wl) - Math.max(fieldSample(world, camX, camZ - e), wl)) / (2 * e);
      const g2 = gx * gx + gz * gz;
      if (g2 > 1.21) {
        const up = mx * gx + mz * gz;
        if (up > 0) { const k = Math.min(1, (Math.sqrt(g2) - 1.1) / 0.9) * up / g2; mx -= gx * k; mz -= gz * k; }
      }
      // A step that does not come to rest, that ends further off than it set out to go
      // (thrown across an obstacle out of a nook) or that ends behind where it began is
      // not taken. The walker stays, and is moved only if that place is itself inside something.
      // Rocks are met at the lower of where the eye is and where it is settling to: they
      // are as wide or wider lower down, so neither is ever inside one.
      const y = Math.min(walkEye, camY), met = walkFree(camX + mx, camZ + mz, y), ax = walkOut[0] - camX, az = walkOut[1] - camZ;
      if (met > 1 || ax * mx + az * mz < 0 || Math.hypot(ax, az) > Math.hypot(mx, mz) * 1.5 + 0.01) walkFree(camX, camZ, y);
      camX = walkOut[0]; camZ = walkOut[1];
      if (met) held = true;
    }
    held = held && Math.hypot(camX - x0, camZ - z0) < speed * dt * 0.5;
    // What is left of the velocity is what the ground allowed. Being moved out of a trunk adds none.
    const vx = (camX - x0) / dt, vz = (camZ - z0) / dt, k = Math.min(1, speed / (Math.hypot(vx, vz) || 1));
    velX = vx * k; velZ = vz * k;
  }
  let gh = fieldSample(world, camX, camZ);
  const wh = waveY(world, camX, camZ, time);
  // Enterable sea cave: use chamber floor/ceiling so the heightfield lip does not eject the eye.
  const cave = globalThis.__seaCave;
  let caveCeil = null;
  if (cave && cave.contains(camX, camZ)) {
    const cf = cave.floorAt(camX, camZ);
    caveCeil = cave.ceilAt(camX, camZ);
    if (cf != null) gh = Math.min(gh, cf);
  }
  const nowWet = gh < wh - 0.25;
  if (nowWet !== wet) { wet = nowWet; paintDepthButtons(); }
  if (nowWet) {
    const down = !!(K.KeyQ || touchDive > 0);
    const up = !!(K.KeyE || K.Space || touchDive < 0);
    dive = wwDive(dive, dt, down, up);
    // A diver pressing on against coral floats up until the way is clear over it. A hollow
    // among the coral heads, sunk into from above, is left the same way and holds nobody.
    if (held && !down) dive = Math.max(0, Math.min(dive, wh + 0.42 - camY) - dt * 1.5);
  } else {
    dive = Math.max(0, Math.min(dive, 0.7) - dt * 3.5);
  }
  // One height from dry land through wading to swimming and diving: the eye stands over the
  // ground or floats on calm MSL, whichever is higher, and a dive lowers both. waveY still
  // drives swim/collision above; camera height ignores displacement so the view does not
  // bob or toss with the ocean. A rock is a floor too: a trough under a swimmer over one
  // leaves the eye resting on it, where a wall at the lower height would have pushed off.
  const top = walkTop(camX, camZ);
  let eye = walkEye = Math.max(gh + 1.65 - 1.2 * Math.min(1, dive / 0.7), 0.42 - dive, top);
  if (caveCeil != null) eye = Math.min(eye, caveCeil - 0.45);
  // Space on dry ground is a hop. It lifts the eye and nothing else: what the walker meets
  // is still met at standing height, so a hop carries nobody over a rock or into one.
  if (hop > 0 || hopV > 0) { hopV -= 13 * dt; hop = Math.max(0, hop + hopV * dt); if (hop === 0) hopV = 0; }
  else if (K.Space && gh >= wh - 0.25) hopV = 4.3;
  camY += (eye + hop - camY) * ((qstr.has('shot') || env.jump) ? 1 : 1 - Math.exp(-dt * 14));
  // The easing is for comfort; it is never allowed to leave the eye in the ground or the coral.
  camY = Math.max(camY, gh + 0.3, top);
  if (caveCeil != null) camY = Math.min(camY, caveCeil - 0.35);
}
function bootKeys() {
  addEventListener('keydown', (e) => {
    const kc = ARROWS[e.code] || e.code;
    if (K[kc] != null) {
      K[kc] = 1; e.preventDefault();
      // A move key in the orbit view takes it over in first person (the frame does the rest).
      if (orbit && mode === 2 && kc.length === 4 && 'WASD'.includes(kc[3])) tryLockPointer();
    }
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      musicVol = Math.min(1, Math.max(0.15, musicVol + (e.code === 'BracketRight' ? 0.08 : -0.08)));
    }
    if (e.repeat) return;
    if (e.code === 'Enter' && mode === 0 && goEl && !goEl.hidden) {
      const t = e.target;
      if (t && t.closest && t.closest('button, summary, a, input')) return;
      e.preventDefault();
      goEl.click();
      return;
    }
    if (e.code === 'KeyM') { muted = !muted; if (audio) audio.master.gain.value = muted ? 0 : 0.9; }
    if (e.code === 'KeyN') {
      musicOn = !musicOn;
      paintMusic();
      if (score) score.setAudible(musicOn && !muted, musicVol);
      else if (audio) score = startIslandScore(audio.ac, audio.under);
    }
    if (e.code === 'KeyX') setSfx(!sfxOn);
    if (e.code === 'KeyH') statsEl.hidden = !statsEl.hidden;
    if (e.code === 'KeyF' && mode === 2 && !orbit) {
      setFlyMode(!fly);
      showModeHint(fly);
    }
    if (e.code === 'Escape') {
      if (document.body.classList.contains('cinema')) {
        document.body.classList.remove('cinema', 'cinema-peek');
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        return;
      }
      if (document.body.classList.contains('places-open')
        || document.body.classList.contains('hour-open')
        || document.body.classList.contains('weather-open')) {
        document.body.classList.remove('places-open', 'hour-open', 'weather-open');
        syncPickOpen();
        return;
      }
      // First Esc releases look without resetting the camera; second opens the menu.
      if (document.pointerLockElement) {
        document.exitPointerLock();
        return;
      }
      openMenu();
    }
    if (e.code === 'KeyC' && mode === 2) $('watchbtn').click();
    if (e.code === 'KeyT' && mode > 0) {
      if (e.shiftKey) stepHour(true);
      else {
        if (document.pointerLockElement) document.exitPointerLock();
        document.body.classList.remove('places-open', 'weather-open');
        document.body.classList.toggle('hour-open');
        paintPickMenus();
        syncPickOpen();
      }
    }
    if (e.code === 'KeyR' && mode > 0) {
      if (e.shiftKey) stepWeather(true);
      else {
        if (document.pointerLockElement) document.exitPointerLock();
        document.body.classList.remove('places-open', 'hour-open');
        document.body.classList.toggle('weather-open');
        paintPickMenus();
        syncPickOpen();
      }
    }
    // 1–9 (and the Places strip) snap the camera instantly. Weather, clouds, and hour stay put.
    // Shift+1–6 still jumps to the six geographic spots (incl. Coral Garden).
    // 9 = sea cave beauty (oculus + lit throat + mouth wash). Shift+9 = spinner pod.
    if (e.code === 'Digit9' && mode === 2) {
      document.body.classList.remove('hour-open', 'weather-open');
      if (e.shiftKey) goDolphins();
      else applySpace(8, { cam: true, keepEnv: true });
    }
    if (e.code >= 'Digit1' && e.code <= 'Digit8' && mode === 2) {
      const n = e.code.charCodeAt(5) - 49;
      if (e.shiftKey && n < PLACES.length) {
        document.body.classList.remove('hour-open', 'weather-open');
        goPlace(n, false);
      } else {
        document.body.classList.remove('hour-open', 'weather-open');
        applySpace(n, { cam: true, keepEnv: true });
      }
    }
  });
  addEventListener('keyup', (e) => { const kc = ARROWS[e.code] || e.code; if (K[kc] != null) K[kc] = 0; });
  // A key held when the window loses focus never sends its keyup, and the walker would run on.
  addEventListener('blur', () => {
    for (const c in K) K[c] = 0;
    stickX = stickZ = stickSprint = 0;
    touchDive = 0;
    finger.clear();
    moveId = lookId = null;
  });
  const canvas = $('c');
  function claimFinger(t) {
    const rect = canvas.getBoundingClientRect();
    const x = t.clientX - rect.left, y = t.clientY - rect.top;
    const zone = wwTouchZone(x, rect.width);
    if (zone === 'move' && moveId == null) {
      moveId = t.identifier;
      finger.set(t.identifier, { zone: 'move', x0: x, y0: y });
    } else if (zone === 'look' && lookId == null) {
      lookId = t.identifier;
      finger.set(t.identifier, { zone: 'look', lx: x, ly: y });
    }
  }
  function releaseFinger(id) {
    const f = finger.get(id);
    if (!f) return;
    finger.delete(id);
    if (id === moveId) { moveId = null; stickX = 0; stickZ = 0; stickSprint = 0; }
    else if (id === lookId) lookId = null;
  }
  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 2 || e.button !== 0) return;
    // A phone touch can synthesize a click. The finger path already looks.
    if (coarseOnly() && !orbit) return;
    dragging = true;
    if (orbit) { downX = e.clientX; downY = e.clientY; moved = 0; return; }
    // With the mouse already looking, a click touches the water where the eye is aimed.
    if (document.pointerLockElement === canvas) { dropRipple(innerWidth / 2, innerHeight / 2); return; }
    tryLockPointer();
  });
  canvas.addEventListener('wheel', (e) => {
    if (!orbit || mode !== 2) return;
    orbitDist = Math.min(180, Math.max(4, orbitDist * (e.deltaY > 0 ? 1.08 : 0.92)));
    applyOrbitPose();
    e.preventDefault();
  }, { passive: false });
  addEventListener('mouseup', (e) => {
    if (orbit && dragging && moved < 6 && mode === 2) dropRipple(e.clientX, e.clientY);
    dragging = false;
  });
  addEventListener('mousemove', (e) => {
    if (mode !== 2) return;
    if (orbit && dragging) {
      if (trip) trip = null;
      orbitYaw -= e.movementX * 0.005;
      orbitPitch = Math.max(0.08, Math.min(1.25, orbitPitch + e.movementY * 0.004));
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      applyOrbitPose();
      return;
    }
    // FPS look only while pointer-locked. Mouse look never moves the player.
    // Dragging looks too, for a browser that will not lock the mouse.
    if (document.pointerLockElement === canvas || dragging) { lookX += e.movementX; lookY += e.movementY; }
  });
  canvas.addEventListener('touchstart', (e) => {
    touchN = e.touches.length;
    if (mode === 2) e.preventDefault();
    if (mode !== 2) return;
    if (orbit) {
      if (e.touches[0]) { touchLX = e.touches[0].clientX; touchLY = e.touches[0].clientY; moved = 0; }
      return;
    }
    for (let i = 0; i < e.changedTouches.length; i++) claimFinger(e.changedTouches[i]);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    if (mode !== 2 || !e.touches.length) return;
    if (orbit) {
      const t = e.touches[0];
      if (e.touches.length === 1 && touchLX != null) {
        if (trip) trip = null;
        orbitYaw -= (t.clientX - touchLX) * 0.007;
        orbitPitch = Math.max(0.08, Math.min(1.25, orbitPitch + (t.clientY - touchLY) * 0.006));
        moved += Math.abs(t.clientX - touchLX) + Math.abs(t.clientY - touchLY);
        applyOrbitPose();
      } else if (e.touches.length >= 2) {
        orbitDist = Math.min(180, Math.max(4, orbitDist * 0.985));
        applyOrbitPose();
      }
      touchLX = t.clientX; touchLY = t.clientY;
      touchN = e.touches.length;
      e.preventDefault();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const f = finger.get(t.identifier);
      if (!f) continue;
      const x = t.clientX - rect.left, y = t.clientY - rect.top;
      if (f.zone === 'move') {
        const s = wwTouchSample('move', x - f.x0, y - f.y0);
        stickX = s.x; stickZ = s.z; stickSprint = s.sprint;
      } else if (f.zone === 'look') {
        const s = wwTouchSample('look', x - f.lx, y - f.ly);
        lookYawAdd += s.yaw;
        lookPitchAdd += s.pitch;
        f.lx = x; f.ly = y;
      }
    }
    touchN = e.touches.length;
    e.preventDefault();
  }, { passive: false });
  const endTouch = (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (orbit && e.touches.length === 0 && moved < 8 && t) dropRipple(t.clientX, t.clientY);
    if (!orbit && mode === 2 && e.changedTouches) {
      for (let i = 0; i < e.changedTouches.length; i++) releaseFinger(e.changedTouches[i].identifier);
    }
    touchN = e.touches.length;
    if (!e.touches.length) { touchLX = null; touchLY = null; }
  };
  canvas.addEventListener('touchend', endTouch);
  canvas.addEventListener('touchcancel', endTouch);
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === $('c');
    document.body.classList.toggle('locked', locked);
    if (!locked && mode === 2 && !orbit && !qstr.has('shot')) {
      hintEl.textContent = 'Click to look. Esc opens the menu.';
      showHint = 4;
      hintEl.classList.add('show');
    }
  });
  document.addEventListener('pointerlockerror', () => {
    hintEl.textContent = 'Click the picture to look';
    showHint = 4;
    hintEl.classList.add('show');
  });
}
let touchLX = null, touchLY = null;

let mode = 0, fly = false, dive = 0;
let camX = 90, camY = 52, camZ = 200, yaw = 0.4, pitch = -0.35;
let world = null, spots = [], q = null;
const fwd = new Float32Array(3), right = new Float32Array(3), up = new Float32Array(3);
const rfwd = new Float32Array(3), rright = new Float32Array(3), rup = new Float32Array(3);
let introT = 0, introFrom = null, introTo = null;

function openMenu() {
  if (mode === 0) return;
  mode = 0;
  document.body.classList.remove('playing', 'places-open', 'hour-open', 'weather-open', 'cinema', 'cinema-peek', 'locked');
  syncPickOpen();
  velX = velY = velZ = 0;
  if (document.pointerLockElement) document.exitPointerLock();
}
// Point the camera at tonight's moon. The moon in the uniform is turned by sunAng; the
// camera is not, so the aim uses that same turn. moonview=land keeps the coast in frame.
function aimMoon() {
  envLight(env.cover || 0);
  const m = env.moon, a = (typeof wp !== 'undefined' && wp.sunAng) || 0;
  const ca = Math.cos(a), sa = Math.sin(a);
  const x = m[0] * ca - m[2] * sa, y = m[1], z = m[0] * sa + m[2] * ca;
  const land = qstr.get('moonview') === 'land';
  const yp = lookYP(x, land ? Math.min(y, 0.2) : y, z);
  yaw = yp[0];
  pitch = land ? Math.max(0.02, Math.min(0.22, 0.06 + yp[1] * 0.2)) : Math.max(-1.2, Math.min(1.2, yp[1]));
}
// 9 snaps to the sea-cave beauty framing: apron in the wash, arch + oculus ahead.
function goSeaCave() {
  const sc = globalThis.__seaCave;
  if (!sc || !world) return;
  const pose = sc.beauty || sc.approach || sc.interior;
  if (!pose) return;
  const prevY = camY;
  orbit = false;
  trip = null;
  camX = pose.x;
  camZ = pose.z;
  yaw = pose.yaw;
  pitch = pose.pitch != null ? pose.pitch : 0.18;
  const cf = typeof sc.floorAt === 'function' ? sc.floorAt(camX, camZ) : null;
  const bed = fieldSample(world, camX, camZ);
  const wash = waveY(world, camX, camZ, typeof time === 'number' ? time : 0);
  camY = Math.max(cf != null ? cf + 1.35 : bed + 1.55, wash + 0.55);
  setFlyMode(false);
  dive = 0.35;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  if (typeof snapCamFeel === 'function') snapCamFeel();
  if (typeof env !== 'undefined' && env) {
    env.expoSmooth = null;
    env.jump = 1;
    if (Math.abs(prevY - camY) > 12) env.skyDirty = true;
  }
  {
    const half = simDomain * 0.5;
    const sx = sc.splash ? sc.splash.x : camX;
    const sz = sc.splash ? sc.splash.z : camZ;
    simOx = sx - half;
    simOz = sz - half;
    ripClear = 1;
  }
  showCaption({ title: 'Sea Cave', line: 'Oculus light through the rock. Wash at the lit entrance.' });
}
// Shift+9 snaps onto the spinner pod where it is now. One frame, same as a place.
function goDolphins() {
  const life = window.__fishLife;
  if (!life || typeof life.findDolphin !== 'function' || !world) return;
  const s = life.findDolphin(0);
  if (!s) return;
  let x = s.cx, y = s.cy, z = s.cz, head = s.face;
  for (let i = s.first; i < s.first + s.n; i++) {
    if (life.breach[i] === 2 || life.py[i] > 0.2) {
      x = life.px[i]; y = life.py[i]; z = life.pz[i]; head = life.yaw[i];
      break;
    }
  }
  const side = head + 1.2;
  const back = 16;
  orbit = false;
  trip = null;
  camX = x - Math.cos(side) * back;
  camZ = z - Math.sin(side) * back;
  let bed = fieldSample(world, camX, camZ);
  for (let k = 0; k < 6 && bed > -0.4; k++) {
    camX += (x - camX) * 0.18;
    camZ += (z - camZ) * 0.18;
    bed = fieldSample(world, camX, camZ);
  }
  camY = Math.max(bed, 0.15) + 2.4;
  yaw = Math.atan2(x - camX, -(z - camZ));
  const dist = Math.hypot(x - camX, z - camZ) || 1;
  pitch = Math.atan2((y + 0.6) - camY, dist);
  setFlyMode(qstr.has('spacecam'));
  dive = 0;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  if (typeof snapCamFeel === 'function') snapCamFeel();
  if (typeof env !== 'undefined' && env) { env.expoSmooth = null; env.jump = 1; }
  // Keep the touch-ripple domain on the pod so exit / reentry rings land in view.
  {
    const half = simDomain * 0.5;
    simOx = x - half;
    simOz = z - half;
    ripClear = 1;
  }
  showCaption({ title: 'Spinner dolphins', line: 'The pod, where it is now. They leap and come back down.' });
}
function goSpot(i) {
  orbit = false;
  const s = spots[i];
  if (!s) return;
  camX = s.x; camY = s.y; camZ = s.z; yaw = s.yaw; pitch = s.pitch;
  setFlyMode(!!s.fly); dive = s.dive || 0;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  snapCamFeel();
}

async function main() {
  try {
    let gpuBack = null;
    try {
      const raw = sessionStorage.getItem('wwgl');
      if (raw) {
        sessionStorage.removeItem('wwgl');
        sessionStorage.removeItem('ww-boot');
        const o = JSON.parse(raw);
        if (o && o.at && Date.now() - o.at < 30000) gpuBack = o;
      }
    } catch (e) {}
    if (gpuBack) { window.__gpuRecovered = gpuBack; PERF.recovered = 1; }
    let dropped = false;
    try {
      if (sessionStorage.getItem('ww-boot') === '1') {
        const order = ['high', 'med', 'low', 'lite'];
        const cur = localStorage.getItem('ww-q') || detectQuality();
        const i = order.indexOf(cur);
        if (i >= 0 && i < order.length - 1) {
          localStorage.setItem('ww-q', order[i + 1]);
          sessionStorage.removeItem('ww-boot');
          dropped = true;
        }
      }
    } catch (e) {}
    if (dropped) { location.reload(); return; }
    try { sessionStorage.setItem('ww-boot', '1'); } catch (e) {}

    const qName = detectQuality();
    q = PRESETS[qName];
    document.querySelectorAll('[data-q]').forEach((b) => {
      b.classList.toggle('on', b.dataset.q === qName);
      b.addEventListener('click', () => {
        try { localStorage.setItem('ww-q', b.dataset.q); sessionStorage.removeItem('ww-boot'); } catch (e) {}
        const u = new URL(location.href); u.searchParams.set('q', b.dataset.q); location.href = u.pathname + '?' + u.searchParams.toString();
      });
    });
    document.querySelectorAll('[data-look]').forEach((b) => {
      const key = b.dataset.look;
      const on = key === 'msaa' ? qstr.get('msaa') !== '1' && qstr.get('msaa') !== '0'
        : key === 'deferred' ? qstr.get('light') !== 'forward'
        : !lookOff(key);
      b.classList.toggle('on', on);
      b.addEventListener('click', () => {
        const u = new URL(location.href);
        if (key === 'msaa') {
          if (u.searchParams.get('msaa') === '1' || u.searchParams.get('msaa') === '0') u.searchParams.delete('msaa');
          else u.searchParams.set('msaa', '1');
        } else if (key === 'deferred') {
          if (u.searchParams.get('light') === 'forward') u.searchParams.delete('light');
          else u.searchParams.set('light', 'forward');
        } else if (lookOff(key)) u.searchParams.delete(key);
        else u.searchParams.set(key, '0');
        location.href = u.pathname + '?' + u.searchParams.toString();
      });
    });
    if (!navigator.gpu) { failNoGpu(); return; }
    if (DEMO_MODE && isSafariLike()) {
      fail(browserWebGpuHint() + '\nThen reopen this page in Chrome with ?rit');
      return;
    }
    setStatus(
      DEMO_MODE ? 'Opening WebGPU (RIT demo)'
        : (isLowPowerPreset(qName) ? 'Opening WebGPU (Lite)' : 'Opening WebGPU'),
      0.06
    );
    // Lite/low → low-power hint (MDN). Showcase/demo → high-performance (Chrome dual-GPU AC path).
    // Unified Apple Silicon still exposes one GPU; the hint remains the portable contract.
    const adapterOpts = {
      powerPreference: isLowPowerPreset(qName) ? 'low-power' : 'high-performance'
    };
    let adapter = await navigator.gpu.requestAdapter(adapterOpts);
    // SwiftShader can return null for a beat after the previous page's device drops.
    for (let i = 0; !adapter && i < 8; i++) {
      await new Promise((r) => setTimeout(r, 150));
      adapter = await navigator.gpu.requestAdapter(adapterOpts);
    }
    if (!adapter) { failNoGpu(); return; }
    // Demo/RIT: never accept a software fallback. CI/SwiftShader gates still need to load
    // outside ?rit/?demo — they label __gpu.fallback and must not claim Hardware Visual.
    const softFallback = isFallbackAdapter(adapter);
    if (softFallback && DEMO_MODE) {
      fail(
        'This browser returned a software WebGPU fallback adapter.\n' +
        'RIT demo needs a hardware GPU in Chrome.\n' + browserWebGpuHint()
      );
      return;
    }
    let adapterInfo = null;
    try { adapterInfo = adapter.info || null; } catch (e) {}
    const hasTS = adapter.features.has('timestamp-query');
    const hasF16 = adapter.features.has('shader-f16');
    let device;
    try {
      device = await adapter.requestDevice(deviceDescriptor(adapter));
    } catch (err) {
      // If elevated limits fail on an odd tier, fall back to features-only (still no silent fallback GPU).
      try {
        const fallbackFeatures = [];
        if (hasTS) fallbackFeatures.push('timestamp-query');
        if (adapter.features.has('indirect-first-instance')) fallbackFeatures.push('indirect-first-instance');
        device = await adapter.requestDevice(fallbackFeatures.length ? { requiredFeatures: fallbackFeatures, label: 'windward' } : { label: 'windward' });
      } catch (err2) {
        fail('WebGPU device request failed.\n' + browserWebGpuHint() + '\n' + String((err2 && err2.message) || err2 || err));
        return;
      }
    }
    window.__gpu = {
      vendor: adapterInfo && adapterInfo.vendor,
      architecture: adapterInfo && adapterInfo.architecture,
      device: adapterInfo && adapterInfo.device,
      description: adapterInfo && adapterInfo.description,
      fallback: !!softFallback,
      f16: hasF16,
      timestampQuery: hasTS,
      features: [...adapter.features],
      meshShader: adapter.features.has('mesh-shader') || adapter.features.has('chromium-experimental-mesh-shader'),
      // Mesh pipelines stay unbuilt unless that feature is actually present. Chrome 157 does not expose it.
      power: isLowPowerPreset(qName) ? 'low-power' : 'high-performance',
      demo: DEMO_MODE,
      limits: {
        maxTextureDimension2D: device.limits.maxTextureDimension2D,
        maxBufferSize: device.limits.maxBufferSize,
        maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize
      }
    };
    if (softFallback) {
      console.warn('Windward: software WebGPU fallback adapter — not Hardware Visual / not RIT demo GPU');
    }
    device.addEventListener('uncapturederror', (ev) => {
      const msg = (ev.error && (ev.error.message || ev.error)) || 'gpu error';
      console.error('GPU ' + msg);
      window.__gpuerr = String(msg);
    });
    mark('device');
    // GPU frame timing ring (Abyssal Garden pattern): async MAP_READ of timestamp deltas.
    let gpuMs = 0;
    const tsSlots = [];
    let tsBegin, tsEnd, tsResolve;
    if (hasTS) {
      const qs = device.createQuerySet({ type: 'timestamp', count: 2 });
      tsResolve = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      for (let i = 0; i < 6; i++) {
        const b = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const slot = { b, busy: false };
        slot.done = () => {
          const a = new BigInt64Array(b.getMappedRange());
          const ms = wwPassMs(a[1] - a[0]);
          b.unmap(); slot.busy = false;
          if (ms != null) {
            gpuMs = ms;
            PERF.gpuMs = (PERF.gpuMs || 0) + ms;
            PERF.gpuN = (PERF.gpuN || 0) + 1;
            PERF.gpuLastMs = ms;
            if (typeof WW_BENCH !== 'undefined' && WW_BENCH.isBench && WW_BENCH.isBench()) WW_BENCH.recordGpu(ms);
          }
        };
        tsSlots.push(slot);
      }
      tsBegin = { querySet: qs, beginningOfPassWriteIndex: 0 };
      tsEnd = { querySet: qs, endOfPassWriteIndex: 1 };
    }
    // ?perf only. A second query set names ocean, shadow, cloud, and air.
    // The scene→swap pair above stays the whole-span read. Shore and the sky
    // bake are not stamped here. A 0 result stays unresolved.
    let passQs = null, passResolve = null, passBuf = null, passBusy = false;
    if (hasTS && qstr.has('perf')) {
      passQs = device.createQuerySet({ type: 'timestamp', count: 16 });
      passResolve = device.createBuffer({ size: 128, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      passBuf = device.createBuffer({ size: 128, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      window.__passGpuState = 'pending';
    } else if (qstr.has('perf')) {
      window.__passGpuState = 'unsupported';
    }
    const canvas = $('c');
    const context = canvas.getContext('webgpu');
    const format = navigator.gpu.getPreferredCanvasFormat();

    // The scene and its mirror are drawn with four samples to the pixel. A palm's leaflets
    // and a tree's leaves are a pixel wide or less from a few metres off, and with one sample
    // each was there or not as it swayed, so every crown flashed in the wind.
    // Default is 4 samples. ?msaa=1 turns it off. A prior Mac run drew stray colours at 4×;
    // that look stays UNVERIFIED on a real GPU.
    const MS = (qstr.get('msaa') === '1' || qstr.get('msaa') === '0') ? 1 : 4;
    const code = shaderCode(q.hres, q.span, q.water, MS, { deferred: DEFERRED_ON, aces: ACES_ON });
    const mod = device.createShaderModule({ code: code });
    const modFwd = DEFERRED_ON ? device.createShaderModule({ code: shaderCode(q.hres, q.span, q.water, MS, { deferred: false, aces: ACES_ON }) }) : mod;
    const simMod = device.createShaderModule({ code: SIM_WGSL });
    const oceanMod = device.createShaderModule({ code: OCEAN_WGSL });
    const VS = GPUShaderStage.VERTEX, FS = GPUShaderStage.FRAGMENT;
    // One letter a binding; the letters are listed in gpu.js.
    const ubLayout = layoutOf(device, VS | FS, 'u');
    // Trailing `r` Hipparcos; `a` FFT ocean; then coast flow / topo / CoastGrid uniforms.
    const geoLayout = layoutOf(device, VS | FS, 'uttdcuttasdfrarru');
    const simLayout = layoutOf(device, FS, 'tu');
    const zLetter = MS > 1 ? 'm' : 'd';
    // Ocean mesh does not read the FLIP textures. Dropping those three slots leaves room
    // for the Hi-Z pyramid at binding 13, the cloud slot water does not sample.
    const waterLayout = layoutOf(device, VS | FS, 't' + zLetter + 'fs---t-----t');
    // SSFR still needs the FLIP textures, so that pipeline drops the ripple map instead.
    const fluidLayout = layoutOf(device, VS | FS, 't' + zLetter + 'fs-ttf-----tt');
    const fluidGeoLayout = layoutOf(device, VS | FS, 'ut-dcuttasdfrarru');
    // Blit-only group: scene, depth, air, history. FS-only so we stay under the 16-texture cap.
    const blitLayout = layoutOf(device, FS, 't' + zLetter + '-s---ft-------t');
    const defLitLayout = layoutOf(device, FS, 't' + zLetter + '--t----------t');
    // The air pass reads the scene's depth and nothing else from the second group.
    // Binding 13 is the cloud buffer. The air pass folds it in so water stays under 16 sampled textures.
    const airLayout = layoutOf(device, FS, zLetter + '-----------f', 1);
    // Volume clouds: scene depth, then the noise volume, its sampler, and the weather map.
    const cloudLayout = layoutOf(device, FS, zLetter + '------vsf------f', 1);
    const geoPL = device.createPipelineLayout({ bindGroupLayouts: [geoLayout] });
    const skyPL = device.createPipelineLayout({ bindGroupLayouts: [ubLayout] });
    // Grass stands on the ground it casts its shadow from, so that one shadow pipeline reads
    // the height map as well. The rest of the first group holds the shadow maps themselves.
    const groundLayout = layoutOf(device, VS, 'ut');
    const groundPL = device.createPipelineLayout({ bindGroupLayouts: [groundLayout] });
    // The sky's passes each read what the one before made: noise, then weather, then cloud
    // shadow, then the panorama, then the panorama gathered small.
    const skyLayouts = ['vs', 'vsf', 'vsff-----fff', '-s--a'].map((w) => layoutOf(device, FS, w, 8));
    const skyPLs = skyLayouts.map((l) => device.createPipelineLayout({ bindGroupLayouts: [ubLayout, l] }));
    // Depth plus the noise and weather the cloud march reads. Binding numbers match the shader.
    const boltLayout = layoutOf(device, FS, '-' + zLetter + '------vsf');
    const boltPL = device.createPipelineLayout({ bindGroupLayouts: [ubLayout, boltLayout] });
    const waterPL = device.createPipelineLayout({ bindGroupLayouts: [geoLayout, waterLayout] });
    const fluidPL = device.createPipelineLayout({ bindGroupLayouts: [fluidGeoLayout, fluidLayout] });
    const blitPL = device.createPipelineLayout({ bindGroupLayouts: [ubLayout, blitLayout] });
    const defLitPL = device.createPipelineLayout({ bindGroupLayouts: [geoLayout, defLitLayout] });
    const cloudPL = device.createPipelineLayout({ bindGroupLayouts: [ubLayout, cloudLayout] });

    // A vertex buffer layout from [location, byte offset, float count] triples.
    const vbuf = (stride, attrs, inst) => ({
      arrayStride: stride, stepMode: inst ? 'instance' : 'vertex',
      attributes: attrs.map(([shaderLocation, offset, n]) => ({ shaderLocation, offset, format: n > 1 ? 'float32x' + n : 'float32' }))
    });
    const posBuf = [vbuf(12, [[0, 0, 3]])], gridBuf = [vbuf(8, [[0, 0, 2]])], oneVec4 = vbuf(16, [[2, 0, 4]], true);
    const meshBuffers = [
      { arrayStride: VBYTES, attributes: [[0, 0, 'float32x3'], [1, 12, 'float16x4'], [2, 20, 'float16x4'], [5, 28, 'float16x2']].map(([shaderLocation, offset, format]) => ({ shaderLocation, offset, format })) },
      vbuf(ISTRIDE * 4, [[6, 0, 4], [7, 16, 4], [8, 32, 4]], true)
    ];
    const bugBuffers = [meshBuffers[0], vbuf(BUG_STRIDE * 4, [6, 7, 8, 9, 10, 11].map((l, i) => [l, i * 16, 4]), true)];
    const depthOn = (fmt, write, cmp) => ({ format: fmt, depthWriteEnabled: write, depthCompare: cmp });
    // Three depth states cover every draw: into the scene, into a shadow map, and over the finished frame.
    const sceneZ = depthOn('depth32float', true, 'less');
    // Sixteen bits is under a centimetre of the island map's 614 m of depth, and half the memory.
    const shadowFmt = 'depth16unorm';
    // Mild slope-scaled bias; receivers add a small constant in-shader (large bias detaches shadows).
    const shadowZ = { ...sceneZ, format: shadowFmt, depthBias: 1, depthBiasSlopeScale: 1.35, depthBiasClamp: 0.002 };
    // Over the finished frame the land hides a fragment in the fragment shader, by the scene's
    // own depth texture (hidden() in the shaders). The pass's depth buffer starts empty and
    // holds only the insects, which sort among themselves and stand in front of the drops.
    const noZ = depthOn('depth24plus', false, 'always');
    const overZ = depthOn('depth24plus', false, 'less');
    const over = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } };
    const add = { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' } };
    const lerp = { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' };
    const sceneFmt = 'rgba16float';
    const airPL = device.createPipelineLayout({ bindGroupLayouts: [geoLayout, airLayout] });
    const simPL = device.createPipelineLayout({ bindGroupLayouts: [simLayout] });
    const pipes = {};
    // Milliseconds from each pipeline's own start. Parallel numbers include queue
    // wait, so the last name is not the expensive shader. SwiftShader times are software.
    const notePipe = (name, t0) => {
      const ms = Math.round(performance.now() - t0);
      if (!PERF.pipeMs) PERF.pipeMs = {};
      PERF.pipeMs[name] = ms;
      if (!PERF.pipeMax || ms > PERF.pipeMax.ms) PERF.pipeMax = { name: name, ms: ms };
    };
    // Default compiles together. ?pipes=serial is a measurement only: each pipeline
    // starts when the previous one resolves, so the recorded ms is that pipeline's
    // own wait. It is slower to boot and is not the picture the page ships.
    const SERIAL_PIPES = qstr.get('pipes') === 'serial';
    PERF.pipeMode = SERIAL_PIPES ? 'serial' : 'parallel';
    let pipeChain = Promise.resolve();
    const enqueuePipe = (start) => {
      if (!SERIAL_PIPES) return start();
      const pending = pipeChain.then(start, start);
      pipeChain = pending;
      return pending;
    };
    // The first picture waits only for what it draws: sky, clouds, land, plants, grass,
    // their shadows, the sea, the shore shade, the air, and the spray sheet. Lightning,
    // birds, fish (including deep-sea, which shares the fish pipeline), underwater plants,
    // insects, and the touch-ripple sim are compiled on the first frame that draws them.
    // The same descriptor either way, so a late pipeline matches one built at boot.
    // name, layout, vertex entry, fragment entry (none for a shadow), then what differs from
    // the common case: buffers, cull, depth, the target's format and blend, another module.
    // What is drawn into the scene or its mirror, which is whatever keeps their depth
    // format, is drawn with their samples.
    const pipeJobs = [];
    const lazySpecs = {};
    const launchPipe = (name, layout, vs, fs, o) => enqueuePipe(() => {
      const m = o.module || mod;
      const t0 = performance.now();
      return device.createRenderPipelineAsync({
        layout: layout,
        vertex: { module: m, entryPoint: vs, buffers: o.buffers },
        // depthOnly: a shadow map with a fragment stage (crown gaps) and no colour target.
        fragment: fs ? { module: m, entryPoint: fs, targets: o.depthOnly ? [] : (o.targets || [{ format: o.format || sceneFmt, blend: o.blend }]) } : undefined,
        primitive: { topology: 'triangle-list', cullMode: o.cull || 'none' },
        depthStencil: o.depth,
        multisample: { count: fs && o.depth && o.depth.format === 'depth32float' ? MS : 1 }
      }).then((p) => { pipes[name] = p; notePipe(name, t0); return p; });
    });
    // A reload after device loss rejects pipelines that were still compiling. That is not a shader bug.
    const logPipe = (err) => {
      const msg = String((err && err.message) || err || '');
      if (/no longer exists|device lost|Device was destroyed/i.test(msg)) return;
      console.error(err);
    };
    const pipe = (name, layout, vs, fs, o) => {
      const pending = launchPipe(name, layout, vs, fs, o);
      pending.catch(logPipe);
      pipeJobs.push(pending);
    };
    // Starts the compile on first demand. The draw is skipped until it lands; the shader is unchanged.
    const needPipe = (name) => {
      if (pipes[name]) return pipes[name];
      const spec = lazySpecs[name];
      if (!spec || spec.started) return null;
      spec.started = true;
      launchPipe(name, spec.layout, spec.vs, spec.fs, spec.o).catch((err) => { spec.failed = true; logPipe(err); });
      return null;
    };
    const lazySettled = () => {
      for (const name in lazySpecs) {
        const spec = lazySpecs[name];
        if (spec.started && !pipes[name] && !spec.failed) return false;
      }
      return true;
    };
    const lazyPipe = (name, layout, vs, fs, o) => { lazySpecs[name] = { layout, vs, fs, o, started: false, failed: false }; };
    // The sea first: its shader is the longest to compile, so it is given the longest start.
    pipe('water', waterPL, 'vsWater', 'fsWater', { buffers: gridBuf, format: sceneFmt, blend: over, depth: noZ });
    pipe('sky', geoPL, 'vsSky', 'fsSky', { depth: depthOn('depth32float', true, 'always') });
    pipe('weather', skyPLs[0], 'vsSky', 'fsWeather', {});
    pipe('cloudShadow', skyPLs[1], 'vsSky', 'fsCloudShadow', {});
    pipe('skyBake', skyPLs[2], 'vsSky', 'fsSkyBake', {});
    pipe('skyDim', skyPLs[3], 'vsSky', 'fsSkyDim', { blend: { color: lerp, alpha: lerp } });
    pipe('skyIrr', skyPLs[3], 'vsSky', 'fsSkyIrr', {});
    pipe('cloud', cloudPL, 'vsSky', 'fsCloudVol', {});
    const gbufTargets = DEFERRED_ON ? [{ format: sceneFmt }, { format: sceneFmt }, { format: sceneFmt }] : undefined;
    pipe('terrain', geoPL, 'vsTerrain', 'fsTerrain', { buffers: posBuf, cull: 'back', depth: sceneZ, targets: gbufTargets });
    pipe('mesh', geoPL, 'vsMesh', 'fsMesh', { buffers: meshBuffers, depth: sceneZ, targets: gbufTargets });
    if (DEFERRED_ON) {
      pipe('terrainFwd', geoPL, 'vsTerrain', 'fsTerrain', { buffers: posBuf, cull: 'back', depth: sceneZ, module: modFwd });
      pipe('meshFwd', geoPL, 'vsMesh', 'fsMesh', { buffers: meshBuffers, depth: sceneZ, module: modFwd });
      pipe('grassFwd', geoPL, 'vsGrass', 'fsGrass', { buffers: [vbuf(24, [[0, 0, 3], [1, 16, 2]]), oneVec4], depth: sceneZ, module: modFwd });
    }
    pipe('shadowTerrain', skyPL, 'vsShadowTerrain', null, { buffers: posBuf, cull: 'back', depth: shadowZ });
    pipe('shadowMesh', skyPL, 'vsShadowMesh', 'fsShadowMesh', { buffers: meshBuffers, depth: shadowZ, depthOnly: true });
    // Grass/flower casters must be ready with the first shadow bake — late compile left meadows
    // unshadowed until a sun-move rebuild, and island maps never drew grass at all.
    // groundPL (uniforms + htex), not skyPL or geoPL: vsShadowGrass needs sampleField, and geoPL
    // samples the shadow maps these passes are writing into.
    const shadowZGrass = { ...shadowZ, depthBias: 0, depthBiasSlopeScale: 0.35, depthBiasClamp: 0.0008 };
    pipe('shadowGrass', groundPL, 'vsShadowGrass', null, { buffers: [vbuf(24, [[0, 0, 3], [1, 16, 2]]), oneVec4], depth: shadowZGrass });
    // The finished scene goes to the screen through the water's own two groups.
    // Blit, water, and insects composite in linear HDR. present() runs once after that.
    pipe('blit', blitPL, 'vsSky', 'fsBlit', { format: sceneFmt, depth: noZ });
    pipe('present', blitPL, 'vsSky', 'fsPresent', { format: format, depth: noZ });
    if (FSR_SHRINK) pipe('fsr', blitPL, 'vsSky', 'fsFsr', { format: format, depth: noZ });
    if (DEFERRED_ON) pipe('defLit', defLitPL, 'vsSky', 'fsDeferredLit', { depth: depthOn('depth32float', false, 'always') });
    // #114-era SSFR composite: fine-particle shoreline fluid over the FFT/FLIP mesh.
    pipe('fluidShade', fluidPL, 'vsSky', 'fsFluidShade', { format: sceneFmt, blend: over, depth: noZ });
    const hizMod = device.createShaderModule({ code: hizCode(MS) });
    const hizDepthLayout = layoutOf(device, FS, MS > 1 ? 'm' : 'd');
    const hizSrcLayout = layoutOf(device, FS, '-t');
    const hizCopyPL = device.createPipelineLayout({ bindGroupLayouts: [hizDepthLayout] });
    const hizDownPL = device.createPipelineLayout({ bindGroupLayouts: [hizSrcLayout] });
    const reflMipMod = device.createShaderModule({ code: reflMipCode() });
    const reflDownPL = device.createPipelineLayout({ bindGroupLayouts: [hizSrcLayout] });
    const launchHiz = (name, layout, fs) => {
      const pending = enqueuePipe(() => {
        const t0 = performance.now();
        return device.createRenderPipelineAsync({
          layout: layout,
          vertex: { module: hizMod, entryPoint: 'vsHiz' },
          fragment: { module: hizMod, entryPoint: fs, targets: [{ format: 'rgba16float' }] },
          primitive: { topology: 'triangle-list' }
        }).then((p) => { pipes[name] = p; notePipe(name, t0); return p; });
      });
      pending.catch(logPipe);
      pipeJobs.push(pending);
    };
    launchHiz('hizCopy', hizCopyPL, 'fsHizCopy');
    launchHiz('hizDown', hizDownPL, 'fsHizDown');
    // Sync: the first mirror frame must be able to fill the roughness mips.
    pipes.reflDown = device.createRenderPipeline({
      layout: reflDownPL,
      vertex: { module: reflMipMod, entryPoint: 'vsReflMip' },
      fragment: { module: reflMipMod, entryPoint: 'fsReflDown', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' }
    });
    // Grass and air are in the opening view. Drops is the same pipeline as the wave spray
    // and the dust motes, and the first above-water frame always draws the spray batch.
    pipe('grass', geoPL, 'vsGrass', 'fsGrass', { buffers: [vbuf(24, [[0, 0, 3], [1, 16, 2]]), oneVec4], depth: sceneZ, targets: gbufTargets });
    pipe('air', airPL, 'vsSky', 'fsAir', {});
    pipe('drops', airPL, 'vsDrops', 'fsDrops', { format: sceneFmt, blend: over, depth: overZ });
    const cullMod = GCULL_ON ? device.createShaderModule({ code: CULL_WGSL }) : null;
    const cullPL = GCULL_ON ? device.createComputePipeline({
      layout: 'auto',
      compute: { module: cullMod, entryPoint: 'csCull' }
    }) : null;
    const compactMod = device.createShaderModule({ code: COMPACT_WGSL });
    const compactPipe = (entry) => device.createComputePipeline({ layout: 'auto', compute: { module: compactMod, entryPoint: entry } });
    const compactPrefix = compactPipe('csPrefix');
    const compactScatter = compactPipe('csScatter');
    const compactIndirect = compactPipe('csIndirect');
    const oceanLayout = layoutOf(device, GPUShaderStage.COMPUTE, 'rwuoo');
    const oceanPL = device.createPipelineLayout({ bindGroupLayouts: [oceanLayout] });
    const oceanPipes = {};
    for (const [key, entry] of [['evolve', 'evolve'], ['ifftRows', 'ifft_rows'], ['ifftCols', 'ifft_cols'], ['pack', 'pack_fields']]) {
      const pending = enqueuePipe(() => {
        const t0 = performance.now();
        return device.createComputePipelineAsync({ layout: oceanPL, compute: { module: oceanMod, entryPoint: entry } }).then((p) => { oceanPipes[key] = p; notePipe('ocean.' + key, t0); return p; });
      });
      pending.catch(logPipe);
      pipeJobs.push(pending);
    }
    // Lightning only while a stroke is lit. Birds, fish, reef plants, and insects only while
    // one is in the draw list. The ripple sim only in play. Deep-sea animals use the fish pipeline.
    lazyPipe('bolt', boltPL, 'vsSky', 'fsBoltVol', { blend: add });
    lazyPipe('bird', geoPL, 'vsBird', 'fsBird', { buffers: meshBuffers, depth: sceneZ });
    lazyPipe('land', geoPL, 'vsLand', 'fsLand', { buffers: meshBuffers, depth: sceneZ });
    lazyPipe('fish', geoPL, 'vsFish', 'fsFish', { buffers: meshBuffers, depth: sceneZ });
    lazyPipe('uwVeg', geoPL, 'vsUwVeg', 'fsUwVeg', { buffers: meshBuffers, blend: over, depth: depthOn('depth32float', false, 'less') });
    lazyPipe('shadowFish', skyPL, 'vsShadowFish', null, { buffers: meshBuffers, depth: shadowZ });
    // Insects go straight onto the finished frame, after the water, so a clear wing over the
    // lagoon is a film over the lagoon and not a hole in it.
    lazyPipe('bug', airPL, 'vsBug', 'fsBug', { buffers: bugBuffers, format: sceneFmt, blend: over, depth: depthOn('depth24plus', true, 'less') });
    lazyPipe('shadowBug', skyPL, 'vsShadowBug', null, { buffers: bugBuffers, depth: shadowZ });
    lazyPipe('sim', simPL, 'vs', 'fs', { module: simMod });
    // vsShore / vsBreaker stay in the shader. Nothing binds those meshes anymore: the surf is
    // the one water mesh, so those two pipelines are not compiled. The solver still writes
    // velocity, foam, and wet sand onto that mesh.
    // ?read&rf=N grabs one frame. ?read&seq=K&rf=N grabs K frames every stride (default 4)
    // into window.__pngs for beach showcase video without reloading.
    // A capture waits until any pipeline it has already asked for has landed, so the still
    // matches a frame where that system is drawing. It does not compile systems the view never used.
    const READ = qstr.has('read'), READ_AT = parseInt(qstr.get('rf'), 10) || 16;
    const READ_SEQ = Math.max(0, parseInt(qstr.get('seq'), 10) || 0);
    const READ_STRIDE = Math.max(1, parseInt(qstr.get('stride'), 10) || 4);
    // Headless has no swapchain — presenting destroys the device. ?perf (and ?read) draw
    // offscreen every frame so FPS/GPU cost is real without lowering quality presets.
    const OFFSCREEN = READ || qstr.has('perf');
    if (READ_SEQ) window.__pngs = [];
    const pipesReady = Promise.all(pipeJobs);
    pipesReady.catch(() => {});
    mark('kick');

    setStatus('Shaping the coast', 0.1);
    world = await buildWorldAsync(q.hres, q.span, (t) => setStatus('Shaping the coast', 0.1 + t * 0.45));
    fieldClimateBind(world);

    mark('heights');
    setStatus('Planting', 0.58);
    await new Promise((r) => setTimeout(r, 0));
    const rnd = mulberry32(0x51A7C0DE);
    const sunYaw = Math.atan2(SUN[0], -SUN[2]);
    const sdx = Math.sin(sunYaw), sdz = -Math.cos(sunYaw);
    const beach = hunt(world, rnd, 5000, (x, z, h, s) => {
      if (h < 0.25 || h > 0.85 || s > 0.16 || x > -40) return -1;
      if (fieldSample(world, x + sdx * 6, z + sdz * 6) > -0.8) return -1;
      if (fieldSample(world, x - sdx * 5, z - sdz * 5) < 0.4) return -1;
      return 8 - Math.abs(h - 0.45) * 5 - s * 6 - Math.abs(z) * 0.003;
    }) || { x: -150, z: 6, h: 0.5 };
    const cliff = hunt(world, rnd, 2000, (x, z, h, s) => {
      if (h < 12 || h > 34 || s < 0.28) return -1;
      return s * 2 + (z > 20 ? 1.5 : 0) + (x < 40 ? 0.4 : 0);
    }) || { x: -10, z: 90, h: 20 };
    const lagoon = hunt(world, rnd, 2000, (x, z, h, s) => {
      if (h < 0.35 || h > 1.3 || s > 0.3 || x < 50) return -1;
      const w = fieldSample(world, x + 18, z);
      if (w > -0.3 || w < -3) return -1;
      return 4 - Math.abs(h - 0.6) - s;
    }) || { x: 130, z: 8, h: 0.6 };

    const shore = findBeach(world);
    const face = sunYaw;
    let standX, standZ, byaw, pitchBeach, eye;
    if (shore) {
      // Along the beach with the sun off to one side: the wash, the palms and their
      // shadows are all lit across the frame instead of seen through the glare.
      byaw = Math.atan2(shore.fx, -shore.fz) + 1.22;
      const back = 2.4;
      standX = shore.x - shore.fx * back;
      standZ = shore.z - shore.fz * back;
      const standH = fieldSample(world, standX, standZ);
      eye = Math.max(standH, 0.05) + 1.62;
      // Horizon a little higher so the wash stays in the lower third of the frame.
      pitchBeach = -0.07;
    } else {
      byaw = downhillYaw(world, beach.x, beach.z);
      standX = beach.x; standZ = beach.z;
      eye = beach.h + 1.55;
      pitchBeach = -0.16;
    }
    const wade = findShallows(world, lagoon, sdx, sdz) || { x: lagoon.x, z: lagoon.z, h: lagoon.h, yaw: downhillYaw(world, lagoon.x, lagoon.z) };
    // Whole island inside a 60° frame: range 620 m at ~30° down is about 720 m across.
    const aerial = (function () {
      const aimX = 8, aimY = 4, aimZ = -6, range = 620, depress = 0.52;
      const horiz = range * Math.cos(depress), az = sunYaw + 2.15;
      const x = aimX - Math.sin(az) * horiz, z = aimZ + Math.cos(az) * horiz;
      const y = aimY + range * Math.sin(depress);
      const yp = lookYP(aimX - x, aimY - y, aimZ - z);
      return { x: x, y: y, z: z, yaw: yp[0], pitch: yp[1], fly: true, dive: 0 };
    })();
    // Step seaward until the bed is a few metres down, then look back at the beach
    // from just over the swell so the island sits on the horizon.
    const offshore = (function () {
      let x = beach.x + sdx * 38, z = beach.z + sdz * 38, found = false;
      for (let d = 48; d <= 240; d += 8) {
        const nx = beach.x + sdx * d, nz = beach.z + sdz * d, h = fieldSample(world, nx, nz);
        if (h > -0.4) continue;
        x = nx; z = nz; found = true;
        if (h < -5 && d >= 96) break;
      }
      const y = found ? 3.15 : 2.6;
      const yp = lookYP(beach.x - x, beach.h + 2.4 - y, beach.z - z);
      return { x: x, y: y, z: z, yaw: yp[0], pitch: Math.max(-0.1, Math.min(0.05, yp[1])), fly: true, dive: 0 };
    })();
    spots = [
      { x: standX, y: eye, z: standZ, yaw: byaw, pitch: pitchBeach, fly: false, dive: 0 },
      { x: cliff.x, y: cliff.h + 1.7, z: cliff.z, yaw: downhillYaw(world, cliff.x, cliff.z), pitch: -0.36, fly: false, dive: 0 },
      aerial,
      { x: wade.x, y: wade.h + 1.65, z: wade.z, yaw: wade.yaw, pitch: -0.08, fly: false, dive: 0 },
      offshore,
      { x: (lagoon.x + 150) * 0.5, y: -1.1, z: lagoon.z, yaw: face, pitch: 0.38, fly: false, dive: 2.2 }
    ];
    shots = nShots(world);

    const scatter = new Scatter();
    walkHits = [];
    let shoreObstacles = []; // filled while planting coastal rocks; SWE bed stamps
    const pick = (ids, x, z) => ids[Math.abs(Math.floor(x * 7.3 + z * 3.1)) % ids.length];
    const protoSet = (seeds, make, radius) => seeds.map((sd) => scatter.proto([make(sd)], radius));
    const rockIds = [4, 11, 17, 23, 29, 37, 41, 52, 59, 68, 77, 88].map((sd) => scatter.proto([makeRock(sd, 0), makeRock(sd, 1)], 1.3, [150]));
    // Close palms keep every leaflet; coarser crowns carry the silhouette far past the beach.
    // Softer LOD handoffs — abrupt mid/far crown swaps read as tree-top flicker.
    // Slightly longer near/mid cuts: continuous screen-space fade owns the handoff.
    // Push mid cuts farther so mid/near dolly keeps fine crowns (hostile collapseSuspect at fwd85→70).
    // Wider palm bank — more coastal silhouette variety for RIT eyes.
    const palmIds = [3, 8, 21, 34, 47, 55, 12, 29, 61, 73].map((sd) => scatter.proto([makePalm(sd, 0), makePalm(sd, 1), makePalm(sd, 2), makeTreeCard(sd, 9.4, 6.4, [0.34, 0.28, 0.22], [0.10, 0.36, 0.09], makePalm(sd, 0))], 10.5, [280, 560, 920], [200, 460, 760]));
    // A palm leans the way the ground falls, toward the open light over the water.
    const leanYaw = (x, z) => {
      const gx = fieldSample(world, x + 3, z) - fieldSample(world, x - 3, z), gz = fieldSample(world, x, z + 3) - fieldSample(world, x, z - 3);
      return Math.atan2(-gz, -gx) + (rnd() - 0.5) * 1.4;
    };
    const shrubIds = protoSet([5, 9, 14, 22, 27], makeShrub, 1.2);
    const canopyIds = [6, 13, 18, 25].map((sd) => scatter.proto([makeCanopy(sd, 0), makeCanopy(sd, 1), makeTreeCard(sd, 1.6, 1.3, [0.28, 0.18, 0.11], [0.08, 0.32, 0.06], makeCanopy(sd, 0))], 2.4, [110, 240]));
    const fernIds = protoSet([7, 12, 19, 24, 30, 33], makeFern, 1.6);
    const broadIds = [2, 15, 28, 36, 41].map((sd) => scatter.proto([makeBroad(sd, 0), makeBroad(sd, 1), makeTreeCard(sd, 2.2, 1.8, [0.3, 0.22, 0.14], [0.09, 0.34, 0.07], makeBroad(sd, 0))], 2.8, [118, 260]));
    let palms = 0, broads = 0, shrubs = 0, rocks = 0, stacks = 0, ferns = 0, canopies = 0;
    const palmSites = [];
    const fernBudget = Math.max(72, (q.broad * 1.85) | 0);
    const canopyBudget = Math.max(24, (q.broad * 0.7) | 0);
    const clearR = 9;
    // Overlook cabin pad (northern headland). Keep clear of trunks so the shell is enterable.
    // Coords match source/overlook-cabin.js (__wwOverlookCabinSite).
    const cabinX = -20, cabinZ = 102, cabinClear = 16;
    const nearCabin = (x, z) => Math.hypot(x - cabinX, z - cabinZ) < cabinClear;
    // TideGlass sea cave (east shore). Coords match source/sea-cave.js (__wwSeaCaveSite).
    const caveX = 202, caveZ = 55, caveClear = 24;
    const nearCave = (x, z) => Math.hypot(x - caveX, z - caveZ) < caveClear;
    const sideX = -sdz, sideZ = sdx;
    const rowOx = shore ? shore.x : beach.x;
    const rowOz = shore ? shore.z : beach.z;
    const rowInX = shore ? -shore.fx : -sdx;
    const rowInZ = shore ? -shore.fz : -sdz;
    const rowSideX = shore ? -shore.fz : sideX;
    const rowSideZ = shore ? shore.fx : sideZ;
    const shrubBudget = Math.max(56, (q.broad * 1.35) | 0);
    // Habitat helpers: moist hollows, forest shade, coastal exposure.
    const moistAt = (x, z, h) => smooth01(0.2, 2.2, h) * (1 - smooth01(0.2, 0.7, fieldSlope(world, x, z))) * (0.45 + 0.55 * vnoise(x * 0.02 + 3, z * 0.02));
    const plantSoft = () => 0.65 + rnd() * 0.7;
    const plantBias = () => rnd();
    // Instance Y so a woody foot of radius footR stays under the ground on a slope.
    // footBelow: how far the mesh already dips below its origin after scale (palms ~0.2·sc·sy).
    const stemY = (x, z, h, footR, footBelow) => {
      const s = fieldSlope(world, x, z);
      const r = Math.max(0.05, footR);
      const need = Math.max(0.1, r * 0.5 + s * r * 1.35);
      return h - need + (footBelow || 0);
    };
    for (let i = 0; i < 9 && palms < q.palms; i++) {
      const along = shore
        ? (Math.sign(i - 4.5) * (3.8 + Math.abs(i - 4) * 4.0 + (i % 2) * 1.2))
        : (i - 4) * (7.5 + (i % 3)) + (rnd() - 0.5) * 2.5;
      const back = shore ? (1.2 + (i % 3) * 1.1 + rnd() * 0.8) : (7 + (i % 3) * 3.5 + rnd() * 1.5);
      const x = rowOx + rowInX * back + rowSideX * along;
      const z = rowOz + rowInZ * back + rowSideZ * along;
      const h = fieldSample(world, x, z);
      if (h < 0.4 || h > 4.5) continue;
      const tint = [0.88 + rnd() * 0.2, 0.9 + rnd() * 0.16, 0.8 + rnd() * 0.2];
      const psc = 0.75 + rnd() * 0.45;
      const psy = 0.88 + rnd() * 0.28;
      scatter.add(pick(palmIds, x, z), x, stemY(x, z, h, 0.28 * psc, 0.2 * psc * psy), z, leanYaw(x, z), psc, tint, psy, 1.1 + rnd() * 0.35, plantBias());
      // Palm bole ≈ 0.28·psc visual; pad so walk does not clip through bark.
      walkHits.push(x, z, Math.max(0.26, 0.32 * psc));
      palmSites.push(x, z, h);
      palms++;
    }
    for (let i = 0; i < (q.palms + q.broad) * 28 && (palms < q.palms || broads < q.broad || shrubs < shrubBudget || ferns < fernBudget || canopies < canopyBudget); i++) {
      const x = (rnd() - 0.5) * 460;
      const z = (rnd() - 0.5) * 400;
      const h = fieldSample(world, x, z);
      const s = fieldSlope(world, x, z);
      if (Math.hypot(x - beach.x, z - beach.z) < clearR) continue;
      if (nearCabin(x, z) || nearCave(x, z)) continue;
      const clump = vnoise(x * 0.012, z * 0.012);
      const clump2 = vnoise(x * 0.035 + 8, z * 0.035);
      const fm = forestMask(x, z, h, s);
      const moist = moistAt(x, z, h);
      const tint = [0.82 + rnd() * 0.28, 0.86 + rnd() * 0.22, 0.78 + rnd() * 0.26];
      // Coastal palms: wind-exposed, irregular gaps on sand.
      if (palms < q.palms && h > 0.55 && h < 5.8 && s < 0.34 && clump > 0.38 && (h < 2.2 || clump2 > 0.35)) {
        const psc = 0.7 + rnd() * 0.55;
        const psy = 0.85 + rnd() * 0.35;
        scatter.add(pick(palmIds, x, z), x, stemY(x, z, h, 0.28 * psc, 0.2 * psc * psy), z, leanYaw(x, z), psc, tint, psy, 1.05 + rnd() * 0.4, plantBias());
        walkHits.push(x, z, Math.max(0.26, 0.32 * psc));
        palmSites.push(x, z, h);
        palms++;
      } else if (shrubs < shrubBudget && h > 0.3 && h < 2.8 && s < 0.4 && clump > 0.3 && (h < 1.6 || clump2 > 0.4)) {
        // Beach interior shrubs in irregular clusters.
        const ssc = 1.5 + rnd() * 1.9, ssy = 0.65 + rnd() * 0.6;
        scatter.add(pick(shrubIds, x, z), x, stemY(x, z, h, 0.1 * ssc * ssy), z, rnd() * 6.28, ssc, tint, ssy, plantSoft(), plantBias());
        shrubs++;
      } else if (ferns < fernBudget && h > 1.0 && h < 16 && s < 0.45 && (moist > 0.32 || fm > 0.22) && clump > 0.28) {
        // Ferns favour humid lowlands and shaded forest floor — denser under BB-02/03.
        const fsc = 1.15 + rnd() * 1.15, fsy = 0.55 + rnd() * 0.5;
        scatter.add(pick(fernIds, x, z), x, stemY(x, z, h, 0.06 * fsc * fsy), z, rnd() * 6.28, fsc, tint, fsy, 0.95 + rnd() * 0.45, plantBias());
        ferns++;
      } else if (canopies < canopyBudget && h > 5 && h < 26 && s < 0.36 && fm > 0.15 && clump > 0.32) {
        const csc = 4.6 + rnd() * 3.2, csy = 0.85 + rnd() * 0.35;
        scatter.add(pick(canopyIds, x, z), x, stemY(x, z, h, 0.1 * csc * csy), z, rnd() * 6.28, csc, tint, csy, plantSoft(), plantBias());
        canopies++;
      } else if (broads < q.broad && h > 2.0 && h < 20 && s < 0.45 && (fm > 0.1 || moist > 0.28) && clump > 0.26) {
        const bsc = 4.8 + rnd() * 3.4, bsy = 0.8 + rnd() * 0.4;
        scatter.add(pick(broadIds, x, z), x, stemY(x, z, h, 0.09 * bsc * bsy), z, rnd() * 6.28, bsc, tint, bsy, plantSoft(), plantBias());
        broads++;
      }
    }
    const blooms = [], perch = [];
    const flowerIds = [0, 1, 2, 3, 4, 5, 6, 7].map((sd) => { const f = makeFlowerShrub(sd + 1, 0); return { id: scatter.proto([f.mesh, makeFlowerShrub(sd + 1, 1).mesh], 2.4, [72]), blooms: f.blooms }; });
    const plantFlower = (x, z) => {
      const h = fieldSample(world, x, z);
      if (h < 0.7 || h > 9 || fieldSlope(world, x, z) > 0.35) return false;
      const f = flowerIds[(rnd() * flowerIds.length) | 0], rot = rnd() * 6.28, sc = 0.9 + rnd() * 0.5, c = Math.cos(rot), s = Math.sin(rot), B = f.blooms;
      const fy = stemY(x, z, h, 0.08 * sc, 0);
      scatter.add(f.id, x, fy, z, rot, sc, [0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2], 1, 0.95 + rnd() * 0.45, rnd());
      for (let i = 0; i < B.length; i += 6) {
        blooms.push(x + (B[i] * c - B[i + 2] * s) * sc, fy + B[i + 1] * sc, z + (B[i] * s + B[i + 2] * c) * sc, B[i + 3] * c - B[i + 4] * s, B[i + 3] * s + B[i + 4] * c);
        perch.push(x, z, sc, scatter.kind.length - 1, B[i + 5]);
      }
      return true;
    };
    for (let i = 0; i < 9; i++) { const back = 9.5 + (i % 3) * 2.2, along = (i - 4) * 3.6; plantFlower(rowOx + rowInX * back + rowSideX * along, rowOz + rowInZ * back + rowSideZ * along); }
    for (let i = 0, n = 0; i < 48 && n < 7; i++) { const a = rnd() * 6.28, r = 3 + rnd() * 6; if (plantFlower(lagoon.x + Math.cos(a) * r, lagoon.z + Math.sin(a) * r)) n++; }
    for (let i = 0, n = 0; i < 3000 && n < q.broad; i++) {
      const x = (rnd() - 0.5) * 450, z = (rnd() - 0.5) * 390;
      if (nearCabin(x, z) || nearCave(x, z)) continue;
      const h = fieldSample(world, x, z);
      if (h < 1.9 || vnoise(x * 0.02 + 9, z * 0.02) < 0.5 || forestMask(x, z, h, fieldSlope(world, x, z)) > 0.48) continue;
      if (plantFlower(x, z)) n++;
    }
    // Interior forest: grown anatomy + placement ecology.
    // Seeds: form=sd%6, age=floor(sd/6)%3, cultivar=floor(sd/18)%4.
    // sd = 18*cultivar + 6*age + form. 36 prototypes (6 per habit) for RIT variability.
    const treeSeeds = [
      // rain 0
      72, 18, 42, 60, 48, 6,
      // kapok 1
      7, 31, 37, 55, 25, 13,
      // breadfruit 2
      14, 20, 50, 68, 2, 26,
      // fig 3
      33, 45, 57, 9, 63, 39,
      // frangipani 4
      40, 70, 16, 28, 52, 4,
      // pandanus 5
      59, 11, 35, 41, 65, 23
    ];
    // Forest trees: longer mid/far cuts + wider dissolve band so crowns morph, not pop.
    const treeIds = treeSeeds.map((sd) => scatter.proto([makeTree(sd, 0), makeTree(sd, 1), makeTree(sd, 2), makeTreeCard(sd, 8.2, 5.4, [0.3, 0.22, 0.15], [0.09, 0.33, 0.07], makeTree(sd, 0))], 7.5, [220, 460, 820], [130, 330, 680]));
    let trees = 0;
    const treeSites = [];
    const treeWindIx = [];
    const placedForms = [];
    const placedSeeds = [];
    // ZONE-TREE-BEGIN
    // Forms: 0 rain, 1 kapok, 2 breadfruit, 3 fig, 4 frangipani, 5 pandanus.
    function zoneTreeForms(h, slope, inland, moist, fm) {
      if (h < 4.5 && inland < 0.35) return [5, 4];
      if (slope > 0.5 && h > 8) return [1, 0, 3];
      if (moist > 0.62 && slope < 0.16) return [2, 3, 0];
      if (fm > 0.65 && inland > 0.45) return [1, 2, 3, 0];
      return [0, 1, 2, 3];
    }
    function treeAgeOf(sd) { return Math.floor(Math.abs(sd) / 6) % 3; }
    function hash01(ix, iz) {
      let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function nearestTreeForm(sites, forms, x, z) {
      let best = -1, bd = 196;
      for (let t = 0; t < forms.length; t++) {
        const dx = sites[t * 4] - x, dz = sites[t * 4 + 1] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = forms[t]; }
      }
      return best;
    }
    // state = { seeds, forms, sites } from the live planter or terrain-zone-check.
    function nearbySeedUsed(x, z, sd, minD2, state) {
      const P = state && state.seeds, S = state && state.sites;
      if (!P || !S || !P.length) return false;
      for (let t = 0; t < P.length; t++) {
        if (P[t] !== sd) continue;
        const dx = S[t * 4] - x, dz = S[t * 4 + 1] - z;
        if (dx * dx + dz * dz < minD2) return true;
      }
      return false;
    }
    // Same-habit fraction inside radius — CEO RETURN: no form-twin re-clone clusters.
    function localFormFrac(x, z, form, minD2, state) {
      const F = state && state.forms, S = state && state.sites;
      if (!F || !S || !F.length) return 0;
      let n = 0, same = 0;
      for (let t = 0; t < F.length; t++) {
        const dx = S[t * 4] - x, dz = S[t * 4 + 1] - z;
        if (dx * dx + dz * dz >= minD2) continue;
        n++;
        if (F[t] === form) same++;
      }
      return n ? same / n : 0;
    }
    // Prefer age by ecology: gaps → young; deep canopy / inland → mature+veteran.
    // wantAge optional — terrain-zone-check calls without it and still expects determinism.
    // No form-twins collapse: pick among the whole filtered pool (CEO RETURN hard #1).
    function pickZonedTree(ids, seeds, x, z, forms, nearForm, wantAge, state) {
      const idx = [];
      for (let k = 0; k < seeds.length; k++) {
        if (forms.indexOf(seeds[k] % 6) >= 0) idx.push(k);
      }
      if (!idx.length) for (let k = 0; k < seeds.length; k++) idx.push(k);
      let pool = idx;
      if (nearForm >= 0) {
        const alt = [];
        for (let i = 0; i < idx.length; i++) if ((seeds[idx[i]] % 6) !== nearForm) alt.push(idx[i]);
        if (alt.length) pool = alt;
      }
      // Age band when the planter asks — grown stand structure, not random stamps.
      if (wantAge === 0 || wantAge === 1 || wantAge === 2) {
        const aged = [];
        for (let i = 0; i < pool.length; i++) {
          if (treeAgeOf(seeds[pool[i]]) === wantAge) aged.push(pool[i]);
        }
        if (aged.length) pool = aged;
        else {
          const soft = [];
          for (let i = 0; i < pool.length; i++) {
            const a = treeAgeOf(seeds[pool[i]]);
            if (Math.abs(a - wantAge) <= 1) soft.push(pool[i]);
          }
          if (soft.length) pool = soft;
        }
      }
      // Reject same prototype (~18 m) and same habit when local form frac would exceed 0.42.
      // Slightly looser than 0.34 so denser stands still plant without form-twin armies.
      const diverse = [];
      for (let i = 0; i < pool.length; i++) {
        const sd = seeds[pool[i]], form = sd % 6;
        if (nearbySeedUsed(x, z, sd, 324, state)) continue;
        if (localFormFrac(x, z, form, 324, state) > 0.42) continue;
        diverse.push(pool[i]);
      }
      if (!diverse.length) return null;
      pool = diverse;
      const hx = hash01((x * 2.7 + 40) | 0, (z * 2.7 - 15) | 0);
      const hy = hash01((x * 5.1 - 8) | 0, (z * 4.3 + 21) | 0);
      // Mix two hashes so habit choice is not a single-bin collapse into form twins.
      const pick = (hx * 0.61 + hy * 0.39);
      const chosen = pool[Math.min(pool.length - 1, (pick * pool.length) | 0)];
      const form = seeds[chosen] % 6;
      return { id: ids[chosen], form: form, seed: seeds[chosen], age: treeAgeOf(seeds[chosen]), ix: chosen, soft: false };
    }
    // Veterans seed floor litter; young almost never. Used by planter + terrain-zone-check.
    function deadwoodChance(age, tall) {
      const byAge = age === 2 ? 0.72 : age === 1 ? 0.38 : 0.1;
      const byTall = tall > 12 ? 0.08 : tall > 8 ? 0.04 : 0;
      return Math.min(0.85, byAge + byTall);
    }
    // ZONE-TREE-END
    const treePickState = { seeds: placedSeeds, forms: placedForms, sites: treeSites };
    for (let i = 0; i < q.forest * 40 && trees < q.forest; i++) {
      const x = (rnd() - 0.5) * 470;
      const z = (rnd() - 0.5) * 410;
      if (nearCabin(x, z) || nearCave(x, z)) continue;
      const h = fieldSample(world, x, z);
      if (h < 1.9) continue;
      const s = fieldSlope(world, x, z);
      const fm = forestMask(x, z, h, s);
      // Gaps: keep clearings, pack mid-canopy denser for RIT forest read.
      const gapField = vnoise(x * 0.018 + 7, z * 0.018);
      const clearField = vnoise(x * 0.045 + 2, z * 0.045);
      if (fm < 0.05 + rnd() * 0.16) continue;
      if (clearField < 0.12 && rnd() < 0.22) continue;
      if (gapField < 0.08 && rnd() < 0.14) continue;
      if (vnoise(x * 0.012 + 5, z * 0.012) < 0.12 && rnd() < 0.1) continue;
      const inland = smooth01(3, 14, h);
      // Age ecology: open/gap → young; mid canopy → mature; deep inland shade → veteran.
      let wantAge = 1;
      if (gapField < 0.38 || fm < 0.4 || clearField < 0.4) wantAge = 0;
      else if (fm > 0.7 && inland > 0.5) wantAge = 2;
      else if (rnd() < 0.22) wantAge = 2;
      else if (rnd() < 0.28) wantAge = 0;
      const ageScale = wantAge === 0 ? 0.5 + rnd() * 0.35 : wantAge === 2 ? 1.0 + rnd() * 0.38 : 0.78 + rnd() * 0.4;
      // Wider height + stretch variance so the stand is not a clone army.
      const tall = ((h < 4 ? 5.6 : 6.8) + inland * (5.8 + rnd() * 4.2) + rnd() * 5.5) * ageScale;
      const sy = 0.68 + rnd() * 0.7;
      // Mild tint only — silhouette must already differ via prototype, not paint.
      const tint = [0.86 + rnd() * 0.22, 0.88 + rnd() * 0.18, 0.84 + rnd() * 0.2];
      // Coast keeps pandanus and frangipani. Steep high ridges take emergents.
      // The discarded draw keeps the scatter RNG aligned with the rocks and grass below.
      rnd();
      const forms = zoneTreeForms(h, s, inland, moistAt(x, z, h), fm);
      const near = nearestTreeForm(treeSites, placedForms, x, z);
      const picked = pickZonedTree(treeIds, treeSeeds, x, z, forms, near, wantAge, treePickState);
      if (!picked) continue;
      // Each habit gives to the wind in its own way: the emergent stands stiff, the slender
      // and the sparse bend, and of one habit the taller tree moves further.
      const flex = [0.75, 0.5, 0.6, 0.8, 0.9, 1][picked.form] * (0.5 + 0.5 * tall / 19) * (picked.age === 0 ? 1.15 : 1);
      // Buttress flare ≈ 0.05·tall; old 0.15 m bury left the downhill rim floating on slopes.
      scatter.add(picked.id, x, stemY(x, z, h, 0.055 * tall * sy), z, rnd() * 6.28, tall, tint, sy, flex * (0.85 + rnd() * 0.3), rnd());
      treeWindIx.push(scatter.kind.length - 1);
      // Bole collision matches visual trunk (kapok fat, pandanus thin) — old 0.03·tall was a needle.
      const boleK = picked.form === 1 ? 0.058 : picked.form === 5 ? 0.032 : picked.form === 3 ? 0.048 : 0.042;
      walkHits.push(x, z, Math.max(0.2, Math.min(0.95, boleK * tall * sy)));
      treeSites.push(x, z, h, tall);
      placedForms.push(picked.form);
      placedSeeds.push(picked.seed);
      trees++;
    }
    const rockSites = [];
    for (let i = 0; i < q.rocks * 20 && rocks < q.rocks; i++) {
      const x = (rnd() - 0.5) * 500;
      const z = (rnd() - 0.5) * 420;
      if (nearCabin(x, z) || nearCave(x, z)) continue;
      const h = fieldSample(world, x, z);
      const s = fieldSlope(world, x, z);
      if (h < 0.15 || h > 3.2 || s > 0.62) continue;
      if (Math.hypot(x - beach.x, z - beach.z) < 4) continue;
      if (vnoise(x * 0.04, z * 0.04) < 0.58) continue;
      const sc = 0.35 + rnd() * 1.1;
      scatter.add(pick(rockIds, x, z), x, h - sc * 0.28, z, rnd() * 6, sc, [0.8 + rnd() * 0.25, 0.75 + rnd() * 0.2, 0.68 + rnd() * 0.18], 0.45 + rnd() * 0.55);
      // A boulder lower than the knee is stepped over; damp foreshore stones stay passable.
      if (sc > 0.75 && h > 0.45) walkHits.push(x, z, 0.6 * sc);
      rockSites.push(x, z, h, sc);
      rocks++;
    }
    // Coastal rocks: denser headland pockets, size/tint variety; stamped into SWE bed for wrap.
    const shoreBudget = Math.min(110, 36 + ((q.rocks * 0.85) | 0));
    let shoreRocks = 0;
    // shoreObstacles hoisted above; refill for this plant.
    shoreObstacles.length = 0;
    const seaYaw = shore
      ? Math.atan2(shore.fx, -shore.fz)
      : downhillYaw(world, beach.x, beach.z);
    const seaX = Math.sin(seaYaw), seaZ = -Math.cos(seaYaw);
    // Dominant swell propagates onshore (toward the island), opposite the seaward beach normal.
    // Phase is k·dir·x − ωt, so dir must point inland for crests to run onto the sand.
    const onshoreAng = Math.atan2(-seaZ, -seaX);
    wp.dir = onshoreAng;
    WATER.dir = onshoreAng;
    const alongX = -seaZ, alongZ = seaX;
    const originX = shore ? shore.x : beach.x, originZ = shore ? shore.z : beach.z;
    for (let i = 0; i < shoreBudget * 90 && shoreRocks < shoreBudget; i++) {
      const along = (rnd() - 0.5) * 260;
      if (Math.abs(along) < 6) continue;
      const rocky = vnoise(along * 0.028, 2.7) * 0.55 + vnoise(along * 0.09, 5.1) * 0.45;
      if (rocky < 0.38) continue;
      const out = -4 + rnd() * 26;
      const x = originX + alongX * along + seaX * out, z = originZ + alongZ * along + seaZ * out;
      const h = fieldSample(world, x, z);
      const sl = fieldSlope(world, x, z);
      if (h < -1.1 || h > 1.55 || sl > 0.62) continue;
      const dense = rocky > 0.62;
      const n = dense ? 2 + ((rnd() * 5.5) | 0) : 1 + ((rnd() * 3.2) | 0);
      const yaw0 = rnd() * 6.28;
      for (let k = 0; k < n && shoreRocks < shoreBudget; k++) {
        const ox = k ? Math.cos(yaw0 + k * 1.55) * (0.3 + rnd() * (dense ? 2.6 : 1.7)) : 0;
        const oz = k ? Math.sin(yaw0 + k * 1.55) * (0.3 + rnd() * (dense ? 2.6 : 1.7)) : 0;
        const xx = x + ox, zz = z + oz;
        const hh = fieldSample(world, xx, zz);
        if (hh < -1.2 || hh > 1.65) continue;
        let sc;
        const roll = rnd();
        if (k === 0 && roll > 0.82) sc = 1.2 + rnd() * 1.8;
        else if (roll < 0.35) sc = 0.18 + rnd() * 0.45;
        else sc = 0.4 + rnd() * 1.15;
        const bury = sc * (0.28 + rnd() * 0.38);
        const sy = 0.35 + rnd() * 0.7;
        const tint = [0.62 + rnd() * 0.28, 0.58 + rnd() * 0.24, 0.5 + rnd() * 0.22];
        if (rnd() < 0.22) { tint[0] *= 0.85; tint[2] *= 1.1; }
        else if (rnd() < 0.2) { tint[0] *= 1.12; tint[1] *= 1.05; }
        scatter.add(pick(rockIds, xx, zz), xx, hh - bury, zz, rnd() * 6, sc, tint, sy);
        // Visuals + SWE bed stamps stay for every shore stone. Walk collision only for
        // clearly dry-beach boulders — wet / intertidal rocks must not wall off the water.
        if (sc > 0.55 && hh > 0.55) walkHits.push(xx, zz, 0.5 * sc);
        const peak = hh - bury + sc * sy * 0.55;
        const rad = sc * (0.55 + 0.25 * sy);
        if (hh < 1.2 && rad > 0.25) shoreObstacles.push(xx, zz, peak, rad);
        shoreRocks++;
      }
    }
    // Sparse fallen fronds under palms — organic litter, not denser planting.
    const frondIds = [1, 2, 3, 5].map((sd) => scatter.proto([makeFallenFrond(sd)], 1.2));
    for (let i = 0; i < palmSites.length && i < 28; i += 3) {
      if (rnd() > 0.55) continue;
      const px = palmSites[i], pz = palmSites[i + 1];
      const a = rnd() * 6.28, r = 1.2 + rnd() * 3.4;
      const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      const h = fieldSample(world, x, z);
      if (h < 0.15 || h > 4.5 || fieldSlope(world, x, z) > 0.45) continue;
      scatter.add(pick(frondIds, x, z), x, h + 0.01, z, rnd() * 6.28, 0.85 + rnd() * 0.45, [0.95, 0.9, 0.85], 1, 0.2, rnd());
    }
    // Tropical overgrowth.
    {
      const og = seeded(772351);
      const climbIds = [3, 8, 14, 21, 29].map((sd) => scatter.proto([makeClimbingVine(sd)], 2.4, [55]));
      const hangIds = [4, 11, 18, 26].map((sd) => scatter.proto([makeHangingVine(sd)], 2.6, [60]));
      const mossIds = protoSet([2, 6, 10, 15, 20, 25], makeMossClump, 1.15);
      const rootIds = protoSet([5, 9, 16, 22], makeRootSnarl, 1.2);
      const logIds = [3, 7, 12, 19, 27].map((sd) => scatter.proto([makeFallenLog(sd)], 2.2, [40]));
      let vines = 0, mossN = 0, roots = 0, logs = 0;
      const vineBudget = q.vines | 0;
      const mossBudget = q.moss | 0;
      const rootBudget = Math.max(14, (q.moss * 0.28) | 0);
      const logBudget = Math.max(10, Math.min(48, (q.forest * 0.09) | 0));
      // Climbing vines reclaim inland rock faces (structure overgrowth).
      // Never on dry shoreline sand — keep climbers inland of beachEdge / foreshore.
      for (let i = 0; i < rockSites.length && vines < vineBudget * 0.35; i += 4) {
        if (og() > 0.38) continue;
        const rx = rockSites[i], rz = rockSites[i + 1], rh = rockSites[i + 2], rsc = rockSites[i + 3];
        if (rh < 1.25) continue;
        const eco = ecoPrefs(rx, rz, rh, fieldSlope(world, rx, rz));
        if (eco.beachEdge > 0.45) continue;
        if (eco.cluster < 0.2 && eco.moist < 0.25) continue;
        if (Math.hypot(rx - beach.x, rz - beach.z) < 16) continue;
        const a = og() * 6.28, off = rsc * (0.2 + og() * 0.4);
        const x = rx + Math.cos(a) * off, z = rz + Math.sin(a) * off;
        const h = fieldSample(world, x, z);
        if (h < 1.2) continue;
        const tint = og() < 0.2
          ? [0.75 + og() * 0.2, 0.55 + og() * 0.15, 0.35 + og() * 0.1]
          : [0.82 + og() * 0.25, 0.9 + og() * 0.18, 0.78 + og() * 0.2];
        scatter.add(pick(climbIds, x, z), x, h, z, a, (1.1 + og() * 1.1) * (0.65 + rsc * 0.55), tint, 0.9 + og() * 0.35, 0.85 + og() * 0.4, og());
        vines++;
        if (vines < vineBudget && og() < 0.55) {
          const a2 = a + 1.2 + og();
          scatter.add(pick(climbIds, x, z), rx + Math.cos(a2) * off * 0.7, h, rz + Math.sin(a2) * off * 0.7,
            a2, 0.85 + og() * 0.7, tint, 0.85, 0.8, og());
          vines++;
        }
      }
      // Climbing vines wrapping tree trunks + hanging cascades readable from the floor.
      for (let i = 0; i < treeSites.length && vines < vineBudget; i += 4) {
        const tx = treeSites[i], tz = treeSites[i + 1], th = treeSites[i + 2], tall = treeSites[i + 3];
        const eco = ecoPrefs(tx, tz, th, fieldSlope(world, tx, tz));
        if (eco.shade < 0.22 && eco.jungle < 0.28) continue;
        const tint = og() < 0.16
          ? [0.7 + og() * 0.2, 0.5 + og() * 0.15, 0.3]
          : [0.85 + og() * 0.2, 0.92 + og() * 0.15, 0.8 + og() * 0.18];
        // Trunk climbers — nature reclaiming the bole.
        if (vines < vineBudget && og() < 0.72 + eco.jungle * 0.25) {
          const a = og() * 6.28, r = 0.08 + og() * 0.22;
          scatter.add(pick(climbIds, tx, tz), tx + Math.cos(a) * r, th, tz + Math.sin(a) * r,
            a, 1.4 + og() * 1.6 + tall * 0.04, tint, 1.05 + og() * 0.4, 0.95 + og() * 0.4, og());
          vines++;
        }
        // Low hanging strands — readable at walking eye height under the canopy.
        if (vines < vineBudget && eco.jungle > 0.28 && og() < 0.75) {
          const a = og() * 6.28, r = 0.25 + og() * 1.3;
          const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
          const anchor = th + 1.35 + og() * 1.8;
          scatter.add(pick(hangIds, x, z), x, anchor, z, a, 1.35 + og() * 1.15, tint, 1, 1.2 + og() * 0.45, og());
          vines++;
        }
        if (vines < vineBudget && eco.jungle > 0.45 && og() < 0.55) {
          const a2 = og() * 6.28, r2 = 0.2 + og() * 1.0;
          scatter.add(pick(hangIds, tx, tz), tx + Math.cos(a2) * r2, th + 1.1 + og() * 1.5, tz + Math.sin(a2) * r2,
            a2, 1.15 + og() * 1.0, tint, 1, 1.1 + og() * 0.4, og());
          vines++;
        }
      }
      // Jungle bank vine fringe: climbing vines on moist inland banks only.
      // Dry shoreline sand stays clear — upward-growing vines live underwater (plantReef).
      for (let i = 0; i < vineBudget * 22 && vines < vineBudget; i++) {
        const x = (og() - 0.5) * 420, z = (og() - 0.5) * 360;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.55 || h > 7 || sl > 0.5) continue;
        const eco = ecoPrefs(x, z, h, sl);
        if (eco.beachEdge > 0.35) continue;
        if (eco.habitat === 'open ocean' || eco.habitat === 'reef') continue;
        const dens = eco.jungle * 0.55 + eco.moist * 0.4 + eco.shade * 0.3;
        if (dens < 0.32 || og() > dens * 1.05) continue;
        if (Math.hypot(x - beach.x, z - beach.z) < 22) continue;
        const tint = [0.8 + og() * 0.28, 0.88 + og() * 0.2, 0.75 + og() * 0.22];
        scatter.add(pick(climbIds, x, z), x, h, z, og() * 6.28, 1.15 + og() * 1.2, tint, 0.9 + og() * 0.4, 0.95 + og() * 0.35, og());
        vines++;
      }
      // Moss carpet in shade. Sunlit dry ground stays bare. Leave room for trunks and rocks.
      const mossFloor = mossBudget * 0.78;
      for (let i = 0; i < mossBudget * 34 && mossN < mossFloor; i++) {
        const x = (og() - 0.5) * 440, z = (og() - 0.5) * 380;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 0.45 || h > 18 || sl > 0.55) continue;
        const eco = ecoPrefs(x, z, h, sl);
        if (eco.habitat === 'open ocean' || eco.habitat === 'reef') continue;
        if (eco.shade < 0.16 && eco.moist < 0.28) continue;
        const dens = eco.shade * 0.7 + eco.moist * 0.35 + eco.jungle * 0.3;
        if (dens < 0.2 || og() > dens * dens * 0.65 + dens * 0.35) continue;
        const dead = og() < 0.1;
        const tint = dead
          ? [0.7 + og() * 0.15, 0.55 + og() * 0.12, 0.32]
          : [0.7 + og() * 0.2, 1.2 + og() * 0.15, 0.72 + og() * 0.12];
        const sc = 1.8 + og() * 2.4 + eco.shade * 0.8;
        scatter.add(pick(mossIds, x, z), x, h + 0.004, z, og() * 6.28, sc, tint, 0.2 + og() * 0.16, 0.4 + og() * 0.25, og());
        mossN++;
        if (mossN < mossFloor && og() < 0.55 + dens * 0.35) {
          const a = og() * 6.28, d = 0.18 + og() * (0.55 + dens);
          const x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d;
          const h2 = fieldSample(world, x2, z2);
          if (h2 > 0.35 && h2 < 18 && fieldSlope(world, x2, z2) < 0.55) {
            scatter.add(pick(mossIds, x2, z2), x2, h2 + 0.004, z2, og() * 6.28, sc * (0.45 + og() * 0.55), tint, 0.2, 0.35, og());
            mossN++;
          }
        }
      }
      for (let i = 0; i < rockSites.length && mossN < mossBudget; i += 4) {
        if (og() > 0.62) continue;
        const rx = rockSites[i], rz = rockSites[i + 1], rh = rockSites[i + 2], rsc = rockSites[i + 3];
        scatter.add(pick(mossIds, rx, rz), rx, rh + rsc * 0.16, rz, og() * 6.28, 0.75 + rsc * 0.6, [0.65, 1.05, 0.62], 0.26, 0.35, og());
        mossN++;
      }
      for (let i = 0; i < treeSites.length && mossN < mossBudget; i += 4) {
        const tx = treeSites[i], tz = treeSites[i + 1], th = treeSites[i + 2], a = og() * 6.28;
        if (ecoPrefs(tx, tz, th, fieldSlope(world, tx, tz)).shade < 0.18) continue;
        scatter.add(pick(mossIds, tx, tz), tx + Math.cos(a) * 0.18, th + og(), tz + Math.sin(a) * 0.18, a, 0.65, [0.62, 1.08, 0.66], 0.24, 0.3, og());
        mossN++;
      }
      // Surface roots under dense canopy.
      for (let i = 0; i < rootBudget * 24 && roots < rootBudget; i++) {
        const x = (og() - 0.5) * 400, z = (og() - 0.5) * 360;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.4 || h > 16 || sl > 0.45) continue;
        const eco = ecoPrefs(x, z, h, sl);
        if (eco.shade < 0.32 || eco.jungle < 0.32 || og() > eco.jungle * 1.1) continue;
        scatter.add(pick(rootIds, x, z), x, h + 0.01, z, og() * 6.28, 1.15 + og() * 1.3,
          [0.85 + og() * 0.2, 0.75 + og() * 0.15, 0.6 + og() * 0.15], 1, 0.15, og());
        roots++;
      }
      // Fallen deadwood near canopy trees — veterans / tall boles seed the floor (not sprinkle-only).
      for (let i = 0; i < treeSites.length && logs < logBudget; i += 4) {
        const tx = treeSites[i], tz = treeSites[i + 1], th = treeSites[i + 2], tall = treeSites[i + 3];
        const age = treeAgeOf(placedSeeds[i >> 2]);
        const fallChance = deadwoodChance(age, tall);
        if (og() > fallChance) continue;
        const eco = ecoPrefs(tx, tz, th, fieldSlope(world, tx, tz));
        if (eco.shade < 0.28 && eco.jungle < 0.3) continue;
        const a = og() * 6.28, r = 0.9 + og() * (1.4 + tall * 0.04);
        const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.2 || h > 14 || sl > 0.5) continue;
        const sc = 0.85 + og() * 1.15 + Math.min(0.45, tall * 0.02);
        scatter.add(pick(logIds, x, z), x, h + 0.012, z, a + (og() - 0.5) * 0.6, sc,
          [0.9 + og() * 0.2, 0.82 + og() * 0.15, 0.7 + og() * 0.15], 1, 0.12, og());
        logs++;
        if (logs < logBudget && og() < 0.35 + eco.moist * 0.25) {
          const a2 = a + 1.1 + og(), r2 = 0.4 + og() * 0.9;
          const x2 = x + Math.cos(a2) * r2, z2 = z + Math.sin(a2) * r2;
          const h2 = fieldSample(world, x2, z2);
          if (h2 > 1.1 && h2 < 14 && fieldSlope(world, x2, z2) < 0.48) {
            scatter.add(pick(mossIds, x2, z2), x2, h2 + 0.004, z2, og() * 6.28, 0.7 + og() * 0.55,
              [0.62, 1.08, 0.66], 0.22, 0.3, og());
            mossN++;
          }
        }
      }
      // Extra moist ferns in jungle hollows (dead tint mix).
      const fernExtra = Math.max(36, (q.broad * 1.05) | 0);
      let fe = 0;
      for (let i = 0; i < fernExtra * 32 && fe < fernExtra; i++) {
        const x = (og() - 0.5) * 430, z = (og() - 0.5) * 370;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.0 || h > 14 || sl > 0.42) continue;
        const eco = ecoPrefs(x, z, h, sl);
        if (eco.habitat === 'open ocean' || eco.habitat === 'reef') continue;
        const dens = eco.moist * 0.55 + eco.shade * 0.5 + eco.jungle * 0.45;
        if (dens < 0.38 || og() > dens) continue;
        const dead = og() < 0.16;
        const tint = dead
          ? [0.55 + og() * 0.2, 0.4 + og() * 0.15, 0.22 + og() * 0.1]
          : [0.8 + og() * 0.28, 0.88 + og() * 0.2, 0.75 + og() * 0.22];
        const fsc = 1.15 + og() * 1.35, fsy = 0.55 + og() * 0.5;
        scatter.add(pick(fernIds, x, z), x, stemY(x, z, h, 0.06 * fsc * fsy), z, og() * 6.28, fsc, tint, fsy, 0.95 + og() * 0.45, og());
        fe++;
      }
      // Gap-edge understory: ferns/shrubs + distinct saplings (makeSapling), never scaled canopy stamps.
      const saplingIds = [2, 5, 9, 14, 21, 28, 33, 40].map((sd) =>
        scatter.proto([makeSapling(sd, 0), makeSapling(sd, 1)], 1.8, [50]));
      const gapBudget = Math.max(36, (q.broad * 0.95) | 0);
      let gapN = 0;
      for (let i = 0; i < gapBudget * 48 && gapN < gapBudget; i++) {
        const x = (og() - 0.5) * 420, z = (og() - 0.5) * 360;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.2 || h > 18 || sl > 0.46) continue;
        const fm = forestMask(x, z, h, sl);
        const gap = vnoise(x * 0.018 + 7, z * 0.018);
        // Edge of a clearing + soft interior understory fill (hostile: bare floor).
        if (gap > 0.62 || gap < 0.12) continue;
        if (fm > 0.82 || fm < 0.08) continue;
        const roll = og();
        if (roll < 0.34) {
          const fsc = 1.05 + og() * 1.2, fsy = 0.5 + og() * 0.45;
          scatter.add(pick(fernIds, x, z), x, stemY(x, z, h, 0.06 * fsc * fsy), z, og() * 6.28, fsc,
            [0.82 + og() * 0.25, 0.9 + og() * 0.18, 0.78 + og() * 0.2], fsy, 0.95, og());
        } else if (roll < 0.58) {
          const ssc = 1.3 + og() * 1.6, ssy = 0.6 + og() * 0.5;
          scatter.add(pick(shrubIds, x, z), x, stemY(x, z, h, 0.1 * ssc * ssy), z, og() * 6.28, ssc,
            [0.85 + og() * 0.22, 0.9 + og() * 0.16, 0.8 + og() * 0.18], ssy, plantSoft(), og());
        } else {
          // Distinct sapling anatomy — whip trunk + forked laterals (CEO RETURN hard #2).
          const ssc = 1.6 + og() * 1.8, ssy = 0.85 + og() * 0.35;
          scatter.add(pick(saplingIds, x, z), x, stemY(x, z, h, 0.04 * ssc * ssy), z, og() * 6.28, ssc,
            [0.9 + og() * 0.15, 0.92 + og() * 0.12, 0.88 + og() * 0.14], ssy, 0.7 + og() * 0.35, og());
        }
        gapN++;
      }
      // Hostile: BB-03 greenShare ~0.10 — flood forestMask floor with ferns/shrubs/moss.
      const floorBudget = Math.max(260, (q.moss * 1.55 + q.broad * 2.1) | 0);
      let floorN = 0;
      for (let i = 0; i < floorBudget * 90 && floorN < floorBudget; i++) {
        const x = (og() - 0.5) * 400, z = (og() - 0.5) * 340;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
        if (h < 1.0 || h > 24 || sl > 0.65) continue;
        const fm = forestMask(x, z, h, sl);
        if (fm < 0.08) continue;
        const roll = og();
        if (roll < 0.42) {
          const fsc = 0.95 + og() * 1.35, fsy = 0.5 + og() * 0.55;
          scatter.add(pick(fernIds, x, z), x, stemY(x, z, h, 0.05 * fsc * fsy), z, og() * 6.28, fsc,
            [0.78 + og() * 0.28, 0.88 + og() * 0.2, 0.72 + og() * 0.22], fsy, 0.95, og());
        } else if (roll < 0.72) {
          const ssc = 1.1 + og() * 1.7, ssy = 0.55 + og() * 0.55;
          scatter.add(pick(shrubIds, x, z), x, stemY(x, z, h, 0.09 * ssc * ssy), z, og() * 6.28, ssc,
            [0.82 + og() * 0.24, 0.88 + og() * 0.18, 0.76 + og() * 0.2], ssy, plantSoft(), og());
        } else {
          const sc = 0.7 + og() * 1.1;
          scatter.add(pick(mossIds, x, z), x, h + 0.004, z, og() * 6.28, sc,
            [0.6 + og() * 0.12, 1.0 + og() * 0.12, 0.58 + og() * 0.1], 0.2 + og() * 0.15, 0.35, og());
        }
        floorN++;
      }
    }
    const stackList = [];
    for (let i = 0; i < q.stacks * 30 && stacks < q.stacks; i++) {
      const x = -40 - rnd() * 160;
      const z = (rnd() - 0.5) * 220;
      const h = fieldSample(world, x, z);
      if (h < -6 || h > -0.4) continue;
      const sc = 1.5 + rnd() * 2.8;
      scatter.add(rockIds[stacks % 2], x, h - sc * 0.2, z, rnd() * 6, sc, [0.9, 0.86, 0.8], 1.05 + rnd() * 0.9);
      walkHits.push(x, z, 0.65 * sc);
      stackList.push(x, h + sc * 0.3, z, sc * 0.9);
      stacks++;
    }
    // A skiff, so the beach has a scale.
    scatter.add(scatter.proto([makeSkiff()], 2), beach.x + 3.5, beach.h, beach.z + 1.2, byaw - 0.5 + Math.PI * 0.5, 1.15, null, 1);
    walkHits.push(beach.x + 3.5, beach.z + 1.2, 1.1);
    // Cast Away “Wilson” volleyball on dry sand near the shoreline (readable on approach).
    {
      const ballR = 0.105;
      const seawardX = shore ? shore.fx : Math.sin(byaw);
      const seawardZ = shore ? shore.fz : -Math.cos(byaw);
      // Sit a couple metres inland of the waterline, offset alongshore from the skiff.
      const alongX = -seawardZ, alongZ = seawardX;
      const bx = (shore ? shore.x : beach.x) - seawardX * 2.4 + alongX * 1.6;
      const bz = (shore ? shore.z : beach.z) - seawardZ * 2.4 + alongZ * 1.6;
      const bh = fieldSample(world, bx, bz);
      const by = Math.max(bh, 0.02) + ballR * 0.92;
      // Face (+Z local) toward the opening beach stand so Wilson reads on approach.
      const faceYaw = Math.atan2(-(standX - bx), (standZ - bz));
      scatter.add(scatter.proto([makeVolleyball()], 0.35), bx, by, bz, faceYaw, ballR, null, 1, 0.2);
      walkHits.push(bx, bz, ballR * 1.15);
      globalThis.__wwVolleyball = { x: bx, y: by, z: bz, r: ballR, yaw: faceYaw };
    }
    // Overlook cabin: northern headland shell (deferred). Mesh / tube / WOOD from world-gen.js.
    if (!globalThis.__wwOverlookCabin) {
      const ocEl = document.getElementById('ww-deferred-overlook-cabin');
      if (ocEl) eval(ocEl.textContent);
    }
    if (typeof globalThis.__wwOverlookCabin === 'function') {
      globalThis.__wwOverlookCabin({
        world: world,
        scatter: scatter,
        walkHits: walkHits,
        site: { x: cabinX, z: cabinZ, yaw: 5.497787143782138 },
        // Existing plant prototypes only — do not invent new leaf materials (foliage haze P0).
        plants: { fernIds: fernIds, shrubIds: shrubIds, flowerIds: flowerIds, rockIds: rockIds }
      });
    }
    // TideGlass sea cave: enterable rock chamber with oculus ceiling (deferred).
    if (!globalThis.__wwSeaCave) {
      const scEl = document.getElementById('ww-deferred-sea-cave');
      if (scEl) eval(scEl.textContent);
    }
    if (typeof globalThis.__wwSeaCave === 'function') {
      globalThis.__wwSeaCave({
        world: world,
        scatter: scatter,
        walkHits: walkHits,
        site: { x: caveX, z: caveZ, yaw: 0 }
      });
    }
    // Hull generator stays off the critical pack. Direct eval sees Mesh / LEAF / tube from world-gen.js.
    if (!globalThis.__wwAncientWreck) {
      const awEl = document.getElementById('ww-deferred-ancient-wreck');
      if (awEl) eval(awEl.textContent);
    }
    const reef = plantReef(world, scatter, q);
    const uwVegScatter = new Scatter();
    if (typeof plantUnderwaterWorld === 'function') plantUnderwaterWorld(world, scatter, uwVegScatter, reef, q);
    uwVegScatter.finish();
    // Lee pockets along the placement trades. Own seed, so the palm row and the forest stay put.
    {
      const leeRnd = seeded(91004);
      const leeN = Math.max(8, (q.broad * 0.22) | 0);
      let nSh = 0, nFe = 0;
      for (let i = 0; i < leeN * 48 && (nSh < leeN || nFe < leeN); i++) {
        const x = (leeRnd() - 0.5) * 420;
        const z = (leeRnd() - 0.5) * 360;
        if (nearCabin(x, z) || nearCave(x, z)) continue;
        const h = fieldSample(world, x, z);
        const sl = fieldSlope(world, x, z);
        if (h < 0.85 || h > 11 || sl > 0.36) continue;
        if (Math.hypot(x - beach.x, z - beach.z) < clearR) continue;
        const shelter = windShelter(h, fieldSample(world, x - 0.94 * 16, z - 0.35 * 16), fieldSample(world, x - 0.94 * 36, z - 0.35 * 36));
        if (shelter < 0.28) continue;
        const eco = ecoPrefs(x, z, h, sl);
        const tint = [0.82 + leeRnd() * 0.22, 0.88 + leeRnd() * 0.16, 0.76 + leeRnd() * 0.2];
        if (nFe < leeN && eco.moist > 0.32 && h > 1.3) {
          const fsc = 1.05 + leeRnd() * 0.9, fsy = 0.6 + leeRnd() * 0.4;
          scatter.add(pick(fernIds, x, z), x, stemY(x, z, h, 0.06 * fsc * fsy), z, leeRnd() * 6.28, fsc, tint, fsy, 0.9 + leeRnd() * 0.35, leeRnd());
          nFe++;
        } else if (nSh < leeN && h < 5.2) {
          const ssc = 1.3 + leeRnd() * 1.4, ssy = 0.7 + leeRnd() * 0.45;
          scatter.add(pick(shrubIds, x, z), x, stemY(x, z, h, 0.1 * ssc * ssy), z, leeRnd() * 6.28, ssc, tint, ssy, 0.85 + shelter * 0.3, leeRnd());
          nSh++;
        }
      }
    }
    // How open each plant stands to the trade wind: full on the windward shore, less in the
    // lee of high ground, and less again for the small things under the forest.
    for (let o = 0; o < scatter.data.length; o += ISTRIDE) {
      const x = scatter.data[o], y = scatter.data[o + 1], z = scatter.data[o + 2];
      let lee = 0;
      for (const d of [14, 32, 60]) lee = Math.max(lee, (fieldSample(world, x - 0.94 * d, z - 0.35 * d) - y - 1.5) / d);
      scatter.data[o + 6] = Math.max(0.3, 1 - lee * 4) * (y > 2 && scatter.data[o + 4] < 3 ? 0.6 : 1);
    }
    // Scale, exposure, stiffness — the same three the crown shader uses — so a perched bird can ride it.
    const treeWind = new Float32Array(treeWindIx.length * 3);
    for (let i = 0; i < treeWindIx.length; i++) {
      const o = treeWindIx[i] * ISTRIDE, D = scatter.data;
      treeWind[i * 3] = D[o + 4]; treeWind[i * 3 + 1] = D[o + 6]; treeWind[i * 3 + 2] = D[o + 7];
    }
    for (let i = 3; i < perch.length; i += 5) perch[i] = scatter.data[perch[i] * ISTRIDE + 6];
    scatter.finish();
    // Cliff Overlook (spots[1] / Shift-place) approaches the open cabin doorway facing inland→ocean.
    if (globalThis.__overlookCabin) {
      const oc = globalThis.__overlookCabin;
      const ax = oc.approach.x, az = oc.approach.z;
      spots[1] = {
        x: ax, y: fieldSample(world, ax, az) + 1.65, z: az,
        yaw: oc.approach.yaw, pitch: oc.approach.pitch, fly: false, dive: 0
      };
      oc._playerXZ = () => [camX, camZ];
    }
    // Sea cave approach: stand in the wash looking into the lit mouth (Places / Shift spot).
    if (globalThis.__seaCave) {
      const sc = globalThis.__seaCave;
      const ax = sc.approach.x, az = sc.approach.z;
      spots[6] = {
        x: ax, y: Math.max(fieldSample(world, ax, az), waveY(world, ax, az, 0) - 0.1) + 1.35, z: az,
        yaw: sc.approach.yaw, pitch: sc.approach.pitch, fly: false, dive: 0.35
      };
    }
    // Read-only handle for the view check (tools: source/view-check.mjs).
    window.__scene = {
      sun: () => Array.from(SUN), scatter: scatter, world: world, shots: () => shots, SPACES: SPACES,
      woody: [palmIds, treeIds, canopyIds, broadIds], field: (x, z) => fieldSample(world, x, z),
      waveY: (x, z, t) => waveY(world, x, z, t), cabin: () => globalThis.__overlookCabin || null,
      cave: () => globalThis.__seaCave || null
    };
    let deepSea = null;
    function ensureDeepSea() {
      if (deepSea) return deepSea;
      if (!globalThis.__wwDeepSeaReady) {
        const el = document.getElementById('ww-deferred-deep-sea');
        if (el) (0, eval)(el.textContent);
      }
      if (typeof DeepSeaLife === 'function') deepSea = new DeepSeaLife(world, reef, q);
      return deepSea;
    }
    ensureDeepSea();
    // Dolphin species appends inside FishLife after deferred marine packs.
    const fishLife = new FishLife(world, reef, q, stackList);
    window.__fishLife = fishLife;
    reefBlocks = fishLife.blocks;
    walkBuild();
    const fishPack = packMeshes(fishMeshes());
    // The underwater place: beside a coral head that has a school over it.
    {
      // The one whose water is nearest two metres deep, so there is room to swim round it.
      let s = null, best = 9;
      for (const c of fishLife.schools) {
        if (c.sp !== 0) continue;
        const a = Math.atan2(lagoon.z - c.hz, lagoon.x - c.hx);
        // Inside the reef, where the water is quiet.
        const d = Math.abs(fieldSample(world, c.hx, c.hz) + 2) + (fieldSample(world, c.hx + Math.cos(a) * 3.2, c.hz + Math.sin(a) * 3.2) > -1.5 || c.hx > 180 ? 5 : 0);
        if (d < best) { best = d; s = c; }
      }
      if (s) {
        const a = Math.atan2(lagoon.z - s.hz, lagoon.x - s.hx);
        const ux = s.hx + Math.cos(a) * 3.2, uz = s.hz + Math.sin(a) * 3.2;
        const look = lookYP(s.hx - ux, 0.1, s.hz - uz);
        spots[5] = { x: ux, y: -1, z: uz, yaw: look[0], pitch: look[1], fly: false, dive: 1.35 };
      }
    }

    // Grass density is a continuous field: patch noise eases from bare sand into meadow,
    // and blade scale follows that same weight so the edge is short and sparse, not a wall.
    const grassList = [];
    const weedList = [];
    const grassDens = (x, z, h, sl) => {
      // Domain-warped patches — no circular noise rings or even sow density.
      const w = warpXZ(x, z, 9, 0.02);
      const patch = vnoise(w[0] * 0.022, w[1] * 0.022) * 0.5 + vnoise(w[0] * 0.055 + 3, w[1] * 0.055) * 0.35 + vnoise(w[0] * 0.13 + 7, w[1] * 0.13) * 0.15;
      const fine = vnoise(w[0] * 0.09 + 4, w[1] * 0.09);
      const under = forestMask(x, z, h, sl);
      const eco = ecoPrefs(x, z, h, sl);
      let shelter = 0;
      if (h > 0.5 && h < 8 && sl < 0.4) {
        shelter = windShelter(h, fieldSample(world, x - 0.94 * 16, z - 0.35 * 16), fieldSample(world, x - 0.94 * 36, z - 0.35 * 36));
      }
      let d = 0;
      if (h > 0.12 && h < 1.7 && sl < 0.34) {
        // Dune fringe follows height, so blades thin out onto open sand instead of a ring.
        d = Math.max(d, smooth01(0.3, 0.66, patch) * smooth01(0.34, 0.16, sl) * (0.4 + 0.6 * fine) * smooth01(0.1, 0.85, h));
      }
      if (h > 1.05 && h < 28 && sl < 0.55) {
        let meadow = smooth01(0.18, 0.52, patch) * smooth01(0.55, 0.32, sl);
        meadow *= 1 - under * 0.72;
        // Jungle floor: grass thins under canopy; moss/ferns own the shade.
        meadow *= 1 - eco.jungle * 0.35 * under;
        if (under > 0.55) meadow *= smooth01(0.25, 0.7, fine);
        // Real clearings: low cluster under trees stays sparse (not a ring).
        if (under > 0.5 && eco.cluster < 0.28) meadow *= 0.15 + eco.cluster;
        d = Math.max(d, meadow);
      }
      // The lee of a rise holds a thicker meadow. The open trades stay the dune fringe above.
      if (shelter > 0.2) d = Math.max(d, smooth01(0.16, 0.48, patch) * (0.25 + 0.75 * shelter) * (1 - under * 0.4));
      return Math.min(1, d);
    };
    for (let i = 0; i < q.grass * 14 && grassList.length / 4 < q.grass; i++) {
      const x = (rnd() - 0.5) * 460, z = (rnd() - 0.5) * 400;
      const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
      const dens = grassDens(x, z, h, sl);
      if (dens < 0.04) continue;
      // Rejection sampling by density — edges stay thin without a hard threshold.
      if (rnd() > dens * dens * 0.92 + dens * 0.08) continue;
      const fine = vnoise(x * 0.09 + 4, z * 0.09);
      const under = forestMask(x, z, h, sl);
      let sc = h < 1.6
        ? 0.04 + dens * h * (0.2 + fine * 0.1)
        : under > 0.4
          ? 0.14 + dens * (0.22 + rnd() * 0.2)
          : 0.22 + dens * (0.38 + fine * 0.32 + rnd() * 0.55);
      sc *= 0.7 + rnd() * 0.55;
      grassList.push(x, z, rnd() * 6.28, sc);
    }
    for (let i = 0; i < q.weed * 18 && weedList.length / 4 < q.weed; i++) {
      // Shelf kelp strips + denser lagoon/reef weed beds — always submerged, never dry beach.
      const roll = rnd();
      const shelf = roll < 0.42;
      const lagoon = !shelf && roll < 0.82;
      const x = shelf ? -180 + rnd() * 200 : lagoon ? 30 + rnd() * 190 : 140 + rnd() * 140;
      const z = shelf ? -20 + rnd() * 220 : lagoon ? (rnd() - 0.5) * 200 : (rnd() - 0.5) * 180;
      const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
      const patch = vnoise(x * 0.028, z * 0.028) * 0.55 + vnoise(x * 0.07 + 2.1, z * 0.07) * 0.45;
      // Stay underwater: skip dry foreshore / intertidal sand.
      if (h >= -0.55 || h <= -8.5 || sl > 0.55) continue;
      if (shelf && h > -1.2) continue;
      if (lagoon && (h < -3.2 || h > -0.65)) continue;
      const dens = smooth01(0.12, 0.48, patch) * (shelf ? 1.2 : lagoon ? 1.35 : 1.05);
      if (rnd() > dens) continue;
      const tall = shelf && h < -1.8
        ? 1.25 + rnd() * 0.85
        : lagoon
          ? 0.55 + dens * (0.85 + rnd() * 0.55)
          : 0.45 + dens * (0.75 + rnd() * 0.5);
      weedList.push(x, z, rnd() * 6.28, -tall);
      // Clump fill: denser reef/lagoon beds read as meadows, not singles.
      if (lagoon && rnd() < 0.55 && weedList.length / 4 < q.weed) {
        const a = rnd() * 6.28, d = 0.25 + rnd() * 0.85;
        const x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d;
        const h2 = fieldSample(world, x2, z2);
        if (h2 < -0.6 && h2 > -3.0 && fieldSlope(world, x2, z2) < 0.45) {
          weedList.push(x2, z2, rnd() * 6.28, -(tall * (0.55 + rnd() * 0.45)));
        }
      }
    }
    // Fill: each tuft gets two smaller neighbours sized from the same density field.
    {
      const gr = seeded(40507), sown = grassList.length;
      for (let i = 0; i < sown; i += 4) {
        const dens = grassDens(grassList[i], grassList[i + 1], fieldSample(world, grassList[i], grassList[i + 1]), fieldSlope(world, grassList[i], grassList[i + 1]));
        grassList[i + 3] *= 0.55 + dens * 0.4 + gr() * 0.28;
        for (let k = 0; k < 2; k++) {
          const a = gr() * 6.28, d = 0.15 + gr() * (0.65 + dens * 1.2), u = gr();
          const x = grassList[i] + Math.cos(a) * d, z = grassList[i + 1] + Math.sin(a) * d;
          const h = fieldSample(world, x, z), sl = fieldSlope(world, x, z);
          const d2 = grassDens(x, z, h, sl);
          if (d2 < 0.05 || h < 0.2 || h > 28 || sl > 0.55) continue;
          if (gr() > d2) continue;
          grassList.push(x, z, gr() * 6.28, grassList[i + 3] * (0.25 + 0.7 * u * u) * (0.5 + 0.5 * d2));
        }
      }
    }
    const grassInst = new Float32Array(grassList.length + weedList.length);
    grassInst.set(grassList, 0);
    grassInst.set(weedList, grassList.length);
    let grassCount = grassInst.length / 4;

    mark('planting');
    setStatus('Setting the water', 0.78);
    await new Promise((r) => setTimeout(r, 0));

    const infos = await Promise.all([mod, simMod, oceanMod].map((m) => m.getCompilationInfo()));
    const errs = [].concat(...infos.map((n) => n.messages)).filter((m) => m.type === 'error');
    if (errs.length) {
      fail(errs.map((e) => e.lineNum + ':' + e.linePos + '  ' + e.message).join('\n'));
      return;
    }
    mark('wgsl');
    const uf = new Float32Array(352);
    const ur = new Float32Array(352);
    const un = new Float32Array(352);
    const prevVP = new Float32Array(16);
    let havePrevVP = false;
    for (let i = 0; i < 8; i++) {
      const w = WAVES[i];
      const L = Math.hypot(w[0], w[1]) || 1;
      uf[88 + i * 4] = w[0] / L; uf[89 + i * 4] = w[1] / L; uf[90 + i * 4] = w[2]; uf[91 + i * 4] = w[3];
      uf[120 + i] = w[4];
    }
    ur.set(uf);

    const ubuf = device.createBuffer({ size: 1408, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const rbuf = device.createBuffer({ size: 1408, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const nbuf = device.createBuffer({ size: 1408, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const htex = device.createTexture({
      size: [q.hres, q.hres],
      format: 'rgba32float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture(
      { texture: htex },
      world.data,
      { bytesPerRow: q.hres * 16, rowsPerImage: q.hres },
      { width: q.hres, height: q.hres }
    );

    function upload(array, usage) {
      const size = Math.max(4, (array.byteLength + 3) & ~3);
      const b = device.createBuffer({ size: size, usage: usage, mappedAtCreation: true });
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
      b.unmap();
      return b;
    }
    const terrain = gridMesh(q.terrain, {
      x0: -q.textent, z0: -q.textent, size: q.textent * 2,
      fn: (x, z) => fieldSample(world, x, z)
    });
    // Open-ocean bed past the island mesh — same fsTerrain path, procedural heights.
    const abyssR0 = q.textent - 36;
    const abyssR1 = Math.max(q.textent + 900, 1600);
    // Dense skirt so multi-scale rock silhouette survives at distance (was 96×28 plate).
    // Phase 3: denser skirt (was 128×72, ~14.7 m radial) — tighter rocky silhouette LOD.
    const abyss = annulusMesh(160, 84, abyssR0, abyssR1, (x, z) => {
      const fld = fieldSample(world, x, z);
      // Blend like seaBedAt: inside SPAN prefer field, outside prefer procedural.
      const u = (x + q.span) / (q.span * 2);
      const v = (z + q.span) / (q.span * 2);
      const rim = Math.max(-u, u - 1, -v, v - 1);
      const fade = Math.max(0, Math.min(1, (rim + 0.04) / 0.14));
      const proc = seaBedProcCPU(x, z);
      return fld * (1 - fade) + proc * fade;
    });
    let landLo = 0, landHi = 0;
    for (let i = 1; i < terrain.pos.length; i += 3) { landLo = Math.min(landLo, terrain.pos[i]); landHi = Math.max(landHi, terrain.pos[i]); }
    const water = seaMesh(q.water);
    // Shore sheet covers surf + wash; denser than the ocean disk so hinge curl resolves.
    const shoreMesh = gridMesh(q.shore || 320, null);
    // Breaker ribbon: alongshore × cross-section — only live where breakerEvt fires.
    const brkRes = q.breaker || [96, 10];
    const breakerMesh = rectMesh(brkRes[0], brkRes[1], null);
    const packed = scatter.packed;
    const g = grassGeom();
    const grassVert = packInterleaved(g.pos, g.uv);
    const terrainVB = upload(terrain.pos, GPUBufferUsage.VERTEX);
    const terrainIB = upload(terrain.idx, GPUBufferUsage.INDEX);
    const abyssVB = upload(abyss.pos, GPUBufferUsage.VERTEX);
    const abyssIB = upload(abyss.idx, GPUBufferUsage.INDEX);
    const abyssIndexCount = abyss.idx.length;
    // ?stream=0 or ?no=stream keeps the single mesh and the full grass list.
    // WorldStream lives in a deferred chunk (critical gzip); eval during load like deep-sea.
    if (typeof WorldStream !== 'function') {
      const el = document.getElementById('ww-deferred-stream');
      if (el) (0, eval)(el.textContent);
    }
    const streamOn = qstr.get('stream') !== '0' && !NO.stream;
    const stream = typeof WorldStream === 'function' ? new WorldStream({ enabled: streamOn }) : {
      enabled: false, patchN: 0, prepMs: 0, uploads: 0, fail: 'stream deferred missing',
      patches: () => [], tick() {}, bindTerrain() {}, bindGrass() {}, grassKey: () => '', gatherGrass: () => 0, line: () => 'stream off', vegBias: () => 0
    };
    window.__stream = stream;
    stream.sharedVB = terrainVB;
    stream.bindTerrain(q.terrain, q.textent, terrain.pos);
    stream.bindGrass(grassInst);
    scatter.stream = stream;
    const grassDraw = new Float32Array(grassInst.length);
    let grassKey = '';
    if (stream.enabled) {
      try {
        const bootPrep = stream.prepMs, bootUp = stream.uploads;
        stream.prepMs = 48;
        stream.uploads = 100;
        stream.tick(camX, camZ, camY, 0.016, Math.sin(yaw), -Math.cos(yaw), null, device);
        stream.prepMs = bootPrep;
        stream.uploads = bootUp;
      } catch (err) {
        stream.enabled = false;
        stream.fail = (err && err.message) || String(err);
        console.warn('stream boot', err);
      }
    }
    const breakerVB = upload(breakerMesh.pos, GPUBufferUsage.VERTEX);
    const breakerIB = upload(breakerMesh.idx, GPUBufferUsage.INDEX);
    const waterVB = upload(water.pos, GPUBufferUsage.VERTEX);
    const waterIB = upload(water.idx, GPUBufferUsage.INDEX);
    const shoreVB = upload(shoreMesh.pos, GPUBufferUsage.VERTEX);
    const shoreIB = upload(shoreMesh.idx, GPUBufferUsage.INDEX);
    const meshVB = upload(packed.vert, GPUBufferUsage.VERTEX);
    const meshIB = upload(packed.idx, GPUBufferUsage.INDEX);
    // Main + mirror + near-shadow instance lists share one buffer. A plant between two levels
    // of detail is listed twice in the view and in the mirror, so five times at the very most.
    const instCap = Math.max(1, scatter.n) * 6;
    const instArr = new Float32Array(instCap * ISTRIDE);
    const instB = device.createBuffer({ size: instArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const compactInstB = device.createBuffer({ size: instArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const PLANT_DRAW_CAP = 512;
    const meshSpheres = plantMeshSpheres(packed, scatter.protos.flatMap((p) => p.lods));
    const compactDrawB = device.createBuffer({ size: PLANT_DRAW_CAP * 40, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const compactIndirectB = device.createBuffer({ size: PLANT_DRAW_CAP * 20, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const compactSlotB = device.createBuffer({ size: PLANT_DRAW_CAP * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const compactUB = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    let plantDrawN = 0;
    let plantCompactReady = false;
    const plantDrawRec = new ArrayBuffer(PLANT_DRAW_CAP * 40);
    const plantDrawU = new Uint32Array(plantDrawRec);
    const plantDrawS = new Int32Array(plantDrawRec);
    const plantDrawF = new Float32Array(plantDrawRec);
    const compactScratch = new ArrayBuffer(80);
    const compactScratchF = new Float32Array(compactScratch, 0, 16);
    const compactScratchU = new Uint32Array(compactScratch, 64, 4);
    const compactBG = (pipe) => {
      const layout = pipe.getBindGroupLayout(0);
      const entries = [
        { binding: 0, resource: { buffer: compactUB } },
        { binding: 2, resource: { buffer: compactDrawB } }
      ];
      // Auto layout only keeps bindings the entry point reads. Prefix calls seen(), so it reads instIn.
      const code = pipe === compactScatter ? [1, 3, 5] : pipe === compactIndirect ? [4] : [1, 5];
      if (code.includes(1)) entries.push({ binding: 1, resource: { buffer: instB } });
      if (code.includes(3)) entries.push({ binding: 3, resource: { buffer: compactInstB } });
      if (code.includes(4)) entries.push({ binding: 4, resource: { buffer: compactIndirectB } });
      if (code.includes(5)) entries.push({ binding: 5, resource: { buffer: compactSlotB } });
      return device.createBindGroup({ layout, entries });
    };
    const compactPrefixBG = compactBG(compactPrefix);
    const compactScatterBG = compactBG(compactScatter);
    const compactIndirectBG = compactBG(compactIndirect);
    function uploadPlantDraws(draws) {
      const nAll = (draws.length / 5) | 0;
      // A list past the cap falls back to ordinary draws so later plants are not dropped.
      const n = nAll > PLANT_DRAW_CAP ? 0 : nAll;
      plantDrawN = n;
      plantCompactReady = false;
      if (!n) return;
      const u = plantDrawU, s = plantDrawS, f = plantDrawF;
      for (let d = 0; d < n; d++) {
        const i = d * 10, m = meshSpheres.get(draws[d * 5]) || { cy: 4, r: 8, sway: 1 };
        u[i] = draws[d * 5 + 1];
        u[i + 1] = draws[d * 5];
        s[i + 2] = draws[d * 5 + 2];
        u[i + 3] = draws[d * 5 + 3];
        u[i + 4] = draws[d * 5 + 4];
        f[i + 7] = m.cy;
        f[i + 8] = m.r;
        f[i + 9] = m.sway;
      }
      device.queue.writeBuffer(compactDrawB, 0, plantDrawRec, 0, n * 40);
    }
    function encodePlantCompact(enc, vp, nInst) {
      if (!plantDrawN || !nInst) { plantCompactReady = false; return; }
      compactScratchF.set(vp.subarray(0, 16));
      compactScratchU[0] = nInst; compactScratchU[1] = plantDrawN; compactScratchU[2] = 0; compactScratchU[3] = 0;
      device.queue.writeBuffer(compactUB, 0, compactScratch);
      const pass = (pipe, bg, groups) => {
        const cp = enc.beginComputePass();
        cp.setPipeline(pipe); cp.setBindGroup(0, bg); cp.dispatchWorkgroups(groups);
        cp.end();
      };
      pass(compactPrefix, compactPrefixBG, 1);
      pass(compactScatter, compactScatterBG, Math.ceil(nInst / 64));
      pass(compactIndirect, compactIndirectBG, Math.ceil(plantDrawN / 64));
      plantCompactReady = true;
    }
    // Island-wide shadow: coarsest LOD, culled to a practical reach so tiny understory is skipped.
    // Own draw list — must not share the per-frame pool (that reused slot wiped casters → shadow glitches).
    const farArr = new Float32Array(Math.max(1, scatter.n) * ISTRIDE);
    const farDraws = [];
    scatter.collect(farArr, 0, null, beach.x, 8, beach.z, 560, 9, farDraws);
    const instFarB = upload(farArr, GPUBufferUsage.VERTEX);
    let mainDraws = [], reflDraws = [], nearDraws = [], shadowFor = null;
    let nearShadowKey = null;
    let nearShadowUnder = null;
    const shadowSun = [0, 0, 0];
    // Lock light matrices to the last shadow bake — drifting VP against frozen depth causes crawl.
    const lockedSHVP = new Float32Array(16);
    const lockedNEARVP = new Float32Array(16);
    const lockedNearC = [0, 0, 0];
    let haveLockedSH = false, haveLockedNear = false;
    const nearShadowScratch = [0, 0, 0, 0, 0, 0];
    // Waterline latch: hysteresis on local wave height so under/above does not flicker.
    let underLatch = false;
    let immersionSmooth = 0;
    // Sea-disk centre hysteresis — hard 4 m floor snap made rings jump when approaching.
    let seaOx = Math.floor(camX / 2) * 2, seaOz = Math.floor(camZ / 2) * 2;
    // AG idea: vegetation wind is GPU-side — only rebuild instance lists when the view cull changes.
    const cullKey = [1e9, 1e9, 1e9, 0, 0, 0, -1, -1, 0];
    let lastInstEnd = 0, cullReady = false, cullPackGen = 0;
    let frameDraws = 0, frameInst = 0, framePasses = 0;
    let cpuCullMs = 0, cpuFrameMs = 0, cpuSimMs = 0, cpuEncodeMs = 0;
    const submitList = [null];
    // Persistent encoder facade — avoid rebinding beginRenderPass every frame (GC).
    let encRaw = null;
    const encCounted = {
      beginRenderPass(desc) { framePasses++; return encRaw.beginRenderPass(desc); },
      beginComputePass(desc) { return encRaw.beginComputePass(desc); },
      copyTextureToBuffer(a, b, c) { return encRaw.copyTextureToBuffer(a, b, c); },
      copyBufferToBuffer(a, b, c, d, e) { return encRaw.copyBufferToBuffer(a, b, c, d, e); },
      copyTextureToTexture(a, b, c) { return encRaw.copyTextureToTexture(a, b, c); },
      resolveQuerySet(a, b, c, d, e) { return encRaw.resolveQuerySet(a, b, c, d, e); },
      finish() { return encRaw.finish(); }
    };
    function drawMeshes(pass, pipeline, bg, vb, ib, buf, draws) {
      if (!pipeline || !draws.length) return;
      pass.setPipeline(pipeline); pass.setBindGroup(0, bg);
      pass.setVertexBuffer(0, vb); pass.setVertexBuffer(1, buf); pass.setIndexBuffer(ib, 'uint16');
      for (let i = 0; i < draws.length; i += 5) {
        pass.drawIndexed(draws[i + 1], draws[i + 4], draws[i], draws[i + 2], draws[i + 3]);
        frameDraws++;
        frameInst += draws[i + 4];
      }
    }
    function drawPlantMeshes(pass, pipeline, bg, vb, ib, draws) {
      if (!plantCompactReady || !plantDrawN) { drawMeshes(pass, pipeline, bg, vb, ib, instB, draws); return; }
      pass.setPipeline(pipeline); pass.setBindGroup(0, bg);
      pass.setVertexBuffer(0, vb); pass.setVertexBuffer(1, compactInstB); pass.setIndexBuffer(ib, 'uint16');
      for (let d = 0; d < plantDrawN; d++) {
        pass.drawIndexedIndirect(compactIndirectB, d * 20);
        frameDraws++;
      }
    }
    const grassVB = upload(grassVert, GPUBufferUsage.VERTEX);
    const grassIB = upload(g.idx, GPUBufferUsage.INDEX);
    const grassInstB = upload(grassInst, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST);
    // Contact shadows only need tufts inside the near box. The colour pass still draws the meadow.
    const NEAR_GRASS_MAX = 6144;
    const nearGrassArr = new Float32Array(NEAR_GRASS_MAX * 4);
    const nearGrassB = device.createBuffer({ size: nearGrassArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const nearHits = [];
    // A lawn around the eye, grown from the same density field as the meadow. The stream sows
    // cells of ground once from their own seed and keeps them.
    const DC = 6, denseK = 1.3 + 3.2 * Math.min(1, q.grass / 9999);
    const denseArr = new Float32Array(14000 * 4);
    const denseB = device.createBuffer({ size: denseArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let denseCount = 0, lawnShadowVer = 0, nearShadowLawn = -1;
    function sowCell(ix, iz) {
      const r = seeded(ix * 7919 + iz * 104729 + 12345), out = [];
      for (let k = Math.round(DC * DC * denseK); k > 0; k--) {
        const x = (ix + r()) * DC, z = (iz + r()) * DC;
        const h = fieldSample(world, x, z), d = grassDens(x, z, h, fieldSlope(world, x, z));
        if (d < 0.05 || r() > d) continue;
        const u = r(), tall = vnoise(x * 0.05 + 9, z * 0.05 - 4);
        out.push(x, z, r() * 6.28 + 8, (h < 1.5 ? 0.05 + d * h * 0.22 : 0.18 + d * 0.36) * (0.4 + 1.1 * u * u) * (0.7 + 0.8 * tall));
      }
      return new Float32Array(out);
    }
    function growLawn(cx, cz) {
      const n = stream.lawn ? stream.lawn(cx, cz, sowCell, denseArr, DC) : -1;
      if (n < 0) return;
      denseCount = n;
      lawnShadowVer++;
      if (n) device.queue.writeBuffer(denseB, 0, denseArr.subarray(0, n * 4));
    }
    let nearGrassCount = 0, nearGrassKey = '';
    const fishVB = upload(fishPack.vert, GPUBufferUsage.VERTEX);
    const fishIB = upload(fishPack.idx, GPUBufferUsage.INDEX);
    const bugLife = new BugLife(world, blooms, perch);
    // Habitat perch catalog (crown offsets + blooms) — wildlife-owned geometry, not shaders.
    const habitatPerches = typeof buildHabitatPerches === 'function'
      ? buildHabitatPerches(treeSites, blooms, mulberry32(0xA81B17A7))
      : [];
    const birdLife = new BirdLife(world, q, beach, treeSites, blooms, habitatPerches);
    birdLife.bugLife = bugLife;
    birdLife.treeWind = treeWind;
    birdLife.fishLife = fishLife;
    const birdPack = packMeshes(birdMeshes());
    const birdVB = upload(birdPack.vert, GPUBufferUsage.VERTEX);
    const birdIB = upload(birdPack.idx, GPUBufferUsage.INDEX);
    const birdArr = new Float32Array(Math.max(1, birdLife.n) * ISTRIDE);
    const birdInstB = device.createBuffer({ size: birdArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let birdDraws = [];
    const landLife = new LandLife(world, q);
    const landPack = packMeshes(landMeshes());
    const landVB = upload(landPack.vert, GPUBufferUsage.VERTEX);
    const landIB = upload(landPack.idx, GPUBufferUsage.INDEX);
    const landArr = new Float32Array(Math.max(1, landLife.n) * ISTRIDE);
    const landInstB = device.createBuffer({ size: landArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let landDraws = [];
    const bugPack = packMeshes(bugMeshes());
    const bugVB = upload(bugPack.vert, GPUBufferUsage.VERTEX), bugIB = upload(bugPack.idx, GPUBufferUsage.INDEX);
    const bugArr = new Float32Array(bugLife.agents.length * BUG_STRIDE);
    const bugInstB = device.createBuffer({ size: bugArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let bugDraws = [], bugCam = null, sunView = 0, sunTurn = 0;
    const bugDrawsEmpty = [];
    const fishArr = new Float32Array(Math.max(1, fishLife.n) * ISTRIDE);
    const fishInstB = device.createBuffer({ size: fishArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let fishDraws = [];
    const uwVegVB = uwVegScatter.n ? upload(uwVegScatter.packed.vert, GPUBufferUsage.VERTEX) : null;
    const uwVegIB = uwVegScatter.n ? upload(uwVegScatter.packed.idx, GPUBufferUsage.INDEX) : null;
    const uwVegCap = Math.max(1, uwVegScatter.n) * 2;
    const uwVegArr = new Float32Array(uwVegCap * ISTRIDE);
    const uwVegInstB = device.createBuffer({ size: uwVegArr.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    let uwVegDraws = [];
    const uwVegKey = [1e9, 1e9, 1e9, 0, 0, -1];
    let uwVegReady = false;
    const uwDebugMap = { caustics: 1, godrays: 2, absorb: 3, seabed: 4 };
    let uwDebugMode = uwDebugMap[qstr.get('udebug')] || 0;
    window.__setUwDebug = (m) => { uwDebugMode = typeof m === 'number' ? m : (uwDebugMap[m] || 0); return uwDebugMode; };

    mark('buffers');
    setStatus('Setting the light', 0.9);
    const samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    const reflMipSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    const shadowSamp = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    const shadowView = targetOf(device, 2048, 2048, shadowFmt).createView();
    // A second, tight shadow map around the eye. The island map has 33 cm texels,
    // which cannot hold the shadow of a leaflet. This one has 2.5 cm texels.
    // Near map only needs leaflet-scale shadows around the eye; beyond that the island map is enough.
    // Lite: half near-shadow resolution (softer leaflet contacts; island cascade stays 2048).
    const NEAR_R = 20, NEAR_RES = qName === 'lite' ? 1024 : 2048;
    const nearView = targetOf(device, NEAR_RES, NEAR_RES, shadowFmt).createView();
    const nearPass = passOf(undefined, null, nearView);
    const NEARVP = new Float32Array(16);
    const bgUBN = groupOf(device, ubLayout, [nbuf]);
    const nearRows = [0, 0];
    const sky = createSky(device, { dim: q.sky, format: sceneFmt, layouts: skyLayouts });
    // Anisotropic sky (WebGPU samplerParameters). Grazing panorama stays sharp; no mip blur.
    const skySamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4, addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });
    const starBuf = astroStarBuffer(device);
    const noiseView = sky.noise.createView();
    let skyFor = null, skyPace = 1, cloudOwn = false, cloudOwnBake = false;
    const ocean = createSpectralOcean(device, oceanMod, oceanLayout, oceanPipes);
    sky.bindAerial(ocean.arrTex);
    const coastFluid = await createCoastFluid(device, world, ocean.arrView);
    let coastEnabled = false;
    const encodeCoast = (enc, t, dt, on) => {
      coastEnabled = on;
      coastFluid.encode(enc, t, dt, {
        amp: wp.amp * env.sea, heading: wp.dir, wind: env.wind, speed: wp.spd, frequency: wp.frq,
        pace: costPace
      }, on);
    };
    window.__coastFluidStats = coastFluid.stats;
    mark('ocean');
    const qFluidParam = (qstr.get('fluid') || '').toLowerCase();
    // Default load MUST show live FLIP/SSFR crashing. Stale localStorage "off"/"low"
    // was leaving the live build on Surf Off / mesh-only wash — ignore it on boot.
    // Lite still boots Surf Low for weak GPUs. Only ?fluid=off|low|med|high overrides.
    // Panel clicks still persist ww-fluid for the session button state after load.
    const fluidDefault = qName === 'lite' ? 'low' : (qName === 'low' ? 'med' : 'high');
    const initFluidQ = FLUID_PRESETS[qFluidParam] ? qFluidParam : fluidDefault;
    const qFDebugRaw = (qstr.get('fdebug') || '').toLowerCase();
    const qFDebug = qFDebugRaw === 'depth' ? 1 : (qFDebugRaw === 'pos' ? 2 : (qFDebugRaw === 'cov' ? 3 : 0));
    const shoreSim = await createShore(
      device, world,
      shore || { x: -150, z: 6, fx: -1, fz: 0 },
      ocean.arrView,
      shoreObstacles,
      { msaa: MS, swapFormat: sceneFmt, geoLayout, fluidQuality: initFluidQ, fdebug: qFDebug, coastFluid }
    );
    window.__dumpFluid = () => shoreSim.dumpParticles([camX, camY, camZ]);
    window.__setFluidDebug = (m) => { shoreSim.setDebug(m); };
    mark('shore');
    await pipesReady;
    mark('pipelines');
    // Boot set only. A pipeline compiled on first use is not part of this wait.
    PERF.pipeN = PERF.pipeMs ? Object.keys(PERF.pipeMs).length : 0;
    PERF.pipeBoot = PERF.pipeMs ? { ...PERF.pipeMs } : null;
    PERF.pipeBootMax = PERF.pipeMax || null;
    const shadowPass = passOf(undefined, null, shadowView);
    let sceneTex = null, sceneDepth = null, swapDepth = null, reflTex = null, reflDepth = null, airTex = null, cloudTex = null, histTex = null, bgAir = null, bgBolt = null, bgCloud = null, bgBlit = null;
    let postTex = null, postDepth = null, postView = null, postDepthView = null, bgPresent = null;
    let sceneMS = null, reflMS = null, gAlbedo = null, gNrm = null, gAlbedoMS = null, gNrmMS = null, fsrTex = null, fsrDepth = null, bgDefLit = null;
    let gVel = null, gVelMS = null;
    // Deferred lighting samples sky and depth. Those cannot be the attachments of the same pass.
    let litSkyTex = null, litDepthTex = null;
    let hizTex = null, hizMips = 1, bgHizDepth = null, hizDownViews = [], hizDownBGs = [];
    let fsrView = null, fsrDepthView = null, bgBlitScene = null, bgBlitFsr = null;
    let reflMips = 1, reflMipViews = [], reflDownBGs = [], reflView0 = null;
    let readTex = null, readDepth = null, readBuf = null, readBpr = 0;
    let bgGeoSet = [null, null], bgGeoFluid = [null, null], bgGeoR, bgUB, bgUBR, bgWater, bgFluid;
    let viewW = 2, viewH = 2;
    const hview = htex.createView();
    const bgGround = groupOf(device, groundLayout, [ubuf, hview]), bgGroundN = groupOf(device, groundLayout, [nbuf, hview]);
    const ripViews = [0, 1].map(() => targetOf(device, 256, 256, 'rgba16float').createView());
    const simBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const simU = new Float32Array(12);
    const simBG = ripViews.map((v) => groupOf(device, simLayout, [v, simBuf]));
    let ripIndex = 0;
    const simPass = passOf(null, [0, 0, 0, 0]);
    {
      const enc0 = device.createCommandEncoder();
      for (let i = 0; i < 2; i++) {
        simPass.colorAttachments[0].view = ripViews[i];
        enc0.beginRenderPass(simPass).end();
      }
      device.queue.submit([enc0.finish()]);
    }

    const scenePass = passOf(null, [0.45, 0.55, 0.62, 1], null);
    const gbufPass = {
      colorAttachments: [
        { view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
        { view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0.5, 0.5, 0, 0] },
        { view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }
      ],
      depthStencilAttachment: { view: null, depthClearValue: 1, depthLoadOp: 'load', depthStoreOp: 'store' }
    };
    const litPass = passOf(null, [0, 0, 0, 1], null);
    litPass.colorAttachments[0].loadOp = 'load';
    litPass.depthStencilAttachment = { view: null, depthClearValue: 1, depthLoadOp: 'load', depthStoreOp: 'store' };
    const reflPass = passOf(null, [0, 0, 0, 0], null);
    const swapPass = passOf(null, [0.55, 0.65, 0.72, 1], null);
    const presentPass = passOf(null, [0, 0, 0, 1], null);
    const fsrPass = passOf(null, [0, 0, 0, 1], null);
    let swapDepthView = null, readViews = null;
    const airPass = passOf(null, [0, 0, 0, 1]);
    const boltPass = passOf(null);
    const cloudPass = passOf(null, [0, 0, 0, 1]);
    function destroyTex(t) { if (t) t.destroy(); }
    // The share of the preset's resolution being drawn. It follows the frame rate (frameBody).
    // wwScaleStep sheds a pass before pixels; never both in one window. Captures / ?dyn=0 off.
    // Persist the last settle so a reload does not start at full load and drop under 30.
    const DYN = !READ && !qstr.has('shot') && qstr.get('dyn') !== '0';
    const scaleCtl = wwScaleCreate();
    let dynScale = 1;
    let costPace = 0;
    // Open each tier already shedding so the first seconds do not tank under 30.
    // floor locks the minimum shed for weak tiers; High/Med can restore to 0 when healthy.
    if (qName === 'lite') {
      scaleCtl.pace = 2;
      scaleCtl.floor = 2;
      scaleCtl.scale = Math.min(scaleCtl.scale, 0.82);
      dynScale = scaleCtl.scale;
      costPace = scaleCtl.pace;
    } else if (qName === 'low') {
      scaleCtl.pace = 1;
      scaleCtl.floor = 1;
      scaleCtl.scale = Math.min(scaleCtl.scale, 0.92);
      dynScale = scaleCtl.scale;
      costPace = 1;
    } else if (qName === 'med') {
      scaleCtl.pace = 1;
      scaleCtl.floor = 0;
      costPace = 1;
    } else if (qName === 'high') {
      // High keeps GTAO, contact shadows, reflections, grass shadows, and full plant reach.
      // Boot at full preset resolution so the canvas is not CSS-upscaled soft.
      scaleCtl.pace = 0;
      scaleCtl.floor = 0;
      dynScale = 1;
      costPace = 0;
    }
    if (DYN) {
      try {
        const raw = sessionStorage.getItem('ww-dyn30');
        if (raw) {
          const o = JSON.parse(raw);
          if (o && typeof o.s === 'number' && o.s >= 0.40 && o.s <= 1) {
            // Keep the preset picture size. A stored pixel cut would lower resolution.
            // High also ignores a stored pace shed, which would drop GTAO and plant reach.
            if (qName !== 'high') {
              scaleCtl.pace = Math.max(0, Math.min(3, o.p | 0));
              scaleCtl.floor = Math.max(0, Math.min(scaleCtl.pace, o.f | 0));
              costPace = scaleCtl.pace;
            }
          }
        }
      } catch (e) {}
    }
    // Resolution stays at the preset. A later scaler cut must not shrink the scene or the canvas.
    // High boots at full preset pixels. Pace sheds stay live.
    scaleCtl.scale = dynScale;
    scaleCtl.ceil = dynScale;
    if (qName === 'high') {
      scaleCtl.scale = 1;
      scaleCtl.ceil = 1;
      dynScale = 1;
    }
    if (shoreSim.setEfficiency) shoreSim.setEfficiency(costPace);
    // Fresh colour targets must be drawn before a skipped frame is allowed to keep them.
    let paceFresh = 0;
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
      let w = Math.max(2, Math.floor(innerWidth * dpr * q.scale));
      let h = Math.max(2, Math.floor(innerHeight * dpr * q.scale));
      // Every tier honors maxPx. High's budget is 8.3M pixels, so a laptop retina
      // window stays at native device pixels until a dyn cut.
      if (w * h > q.maxPx) {
        const k = Math.sqrt(q.maxPx / (w * h));
        w = Math.max(2, (w * k) | 0); h = Math.max(2, (h * k) | 0);
      }
      // High keeps the canvas at preset pixels. dynScale shrinks the scene only.
      const displayW = w, displayH = h;
      w = Math.max(2, (w * dynScale) | 0); h = Math.max(2, (h * dynScale) | 0);
      const nativeW = FSR_SHRINK ? displayW : w;
      const nativeH = FSR_SHRINK ? displayH : h;
      // FSR 1 renders the scene smaller, then EASU+RCAS to native canvas pixels.
      // High stays at canvas pixels unless ?fsr=1. ?fsr=0 keeps every tier native.
      if (FSR_SHRINK) {
        w = Math.max(2, Math.floor(w * 0.77));
        h = Math.max(2, Math.floor(h * 0.77));
      }
      canvas.width = nativeW; canvas.height = nativeH;
      // Preferred format + opaque swapchain (WWDC25 / WebGPU canvas contract).
      context.configure({
        device: device,
        format: format,
        alphaMode: 'opaque',
        colorSpace: 'srgb',
        usage: GPUTextureUsage.RENDER_ATTACHMENT
      });
      destroyTex(sceneTex); destroyTex(sceneDepth); destroyTex(swapDepth); destroyTex(reflTex); destroyTex(reflDepth); destroyTex(airTex); destroyTex(cloudTex); destroyTex(histTex);
      destroyTex(postTex); destroyTex(postDepth);
      destroyTex(sceneMS); destroyTex(reflMS); destroyTex(gAlbedo); destroyTex(gNrm); destroyTex(gAlbedoMS); destroyTex(gNrmMS); destroyTex(fsrTex); destroyTex(fsrDepth); destroyTex(hizTex);
      destroyTex(gVel); destroyTex(gVelMS);
      destroyTex(litSkyTex); destroyTex(litDepthTex);
      sceneTex = targetOf(device, w, h, sceneFmt, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC);
      postTex = targetOf(device, w, h, sceneFmt, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT);
      postDepth = targetOf(device, w, h, 'depth24plus', 0);
      postView = postTex.createView();
      postDepthView = postDepth.createView();
      // Full-res history while TAA or temporal denoise stay on. ?taa=0&tdenoise=0 uses a 1×1 stub.
      if (TAA_ON || TDENOISE_ON) {
        histTex = device.createTexture({
          size: [w, h], format: sceneFmt,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
        });
      } else {
        histTex = device.createTexture({
          size: [1, 1], format: sceneFmt,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC
        });
      }
      if (DEFERRED_ON) {
        gAlbedo = targetOf(device, w, h, sceneFmt);
        gNrm = targetOf(device, w, h, sceneFmt);
        gAlbedoMS = MS > 1 ? targetOf(device, w, h, sceneFmt, 0, MS) : null;
        gNrmMS = MS > 1 ? targetOf(device, w, h, sceneFmt, 0, MS) : null;
        gVel = targetOf(device, w, h, sceneFmt);
        gVelMS = MS > 1 ? targetOf(device, w, h, sceneFmt, 0, MS) : null;
        // Read-only copies. The lighting pass writes the scene and a depth target of its own.
        litSkyTex = device.createTexture({
          size: [w, h], format: sceneFmt,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
        });
        litDepthTex = device.createTexture({
          size: [w, h], format: 'depth32float', sampleCount: MS,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST
        });
      } else {
        litSkyTex = null;
        litDepthTex = null;
        gVel = targetOf(device, w, h, sceneFmt);
        gVelMS = null;
      }
      fsrView = null;
      fsrDepthView = null;
      if (FSR_SHRINK) {
        fsrTex = targetOf(device, w, h, format, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT);
        fsrDepth = targetOf(device, w, h, 'depth24plus', 0);
        fsrView = fsrTex.createView();
        fsrDepthView = fsrDepth.createView();
      }
      // The depth keeps every sample, since the passes after the scene read it. The colour's
      // samples are averaged into sceneTex as the pass ends and are not kept.
      sceneDepth = targetOf(device, w, h, 'depth32float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC, MS);
      swapDepth = targetOf(device, nativeW, nativeH, 'depth24plus', 0);
      const rw = Math.max(2, w >> 1), rh = Math.max(2, h >> 1);
      reflMips = Math.max(1, Math.min(5, 1 + Math.floor(Math.log2(Math.max(rw, rh)))));
      reflTex = device.createTexture({
        size: [rw, rh], format: sceneFmt, mipLevelCount: reflMips,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
      });
      reflMipViews = [];
      reflDownBGs = [];
      for (let mip = 0; mip < reflMips; mip++) {
        reflMipViews.push(reflTex.createView({ baseMipLevel: mip, mipLevelCount: 1 }));
      }
      for (let mip = 1; mip < reflMips; mip++) {
        reflDownBGs[mip] = groupOf(device, hizSrcLayout, [null, reflMipViews[mip - 1]]);
      }
      reflView0 = reflMipViews[0];
      reflDepth = targetOf(device, rw, rh, 'depth32float', 0, MS);
      sceneMS = MS > 1 ? targetOf(device, w, h, sceneFmt, 0, MS) : null;
      reflMS = MS > 1 ? targetOf(device, rw, rh, sceneFmt, 0, MS) : null;
      airTex = targetOf(device, rw, rh, sceneFmt);
      cloudTex = targetOf(device, rw, rh, sceneFmt);
      hizMips = HIZ_ON ? (1 + Math.floor(Math.log2(Math.max(w, h)))) : 1;
      hizTex = device.createTexture({
        size: HIZ_ON ? [w, h] : [1, 1],
        format: 'rgba16float',
        mipLevelCount: hizMips,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
      });
      hizDownViews = [];
      hizDownBGs = [];
      for (let mip = 0; mip < hizMips; mip++) {
        hizDownViews.push(hizTex.createView({ baseMipLevel: mip, mipLevelCount: 1 }));
      }
      viewW = w; viewH = h;
      if (OFFSCREEN) {
        if (readTex) readTex.destroy();
        if (readDepth) readDepth.destroy();
        if (readBuf) readBuf.destroy();
        readBpr = (Math.ceil((nativeW * 4) / 256) * 256);
        readTex = targetOf(device, nativeW, nativeH, format, GPUTextureUsage.COPY_SRC);
        readDepth = targetOf(device, nativeW, nativeH, 'depth24plus', 0);
        readBuf = device.createBuffer({ size: readBpr * nativeH, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        readViews = [readTex.createView(), readDepth.createView()];
      }
      const sv = sceneTex.createView(), sd = sceneDepth.createView(), rv = reflTex.createView(), av = airTex.createView(), cv = cloudTex.createView(), hv = histTex.createView();
      // Mirror resolve writes mip 0. Water samples the full chain.
      // Views are made here, once per size, not once per frame.
      airPass.colorAttachments[0].view = av;
      boltPass.colorAttachments[0].view = sv;
      bgBolt = groupOf(device, boltLayout, [null, sd, null, null, null, null, null, null, sky.noise.createView(), sky.samp, sky.wx]);
      cloudPass.colorAttachments[0].view = cv;
      bgCloud = groupOf(device, cloudLayout, [sd, null, null, null, null, null, null, noiseView, sky.nSamp, sky.wx, null, null, null, null, null, null, sky.trans], 1);
      for (const [pass, view, ms] of [[scenePass, sv, sceneMS], [reflPass, reflView0, reflMS]]) {
        const c = pass.colorAttachments[0];
        c.view = ms ? ms.createView() : view;
        c.resolveTarget = ms ? view : undefined;
        c.storeOp = ms ? 'discard' : 'store';
      }
      scenePass.depthStencilAttachment.view = sd;
      reflPass.depthStencilAttachment.view = reflDepth.createView();
      // MSAA discards the multisampled colour after resolve. Deferred lighting loads that
      // colour again, so keep the samples until the lighting pass resolves them.
      if (DEFERRED_ON && sceneMS) scenePass.colorAttachments[0].storeOp = 'store';
      if (DEFERRED_ON && gAlbedo && gNrm) {
        gbufPass.colorAttachments[0].view = (gAlbedoMS || gAlbedo).createView();
        gbufPass.colorAttachments[0].resolveTarget = gAlbedoMS ? gAlbedo.createView() : undefined;
        gbufPass.colorAttachments[0].storeOp = gAlbedoMS ? 'discard' : 'store';
        gbufPass.colorAttachments[1].view = (gNrmMS || gNrm).createView();
        gbufPass.colorAttachments[1].resolveTarget = gNrmMS ? gNrm.createView() : undefined;
        gbufPass.colorAttachments[1].storeOp = gNrmMS ? 'discard' : 'store';
        gbufPass.colorAttachments[2].view = (gVelMS || gVel).createView();
        gbufPass.colorAttachments[2].resolveTarget = gVelMS ? gVel.createView() : undefined;
        gbufPass.colorAttachments[2].storeOp = gVelMS ? 'discard' : 'store';
        gbufPass.depthStencilAttachment.view = sd;
        gbufPass.depthStencilAttachment.depthLoadOp = 'load';
        const litC = litPass.colorAttachments[0];
        litC.view = (sceneMS || sceneTex).createView();
        litC.resolveTarget = sceneMS ? sv : undefined;
        litC.storeOp = sceneMS ? 'discard' : 'store';
        litC.loadOp = 'load';
        litPass.depthStencilAttachment.view = litDepthTex.createView();
      }
      swapDepthView = swapDepth.createView();
      bgAir = groupOf(device, airLayout, [sd, null, null, null, null, null, null, null, null, null, null, null, cv], 1);
      const geoGroup = (buf, rip) => groupOf(device, geoLayout,
        [buf, hview, rip, shadowView, shadowSamp, shoreSim.ubuf, shoreSim.stateView, shoreSim.wetView, sky.view, skySamp, nearView, sky.shade, starBuf, ocean.arrView,
          coastFluid.state, coastFluid.topo, coastFluid.uniforms]);
      bgGeoSet = [geoGroup(ubuf, ripViews[0]), geoGroup(ubuf, ripViews[1])];
      const fluidGeoGroup = (buf) => groupOf(device, fluidGeoLayout,
        [buf, hview, null, shadowView, shadowSamp, shoreSim.ubuf, shoreSim.stateView, shoreSim.wetView, sky.view, skySamp, nearView, sky.shade, starBuf, ocean.arrView,
          coastFluid.state, coastFluid.topo, coastFluid.uniforms]);
      bgGeoFluid = [fluidGeoGroup(ubuf), fluidGeoGroup(ubuf)];
      bgGeoR = geoGroup(rbuf, ripViews[0]);
      bgUB = groupOf(device, ubLayout, [ubuf]);
      bgUBR = groupOf(device, ubLayout, [rbuf]);
      bgHizDepth = groupOf(device, hizDepthLayout, [sd]);
      shoreSim.resize(viewW, viewH, sd);
      lastWaterViews = { sv, sd, rv, av };
      refreshWaterBinds(hv);
      bgBlitScene = bgBlit;
      bgBlitFsr = null;
      if (FSR_SHRINK && fsrView && histTex) {
        // FSR reads the low-res frame. Keep this group so the upsample does not rebuild binds.
        bgBlitFsr = groupOf(device, blitLayout, [fsrView, sd, null, samp, null, null, null, av, hv, null, null, null, null, null, null, null, gVel ? gVel.createView() : null]);
      }
      if (HIZ_ON && hizDownViews.length) {
        for (let mip = 1; mip < hizDownViews.length; mip++) {
          hizDownBGs[mip] = groupOf(device, hizSrcLayout, [null, hizDownViews[mip - 1]]);
        }
      }
      paceFresh = 2;
    }
    let lastWaterViews = null;
    // Rebuild water/blit binds whenever SSFR views may have changed (resize / setQuality).
    function refreshWaterBinds(histView) {
      if (!lastWaterViews) return;
      const { sv, sd, rv, av } = lastWaterViews;
      const hizView = hizTex ? hizTex.createView() : null;
      bgWater = groupOf(device, waterLayout, [
        sv, sd, rv, reflMipSamp, null, null, null, av,
        null, null, null, null, null, hizView
      ]);
      bgFluid = groupOf(device, fluidLayout, [
        sv, sd, rv, reflMipSamp, null, shoreSim.zView, shoreSim.attrView, av,
        null, null, null, null, null, hizView, shoreSim.thickView
      ]);
      const hv = histView || (histTex ? histTex.createView() : null);
      if (hv) bgBlit = groupOf(device, blitLayout, [sv, sd, null, samp, null, null, null, av, hv, null, null, null, null, null, null, null, gVel ? gVel.createView() : null]);
      if (postView && sd) bgPresent = groupOf(device, blitLayout, [postView, sd, null, samp, null, null, null, av, hv, null, null, null, null, null, null, null, gVel ? gVel.createView() : null]);
      bgBlitScene = bgBlit;
      if (FSR_SHRINK && fsrView && hv) {
        bgBlitFsr = groupOf(device, blitLayout, [fsrView, sd, null, samp, null, null, null, av, hv, null, null, null, null, null, null, null, gVel ? gVel.createView() : null]);
      }
      if (DEFERRED_ON && gAlbedo && gNrm && litSkyTex) {
        // Binding 0 is the sky copy, not the colour attachment. Depth stays the readable scene depth.
        // The lighting pass attaches litDepthTex so that sample is legal.
        bgDefLit = groupOf(device, defLitLayout, [
          litSkyTex.createView(), sd, null, null, gNrm.createView(),
          null, null, null, null, null, null, null, null, null, null,
          gAlbedo.createView()
        ]);
      }
    }
    function applyShoreEfficiency(pace) {
      if (!shoreSim.setEfficiency) return false;
      return shoreSim.setEfficiency(pace);
    }
    // Pixel resizes destroy scene/SSFR targets. Queue after GPU finishes last submit,
    // and not during the first seconds of boot/Enter (black ~3s glitch).
    let pendingDynScale = null, resizeWait = false;
    function queueDynResize(nextScale) {
      if (!(nextScale > 0) || nextScale === dynScale) return;
      pendingDynScale = nextScale;
      if (resizeWait) return;
      resizeWait = true;
      const run = () => {
        resizeWait = false;
        if (pendingDynScale == null || pendingDynScale === dynScale) { pendingDynScale = null; return; }
        dynScale = pendingDynScale;
        pendingDynScale = null;
        try { resize(); } catch (e) { console.error(e); }
      };
      const done = device.queue.onSubmittedWorkDone();
      if (done && typeof done.then === 'function') done.then(run).catch(run);
      else run();
    }
    function applyFluidQuality(level) {
      if (!FLUID_PRESETS[level]) return shoreSim.getStats();
      shoreSim.setQuality(level);
      refreshWaterBinds();
      try { localStorage.setItem('ww-fluid', level); } catch (e) {}
      document.querySelectorAll('[data-fluid]').forEach((b) => b.classList.toggle('on', b.dataset.fluid === level));
      const st = shoreSim.getStats();
      window.__fluidStats = { ...st, oceanCascades: 3, oceanGrid: `${OCEAN_N}x${OCEAN_N}`, gpuMs: +gpuMs.toFixed(2) };
      return st;
    }
    window.setFluidQuality = applyFluidQuality;
    document.querySelectorAll('[data-fluid]').forEach((b) => {
      b.classList.toggle('on', b.dataset.fluid === initFluidQ);
      b.addEventListener('click', () => applyFluidQuality(b.dataset.fluid));
    });
    resize();
    applyShoreEfficiency(costPace);
    window.__fluidStats = { ...shoreSim.getStats(), oceanCascades: 3, oceanGrid: `${OCEAN_N}x${OCEAN_N}`, gpuMs: 0 };
    addEventListener('resize', resize);

    let terrainList = null;
    function drawTerrain(pass) {
      if (NO.terrain) return;
      // Null list is the full island mesh: a cell that is not on the GPU yet cannot hole the ground.
      if (!terrainList) {
        pass.setVertexBuffer(0, terrainVB);
        pass.setIndexBuffer(terrainIB, 'uint32');
        pass.drawIndexed(terrain.idx.length);
        frameDraws++;
        return;
      }
      let vb = null, ib = null;
      for (let i = 0; i < stream.patchN; i++) {
        const p = terrainList[i];
        if (p.vb !== vb) { pass.setVertexBuffer(0, p.vb); vb = p.vb; }
        if (p.ib !== ib) { pass.setIndexBuffer(p.ib, 'uint32'); ib = p.ib; }
        pass.drawIndexed(p.count);
        frameDraws++;
      }
    }
    function drawWorld(pass, ub, geo, birds, draws, underWater) {
      // The mirrored view holds the land and what grows on it and nothing else. The sky the
      // water reflects is worked out where it is used, for the tilt of each wave; a mirrored
      // picture of it, pushed about and blurred, laid pale columns over the swell.
      if (birds && !NO.sky) { pass.setPipeline(pipes.sky); pass.setBindGroup(0, geo); pass.draw(3); }
      pass.setPipeline(pipes.terrain); pass.setBindGroup(0, geo);
      drawTerrain(pass);
      // Infinite open-ocean bed past the island mesh (underwater only — avoids above-water skirt).
      if (underWater && abyssVB && pipes.terrain) {
        pass.setVertexBuffer(0, abyssVB);
        pass.setIndexBuffer(abyssIB, 'uint32');
        pass.drawIndexed(abyssIndexCount);
        frameDraws++;
      }
      if (!NO.mesh) {
        if (draws === mainDraws) drawPlantMeshes(pass, pipes.mesh, geo, meshVB, meshIB, draws);
        else drawMeshes(pass, pipes.mesh, geo, meshVB, meshIB, instB, draws);
      }
      if (birds && birdDraws.length) {
        drawMeshes(pass, needPipe('bird'), geo, birdVB, birdIB, birdInstB, birdDraws);
      }
      if (birds && landDraws.length) {
        drawMeshes(pass, needPipe('land'), geo, landVB, landIB, landInstB, landDraws);
      }
      if (birds && fishDraws.length) drawMeshes(pass, needPipe('fish'), geo, fishVB, fishIB, fishInstB, fishDraws);
      if (birds && (grassCount || denseCount) && pipes.grass && !NO.grass) {
        pass.setPipeline(pipes.grass); pass.setBindGroup(0, geo);
        pass.setVertexBuffer(0, grassVB);
        pass.setIndexBuffer(grassIB, 'uint16');
        if (grassCount) { pass.setVertexBuffer(1, grassInstB); pass.drawIndexed(g.idx.length, grassCount); }
        if (denseCount) { pass.setVertexBuffer(1, denseB); pass.drawIndexed(g.idx.length, denseCount); }
      }
      if (birds && uwVegVB && uwVegDraws.length && !NO.mesh) {
        drawMeshes(pass, needPipe('uwVeg'), geo, uwVegVB, uwVegIB, uwVegInstB, uwVegDraws);
      }
    }

    const fov = 60 * Math.PI / 180;
    const near = 0.08, far = 36000;
    let time = parseFloat(qstr.get('t') || '2.5') || 0;
    envLight(0);
    env.wx0 = Math.cos(env.ang); env.wz0 = Math.sin(env.ang);
    envSky(time, 0);
    // Captures hold the hour and the weather still unless asked to let them run.
    if (qstr.has('shot') || qstr.has('studio')) { env.run = env.auto = qstr.has('flow'); }
    if (qstr.has('tod')) {
      let h = parseFloat(qstr.get('tod')) || ENV_H0;
      env.astroDay = h >= 24 ? 1 : 0;
      if (h >= 24) h -= 24;
      env.hour = h;
    } else if (!qstr.has('shot')) { env.hour = ENV_OPEN; env.run = false; }
    if (qstr.has('wx')) { envSet(qstr.get('wx'), true); env.auto = false; }
    if (qstr.get('moon') === 'art') env.realMoon = false;
    if (qstr.has('space')) {
      const raw = parseInt(qstr.get('space'), 10);
      const si = raw - 1;
      if (SPACES[si]) applySpace(si, { snap: qstr.has('shot') || qstr.has('read'), quiet: true });
    }
    let last = performance.now();
    // Dyn scale lives next to resize(); this loop measures windows and sheds load to hold ≥30.
    let dynHold = dynScale < 1 || costPace > 0 ? 1.5 : 2, dynT = 0, dynN = 0, dynSlow = 0;
    let dynSampleMs = scaleCtl.sampleMs || 1000;
    document.addEventListener('visibilitychange', () => { dynHold = 1; dynT = 0; dynN = 0; dynSlow = 0; });
    const ft = new Float32Array(40);
    let ftI = 0, ftN = 0, frames = 0, ready = false;
    // Once-per-frame env-sim capture: audio / drops share the same snapshot as live hooks.
    let envFrameSnap = null;
    let showHint = 0;
    // 0 draws every pass. Above that, each shed pass keeps its own frames so they are not
    // stacked into one stall: clouds on even frames, the mirror on odd, the air march on even.
    function passLive(kind) {
      if (paceFresh > 0 || frames < 2 || READ || qstr.has('shot')) return true;
      if (typeof WW_BENCH !== 'undefined' && WW_BENCH.active()) return true;
      if (bolt.now > 0.004 && (kind === 'cloud' || kind === 'air')) return true;
      if (costPace <= 0) return true;
      if (kind === 'cloud') return (frames & 1) === 0;
      // Earlier pass cadence for M1: mirror odd-frames from pace ≥1; air from ≥2.
      if (kind === 'refl') return costPace < 1 || (frames & 1) === 1;
      if (kind === 'air') return costPace < 2 || (frames & 1) === 0;
      return true;
    }
    let fishCam = null, birdNear = 0;
    let stridePh = 0, presentYaw = yaw, hopWas = 0, landKick = 0;
    function camFeelExact() {
      // shot=/read/perf/bench and scripted wildlife/sun framings stay pose-exact.
      return reduceMotion || qstr.has('shot') || qstr.has('read') || qstr.has('perf')
        || (typeof WW_BENCH !== 'undefined' && WW_BENCH.active())
        || fishCam || (bugCam && bugCam.a) || sunView || mode !== 2 || orbit || trip;
    }
    // View eye follow for play only. Logical camX/Y/Z stay authoritative for collision.
    function stepCamFeel(dt) {
      if (!camFeel.ready || camFeelExact()) {
        snapCamFeel();
        return;
      }
      camFeel.x = wwApproach(camFeel.x, camX, WW_MOVE_SMOOTH, dt);
      camFeel.y = wwApproach(camFeel.y, camY, WW_MOVE_SMOOTH, dt);
      camFeel.z = wwApproach(camFeel.z, camZ, WW_MOVE_SMOOTH, dt);
    }
    // Body camera for play only. Captures, the benchmark, and scripted framings stay exact.
    function stepPresent(dt) {
      const quiet = camFeelExact();
      document.body.classList.toggle('present', !!(trip && mode === 2 && !qstr.has('shot') && !qstr.has('read')));
      if (quiet) {
        present.y = present.pitch = present.roll = 0;
        presentYaw = yaw; hopWas = hop; landKick = 0;
        return;
      }
      let dyaw = yaw - presentYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      presentYaw = yaw;
      const rate = dyaw / Math.max(dt, 1e-3);
      const speed = Math.hypot(velX, velZ);
      const sprint = !!(K.ShiftLeft || K.ShiftRight);
      const flying = fly || !!trip;
      let targetY = 0, targetP = 0, targetR = 0;
      if (flying) {
        landKick = 0;
        targetR = Math.max(-0.085, Math.min(0.085, rate * 0.075));
      } else {
        const bed = fieldSample(world, camX, camZ);
        const sea = waveY(world, camX, camZ, time);
        const swimming = bed < sea - 0.25;
        const amp = dive > 0.8 ? 0.004 : swimming ? 0.014 : (sprint ? 0.04 : 0.026);
        if (speed > 0.35) {
          stridePh += dt * (swimming ? 1.05 : sprint ? 2.15 : 1.65) * Math.PI * 2;
          const bob = Math.sin(stridePh);
          targetY = bob * bob * amp;
          targetP = -Math.abs(bob) * amp * 0.22;
        }
        // Idle: no breathing sway. Continuous sin(time) read as camera wobble.
        const lateral = velX * Math.cos(yaw) + velZ * Math.sin(yaw);
        targetR = Math.max(-0.028, Math.min(0.028, lateral * 0.0035 + rate * 0.012));
        if (hopWas > 0.08 && hop <= 0) landKick = 0.016;
        landKick *= Math.exp(-dt * 9);
        targetP += landKick;
      }
      hopWas = hop;
      // Softer body sway so stride bob rides under the creamier look/move lerp.
      const k = 1 - Math.exp(-dt * (speed > 0.35 || flying ? 9 : 5));
      present.y += (targetY - present.y) * k;
      present.pitch += (targetP - present.pitch) * k;
      present.roll += (targetR - present.roll) * k;
    }

    const nearC = [0, 0, 0];
    const nearCand = [0, 0, 0];
    function fillCam(arr, eyeX, eyeY, eyeZ, cyaw, cpitch, clipBelow, underFlag) {
      cameraVectors(cyaw, cpitch, fwd, right, up);
      // Shadows and streaming stay on this basis. Presentation is the picture only.
      const lfx = fwd[0], lfy = fwd[1], lfz = fwd[2];
      const lrx = right[0], lry = right[1], lrz = right[2];
      const lux = up[0], luy = up[1], luz = up[2];
      const eyeYv = eyeY + present.y;
      if (present.y || present.pitch || present.roll) {
        cameraVectors(cyaw, cpitch + present.pitch, fwd, right, up);
        rollBasis(fwd, right, up, present.roll);
      }
      viewFrom([eyeX, eyeYv, eyeZ], right, up, fwd, V);
      perspective(P, fov, viewW / viewH, near, far);
      jitterProjection(P, viewW, viewH, frames);
      matmul(P, V, VP);
      invert(VP, INV);
      arr.set(VP, 0); arr.set(INV, 16);
      arr[48] = eyeX; arr[49] = eyeYv; arr[50] = eyeZ; arr[51] = time;
      arr[55] = underFlag;
      arr[60] = 0.73; arr[61] = 0.79; arr[62] = 0.84; arr[63] = Math.tan(fov * 0.5);
      arr[64] = right[0]; arr[65] = right[1]; arr[66] = right[2]; arr[67] = viewW / viewH;
      arr[68] = up[0]; arr[69] = up[1]; arr[70] = up[2]; arr[71] = clipBelow;
      arr[72] = fwd[0]; arr[73] = fwd[1]; arr[74] = fwd[2]; arr[75] = qstr.has('noshadow') ? 0 : q.shadow;
      arr[79] = q.clouds;
      arr[84] = viewW; arr[85] = viewH; arr[86] = q.refl && !qstr.has('norefl') ? 1 : 0; arr[87] = 0;
      // Keep dominant swell shoreward; soft trade veer only (never reverse crash direction).
      arr[128] = wp.amp * env.sea; arr[129] = wp.spd; arr[130] = wp.frq;
      arr[131] = lerpAng(wp.dir, env.ang, 0.1);
      arr[132] = wp.rough; arr[133] = wp.refl; arr[134] = wp.refr; arr[135] = wp.alpha;
      arr[136] = wp.sun; arr[137] = wp.sky; arr[138] = wp.layers; arr[139] = wp.paused;
      arr[140] = wp.deep[0]; arr[141] = wp.deep[1]; arr[142] = wp.deep[2]; arr[143] = wp.depthK;
      arr[144] = wp.shal[0]; arr[145] = wp.shal[1]; arr[146] = wp.shal[2]; arr[147] = wp.rip;
      arr[148] = simOx; arr[149] = simOz; arr[150] = simDomain; arr[151] = wp.cx;
      arr[152] = wp.mood[0]; arr[153] = env.cover; arr[154] = env.haze; arr[155] = wp.mood[3];
      envWrite(arr, 188, wp.sunAng, wp.sun);
      // Sun-space matrix. The light sits up-sun of the island and looks back down its own rays.
      const lx = arr[52], ly = arr[53], lz = arr[54];
      const sfx = -lx, sfy = -ly, sfz = -lz;
      let srx = lz, sry = 0, srz = -lx;
      const srl = Math.hypot(srx, sry, srz) || 1;
      srx /= srl; sry /= srl; srz /= srl;
      const sux = sry * sfz - srz * sfy;
      const suy = srz * sfx - srx * sfz;
      const suz = srx * sfy - sry * sfx;
      // Island cascade: texel-snap the light origin so the map does not crawl as the sun drifts.
      const farHalf = 340, farTex = farHalf * 2 / 2048;
      let eyeLx = lx * 280, eyeLy = ly * 280, eyeLz = lz * 280;
      const fpa = eyeLx * srx + eyeLy * sry + eyeLz * srz;
      const fpb = eyeLx * sux + eyeLy * suy + eyeLz * suz;
      const fda = Math.round(fpa / farTex) * farTex - fpa;
      const fdb = Math.round(fpb / farTex) * farTex - fpb;
      eyeLx += srx * fda + sux * fdb;
      eyeLy += sry * fda + suy * fdb;
      eyeLz += srz * fda + suz * fdb;
      viewFrom([eyeLx, eyeLy, eyeLz], [srx, sry, srz], [sux, suy, suz], [sfx, sfy, sfz], V);
      ortho(P, -farHalf, farHalf, -260, 300, 6, 620);
      matmul(P, V, SHVP);
      // Sample with the locked bake VP (updated only when the island map is redrawn).
      if (haveLockedSH) arr.set(lockedSHVP, 156);
      else { lockedSHVP.set(SHVP); haveLockedSH = true; arr.set(lockedSHVP, 156); }
      // The near box sits ahead of the logical eye and moves in whole texels, so a step
      // or a breath does not crawl the shadow map.
      const hx = lfx, hz = lfz, hl = Math.hypot(hx, hz) || 1;
      let ncx = eyeX + hx / hl * NEAR_R * 0.55, ncy = Math.max(eyeY - 1.5, 0), ncz = eyeZ + hz / hl * NEAR_R * 0.55;
      const tex = NEAR_R * 2 / NEAR_RES;
      const pa = ncx * srx + ncy * sry + ncz * srz, pb = ncx * sux + ncy * suy + ncz * suz;
      const da = Math.round(pa / tex) * tex - pa, db = Math.round(pb / tex) * tex - pb;
      ncx += srx * da + sux * db; ncy += sry * da + suy * db; ncz += srz * da + suz * db;
      nearCand[0] = ncx; nearCand[1] = ncy; nearCand[2] = ncz;
      // Only the rows of the land that can stand in the box are drawn into it: its footprint,
      // carried along the light from the deepest sea floor to the highest ground.
      const ly1 = Math.max(ly, 0.05), lift = NEAR_R * Math.abs(suy), wide = NEAR_R * (Math.abs(srz) + Math.abs(suz));
      const ta = Math.max(-120, (landLo - ncy - lift) / ly1) * lz, tb = Math.min(120, (landHi - ncy + lift) / ly1) * lz;
      const rowOf = (z) => Math.max(0, Math.min(q.terrain - 1, (z + q.textent) / (q.textent * 2) * (q.terrain - 1)));
      const row0 = Math.floor(rowOf(ncz + Math.min(ta, tb) - wide)), row1 = Math.ceil(rowOf(ncz + Math.max(ta, tb) + wide));
      nearRows[0] = row0 * (q.terrain - 1) * 6; nearRows[1] = Math.max(0, row1 - row0) * (q.terrain - 1) * 6;
      viewFrom([ncx + lx * 120, ncy + ly * 120, ncz + lz * 120], [srx, sry, srz], [sux, suy, suz], [sfx, sfy, sfz], V);
      ortho(P, -NEAR_R, NEAR_R, -NEAR_R, NEAR_R, 1, 240);
      matmul(P, V, NEARVP);
      // Sampling/cull use the locked bake; candidates are adopted only when the near map redraws.
      if (!haveLockedNear) {
        lockedNEARVP.set(NEARVP);
        lockedNearC[0] = ncx; lockedNearC[1] = ncy; lockedNearC[2] = ncz;
        haveLockedNear = true;
      }
      arr.set(lockedNEARVP, 172);
      nearC[0] = lockedNearC[0]; nearC[1] = lockedNearC[1]; nearC[2] = lockedNearC[2];
      const over = wp.mood[1];
      arr[60] = 0.73 * (1 - over * 0.4) + over * 0.52;
      arr[61] = 0.79 * (1 - over * 0.35) + over * 0.54;
      arr[62] = 0.84 * (1 - over * 0.22) + over * 0.58;
      fwd[0] = lfx; fwd[1] = lfy; fwd[2] = lfz;
      right[0] = lrx; right[1] = lry; right[2] = lrz;
      up[0] = lux; up[1] = luy; up[2] = luz;
    }

    let frameStop = false, rafId = 0, lossHandled = false;
    function scheduleFrame() {
      if (!frameStop) rafId = requestAnimationFrame(frame);
    }
    function onDeviceLost(info) {
      const reason = (info && info.reason) || 'unknown';
      const message = (info && info.message) || '';
      // Spec "destroyed" means device.destroy(). Chrome also labels some GPU-process
      // deaths that way ("Device was destroyed.") — those must recover. Only the
      // reliability gate's intentional destroy stays down (wgsl-gate message).
      const intentional = reason === 'destroyed' && /intentional/i.test(message);
      window.__gpuLost = { reason, message, at: Date.now(), recover: !intentional };
      window.__gpuerr = 'lost ' + message;
      console.error('LOST', reason, message);
      // A dead device cannot take another submit. Stop either way; only an unexpected loss reloads.
      frameStop = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (intentional || lossHandled) return;
      lossHandled = true;
      // Enter must not leave a silent black canvas over a dead device.
      try {
        document.body.classList.remove('playing', 'studio', 'locked', 'cinema');
      } catch (e) {}
      let n = 1;
      try {
        n = (parseInt(sessionStorage.getItem('wwgln') || '0', 10) || 0) + 1;
        sessionStorage.setItem('wwgln', String(n));
      } catch (e) {}
      if (n > 2) {
        goEl.hidden = true;
        return fail('Graphics device lost. Reload to try again.');
      }
      try {
        sessionStorage.removeItem('ww-boot');
        // Soften surf before reload — heavy FLIP/SSFR is a common OOM path on loss.
        const curF = (localStorage.getItem('ww-fluid') || '').toLowerCase();
        const drop = { high: 'med', med: 'low', low: 'off' };
        if (drop[curF]) localStorage.setItem('ww-fluid', drop[curF]);
        else if (!curF) localStorage.setItem('ww-fluid', qName === 'lite' ? 'off' : 'low');
        sessionStorage.setItem('wwgl', JSON.stringify({
          reason, message, at: Date.now(), attempts: n,
          cam: [camX, camY, camZ, yaw, pitch], mode, fly: !!fly
        }));
      } catch (e) {}
      setStatus('Restoring graphics…', 0.15);
      const u = new URL(location.href);
      u.searchParams.delete('gpuloss');
      location.replace(u.href);
    }
    device.lost.then(onDeviceLost);
    window.__onDeviceLost = onDeviceLost;
    // Tufts (dense lawn + meadow) that can cast into the near box, closest to the eye first.
    function packNearGrass() {
      const cx = nearCand[0], cz = nearCand[2];
      const key = (cx | 0) + ',' + (cz | 0) + '|' + (camX >> 2) + ',' + (camZ >> 2) + '|' + grassCount + '|' + denseCount + '|' + lawnShadowVer + '|' + (stream.enabled ? grassKey : '');
      if (key === nearGrassKey) return;
      nearGrassKey = key;
      const src = (stream.enabled && grassKey) ? grassDraw : grassInst;
      const rad = NEAR_R * 1.25, r2 = rad * rad;
      nearHits.length = 0;
      for (let i = 0; i < denseCount; i++) {
        const o = i * 4, x = denseArr[o], z = denseArr[o + 1];
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz <= r2) {
          const ex = x - camX, ez = z - camZ;
          nearHits.push(ex * ex + ez * ez, i);
        }
      }
      for (let i = 0; i < grassCount; i++) {
        const o = i * 4, x = src[o], z = src[o + 1];
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz <= r2) {
          const ex = x - camX, ez = z - camZ;
          nearHits.push(ex * ex + ez * ez, denseCount + i);
        }
      }
      let n = nearHits.length >> 1;
      const copyAt = (slot, packedIndex) => {
        const fromDense = packedIndex < denseCount;
        const arr = fromDense ? denseArr : src;
        const s = (fromDense ? packedIndex : packedIndex - denseCount) * 4, d = slot * 4;
        nearGrassArr[d] = arr[s]; nearGrassArr[d + 1] = arr[s + 1]; nearGrassArr[d + 2] = arr[s + 2]; nearGrassArr[d + 3] = arr[s + 3];
      };
      if (n > NEAR_GRASS_MAX) {
        const order = new Uint32Array(n);
        for (let i = 0; i < n; i++) order[i] = i;
        order.sort((a, b) => nearHits[a * 2] - nearHits[b * 2]);
        n = NEAR_GRASS_MAX;
        for (let i = 0; i < n; i++) copyAt(i, nearHits[order[i] * 2 + 1]);
      } else {
        for (let i = 0; i < n; i++) copyAt(i, nearHits[i * 2 + 1]);
      }
      nearGrassCount = n;
      if (n) device.queue.writeBuffer(nearGrassB, 0, nearGrassArr.subarray(0, n * 4));
    }
    function frame(now) {
      if (frameStop) return;
      const c0 = performance.now();
      try { frameBody(now); if (frames > 4) { PERF.cpuN = (PERF.cpuN || 0) + 1; PERF.cpuMs = (PERF.cpuMs || 0) + performance.now() - c0; } } catch (err) { window.__gpuerr = String(err && err.stack || err); console.error('FRAME', err); }
    }
    // Bench is deferred (critical gzip). Eval before install; B/G/?bench still work.
    function ensureBench() {
      if (typeof WW_BENCH !== 'undefined') return true;
      const el = document.getElementById('ww-deferred-bench');
      if (!el) return false;
      (0, eval)(el.textContent);
      return typeof WW_BENCH !== 'undefined';
    }
    // Bench path: forest → palms → coast → beach/ocean → aerial → clouds → underwater (AG fly idea).
    if (ensureBench()) {
      const keys = [];
      const pushKey = (s) => keys.push([s.x, s.y, s.z, s.yaw, s.pitch]);
      // Dense canopy inland of the beach.
      keys.push([standX + Math.cos(byaw) * 55, Math.max(fieldSample(world, standX + Math.cos(byaw) * 55, standZ + Math.sin(byaw) * 55), 0) + 2.2, standZ + Math.sin(byaw) * 55, byaw + Math.PI, -0.12]);
      pushKey(spots[0]);
      pushKey(spots[1]);
      pushKey(spots[4]);
      pushKey(spots[2]);
      pushKey(spots[3]);
      pushKey(spots[5]);
      WW_BENCH.setPath(keys, 55);
      WW_BENCH.install({
        show: (t) => { statsEl.hidden = false; statsEl.textContent = t; },
        resolution: () => ({ w: viewW, h: viewH, name: q.name }),
        draws: () => frameDraws,
        instances: () => frameInst,
        lockQuality: () => {},
        keys: (fn) => {
          addEventListener('keydown', (e) => {
            if (e.repeat || mode !== 2) return;
            if (fn(e.code)) e.preventDefault();
          });
        }
      });
      window.__bench = WW_BENCH;
      if (qstr.has('bench')) {
        goEl.addEventListener('click', () => {
          setTimeout(() => {
            if (!WW_BENCH.active()) WW_BENCH.onKey ? WW_BENCH.onKey('KeyB') : null;
            // Trigger via the installed key path.
            dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB' }));
          }, 500);
        }, { once: true });
      }
    }

    function frameBody(now) {
      if (paceFresh > 0) paceFresh--;
      // A capture steps the clock by a fixed amount, so two captures of one build are the same picture.
      const dt = READ ? 1 / 30 : Math.min(0.05, (now - last) / 1000);
      const rawDt = (now - last) / 1000;
      last = now;
      if (DYN && rawDt < 4 && !(typeof WW_BENCH !== 'undefined' && WW_BENCH.active())) {
        // Three consecutive >40 ms frames → force a shed now (do not wait out the window).
        if (rawDt > 0.040) dynSlow++; else dynSlow = 0;
        if (dynHold > 0) dynHold -= rawDt;
        else {
          const force = dynSlow >= 3;
          if (force || (dynT += rawDt, ++dynN, dynT * 1000 >= dynSampleMs)) {
            const fps = force ? Math.min(24, 1 / Math.max(rawDt, 1e-3)) : dynN / Math.max(dynT, 1e-3);
            dynT = 0; dynN = 0; dynSlow = 0;
            wwScaleStep(scaleCtl, fps, now);
            costPace = scaleCtl.pace;
            dynSampleMs = scaleCtl.sampleMs || 1000;
            // High keeps the full pass list. A pace shed would drop GTAO, reflections, and reach.
            if (qName === 'high' && (scaleCtl.pace !== 0 || costPace !== 0)) {
              scaleCtl.pace = 0;
              scaleCtl.floor = 0;
              costPace = 0;
              scaleCtl.reason = 'keep-fidelity';
            }
            applyShoreEfficiency(costPace);
            // Resolution stays at the preset. A pixel cut would lower the picture.
            if (scaleCtl.resize || scaleCtl.scale !== dynScale) {
              scaleCtl.scale = dynScale;
              scaleCtl.ceil = dynScale;
              scaleCtl.resize = 0;
              if (scaleCtl.reason !== 'keep-fidelity') scaleCtl.reason = 'keep-resolution';
            }
            PERF.scale = scaleCtl.reason;
            PERF.dyn = scaleCtl.scale;
            PERF.pace = scaleCtl.pace;
            // Remember a settle that is holding the floor so the next boot starts there.
            if (fps >= 30 && scaleCtl.reason !== 'pace-down' && scaleCtl.reason !== 'scale-down' && scaleCtl.reason !== 'skip') {
              try {
                sessionStorage.setItem('ww-dyn30', JSON.stringify({
                  s: scaleCtl.scale, p: scaleCtl.pace, c: scaleCtl.ceil, f: scaleCtl.floor
                }));
              } catch (e) {}
            }
          }
        }
      } else { dynT = 0; dynN = 0; dynSlow = 0; }
      if (mode === 2) { if (!wp.paused) time += dt * wp.sim; }
      else time += dt;
      frames++;
      if (frames === 1) {
        mark('frame1');
        // First swapchain present has content — lift the sky cover so the island is visible
        // under the load panel. Dyn SSFR destroy / early resize are gated separately.
        dismissBootCover();
      }
      if (!ready && frames > 1) {
        ready = true;
        mark('ready');
        if (qstr.has('perf')) console.log('PERF ' + JSON.stringify(PERF));
        window.__ready = 1;
        // Keep the GPU-loss attempt counter until frames===90 (early-frame death window).
        // Clearing it at ready let Chrome "Device was destroyed." loops reset forever.
        try { sessionStorage.removeItem('ww-boot'); } catch (e) {}
        dismissBootCover();
        goEl.hidden = false;
        statusEl.textContent = '';
        barEl.parentElement.hidden = true;
        if (qstr.get('gpuloss') === '1' && !window.__gpuRecovered) {
          onDeviceLost({ message: 'gpuloss' });
          return;
        }
      }
      if (frames === 90) {
        try { sessionStorage.removeItem('wwgln'); } catch (e) {}
      }
      // Wall-clock for FPS (READ freezes sim dt at 1/30 — that must not fake the meter).
      ft[ftI] = Math.min(0.25, Math.max(rawDt, 1e-4)); ftI = (ftI + 1) % ft.length; if (ftN < ft.length) ftN++;
      frameDraws = 0; frameInst = 0; framePasses = 0;
      cpuSimMs = 0; cpuEncodeMs = 0;
      const tFrame0 = performance.now();
      // Scripted fly / benchmark overrides the free camera (quality stays at the chosen preset).
      if (typeof WW_BENCH !== 'undefined' && WW_BENCH.active()) {
        const pose = WW_BENCH.tick(now);
        if (pose) {
          orbit = false; trip = null;
          camX = pose[0]; camY = pose[1]; camZ = pose[2];
          yaw = pose[3]; pitch = pose[4];
          mode = 2;
          setFlyMode(camY > fieldSample(world, camX, camZ) + 4);
          dive = camY < 0 ? 1.2 : 0;
        }
      }

      {
        // How squarely the camera faces the sun, for the exposure meter.
        const s = env.sun || [0, 1, 0], ca = Math.cos(wp.sunAng), sa = Math.sin(wp.sunAng), cp = Math.cos(pitch);
        env.face = Math.sin(yaw) * cp * (s[0] * ca - s[2] * sa) + Math.sin(pitch) * s[1] - Math.cos(yaw) * cp * (s[0] * sa + s[2] * ca);
        // A capture has no time for the eye to adapt.
        if (READ && frames < 14) env.expoSmooth = null;
      }
      envStep(dt, time, wp.mood[1], wp.mood[2], wp.dir, wp.amp);
      envFrameSnap = envSimCapture(envFrameSnap);
      if (qstr.has('bolt')) {
        // A held flash for a capture: 1 is a stroke to the sea ahead, 2 one inside the cloud.
        const far = +qstr.get('far') || 2400, g = qstr.get('bolt') !== '2';
        bolt.pos = [camX + Math.sin(yaw) * far, g ? 900 : 2600, camZ - Math.cos(yaw) * far]; bolt.show = g ? 1 : 0; bolt.seed = 31.7; bolt.now = 0.85;
      } else if (!READ && !qstr.has('shot')) {
        const heard = boltStep(dt, camX, camZ, Math.sin(yaw), -Math.cos(yaw));
        if (heard && audio && audio.thunder && mode > 0) audio.thunder(heard);
      }

      if (mode === 0 && !qstr.has('shot')) {
        const a = reduceMotion ? 0.9 : time * 0.045;
        camX = Math.sin(a) * 230 + 24;
        camZ = Math.cos(a) * 190 - 10;
        camY = 42 + (reduceMotion ? 0 : Math.sin(a * 0.8) * 7);
        const lp = lookYP(8 - camX, 4 - camY, -6 - camZ);
        yaw = lp[0]; pitch = lp[1];
      } else if (mode === 1 && introFrom) {
        introT += dt / 2.3;
        const t = introT < 1 ? introT * introT * (3 - 2 * introT) : 1;
        camX = introFrom.x + (introTo.x - introFrom.x) * t;
        camY = introFrom.y + (introTo.y - introFrom.y) * t;
        camZ = introFrom.z + (introTo.z - introFrom.z) * t;
        let dyaw = introTo.yaw - introFrom.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        yaw = introFrom.yaw + dyaw * t;
        pitch = introFrom.pitch + (introTo.pitch - introFrom.pitch) * t;
        if (Math.abs(lookX) + Math.abs(lookY) > 12) introT = 1;
        if (introT >= 1) { mode = 2; setFlyMode(false); dive = 0; showModeHint(false); }
      } else if (mode === 2 && trip) {
        advanceTrip(dt);
      } else if (mode === 2 && orbit) {
        {
        if (K.KeyW || K.KeyS || K.KeyA || K.KeyD) {
          // A move key takes the view over in first person where the camera is: on foot if
          // it is near the ground or the water, flying if it is up in the air.
          orbit = false;
          setFlyMode(camY > Math.max(fieldSample(world, camX, camZ), waveY(world, camX, camZ, time)) + 4);
          showModeHint(fly);
        }
        if (K.KeyE || K.Space) orbitDist = Math.max(4, orbitDist - 16 * dt);
        if (K.KeyQ) orbitDist = Math.min(160, orbitDist + 16 * dt);
        applyOrbitPose();
        const orr = Math.hypot(camX, camZ);
        if (orr > 980) { camX *= 980 / orr; camZ *= 980 / orr; }
        if (camY > FLY_TOP) camY = FLY_TOP;
        if (camY < 0.35) camY = 0.35;
        }
      } else if (mode === 2) {
        // Mouse pixels stay on the pointer-lock gain. A thumb adds radians of its own.
        // Deltas land on aim*; yaw/pitch ease toward them so a turn does not hard-snap.
        if (!camFeel.ready) snapCamFeel();
        const look = wwLookDelta(lookX, lookY, true);
        camFeel.aimYaw += look.yaw + lookYawAdd;
        camFeel.aimPitch = Math.max(-1.45, Math.min(1.45, camFeel.aimPitch + look.pitch + lookPitchAdd));
        if (reduceMotion) {
          yaw = camFeel.aimYaw;
          pitch = camFeel.aimPitch;
        } else {
          // Adaptive look rate + shared move eye: wish uses eased yaw/pitch so
          // stride turns with the picture, not ahead of it.
          const lookR = wwLookRate(yaw, camFeel.aimYaw, WW_LOOK_SMOOTH);
          const pitchR = wwLookRate(pitch, camFeel.aimPitch, WW_LOOK_SMOOTH);
          yaw = wwApproachAng(yaw, camFeel.aimYaw, lookR, dt);
          pitch = wwApproach(pitch, camFeel.aimPitch, pitchR, dt);
        }
        pitch = Math.max(-1.45, Math.min(1.45, pitch));
        const sprint = !!(K.ShiftLeft || K.ShiftRight || stickSprint);
        const rise = !!(K.Space || K.KeyE || touchDive < 0);
        const sink = !!(K.ControlLeft || K.ControlRight || K.KeyQ || touchDive > 0);
        const wish = wwWish(
          yaw, pitch,
          K.KeyW ? 1 : 0, K.KeyS ? 1 : 0, K.KeyA ? 1 : 0, K.KeyD ? 1 : 0,
          stickX, stickZ, fly, rise, sink,
        );
        const wishX = wish.x, wishY = wish.y, wishZ = wish.z;
        if (fly) {
          // W and the left thumb go along the line of sight. Space and Up rise. Q and Down sink.
          const altLift = 1 + Math.min(6.5, Math.max(0, camY - 80) / 180);
          const spm = (sprint ? 48 : 14) * altLift;
          velX = wwApproachToward(velX, wishX * spm, WW_FLY_ACCEL, WW_FLY_DECEL, dt);
          velY = wwApproachToward(velY, wishY * spm, WW_FLY_ACCEL, WW_FLY_DECEL, dt);
          velZ = wwApproachToward(velZ, wishZ * spm, WW_FLY_ACCEL, WW_FLY_DECEL, dt);
          camX += velX * dt; camY += velY * dt; camZ += velZ * dt;
          let floor = fieldSample(world, camX, camZ) + 0.4;
          const caveFly = globalThis.__seaCave;
          if (caveFly && caveFly.contains(camX, camZ)) {
            const cf = caveFly.floorAt(camX, camZ);
            const cc = caveFly.ceilAt(camX, camZ);
            if (cf != null) floor = Math.min(floor, cf + 0.35);
            if (cc != null && camY > cc - 0.4) { camY = cc - 0.4; if (velY > 0) velY = 0; }
          }
          if (camY < floor) { camY = floor; if (velY < 0) velY = 0; }
          // Basic trunk collision while flying through the canopy band (not open sky).
          if (camY < floor + 22) {
            const met = walkFree(camX, camZ, camY);
            if (met) {
              camX = walkOut[0]; camZ = walkOut[1];
              if (met > 1) { velX *= 0.35; velZ *= 0.35; }
            }
          }
        } else {
          const ground = fieldSample(world, camX, camZ);
          const wy = waveY(world, camX, camZ, time);
          const swimming = ground < wy - 0.25;
          const spm = swimming ? (dive > 0.7 ? (sprint ? 3.6 : 1.5) : (sprint ? 7.5 : 3.2)) : (sprint ? 8.4 : 4.2);
          const accel = swimming ? WW_SWIM_ACCEL : WW_WALK_ACCEL;
          const decel = swimming ? WW_SWIM_DECEL : WW_WALK_DECEL;
          velX = wwApproachToward(velX, wishX * spm, accel, decel, dt);
          velZ = wwApproachToward(velZ, wishZ * spm, accel, decel, dt);
          velY = 0;
          walkStep(dt, time);
        }
        const rr = Math.hypot(camX, camZ);
        if (rr > 980) { camX *= 980 / rr; camZ *= 980 / rr; }
        if (camY > FLY_TOP) camY = FLY_TOP;
        if (camY < -16) camY = -16;
      }
      // Nothing puts the eye under the land or the seabed: not an orbit swung over a hill, not
      // a flight between places. The highest ground within a stride counts, so the view does
      // not cut a cliff face open either. Walking keeps to the ground by its own rule.
      if (mode !== 2 || fly) {
        let g = fieldSample(world, camX, camZ);
        for (let k = 0; k < 4; k++) g = Math.max(g, fieldSample(world, camX + (k === 0 ? 0.9 : k === 1 ? -0.9 : 0), camZ + (k === 2 ? 0.9 : k === 3 ? -0.9 : 0)));
        if (camY < g + 0.45) { camY = g + 0.45; if (velY < 0) velY = 0; }
      }
      lookX = 0; lookY = 0; lookYawAdd = 0; lookPitchAdd = 0;

      // Fish only matter near/under the surface — skip sim when flying high over land.
      let waveHere = waveY(world, camX, camZ, time);
      let tSim = performance.now();
      if (camY < waveHere + 55) fishLife.update(dt, time, camX, camY, camZ);
      // Sea-cave mouth + interior: wash ripples + occasional mist (throttle under dyn pace).
      {
        const sc = globalThis.__seaCave;
        const caveNear = sc && Math.hypot(camX - sc.splash.x, camZ - sc.splash.z) < (costPace >= 2 ? 42 : 64);
        if (sc && fishLife.splashAt && caveNear) {
          const mouthWave = waveY(world, sc.splash.x, sc.splash.z, time);
          const pulse = 0.5 + 0.5 * Math.sin(time * 1.15 + mouthWave * 0.55);
          const splashMask = costPace >= 2 ? 5 : 2;
          if (pulse > 0.58 && (frames & splashMask) === 0) {
            const jx = (Math.sin(time * 2.7) * 0.5) * sc.splash.r * 0.55;
            const jz = (Math.cos(time * 2.1) * 0.5) * sc.splash.r * 0.55;
            fishLife.splashAt(sc.splash.x + jx, sc.splash.z + jz, 0.85 + pulse * 0.95, 2.35 + pulse * 0.85, 0);
            // Second mouth slap so the entrance wash never feels sparse.
            if ((frames & 1) === 0) {
              fishLife.splashAt(
                sc.splash.x - jx * 0.65,
                sc.splash.z + jz * 0.4,
                0.55 + pulse * 0.55,
                1.7 + pulse * 0.5,
                0,
              );
            }
            // Interior splash under the main oculus — water reads inside the chamber.
            if (sc.interiorSplash && costPace < 3) {
              const ix = sc.interiorSplash.x + Math.sin(time * 1.9) * 0.7;
              const iz = sc.interiorSplash.z + Math.cos(time * 1.6) * 0.7;
              fishLife.splashAt(ix, iz, 0.55 + pulse * 0.55, 1.65 + pulse * 0.55, 0);
            }
            // GPU mist crown at the lit mouth when swell peaks (breach drop band).
            if (pulse > 0.78 && costPace < 2 && fishLife.emitBreachSplash && (frames & 3) === 0) {
              fishLife.emitBreachSplash(sc.splash.x + jx * 0.4, sc.splash.z + jz * 0.4, 'reentry', 1.15, 0.48, 0.08);
            }
          }
        }
      }
      cpuSimMs += performance.now() - tSim;
      if (fishCam) {
        // A capture framing: stay beside one fish, or back from its school, and look at it.
        const s = fishCam.s, i = s.first + Math.min(fishCam.i, s.n - 1), wide = fishCam.d > 1.6;
        const tx = wide ? s.cx : fishLife.px[i], ty = wide ? s.cy : fishLife.py[i], tz = wide ? s.cz : fishLife.pz[i];
        if (fishCam.a == null) {
          // Beside the fish, on whichever side is open water.
          const B = fishLife.blocks, a0 = (wide ? s.face : fishLife.yaw[i]) + Math.PI * 0.5 + fishCam.turn;
          for (let k = 0; k < 8 && fishCam.a == null; k++) {
            const a = a0 + [0, 3.1416, 0.6, -0.6, 2.5, -2.5, 1.3, -1.3][k], x = tx + Math.cos(a) * fishCam.d, z = tz + Math.sin(a) * fishCam.d;
            let free = fieldSample(world, x, z) < ty - 0.1;
            for (let o = 0; o < B.length && free; o += 4) free = Math.hypot(x - B[o], ty - B[o + 1], z - B[o + 2]) > B[o + 3] + 0.25;
            if (free || k === 7) fishCam.a = a;
          }
        }
        camX = tx + Math.cos(fishCam.a) * fishCam.d; camZ = tz + Math.sin(fishCam.a) * fishCam.d;
        waveHere = waveY(world, camX, camZ, time);
        camY = Math.min(waveHere - 0.3, Math.max(ty + fishCam.d * 0.12 + fishCam.up, fieldSample(world, camX, camZ) + 0.12));
        const lp = lookYP(tx - camX, ty - camY, tz - camZ);
        yaw = lp[0]; pitch = lp[1] + fishCam.tilt;
      }

      // Insects are above-water only; skip when submerged (draws already empty underwater).
      tSim = performance.now();
      if (camY >= waveHere - 0.05) {
        bugLife.update(dt, time, camX, camY, camZ);
        birdLife.update(dt, time, camX, camY, camZ);
        landLife.update(dt, time, camX, camY, camZ);
      }
      cpuSimMs += performance.now() - tSim;
      if (bugCam && bugCam.a) {
        // A capture framing: close to one insect, from the side the sun is on, looking at it.
        const a = bugCam.a, S = bugLife.sites.bloom, on = BUGS[a.sp].site === 'bloom' && a.site >= 0;
        // Something at a blossom is looked at from in front of the blossom.
        const q0 = (on ? Math.atan2(S[a.site + 4], S[a.site + 3]) : Math.atan2(env.key[2], env.key[0]) + wp.sunAng) + bugCam.turn;
        camX = a.x + Math.cos(q0) * bugCam.d; camZ = a.z + Math.sin(q0) * bugCam.d; camY = a.y + bugCam.up + bugCam.d * (on ? 0.6 : 0.25);
        const lp = lookYP(a.x - camX, a.y - camY, a.z - camZ);
        yaw = lp[0]; pitch = lp[1] + bugCam.tilt;
        waveHere = waveY(world, camX, camZ, time);
      }
      if (sunView) {
        // A capture framing: face the light, pitched up by this much of its height.
        const az = Math.atan2(env.key[2], env.key[0]) + wp.sunAng + sunTurn, hl = Math.hypot(env.key[0], env.key[2]);
        const lp = lookYP(Math.cos(az) * hl, env.key[1] * sunView, Math.sin(az) * hl);
        yaw = lp[0]; pitch = lp[1];
      }
      // Enter under ~12 cm below the local surface; leave ~10 cm above — hysteresis kills flicker.
      // Require real inundation (bed below surface or diving) — dry shore must not latch UW.
      const waterGap = waveHere - camY;
      const groundHere = fieldSample(world, camX, camZ);
      const inundated = groundHere < waveHere - 0.2 || dive > 0.08;
      if (!underLatch && waterGap > 0.12 && inundated) underLatch = true;
      else if (underLatch && (waterGap < -0.1 || (!inundated && waterGap < 0.35))) underLatch = false;
      const under = underLatch ? 1 : 0;
      // Lazy-load deep-sea once the eye is in a deep basin (bed under −6 m).
      if (under && !deepSea && fieldSample(world, camX, camZ) < -6) ensureDeepSea();
      if (deepSea) deepSea.update(dt, time, camX, camY, camZ);
      // Continuous immersion for shaders (fog/fill/caustics) — no forced jump across 0.5.
      // Latch still gates discrete app paths (bugs, audio). Reflections fade with immersion.
      // Zero immersion on dry foreshore even if phantom waveY briefly exceeds the eye.
      // Wider optical band (~1 m) so above↔under crosses without a tone/geometry pop.
      let immersionRaw = inundated ? Math.min(1, Math.max(0, (waterGap + 0.38) / 1.05)) : 0;
      // Ease ends so the first/last centimetres do not pop tone.
      immersionRaw = immersionRaw * immersionRaw * (3 - 2 * immersionRaw);
      // Temporal smooth — waveY jitter at the waterline must not flash optics.
      // Place snaps (env.jump) land immersion with the pose instead of easing across frames.
      const immRate = 1 - Math.exp(-dt * (underLatch || immersionRaw > 0.55 ? 10 : 7));
      immersionSmooth += (immersionRaw - immersionSmooth) * (env.jump ? 1 : immRate);
      env.jump = 0;
      if (!inundated && immersionSmooth < 0.02) immersionSmooth = 0;
      const immersion = immersionSmooth;
      // Disk centred on the eye. The old square stopped at 6.4 km, so from altitude its
      // edge crossed the frame. Stay inside the 36 km far plane: a vertex past it, pulled
      // back by hand, clipped into a sheet that painted over the island.
      const eyeH = Math.max(camY, 0.4);
      const angPx = Math.tan(fov * 0.5) / Math.max(viewH, 64);
      const reach = Math.min(30000, Math.max(8000, eyeH / Math.max(angPx, 1e-5)));
      // Finer snap + deadband: only re-centre when the eye leaves ~2.7 m of the held origin.
      const snap = 2;
      if (Math.hypot(camX - seaOx, camZ - seaOz) > snap * 1.35) {
        seaOx = Math.floor(camX / snap) * snap;
        seaOz = Math.floor(camZ / snap) * snap;
      }
      // Same exponent seaMesh used, so the packed nearshore rings stay on the disk.
      const kSea = seaK(q.water);

      stepPresent(dt);
      stepCamFeel(dt);
      fillCam(uf, camFeel.x, camFeel.y, camFeel.z, yaw, pitch, 0, immersion);
      if (!havePrevVP) { prevVP.set(uf.subarray(0, 16)); havePrevVP = true; }
      uf.set(prevVP, 332);
      prevVP.set(uf.subarray(0, 16));
      uf[80] = seaOx; uf[81] = seaOz; uf[82] = reach; uf[83] = fieldDamp(world, camX, camZ);
      uf[87] = kSea;
      // Geometric grass fades before a cell stops submitting it. 0 keeps every tuft (?stream=0).
      // Float 87 is the sea-disk exponent, so the fade lives in the trailing grassFade field.
      const grassEnd = stream.enabled ? (640 + Math.max(0, camY - 4) * 4.2) : 0;
      uf[264] = grassEnd;
      if (stream.body) stream.body(uf, camX, camY, camZ, performance.now() * 0.001);
      // Breach splash slots sit after the body trail (float 300 = Frame.splash[0]).
      {
        const ev = fishLife && fishLife.splashEv;
        if (ev) uf.set(ev, 300);
        else uf.fill(0, 300, 332);
      }
      if (!NO.grass) growLawn(camX, camZ);
      // Skip planar-reflection pass only once fully submerged (Snell does not sample it).
      // Keep it alive through the waterline band so reflections do not hard-cut mid-cross.
      if (immersion > 0.88) uf[86] = 0;

      {
        // The sky is rebaked a strip a frame, which follows the clock and the drift of the
        // clouds. When the light or the weather is moving faster than that, or the camera is
        // climbing, more strips a frame, eased up and down so the blend never jumps.
        const key = wp.sunAng * 7 + env.hour * 2 + env.cover * 3 + env.haze + camY * 0.004;
        const want = skyFor === null ? 1 : 1 + Math.abs(key - skyFor) * 900;
        skyFor = key;
        skyPace = Math.max(1, Math.min(skyPace + 1, Math.max(want, skyPace - 0.25)));
        // Under dyn pace, don't burn extra sky strips chasing the clock — keep ≥1.
        if (costPace >= 3) skyPace = Math.min(skyPace, 1.05);
        else if (costPace >= 2) skyPace = Math.min(skyPace, 1.35);
        else if (costPace >= 1) skyPace = Math.min(skyPace, 1.8);
        // Volume always owns low cloud at any eye height. Underwater early-out is continuous
        // underK() in fsCloudVol — never flip cloudOwn / sky.reset() on dive (that flashed).
        cloudOwn = true;
        cloudOwnBake = true;
        // Hour / weather snaps mark the sky dirty so weather map + volume match at once.
        if (env.skyDirty) { env.skyDirty = false; sky.reset(); skyPace = Math.max(skyPace, costPace >= 2 ? 4 : 8); }
        // Float 265 is the tail after grassFade. Float 87 stays the sea-disk exponent.
        uf[265] = 1;
        uf[266] = uwDebugMode;
        uf[267] = costPace;
        sky.plan(uf, skyPace);
      }
      // dynPace for blit AO/contact sheds — set every frame (sky block may skip).
      uf[267] = costPace;
      uf[348] = POST_FLAGS;
      uf[349] = canvas.width;
      uf[350] = canvas.height;
      uf[351] = dt;
      // Reflected camera, for the water mirror — skipped entirely when reflections are off.
      if (uf[86] > 0.5) {
        cameraVectors(yaw, -(pitch + present.pitch), rfwd, rright, rup);
        rollBasis(rfwd, rright, rup, present.roll);
        const rex = camFeel.x, rey = -(camFeel.y + present.y), rez = camFeel.z;
        viewFrom([rex, rey, rez], rright, rup, rfwd, V);
        perspective(P, fov, viewW / viewH, near, far);
        matmul(P, V, RVP);
        uf.set(RVP, 32);
        ur.set(uf);
        invert(RVP, INV);
        ur.set(RVP, 0); ur.set(INV, 16);
        ur[48] = rex; ur[49] = rey; ur[50] = rez;
        ur[55] = 0; ur[71] = 1;
        ur[64] = rright[0]; ur[65] = rright[1]; ur[66] = rright[2];
        ur[68] = rup[0]; ur[69] = rup[1]; ur[70] = rup[2];
        ur[72] = rfwd[0]; ur[73] = rfwd[1]; ur[74] = rfwd[2];
        device.queue.writeBuffer(rbuf, 0, ur);
      }
      device.queue.writeBuffer(ubuf, 0, uf);

      // Rings, predictive cells, then GPU uploads. Ocean cascades and the sky bake
      // above are untouched — one sea, one atmosphere. A failure falls back to the full mesh.
      terrainList = null;
      try {
        stream.tick(camX, camZ, camY, dt, fwd[0], fwd[2], VP, device);
        terrainList = stream.patches();
        if (stream.enabled) {
          const gkey = stream.grassKey(camX, camZ, grassEnd);
          if (gkey !== grassKey) {
            const n = stream.gatherGrass(grassDraw, camX, camZ, grassEnd);
            if (n >= 0) {
              grassCount = n;
              if (n) device.queue.writeBuffer(grassInstB, 0, grassDraw.subarray(0, n * 4));
              grassKey = gkey;
            }
          }
        }
      } catch (err) {
        stream.enabled = false;
        terrainList = null;
        stream.fail = (err && err.message) || String(err);
        console.warn('stream', err);
      }

      // Keep the island skyline filled through the far shore. The old 340 m base,
      // then the pace-1 multiply, dropped crowns while the ridge was still close.
      // Large plants get an extra leash inside collect() so distant crowns do not pop.
      // Under dyn pace, shorten far draws before touching FLIP density (Metal bandwidth).
      const plantReachBase = Math.min(1100, 720 + eyeH * 8);
      const reachMul = costPace >= 3 ? 0.70 : costPace >= 2 ? 0.80 : costPace >= 1 ? 0.90 : 1;
      const reachFloor = qName === 'lite' ? 320 : 480;
      const plantReach = Math.max(reachFloor, plantReachBase * reachMul);
      // collect() measures 3D range. Add camera height so a fly or aerial eye
      // does not spend the whole plant budget on altitude and drop the island.
      // From offshore the island itself is already past the walking reach, so
      // keep crowns out to the far shore instead of stopping at plantReach.
      const plantDrawReach = Math.hypot(Math.max(plantReach, Math.hypot(camX, camZ) + 640), Math.max(0, camY));
      const reflOn = uf[86] > 0.5 ? 1 : 0;
      // Rebuild shared main/refl/near instance buffer only when the view moved enough to change cull/LOD.
      const eyeMove = Math.hypot(camX - cullKey[0], camY - cullKey[1], camZ - cullKey[2]);
      let dyaw = yaw - cullKey[3];
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      const angMove = Math.abs(dyaw) + Math.abs(pitch - cullKey[4]);
      // Tight rebuild so dissolve coverage tracks the eye instead of jumping a band per frame.
      const needCull = !cullReady || eyeMove > 0.16 || angMove > 0.005 || Math.abs(plantReach - cullKey[5]) > 0.35
        || reflOn !== cullKey[6] || Math.hypot(nearCand[0] - cullKey[7], nearCand[2] - cullKey[8]) > 0.35;
      let instEnd = lastInstEnd;
      const tCull0 = performance.now();
      if (needCull) {
        scatter.pxw = uf[63] * 2 / viewH;
        mainDraws = scatter.collect(instArr, 0, uf, camX, camY, camZ, plantDrawReach, 0);
        instEnd = mainDraws.end;
        if (reflOn) {
          // Half-res mirror: one LOD coarser; still far enough that reflected trees do not blink.
          reflDraws = scatter.collect(instArr, instEnd, RVP, camX, -camY, camZ, Math.hypot(Math.min(780, plantReach * 0.75), Math.max(0, camY)), 1);
          instEnd = reflDraws.end;
        } else {
          reflDraws = bugDrawsEmpty;
        }
        // Near shadows: collect at the candidate bake center so casters match the next lock.
        nearDraws = scatter.collect(instArr, instEnd, null, nearCand[0], nearCand[1], nearCand[2], NEAR_R * 1.45, 1);
        instEnd = nearDraws.end;
        if (instEnd) device.queue.writeBuffer(instB, 0, instArr.subarray(0, Math.min(instEnd, instCap) * ISTRIDE));
        if (mainDraws && mainDraws.length) uploadPlantDraws(mainDraws);
        // GPU frustum cull only the camera draw list. Later packed ranges are reflection and
        // shadow casters; hiding those would drop off-screen shadows. Readback is one rebuild late
        // and is applied only when the packed generation still matches.
        // Compact already drops frustum misses for the main plant draws. Cull only the fallback list.
        const nMain = mainDraws && mainDraws.end ? Math.min(mainDraws.end, instCap) : 0;
        cullPackGen++;
        if (GCULL_ON && cullPL && nMain && !plantDrawN && !window.__cullBusy) {
          const nCull = nMain;
          const cullGen = cullPackGen;
          if (!window.__cullIn || window.__cullN !== nCull) {
            if (window.__cullIn) window.__cullIn.destroy();
            if (window.__cullVis) window.__cullVis.destroy();
            if (window.__cullU) window.__cullU.destroy();
            window.__cullBG = null;
            window.__cullN = nCull;
            window.__cullIn = device.createBuffer({ size: nCull * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
            window.__cullVis = device.createBuffer({ size: Math.ceil(nCull / 64) * 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
            window.__cullU = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
            window.__cullRead = device.createBuffer({ size: Math.ceil(nCull / 64) * 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          }
          if (!window.__cullPacked || window.__cullPacked.length < nCull * 8) window.__cullPacked = new Float32Array(nCull * 8);
          const packed = window.__cullPacked;
          for (let d = 0; d < mainDraws.length; d += 5) {
            const m = meshSpheres.get(mainDraws[d]) || { cy: 4, r: 8, sway: 1 };
            for (let i = mainDraws[d + 3], end = Math.min(i + mainDraws[d + 4], nCull); i < end; i++) {
              const o = i * ISTRIDE, k = i * 8;
              packed[k] = instArr[o];
              packed[k + 1] = instArr[o + 1];
              packed[k + 2] = instArr[o + 2];
              packed[k + 3] = instArr[o + 4];
              packed[k + 4] = instArr[o + 5];
              packed[k + 5] = m.cy;
              packed[k + 6] = m.r;
              packed[k + 7] = m.sway;
            }
          }
          if (!window.__cullCU) window.__cullCU = new ArrayBuffer(80);
          const cu = window.__cullCU;
          new Float32Array(cu, 0, 16).set(uf.subarray(0, 16));
          new Uint32Array(cu, 64, 4).set([nCull, 0, 0, 0]);
          device.queue.writeBuffer(window.__cullU, 0, cu);
          device.queue.writeBuffer(window.__cullIn, 0, packed.subarray(0, nCull * 8));
          if (!window.__cullBG || window.__cullBGN !== nCull) {
            window.__cullBGN = nCull;
            window.__cullBG = device.createBindGroup({
              layout: cullPL.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: window.__cullU } },
                { binding: 1, resource: { buffer: window.__cullIn } },
                { binding: 2, resource: { buffer: window.__cullVis } }
              ]
            });
          }
          const cenc = device.createCommandEncoder();
          const cp = cenc.beginComputePass();
          cp.setPipeline(cullPL);
          cp.setBindGroup(0, window.__cullBG);
          cp.dispatchWorkgroups(Math.ceil(nCull / 64));
          cp.end();
          cenc.copyBufferToBuffer(window.__cullVis, 0, window.__cullRead, 0, Math.ceil(nCull / 64) * 256);
          device.queue.submit([cenc.finish()]);
          window.__cullBusy = true;
          window.__cullRead.mapAsync(GPUMapMode.READ).then(() => {
            const mask = new Uint32Array(window.__cullRead.getMappedRange().slice(0));
            window.__cullRead.unmap();
            window.__cullBusy = false;
            if (cullGen !== cullPackGen) return;
            const nApply = Math.min(nCull, mask.length, instCap);
            for (let i = 0; i < nApply; i++) {
              if (!mask[i]) instArr[i * ISTRIDE + 1] = -9999;
            }
            if (nApply) device.queue.writeBuffer(instB, 0, instArr.subarray(0, nApply * ISTRIDE));
          }).catch(() => { window.__cullBusy = false; });
        }
        cullKey[0] = camX; cullKey[1] = camY; cullKey[2] = camZ;
        cullKey[3] = yaw; cullKey[4] = pitch; cullKey[5] = plantReach;
        cullKey[6] = reflOn; cullKey[7] = nearCand[0]; cullKey[8] = nearCand[2];
        lastInstEnd = instEnd;
        cullReady = true;
      }
      cpuCullMs = performance.now() - tCull0;
      // Fish & swaying semi-transparent underwater vegetation: seen under water up to 58 m, from air close by.
      if (camY < waveHere + 55) {
        fishDraws = fishLife.collect(fishArr, uf, camX, camY, camZ, under ? 68 : 34, fishPack.ranges);
        if (fishDraws.end) device.queue.writeBuffer(fishInstB, 0, fishArr, 0, fishDraws.end * ISTRIDE);
        if (uwVegScatter.n) {
          const uwReach = under ? 72 : 40;
          const uwMove = Math.hypot(camX - uwVegKey[0], camY - uwVegKey[1], camZ - uwVegKey[2]);
          let uwYaw = yaw - uwVegKey[3];
          while (uwYaw > Math.PI) uwYaw -= Math.PI * 2;
          while (uwYaw < -Math.PI) uwYaw += Math.PI * 2;
          const uwAng = Math.abs(uwYaw) + Math.abs(pitch - uwVegKey[4]);
          // Sway is in the shader. Rebuild the instance list only when the view or reach changes.
          if (!uwVegReady || uwMove > 0.16 || uwAng > 0.005 || uwReach !== uwVegKey[5]) {
            uwVegScatter.pxw = uf[63] * 2 / viewH;
            uwVegScatter.fade = false;
            uwVegDraws = uwVegScatter.collect(uwVegArr, 0, uf, camX, camY, camZ, uwReach, 0);
            if (uwVegDraws.end) device.queue.writeBuffer(uwVegInstB, 0, uwVegArr.subarray(0, Math.min(uwVegDraws.end, uwVegCap) * ISTRIDE));
            uwVegKey[0] = camX; uwVegKey[1] = camY; uwVegKey[2] = camZ;
            uwVegKey[3] = yaw; uwVegKey[4] = pitch; uwVegKey[5] = uwReach;
            uwVegReady = true;
          }
        }
      } else {
        fishDraws = bugDrawsEmpty;
        uwVegDraws = bugDrawsEmpty;
        uwVegReady = false;
      }

      if (under) bugDraws = bugDrawsEmpty;
      else {
        bugDraws = bugLife.collect(bugArr, uf, camX, camY, camZ, uf[63] * 2 / viewH, bugPack.ranges);
        if (bugDraws.end) device.queue.writeBuffer(bugInstB, 0, bugArr, 0, bugDraws.end * BUG_STRIDE);
      }
      if (under) birdDraws = bugDrawsEmpty;
      else {
        if (birdNear) {
          for (let i = 0; i < Math.min(3, birdLife.agents.length); i++) {
            const a = birdLife.agents[i];
            a.on = true; a.mode = 0; a.amp = 0.7; a.ph = time * 8 + i;
            a.x = camX + Math.sin(yaw) * birdNear + Math.cos(yaw) * (i - 1) * 1.3;
            a.y = camY + 0.3 * i; a.z = camZ - Math.cos(yaw) * birdNear + Math.sin(yaw) * (i - 1) * 1.3;
            a.yaw = yaw + [0, 0.9, -2.2][i]; a.sc = 1.1;
          }
        }
        birdDraws = birdLife.collect(birdArr, uf, camX, camY, camZ, 160, birdPack.ranges);
        if (birdDraws.end) device.queue.writeBuffer(birdInstB, 0, birdArr, 0, birdDraws.end * ISTRIDE);
      }
      if (under) landDraws = bugDrawsEmpty;
      else {
        landDraws = landLife.collect(landArr, uf, camX, camY, camZ, 80, landPack.ranges);
        if (landDraws.end) device.queue.writeBuffer(landInstB, 0, landArr, 0, landDraws.end * ISTRIDE);
      }

      // Dolphin breach / reentry contact → same water disturbance path as a touch splat.
      // Keep the ripple domain on the contact so an offshore leap is not lost at the origin.
      // When a multi-phase splash is queued, take the strongest ready impulse this frame.
      if (!pendingSplat && fishLife.splashes && fishLife.splashes.length && !wp.paused) {
        if (typeof fishLife.takeSplash === 'function') {
          pendingSplat = fishLife.takeSplash(time);
          // Merge a second ready impulse into a wider/stronger ring when both are due.
          const more = fishLife.takeSplash(time);
          if (pendingSplat && more) {
            pendingSplat.s = Math.max(pendingSplat.s, more.s) * 1.12;
            pendingSplat.r = Math.max(pendingSplat.r, more.r) * 1.08;
            pendingSplat.x = (pendingSplat.x + more.x) * 0.5;
            pendingSplat.z = (pendingSplat.z + more.z) * 0.5;
          }
        } else {
          pendingSplat = fishLife.splashes.shift();
        }
      }
      if (pendingSplat && !wp.paused) {
        const half = simDomain * 0.5;
        const sx = pendingSplat.x, sz = pendingSplat.z;
        if (Math.abs(sx - (simOx + half)) > half * 0.85 || Math.abs(sz - (simOz + half)) > half * 0.85) {
          simOx = sx - half;
          simOz = sz - half;
          ripClear = 1;
        }
        simU[0] = sx; simU[1] = sz; simU[2] = pendingSplat.s; simU[3] = pendingSplat.r;
        pendingSplat = null;
      } else simU[2] = 0;
      simU[4] = Math.min(0.4, 0.16 * wp.ripSpd * wp.sim);
      simU[5] = 0.996;
      simU[6] = simDomain;
      simU[8] = simOx; simU[9] = simOz;
      device.queue.writeBuffer(simBuf, 0, simU);

      const tEnc0 = performance.now();
      encRaw = device.createCommandEncoder();
      const enc = encCounted;
      const passNames = [];
      let passQi = 0;
      const takePass = (name) => {
        if (!passQs || passBusy || passQi + 2 > 16) return undefined;
        const tw = { querySet: passQs, beginningOfPassWriteIndex: passQi, endOfPassWriteIndex: passQi + 1 };
        passQi += 2;
        passNames.push(name);
        return tw;
      };
      const armPass = (desc, name) => {
        const tw = takePass(name);
        if (!tw && desc.timestampWrites && desc.timestampWrites.querySet === passQs) desc.timestampWrites = undefined;
        if (tw) desc.timestampWrites = tw;
      };
      if (!NO.ocean) {
        // Phase A: storm/cover lifts FFT chop (not only amp) so wx=storm reads choppier open sea.
        const stormChop = Math.min(1.0, env.cover * (0.35 + 0.65 * (env.v ? env.v[1] : 0)));
        const seaChop = OCEAN_CHOP * (1.0 + 0.72 * stormChop) * Math.min(1.35, 0.88 + 0.22 * env.sea);
        ocean.encode(enc, time, Math.max(0.25, wp.amp * env.sea), seaChop, takePass('ocean'), {
          pace: costPace, frame: frames, windX: Math.cos(wp.dir) * env.wind, windZ: Math.sin(wp.dir) * env.wind,
          ang: lerpAng(wp.dir, env.ang, 0.1)
        });
      }
      if (!wp.paused || (!NO.water && !NO.shoresim && shoreSim.isEnabled()) !== coastEnabled) {
        encodeCoast(enc, time, wp.paused ? 0 : dt * wp.sim, !NO.water && !NO.shoresim && shoreSim.isEnabled());
      }
      // Underwater: skip FLIP/wet update (SSFR already gated). Saves jacobi on 262k parts.
      if (!wp.paused && !NO.shoresim && !under) {
        shoreSim.encode(enc, time, dt, { x: camX, y: camY, z: camZ, fx: Math.sin(yaw), fz: -Math.cos(yaw) });
      }
      if (mode === 2 && !wp.paused && needPipe('sim')) {
        if (ripClear) {
          for (let i = 0; i < 2; i++) {
            simPass.colorAttachments[0].view = ripViews[i];
            enc.beginRenderPass(simPass).end();
          }
          ripClear = 0;
          ripIndex = 0;
        }
        simPass.colorAttachments[0].view = ripViews[1 - ripIndex];
        const rpSim = enc.beginRenderPass(simPass);
        rpSim.setPipeline(pipes.sim);
        rpSim.setBindGroup(0, simBG[ripIndex]);
        rpSim.draw(3);
        rpSim.end();
        ripIndex = 1 - ripIndex;
      }
      const geoNow = bgGeoSet[ripIndex];
      // Sky LUTs follow the true sun at uf[192..194]. The key at uf[52..54] is lifted
      // for the shadow maps, and after sunset it follows the moon.
      if (!NO.skybake) sky.encode(enc, pipes, bgUB, uf[192], uf[193], uf[194], camY);
      // Island shadow: redraw when the light has moved about half a degree; lock VP to that bake.
      // Under dyn pace, require a larger sun move so the cascade map is not a per-frame Metal tax.
      const shadowNeed = costPace >= 3 ? 0.9995 : costPace >= 2 ? 0.9997 : costPace >= 1 ? 0.9999 : 0.99996;
      if (!shadowFor || uf[52] * shadowFor[0] + uf[53] * shadowFor[1] + uf[54] * shadowFor[2] < shadowNeed) {
        if (!shadowFor) shadowFor = shadowSun;
        shadowFor[0] = uf[52]; shadowFor[1] = uf[53]; shadowFor[2] = uf[54];
        lockedSHVP.set(SHVP);
        haveLockedSH = true;
        uf.set(lockedSHVP, 156);
        device.queue.writeBuffer(ubuf, 0, uf);
        armPass(shadowPass, 'shadow');
        const spass = enc.beginRenderPass(shadowPass);
        spass.setPipeline(pipes.shadowTerrain); spass.setBindGroup(0, bgUB);
        spass.setVertexBuffer(0, terrainVB); spass.setIndexBuffer(terrainIB, 'uint32');
        spass.drawIndexed(terrain.idx.length);
        drawMeshes(spass, pipes.shadowMesh, bgUB, meshVB, meshIB, instFarB, farDraws);
        // Meadows + flower shrubs: island map is coarse, but dense grass still darkens sand.
        // Under heavy pace, skip grass into the far cascade (near map still owns close blades).
        // Far cascade grass shadows shed from pace ≥1 (High boot) — near map still owns blades.
        if (pipes.shadowGrass && grassCount && !NO.grass && costPace < 1) {
          spass.setPipeline(pipes.shadowGrass); spass.setBindGroup(0, bgGround);
          spass.setVertexBuffer(0, grassVB); spass.setVertexBuffer(1, grassInstB);
          spass.setIndexBuffer(grassIB, 'uint16');
          spass.drawIndexed(g.idx.length, grassCount);
        }
        spass.end();
      }
      // Leaflet shadows, every frame while the eye is near the ground so the blades can sway.
      // Above that the island map is enough. Only tufts inside the box are drawn into it.
      // Under dyn pace, reuse a locked near map on a longer cadence when eye/sun are stable.
      let nearOn = frames < 3 || camY - fieldSample(world, camX, camZ) < 36;
      if (nearOn && costPace > 0 && frames >= 3 && nearShadowKey) {
        const period = costPace >= 3 ? 6 : costPace >= 2 ? 5 : costPace >= 1 ? 4 : 3;
        if ((frames % period) !== 0) {
          const nsk0 = nearShadowKey;
          const eyeMove = Math.hypot(camX - nsk0[0], camY - nsk0[1], camZ - nsk0[2]);
          const sunDot = uf[52] * nsk0[3] + uf[53] * nsk0[4] + uf[54] * nsk0[5];
          const eyeTol = costPace >= 3 ? 1.25 : costPace >= 2 ? 0.90 : 0.65;
          if (eyeMove <= eyeTol && sunDot >= 0.99985 && nearShadowUnder === under && nearShadowLawn === lawnShadowVer) nearOn = false;
        }
      }
      if (nearOn) {
        packNearGrass();
        const nsk = nearShadowKey || (nearShadowKey = [0, 0, 0, 0, 0, 0]);
        nsk[0] = camX; nsk[1] = camY; nsk[2] = camZ;
        nsk[3] = uf[52]; nsk[4] = uf[53]; nsk[5] = uf[54];
        nearShadowUnder = under;
        nearShadowLawn = lawnShadowVer;
        lockedNEARVP.set(NEARVP);
        lockedNearC[0] = nearCand[0]; lockedNearC[1] = nearCand[1]; lockedNearC[2] = nearCand[2];
        haveLockedNear = true;
        nearC[0] = lockedNearC[0]; nearC[1] = lockedNearC[1]; nearC[2] = lockedNearC[2];
        uf.set(lockedNEARVP, 172);
        // Uniforms only needed when this pass actually runs — near pipe reads shadowVP slot as its light VP.
        un.set(uf); un.set(lockedNEARVP, 156);
        device.queue.writeBuffer(nbuf, 0, un);
        device.queue.writeBuffer(ubuf, 0, uf);
        const np = enc.beginRenderPass(nearPass);
        np.setPipeline(pipes.shadowTerrain); np.setBindGroup(0, bgUBN);
        np.setVertexBuffer(0, terrainVB); np.setIndexBuffer(terrainIB, 'uint32');
        np.drawIndexed(nearRows[1], 1, nearRows[0]);
        if (!NO.near) drawMeshes(np, pipes.shadowMesh, bgUBN, meshVB, meshIB, instB, nearDraws);
        if (pipes.shadowGrass && nearGrassCount && !NO.grass) {
          np.setPipeline(pipes.shadowGrass); np.setBindGroup(0, bgGroundN);
          np.setVertexBuffer(0, grassVB); np.setVertexBuffer(1, nearGrassB);
          np.setIndexBuffer(grassIB, 'uint16');
          np.drawIndexed(g.idx.length, nearGrassCount);
        }
        if (under) {
          if (fishDraws.length) drawMeshes(np, needPipe('shadowFish'), bgUBN, fishVB, fishIB, fishInstB, fishDraws);
        } else if (bugDraws.length) {
          drawMeshes(np, needPipe('shadowBug'), bgUBN, bugVB, bugIB, bugInstB, bugDraws);
        }
        np.end();
      }
      if (uf[86] > 0.5 && !NO.refl && passLive('refl')) {
        const rp = enc.beginRenderPass(reflPass);
        if (DEFERRED_ON && pipes.terrainFwd) {
          rp.setPipeline(pipes.terrainFwd); rp.setBindGroup(0, bgGeoR); drawTerrain(rp);
          if (!NO.mesh) drawMeshes(rp, pipes.meshFwd, bgGeoR, meshVB, meshIB, instB, reflDraws);
          if ((grassCount || denseCount) && pipes.grassFwd && !NO.grass) {
            rp.setPipeline(pipes.grassFwd); rp.setBindGroup(0, bgGeoR);
            rp.setVertexBuffer(0, grassVB); rp.setIndexBuffer(grassIB, 'uint16');
            if (grassCount) { rp.setVertexBuffer(1, grassInstB); rp.drawIndexed(g.idx.length, grassCount); }
            if (denseCount) { rp.setVertexBuffer(1, denseB); rp.drawIndexed(g.idx.length, denseCount); }
          }
        } else {
          drawWorld(rp, bgUBR, bgGeoR, false, reflDraws, false);
        }
        rp.end();
        if (pipes.reflDown && reflMips > 1) {
          for (let mip = 1; mip < reflMips; mip++) {
            const downBG = reflDownBGs[mip] || groupOf(device, hizSrcLayout, [null, reflMipViews[mip - 1]]);
            const downPass = {
              colorAttachments: [{ view: reflMipViews[mip], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }]
            };
            const dp = enc.beginRenderPass(downPass);
            dp.setPipeline(pipes.reflDown); dp.setBindGroup(0, downBG); dp.draw(3); dp.end();
          }
        }
      }
      // GPU timestamps span scene → final swap (AG: first pass begin, last pass end).
      // Skip on ?read — SwiftShader stalls when timing maps contend with capture mapAsync.
      let tsSlot = null;
      if (hasTS && !READ) {
        for (let i = 0; i < tsSlots.length; i++) if (!tsSlots[i].busy) { tsSlot = tsSlots[i]; break; }
      }
      scenePass.timestampWrites = tsSlot ? tsBegin : undefined;
      if (DEFERRED_ON && pipes.defLit && bgDefLit) {
        const skyP = enc.beginRenderPass(scenePass);
        if (!NO.sky) { skyP.setPipeline(pipes.sky); skyP.setBindGroup(0, geoNow); skyP.draw(3); }
        skyP.end();
        encodePlantCompact(enc, uf, mainDraws && mainDraws.end ? Math.min(mainDraws.end, instCap) : 0);
        const gp = enc.beginRenderPass(gbufPass);
        gp.setBindGroup(0, geoNow);
        if (!NO.terrain) { gp.setPipeline(pipes.terrain); drawTerrain(gp); }
        if (under && abyssVB && pipes.terrain) {
          gp.setVertexBuffer(0, abyssVB); gp.setIndexBuffer(abyssIB, 'uint32');
          gp.drawIndexed(abyssIndexCount);
        }
        if (!NO.mesh) drawPlantMeshes(gp, pipes.mesh, geoNow, meshVB, meshIB, mainDraws);
        if ((grassCount || denseCount) && pipes.grass && !NO.grass) {
          gp.setPipeline(pipes.grass); gp.setBindGroup(0, geoNow);
          gp.setVertexBuffer(0, grassVB); gp.setIndexBuffer(grassIB, 'uint16');
          if (grassCount) { gp.setVertexBuffer(1, grassInstB); gp.drawIndexed(g.idx.length, grassCount); }
          if (denseCount) { gp.setVertexBuffer(1, denseB); gp.drawIndexed(g.idx.length, denseCount); }
        }
        gp.end();
        // fsDeferredLit reads sky and depth. Copy them off the attachments before that pass.
        if (litSkyTex && litDepthTex) {
          enc.copyTextureToTexture({ texture: sceneTex }, { texture: litSkyTex }, [viewW, viewH]);
          enc.copyTextureToTexture({ texture: sceneDepth }, { texture: litDepthTex }, [viewW, viewH]);
        }
        const lp = enc.beginRenderPass(litPass);
        lp.setPipeline(pipes.defLit); lp.setBindGroup(0, geoNow); lp.setBindGroup(1, bgDefLit); lp.draw(3);
        if (birdDraws.length) drawMeshes(lp, needPipe('bird'), geoNow, birdVB, birdIB, birdInstB, birdDraws);
        if (landDraws.length) drawMeshes(lp, needPipe('land'), geoNow, landVB, landIB, landInstB, landDraws);
        if (fishDraws.length) drawMeshes(lp, needPipe('fish'), geoNow, fishVB, fishIB, fishInstB, fishDraws);
        if (uwVegVB && uwVegDraws.length && !NO.mesh) drawMeshes(lp, needPipe('uwVeg'), geoNow, uwVegVB, uwVegIB, uwVegInstB, uwVegDraws);
        lp.end();
      } else {
        encodePlantCompact(enc, uf, mainDraws && mainDraws.end ? Math.min(mainDraws.end, instCap) : 0);
        const sp = enc.beginRenderPass(scenePass);
        drawWorld(sp, bgUB, geoNow, true, mainDraws, !!under);
        sp.end();
      }
      // #114 SSFR: splat fine FLIP particles → bilateral blur → fsFluidShade composite.
      // Skip when FLIP is paused deep inland (isSimLive) — same look, no empty 262k splat.
      if (!under && !NO.water && !NO.shoresim && shoreSim.isSimLive()) {
        shoreSim.encodeSSFR(enc, geoNow);
      }
      // The flash is a few frames long. March it into the sky only while it is on.
      if (bolt.now > 0.004 && bgBolt && !under && !NO.sky && needPipe('bolt')) {
        const bp = enc.beginRenderPass(boltPass);
        bp.setPipeline(pipes.bolt); bp.setBindGroup(0, bgUB); bp.setBindGroup(1, bgBolt);
        bp.draw(3); bp.end();
      }
      if (passLive('cloud')) {
        armPass(cloudPass, 'cloud');
        const cp = enc.beginRenderPass(cloudPass);
        if (pipes.cloud && !NO.cloud && uf[265] > 0.5) {
          cp.setPipeline(pipes.cloud); cp.setBindGroup(0, bgUB); cp.setBindGroup(1, bgCloud);
          cp.draw(3);
        }
        cp.end();
      }
      if (passLive('air')) {
        armPass(airPass, 'air');
        const ap = enc.beginRenderPass(airPass);
        // Until its pipeline is built the pass only clears, which reads as clear air.
        if (pipes.air && !NO.air) {
          ap.setPipeline(pipes.air); ap.setBindGroup(0, geoNow); ap.setBindGroup(1, bgAir);
          ap.draw(3);
        }
        ap.end();
      }
      if (HIZ_ON && hizTex && bgHizDepth && pipes.hizCopy && pipes.hizDown) {
        const copyPass = {
          colorAttachments: [{ view: hizDownViews[0], loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 0, 1] }]
        };
        const cp = enc.beginRenderPass(copyPass);
        cp.setPipeline(pipes.hizCopy); cp.setBindGroup(0, bgHizDepth); cp.draw(3); cp.end();
        for (let mip = 1; mip < hizMips; mip++) {
          const downBG = hizDownBGs[mip] || groupOf(device, hizSrcLayout, [null, hizDownViews[mip - 1]]);
          const downPass = {
            colorAttachments: [{ view: hizDownViews[mip], loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 0, 1] }]
          };
          const dp = enc.beginRenderPass(downPass);
          dp.setPipeline(pipes.hizDown); dp.setBindGroup(0, downBG); dp.draw(3); dp.end();
        }
      }

      const drawSwap = (colorView, depthView, stampEnd) => {
        const fsrDst = FSR_SHRINK && fsrTex && fsrDepth && pipes.fsr;
        // Land, water, spray, and insects share one linear target. The grade runs after.
        swapPass.colorAttachments[0].view = postView;
        swapPass.depthStencilAttachment.view = postDepthView;
        swapPass.timestampWrites = undefined;
        const pass = enc.beginRenderPass(swapPass);
        pass.setBindGroup(0, bgUB); pass.setBindGroup(1, bgBlit);
        pass.setPipeline(pipes.blit); pass.draw(3);
        if (!NO.water) {
          pass.setBindGroup(0, geoNow); pass.setBindGroup(1, bgWater);
          pass.setPipeline(pipes.water);
          pass.setVertexBuffer(0, waterVB); pass.setIndexBuffer(waterIB, 'uint32');
          pass.drawIndexed(water.idx.length);
          // FLIP drives mesh η + SSFR particle surface (#114 feel) + fine spray.
          if (!under && !NO.shoresim && pipes.fluidShade) {
            if (shoreSim.isSimLive()) {
              pass.setPipeline(pipes.fluidShade);
              pass.setBindGroup(0, bgGeoFluid[ripIndex]); pass.setBindGroup(1, bgFluid);
              pass.draw(3);
            }
            // Coast + FLIP spray: odd-frame shed from pace ≥2 (mist persists visually).
            shoreSim.drawSpray(pass, geoNow, coastEnabled && (costPace < 2 || (frames & 1)));
          }
        }
        pass.setBindGroup(1, bgAir);
        if (bugDraws.length) drawMeshes(pass, needPipe('bug'), geoNow, bugVB, bugIB, bugInstB, bugDraws);
        if (!under && pipes.drops && !NO.drops) {
          // Rain and dust motes only for weather. Shore splash spheres stay off.
          // Dolphin breach crowns use instance band 90000 (not the shore sphere draw).
          const snap = envFrameSnap || envSimHooks();
          // TideGlass Phase E: modest storm densify; capped so High rain stays near budget.
          const rainBoost = (snap.cover || 0) > 0.35 ? Math.min(0.10, 0.10 * (snap.cover || 0)) : 0;
          const rain = Math.round(snap.rain * q.drops * (1.0 + rainBoost));
          const motes = Math.round(q.drops * 0.2 * Math.min(1, snap.humid + snap.mist) * (1 - snap.night));
          const breach = !!(fishLife && fishLife.splashEv);
          if (rain > 20 || motes > 20 || breach) {
            pass.setPipeline(pipes.drops); pass.setBindGroup(0, geoNow); pass.setBindGroup(1, bgAir);
            if (rain > 20) { pass.draw(6, rain, 0, 0); pass.draw(6, rain >> 2, 0, 20000); }
            if (motes > 20) pass.draw(6, motes, 0, 40000);
            if (breach) pass.draw(6, 384, 0, 90000);
          }
        }
        pass.end();
        presentPass.colorAttachments[0].view = fsrDst ? fsrView : colorView;
        presentPass.depthStencilAttachment = presentPass.depthStencilAttachment || { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' };
        presentPass.depthStencilAttachment.view = fsrDst ? fsrDepthView : depthView;
        presentPass.timestampWrites = stampEnd && tsSlot && !fsrDst ? tsEnd : undefined;
        const graded = enc.beginRenderPass(presentPass);
        graded.setBindGroup(0, bgUB); graded.setBindGroup(1, bgPresent || bgBlit);
        graded.setPipeline(pipes.present); graded.draw(3);
        graded.end();
        if (fsrDst) {
          // Bind the cached low-res group, then put the scene blit group back.
          bgBlit = bgBlitFsr || bgBlit;
          fsrPass.colorAttachments[0].view = colorView;
          fsrPass.depthStencilAttachment = fsrPass.depthStencilAttachment || { view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' };
          fsrPass.depthStencilAttachment.view = depthView;
          fsrPass.timestampWrites = stampEnd && tsSlot ? tsEnd : undefined;
          const up = enc.beginRenderPass(fsrPass);
          up.setBindGroup(0, bgUB); up.setBindGroup(1, bgBlit);
          up.setPipeline(pipes.fsr); up.draw(3);
          up.end();
          bgBlit = bgBlitScene || bgBlit;
        }
      };
      // Never present in OFFSCREEN (?read / ?perf): headless swapchain present destroys the device.
      const seqHit = READ_SEQ > 0 && frames >= READ_AT
        && ((frames - READ_AT) % READ_STRIDE) === 0
        && (window.__pngs?.length || 0) < READ_SEQ
        && !window.__reading;
      let doRead = false;
      if (READ && readTex && pipes.water && lazySettled() && !window.__reading && ((READ_SEQ && seqHit) || (!READ_SEQ && !window.__png && frames >= READ_AT))) {
        // The copy is a second submit. Putting it in this encoder stalls
        // onSubmittedWorkDone on SwiftShader, so the still never arrives.
        doRead = true;
        window.__reading = true;
        window.__stage = 'copy';
      }
      if (OFFSCREEN) {
        // ?perf draws every frame. ?read draws only the frame it will copy.
        // Rastering every frame from rf until the copy fills the SwiftShader
        // queue, and onSubmittedWorkDone of that last submit does not return.
        if (readTex && (qstr.has('perf') || doRead || seqHit)) {
          drawSwap(readViews[0], readViews[1], true);
        }
      } else {
        drawSwap(context.getCurrentTexture().createView(), swapDepthView, true);
      }
      // SwiftShader: concurrent timestamp/pass mapAsync with the capture buffer
      // often never resolves. Skip timing maps on the ?read capture frame only.
      if (tsSlot && !doRead) {
        enc.resolveQuerySet(tsBegin.querySet, 0, 2, tsResolve, 0);
        enc.copyBufferToBuffer(tsResolve, 0, tsSlot.b, 0, 16);
        tsSlot.busy = true;
      }
      let passRead = null;
      if (passQi > 0 && passBuf && !doRead) {
        enc.resolveQuerySet(passQs, 0, passQi, passResolve, 0);
        enc.copyBufferToBuffer(passResolve, 0, passBuf, 0, passQi * 8);
        passBusy = true;
        passRead = { names: passNames.slice() };
      }
      // History copy while TAA or temporal denoise stay on.
      if ((TAA_ON || TDENOISE_ON) && histTex && sceneTex) {
        enc.copyTextureToTexture({ texture: sceneTex }, { texture: histTex }, [viewW, viewH]);
      }
      submitList[0] = enc.finish();
      device.queue.submit(submitList);
      if (passRead) {
        const names = passRead.names;
        const n = names.length;
        passBuf.mapAsync(GPUMapMode.READ).then(() => {
          const raw = new BigInt64Array(passBuf.getMappedRange());
          const deltas = [];
          for (let i = 0; i < n; i++) deltas.push(raw[i * 2 + 1] - raw[i * 2]);
          passBuf.unmap();
          passBusy = false;
          const rec = wwPassReads(names, deltas);
          window.__passGpu = rec.passes;
          window.__passGpuState = rec.state;
        }).catch(() => {
          passBusy = false;
          window.__passGpuState = 'unresolved';
        });
      }
      cpuEncodeMs = performance.now() - tEnc0;
      if (tsSlot && !doRead) {
        const slot = tsSlot;
        slot.b.mapAsync(GPUMapMode.READ).then(slot.done).catch(() => { slot.busy = false; });
      }
      cpuFrameMs = performance.now() - tFrame0;
      // Live frame stats for ?perf probes (SwiftShader / real-GPU). No quality change.
      if (ftN > 8) {
        let sum = 0; for (let i = 0; i < ftN; i++) sum += ft[i];
        window.__fps = ftN / sum;
        window.__frameMs = (sum / ftN) * 1000;
        window.__cpuFrameMs = cpuFrameMs;
        window.__gpuMs = gpuMs;
        window.__fluidStats = { ...shoreSim.getStats(), oceanCascades: 3, oceanGrid: `${OCEAN_N}x${OCEAN_N}`, gpuMs: +gpuMs.toFixed(2) };
        window.__pace = costPace;
        window.__dyn = dynScale;
        window.__view = viewW + 'x' + viewH;
        PERF.frameMs = window.__frameMs;
        PERF.cpuFrameLastMs = cpuFrameMs;
        PERF.cpuCullLastMs = cpuCullMs;
        PERF.cpuSimLastMs = cpuSimMs;
        PERF.cpuEncodeLastMs = cpuEncodeMs;
      }
      if (typeof WW_BENCH !== 'undefined' && WW_BENCH.isBench && WW_BENCH.isBench()) {
        WW_BENCH.recordCpu(cpuFrameMs, cpuCullMs);
        WW_BENCH.recordPass(framePasses, frameDraws, frameInst);
      }
      if (doRead) {
        const wCap = viewW, hCap = viewH, bprCap = readBpr, fmtCap = format, buf = readBuf;
        // SwiftShader often needs >7 min for a single offscreen frame + mapAsync.
        const readWatch = setTimeout(() => {
          if (!window.__png && !window.__gpuerr) {
            window.__gpuerr = 'read timeout';
            console.error('READ timeout');
            window.__reading = false;
            scheduleFrame();
          }
        }, 1320000);
        device.queue.onSubmittedWorkDone().then(() => {
          const copy = device.createCommandEncoder();
          copy.copyTextureToBuffer(
            { texture: readTex },
            { buffer: buf, bytesPerRow: bprCap, rowsPerImage: hCap },
            { width: wCap, height: hCap }
          );
          device.queue.submit([copy.finish()]);
          window.__stage = 'map';
          return device.queue.onSubmittedWorkDone();
        }).then(() => buf.mapAsync(GPUMapMode.READ)).then(() => {
          clearTimeout(readWatch);
          window.__stage = 'png';
          const data = new Uint8Array(buf.getMappedRange());
          const img = new Uint8ClampedArray(wCap * hCap * 4);
          const bgra = fmtCap === 'bgra8unorm';
          for (let y = 0; y < hCap; y++) {
            for (let x = 0; x < wCap; x++) {
              const s = y * bprCap + x * 4, d = (y * wCap + x) * 4;
              img[d] = data[bgra ? s + 2 : s];
              img[d + 1] = data[s + 1];
              img[d + 2] = data[bgra ? s : s + 2];
              img[d + 3] = 255;
            }
          }
          buf.unmap();
          const c2 = document.createElement('canvas');
          c2.width = wCap; c2.height = hCap;
          c2.getContext('2d').putImageData(new ImageData(img, wCap, hCap), 0, 0);
          const url = c2.toDataURL('image/png');
          window.__png = url;
          if (READ_SEQ > 0 && window.__pngs) {
            window.__pngs.push(url);
            window.__stage = 'seq:' + window.__pngs.length + '/' + READ_SEQ;
          }
          window.__reading = false;
          if (qstr.has('perf')) {
            const tri = (d) => { let n = 0; for (let i = 0; i < d.length; i += 5) n += d[i + 1] * d[i + 4]; return Math.round(n / 3000) + 'k'; };
            const top = (d) => { const r = []; for (let i = 0; i < d.length; i += 5) r.push([d[i + 1] / 3 * d[i + 4], d[i + 1] / 3, d[i + 4]]); return r.sort((x, y) => y[0] - x[0]).slice(0, 14).map((x) => x[1] + 'x' + x[2]).join(' '); };
            console.log('PERF top view ' + top(mainDraws) + ' | shadow ' + top(nearDraws));
            console.log('PERF cpu ' + (PERF.cpuMs / PERF.cpuN).toFixed(2) + ' ms/frame over ' + PERF.cpuN + ', plant triangles: view ' + tri(mainDraws) + ', mirror ' + tri(reflDraws) + ', near shadow ' + tri(nearDraws));
          }
          scheduleFrame();
        }).catch((err) => { clearTimeout(readWatch); window.__gpuerr = String(err); window.__reading = false; console.error('READ', err); });
        return;
      }

      if (!statsEl.hidden && ftN && !(typeof WW_BENCH !== 'undefined' && WW_BENCH.active())) {
        let sum = 0; for (let i = 0; i < ftN; i++) sum += ft[i];
        const fps = (ftN / sum).toFixed(0);
        const gpu = gpuMs > 0 ? '  ·  GPU ' + gpuMs.toFixed(1) + ' ms' : '';
        const cpu = '  ·  CPU ' + cpuFrameMs.toFixed(1) + ' ms';
        // Report the bound without silently cutting quality (AG quality manager idea, fidelity-first).
        let bound = '';
        if (gpuMs > 0) {
          if (gpuMs > 14 && gpuMs > cpuFrameMs * 1.3) bound = '  ·  GPU-bound';
          else if (cpuFrameMs > 10 && cpuFrameMs > gpuMs * 1.3) bound = '  ·  CPU-bound';
        } else if (cpuFrameMs > 12 || sum / ftN > 0.02) {
          bound = cpuCullMs > 4 ? '  ·  CPU cull heavy' : '  ·  check GPU timing';
        }
        const ginfo = window.__gpu;
        const gpuTag = (qstr.has('perf') || DEMO_MODE) && ginfo
          ? ('  ·  ' + [ginfo.architecture || ginfo.vendor || 'gpu', ginfo.power].filter(Boolean).join('/'))
          : '';
        statsEl.textContent = fps + ' fps  ·  ' + q.name + '  ·  ' + viewW + '×' + viewH + (dynScale < 1 ? ' (' + Math.round(dynScale * 100) + '%)' : '') + (costPace ? '  ·  pace ' + costPace : '') + gpu + cpu + bound + gpuTag
          + '  ·  ' + stream.line();
      }
      if (score) {
        const syN = (envFrameSnap || envSimHooks()).sunY;
        const darkN = smooth01(0.1, -0.08, syN);
        score.setAudible(mode > 0 && musicOn && !muted, musicVol * (1 - 0.42 * darkN));
      }
      if (audio && mode > 0) {
        const alt = Math.max(camY, 0);
        const shore = Math.exp(-Math.abs(camY) * 0.08) * (0.35 + 0.65 * fieldDamp(world, camX, camZ));
        const land = fieldSample(world, camX, camZ);
        const nearBreak = Math.exp(-Math.max(land, 0) * 0.35) * (land < 3 ? 1 : 0.35);
        audio.shoreAmt = nearBreak;
        // Ocean-first continuous foundation (synth noise); beds carry, crashes are accents.
        const uw = audio.underAmt;
        // Shared env-sim capture: same sea the waves use, same gust that bends the plants.
        const sim = envFrameSnap || envSimHooks();
        const gust = envSimWindAt(camX, camZ);
        const sy = sim.sunY, dark = smooth01(0.1, -0.08, sy);
        const wood = land > 1.2 ? Math.max(0, Math.min(1, forestMask(camX, camZ, land, fieldSlope(world, camX, camZ)) * 1.5)) : 0;
        const palmZone = Math.max(0, Math.min(1, (1.2 - Math.abs(land - 1.4)) / 1.2)) * (1 - wood * 0.5);
        const dawnAmt = smooth01(5, 6, sim.hour) * (1 - smooth01(7.5, 9, sim.hour));
        const mix = wwAudioMix({
          muted: muted, shore: shore, near: nearBreak, wood: wood, under: under, uw: uw,
          rain: sim.rain, sea: sim.sea, gust: gust, alt: alt, land: land, dark: dark,
          dawn: dawnAmt, cover: sim.cover, hour: sim.hour
        });
        // Bed levels ride the AudioParam timeline (setTarget) so a hitchy frame does not
        // snap six gains in lockstep with GPU encode. Mix still comes from env-sim.
        const at = audio.ac.currentTime, bedTau = 0.05;
        audio.swell.gain.setTargetAtTime(mix.swell, at, bedTau);
        audio.surf.gain.setTargetAtTime(mix.surf, at, bedTau);
        audio.body.gain.setTargetAtTime(mix.body, at, bedTau);
        audio.hiss.gain.setTargetAtTime(mix.hiss, at, bedTau);
        audio.wind.gain.setTargetAtTime(mix.wind, at, bedTau);
        audio.insects.gain.setTargetAtTime(mix.insect, at, bedTau);
        if (audio.setOceanMood) audio.setOceanMood(mix.oceanBright, mix.seaHear, dark);
        audio.air({
          heat: smooth01(0.15, 0.6, sy) * (1 - 0.7 * sim.cover), dark: dark, low: smooth01(0.4, 0.1, sy) * (1 - dark),
          dawn: dawnAmt, rain: sim.rain, gust: gust,
          wood: wood, shore: nearBreak, palm: palmZone,
          alt: camY - Math.max(land, 0) - 1.7, under: under, heard: heardMix(bugLife.heard, birdLife.heard),
          mix: mix
        });
        if (audio.birdListen) audio.birdListen(camX, camZ, yaw);
        audio._singLiving = () => !!(audio.singFrom && birdLife.singers.length && audio.singFrom(birdLife.singers));
        // Depth-aware muffling on the shared under LPF: reef stays readable; abyss cuts highs harder.
        const camDeep = under ? Math.max(-camY, 0) : 0;
        const deepAmt = under ? Math.min(1, Math.max(0, (camDeep - 4) / 14)) : 0;
        audio.deepAmt = deepAmt;
        const underGoal = under ? (360 - deepAmt * 180) : 16000;
        if (underGoal !== audio._underGoal) {
          audio._underGoal = underGoal;
          audio.under.frequency.setTargetAtTime(underGoal, audio.ac.currentTime, 0.28);
        }
        audio.underAmt += ((under ? 1 : 0) - audio.underAmt) * 0.07;
        // Proximity to either 1800s wreck habitat (for creaks / bubble bias).
        const w1 = Math.hypot(camX - 232, camZ + 45);
        const w2 = Math.hypot(camX - 240, camZ - 10);
        const w3 = Math.hypot(camX - 336, camZ + 150);
        audio.wreckNear = under ? Math.max(0, 1 - Math.min(w1, w2) / 18, 1 - w3 / 42) : 0;
        // Swim-speed water rush while submerged (Abyssal audio cue).
        const spd = Math.hypot(velX, velY, velZ);
        const m = muted ? 0 : 1;
        const rushGoal = m * (0.045 * Math.pow(Math.min(spd / 14, 1), 1.2) * uw);
        // api.rush is the GainNode (same shape as swell); Param is .gain.
        audio.rush.gain.setTargetAtTime(rushGoal, at, 0.08);
        if (uw > 0.05) audio.rushF.frequency.setTargetAtTime(160 + spd * 12 + deepAmt * 40, at, 0.1);
        // Pressure rumble grows with depth; silent above water.
        if (audio.pressure) {
          audio.pressure.gain.setTargetAtTime(m * (0.035 * deepAmt * deepAmt * uw), at, 0.12);
          if (audio.pressureF) audio.pressureF.frequency.setTargetAtTime(55 + deepAmt * 50, at, 0.12);
        }
      }
      if (showHint > 0) {
        showHint -= dt;
        hintEl.classList.add('show');
        if (showHint <= 0) hintEl.classList.remove('show');
      }
      if (capTimer > 0) {
        capTimer -= dt;
        if (capTimer <= 0) { const cap = $('caption'); if (cap) cap.classList.remove('show'); }
      }
      window.__frames = frames;
      // ?perf paces on the queue. The cap is a hang bound. A miss stores
      // "timeout" and wait 0. That number is not a GPU time.
      if (qstr.has('perf') && !doRead) {
        const tGpu0 = performance.now();
        let settled = false;
        const finish = (resolved) => {
          if (settled) return;
          settled = true;
          const rec = wwPerfWait(resolved, performance.now() - tGpu0, WW_PERF_DRAIN_CAP_MS);
          window.__gpuWaitState = rec.state;
          window.__gpuWaitMs = rec.state === 'resolved' ? rec.waitMs : 0;
          if (rec.state === 'timeout' && window.__passGpuState === 'pending') window.__passGpuState = 'unresolved';
          PERF.gpuWaitLastMs = window.__gpuWaitMs;
          scheduleFrame();
        };
        const timer = setTimeout(() => finish(false), WW_PERF_DRAIN_CAP_MS);
        device.queue.onSubmittedWorkDone().then(() => {
          clearTimeout(timer);
          finish(true);
        }).catch(() => {
          clearTimeout(timer);
          finish(false);
        });
        return;
      }
      scheduleFrame();
    }

    bootKeys();
    bindStudio();
    goEl.addEventListener('click', () => {
      // Dead device + playing chrome = the Enter-black glitch (opaque swapchain, no frames).
      if (frameStop || window.__gpuLost) {
        goEl.hidden = true;
        fail('Graphics device lost. Reload to try again.');
        return;
      }
      if (!audio) {
        audio = makeAudio();
        if (audio) {
          // User gesture: resume context, then force score audible (deferred chunk may race).
          audio.ac.resume().then(() => {
            if (!score) score = startIslandScore(audio.ac, audio.under);
            else score.setAudible(musicOn && !muted, musicVol);
          }).catch(() => {});
        }
      } else if (audio.ac.state !== 'running') {
        audio.ac.resume().then(() => {
          if (!score) score = startIslandScore(audio.ac, audio.under);
          else score.setAudible(musicOn && !muted, musicVol);
        }).catch(() => {});
      } else if (!score) {
        score = startIslandScore(audio.ac, audio.under);
      } else {
        score.setAudible(musicOn && !muted, musicVol);
      }
      dismissBootCover();
      document.body.classList.add('playing', 'studio');
      // In on foot, on the beach, with the mouse already looking: what anyone who has played
      // a first-person game expects of WASD. The click is the gesture the lock needs.
      mode = 2;
      if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) {
        // A phone has no keys and no mouse to give up: it keeps the view it is turned by a finger.
        openOrbit();
        const spPhone = env.spacePick >= 0 ? SPACES[env.spacePick] : null;
        if (spPhone && qstr.has('spacecam') && spPhone.spot != null) {
          goPlace(spPhone.spot, true);
          showCaption(spPhone);
        }
        showHint = 7;
        $('hint').textContent = 'Drag to look around. Walk sets you down: left side moves, right side looks.';
      } else {
        putPlace(WATER);
        const sp = env.spacePick >= 0 ? SPACES[env.spacePick] : null;
        if (sp && qstr.has('spacecam') && sp.spot != null) {
          goPlace(sp.spot, true);
          showCaption(sp);
        } else goPlace(0, false);
        showModeHint(false);
        tryLockPointer();
      }
      if (DEMO_MODE) {
        showHint = 10;
        const tip = $('hint');
        if (tip) tip.textContent = 'RIT demo: Places 1–8 · H toggles fps · N music · weak GPU → Lite';
      }
      paintMoveMode();
    });
    menuBtn.addEventListener('click', () => {
      if (mode === 0) {
        goEl.click();
      } else openMenu();
    });

    if (qstr.has('shot')) {
      const idx = Math.max(0, Math.min(6, parseInt(qstr.get('shot'), 10) || 1));
      // shot=0 keeps the orbit but hides the menu; 1..6 are places
      dismissBootCover();
      document.body.classList.add('playing');
      if (qstr.get('shot') !== '0') {
        goSpot(idx - 1);
        // vp=N snaps to number-key view N, as the key does, so a capture needs no key press.
        if (qstr.has('vp')) goShot((parseInt(qstr.get('vp'), 10) || 1) - 1);
        // cam=x,y,z,yaw,pitch[,fly] places the camera exactly (capture and view checks).
        if (qstr.has('cam')) { const c = qstr.get('cam').split(',').map(Number); shots[99] = { x: c[0], y: c[1], z: c[2], yaw: c[3], pitch: c[4], fly: c.length < 6 || !!c[5], dive: 0 }; goShot(99); }
        if (qstr.get('shot') === '3') fly = true;
        // Framing offsets for captures: turn, tilt, step forward or sideways, rise.
        const num = (k) => parseFloat(qstr.get(k) || '0') || 0;
        yaw += num('dyaw'); pitch += num('dpitch');
        sunView = num('sunview'); sunTurn = num('dyaw');
        camX += Math.sin(yaw) * num('fwd') + Math.cos(yaw) * num('side');
        camZ += -Math.cos(yaw) * num('fwd') + Math.sin(yaw) * num('side');
        if (qstr.has('up')) { fly = true; camY += num('up'); }
        // at=x,z,yaw,pitch,height: stand anywhere, angles in degrees.
        // height ≥ 0 = metres above bed/sea; height < 0 = absolute world Y (underwater dive).
        if (qstr.has('at')) {
          const a = qstr.get('at').split(',').map(Number);
          camX = a[0] || 0; camZ = a[1] || 0; yaw = (a[2] || 0) * Math.PI / 180; pitch = (a[3] || 0) * Math.PI / 180;
          const h = Number.isFinite(a[4]) ? a[4] : 1.7;
          if (h < 0) {
            camY = h;
            dive = Math.max(dive, 1.6);
            fly = false;
          } else {
            camY = Math.max(fieldSample(world, camX, camZ), 0) + h;
            fly = true;
          }
        }
        if (env.spaceId === 7 && !qstr.has('at') && !qstr.has('sunview')) {
          const turn = num('dyaw'), tilt = num('dpitch');
          aimMoon();
          yaw += turn; pitch += tilt;
        }
        birdNear = num('bird');
        // fish=<species> frames one fish (fd under 1.6 m) or its school; calm stops them minding the camera;
        // warm runs the animals for that many seconds first.
        fishLife.calm = qstr.has('calm');
        // shark=wreck frames the rare sixgill wreck-emerge school; shark=basin the signature patrol.
        if (qstr.has('shark') && !qstr.has('fish')) {
          const wantWreck = qstr.get('shark') === 'wreck';
          let nth = 0;
          for (const s of fishLife.schools) {
            if (s.sp !== 16) continue;
            if (!!s.wreck === wantWreck) { qstr.set('fish', '16'); qstr.set('nth', String(nth)); break; }
            nth++;
          }
        }
        // dolphin frames a spinner pod (breach-capable cetacean). Pass warm= explicitly to catch a leap.
        // cave=1 / beauty snaps to Places key-9 framing; mouth/interior keep explicit poses.
        if (qstr.has('cave') && globalThis.__seaCave) {
          const want = qstr.get('cave');
          if (want === 'mouth' || want === 'interior') {
            const sc = globalThis.__seaCave;
            const pose = want === 'mouth' ? sc.approach : sc.interior;
            camX = pose.x; camZ = pose.z; yaw = pose.yaw; pitch = pose.pitch;
            const cf = sc.floorAt(camX, camZ);
            camY = (cf != null ? cf : fieldSample(world, camX, camZ)) + 1.45;
            dive = 0.45; fly = false; orbit = false; mode = 2;
            if (typeof snapCamFeel === 'function') snapCamFeel();
          } else if (typeof goSeaCave === 'function') {
            goSeaCave();
          }
        }
        if (qstr.has('dolphin') && !qstr.has('fish')) {
          const ds = fishLife.dolphinSp >= 0 ? fishLife.dolphinSp : -1;
          if (ds >= 0) {
            qstr.set('fish', String(ds));
            if (!qstr.has('fd')) qstr.set('fd', '8');
            if (!qstr.has('fup')) qstr.set('fup', '1.2');
          }
        }
        if (qstr.has('fish')) {
          const fs = fishLife.find(parseInt(qstr.get('fish'), 10) || 0, parseInt(qstr.get('nth') || '0', 10));
          if (fs) {
            fly = true;
            fishCam = { s: fs, i: parseInt(qstr.get('fi') || '0', 10), d: num('fd') || 0.5, turn: num('turn'), up: num('fup'), tilt: num('tilt'), a: null };
            camX = fs.cx; camY = fs.cy; camZ = fs.cz;
          }
        }
        const warmN = Math.min(Math.max(0, num('warm')), 8) * 20;
        for (let k = 0; k < warmN; k++) fishLife.update(0.05, time + k * 0.05, camX, camY, camZ);
        // shade=<height> stands the camera in the shadow of the nearest palm's crown, taken
        // to be that many metres up, so the light has to come through the fronds.
        if (qstr.has('shade')) {
          envStep(0, time, wp.mood[1], wp.mood[2], wp.dir, wp.amp);
          // The nearest palm whose shadow falls on dry land: a low sun throws it a long way.
          const D = scatter.data, az = Math.atan2(env.key[2], env.key[0]) + wp.sunAng, hl = Math.hypot(env.key[0], env.key[2]) / Math.max(env.key[1], 0.05);
          let bd = 1e9, bx = camX, bz = camZ;
          for (let i = 0; i < scatter.n; i++) if (palmIds.includes(scatter.kind[i])) {
            const o = i * ISTRIDE, t = ((num('shade') || 8.5) * D[o + 4] - 1.6) * hl, x = D[o] - Math.cos(az) * t, z = D[o + 2] - Math.sin(az) * t, d = Math.hypot(D[o] - camX, D[o + 2] - camZ);
            if (d < bd && fieldSample(world, x, z) > 0.6) { bd = d; bx = x; bz = z; }
          }
          camX = bx; camZ = bz; camY = fieldSample(world, camX, camZ) + 1.6;
          fly = true;
        }
        // bug=<kind> frames the nearest one from bd metres, in state bst if given; bwarm runs
        // the insects for that many seconds first so they are in the middle of something.
        if (qstr.has('bug')) {
          envStep(0, time, wp.mood[1], wp.mood[2], wp.dir, wp.amp);
          bugLife.calm = true;
          // bat=<n> first walks the camera to the n-th place that kind lives.
          const hab = bugLife.sites[(BUGS.find((b) => b.id === qstr.get('bug')) || BUGS[0]).site];
          if (qstr.has('bat') && hab.length) { const k = ((num('bat') * 37) % (hab.length / 5) | 0) * 5; camX = hab[k] + 1.5; camZ = hab[k + 2] + 1.5; camY = Math.max(fieldSample(world, camX, camZ), 0) + 1.6; }
          const bwarmN = Math.min(Math.max(0, num('bwarm') || 8), 12) * 30;
          for (let k = 0; k < bwarmN; k++) bugLife.update(1 / 30, time + k / 30, camX, camY, camZ);
          const st = qstr.has('bst') ? num('bst') : null;
          bugCam = { a: bugLife.find(qstr.get('bug'), st) || bugLife.find(qstr.get('bug'), null), d: num('bd') || 0.3, turn: num('turn'), up: num('fup'), tilt: num('tilt') };
          if (bugCam.a) { fly = true; if (qstr.has('hold')) { bugCam.a.t = 1e3; bugCam.a.pin = true; } }
        }
        if (qstr.has('birdsp') || qstr.has('bwarm')) {
          envStep(0, time, wp.mood[1], wp.mood[2], wp.dir, wp.amp);
          birdLife.calm = true;
          // Seed near the beach so shore/forest species wake around the shot.
          const warmX = beach.x, warmZ = beach.z, warmY = beach.h + 2;
          const warmN = Math.min(Math.max(0, num('bwarm') || 6), 12) * 30;
          for (let k = 0; k < warmN; k++) {
            bugLife.update(1 / 30, time + k / 30, warmX, warmY, warmZ);
            birdLife.update(1 / 30, time + k / 30, warmX, warmY, warmZ);
          }
          const id = qstr.get('birdsp') || 'tern';
          let a = birdLife.find(id, num('nth') || 0);
          if (!a) {
            // Force one agent of that species onto a home near the beach, then find it.
            const sp = BIRD_SPECIES.findIndex((b) => b.id === id);
            if (sp >= 0) {
              const cand = birdLife.agents.find((x) => x.sp === sp);
              if (cand) { birdLife.newHome(cand); cand.on = true; a = cand; }
            }
          }
          a = a || birdLife.nearest(warmX, warmY, warmZ);
          if (a) {
            fly = true;
            const back = num('bd') || 4;
            camX = a.x - Math.sin(a.yaw) * back;
            camZ = a.z + Math.cos(a.yaw) * back;
            camY = a.y + (num('fup') || 0.8);
            yaw = Math.atan2(a.x - camX, -(a.z - camZ));
            pitch = Math.atan2((a.y - camY), Math.hypot(a.x - camX, a.z - camZ)) + (num('tilt') || 0);
          }
        }
      }
      barEl.parentElement.hidden = true;
      statusEl.textContent = '';
    } else if (qstr.has('studio')) {
      dismissBootCover();
      document.body.classList.add('playing', 'studio');
      openOrbit();
      mode = 2;
      barEl.parentElement.hidden = true;
      statusEl.textContent = '';
      if (qstr.has('read')) pendingSplat = { x: targetX, z: targetZ, s: 0.5, r: 1.8 };
    }

    {
      // Anchor 3D FLIP patch to the starting camera shoreline, populate spectral ocean,
      // seed particles, and pre-warm surf waves so frame 1 shows active breaking waves.
      // Guard: a Metal validation / OOM during warm used to leave an opaque black canvas
      // with no fail UI (Pages report: black ~4s into load).
      try {
        shoreSim.syncCamera(camX, camY, camZ, Math.sin(yaw), -Math.cos(yaw), true);
        window.__fluidStats = { ...shoreSim.getStats(), oceanCascades: 3, oceanGrid: `${OCEAN_N}x${OCEAN_N}`, gpuMs: 0 };
        const seedEnc = device.createCommandEncoder();
        ocean.encode(seedEnc, 0.0, 1.0, OCEAN_CHOP);
        shoreSim.seed(seedEnc);
        device.queue.submit([seedEnc.finish()]);
        // Software adapters (SwiftShader CI) OOM/destroy under a full 24-step FLIP warm.
        // Keep a short warm so frame-1 still has breaking water; Mac/hardware keeps full warm.
        const warmSteps = !NO.shoresim && !NO.water && shoreSim.isEnabled()
          ? (softFallback ? (READ ? 10 : 6) : (READ ? 32 : 24))
          : 0;
        for (let i = 0; i < warmSteps; i++) {
          const wEnc = device.createCommandEncoder();
          const tW = time - (warmSteps - i) * 0.032;
          if (i % 4 === 0) ocean.encode(wEnc, tW, 1.0, OCEAN_CHOP);
          encodeCoast(wEnc, tW, 0.032, true);
          shoreSim.encode(wEnc, tW, 0.032);
          device.queue.submit([wEnc.finish()]);
        }
      } catch (warmErr) {
        console.error(warmErr);
        window.__gpuerr = 'shore-warm ' + ((warmErr && warmErr.message) || warmErr);
        fail('Shore fluid failed to start. Try Surf Off or ?q=lite, then reload.\n' + ((warmErr && warmErr.message) || warmErr));
      }
    }

    const back = window.__gpuRecovered;
    if (back && back.cam && back.cam.length >= 5 && !qstr.has('shot') && !qstr.has('studio') && !qstr.has('read')) {
      const c = back.cam;
      if (c.every(Number.isFinite)) {
        camX = c[0]; camY = c[1]; camZ = c[2]; yaw = c[3]; pitch = c[4];
        fly = !!back.fly;
        if (back.mode === 2) {
          mode = 2;
          dismissBootCover();
          document.body.classList.add('playing');
          goEl.hidden = false;
          statusEl.textContent = '';
          if (barEl.parentElement) barEl.parentElement.hidden = true;
          hintEl.textContent = 'Restored';
          showHint = 4;
          hintEl.classList.add('show');
        }
      }
    }

    scheduleFrame();
  } catch (err) {
    console.error(err);
    fail((err && err.stack) || String(err));
  }
}

main();
