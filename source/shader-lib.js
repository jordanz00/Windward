// Shared frame, field, lighting, and material WGSL.
// Assembled by shaderCode. The WGSL text is the same shader the page already compiled.
function shaderLibWgsl(c) {
  const res = c.res, span = c.span, wgrid = c.wgrid, samples = c.samples;
  const texel = c.texel, edgeGain = c.edgeGain, deferred = c.deferred, aces = c.aces;
  return `// Photorealism P0-A lighting contract (docs/photorealism-rendering-audit.md §10).
// Photorealism Phase 1 — unified dielectric Material + presets (docs/photorealism-material-library.md).
// Frame lighting units — linear HDR scene energy unless noted. Written by envWrite + fillCam.
//   sunDir / sunCol  key illuminant direction + radiance (env.key / keyCol * water sunK)
//   exposure         display exposure; applied only inside tonemap() via present()
//   amb.rgb / amb.w  hemispheric fill + relative ground luminance (env.gnd)
//   day.rgb / day.w  open-ground illuminant vs noon ref; low-sun chroma preserve (env.low)
//   lit.x / lit.y    water sun / sky energy scales (wp.sun / wp.sky); lit.z wave layer budget
//   disc.rgb         sky-bake solar disc (same air-path clock as sunCol)
//   mat.xyzw         WATER optics only (rough/refl/refr/alpha) — not surface Material presets
// Albedo/vertex RGB is look-space authored for this filmic grade — NOT calibrated baseColor.
struct Frame {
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
  waves: array<vec4<f32>, 8>,
  steep: array<vec4<f32>, 2>,
  ctrl: vec4<f32>,
  mat: vec4<f32>,
  lit: vec4<f32>,
  deepC: vec4<f32>,
  shalC: vec4<f32>,
  ripO: vec4<f32>,
  mood: vec4<f32>,
  shadowVP: mat4x4<f32>,
  nearVP: mat4x4<f32>,
  amb: vec4<f32>,
  sunTrue: vec4<f32>,
  moon: vec4<f32>,
  wind: vec4<f32>,
  windOff: vec4<f32>,
  wx: vec4<f32>,
  disc: vec4<f32>,
  day: vec4<f32>,
  cldA: vec4<f32>,
  cldB: vec4<f32>,
  cldC: vec4<f32>,
  skyS: vec4<f32>,
  skyD: vec4<f32>,
  cldE: vec4<f32>,
  bolt: vec4<f32>,
  boltB: vec4<f32>,
  astro: vec4<f32>,
  astroB: vec4<f32>,
  astroC: vec4<f32>,
  grassFade: f32,
  cloudOwn: f32,
  uwDebug: f32,
  // Frame-loop dyn costPace (0–3). Blit sheds contact-shadow / GTAO under load.
  dynPace: f32,
  body: array<vec4<f32>, 8>,
  // Cetacean breach contacts: xyz = (x, birthTime, z), w = signed force (exit < 0, enter > 0).
  splash: array<vec4<f32>, 8>,
  prevVP: mat4x4<f32>,
  postFlags: f32,
  postPad0: f32,
  postPad1: f32,
  postPad2: f32,
}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var htex: texture_2d<f32>;
@group(0) @binding(2) var ripTex: texture_2d<f32>;
@group(0) @binding(3) var shadowMap: texture_depth_2d;
@group(0) @binding(4) var shadowSamp: sampler_comparison;
struct ShoreU {
  origin: vec2<f32>,
  dx: f32,
  nx: f32,
  along: vec2<f32>,
  sea: vec2<f32>,
  time: f32,
  dt: f32,
  amp: f32,
  spd: f32,
  dir: f32,
  nz: f32,
  frq: f32,
  pad: f32,
  waves: array<vec4<f32>, 4>,
  steep: vec4<f32>,
}
@group(0) @binding(5) var<uniform> SH: ShoreU;
@group(0) @binding(6) var shoreTex: texture_2d<f32>;
@group(0) @binding(7) var shoreWet: texture_2d<f32>;
@group(0) @binding(8) var skyMap: texture_2d_array<f32>;
@group(0) @binding(9) var skySamp: sampler;
@group(0) @binding(10) var shadowNear: texture_depth_2d;
@group(0) @binding(11) var cshMap: texture_2d<f32>;
@group(0) @binding(12) var<storage, read> starCat: array<vec4<f32>>;
@group(0) @binding(13) var oceanArr: texture_2d_array<f32>;
${COAST_GRID_WGSL}
@group(0) @binding(14) var<storage, read> coastFlow: array<vec4<f32>>;
@group(0) @binding(15) var<storage, read> coastTopo: array<vec4<f32>>;
@group(0) @binding(16) var<uniform> CGRID: CoastGrid;
// Load-baked sand and rock maps. Terrain and mesh pipelines bind these; other
// passes keep the shorter geo layout and never sample them.
@group(0) @binding(17) var sandAlb: texture_2d<f32>;
@group(0) @binding(18) var sandNrm: texture_2d<f32>;
@group(0) @binding(19) var rockAlb: texture_2d<f32>;
@group(0) @binding(20) var rockNrm: texture_2d<f32>;
@group(0) @binding(21) var pbrSamp: sampler;

@group(1) @binding(0) var sceneTex: texture_2d<f32>;
@group(1) @binding(1) var sceneDepth: texture_depth_${samples > 1 ? 'multisampled_' : ''}2d;
@group(1) @binding(2) var reflTex: texture_2d<f32>;
@group(1) @binding(3) var reflSamp: sampler;
@group(1) @binding(5) var fluidZTex: texture_2d<f32>;
@group(1) @binding(6) var fluidAttrTex: texture_2d<f32>;
@group(1) @binding(7) var airTex: texture_2d<f32>;
@group(1) @binding(8) var histTex: texture_2d<f32>;
@group(1) @binding(16) var velTex: texture_2d<f32>;
@group(1) @binding(13) var cloudTex: texture_2d<f32>;
@group(1) @binding(14) var fluidThickTex: texture_2d<f32>;
@group(1) @binding(4) var gNrmTex: texture_2d<f32>;
@group(1) @binding(15) var gAlbedoTex: texture_2d<f32>;
@group(1) @binding(8) var noiseTex: texture_3d<f32>;
@group(1) @binding(9) var nSamp: sampler;
@group(1) @binding(10) var wxMap: texture_2d<f32>;
@group(1) @binding(11) var cshBake: texture_2d<f32>;
@group(1) @binding(12) var skyBase: texture_2d_array<f32>;

const SPAN: f32 = ${span.toFixed(1)};
const ORIGIN: f32 = ${(-span).toFixed(1)};
const HRES: i32 = ${res | 0};
const TEXEL: f32 = ${texel.toFixed(5)};
const PI: f32 = 3.14159265;
const G: f32 = 9.81;
const DEFERRED: bool = ${deferred ? 'true' : 'false'};
// AgX stays the display curve. ?aces=1 compiles the Hill fit in beside it.
const ACES_ON: bool = ${aces ? 'true' : 'false'};
// Sky and the cleared buffer write depth 1. near 0.08 / far 36000 puts the
// aerial place (~420 m) at depth ~0.99981. A 0.9995 cut is only ~159 m, so
// deferred lighting returned the sky copy and the island vanished.
// Geometry stays geometry out through the fly ceiling.
const SKY_DEPTH: f32 = 0.999999;
// F.postFlags bits: 1 TAA, 2 FXAA, 4 bloom, 8 temporal denoise, 16 FSR, 32 SMAA, 64 Hi-Z SSR. Default on; ?taa=0 and the matching flags clear a bit.
fn postBit(bit: u32) -> bool {
  return (u32(F.postFlags + 0.5) & bit) != 0u;
}
struct GBuf {
  @location(0) albedo: vec4<f32>,
  @location(1) nrm: vec4<f32>,
  @location(2) vel: vec4<f32>,
}
fn octEncode(nIn: vec3<f32>) -> vec2<f32> {
  let n = nIn / max(abs(nIn.x) + abs(nIn.y) + abs(nIn.z), 1e-5);
  var p = n.xy;
  if (n.z < 0.0) {
    p = (vec2<f32>(1.0) - abs(n.yx)) * vec2<f32>(select(-1.0, 1.0, n.x >= 0.0), select(-1.0, 1.0, n.y >= 0.0));
  }
  return p * 0.5 + vec2<f32>(0.5);
}
fn octDecode(e: vec2<f32>) -> vec3<f32> {
  let f = e * 2.0 - vec2<f32>(1.0);
  var n = vec3<f32>(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  let t = sat(-n.z);
  n.x += select(t, -t, n.x >= 0.0);
  n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
fn gbufOf(alb: vec3<f32>, n: vec3<f32>, leaf: f32, gloss: f32, wet: f32) -> GBuf {
  var o: GBuf;
  o.albedo = vec4<f32>(alb, leaf);
  o.nrm = vec4<f32>(octEncode(normalize(n)), gloss, wet);
  o.vel = vec4<f32>(0.0);
  return o;
}
fn gbufLit(col: vec3<f32>) -> GBuf {
  var o: GBuf;
  o.albedo = vec4<f32>(col, -1.0);
  o.nrm = vec4<f32>(0.5, 0.5, 0.0, 0.0);
  o.vel = vec4<f32>(0.0);
  return o;
}
// Screen-space motion from the previous object position. w = 1 marks a written vector.
fn screenVel(world: vec3<f32>, prevWorld: vec3<f32>) -> vec4<f32> {
  let c0 = F.viewProj * vec4<f32>(world, 1.0);
  let c1 = F.prevVP * vec4<f32>(prevWorld, 1.0);
  if (c0.w <= 1e-4 || c1.w <= 1e-4) { return vec4<f32>(0.0); }
  let uv0 = vec2<f32>(c0.x / c0.w * 0.5 + 0.5, 0.5 - c0.y / c0.w * 0.5);
  let uv1 = vec2<f32>(c1.x / c1.w * 0.5 + 0.5, 0.5 - c1.y / c1.w * 0.5);
  return vec4<f32>(uv0 - uv1, 0.0, 1.0);
}
// Vertex sway reads this clock. Fragments leave it unset and keep F.time.
var<private> windClock: f32 = -1.0;
// Screen-space normal variance; set by landSpecRoughAA() before discard / early return.
var<private> specRoughAdd: f32 = 0.0;
fn landSpecRoughAA(nrm: vec3<f32>) {
  let n = normalize(nrm);
  let nDx = dpdx(n);
  let nDy = dpdy(n);
  specRoughAdd = min(0.5 * (dot(nDx, nDx) + dot(nDy, nDy)), 0.18);
}
fn windTime() -> f32 {
  return select(F.time, windClock, windClock >= 0.0);
}
fn frameDt() -> f32 {
  return clamp(F.postPad2, 0.0, 0.05);
}

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn pow5(x: f32) -> f32 { let c = sat(x); let c2 = c * c; return c2 * c2 * c; }

fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn hash22(p: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(hash21(p), hash21(p + vec2<f32>(41.3, 17.9)));
}
fn n2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x),
             mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x), u.y);
}

fn hash31(p: vec3<f32>) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
fn n3(p: vec3<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let e = vec2<f32>(0.0, 1.0);
  return mix(
    mix(mix(hash31(i), hash31(i + e.yxx), u.x), mix(hash31(i + e.xyx), hash31(i + e.yyx), u.x), u.y),
    mix(mix(hash31(i + e.xxy), hash31(i + e.yxy), u.x), mix(hash31(i + e.xyy), hash31(i + e.yyy), u.x), u.y), u.z);
}

struct ShoreS {
  h: f32,
  vel: vec2<f32>,
  foam: f32,
  wet: f32,
  bed: f32,
  inside: f32,
  eta: f32,
}
// band unless the water really is all foam.
fn laceCell(p: vec2<f32>, t: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  var d1 = 9.0;
  var d2 = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2<f32>(f32(x), f32(y));
      let h = vec2<f32>(hash21(i + g), hash21(i + g + vec2<f32>(17.3, 5.1)));
      let o = 0.5 + 0.42 * sin(vec2<f32>(t * 0.85 + h.y * 1.7, t * 1.15 + h.x * 2.1) + 6.2831853 * h);
      let r = g + o - f;
      let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  return sqrt(d2) - sqrt(d1);
}
fn foamCover(xz: vec2<f32>, dens: f32, foot: f32) -> f32 {
  if (dens <= 0.01) { return 0.0; }
  let d = sat(dens);
  let flow = vec2<f32>(n2(xz * 0.07 + vec2<f32>(F.time * 0.028, 1.0)), n2(xz * 0.07 + vec2<f32>(4.0, F.time * 0.019))) - 0.5;
  let gust = vec2<f32>(n2(xz * 0.22 + F.windOff.xy * 0.4), n2(xz * 0.22 + vec2<f32>(8.0, 3.0))) - 0.5;
  let bend = vec2<f32>(n2(xz * 1.15 + flow * 2.2 + vec2<f32>(0.0, F.time * 0.05)), n2(xz * 1.15 + vec2<f32>(9.1, 4.3))) - 0.5;
  let bend2 = vec2<f32>(n2(xz * 3.9 + vec2<f32>(2.0, 7.0) + F.time * 0.03), n2(xz * 3.9 + vec2<f32>(5.5, 1.5))) - 0.5;
  let q = xz + flow * 0.7 + gust * 0.35 + bend * 1.05 + bend2 * 0.28;
  let e3 = laceCell(q * 0.72 + vec2<f32>(1.1, 0.4), F.time * 0.18);
  let e2 = laceCell(q * 1.55 + vec2<f32>(3.7, 1.1), F.time * 0.42);
  let e1 = laceCell(q * 6.8 + bend * 2.4, F.time * 0.95);
  let e0 = laceCell(q * 14.0 + gust * 3.0, F.time * 1.55);
  let t2 = pow(d, 1.15) * 1.08;
  let w2 = clamp(foot * 1.55, 0.04, 0.26);
  let field = e2 + (e1 - 0.26) * 0.32 + (e3 - 0.18) * 0.22 + (e0 - 0.3) * 0.12;
  let sharp = 1.0 - smoothstep(t2 - w2, t2 + w2 * 1.15, field);
  let ribbon = mix(sharp, sat(pow(d, 1.45) * 1.15), smoothstep(0.22, 0.85, foot * 1.7));
  let fineW = sat(foot * 7.0 + 0.2);
  let age = 0.55 + 0.45 * n2(q * 2.4 + vec2<f32>(F.time * 0.11, 6.0));
  let bubbles = mix(0.72 + 0.28 * smoothstep(0.0, 0.28, e1) * age, 0.94, fineW);
  let frag = smoothstep(0.02, 0.2, d) * (0.48 + 0.52 * smoothstep(0.1, 0.58, e3 + 0.45));
  let edgeSoft = 0.82 + 0.18 * smoothstep(0.05, 0.35, e2);
  return sat(ribbon * bubbles * edgeSoft) * frag;
}

fn shoreFetch(xz: vec2<f32>) -> ShoreS {
  var o: ShoreS;
  o.h = 0.0; o.vel = vec2<f32>(0.0); o.foam = 0.0; o.wet = 0.0; o.bed = 0.0; o.inside = 0.0; o.eta = 0.0;
  let d = xz - SH.origin;
  let fi = dot(d, SH.along) / SH.dx - 0.5;
  let fj = dot(d, SH.sea) / SH.dx - 0.5;
  if (fi < -0.5 || fj < -0.5 || fi > SH.nx - 0.5 || fj > SH.nz - 0.5) { return o; }
  let x0 = clamp(i32(floor(fi)), 0, i32(SH.nx) - 2);
  let z0 = clamp(i32(floor(fj)), 0, i32(SH.nz) - 2);
  let x1 = x0 + 1;
  let z1 = z0 + 1;
  let f = fract(vec2<f32>(clamp(fi, 0.0, SH.nx - 1.001), clamp(fj, 0.0, SH.nz - 1.001)));
  let a = textureLoad(shoreTex, vec2<i32>(x0, z0), 0);
  let b = textureLoad(shoreTex, vec2<i32>(x1, z0), 0);
  let c = textureLoad(shoreTex, vec2<i32>(x0, z1), 0);
  let d4 = textureLoad(shoreTex, vec2<i32>(x1, z1), 0);
  let s = mix(mix(a, b, f.x), mix(c, d4, f.x), f.y);
  let wa = textureLoad(shoreWet, vec2<i32>(x0, z0), 0);
  let wb = textureLoad(shoreWet, vec2<i32>(x1, z0), 0);
  let wc = textureLoad(shoreWet, vec2<i32>(x0, z1), 0);
  let wd = textureLoad(shoreWet, vec2<i32>(x1, z1), 0);
  let w = mix(mix(wa, wb, f.x), mix(wc, wd, f.x), f.y);
  o.h = max(s.x, 0.0);
  o.vel = s.yz;
  o.foam = s.w;
  // Residue left after the sheet retreats. Visible while the sand is still bare.
  let stranded = w.z * (1.0 - smoothstep(0.0, 0.05, max(s.x, 0.0)));
  o.foam = max(o.foam, stranded);
  o.wet = max(w.x, w.z * 0.55);
  o.bed = w.y;
  // 0 on the grid rim, 1 a few metres in, so the sheet can ease into the open sea.
  let edge = min(min(fi, fj), min(SH.nx - 1.0 - fi, SH.nz - 1.0 - fj));
  o.inside = smoothstep(1.0, 16.0, edge);
  o.eta = o.bed + o.h;
  return o;
}
fn texel4(i: vec2<i32>) -> vec4<f32> { return textureLoad(htex, i, 0); }

fn coastOwnership(distance: f32, bed: f32) -> f32 {
  if (CGRID.enabled == 0u) { return 0.0; }
  return smoothstep(-14.0, -5.0, distance) * (1.0 - smoothstep(11.0, 34.0, distance))
    * (1.0 - smoothstep(1.0, 3.0, bed));
}
fn coastRead(xz: vec2<f32>) -> vec4<f32> {
  let t = coastCoord(CGRID, xz);
  let p = vec2<i32>(floor(t));
  let f = fract(t);
  let a = coastFlow[coastIndex(CGRID, p)];
  let b = coastFlow[coastIndex(CGRID, p + vec2<i32>(1, 0))];
  let c = coastFlow[coastIndex(CGRID, p + vec2<i32>(0, 1))];
  let d = coastFlow[coastIndex(CGRID, p + 1)];
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn coastSurfaceCell(ip: vec2<i32>) -> vec2<f32> {
  let i = coastIndex(CGRID, ip);
  let h = coastFlow[i].x;
  return vec2<f32>(coastTopo[i].x + h, h);
}
// Height and slope from the same world-grid footprint. Limit the normal on
// a wet/dry front so an exposed, steep piece of beach doesn't become a water normal.
fn coastSurface(xz: vec2<f32>) -> vec4<f32> {
  let t = coastCoord(CGRID, xz);
  let p = vec2<i32>(floor(t));
  let f = fract(t);
  let a = coastSurfaceCell(p);
  let b = coastSurfaceCell(p + vec2<i32>(1, 0));
  let c = coastSurfaceCell(p + vec2<i32>(0, 1));
  let d = coastSurfaceCell(p + 1);
  let v = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  let slope = vec2<f32>(mix(b.x - a.x, d.x - c.x, f.y), mix(c.x - a.x, d.x - b.x, f.x)) / CGRID.cell;
  return vec4<f32>(v, clamp(slope, vec2<f32>(-0.85), vec2<f32>(0.85)));
}

// Returns vec4(bed, scale, sDist, shoreExp) from the whole-island rgba32float height & coast SDF texture.
fn sampleCoast(xz: vec2<f32>) -> vec4<f32> {
  let u = (xz.x - ORIGIN) / (SPAN * 2.0) * f32(HRES - 1);
  let v = (xz.y - ORIGIN) / (SPAN * 2.0) * f32(HRES - 1);
  if (u < 0.0 || v < 0.0 || u >= f32(HRES - 1) || v >= f32(HRES - 1)) { return vec4<f32>(-26.0, 1.0, 260.0, 1.0); }
  let ip = vec2<i32>(floor(vec2<f32>(u, v)));
  let f = fract(vec2<f32>(u, v));
  let ab = mix(texel4(ip), texel4(ip + vec2<i32>(1, 0)), f.x);
  let cd = mix(texel4(ip + vec2<i32>(0, 1)), texel4(ip + vec2<i32>(1, 1)), f.x);
  return mix(ab, cd, f.y);
}

fn sampleField(xz: vec2<f32>) -> vec2<f32> {
  return sampleCoast(xz).xy;
}

// Smooth unit seaward normal at any point around the 360-degree island shoreline.
fn coastNormal(xz: vec2<f32>) -> vec2<f32> {
  let gx = sampleCoast(xz + vec2<f32>(TEXEL, 0.0)).z - sampleCoast(xz - vec2<f32>(TEXEL, 0.0)).z;
  let gz = sampleCoast(xz + vec2<f32>(0.0, TEXEL)).z - sampleCoast(xz - vec2<f32>(0.0, TEXEL)).z;
  let len = length(vec2<f32>(gx, gz));
  if (len < 1e-4) { return vec2<f32>(-1.0, 0.0); }
  return vec2<f32>(gx, gz) / len;
}

fn shoulder(x: vec3<f32>) -> vec3<f32> {
  let a = x * (2.51 * x + 0.03);
  let b = x * (2.43 * x + 0.59) + 0.14;
  let s = a / b;
  // Earlier / stronger roll-off — cinematography highlight shoulder (still Narkowicz family).
  return s / (1.0 + max(s - 0.91, vec3<f32>(0.0)) * 0.70);
}
// AgX (Sobotka / Blender matrices, iolite polynomial). Linear in, display-linear out.
// Holds hue on the solar disc better than the Narkowicz shoulder. Look UNVERIFIED.
fn agxCurve(v: vec3<f32>) -> vec3<f32> {
  let x2 = v * v;
  let x4 = x2 * x2;
  // Three.js / Blender default contrast approximation.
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
  // The curve alone is AgX's flat log base, which prints as haze. This is its look step
  // (slope, power, saturation), set between the published base and "punchy" looks.
  mapped = pow(max(mapped * 1.11, vec3<f32>(0.0)), vec3<f32>(1.17));
  let grey = dot(mapped, vec3<f32>(0.2126, 0.7152, 0.0722));
  mapped = vec3<f32>(grey) + (mapped - vec3<f32>(grey)) * 1.16;
  mapped = rec709 * pow(max(outset * mapped, vec3<f32>(0.0)), vec3<f32>(2.2));
  return clamp(mapped, vec3<f32>(0.0), vec3<f32>(1.0));
}
// Hill fit of ACES (BakingLab). Columns are the published row matrices.
// Used only when ACES_ON. AgX remains the default curve.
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
// AgX shoulder + cine split. Exposure = F.exposure. Not a Look PASS.
fn tonemap(c: vec3<f32>) -> vec3<f32> {
  let x = max(c, vec3<f32>(0.0)) * F.exposure;
  var soft = agxTonemap(x);
  if (ACES_ON) { soft = acesHill(x); }
  if (F.day.w > 0.0) {
    let m = max(max(x.r, x.g), max(x.b, 1e-5));
    // Preserve golden-hour chroma through the shoulder (BB-G01 intent).
    var shoulder = agxTonemap(vec3<f32>(m)).x;
    if (ACES_ON) { shoulder = acesHill(vec3<f32>(m)).x; }
    soft = mix(soft, x * (shoulder / m), 0.42 * F.day.w);
  }
  let luma = dot(soft, vec3<f32>(0.2126, 0.7152, 0.0722));
  // Split toning: warm crushed shadows / cooler highlights (cinematographer print).
  // It leaves black alone. Added to black, the warm shadow is an olive cast over the night.
  let shadow = soft + vec3<f32>(0.010, 0.005, -0.012) * (1.0 - smoothstep(0.0, 0.20, luma)) * smoothstep(0.0, 0.05, luma);
  let hi = shadow - vec3<f32>(0.012, 0.006, -0.016) * smoothstep(0.52, 0.92, luma);
  let lift = hi + (hi - vec3<f32>(luma)) * 0.04;
  let contrast = mix(lift, lift * lift * (3.0 - 2.0 * lift), 0.18);
  let mid = smoothstep(0.04, 0.18, luma) * (1.0 - smoothstep(0.52, 0.9, luma));
  let photo = mix(contrast, vec3<f32>(dot(contrast, vec3<f32>(0.2126, 0.7152, 0.0722))), mid * 0.09);
  return pow(clamp(photo, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(0.4545));
}
// PRODUCTION display grade. Linear HDR in → display-referred out (vignette / mid sat / UW).
// Production swapchain exits must call present() once, in fsPresent. Debug uwDebug bands may use tonemap-only
// or raw linear — those call sites are labeled NON-PRODUCTION so the grade cannot silently drift.
fn present(linear: vec3<f32>, frag: vec2<f32>) -> vec3<f32> {
  // Photorealism P0-C: UW HDR lift stays modest (0.11) so caustic peak * present()
  // stays coherent with the surface Fresnel window (1 - F_water) after column absorption.
  var hdr = linear * (1.0 + 0.11 * F.under);
  let hi = max(max(hdr.r, hdr.g), hdr.b);
  // Higher knee + quieter gain — bloom only on true specular peaks (cine restraint).
  hdr += hdr * sat((hi - 1.28) * 0.55) * 0.13;
  var col = tonemap(hdr);
  let uv = frag / max(F.res, vec2<f32>(1.0));
  let rad = length(uv - 0.5);
  // Soft cinema vignette — frames the island without crushing corners.
  col *= 1.0 - smoothstep(0.45, 0.96, rad) * 0.12;
  let midL = dot(col, vec3<f32>(0.2126, 0.7152, 0.0722));
  col = mix(col, col + (col - vec3<f32>(midL)) * 0.08, smoothstep(0.07, 0.5, midL) * (1.0 - smoothstep(0.62, 0.95, midL)));
  let ukB = underK();
  if (ukB > 0.01) {
    col *= mix(1.0, mix(1.0, 0.68, sat(rad * 1.4)), ukB);
  }
  // Triangular dither after the display encode. Breaks 8-bit sky banding.
  let n0 = fract(sin(dot(frag, vec2<f32>(12.9898, 78.233))) * 43758.5453);
  let n1 = fract(sin(dot(frag, vec2<f32>(39.3468, 11.135))) * 24634.6345);
  col += vec3<f32>((n0 + n1 - 1.0) / 255.0);
  return clamp(col, vec3<f32>(0.0), vec3<f32>(1.0));
}

${skyWGSL()}
const W_SIG = vec3<f32>(0.052, 0.023, 0.018);
const W_KD = vec3<f32>(0.078, 0.022, 0.014);
const W_COL = vec3<f32>(0.12, 0.58, 0.86);
fn waterFogIn(ro: vec3<f32>, rd: vec3<f32>, dist: f32) -> vec3<f32> {
  let a = W_SIG - W_KD * rd.y;
  let I = (1.0 - exp(-a * dist)) / max(a, vec3<f32>(1e-4));
  let mu = max(dot(rd, F.sunDir), 0.0);
  let m2 = mu * mu;
  let phase = 1.22 + 0.3 * m2 * m2;
  let lit = mix(0.5, 1.0, cloudShade(ro.xz, ro.y)) * max(F.lit.y, 0.0);
  return W_COL * W_SIG * exp(W_KD * min(ro.y, 0.0)) * I * phase * lit * F.day.rgb;
}
fn waterHaze(dy: f32) -> vec3<f32> {
  let rd = normalize(vec3<f32>(0.02, dy, 1.0));
  return waterFogIn(F.camPos, rd, 120.0);
}
fn sunEUnder(y: f32) -> vec3<f32> {
  let Lw = sunUnder();
  return F.sunCol * exp(W_KD * (min(y, 0.0) / max(Lw.y, 0.12)))
    * (0.5 + 0.5 * sat(-y / 30.0)) * max(F.lit.y, 0.0) * F.day.rgb
    * mix(0.55, 1.0, cloudShade(F.camPos.xz, 0.0));
}
// AG amb: open-water skylight fill on a surface normal.
fn waterAmbAG(p: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
  let up = n.y * 0.5 + 0.5;
  return W_COL * exp(W_KD * min(p.y, 0.0) * 1.2)
    * (0.24 + 0.76 * up * up) * 1.25 * (0.55 + 0.45 * sat(-p.y / 30.0))
    + vec3<f32>(0.003, 0.010, 0.016);
}
// AG side: horizontal faces pick up more volume scatter.
fn waterSideAG(p: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
  return W_COL * exp(W_KD * min(p.y, 0.0)) * (1.0 - abs(n.y)) * 0.65
    * (0.4 + 0.6 * sat(-p.y / 22.0));
}
fn waterFill(depth: f32) -> vec3<f32> {
  return sunEUnder(-depth) * 0.42 * F.under * sat(depth * 3.0);
}
// dy is how far the ray climbs.
fn airKeep(dist: f32, dy: f32) -> vec3<f32> {
  let ha = max(F.camPos.y, 0.0) * 0.001;
  let hb = max(F.camPos.y + dy, 0.0) * 0.001;
  let t = dist * 0.001;
  let humid = sat(F.wx.w);
  // Clearer photographic air on fair days — less milk on the horizon / ridges.
  let slope = abs(dy) / max(dist, 1e-3);
  let level = smoothstep(0.35, 0.05, slope);
  let veil = (0.11 * humid * humid + 1.05 * sat(F.wx.z) + 2.9 * F.wx.x + 0.09 * sat(F.day.w))
    * layerMean(ha, hb, 0.16) * mix(1.0, 0.42, sat(F.sunTrue.w)) * mix(0.28, 1.0, level);
  return pathKeep(t, ha, hb) * exp(-t * veil);
}
fn airMix(col: vec3<f32>, dir: vec3<f32>, dist: f32) -> vec3<f32> {
  let keep = airKeep(dist, dir.y * dist);
  // Hillaire 2020-style isotropic multiple scatter — restrained for cinema clarity.
  let ms = 1.0 + 0.11 * (1.0 - keep) * max(F.sunDir.y, 0.0);
  let marched = col * keep + hazeColor(dir) * (1.0 - keep) * ms;
  // Aerial-perspective LUT: four distance slices, same sky direction as the panorama.
  let slice = clamp(dist / 6000.0, 0.0, 3.0);
  let s0 = i32(floor(slice));
  let s1 = min(s0 + 1, 3);
  // Aerial slices live on ocean-array layers 13..16 so the geo group stays inside 16 sampled textures.
  let ap0 = textureSampleLevel(oceanArr, skySamp, skyUV(dir), 13 + s0, 0.0);
  let ap1 = textureSampleLevel(oceanArr, skySamp, skyUV(dir), 13 + s1, 0.0);
  let ap = mix(ap0, ap1, fract(slice));
  let lutAir = col * ap.a + ap.rgb;
  // Keep the authored haze as the base. The LUT adds the distance-dependent inscatter.
  return mix(marched, lutAir, 0.42 * smoothstep(40.0, 280.0, dist));
}
fn underK() -> f32 { return smoothstep(0.04, 0.88, F.under); }
fn applyFog(col: vec3<f32>, world: vec3<f32>) -> vec3<f32> {
  let d = world - F.camPos;
  let dist = length(d);
  let rd = d / max(dist, 1e-3);
  let air = airMix(col, rd, dist);
  let uk = underK();
  if (uk < 0.001) { return air; }
  let camDeep = max(-F.camPos.y, 0.0);
  let depthFog = mix(0.95, 1.85, sat(camDeep / 14.0)) * mix(0.9, 1.3, sat(F.camDamp));
  let keep = exp(-W_SIG * dist * depthFog) * smoothstep(280.0, 160.0, dist);
  var haze = waterFogIn(F.camPos, rd, dist) * (0.55 + 0.45 * sat(exp(-dist * 0.02)));
  haze = mix(haze, haze * vec3<f32>(0.5, 0.75, 1.2), sat(camDeep / 12.0));
  // Deep-only biolum veil in the fog integral (abyss band).
  let bio = smoothstep(8.0, 16.0, camDeep) * uk * (0.025 + 0.04 * n2(rd.xz * 3.0 + F.time * 0.05));
  haze += vec3<f32>(0.04, 0.2, 0.32) * bio;
  // No 25 m floor() tiles. They turned on at eye y = -11 (cam.xz * 0.08 +
  // horizontal offset * 0.04) and drew flat rectangles on the surface when
  // looking up. The veil above has no cell edge. Shallow of -11 m is unchanged.
  let wet = col * keep + haze;
  return mix(air, wet, uk);
}

fn sunUnder() -> vec3<f32> {
  let h = F.sunDir.xz * 0.75;
  return vec3<f32>(h.x, sqrt(1.0 - dot(h, h)), h.y);
}
fn caustic(p: vec3<f32>, foot: f32) -> vec3<f32> {
  return uwCaustic(p, foot);
}

// Open-ocean rock geology (mirrors island.js seaFloorRock via n2 ridged approx).
fn seaFloorRockProc(xz: vec2<f32>) -> f32 {
  let w = xz + vec2<f32>(
    (n2(xz * 0.0041 + vec2<f32>(9.1, 2.7)) - 0.5) * 28.0,
    (n2(xz * 0.0037 + vec2<f32>(1.4, 6.3)) - 0.5) * 28.0
  );
  let r1 = 1.0 - abs(n2(w * 0.0095 + vec2<f32>(1.7, 0.0)) * 2.0 - 1.0);
  let r2 = 1.0 - abs(n2(w * 0.028 + vec2<f32>(2.1, 0.4)) * 2.0 - 1.0);
  let r2b = 1.0 - abs(n2(w * 0.055 + vec2<f32>(0.9, 2.2)) * 2.0 - 1.0);
  let r3 = 1.0 - abs(n2(w * 0.12 + vec2<f32>(0.6, 1.9)) * 2.0 - 1.0);
  var rock = (r1 * r1 - 0.42) * 2.9 + (n2(w * 0.0062 + vec2<f32>(4.2, 0.8)) - 0.5) * 2.05;
  rock += (r2 * r2 - 0.45) * 2.35 + (r2b * r2b - 0.48) * 1.55;
  rock += (n2(w * 0.045 + vec2<f32>(3.3, 0.0)) - 0.5) * 1.25;
  rock += (n2(w * 0.07 + vec2<f32>(8.4, 1.1)) - 0.5) * 0.95;
  rock += (n2(w * 0.092 + vec2<f32>(4.7, 2.6)) - 0.5) * 0.85;
  rock += (r3 * r3 - 0.5) * 0.95 + (n2(w * 0.32 + vec2<f32>(5.0, 0.0)) - 0.5) * 0.38;
  rock += (n2(w * 0.21 + vec2<f32>(1.3, 7.2)) - 0.5) * 0.42;
  rock += (n2(w * 0.18 + vec2<f32>(2.2, 0.4)) - 0.5) * 1.15;
  rock += (n2(w * 0.26 + vec2<f32>(6.1, 3.8)) - 0.5) * 0.85;
  rock += (n2(w * 0.38 + vec2<f32>(0.7, 4.4)) - 0.5) * 0.55;
  rock += (n2(w * 0.47 + vec2<f32>(3.9, 1.2)) - 0.5) * 0.35;
  // Secondary warp — fault scarps + block shelves + soft grit + province tilt.
  let s = w + vec2<f32>(
    (n2(w * 0.011 + vec2<f32>(12.4, 3.1)) - 0.5) * 14.0,
    (n2(w * 0.013 + vec2<f32>(0.8, 9.7)) - 0.5) * 14.0
  );
  let fault = 1.0 - abs(n2(vec2<f32>(s.x * 0.017 + s.y * 0.004 + 5.5, s.y * 0.019 - s.x * 0.003 + 2.1)) * 2.0 - 1.0);
  rock += (fault * fault - 0.45) * 1.85;
  let block = 1.0 - abs(n2(vec2<f32>(s.x * 0.038 + 7.2, s.y * 0.041 + 1.6)) * 2.0 - 1.0);
  rock += (block * block - 0.5) * 1.35;
  rock += (n2(vec2<f32>(w.x * 0.58 + 2.8, w.y * 0.55 + 6.1)) - 0.5) * 0.28;
  rock += (n2(vec2<f32>(w.x * 0.71 + 4.1, w.y * 0.68 + 0.3)) - 0.5) * 0.18;
  rock += (n2(xz * 0.0018 + vec2<f32>(15.0, 4.0)) - 0.5) * 1.4;
  return rock;
}
// Mirrors island.js seaFloorSediment / seaFloorSandRipple / seaFloorGeology.
fn seaFloorSedimentProc(xz: vec2<f32>) -> f32 {
  let w = xz + vec2<f32>(
    (n2(xz * 0.0028 + vec2<f32>(11.2, 4.6)) - 0.5) * 40.0,
    (n2(xz * 0.0031 + vec2<f32>(2.9, 8.1)) - 0.5) * 40.0
  );
  let basin = n2(w * 0.0045 + vec2<f32>(1.1, 3.7));
  let basin2 = n2(vec2<f32>(w.x * 0.009 + 6.4, w.y * 0.0085 + 0.5));
  let pocket = n2(vec2<f32>(w.x * 0.022 + 3.8, w.y * 0.02 + 9.2));
  return smoothstep(0.40, 0.66, basin * 0.55 + basin2 * 0.30 + pocket * 0.15);
}
fn seaFloorSandRippleProc(xz: vec2<f32>) -> f32 {
  let a = (n2(xz * 0.035 + vec2<f32>(2.1, 4.4)) - 0.5) * 0.72;
  let b = (n2(vec2<f32>(xz.x * 0.08 + 1.7, xz.y * 0.075 + 0.9)) - 0.5) * 0.38;
  let c = (n2(vec2<f32>(xz.x * 0.16 + 5.2, xz.y * 0.15 + 3.1)) - 0.5) * 0.18;
  let d = (n2(vec2<f32>(xz.x * 0.011 + 8.4, xz.y * 0.01 + 1.5)) - 0.5) * 0.7;
  let e = (n2(vec2<f32>(xz.x * 0.0055 + 12.2, xz.y * 0.0052 + 0.7)) - 0.5) * 0.5;
  return a + b + c + d + e;
}
fn seaFloorGeologyProc(xz: vec2<f32>) -> f32 {
  let sed = seaFloorSedimentProc(xz);
  let rock = seaFloorRockProc(xz);
  let sand = seaFloorSandRippleProc(xz);
  return rock * (1.0 - sed * 0.12) + sand * sed;
}
fn seaBedProc(xz: vec2<f32>) -> f32 {
  let r = length(xz);
  // Field-like radial continuation (matches coastHeight base + shared geology) at SPAN.
  var fieldLike = -4.2 - max(0.0, r - 140.0) * 0.072;
  fieldLike += (n2(xz * 0.012 + vec2<f32>(3.0, 0.0)) - 0.5) * 0.55;
  fieldLike += seaFloorGeologyProc(xz);
  var ocean = -12.5 - r * 0.009 - pow(r * 0.0011, 1.35) * 6.0;
  ocean += (n2(xz * 0.0014) - 0.5) * 14.0;
  ocean += (n2(xz * 0.0038 + vec2<f32>(7.2, 1.1)) - 0.5) * 7.0;
  ocean += (n2(xz * 0.0095 + vec2<f32>(4.1, 1.7)) - 0.5) * 3.2;
  ocean += (n2(xz * 0.028 + vec2<f32>(2.0, 9.0)) - 0.5) * 1.1;
  ocean += (n2(xz * 0.085) - 0.5) * 0.28;
  let mound = smoothstep(0.72, 0.92, n2(xz * 0.0042 + vec2<f32>(11.0, 3.0)));
  ocean += mound * mound * 4.5;
  ocean += seaFloorGeologyProc(xz);
  ocean = min(ocean, -1.8);
  let toOcean = smoothstep(560.0, 1100.0, r);
  return mix(fieldLike, ocean, toOcean);
}
fn seaBedAt(xz: vec2<f32>) -> f32 {
  let fld = sampleField(xz);
  let u = (xz.x - ORIGIN) / (SPAN * 2.0);
  let v = (xz.y - ORIGIN) / (SPAN * 2.0);
  let rim = max(max(-u, u - 1.0), max(-v, v - 1.0));
  let fade = smoothstep(-0.04, 0.1, rim);
  return mix(fld.x, seaBedProc(xz), fade);
}
fn seaBedNormal(xz: vec2<f32>) -> vec3<f32> {
  let e = 1.8;
  let hx = seaBedAt(xz + vec2<f32>(e, 0.0)) - seaBedAt(xz - vec2<f32>(e, 0.0));
  let hz = seaBedAt(xz + vec2<f32>(0.0, e)) - seaBedAt(xz - vec2<f32>(0.0, e));
  var n = normalize(vec3<f32>(-hx, e * 2.0, -hz));
  // 0.55/m was a 1.8 m square bump. The far bed and the abyss skirt were tiling it.
  let gq = vec2<f32>(xz.x * 0.46 + xz.y * 0.33, -xz.x * 0.29 + xz.y * 0.48);
  let g = n2(gq) - 0.5;
  n = normalize(n + vec3<f32>(g, 0.0, n2(gq + vec2<f32>(2.4, 1.1)) - 0.5) * 0.12);
  return n;
}
fn shadeFarBed(wp: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
  let Lw = sunUnder();
  let nl = max(dot(n, Lw), 0.0);
  let deep = sat(-wp.y / 22.0);
  // 0.35/m was a 2.9 m square in the raymarched bed. Same tint, off the axes.
  let grainQ = vec2<f32>(wp.x * 0.28 + wp.z * 0.21, -wp.x * 0.16 + wp.z * 0.31);
  let grain = n2(grainQ) * 0.55 + n2(grainQ * 3.1 + vec2<f32>(3.0, 1.4)) * 0.45;
  var alb = mix(vec3<f32>(0.72, 0.66, 0.52), vec3<f32>(0.22, 0.28, 0.30), deep);
  alb = mix(alb, vec3<f32>(0.55, 0.50, 0.40), grain * 0.4 * (1.0 - deep));
  alb *= mix(vec3<f32>(0.7, 0.74, 0.72), vec3<f32>(1.0), sat(deep * 1.2));
  // Far-bed living carpet so the open-ocean floor is not a blank sand plate.
  let meadow = smoothstep(0.28, 0.64, n2(grainQ * 0.55 + vec2<f32>(6.2, 1.4))) * (1.0 - deep * 0.55);
  let fernFar = smoothstep(0.34, 0.70, n2(grainQ * 0.72 + vec2<f32>(2.1, 8.8))) * smoothstep(0.15, 0.55, deep);
  let swayF = 0.5 + 0.5 * sin(dot(wp.xz, vec2<f32>(0.82, 0.57)) * 5.4 + F.time * 1.15);
  alb = mix(alb, mix(vec3<f32>(0.08, 0.26, 0.10), vec3<f32>(0.18, 0.44, 0.16), swayF), meadow * 0.62);
  alb = mix(alb, mix(vec3<f32>(0.06, 0.20, 0.18), vec3<f32>(0.15, 0.38, 0.32), swayF), fernFar * 0.55);
  let sun = sunEUnder(wp.y);
  var light = sun * (0.35 + 0.65 * nl) + waterAmbAG(wp, n) * 1.15 + waterSideAG(wp, n);
  let foot = length(wp - F.camPos) * 2.0 * F.tanHalf / max(F.res.y, 1.0);
  light += sun * max(nl, 0.15) * caustic(wp, foot) * mix(1.1, 0.4, deep);
  var col = alb * light;
  let d = length(wp - F.camPos);
  let rd = (wp - F.camPos) / max(d, 1e-3);
  let depthFog = mix(0.75, 1.35, sat(-F.camPos.y / 14.0));
  let keep = exp(-W_SIG * d * depthFog * 0.72);
  let haze = waterFogIn(F.camPos, rd, d);
  return col * keep + haze * (0.5 + 0.5 * sat(exp(-d * 0.01)));
}

// Image pipeline after the production grade. Silhouette AA and bloom stay in linear
// light; production present() runs once after water and insects. Shadows keep their resolution.
// Debug uwDebug exits may bypass present() — labeled NON-PRODUCTION at those returns.
fn disc8(i: i32, rot: f32) -> vec2<f32> {
  let a = f32(i) * 2.39996323 + rot;
  let r = sqrt((f32(i) + 0.5) / 8.0);
  return vec2<f32>(cos(a), sin(a)) * r;
}
fn pcf8(tex: texture_depth_2d, uv: vec2<f32>, z: f32, texels: f32, rot: f32) -> f32 {
  let dim = vec2<f32>(textureDimensions(tex));
  let rad = texels / max(dim.x, 1.0);
  var s = 0.0;
  for (var i = 0; i < 8; i++) {
    s += textureSampleCompareLevel(tex, shadowSamp, uv + disc8(i, rot) * rad, z);
  }
  return s / 8.0;
}
// Mean gap, in shadow-map NDC, of texels closer to the light than the receiver.
// Eight rotated taps. The penumbra formula that reads this gap is unchanged.
fn blockerDz(tex: texture_depth_2d, uv: vec2<f32>, z: f32) -> f32 {
  let dimF = vec2<f32>(textureDimensions(tex));
  let rot = fract(dot(uv, vec2<f32>(12.9898, 78.233))) * 6.2831853;
  var sum = 0.0;
  var n = 0.0;
  for (var i = 0; i < 8; i++) {
    let off = disc8(i, rot) * 4.0;
    let coord = vec2<i32>(clamp(uv * dimF + off, vec2<f32>(0.0), dimF - 1.0));
    let d = textureLoad(tex, coord, 0);
    if (d < z - 0.00015) {
      sum += z - d;
      n += 1.0;
    }
  }
  if (n < 0.5) { return 0.0; }
  return sum / n;
}
// 0.045 rad is a soft sun, wider than the half-degree disc, so a leaflet has an edge.
fn penumbraTexels(dz: f32, depthSpan: f32, mapMeters: f32) -> f32 {
  return max(dz, 0.0) * depthSpan * 0.045 / mapMeters * 2048.0;
}
fn shadowSpan(dz: f32, depthSpan: f32, mapMeters: f32, floorK: f32, openLo: f32, footLo: f32, openHi: f32, footHi: f32) -> f32 {
  let lo = mix(openLo, footLo, floorK);
  let hi = mix(openHi, footHi, floorK);
  return clamp(max(penumbraTexels(dz, depthSpan, mapMeters), lo), lo, hi);
}
fn shadowAt(p: vec3<f32>) -> f32 {
  let steps = i32(F.steps);
  if (steps < 1) { return 1.0; }
  var pos = p + F.sunDir * 1.2;
  for (var i = 0; i < 12; i++) {
    if (i >= steps) { break; }
    pos += F.sunDir * 3.2;
    if (pos.y < sampleField(pos.xz).x) { return 0.38; }
  }
  return 1.0;
}

fn sunShadowField(p: vec3<f32>, nrm: vec3<f32>, fld: vec2<f32>) -> f32 {
  let sy = max(F.sunDir.y, 0.08);
  let recvFar = F.sunDir * (0.035 / sy);
  let c = F.shadowVP * vec4<f32>(p + recvFar, 1.0);
  let w = max(c.w, 1e-4);
  let raw = vec2<f32>(c.x / w * 0.5 + 0.5, 0.5 - c.y / w * 0.5);
  let uv = clamp(raw, vec2<f32>(0.001), vec2<f32>(0.999));
  let z = clamp(c.z / w - 0.0012, 0.0, 1.0);
  let floorK = sat(1.0 - max(p.y - fld.x, 0.0) * 2.2);
  // Far map: 2048 texels over 680 m, ortho depth 6..620 (614 m). Foot stays 1.15 texels.
  let rot = fract(dot(p.xz, vec2<f32>(0.1031, 0.11369))) * 6.2831853;
  let dzF = blockerDz(shadowMap, uv, z);
  let tFar = shadowSpan(dzF, 614.0, 680.0, floorK, 2.6, 1.15, 5.5, 2.0);
  let centerF = textureSampleCompareLevel(shadowMap, shadowSamp, uv, z);
  var sAvg = centerF;
  if (dzF > 0.0 || centerF < 0.98) { sAvg = pcf8(shadowMap, uv, z, tFar, rot); }
  let inside = smoothstep(0.0, 0.04, raw.x) * smoothstep(1.0, 0.96, raw.x)
             * smoothstep(0.0, 0.04, raw.y) * smoothstep(1.0, 0.96, raw.y);
  let far = mix(shadowAt(p), sAvg, inside);
  let ns = select(-nrm, nrm, dot(nrm, F.sunDir) >= 0.0);
  let ndl = sat(dot(ns, F.sunDir));
  let sinA = sqrt(max(1.0 - ndl * ndl, 0.0));
  let nOff = mix(0.014, 0.004, floorK) + mix(0.030, 0.008, floorK) * sinA;
  let recvNear = ns * nOff + F.sunDir * mix(0.008, 0.0018, floorK);
  let cn = F.nearVP * vec4<f32>(p + recvNear, 1.0);
  let un = clamp(vec2<f32>(cn.x * 0.5 + 0.5, 0.5 - cn.y * 0.5), vec2<f32>(0.001), vec2<f32>(0.999));
  let zn = clamp(cn.z - mix(0.00028, 0.00006, floorK), 0.0, 1.0);
  // Near map: 2048 texels over 40 m, ortho depth 1..240 (239 m). Foot stays 1.25 texels.
  let dzN = blockerDz(shadowNear, un, zn);
  let tNear = shadowSpan(dzN, 239.0, 40.0, floorK, 3.6, 1.25, 8.0, 2.4);
  let centerN = textureSampleCompareLevel(shadowNear, shadowSamp, un, zn);
  var snAvg = centerN;
  if (dzN > 0.0 || centerN < 0.98) { snAvg = pcf8(shadowNear, un, zn, tNear, rot); }
  let wn = 1.0 - smoothstep(0.62, 0.94, max(abs(cn.x), abs(cn.y)));
  let snContact = snAvg * mix(1.0, 0.55 + 0.45 * snAvg, floorK);
  return mix(far, snContact, wn);
}

fn sunShadowN(p: vec3<f32>, nrm: vec3<f32>) -> f32 {
  return sunShadowField(p, nrm, sampleField(p.xz));
}

fn sunShadow(p: vec3<f32>) -> f32 {
  return sunShadowN(p, vec3<f32>(0.0, 1.0, 0.0));
}
// Near-shadow thickness for a leaf. Smaller stored depth is closer to the light.
// A leaf that is the first surface keeps its transmission. A thicker stack loses it.
// Outside the near map the scale stays 1 so distant crowns keep the crown cap.
fn leafSlabK(p: vec3<f32>, nrm: vec3<f32>) -> f32 {
  let floorK = sat(1.0 - max(p.y - sampleField(p.xz).x, 0.0) * 2.2);
  let ns = select(-nrm, nrm, dot(nrm, F.sunDir) >= 0.0);
  let ndl = sat(dot(ns, F.sunDir));
  let sinA = sqrt(max(1.0 - ndl * ndl, 0.0));
  let nOff = mix(0.014, 0.004, floorK) + mix(0.030, 0.008, floorK) * sinA;
  let recvNear = ns * nOff + F.sunDir * mix(0.008, 0.0018, floorK);
  let cn = F.nearVP * vec4<f32>(p + recvNear, 1.0);
  let un = clamp(vec2<f32>(cn.x * 0.5 + 0.5, 0.5 - cn.y * 0.5), vec2<f32>(0.001), vec2<f32>(0.999));
  let zn = clamp(cn.z - mix(0.00028, 0.00006, floorK), 0.0, 1.0);
  let dimN = vec2<f32>(textureDimensions(shadowNear));
  let coord = vec2<i32>(clamp(un * dimN, vec2<f32>(0.0), dimN - 1.0));
  let d = textureLoad(shadowNear, coord, 0);
  let gapM = max(zn - d, 0.0) * 239.0;
  let thin = exp(-gapM * 3.2);
  let wn = 1.0 - smoothstep(0.62, 0.94, max(abs(cn.x), abs(cn.y)));
  return mix(1.0, thin, wn);
}

// Portsmouth / Kutz / Hill 2024 EON (JCGT 14.1; OpenPBR rough diffuse).
// Approx FON directional albedo. Returns π·f_EON for rho=1 so r=0 recovers Lambert
// and shadeWet multiplies by N·L. Leaves keep wrap; solids use this response.
fn eFonApprox(mu: f32, rough: f32) -> f32 {
  let muC = clamp(mu, 0.0, 1.0);
  let mucomp = 1.0 - muC;
  let goverPi = mucomp * (0.0571085289 + mucomp * (0.491881867 + mucomp * (-0.332181442 + mucomp * 0.0714429953)));
  let c1 = 0.5 - 2.0 / (3.0 * PI);
  return (1.0 + rough * goverPi) / (1.0 + c1 * rough);
}
fn eonDiffuseCos(N: vec3<f32>, V: vec3<f32>, L: vec3<f32>, rough: f32) -> f32 {
  let muI = sat(dot(N, L));
  let muO = max(dot(N, V), 1e-3);
  if (muI <= 1e-4) { return 0.0; }
  let sTerm = dot(L, V) - muI * muO;
  let sovert = select(sTerm, sTerm / max(muI, muO), sTerm > 0.0);
  let c1 = 0.5 - 2.0 / (3.0 * PI);
  let c2 = 2.0 / 3.0 - 28.0 / (15.0 * PI);
  let AF = 1.0 / (1.0 + c1 * rough);
  let fss = AF * (1.0 + rough * sovert);
  let EFo = eFonApprox(muO, rough);
  let EFi = eFonApprox(muI, rough);
  let avgEF = AF * (1.0 + c2 * rough);
  let fms = max(1e-7, 1.0 - EFo) * max(1e-7, 1.0 - EFi) / max(1e-7, 1.0 - avgEF);
  return fss + fms;
}

fn microSpec(N: vec3<f32>, V: vec3<f32>, L: vec3<f32>, rough: f32, F0: vec3<f32>) -> vec3<f32> {
  let a = max(rough * rough, 0.0025);
  let a2 = a * a;
  let Hraw = V + L;
  let hl = length(Hraw);
  if (hl < 1e-4) { return vec3<f32>(0.0); }
  let H = Hraw / hl;
  let ndh = max(dot(N, H), 0.0);
  let ndv = max(dot(N, V), 0.001);
  let ndl = max(dot(N, L), 0.0);
  let d = ndh * ndh * (a2 - 1.0) + 1.0;
  let D = a2 / max(PI * d * d, 1e-6);
  // Heitz 2014 height-correlated Smith visibility (Filament / wgpu PBR).
  // Same ALU class as the old Schlick-GGX G; grazing solids keep energy.
  let lambdaV = ndl * sqrt(ndv * ndv * (1.0 - a2) + a2);
  let lambdaL = ndv * sqrt(ndl * ndl * (1.0 - a2) + a2);
  let vis = 0.5 / max(lambdaV + lambdaL, 1e-5);
  let hv = max(dot(H, V), 0.0);
  let Fr = F0 + (1.0 - F0) * pow5(1.0 - hv);
  return Fr * (D * vis * ndl);
}

// Shared dielectric BRDF params (P0-A). Leaves stay matte; wet solids use water F0 ~0.02.
fn dielectricRough(leaf: f32, gloss: f32, wet: f32) -> f32 {
  let leafK = sat(leaf);
  var rough = clamp(mix(0.82, 0.38, sat(gloss)) * mix(1.0, 1.68, leafK) * mix(1.0, mix(0.52, 0.96, leafK), wet), 0.12, 0.98);
  if (leaf < 0.05) {
    rough = clamp(mix(0.90, 0.34, sat(gloss)) * mix(1.0, 0.7, wet), 0.22, 0.98);
  }
  return rough;
}
fn dielectricF0(leaf: f32, gloss: f32, wet: f32) -> vec3<f32> {
  let leafK = sat(leaf);
  var F0 = mix(mix(vec3<f32>(0.04), vec3<f32>(0.085), sat(gloss)), vec3<f32>(0.007), leafK);
  if (leaf < 0.05) {
    F0 = mix(vec3<f32>(0.035), vec3<f32>(0.02), sat(max(gloss, wet)));
  }
  return F0;
}
// Look-space albedo darkening under wet film — not a linear-reflectance baseColor migrate.
fn lookAlbedo(albedo: vec3<f32>, leaf: f32, wet: f32) -> vec3<f32> {
  return albedo * mix(1.0, mix(0.58, 0.92, sat(leaf)), wet);
}
// Shared illuminant accessors — same env.js air-path clock for sun and baked sky.
fn sunRadiance() -> vec3<f32> { return F.sunCol; }
fn hemiRadiance(n: vec3<f32>) -> vec3<f32> { return skyIrr(n); }

// Phase 1: unified dielectric Material. Albedo is look-space — NOT calibrated baseColor.
// No metallic channel, clearcoat, anisotropy, or ORM atlas. Presets are starting points.
struct Material {
  albedo: vec3<f32>,
  leaf: f32,
  gloss: f32,
  wet: f32,
}
fn materialLook(albedo: vec3<f32>, leaf: f32, gloss: f32, wet: f32) -> Material {
  var m: Material;
  m.albedo = albedo;
  m.leaf = leaf;
  m.gloss = gloss;
  m.wet = wet;
  return m;
}
fn materialRough(m: Material) -> f32 { return dielectricRough(m.leaf, m.gloss, m.wet); }
fn materialF0(m: Material) -> vec3<f32> { return dielectricF0(m.leaf, m.gloss, m.wet); }
fn materialAlbedo(m: Material) -> vec3<f32> { return lookAlbedo(m.albedo, m.leaf, m.wet); }

// Preset library — look-space albedo + dielectric drivers (docs/photorealism-material-library.md).
fn matPresetSand(alb: vec3<f32>, gloss: f32) -> Material {
  return materialLook(alb, 0.0, gloss, sat(gloss));
}
fn matPresetWetSand(alb: vec3<f32>) -> Material {
  // WPR-03 / Phase A: darker pores, water-film F0 — slightly softer gloss than clearcoat.
  // Energy stays in dielectricRough/F0 — not a second coat lobe.
  return materialLook(alb, 0.0, 0.55, 0.88);
}
fn matPresetRock(alb: vec3<f32>, gloss: f32) -> Material {
  return materialLook(alb, 0.0, gloss, 0.0);
}
fn matPresetWetRock(alb: vec3<f32>) -> Material {
  // WPR-03 residual: wet stone film. Tighter than dry rock, rougher than packed wet sand.
  // Same dielectric F0/rough path as wet sand — not a coat lobe.
  return materialLook(alb, 0.0, 0.38, 0.78);
}
fn matPresetCliff(alb: vec3<f32>) -> Material {
  return materialLook(alb, 0.0, 0.04, 0.0);
}
fn matPresetLeaf(alb: vec3<f32>, leaf: f32) -> Material {
  return materialLook(alb, max(leaf, 0.78), 0.0, 0.0);
}
fn matPresetBark(alb: vec3<f32>) -> Material {
  return materialLook(alb, 0.0, 0.02, 0.0);
}
fn matPresetGrass(alb: vec3<f32>, leaf: f32) -> Material {
  return materialLook(alb, leaf, 0.0, 0.0);
}
fn matPresetCoral(alb: vec3<f32>, gloss: f32) -> Material {
  return materialLook(alb, 0.0, gloss, 0.15);
}
fn matPresetSeabed(alb: vec3<f32>, rough: f32) -> Material {
  // Map procedural seabed rough (~0.62..0.85) into the solid gloss driver.
  let gloss = sat((0.90 - rough) / 0.56) * 0.35;
  return materialLook(alb, 0.0, gloss, 0.55);
}

// Dielectric response on already-accumulated irradiance (EON solids / wrap-leaf + GGX sparkle).
// Not a full metal/rough PBR stack — leaves stay transmission-matte; solids stay dielectric.
fn evalBRDF(
  N: vec3<f32>, V: vec3<f32>, L: vec3<f32>,
  m: Material,
  light: vec3<f32>,
  sunR: vec3<f32>,
  sh: f32,
  skyVis: f32,
  nl: f32,
  leafSlab: f32
) -> vec3<f32> {
  let leaf = m.leaf;
  let leafK = sat(leaf);
  // Geometric specular AA. specRoughAdd was taken from the shading normal before branches.
  let rough0 = materialRough(m);
  let rough = min(sqrt(rough0 * rough0 + specRoughAdd), 1.0);
  let F0 = materialF0(m);
  let alb = materialAlbedo(m);
  let nv = dot(N, V);
  let ndv = mix(max(nv, 0.0), abs(nv), sat(leaf));
  let Fs = F0 + (max(vec3<f32>(1.0 - rough), F0) - F0) * 0.6 * pow5(1.0 - ndv);
  // WPR-05 / OpenPBR thin-walled leaf: Beer–Lambert extinction, chlorophyll-tinted
  // transmission. Energy comes from the front Lambert share. Solids (leaf≈0) skip.
  let edge = pow(1.0 - ndv, 1.45);
  let path = mix(0.35, 1.18, leafK) * (0.38 + 0.62 * (1.0 - edge));
  let sigmaT = vec3<f32>(0.88, 0.22, 0.52);
  let Tr = exp(-sigmaT * path);
  let backLit = max(-nl, 0.0);
  let viewThru = sat(dot(V, L));
  // Transmission / edge-leak capped so dense tropical crowns do not glow a soft halo.
  let Tamt = leafK * backLit * (0.18 + 0.42 * viewThru) * leafSlab;
  let frontKeep = mix(1.0, mix(1.0, 0.78, 1.0 - sat((Tr.x + Tr.y + Tr.z) * 0.333)), leafK);
  var col = alb * (1.0 - Fs) * light * frontKeep;
  let specGain = select(mix(2.15, 0.04, leafK), 1.05, leaf < 0.05);
  let skyGain = select(mix(1.12, 0.03, leafK), 0.55, leaf < 0.05);
  // Kulla–Conty-style GGX leftover energy (OpenPBR / Fdez-Agüera cheap form; no LUT).
  let ess = 1.0 + rough * (0.62 - 0.48 * ndv) * (1.0 - leafK);
  col += sunR * microSpec(N, V, L, rough, F0) * sh * specGain * ess;
  // WPR-06 Phase A: roughness-aware env (split-sum without a probe) — sharp sky vs hemi.
  // Wet solids use skyReflect (same horizon-sea fold as water) so film misses stay sky, not mip-4 haze.
  let Renv = reflect(-V, N);
  let envSharp = mix(skyDim(Renv), skyReflect(Renv), sat(m.wet) * (1.0 - leafK));
  let envBlur = hemiRadiance(N);
  let envK = sat((1.0 - rough) * (1.0 - rough));
  col += mix(envBlur, envSharp, envK) * Fs * skyVis * sat(N.y * 1.5 + 0.35) * skyGain;
  col += alb * sunR * Tr * Tamt * mix(0.62, 1.0, sh);
  let leak = edge * edge * leafK * max(nl, 0.0) * 0.10;
  col += alb * sunR * leak * sh * vec3<f32>(0.92, 1.04, 0.78);
  // OpenPBR Charlie sheen — wet dielectric fuzz, not a second coat lobe.
  if (leaf < 0.05 && m.wet > 0.08) {
    let H = normalize(V + L);
    let ndh = max(dot(N, H), 0.0);
    let invR = 1.0 / max(rough * 0.85, 0.08);
    let charlie = (2.0 + invR) * pow(ndh, invR) * (1.0 / (2.0 * PI));
    col += alb * sunR * charlie * sat(nl) * sh * m.wet * 0.11;
  }
  return col;
}

fn shade(world: vec3<f32>, nrm: vec3<f32>, albedo: vec3<f32>, leaf: f32, gloss: f32) -> vec3<f32> {
  return shadeWet(world, nrm, albedo, leaf, gloss, 0.0);
}

fn shadeWet(world: vec3<f32>, nrm: vec3<f32>, albedo: vec3<f32>, leaf: f32, gloss: f32, wetIn: f32) -> vec3<f32> {
  let n = normalize(nrm);
  let toCam = F.camPos - world;
  let V = toCam / max(length(toCam), 1e-4);
  let L = F.sunDir;
  let dived = underK() > 0.35 && world.y < 0.02;
  let Lw = select(L, sunUnder(), dived);
  let nl = dot(n, Lw);
  let cs = cloudShade(world.xz, world.y);
  let fld = sampleField(world.xz);
  let sh = sunShadowField(world, n, fld) * cs;
  let forest = smoothstep(1.8, 4.6, fld.x) * smoothstep(-0.65, -0.1, forestNoise(world.xz));
  let roof = forest * (1.0 - smoothstep(3.5, 10.0, world.y - fld.x));
  let skyVis = 1.0 - roof * mix(0.74, 0.5, sat(leaf));
  let hAbove = max(world.y - fld.x, 0.0);
  let crease = sat(1.0 - n.y) * (1.0 - sat(hAbove * 0.85));
  // Foliage keeps the landed contact. Solid ground darkens in the crease, not as a grey floor.
  let contactLeaf = mix(mix(0.68, 0.5, sat(leaf)), 1.0, smoothstep(0.0, mix(1.2, 0.55, sat(leaf)), hAbove))
    * mix(0.86, 1.0, sat(n.y * 0.55 + 0.45)) * (1.0 - crease * 0.18);
  let contactSolid = mix(0.66, 1.0, smoothstep(0.0, 0.9, hAbove))
    * mix(0.82, 1.0, sat(n.y * 0.55 + 0.45)) * (1.0 - crease * 0.34);
  let contactAO = select(contactLeaf, contactSolid, leaf < 0.05);
  // Preset wet (wash / salt film) is authoritative. Rain still wets dry solids.
  // Do not rebuild wet from gloss when wetIn is set — that smashed wet-sand/rock into a dryer film.
  let rainWet = F.wx.y * step(0.05, world.y) * (1.0 - underK()) * select(1.0, 0.0, leaf >= 0.05);
  let glossWet = sat(gloss) * (1.0 - underK()) * 0.85 * select(1.0, 0.0, wetIn > 0.04);
  let wet = max(wetIn * (1.0 - underK()), max(rainWet, glossWet));
  let m = materialLook(albedo, leaf, gloss, wet);
  let leafK = sat(leaf);
  let wrap = mix(0.2, 0.66, leafK);
  let wrapDiff = sat((nl + wrap) / (1.0 + wrap));
  // Solids: EON rough diffuse (OpenPBR). Leaves keep wrap so thin crowns stay backlit.
  let eonDiff = eonDiffuseCos(n, V, Lw, materialRough(m)) * sat(nl);
  let sunDiff = select(eonDiff, wrapDiff, leaf >= 0.05);
  let sunR = sunRadiance();
  // day.rgb shares envLight() with sunCol; lit.y scales hemi the same way skyIrr does.
  let dayK = F.day.rgb * max(F.lit.y, 0.0);
  let gndBounce = vec3<f32>(0.28, 0.22, 0.14) * dayK * max(-n.y, 0.0) * 0.42
    + vec3<f32>(0.22, 0.2, 0.15) * dayK * sat(n.y) * 0.12 * (1.0 - roof)
    + vec3<f32>(0.2, 0.17, 0.11) * dayK * sat(1.0 - abs(n.y)) * 0.14 * skyVis;
  // GTAO compositing rule (Jimenez 2016 / three.js WebGPU AO): attenuate indirect, keep sun.
  let contactDir = mix(1.0, contactAO, 0.28);
  let contactInd = contactAO;
  var light = (sunR * sunDiff * sh * contactDir
    + hemiRadiance(n) * skyVis * contactInd
    + gndBounce * skyVis * contactInd
    + boltOnSurf(world, n, 1.05) * mix(0.62, 1.0, skyVis) * contactInd
    + sunR * vec3<f32>(0.28, 0.44, 0.12) * (0.14 * roof * max(L.y, 0.0) * cs) * contactDir
    // WPR-05: one canopy multi-scatter bounce under the roof mask.
    // Kept modest — high bounce milked a green haze around tropical crowns.
    + hemiRadiance(vec3<f32>(0.0, 1.0, 0.0)) * materialAlbedo(m) * roof * leafK * 0.12 * contactInd)
    * mix(1.0, mix(0.55, 0.94, sunDiff), leafK);
  // Heightfield irradiance probes (DDGI-style sky/ground, no HW RT). Solids only.
  // Four neighbour heights estimate cavity bounce; open ridges stay on the sky term.
  if (leaf < 0.05 && world.y < fld.x + 3.5) {
    let pE = sampleField(world.xz + vec2<f32>(7.0, 0.0)).x;
    let pW = sampleField(world.xz - vec2<f32>(7.0, 0.0)).x;
    let pN = sampleField(world.xz + vec2<f32>(0.0, 7.0)).x;
    let pS = sampleField(world.xz - vec2<f32>(0.0, 7.0)).x;
    let cavity = sat(((pE + pW + pN + pS) * 0.25 - fld.x) * 0.18);
    light += hemiRadiance(n) * materialAlbedo(m) * cavity * 0.16 * contactInd * skyVis;
  }
  let onFloor = 1.0 - smoothstep(0.35, 2.6, world.y - fld.x);
  let floorLit = sat((sh - 0.42) * 2.2) * roof * onFloor * max(L.y, 0.03) * (1.0 - 0.55 * sat(F.wx.x));
  light += sunR * vec3<f32>(1.02, 0.9, 0.58) * floorLit * 0.36;
  if (world.y < 0.08) {
    let depth = max(-world.y, 0.0);
    let absorb = exp(W_KD * (-depth) / max(Lw.y, 0.12))
      * mix(1.0, 1.0 - 0.98 * pow(1.0 - sat(F.sunDir.y), 5.0), underK());
    let depthTone = mix(vec3<f32>(1.05, 1.0, 0.92), vec3<f32>(0.55, 0.85, 1.15), sat(depth / 9.0));
    light *= mix(vec3<f32>(1.0), absorb * depthTone * (0.5 + 0.5 * sat(depth / 8.0 + 0.2)), sat(depth / 0.06));
    if (world.y < 0.02) {
      let k = smoothstep(0.0, 0.25, depth) * exp(-depth * 0.28);
      let foot = length(toCam) * 2.0 * F.tanHalf / F.res.y / max(abs(V.y), 0.12);
      let shC = shoreFetch(world.xz);
      let causPos = vec3<f32>(world.x - shC.vel.x * 0.12 * shC.inside, world.y, world.z - shC.vel.y * 0.12 * shC.inside);
      let caus = caustic(causPos, foot);
      if (F.uwDebug > 0.5 && F.uwDebug < 1.5) {
        return caus * (0.35 + 0.65 * sh) * sat(nl * 0.85 + 0.25);
      }
      if (F.uwDebug > 2.5 && F.uwDebug < 3.5) {
        let dCam = length(toCam);
        return exp(-depth * vec3<f32>(0.24, 0.07, 0.048) - dCam * vec3<f32>(0.085, 0.024, 0.016) * underK());
      }
      // Photorealism P0-C: primary caustic fades as underK rises — AG path owns UW caustic energy
      // so shade + present() do not double-count vs the surface Fresnel window.
      let causK = mix(2.05, 0.42, underK());
      let nearShore = mix(1.35, 1.0, sat(depth / 2.6));
      let foamAtten = 1.0 - shC.foam * shC.inside * 0.82;
      light *= 1.0 - shC.foam * shC.inside * smoothstep(0.06, 0.35, shC.h) * 0.22;
      light += sunR * max(nl, 0.14) * sh * (caus * causK * nearShore * foamAtten - 0.04 * k) * absorb;
    }
  } else if (world.y < 0.55) {
    // Live shoreline wave & swash caustics on shallow submerged beach sand/rocks above y = 0
    let shW = shoreFetch(world.xz);
    if (shW.inside > 0.05 && shW.h > 0.015) {
      let wDepth = shW.h;
      let footW = length(toCam) * 2.0 * F.tanHalf / F.res.y / max(abs(V.y), 0.12);
      let causW = caustic(vec3<f32>(world.x - shW.vel.x * 0.14, -max(wDepth, 0.06), world.z - shW.vel.y * 0.14), footW);
      let rampW = smoothstep(0.015, 0.14, wDepth) * exp(-wDepth * 0.35) * shW.inside;
      let foamAttenW = 1.0 - shW.foam * 0.85;
      let absW = exp(W_KD * (-wDepth) / max(Lw.y, 0.12));
      light *= 1.0 - shW.foam * smoothstep(0.04, 0.28, wDepth) * shW.inside * 0.24;
      light += sunR * max(nl, 0.14) * sh * causW * (1.85 * rampW * foamAttenW) * absW;
    }
  }
  {
    let uk = underK();
    if (uk > 0.01) {
      let d = max(-world.y, 0.0);
      let agSun = sunEUnder(world.y) * max(nl, 0.08) * mix(1.0, sh, 0.62);
      let agAmb = waterAmbAG(world, n) + waterSideAG(world, n);
      let fill = waterFill(d) * mix(vec3<f32>(1.12, 1.06, 0.92), vec3<f32>(0.68, 0.96, 1.18), sat(d / 8.0));
      let footU = length(toCam) * 2.0 * F.tanHalf / max(F.res.y, 1.0) / max(abs(V.y), 0.12);
      // P0-C: AG caustic peak ~1.65 (was 2.15) — coherent with present() UW lift 0.11 and Fresnel window.
      let agCaus = agSun * caustic(world, footU) * mix(1.65, 0.55, sat(d / 12.0));
      // Slightly richer underwater fill so the planted floor and water column read lit.
      var agLight = agSun * 1.02 + agAmb * 1.08 + agCaus + fill * (0.66 + 0.42 * (n.y * 0.5 + 0.5));
      let agW = uk * mix(0.5, 0.95, sat(d / 1.8 + underK() * 0.35));
      light = mix(light, agLight, agW);
      let deepK = smoothstep(7.5, 14.0, d) * uk;
      let abyssK = smoothstep(12.0, 18.0, d) * uk;
      if (deepK > 0.01) {
        let glow = n3(world * 0.35 + vec3<f32>(0.0, F.time * 0.04, 0.0));
        let pulse = 0.55 + 0.45 * sin(F.time * 0.7 + glow * 12.0 + world.x * 0.2);
        light += vec3<f32>(0.05, 0.22, 0.35) * deepK * pulse * smoothstep(0.55, 0.85, glow) * (0.35 + 0.65 * sat(n.y));
        let dots = n3(world * 1.8 + vec3<f32>(F.time * 0.02, 0.0, 3.0));
        light += vec3<f32>(0.1, 0.45, 0.6) * abyssK * smoothstep(0.78, 0.92, dots)
          * (0.5 + 0.5 * sin(F.time * 1.6 + dots * 20.0)) * (0.4 + 0.6 * sat(n.y));
      }
    }
  }
  let slab = select(1.0, leafSlabK(world, n), leaf >= 0.05);
  var col = evalBRDF(n, V, Lw, m, light, sunR, sh, skyVis, nl, slab);
  if (world.y > -0.08 && world.y < 0.22 && leaf < 0.05) {
    let shoreWet = smoothstep(0.2, 0.0, world.y);
    col += sunR * microSpec(n, V, Lw, 0.18, vec3<f32>(0.02)) * sh * shoreWet * 0.22;
  }
  return applyFog(col, world);
}

// Phase 1 entry: Material presets → shadeWet(). Rain still adds on dry solids; wash wet is kept.
fn shadeMaterial(world: vec3<f32>, nrm: vec3<f32>, m: Material) -> vec3<f32> {
  return shadeWet(world, nrm, m.albedo, m.leaf, m.gloss, m.wet);
}
fn forestNoise(p: vec2<f32>) -> f32 {
  return sin(p.x * 0.031 + 1.3) * sin(p.y * 0.027 + 0.5)
    + 0.6 * sin((p.x + p.y) * 0.053 + 2.1) * sin((p.x - p.y) * 0.047 + 0.4)
    + 0.35 * sin(p.x * 0.11 + 3.0) * sin(p.y * 0.13 + 1.0);
}
fn clusterField(p: vec2<f32>) -> f32 {
  let w0 = (n2(p * 0.018 + vec2<f32>(17.1, 3.7)) - 0.5) * 14.0;
  let w1 = (n2(p * 0.018 + vec2<f32>(9.2, 21.4)) - 0.5) * 14.0;
  let q = p + vec2<f32>(w0, w1);
  let w2 = (n2(q * 0.055 + vec2<f32>(2.0, 5.0)) - 0.5) * 4.5;
  let w3 = (n2(q * 0.055 + vec2<f32>(8.0, 1.0)) - 0.5) * 4.5;
  let b = q + vec2<f32>(w2, w3);
  let broad = n2(b * 0.011 + vec2<f32>(1.1, 0.0));
  let mid = n2(b * 0.038 + vec2<f32>(4.7, 0.0));
  let fine = n2(b * 0.11 + vec2<f32>(8.3, 0.0));
  return sat(broad * 0.48 + mid * 0.34 + fine * 0.22);
}
fn plantContactDisks(p: vec2<f32>, density: f32) -> f32 {
  let q = p * density;
  let c = floor(q);
  var best = 9.0;
  var str = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = c + vec2<f32>(f32(i), f32(j));
      let h = hash22(g);
      let k = hash21(g + vec2<f32>(11.0, 5.0));
      if (k < 0.32) { continue; }
      let d = length(g + 0.1 + 0.8 * h - q) / (0.3 + 0.5 * k);
      if (d < best) { best = d; str = 0.55 + 0.45 * k; }
    }
  }
  return sat(1.1 - best) * str * sat(1.3 - best * 0.9);
}
fn dampLine(xz: vec2<f32>) -> f32 {
  return 0.66 + (n2(xz * 0.07) - 0.5) * 0.3 + (n2(xz * 0.31) - 0.5) * 0.16 + (n2(xz * 1.3) - 0.5) * 0.05;
}
fn sandRelief(p: vec2<f32>, foot: f32) -> f32 {
  var h = 0.0;
  let q = p * 2.9;
  let c = floor(q);
  let f = q - c;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2<f32>(f32(i), f32(j));
      let r = hash22(c + g);
      let k = hash21(c + g + vec2<f32>(17.0, 3.0));
      if (k < 0.3) { continue; }
      let d = length(g + r - f) / (0.2 + 0.42 * k);
      h += (-smoothstep(1.0, 0.0, d) + 0.38 * exp(-(d - 1.05) * (d - 1.05) * 9.0)) * (0.012 + 0.03 * k);
    }
  }
  h *= sat(1.6 - foot * 9.0);
  h += (n2(p * 7.0) - 0.5) * 0.02 * sat(1.5 - foot * 20.0);
  let warp = n2(p * 0.4) * 3.0 + n2(p * 1.7 + vec2<f32>(7.0, 2.0)) * 0.8;
  let rip = sin(dot(p, vec2<f32>(0.83, 0.56)) * 46.0 + warp * 5.0);
  h += rip * 0.0035 * smoothstep(0.45, 0.7, n2(p * 0.19 + vec2<f32>(3.0, 8.0))) * sat(1.4 - foot * 28.0);
  // A second wind set, not a harmonic of the first, so the dry sand is not one comb.
  let rip2 = sin(dot(p, vec2<f32>(-0.37, 0.93)) * 28.0 + n2(p * 0.63 + vec2<f32>(2.0, 9.0)) * 3.4);
  h += rip2 * 0.0024 * sat(1.35 - foot * 18.0);
  h += (n2(p * 31.0) - 0.5) * 0.006 * sat(1.4 - foot * 70.0);
  return h;
}
// Domain-warped scales. macro ~12 m, mid ~1.4 m, fine ~18 cm, micro ~5 cm.
// The second sample is rotated so a cell is not a world-aligned square.
fn geoScales(xz: vec2<f32>) -> vec4<f32> {
  let w = n2(xz * 0.07);
  let q = xz + vec2<f32>(w, n2(xz * 0.07 + vec2<f32>(5.2, 1.9))) * 6.0;
  let r = vec2<f32>(q.x * 0.78 + q.y * 0.63, -q.x * 0.63 + q.y * 0.78);
  let broad = n2(q * 0.08) * 0.62 + n2(r * 0.05 + vec2<f32>(3.0, 1.0)) * 0.38;
  let mid = n2(q * 0.72) * 0.55 + n2(r * 0.41 + vec2<f32>(2.0, 8.0)) * 0.45;
  let fine = n2(q * 5.5) * 0.6 + n2(r * 3.3 + vec2<f32>(1.4, 6.0)) * 0.4;
  let micro = n2(q * 18.0) * 0.5 + n2(r * 11.0 + vec2<f32>(7.0, 2.0)) * 0.5;
  return vec4<f32>(broad, mid, fine, micro);
}
// Near-horizontal beds, two joint sets. x = band 0..1, y = joint, z = softer bed.
fn strataJoint(xz: vec2<f32>, y: f32) -> vec3<f32> {
  let warp = n2(xz * 0.19);
  let band = fract(y * 0.85 + warp * 0.55 + n2(xz * 0.07 + vec2<f32>(2.0, 9.0)) * 0.22);
  let along = xz.x * 0.62 + xz.y * 0.78;
  let across = -xz.x * 0.48 + xz.y * 0.88;
  let j1 = abs(fract(along * 0.23 + warp * 1.6) - 0.5);
  let j2 = abs(fract(across * 0.41 + warp * 0.8) - 0.5);
  let joint = sat(smoothstep(0.045, 0.012, j1) + smoothstep(0.03, 0.008, j2));
  let soft = sin(y * 4.8 + warp * 2.2) * 0.5 + 0.5;
  return vec3<f32>(band, joint, soft);
}
fn terrainAlbedo(xz: vec2<f32>, y: f32, n: vec3<f32>) -> vec3<f32> {
  let slope = sat(1.0 - n.y);
  // Steep faces are cliff. Mid slopes pick up a talus of the same rock, not a new mesh.
  let cliff = smoothstep(0.42, 0.72, slope) * smoothstep(0.8, 3.5, y);
  let g = geoScales(xz);
  let talus = smoothstep(0.16, 0.32, slope) * (1.0 - smoothstep(0.5, 0.72, slope))
    * smoothstep(0.38, 0.66, g.y) * smoothstep(0.45, 2.4, y);
  let rock = sat(cliff + talus * 0.82);
  var sandW = smoothstep(2.5, 0.25, y) * (1.0 - rock);
  // below the waterline the bottom is sand unless it is steep
  if (y < 0.3) { sandW = max(sandW, 1.0 - rock); }
  let grassW = sat(1.0 - rock - sandW);
  // Cream coral sand, ochre pockets, dark mineral streaks. Same tropical beach.
  var sandC = mix(vec3<f32>(0.78, 0.69, 0.52), vec3<f32>(0.54, 0.46, 0.32), g.x * 0.62 + g.y * 0.24);
  sandC = mix(sandC, vec3<f32>(0.3, 0.27, 0.22), smoothstep(0.58, 0.82, g.x) * smoothstep(0.28, 0.62, g.y) * 0.58);
  sandC = mix(sandC, vec3<f32>(0.88, 0.8, 0.66), smoothstep(0.7, 0.9, g.y) * 0.3);
  sandC = mix(sandC, sandC * vec3<f32>(1.12, 0.9, 0.84), smoothstep(0.74, 0.92, g.z) * 0.26);
  let nearG = sat(1.0 - length(xz - F.camPos.xz) / 36.0);
  sandC = mix(sandC, sandC * mix(vec3<f32>(0.78, 0.7, 0.58), vec3<f32>(1.12, 1.04, 0.9), g.w), nearG * 0.28);
  // Two incommensurate wind sets, metre scale, so the colour ripples survive when the normal aliases.
  let ripA = sin(dot(xz, vec2<f32>(0.71, 0.42)) * 6.2 + g.x * 5.0) * 0.5 + 0.5;
  let ripB = sin(dot(xz, vec2<f32>(-0.33, 0.94)) * 11.4 + g.y * 4.0) * 0.5 + 0.5;
  sandC *= 0.93 + 0.08 * ripA + 0.04 * ripB;
  // Dry backshore, a ragged capillary fringe, then saturated sand. Warm darkening, no cyan film.
  let edge = dampLine(xz) + (g.y - 0.5) * 0.16 + (g.z - 0.5) * 0.045;
  let above = y - edge;
  let dryK = smoothstep(-0.02, 0.16, above);
  let cap = exp(-above * above * 160.0);
  let satW = smoothstep(0.05, -0.1, above);
  sandC = mix(sandC, sandC * vec3<f32>(1.06, 1.0, 0.9), dryK * 0.45);
  sandC = mix(sandC, sandC * vec3<f32>(0.55, 0.44, 0.32), cap * (0.55 + 0.2 * g.z));
  sandC = mix(sandC, sandC * vec3<f32>(0.46, 0.4, 0.32), satW * (0.62 + 0.22 * g.x));
  if (y < 0.05) { sandC = mix(vec3<f32>(0.7, 0.64, 0.5), sandC, sat(-y * 0.4 + 0.3)); }
  var grassC = mix(vec3<f32>(0.055, 0.12, 0.032), vec3<f32>(0.2, 0.23, 0.07), g.x);
  grassC *= 0.72 + 0.4 * g.y;
  grassC = mix(grassC, grassC * vec3<f32>(1.22, 1.04, 0.62), smoothstep(2.8, 0.55, y) * (1.0 - slope) * 0.32);
  grassC = mix(grassC, grassC * 0.7, smoothstep(0.52, 0.82, g.z) * 0.4);
  grassC = mix(grassC, vec3<f32>(dot(grassC, vec3<f32>(0.3, 0.55, 0.15))), 0.2);
  let laterite = vec3<f32>(0.3, 0.12, 0.045);
  let soilK = smoothstep(0.64, 0.86, g.y) * (1.0 - smoothstep(0.12, 0.42, slope)) * smoothstep(0.35, 2.0, y);
  grassC = mix(grassC, laterite * (0.72 + 0.4 * g.z), soilK * 0.5);
  let forest = smoothstep(1.9, 4.4, y) * (1.0 - smoothstep(0.12, 0.29, slope)) * smoothstep(-0.62, -0.12, forestNoise(xz));
  let clump = clusterField(xz);
  let moist = smoothstep(0.2, 2.2, y) * (1.0 - smoothstep(0.2, 0.7, slope)) * (0.45 + 0.55 * g.x);
  let soil = mix(vec3<f32>(0.06, 0.042, 0.024), laterite * 0.5, g.x);
  let debris = mix(vec3<f32>(0.08, 0.052, 0.026), vec3<f32>(0.16, 0.11, 0.048), g.z);
  let debrisK = forest * smoothstep(0.32, 0.7, clump) * (0.4 + 0.45 * g.y);
  grassC = mix(grassC, mix(soil, debris, g.y), debrisK * 0.9);
  // Colonies, cushions, and a yellow-green fleck. Three scales, not one tint.
  var mossC = mix(vec3<f32>(0.025, 0.14, 0.035), vec3<f32>(0.07, 0.26, 0.055), g.z);
  mossC = mix(mossC, vec3<f32>(0.18, 0.24, 0.06), smoothstep(0.62, 0.88, g.w) * 0.45);
  let mossCol = smoothstep(0.4, 0.7, g.x) * (0.4 + 0.6 * smoothstep(0.34, 0.62, g.y)) * (0.65 + 0.35 * g.z);
  let mossK = sat(moist * 0.45 + forest * 1.05) * smoothstep(0.02, 0.32, clump)
    * mossCol * (1.0 - smoothstep(0.42, 0.78, slope));
  grassC = mix(grassC, mossC, mossK);
  // Crumbs: humus pockets and laterite grains at the mid scale, stronger in the wood.
  let crumb = mix(vec3<f32>(0.04, 0.028, 0.016), vec3<f32>(0.18, 0.1, 0.04), g.y);
  grassC = mix(grassC, crumb, forest * smoothstep(0.45, 0.75, g.y) * 0.55 * (1.0 - mossK));
  var litter = mix(vec3<f32>(0.038, 0.048, 0.02), vec3<f32>(0.09, 0.068, 0.032), g.y);
  litter = mix(litter, vec3<f32>(0.16, 0.12, 0.05), smoothstep(0.78, 0.94, g.z) * 0.7);
  grassC = mix(grassC, litter, forest * 0.68 * smoothstep(0.14, 0.55, clump));
  let beachFringe = smoothstep(2.6, 0.4, y) * (1.0 - forest) * g.x;
  grassC = mix(grassC, grassC * vec3<f32>(1.18, 1.02, 0.78), beachFringe * 0.26);
  // Basalt, a thin iron seam, pale tuff. Beds pinch with the macro warp.
  let sj = strataJoint(xz, y);
  let basalt = vec3<f32>(0.2, 0.19, 0.17);
  let tuff = vec3<f32>(0.5, 0.44, 0.35);
  let iron = vec3<f32>(0.46, 0.16, 0.05);
  var rockC = mix(basalt, tuff, smoothstep(0.22, 0.58, sj.x));
  rockC = mix(rockC, iron, smoothstep(0.7, 0.78, sj.x) * (1.0 - smoothstep(0.9, 0.97, sj.x)));
  rockC *= 0.78 + 0.28 * g.z;
  rockC *= mix(1.0, 0.55, smoothstep(0.35, 0.7, g.w) * nearG);
  rockC *= mix(1.0, 0.38, sj.y * 0.85);
  rockC = mix(rockC, rockC * vec3<f32>(1.2, 1.08, 0.92), sat(n.y) * sj.z * 0.35);
  let salt = smoothstep(1.5, 0.2, y) * smoothstep(-0.12, 0.18, y) * smoothstep(0.6, 0.88, g.z);
  rockC = mix(rockC, vec3<f32>(0.7, 0.68, 0.62), salt * 0.48 * (1.0 - sj.y));
  // Moss takes the softer beds where a ledge still faces the sky.
  let ledgeMoss = cliff * smoothstep(0.35, 0.75, sj.z) * smoothstep(0.12, 0.42, n.y) * smoothstep(0.34, 0.62, g.y);
  rockC = mix(rockC, mossC, ledgeMoss * 0.8);
  let rockMoss = smoothstep(0.2, 0.72, n.y) * smoothstep(0.1, 0.48, moist + clump * 0.55) * (0.45 + 0.55 * g.z);
  rockC = mix(rockC, mossC, rockMoss * (1.0 - cliff) * 0.88);
  return sandC * sandW + grassC * grassW + rockC * rock;
}
`;
}
