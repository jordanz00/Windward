function shaderCode(res, span, wgrid, samples, opts) {
  const texel = (span * 2) / (res - 1);
  // Neighbor-color mix copied sky/background onto tree and mesh edges (ghost fringe)
  // and softened every silhouette. Keep the one-sample path sharp.
  const edgeGain = 0.0;
  const deferred = !!(opts && opts.deferred);
  const aces = !!(opts && opts.aces);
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
  let shadow = soft + vec3<f32>(0.010, 0.005, -0.012) * (1.0 - smoothstep(0.0, 0.20, luma));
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

fn causWave(uv: vec2<f32>, t: f32) -> f32 {
  let p = uv * 6.2831853;
  var i = p;
  var c = 0.0;
  for (var n = 1; n <= 5; n++) {
    let tt = t * (1.0 - 3.5 / f32(n));
    i = p + vec2<f32>(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    let s = sin(i.x + tt);
    let k = cos(i.y + tt);
    c += abs(s * k) / (1.25 * sqrt(s * s + k * k) + 1e-4);
  }
  c = 1.17 - pow(c / 5.0, 1.4);
  return pow(abs(c), 8.0);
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

fn sunShadowN(p: vec3<f32>, nrm: vec3<f32>) -> f32 {
  let sy = max(F.sunDir.y, 0.08);
  let recvFar = F.sunDir * (0.035 / sy);
  let c = F.shadowVP * vec4<f32>(p + recvFar, 1.0);
  let w = max(c.w, 1e-4);
  let raw = vec2<f32>(c.x / w * 0.5 + 0.5, 0.5 - c.y / w * 0.5);
  let uv = clamp(raw, vec2<f32>(0.001), vec2<f32>(0.999));
  let z = clamp(c.z / w - 0.0012, 0.0, 1.0);
  let floorK = sat(1.0 - max(p.y - sampleField(p.xz).x, 0.0) * 2.2);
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
  let sh = sunShadowN(world, n) * cs;
  let fld = sampleField(world.xz);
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
fn litOrAlbedo(world: vec3<f32>, nrm: vec3<f32>, alb: vec3<f32>, leaf: f32, gloss: f32, wet: f32) -> vec3<f32> {
  if (DEFERRED) { return alb; }
  return shadeWet(world, nrm, alb, leaf, gloss, wet);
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

struct SkyV {
  @builtin(position) clip: vec4<f32>,
  @location(0) ndc: vec2<f32>,
}
@vertex fn vsSky(@builtin(vertex_index) id: u32) -> SkyV {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: SkyV;
  o.ndc = p[id];
  o.clip = vec4<f32>(p[id], 1.0, 1.0);
  return o;
}

struct GeoV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) nrm: vec3<f32>,
}
@vertex fn vsTerrain(@location(0) p: vec3<f32>) -> GeoV {
  var o: GeoV;
  o.world = p;
  o.nrm = vec3<f32>(0.0, 1.0, 0.0);
  o.clip = F.viewProj * vec4<f32>(p, 1.0);
  return o;
}
@fragment fn fsTerrain(in: GeoV) -> ${deferred ? 'GBuf' : '@location(0) vec4<f32>'} {
  let fld0 = sampleField(in.world.xz);
  let outside = select(0.0, 1.0, fld0.x < -25.5);
  var n: vec3<f32>;
  if (outside > 0.5) {
    n = seaBedNormal(in.world.xz);
  } else {
    n = normalize(vec3<f32>(
      sampleField(in.world.xz - vec2<f32>(TEXEL, 0.0)).x - sampleField(in.world.xz + vec2<f32>(TEXEL, 0.0)).x,
      TEXEL * 2.0,
      sampleField(in.world.xz - vec2<f32>(0.0, TEXEL)).x - sampleField(in.world.xz + vec2<f32>(0.0, TEXEL)).x
    ));
  }
  let slope = sat(1.0 - n.y);
  let distG = length(in.world - F.camPos);
  let foot = distG * F.tanHalf * 2.0 / max(F.res.y, 1.0);
  // On a flat floor these two noises are axis-aligned. Each cell then tilts as one
  // rounded square, and that is what is left once the sand ripples have faded.
  // Above -4 m the sample is the original one. Deeper, it is crossed and tightened.
  let deepK = smoothstep(-4.0, -8.0, in.world.y);
  let axisQ = in.world.xz;
  let crossedQ = vec2<f32>(axisQ.x * 0.80 + axisQ.y * 0.62, -axisQ.x * 0.55 + axisQ.y * 0.84);
  let detailQ = mix(axisQ, crossedQ, deepK);
  let detailF = mix(1.7, 3.6, deepK);
  let grainF = mix(5.5, 8.0, deepK);
  // Fine tilts alias once a pixel covers them. Fade those and keep a metre-scale
  // tilt, so distant sand and turf still turn with the sun instead of going flat.
  let detailFade = sat(1.45 - foot * detailF * 1.6);
  let grainFade = sat(1.35 - foot * grainF * 2.2);
  let b = n2(detailQ * detailF) - n2(detailQ * detailF + vec2<f32>(0.4, 0.1));
  n = normalize(n + vec3<f32>(b, 0.0, n2(detailQ * detailF + vec2<f32>(2.0, 0.0)) - 0.5) * (0.18 + slope * 0.55) * detailFade);
  let g0 = n2(detailQ * grainF);
  let gx = n2(detailQ * grainF + vec2<f32>(0.18, 0.0)) - g0;
  let gz = n2(detailQ * grainF + vec2<f32>(0.0, 0.18)) - g0;
  n = normalize(n + vec3<f32>(gx, 0.0, gz) * (1.0 - slope) * 0.55 * grainFade);
  let mesoQ = in.world.xz * 0.38;
  let meso0 = n2(mesoQ);
  let mesoX = n2(mesoQ + vec2<f32>(0.14, 0.0)) - meso0;
  let mesoZ = n2(mesoQ + vec2<f32>(0.0, 0.14)) - meso0;
  n = normalize(n + vec3<f32>(-mesoX, 0.0, -mesoZ) * 0.28);
  if (slope > 0.32) {
    let rq = in.world.xz * 2.7 + vec2<f32>(in.world.y * 0.9, 0.0);
    let c0 = n2(rq);
    n = normalize(n + vec3<f32>(c0 - n2(rq + vec2<f32>(0.2, 0.0)), 0.0, c0 - n2(rq + vec2<f32>(0.0, 0.2))) * slope * 1.5);
    let rq2 = rq * 4.6 + vec2<f32>(1.7, in.world.y * 0.4);
    let p0 = n2(rq2);
    n = normalize(n + vec3<f32>(p0 - n2(rq2 + vec2<f32>(0.13, 0.0)), 0.0, p0 - n2(rq2 + vec2<f32>(0.0, 0.13))) * slope * 0.85);
    // Bedding and two joint sets. Same phase as strataJoint, so the colour bands catch light.
    let warpB = n2(in.world.xz * 0.19);
    let bedS = sin(in.world.y * 4.8 + warpB * 2.2);
    n = normalize(n + vec3<f32>(0.0, bedS, 0.0) * slope * 0.42);
    let jdir = vec2<f32>(0.62, 0.78);
    let jph = dot(in.world.xz, jdir) * 0.23 + warpB * 1.6;
    n = normalize(n + vec3<f32>(jdir.x, 0.0, jdir.y) * cos(jph * 6.283185) * slope * 0.28);
    let jdir2 = vec2<f32>(-0.48, 0.88);
    let jph2 = dot(in.world.xz, jdir2) * 0.41 + warpB * 0.8;
    n = normalize(n + vec3<f32>(jdir2.x, 0.0, jdir2.y) * cos(jph2 * 6.283185) * slope * 0.18);
  }
  let line = dampLine(in.world.xz);
  let sandy = smoothstep(3.4, 2.2, in.world.y) * (1.0 - smoothstep(0.1, 0.3, slope)) * step(-0.05, in.world.y);
  let dry = smoothstep(line - 0.02, line + 0.22, in.world.y) * sandy;
  let nearA = dry * smoothstep(90.0, 18.0, distG);
  var pit = 0.0;
  if (nearA > 0.01) {
    let e = max(0.01, foot * 1.05);
    let h0 = sandRelief(in.world.xz, foot);
    let hx = sandRelief(in.world.xz + vec2<f32>(e, 0.0), foot);
    let hz = sandRelief(in.world.xz + vec2<f32>(0.0, e), foot);
    n = normalize(n + vec3<f32>(h0 - hx, 0.0, h0 - hz) / e * nearA * 1.55);
    pit = sat(-h0 * 32.0) * nearA;
  }
  var trough = 0.0;
  let footLong = foot / max(abs(F.camPos.y - in.world.y) / max(distG, 0.1), 0.08);
  let bedK = smoothstep(-0.15, -0.6, in.world.y) * (1.0 - smoothstep(0.08, 0.3, slope)) * sat(1.5 - footLong * 9.0);
  if (bedK > 0.01) {
    let q = in.world.xz;
    let rd = vec2<f32>(0.95, 0.31);
    let ph = dot(q, rd) * 33.0 + n2(q * 0.4) * 9.0 + n2(q * 1.9 + vec2<f32>(4.0, 1.0)) * 2.4;
    let lull = smoothstep(0.25, 0.6, n2(q * 0.13 + vec2<f32>(2.0, 7.0)));
    n = normalize(n + vec3<f32>(rd.x, 0.0, rd.y) * cos(ph) * 0.2 * bedK * lull);
    trough = (0.5 - 0.5 * sin(ph)) * bedK * lull;
  }
  // Moss cushions on the forest floor. A dome, not a grid, and only while the texel can hold it.
  if (slope < 0.38 && in.world.y > 1.5 && in.world.y < 14.0) {
    let wood = smoothstep(-0.55, -0.15, forestNoise(in.world.xz));
    let reach = sat(1.15 - foot * 6.0);
    if (wood * reach > 0.05) {
      let q = in.world.xz * 1.55;
      let c0 = n2(q);
      let e = 0.16;
      let hx = n2(q + vec2<f32>(e, 0.0)) - c0;
      let hz = n2(q + vec2<f32>(0.0, e)) - c0;
      let dome = smoothstep(0.42, 0.78, c0) * wood * reach;
      n = normalize(n + vec3<f32>(-hx, 0.08 * dome, -hz) * dome * 1.6);
    }
  }
  var alb = terrainAlbedo(in.world.xz, in.world.y, n);
  alb *= 1.0 - 0.1 * trough;
  let turfK = (1.0 - sandy) * smoothstep(1.4, 2.8, in.world.y) * (1.0 - smoothstep(0.3, 0.55, slope));
  if (turfK > 0.01) {
    let q = in.world.xz;
    let woodK = smoothstep(1.9, 4.4, in.world.y) * smoothstep(-0.62, -0.12, forestNoise(q));
    let fine = sat(1.6 - foot * 30.0);
    let L = leafCells(q * 7.0);
    let fallen = smoothstep(0.62, 0.48, L.x) * step(mix(0.86, 0.45, woodK), L.w);
    let tuft = n2(q * 9.0) * 0.55 + n2(q * 33.0) * 0.45;
    alb *= 1.0 + (tuft - 0.5) * 0.8 * turfK * fine * (1.0 - fallen);
    let lit = mix(1.0, 0.55, woodK);
    let dead = mix(vec3<f32>(0.1, 0.075, 0.045), vec3<f32>(0.21, 0.165, 0.095), L.z) * lit * (0.8 + 0.2 * smoothstep(0.0, 0.25, abs(L.y)));
    alb = mix(alb, vec3<f32>(0.155, 0.12, 0.07) * lit, turfK * (1.0 - fine) * mix(0.07, 0.27, woodK));
    alb = mix(alb, dead, fallen * turfK * fine * 0.9);
  }
  if (bedK > 0.01) {
    // grains, with bits of shell and broken coral among them.
    let q = in.world.xz;
    alb *= 1.0 - 0.2 * bedK * smoothstep(0.35, 0.75, n2(q * 0.55 + vec2<f32>(7.0, 1.0)) * 0.65 + n2(q * 2.3) * 0.35);
    let gr = n2(q * 260.0) * 0.6 + n2(q * 610.0 + vec2<f32>(3.0, 8.0)) * 0.4;
    alb *= 1.0 + ((gr - 0.5) * 0.5 - smoothstep(0.74, 0.82, gr) * 0.3 + smoothstep(0.27, 0.2, gr) * 0.25) * sat(1.2 - foot * 300.0) * bedK
      + (n2(q * 37.0) - 0.5) * 0.2 * sat(1.3 - foot * 30.0) * bedK;
  }
  if (sandy > 0.01) {
    let cell = floor(in.world.xz * 140.0);
    let grainK = sat(1.45 - foot * 48.0) * sandy;
    let gr = hash21(cell);
    let gr2 = hash21(cell + vec2<f32>(19.0, 7.0));
    alb *= 1.0 + ((gr - 0.5) * 0.32 - step(0.96, gr) * 0.45 + step(gr, 0.025) * 0.4) * grainK
      + (gr2 - 0.5) * 0.12 * grainK * sat(1.2 - foot * 80.0);
    // Coarser grains, a few centimetres, on a rectangle that is not a square.
    let pebble = floor(in.world.xz * vec2<f32>(22.0, 27.0));
    let pk = hash21(pebble + vec2<f32>(4.0, 13.0));
    alb *= 1.0 + ((pk - 0.5) * 0.22 - step(0.93, pk) * 0.18) * sandy * sat(1.25 - foot * 10.0);
    alb *= 1.0 - pit * 0.38;
    let off = in.world.y - line - 0.05;
    let band = exp(-off * off * 420.0) + 0.25 * exp(-(off - 0.3) * (off - 0.3) * 150.0);
    let clump = smoothstep(0.42, 0.75, n2(in.world.xz * 0.9) * 0.6 + n2(in.world.xz * 4.5) * 0.4);
    // Pieces of several sizes, not a sprinkle of equal dots.
    let bit = n2(in.world.xz * 19.0) * 0.55 + n2(in.world.xz * 47.0 + vec2<f32>(5.0, 9.0)) * 0.45;
    let near = sat(1.3 - foot * 26.0);
    let wrack = sat(band * clump * 1.6) * mix(0.3, smoothstep(0.5, 0.58, bit), near);
    alb = mix(alb, mix(vec3<f32>(0.05, 0.038, 0.025), vec3<f32>(0.16, 0.12, 0.07), bit), wrack * sandy * 0.85);
    let shell = n2(in.world.xz * 5.5 + vec2<f32>(3.0, 8.0));
    let reachS = sat(2.4 - foot * 8.0);
    alb = mix(alb, vec3<f32>(0.92, 0.86, 0.72), smoothstep(0.78, 0.93, shell) * reachS * 0.55);
    alb = mix(alb, alb * vec3<f32>(0.55, 0.5, 0.42), smoothstep(0.16, 0.02, shell) * reachS * 0.38);
    alb *= 1.0 + sin(dot(in.world.xz, vec2<f32>(1.65, 0.42)) * 2.8 + n2(in.world.xz * 0.33) * 6.0) * 0.05 * sat(1.6 - foot * 3.5);
  }
  // Metre-scale breakup stays after grain and turf have filtered out, so distant
  // sand, forest floor, and rock keep a surface instead of a flat wash.
  let coarseA = n2(in.world.xz * 0.37);
  let coarseB = n2(in.world.xz * 0.11 + vec2<f32>(4.2, 1.7));
  let coarse = coarseA * 0.55 + coarseB * 0.45;
  alb *= 0.93 + 0.14 * coarse;
  let coastT = sampleCoast(in.world.xz);
  // Photorealism P0-B: shoreline silhouette / wet-sand meso (no PBR textures).
  // Soft cliff-toe normals + shore-following wet-sand cusp microrelief. Continuous — no hard water/shore cut.
  {
    let cliffToe = smoothstep(0.52, 0.88, slope) * smoothstep(7.0, 0.35, in.world.y)
      * smoothstep(7.5, 0.15, abs(coastT.z));
    if (cliffToe > 0.02) {
      let seaN = coastNormal(in.world.xz);
      let upTalus = normalize(vec3<f32>(-seaN.x * 0.58, 1.0, -seaN.y * 0.58));
      n = normalize(mix(n, upTalus, cliffToe * 0.55));
    }
    let wetMeso = smoothstep(0.55, 0.06, in.world.y) * smoothstep(-0.4, 0.04, in.world.y)
      * (1.0 - smoothstep(0.16, 0.4, slope)) * smoothstep(4.8, 0.15, abs(coastT.z));
    if (wetMeso > 0.02) {
      let seaN = coastNormal(in.world.xz);
      let along = vec2<f32>(-seaN.y, seaN.x);
      let ph = dot(in.world.xz, along) * 3.35 + n2(in.world.xz * 0.22) * 2.7;
      let cuspN = sin(ph) * 0.55 + sin(ph * 1.73 + 1.1) * 0.35;
      n = normalize(n + vec3<f32>(along.x, 0.0, along.y) * cuspN * wetMeso * 0.22
        + vec3<f32>(seaN.x, 0.0, seaN.y) * cos(ph) * wetMeso * 0.12);
      // Look-space pore bands between cusps — not an albedo atlas.
      alb = mix(alb, alb * vec3<f32>(0.72, 0.62, 0.48), sat(0.5 - 0.5 * cuspN) * wetMeso * 0.35);
    }
  }
  let sh = shoreFetch(in.world.xz);
  var washFoam = 0.0;
  var washDamp = 0.0;
  var washFilm = 0.0;
  if (sh.inside > 0.5 && slope < 0.72) {
    let wetEdge = n2(in.world.xz * 2.8) * 0.045;
    let act = sat(sh.foam * 1.1 + length(sh.vel) * 0.08);
    // Moisture the sheet left behind is matte. The film is water still on the sand.
    washDamp = sh.wet * smoothstep(0.28 + wetEdge, 0.05, sh.h) * (0.5 + 0.28 * act);
    washFilm = sh.wet * smoothstep(0.09 + wetEdge, 0.0, sh.h) * (0.32 + 0.68 * act);
    let distT = length(in.world - F.camPos);
    let footT = distT * F.tanHalf * 2.0 / max(F.res.y, 1.0) / max(abs(F.camPos.y - in.world.y) / max(distT, 0.1), 0.08);
    // Bubbles only where the solver still holds foam, as that sheet thins out.
    let leave = sat(sh.foam) * smoothstep(0.055, 0.0, sh.h)
      * (0.28 + 0.72 * n2(in.world.xz * 2.2 + vec2<f32>(F.time * 0.12, 0.0)));
    // Stranded foam stays drawn after the wash sheet is gone.
    let residue = sat(sh.foam) * smoothstep(0.04, 0.0, sh.h) * smoothstep(0.08, 0.35, sh.wet);
    washFoam = foamCover(in.world.xz, max(leave, residue * 0.85), footT);
  }
  let coastOwn = coastOwnership(coastT.z, coastT.x);
  if (coastOwn > 0.01 && abs(in.world.y - coastT.x) < 0.36) {
    let flow = coastRead(in.world.xz);
    let cover = smoothstep(0.008, 0.085, flow.x) * coastOwn;
    washFilm = max(washFilm, cover * 0.82);
    washDamp = max(washDamp, cover * 0.55);
  }
  // The tongue uses the same along-shore phase as islandShoreWave. It climbs
  // with the crest and drains between crests. Lace sits on the leading edge.
  if (coastT.z > -3.6 && coastT.z < 1.2 && slope < 0.72) {
    let frqW = clamp(SH.frq, 0.5, 1.8);
    let spdW = max(SH.spd, 0.4);
    let k1W = 0.44 * frqW;
    let w1W = sqrt(G * k1W * tanh(min(k1W * 1.3, 6.0))) * spdW;
    // WPR-07: same alongMod + k1*sDist as islandShoreWave so wet-sand film
    // tracks the mesh crest instead of a separate SDF comb.
    let alongW = 0.42 * sin(in.world.x * 0.041 - in.world.z * 0.033)
      + 0.28 * sin(in.world.x * 0.073 + in.world.z * 0.058 + 1.1)
      + 0.16 * sin(in.world.x * 0.118 - in.world.z * 0.092 + 2.4);
    let swPulse = 0.5 + 0.5 * cos(k1W * coastT.z + alongW + w1W * F.time + 1.25);
    let expW = clamp(coastT.w, 0.55, 1.0);
    let tongue = (0.045 + 0.30 * swPulse) * expW;
    let grain = n2(in.world.xz * 1.7 + vec2<f32>(swPulse, 2.0)) * 0.045;
    let yS = in.world.y;
    let shoreK = smoothstep(-2.6, -0.12, coastT.z) * (1.0 - slope * 1.1);
    let film = smoothstep(tongue + grain, tongue - 0.045, yS) * smoothstep(-0.14, 0.012, yS) * shoreK;
    washFilm = max(washFilm, film * (1.0 - coastOwn));
    let mark = tongue + (0.08 + 0.14 * n2(in.world.xz * 0.55)) * (0.4 + 0.6 * swPulse);
    let damp = smoothstep(mark + grain, tongue + 0.01, yS) * smoothstep(-3.2, -0.2, coastT.z) * (1.0 - slope);
    washDamp = max(washDamp, damp * 0.82 * (1.0 - coastOwn));
    let distT = length(in.world - F.camPos);
    let footT = distT * F.tanHalf * 2.0 / max(F.res.y, 1.0) / max(abs(F.camPos.y - in.world.y) / max(distT, 0.1), 0.08);
    let lip = smoothstep(0.07, 0.0, abs(yS - (tongue + grain * 0.35)))
      * smoothstep(-1.4, 0.12, coastT.z) * swPulse * expW;
    washFoam = max(washFoam, foamCover(in.world.xz, lip * (1.0 - coastOwn), footT));
  }
  if (in.world.y > 0.08 && in.world.y < 28.0 && slope < 0.62) {
    let gPatch = n2(in.world.xz * 0.028);
    let gFine = n2(in.world.xz * 0.09 + vec2<f32>(4.0, 0.0));
    let meadow = smoothstep(0.85, 1.55, in.world.y) * (1.0 - smoothstep(22.0, 30.0, in.world.y));
    let dune = smoothstep(0.1, 0.32, in.world.y) * (1.0 - smoothstep(1.15, 1.7, in.world.y));
    let grassHere = sat(gPatch - 0.12) * (0.5 + 0.5 * gFine) * max(meadow, dune);
    let shrub = smoothstep(0.35, 0.78, n2(in.world.xz * 0.045 + vec2<f32>(2.0, 0.0)))
      * smoothstep(0.2, 1.5, in.world.y) * (1.0 - smoothstep(7.0, 12.0, in.world.y));
    let flowerBed = shrub * smoothstep(0.5, 2.2, in.world.y) * (1.0 - smoothstep(8.0, 11.0, in.world.y));
    let fernFloor = smoothstep(1.2, 3.0, in.world.y) * (1.0 - smoothstep(10.0, 16.0, in.world.y))
      * smoothstep(0.3, 0.7, n2(in.world.xz * 0.06 + vec2<f32>(6.0, 1.0)));
    let woodFloor = smoothstep(1.9, 4.4, in.world.y) * smoothstep(-0.62, -0.12, forestNoise(in.world.xz));
    let clumpAO = clusterField(in.world.xz);
    let mossAO = woodFloor * smoothstep(0.3, 0.7, clumpAO) * (0.5 + 0.5 * n2(in.world.xz * 1.2));
    let bm = smoothstep(1.0, 1.7, in.world.y);
    let grassDisk = plantContactDisks(in.world.xz, 1.6) * grassHere * bm;
    let flowerDisk = plantContactDisks(in.world.xz * 0.72 + vec2<f32>(3.1, 7.4), 0.55) * flowerBed * bm;
    let fernDisk = plantContactDisks(in.world.xz * 0.9 + vec2<f32>(1.7, 4.2), 0.9) * fernFloor;
    let plantAO = sat(grassHere * 0.3 * bm + grassDisk * 0.65 + shrub * 0.35 * bm + flowerDisk * 0.55
      + fernFloor * 0.4 + fernDisk * 0.55 + woodFloor * 0.3 + mossAO * 0.4);
    // Forest floor sits under the canopy: stronger contact so trunks don't float on tan plastic.
    alb *= 1.0 - plantAO * (0.62 * mix(0.55, 1.0, sat(1.4 - foot * 7.0)) + 0.22);
  }
  let rainWet = F.wx.y * step(0.0, in.world.y) * (0.75 + 0.25 * n2(in.world.xz * 0.6));
  washDamp = max(washDamp, rainWet * 0.8 * smoothstep(0.2, 0.7, rainWet));
  // Clamp coastal swash wash cleanly below the dry upper beach berm (keep dunes dry).
  if (fld0.x > 0.46 && rainWet < 0.05) {
    washFoam = 0.0;
    washDamp = 0.0;
    washFilm = 0.0;
  }
  // Static tide line and the live film both use shade()'s water F0. Rock stays the matte 0.04.
  let tideGloss = smoothstep(0.26, 0.02, in.world.y) * smoothstep(-0.9, -0.35, in.world.y)
    * (1.0 - slope * 3.0) * step(fld0.x, 0.46);
  let gloss = max(tideGloss, washFilm * sandy * 0.85 * (1.0 - slope * 3.0) * step(fld0.x, 0.46));
  let matGloss = max(gloss, smoothstep(0.55, 0.88, slope) * 0.04 * (1.0 - sandy));
  var seabedRough = 0.85;
  var usedSeabed = 0.0;
  var uwSeabedDbg = vec3<f32>(0.0);
  var uwSeabedDbgOn = 0.0;
  if (in.world.y < 0.12) {
    let sb = uwSeabedShade(in.world, n, slope, foot, alb);
    alb = sb.alb;
    n = sb.nrm;
    seabedRough = sb.rough;
    usedSeabed = 1.0;
    if (F.uwDebug > 3.5 && F.uwDebug < 4.5) {
      uwSeabedDbg = sb.dbg;
      uwSeabedDbgOn = 1.0;
    }
  }
  if ((washDamp > 0.02 || washFilm > 0.02) && underK() < 0.5) {
    // terrainAlbedo already darkens the static tide line. This wets only the
    // sand the tongue reaches above that line, with the same warm pore colour.
    let aboveTide = smoothstep(0.02, 0.18, in.world.y);
    let pore = sat(washDamp * 0.55 + washFilm * 0.22) * aboveTide;
    alb = mix(alb, alb * vec3<f32>(0.58, 0.50, 0.40), pore);
    alb *= mix(1.0, 0.82, washFilm * aboveTide);
  }
  // Phase 1: terrain routes through Material presets (look-space albedo; no texture packs).
  // WPR-03 / EXP-M01: live wash uses wet-sand preset so film F0 matches the FLIP thin-sheet handoff.
  var terrainMat: Material;
  if (usedSeabed > 0.5 && in.world.y < 0.02) {
    terrainMat = matPresetSeabed(alb, seabedRough);
  } else if (slope > 0.55 && sandy < 0.35) {
    terrainMat = matPresetCliff(alb);
    terrainMat.gloss = max(terrainMat.gloss, matGloss);
  } else if (sandy > 0.45) {
    if (washFilm > 0.10 || washDamp > 0.22) {
      terrainMat = matPresetWetSand(alb);
      terrainMat.gloss = max(terrainMat.gloss, matGloss);
      terrainMat.wet = max(terrainMat.wet, sat(washFilm * 1.15 + washDamp * 0.55));
    } else {
      terrainMat = matPresetSand(alb, matGloss);
    }
  } else {
    if (washDamp > 0.18 || washFilm > 0.08) {
      terrainMat = matPresetWetRock(alb);
      terrainMat.wet = max(terrainMat.wet, sat(washDamp * 0.7 + washFilm * 0.9));
      terrainMat.gloss = max(terrainMat.gloss, matGloss * 0.85);
    } else {
      terrainMat = matPresetRock(alb, matGloss);
    }
  }
  landSpecRoughAA(n);
  if (uwSeabedDbgOn > 0.5) {
    ${deferred ? 'return gbufLit(uwSeabedDbg);' : 'return vec4<f32>(uwSeabedDbg, 1.0);'}
  }
  if (F.clipBelow > 0.5 && in.world.y < -0.25) { discard; }
  ${deferred ? 'return gbufOf(terrainMat.albedo, n, terrainMat.leaf, terrainMat.gloss, terrainMat.wet);' : `var col = shadeMaterial(in.world, n, terrainMat);
  let Vt = normalize(F.camPos - in.world);
  if (tideGloss > 0.01 && underK() < 0.5) {
    let nw = normalize(mix(n, vec3<f32>(0.0, 1.0, 0.0), 0.72));
    let fr = 0.025 + 0.975 * pow5(1.0 - sat(dot(nw, Vt)));
    col = mix(col, applyFog(skyReflect(reflect(-Vt, nw)), in.world), sat(fr * tideGloss * 1.05));
  }
  if (washFilm > 0.04 && underK() < 0.5) {
    // Wet beach film (TideGlass Phase A): terrain has no SSR — sky/irradiance only.
    // Softer residual + less up-flatten so Place 1 reads damp pores, not clearcoat chrome.
    let Vw = normalize(F.camPos - in.world);
    let nw = normalize(mix(n, vec3<f32>(0.0, 1.0, 0.0), 0.40));
    let ndvW = sat(dot(nw, Vw));
    let filmRough = mix(0.18, 0.08, washFilm);
    let frWet = waterFresnel(ndvW, filmRough);
    let aboveTide = smoothstep(0.04, 0.2, in.world.y);
    let shL = sunShadowN(in.world, n) * cloudShade(in.world.xz, in.world.y);
    let filmK = washFilm * aboveTide * (1.0 - tideGloss) * (1.0 - washFoam * 0.75);
    // Preset wet already carries Charlie/F0 — residual lobe only on heavy wash.
    let residual = sat(washFilm - terrainMat.wet * 0.68) * 0.48 + 0.14;
    let glRough = mix(0.14, 0.06, washFilm);
    var Rw = reflect(-Vw, nw);
    Rw.y = abs(Rw.y) * 0.40 + max(Rw.y, 0.0) * 0.60;
    Rw = normalize(Rw);
    // Harder bias to irradiance; mirror sky only on glancing heavy film.
    let wetRefl = mix(skyIrr(nw) * 0.88 + skyReflect(Rw) * 0.12, skyReflect(Rw), 0.10);
    // Same air path as the water sheet so wet sand and ocean haze match.
    let wetFog = airMix(wetRefl, -Vw, length(F.camPos - in.world));
    col += coxMunkGlint(nw, Vw, glRough * glRough, frWet * filmK * residual * 0.28) * shL;
    col = mix(col, wetFog, sat(frWet * filmK * residual * 0.26));
  }
  if (washFoam > 0.02) {
    // Lace as aerated optical depth over sand, not chalk albedo lerp.
    let foamCol = foamShade(n, washFoam, sunShadowN(in.world, n) * cloudShade(in.world.xz, in.world.y), skyIrr(n));
    col = foamOptical(col, foamCol, washFoam * 0.82, 0.16 + washFoam * 0.22, 1.0);
  }
  // ?fdebug=cov coverage overlay on terrain: onshore swash band (amber) + active 3D FLIP patch box (magenta)
  if (SH.pad > 3.5) {
    if (coastT.z > -3.5 && coastT.z <= 0.35) {
      col = mix(col, vec3<f32>(1.0, 0.48, 0.08), 0.55);
    }
    if (abs(coastT.z) < 0.55) {
      col = vec3<f32>(1.0, 1.0, 1.0);
    }
    let pd = in.world.xz - SH.origin;
    let pu = dot(pd, SH.along);
    let pv = dot(pd, SH.sea);
    let plu = SH.nx * SH.dx;
    let plv = SH.nz * SH.dx;
    let onBox = (pu >= -0.6 && pu <= plu + 0.6 && pv >= -0.6 && pv <= plv + 0.6)
      && (min(min(abs(pu), abs(pu - plu)), min(abs(pv), abs(pv - plv))) < 0.75);
    if (onBox) { col = vec3<f32>(1.0, 0.12, 0.92); }
  }
  return vec4<f32>(col, 1.0);`}
}

struct MeshV {
  @builtin(position) clip: vec4<f32>,
  @location(0) @interpolate(perspective, centroid) world: vec3<f32>,
  @location(1) @interpolate(perspective, centroid) nrm: vec3<f32>,
  @location(2) @interpolate(perspective, centroid) col: vec3<f32>,
  @location(3) @interpolate(perspective, centroid) kind: f32,
  @location(4) @interpolate(perspective, centroid) uv: vec2<f32>,
  @location(5) @interpolate(perspective, centroid) rest: vec3<f32>,
  @location(6) @interpolate(flat) fade: f32,
  @location(7) @interpolate(perspective, centroid) prevWorld: vec3<f32>,
}
struct MeshIn {
  @location(0) p: vec3<f32>,
  @location(1) n: vec4<f32>,
  @location(2) c: vec4<f32>,
  @location(5) uv: vec2<f32>,
  @location(6) i0: vec4<f32>,
  @location(7) i1: vec4<f32>,
  @location(8) i2: vec4<f32>,
}
fn windExpo(z: f32) -> f32 { return z - 2.0 * floor(z * 0.5); }
fn spinY(v: vec3<f32>, a: f32) -> vec3<f32> {
  let s = sin(a); let c = cos(a);
  return vec3<f32>(v.x * c - v.z * s, v.y, v.x * s + v.z * c);
}
fn windAt(xz: vec2<f32>) -> f32 {
  let p = xz - F.windOff.zw;
  let g = n2(p * 0.018) * 0.6 + n2(p * 0.07 + vec2<f32>(7.0, 3.0)) * 0.4;
  return F.wind.z * (1.0 + (g * g * 2.6 - 0.7) * F.wind.w);
}
// One gust, in the same advected frame as windAt. x is the long swell the
// whole grove shares; y is the shorter crest that arrives a moment later.
// Both travel with the trades, so a row across the wind leans together.
fn windPhase(xz: vec2<f32>) -> vec2<f32> {
  let p = xz - F.windOff.zw;
  let dir = F.wind.xy;
  let along = dot(p, dir);
  let across = p.x * -dir.y + p.y * dir.x;
  let travel = windTime() * (0.42 + 0.045 * F.wind.z);
  return vec2<f32>(along * 0.034 - travel * 0.28 + across * 0.004, along * 0.16 + across * 0.035 - travel);
}
// Far crowns keep the swell and drop the short crest, so a distant treeline
// waves as one shape instead of shimmering.
fn windFront(dist: f32) -> f32 {
  return 1.0 - smoothstep(32.0, 96.0, dist);
}
fn seaCurrent(xz: vec2<f32>) -> vec2<f32> {
  let trades = F.wind.xy * (0.35 + 0.08 * F.wind.z);
  let swirl = vec2<f32>(
    sin(F.time * 0.31 + xz.x * 0.04 + xz.y * 0.02),
    cos(F.time * 0.27 + xz.y * 0.035 - xz.x * 0.018)
  );
  let gust = n2(xz * 0.03 - F.windOff.zw * 0.2) - 0.5;
  return trades * (0.85 + 0.3 * gust) + swirl * (0.22 + 0.08 * F.wind.z);
}
fn underSway(at: vec2<f32>, h: f32, soft: f32) -> vec3<f32> {
  let cur = seaCurrent(at);
  let t = max(h, 0.0);
  let along = t * t * (0.55 + 1.15 * soft);
  let phase = windTime() * (0.52 + 0.28 * soft) + at.x * 0.04 + at.y * 0.03 + t * 0.35;
  let flutter = sin(phase) * 0.38 + sin(phase * 1.7 + 1.1) * 0.2 + sin(phase * 0.37 + 2.2) * 0.12;
  let push = cur * (along * (0.72 + 0.48 * flutter));
  let across = vec2<f32>(-cur.y, cur.x) * (along * 0.24 * sin(phase * 0.85 + 0.4));
  let drop = length(push + across) * (0.12 + 0.12 * soft);
  return vec3<f32>(push.x + across.x, -drop, push.y + across.y);
}
fn boughAt(off: vec2<f32>) -> f32 { return dot(off, vec2<f32>(0.55, 0.38)); }
// plant asks the same question and so moves with it.
fn plantLeanFromV(at: vec2<f32>, scale: f32, soft: f32, v: f32, ph: f32) -> vec4<f32> {
  let id = fract(at.x * 0.137 + at.y * 0.291);
  let stiff = mix(0.55, 1.35, sat(soft));
  let push = v * v * 0.011 / (1.0 + v * v * 0.012) * stiff;
  let phs = windPhase(at);
  let frontK = windFront(length(at - F.camPos.xz));
  // Taller crowns trail the same crest. A plant id only nicks the phase,
  // so neighbours stay in the wave instead of each keeping a private clock.
  let lag = sqrt(max(scale, 0.3)) * 0.42;
  let crest = sin(phs.x - lag);
  let gust = sin(phs.y - lag * 1.65);
  let nick = sin(phs.y * 0.5 + id * 1.8);
  let along = push * (0.78 + crest * 0.46 + gust * 0.26 * frontK + nick * 0.07 * frontK);
  let side = cos(phs.x * 0.81 - lag + ph) * 0.22 + sin(phs.y + id * 1.1) * 0.08 * frontK;
  return vec4<f32>(along, push * side, v, id);
}
fn plantLean(at: vec2<f32>, scale: f32, expo: f32, soft: f32, ph: f32) -> vec4<f32> {
  return plantLeanFromV(at, scale, soft, windAt(at) * expo, ph);
}
fn plantShift(L: vec2<f32>, sway: f32) -> vec3<f32> {
  let d = F.wind.xy * L.x + vec2<f32>(-F.wind.y, F.wind.x) * L.y;
  return vec3<f32>(d.x * sway * 1.15, -length(d) * sway * sway * 0.28, d.y * sway * 1.15);
}
fn tipSway(at: vec2<f32>, h: f32) -> vec2<f32> {
  let phs = windPhase(at);
  let hh = min(max(h, 0.0), 4.2);
  let a = 0.012 * hh * (0.9 + 0.08 * hh);
  let dir = F.wind.xy;
  let along = sin(phs.y + hh * 0.17);
  return dir * (a * along) + vec2<f32>(-dir.y, dir.x) * (a * 0.32 * cos(phs.x * 0.8 + hh * 0.05));
}
// Grass and its shadow ask this once. Bend is the shared gust; the short
// shiver is only the near blades, and it is the same crest, not a new clock.
fn grassGust(at: vec2<f32>, uvY: f32) -> vec3<f32> {
  let v = windAt(at);
  let id = fract(at.x * 0.731 + at.y * 0.417);
  let phs = windPhase(at);
  let dist = length(at - F.camPos.xz);
  let frontK = windFront(dist);
  let near = 1.0 - smoothstep(12.0, 40.0, dist);
  let roll = sin(phs.x) * 0.62 + sin(phs.y) * 0.38 * frontK;
  let nick = sin(phs.y * 0.5 + id * 1.6) * 0.1 * frontK;
  var bend = v * v * 0.02 * (0.9 + 0.5 * roll + nick);
  bend = bend + sin(phs.y * 2.2 + id * 0.7 + uvY * 1.4) * 0.022 * v * max(uvY, 0.0) * near;
  bend = bend / (1.0 + 0.6 * abs(bend));
  let yaw = sin(phs.x) * 0.07 + (id - 0.5) * 0.05 * frontK;
  let dir = normalize(F.wind.xy + vec2<f32>(-F.wind.y, F.wind.x) * yaw);
  return vec3<f32>(dir, bend);
}
fn meshPlaceLean(in: MeshIn) -> vec3<f32> {
  var w = spinY(in.p * vec3<f32>(in.i1.x, in.i1.x * in.i1.y, in.i1.x), in.i0.w) + in.i0.xyz;
  if (in.c.w <= 0.0) { return w; }
  if (in.i0.y < -0.3) {
    let h = max(w.y - in.i0.y, 0.0);
    let sw = underSway(in.i0.xz, h * (0.35 + 0.9 * sat(in.c.w * 4.0)), sat(in.c.w * 5.0));
    w += sw * (0.55 + 0.45 * sat(in.c.w * 3.0));
    return w;
  }
  // Hierarchical wind (GPU Gems 3 Ch16): main plant lean → bough → leaf detail.
  // Amps sized to read separable plant vs leaf motion on SwiftShader motion strips.
  let L = plantLean(in.i0.xz, in.i1.x, windExpo(in.i1.z), in.i1.w, boughAt(w.xz - in.i0.xz));
  let k = i32(in.n.w + 0.5);
  let hPlant = max(w.y - in.i0.y, 0.0);
  let hNorm = sat(hPlant / max(in.i1.x * 7.5, 1.2));
  // Main bending: height-scaled whole-plant lean; trunk base stays stiffer.
  // Hostile: wind MAD ~2 was noise — amplify main vs leaf separation on tape.
  var along = L.x * mix(0.4, 2.4, hNorm * hNorm);
  var across = L.y * mix(0.4, 2.4, hNorm * hNorm);
  if (k == 1) { along *= 0.38; across *= 0.38; }
  let sw = in.c.w * select(0.55, 1.0, k == 2 || k == 3);
  var out = w + plantShift(vec2<f32>(along, across), sw);
  // Bough scale: secondary lean from branch offset phase (not a second wind clock).
  let boughPh = boughAt(out.xz - in.i0.xz);
  let boughAmp = select(0.65, 1.55, k == 2 || k == 3) * hNorm * L.z * 0.028 * in.i1.w;
  out += plantShift(vec2<f32>(sin(boughPh + L.w), cos(boughPh * 0.81 + L.w)), boughAmp * sw);
  if (k == 2 || k == 3 || (k == 0 && in.c.w > 0.05)) {
    // Detail bending: edge stiffness (rim), per-leaf phase (i2.w), leaf stiffness (soft).
    let tipK = select(sat(in.uv.y) * sat(in.uv.y), 0.65, k != 2);
    let edgeStiff = mix(0.22, 0.9, fract(in.i2.w * 5.3 + abs(in.uv.x) * 1.7));
    let leafPhase = fract(in.i2.w * 3.7 + in.uv.y * 2.05 + L.w * 1.1);
    let leafStiff = mix(0.4, 1.2, sat(in.i1.w));
    let h = min(hPlant, 4.5) * (0.35 + 0.65 * sat(in.c.w * 6.0));
    let tw = tipSway(in.i0.xz + vec2<f32>(L.w * 3.1, L.w * 1.7), h) * 1.7 * tipK;
    // Edge chatter along wind-lateral (1 - edgeStiff); body bob along Y (1 - leafStiff).
    let edgeAmp = (1.0 - edgeStiff) * L.z * 0.028 * tipK * tipK;
    let bodyAmp = (1.0 - sat(leafStiff * 0.55)) * L.z * 0.018 * tipK;
    let edgeWave = sin(F.time * (1.6 + leafPhase) + leafPhase * 6.28);
    let bodyWave = sin(F.time * (1.05 + leafPhase * 0.7) + boughPh);
    let lat = normalize(vec2<f32>(-F.wind.y, F.wind.x) + vec2<f32>(1e-4, 0.0));
    out.x += tw.x + lat.x * edgeAmp * edgeWave;
    out.z += tw.y + lat.y * edgeAmp * edgeWave;
    out.y += bodyAmp * bodyWave - (abs(tw.x) + abs(tw.y)) * 0.1;
  }
  return out;
}
fn meshPlace(in: MeshIn) -> vec3<f32> {
  var w = spinY(in.p * vec3<f32>(in.i1.x, in.i1.x * in.i1.y, in.i1.x), in.i0.w) + in.i0.xyz;
  if (in.c.w <= 0.0) { return w; }
  if (in.i0.y < -0.3) {
    let h = max(w.y - in.i0.y, 0.0);
    let soft = sat(in.c.w * 5.0);
    let sw = uwVegSway(in.i0.xz, in.i0.y, h, sat(in.uv.y), in.i2.w + in.i0.x * 0.07 + in.i0.z * 0.11, mix(1.15, 0.72, soft));
    w += sw * (0.45 + 0.55 * soft);
    w.y = min(w.y, -0.14);
    return w;
  }
  let dist = length(in.i0.xyz - F.camPos);
  // Close-up only for leaf chatter. Main+bough lean stays at all distances.
  let gustNear = 1.0 - smoothstep(16.0, 58.0, dist);
  let off = w.xz - in.i0.xz;
  let L = plantLean(in.i0.xz, in.i1.x, windExpo(in.i1.z), in.i1.w, boughAt(off));
  let v = L.z;
  let id = L.w;
  let k = i32(in.n.w + 0.5);
  let hPlant = max(w.y - in.i0.y, 0.0);
  let hNorm = sat(hPlant / max(in.i1.x * 7.5, 1.2));
  // Main bending — height-scaled trunk/plant lean (Ch16). Visible vs leaf detail on tape.
  var along = L.x * mix(0.4, 2.4, hNorm * hNorm);
  var across = L.y * mix(0.4, 2.4, hNorm * hNorm);
  if (k == 1) { along *= 0.38; across *= 0.38; }
  // Bough secondary on shared wind phase (not a private clock).
  let boughPh = boughAt(off);
  let boughK = select(0.45, 1.15, k == 2 || k == 3) * hNorm * v * 0.018 * in.i1.w;
  along += sin(boughPh + id) * boughK;
  across += cos(boughPh * 0.81 + id) * boughK * 0.85;
  if (k == 2 && gustNear > 0.02) {
    // Detail: per-leaf phase + edge stiffness (Ch16 vertex-channel intent, procedural).
    let tip = sat(in.uv.y);
    let edgeStiff = mix(0.22, 0.9, fract(in.i2.w * 5.3 + abs(in.uv.x) * 1.7));
    let leafPhase = fract(in.i2.w * 3.7 + in.uv.y * 2.05 + id * 1.1);
    let phs = windPhase(in.i0.xz);
    let ph = phs.y + leafPhase * 6.28 + tip * 1.15 + abs(in.uv.x) * 0.12 + boughPh;
    let fl = (sin(ph) + 0.35 * sin(ph * 2.05 + 0.7))
      * (0.011 + 0.018 * v) * tip * tip * gustNear * (1.0 - edgeStiff * 0.55)
      * select(1.0, 0.12, in.uv.y < -0.5);
    along += fl;
    across += fl * 0.42 * cos(ph * 0.7 + 0.4);
  } else if (k == 3 && gustNear > 0.02) {
    let phs = windPhase(in.i0.xz);
    let leafPhase = fract(in.i2.w * 2.9 + id * 1.4);
    along += sin(phs.y + leafPhase * 6.28) * 0.018 * v * gustNear;
    across += sin(phs.x + leafPhase * 4.1) * 0.011 * v * gustNear;
  }
  var out = w + plantShift(vec2<f32>(along, across), in.c.w);
  if ((k == 2 || k == 3 || (k == 0 && in.c.w > 0.05)) && gustNear > 0.02) {
    let tipK = select(sat(in.uv.y) * sat(in.uv.y), 0.65, k != 2);
    let leafStiff = mix(0.4, 1.2, sat(in.i1.w));
    let leafPhase = fract(in.i2.w * 3.7 + in.uv.y * 2.05 + id * 1.1);
    let h = min(hPlant, 4.5) * (0.35 + 0.65 * sat(in.c.w * 6.0));
    let tw = tipSway(in.i0.xz + vec2<f32>(id * 3.1, id * 1.7), h)
      * mix(0.55, 1.1, sat(v / 7.0)) * tipK * gustNear;
    let bodyAmp = (1.0 - sat(leafStiff * 0.55)) * v * 0.012 * tipK * gustNear;
    out.x += tw.x; out.z += tw.y;
    out.y += bodyAmp * sin(windTime() * (1.05 + leafPhase * 0.7) + boughPh)
      - (abs(tw.x) + abs(tw.y)) * 0.1;
  }
  return out;
}
fn bodyPush(w: vec3<f32>, rad: f32) -> vec3<f32> {
  var d = vec3<f32>(0.0);
  for (var i = 0; i < 8; i++) {
    let b = F.body[i];
    let v = w - vec3<f32>(b.x, clamp(w.y, b.y - 1.7, b.y), b.z);
    let r = length(v);
    let s = sat(1.0 - r / rad);
    d += v / max(r, 0.03) * (rad * s * s * (3.0 - 2.0 * s) * b.w);
  }
  return d * min(1.0, rad / max(length(d), 1e-3));
}
@vertex fn vsMesh(in: MeshIn) -> MeshV {
  var o: MeshV;
  o.rest = spinY(in.p * vec3<f32>(in.i1.x, in.i1.x * in.i1.y, in.i1.x), in.i0.w) + in.i0.xyz;
  o.world = meshPlace(in);
  if (in.n.w > 0.6 && in.c.w > 0.02 && in.i0.y > -0.3 && length(o.world.xz - F.camPos.xz) < 9.0) {
    o.world += bodyPush(o.world, 0.95) * sat(in.c.w * 6.0);
  }
  o.nrm = spinY(normalize(in.n.xyz / vec3<f32>(1.0, in.i1.y, 1.0)), in.i0.w);
  if (in.n.w > 1.5 && in.n.w < 3.5) {
    let id = fract(in.i0.x * 0.137 + in.i0.z * 0.291 + in.i2.w * 3.1 + in.uv.x * 0.07);
    o.world += o.nrm * (id * 0.014 + 0.002);
  }
  var tint = in.i2.rgb;
  let age = in.i2.w;
  if (in.n.w > 1.5 && in.n.w < 3.5) {
    let young = sat(1.0 - age * 1.6);
    let old = sat(age * 1.4 - 0.55);
    tint = mix(tint, tint * vec3<f32>(1.22, 1.24, 0.58), young * 0.4);
    tint = mix(tint, tint * vec3<f32>(0.92, 0.86, 0.58) + vec3<f32>(0.03, 0.02, 0.0), old * 0.28);
  }
  o.col = in.c.rgb * mix(tint, vec3<f32>(dot(tint, vec3<f32>(0.333))), select(0.0, 0.8, in.n.w > 8.5));
  o.kind = in.n.w;
  o.uv = in.uv;
  o.fade = floor(in.i1.z * 0.5);
  o.clip = F.viewProj * vec4<f32>(o.world, 1.0);
  // Previous plant pose, same lean, one frame earlier. Shadows stay on the current clock.
  windClock = max(F.time - frameDt(), 0.0);
  o.prevWorld = meshPlace(in);
  if (in.n.w > 0.6 && in.c.w > 0.02 && in.i0.y > -0.3 && length(o.prevWorld.xz - F.camPos.xz) < 9.0) {
    o.prevWorld += bodyPush(o.prevWorld, 0.95) * sat(in.c.w * 6.0);
  }
  windClock = -1.0;
  return o;
}
struct ShadowV { @builtin(position) clip: vec4<f32> }
struct ShadowMV {
  @builtin(position) clip: vec4<f32>,
  @location(0) rest: vec3<f32>,
  @location(1) kind: f32,
  @location(2) seed: f32,
  @location(3) plantSc: f32,
}
@vertex fn vsShadowTerrain(@location(0) p: vec3<f32>) -> ShadowV {
  var o: ShadowV;
  o.clip = F.shadowVP * vec4<f32>(p, 1.0);
  return o;
}
fn crownBlocks(rest: vec3<f32>, seed: f32) -> bool {
  let s = F.sunDir;
  let ax = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 0.0, 1.0), abs(s.x) > 0.85);
  let u = normalize(cross(s, ax));
  let v = cross(s, u);
  let q = vec2<f32>(dot(rest, u), dot(rest, v));
  let bough = leafCells(q * 0.14 + vec2<f32>(5.0, 1.7));
  let qk = sat((F.cloudOct - 1.0) * 0.5);
  if (bough.x > mix(0.46, 0.40, qk)) { return false; }
  if (F.cloudOct < 1.5) { return true; }
  let along = dot(rest, s);
  let q2 = q + vec2<f32>(seed * 19.0, seed * 7.0);
  let fine = leafCells(vec2<f32>(q2.x * 0.55, along * 0.16 + q2.y * 0.22) + vec2<f32>(11.0, 4.0));
  return fine.x < mix(0.98, 0.90, qk);
}
@vertex fn vsShadowMesh(in: MeshIn) -> ShadowMV {
  var o: ShadowMV;
  o.kind = in.n.w;
  o.seed = fract(in.i0.x * 0.137 + in.i0.z * 0.291);
  // Only tall forest-tree crown sprays (low sway < 0.08) use canopy shaft holes;
  // understory broad/canopy leaves, palms, ferns, shrubs and flowers cast solid leaf shadows.
  o.plantSc = select(0.0, in.i1.x, in.c.w < 0.08);
  var w = meshPlaceLean(in);
  if (in.n.w > 0.6 && in.c.w > 0.02 && in.i0.y > -0.3 && length(w.xz - F.camPos.xz) < 9.0) {
    w += bodyPush(w, 0.95) * sat(in.c.w * 6.0);
  }
  o.rest = w;
  o.clip = F.shadowVP * vec4<f32>(w, 1.0);
  return o;
}
@fragment fn fsShadowMesh(in: ShadowMV) {
  let hull = in.kind > 2.5 && in.kind < 3.5;
  let crownLeaf = in.kind > 1.5 && in.kind < 2.5 && in.plantSc > 6.0;
  if ((hull || crownLeaf) && !crownBlocks(in.rest, in.seed)) { discard; }
}
@vertex fn vsShadowGrass(@location(0) p: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) inst: vec4<f32>) -> ShadowV {
  var o: ShadowV;
  let sc = abs(inst.w);
  let weed = select(0.0, 1.0, inst.w < 0.0);
  let s = sin(inst.z); let c = cos(inst.z);
  let tone = fract(sin(dot(inst.xy, vec2<f32>(12.9898, 78.233))) * 43758.5);
  let gd = length(inst.xy - F.camPos.xz);
  // Dense camera-local lawn tufts (inst.z > 7) fade out smoothly with vsGrass;
  // island-wide meadow tufts stay full-scale so the locked island map stays valid while walking.
  let keepG = select(1.0, 1.0 - smoothstep(12.0, 30.0, gd), inst.z > 7.0);
  if (keepG < 0.02) {
    o.clip = vec4<f32>(0.0, 0.0, 2.0, 1.0);
    return o;
  }
  let ground = sampleField(vec2<f32>(inst.x, inst.y)).x;
  let wTone = (1.45 - 0.9 * tone) * keepG;
  let hTone = (0.32 + 1.05 * tone) * keepG;
  let duneH = select(1.0, 0.3 + 0.7 * smoothstep(0.12, 1.45, ground), weed < 0.5);
  var w: vec3<f32>;
  if (uv.y < 0.0 && weed < 0.5) {
    let rDisk = max(sc * wTone * 0.44 * duneH, 0.14 * keepG * duneH);
    let x = (p.x * c - p.z * s) * rDisk;
    let z = (p.x * s + p.z * c) * rDisk;
    w = vec3<f32>(inst.x + x, ground + 0.022, inst.y + z);
  } else {
    let bw = select(max(sc * wTone * mix(2.8, 1.9, sat(uv.y)), 0.55 * keepG * mix(1.0, 0.55, sat(uv.y))), sc * wTone * 1.6, weed > 0.5);
    var lp = vec3<f32>(p.x * bw, p.y * sc * hTone * duneH, p.z * bw);
    let x = lp.x * c - lp.z * s;
    let z = lp.x * s + lp.z * c;
    w = vec3<f32>(inst.x + x, ground + lp.y, inst.y + z);
    var ph = 0.0;
    var dir = vec2<f32>(1.0, 0.35);
    if (weed < 0.5) {
      let g = grassGust(inst.xy, uv.y);
      dir = g.xy;
      ph = g.z;
      let bend = ph * sqrt(max(uv.y, 0.0)) * lp.y;
      w.y -= bend * bend * 0.5 / max(lp.y, 0.02);
      w.x += bend * dir.x;
      w.z += bend * dir.y;
    } else {
      let bend = sin(F.time * 0.5 + inst.x * 0.031) * 0.5 * pow(max(uv.y, 0.0), 1.25) * 0.6;
      w.x += bend; w.z += bend * 0.35;
    }
    if (gd < 16.0) {
      var bd = bodyPush(w, 1.05);
      bd *= min(1.0, lp.y / max(length(bd), 1e-3)) * pow(max(uv.y, 0.0), 0.85);
      w += bd;
      w.y -= dot(bd, bd) * 0.5 / max(lp.y, 0.05);
    }
  }
  o.clip = F.shadowVP * vec4<f32>(w, 1.0);
  return o;
}
fn leafCells(q: vec2<f32>) -> vec4<f32> {
  let c = floor(q);
  var best = 9.0;
  var id = vec2<f32>(0.0);
  var across = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = c + vec2<f32>(f32(i), f32(j));
      let h = hash22(g);
      let d = g + 0.15 + 0.7 * h - q;
      let a = h.x * 6.2832;
      let e = vec2<f32>(d.x * cos(a) + d.y * sin(a), (d.y * cos(a) - d.x * sin(a)) * 1.9);
      let l = dot(e, e);
      if (l < best) { best = l; id = h; across = e.y; }
    }
  }
  return vec4<f32>(sqrt(best), across, id);
}
fn sampleSet(n: u32) -> u32 {
  return select(0u, 1u, n > 0u) | select(0u, 8u, n > 1u) | select(0u, 2u, n > 2u) | select(0u, 4u, n > 3u);
}
struct MeshOut {
  @location(0) col: vec4<f32>,
  ${deferred ? '@location(1) nrm: vec4<f32>,' : ''}
  ${deferred ? '@location(2) vel: vec4<f32>,' : ''}
  @builtin(sample_mask) mask: u32,
}
@fragment fn fsMesh(in: MeshV) -> MeshOut {
  var n = normalize(in.nrm);
  var mask = 15u;
  var lodCull = false;
  var meshLeafCov = 1.0;
  if (in.fade > 0.5) {
    let coarse = in.fade > 64.5;
    let share = (in.fade - select(0.0, 64.0, coarse)) / 64.0;
    // Hard LOD handoff (no Bayer / pixel jitter). Fine and coarse stay complementary
    // so overlapping geometry never double-draws — without ordered dither sparkle.
    if (${samples} > 1) {
      mask = sampleSet(u32(clamp(share * 4.0 + 0.5, 0.0, 4.0)));
      if (coarse) { mask = 15u ^ mask; }
    } else {
      let fine = share >= 0.5;
      lodCull = coarse == fine;
    }
  }
  var alb = in.col;
  let Vv = normalize(F.camPos - in.world);
  let kind = i32(in.kind + 0.5);
  var leaf = 0.0;
  var gloss = 0.0;
  if (kind == 3) {
    // leaves is smaller than a pixel.
    let dist = length(F.camPos - in.world);
    let an = abs(n);
    var pq = in.rest.xz;
    if (an.x > an.y && an.x > an.z) { pq = in.rest.zy; } else if (an.z > an.y) { pq = in.rest.xy; }
    let foot = dist * F.tanHalf * 2.0 / max(F.res.y, 1.0);
    let kB = sat(1.6 - foot * 3.2);
    if (kB > 0.01) {
      let B = leafCells(pq * 0.85 + 17.0);
      let mB = smoothstep(0.50, 0.40, B.x);
      alb *= mix(1.0, mix(0.72, 0.9 + 0.28 * B.w, mB), kB);
      n = normalize(n + (vec3<f32>(B.z, B.y + 0.5, B.w) - 0.5) * (0.32 * kB * mB));
      let kA = sat(1.5 - foot * 14.0);
      if (kA > 0.01) {
        let A = leafCells(pq * 3.3);
        let mA = smoothstep(0.58, 0.48, A.x);
        alb *= mix(1.0, mix(0.7, 0.92 + 0.28 * A.w, mA), kA);
        n = normalize(n + (vec3<f32>(A.z, A.y + 0.5, A.w) - 0.5) * (0.4 * kA * mA));
      }
    }
    let kC = sat(foot * 5.0 - 0.3);
    if (kC > 0.01) {
      let C = leafCells(pq * 0.26 + 5.0);
      alb *= mix(1.0, 0.62 + 0.55 * smoothstep(0.62, 0.32, C.x), kC * 0.85);
      n = normalize(n + vec3<f32>(C.z - 0.5, 0.45, C.w - 0.5) * (0.32 * kC));
    }
    let cavity = sat(0.46 - n.y);
    alb *= mix(1.0, 0.58, cavity);
    if (dot(n, Vv) < 0.0) {
      n = -n;
      // Backface stays dark olive — bright chlorophyll tint read as branch haze.
      alb = mix(alb, alb * vec3<f32>(0.55, 0.72, 0.48), 0.18) * 0.78;
    }
    // Photographic canopy: deep olive in shade, yellow-green only on the sun face.
    // A uniform green boost read as a game tree from the first glance.
    let canopy = n2(in.rest.xz * 0.07);
    let sunFace = sat(dot(n, F.sunDir));
    alb *= 0.78 + 0.14 * canopy;
    alb = mix(alb, alb * vec3<f32>(0.52, 0.68, 0.46), (1.0 - sunFace) * 0.5);
    alb = mix(alb, alb * vec3<f32>(1.02, 1.16, 0.58), sunFace * sunFace * 0.38);
    alb = mix(alb, alb * vec3<f32>(0.74, 0.9, 0.58), canopy * 0.18);
  } else if (kind == 2) {
    let upper = dot(n, Vv) > 0.0;
    if (!upper) {
      n = -n;
      // Pale green through the blade, not a bright lacquered back.
      alb = mix(alb, vec3<f32>(dot(alb, vec3<f32>(0.2, 0.64, 0.16))), 0.16) * 1.12;
    }
    let rib = smoothstep(0.26, 0.0, abs(in.uv.x));
    alb = mix(alb, alb * 1.06 + vec3<f32>(0.008, 0.018, 0.002), rib * 0.22);
    alb = mix(alb, vec3<f32>(dot(alb, vec3<f32>(0.22, 0.62, 0.16))), 0.08 + 0.05 * (1.0 - sat(in.uv.y)));
    let grit = 0.9 + 0.08 * sin(in.uv.x * 11.0 + in.uv.y * 4.0) + 0.04 * sin(in.uv.y * 29.0);
    alb *= grit;
    // A soft midrib. Strong lateral ridges caught the sun like plastic.
    let side = sign(in.uv.x + 1e-4);
    let vein = sin(in.uv.y * 48.0 + in.uv.x * 6.0) * 0.015 * (1.0 - rib);
    n = normalize(n + side * cross(n, vec3<f32>(0.0, 1.0, 0.0)) * (0.07 + 0.08 * (1.0 - rib) + vein) * select(-0.2, 1.0, upper));
    let tip = sat(in.uv.y);
    let blotch = 0.86 + 0.28 * n2(in.rest.xz * 3.1 + in.uv * 2.4);
    let greenish = sat((alb.g * 1.4 - alb.r) * 5.0);
    alb = mix(alb, alb * vec3<f32>(1.08, 1.2, 0.55), smoothstep(0.62, 0.9, n2(in.uv * vec2<f32>(3.5, 11.0))) * tip * greenish * 0.32);
    alb = mix(alb, vec3<f32>(0.22, 0.16, 0.06), smoothstep(0.93, 0.995, n2(in.rest.xz * 1.8 + in.uv * 8.0)) * greenish * 0.14);
    alb *= mix(1.0, 0.94 + 0.16 * n2(in.rest.xz * 0.22), greenish);
    let thick = mix(0.95, 0.22, tip) * mix(1.02, 0.58, rib) * blotch;
    leaf = select(1.25, 0.78, upper) * (0.8 + 0.65 * tip) / max(thick, 0.2);
    gloss = 0.0;
    if (in.world.y < -0.1) {
      gloss = 0.0;
      leaf *= 1.45;
      alb *= vec3<f32>(0.9, 1.14, 0.86);
    }
    // Geometric leaf coverage — hard silhouette cutout (no soft alpha fringe haze).
    // Hash discard used to stipple leaflets; wide smoothstep margins left a frosted halo.
    let ax = abs(in.uv.x);
    let margin = smoothstep(0.90, 0.995, ax);
    let tipA = smoothstep(0.94, 1.0, tip);
    var leafAlpha = clamp(1.0 - max(margin, tipA), 0.0, 1.0);
    // Submerged leaflets: slightly more open tip, still deterministic (no stipple).
    if (in.world.y < -0.1) {
      leafAlpha *= mix(1.0, 0.88, tipA);
    }
    meshLeafCov = leafAlpha;
    if (${samples} > 1) {
      let nCov = u32(leafAlpha * 4.0 + 0.5);
      mask = mask & sampleSet(min(nCov, 4u));
    }
  } else {
    if (dot(n, Vv) < 0.0) { n = -n; }
    if (kind == 1) {
      let wob = n2(vec2<f32>(in.uv.x * 7.0, in.uv.y * 0.8));
      let ring = fract(in.uv.y * 8.5 + wob * 0.6);
      let groove = smoothstep(0.0, 0.14, ring) * smoothstep(1.0, 0.86, ring);
      let fibre = n2(vec2<f32>(in.uv.x * 110.0, in.uv.y * 5.0));
      let blotch = n2(vec2<f32>(in.uv.x * 5.0 + 3.0, in.uv.y * 0.9));
      let crack = n2(vec2<f32>(in.uv.x * 46.0, in.uv.y * 31.0));
      let lip = smoothstep(0.7, 0.95, ring);
      alb *= (0.5 + 0.5 * groove) * (0.78 + 0.34 * fibre) * (0.75 + 0.5 * blotch) * (0.82 + 0.36 * crack) * (1.0 + 0.22 * lip);
      alb = mix(alb, vec3<f32>(0.40, 0.42, 0.33), smoothstep(0.58, 0.85, blotch) * 0.35);
      let lichen = smoothstep(0.4, 0.7, blotch) * (1.0 - smoothstep(0.02, 2.2, in.uv.y));
      alb = mix(alb, vec3<f32>(0.16, 0.2, 0.12), lichen * 0.55);
      alb *= mix(0.55, 1.0, smoothstep(0.0, 1.4, in.uv.y));
      // Damp foot: real trunks are darker and slightly glossy where they meet wet soil.
      let footDamp = smoothstep(1.8, 0.08, in.uv.y) * (0.45 + 0.55 * F.wx.y);
      alb = mix(alb, alb * vec3<f32>(0.48, 0.55, 0.42), footDamp * 0.62);
      n = normalize(n + vec3<f32>(0.0, (ring - 0.5) * 1.1 * groove + (crack - 0.5) * 0.3, 0.0) + ((fibre - 0.5) * 0.4 + (crack - 0.5) * 0.25) * cross(n, vec3<f32>(0.0, 1.0, 0.0)));
      gloss = 0.04 + 0.06 * F.wx.y * groove + footDamp * 0.1;
    }
    if (kind == 4) {
      let p = in.world;
      let g0 = n2(p.xz * 1.7 + vec2<f32>(p.y, 0.0));
      let mid = n2(p.xz * 6.2 + vec2<f32>(p.y * 2.4, 1.7));
      let fine = n2(p.xy * 16.0 + vec2<f32>(p.z, 0.0));
      let strata = 0.72 + 0.28 * sin(p.y * 8.0 + g0 * 6.0);
      alb *= strata * (0.68 + 0.48 * g0) * (0.82 + 0.3 * mid);
      alb *= mix(0.52, 1.0, smoothstep(0.46, 0.56, mid));
      let up = sat(n.y);
      alb = mix(alb, vec3<f32>(0.045, 0.2, 0.04), up * smoothstep(0.32, 0.66, g0) * 0.9);
      alb = mix(alb, alb * vec3<f32>(1.32, 0.64, 0.38), (1.0 - up) * smoothstep(0.64, 0.88, fine) * 0.34);
      let salt = smoothstep(1.05, 0.15, p.y) * smoothstep(-0.35, 0.08, p.y);
      alb = mix(alb, vec3<f32>(0.64, 0.61, 0.55), salt * smoothstep(0.42, 0.74, mid) * 0.48);
      if (p.y < -0.15) {
        let subR = smoothstep(-0.15, -0.85, p.y);
        let seaMoss = up * smoothstep(0.28, 0.68, g0 * 0.6 + mid * 0.4);
        let corPat = smoothstep(0.54, 0.80, n2(p.xz * 2.4 + vec2<f32>(p.y * 1.8, 5.2)));
        alb = mix(alb, vec3<f32>(0.08, 0.28, 0.11), seaMoss * subR * 0.72);
        alb = mix(alb, vec3<f32>(0.48, 0.26, 0.34), corPat * (0.45 + 0.55 * (1.0 - up)) * subR * 0.48);
      }
      n = normalize(n + vec3<f32>(mid - 0.5, (strata - 0.85) * 0.4, fine - 0.5) * 0.9);
      gloss = 0.02 + salt * 0.08 + 0.03 * F.wx.y;
    }
    if (kind == 9) {
      let wy = in.world.y * 1.3;
      let fur = n2(vec2<f32>(in.uv.x * 44.0 + n2(vec2<f32>(in.uv.x * 9.0, wy * 0.5)) * 2.0, wy));
      let plate = n2(vec2<f32>(in.uv.x * 13.0, wy * 3.1));
      let blotch = n2(vec2<f32>(in.uv.x * 5.0 + 3.0, wy * 1.1)) * 0.7 + n2(vec2<f32>(in.uv.x * 17.0, wy * 3.7)) * 0.3;
      let fine = n2(vec2<f32>(in.uv.x * 130.0, wy * 9.0));
      alb *= (0.34 + 0.66 * smoothstep(0.26, 0.5, fur)) * (0.7 + 0.6 * plate) * (0.8 + 0.4 * fine);
      alb = mix(alb, vec3<f32>(0.27, 0.28, 0.24), smoothstep(0.6, 0.8, blotch) * 0.4);
      n = normalize(n + ((fur - 0.5) * 1.4 + (fine - 0.5) * 0.35) * cross(n, vec3<f32>(0.0, 1.0, 0.0)) + vec3<f32>(0.0, (plate - 0.5) * 0.35, 0.0));
      gloss = 0.03 + 0.05 * smoothstep(0.4, 0.7, plate) + 0.04 * F.wx.y;
    }
    if (kind == 10) {
      // Beach volleyball + Cast Away “Wilson” face (red handprint, eye holes, jagged mouth, valve nose).
      let u = fract(in.uv.x);
      let v = in.uv.y;
      let leather = vec3<f32>(0.94, 0.93, 0.91);
      let seamU = abs(fract(u * 4.0) - 0.5);
      let seamV = abs(fract(v * 3.0 + u * 0.15) - 0.5);
      let panel = smoothstep(0.02, 0.08, min(seamU, seamV));
      let grain = 0.92 + 0.1 * n2(vec2<f32>(u * 48.0, v * 36.0));
      alb = leather * (0.78 + 0.22 * panel) * grain;
      // Face coords: palm centered near u=0.5, v=0.54 (local +Z).
      let fu = (u - 0.5) * 2.15;
      let fv = (v - 0.54) * 2.05;
      let palm = 1.0 - smoothstep(0.42, 0.72, length(vec2<f32>(fu * 0.92, fv * 1.05 + 0.08)));
      var fingers = 0.0;
      // Four upward finger streaks + a short thumb (handprint “hair”).
      let tips = array<vec3<f32>, 5>(
        vec3<f32>(-0.55, -0.72, 0.16),
        vec3<f32>(-0.22, -0.92, 0.15),
        vec3<f32>(0.08, -0.98, 0.15),
        vec3<f32>(0.38, -0.88, 0.14),
        vec3<f32>(0.62, -0.55, 0.12)
      );
      for (var i = 0; i < 5; i++) {
        let tip = tips[i];
        let base = vec2<f32>(tip.x * 0.55, -0.05);
        let t = sat(dot(vec2<f32>(fu, fv) - base, tip.xy - base) / max(dot(tip.xy - base, tip.xy - base), 1e-3));
        let along = mix(base, tip.xy, t);
        let d = length(vec2<f32>(fu, fv) - along);
        let w = tip.z * mix(1.15, 0.55, t);
        fingers = max(fingers, 1.0 - smoothstep(w * 0.55, w, d));
      }
      let blot = 0.78 + 0.35 * n2(vec2<f32>(fu * 7.0, fv * 6.0));
      let edgeNoise = n2(vec2<f32>(fu * 11.0 + 2.0, fv * 9.0)) * 0.12;
      var hand = sat(max(palm, fingers) * blot + edgeNoise);
      hand *= smoothstep(0.95, 0.55, abs(fu)) * smoothstep(1.05, 0.35, abs(fv + 0.05));
      // Eye holes cut through to leather.
      let e0 = length(vec2<f32>(fu + 0.18, fv + 0.12) / vec2<f32>(0.13, 0.11));
      let e1 = length(vec2<f32>(fu - 0.22, fv + 0.18) / vec2<f32>(0.14, 0.12));
      let eyes = (1.0 - smoothstep(0.72, 1.05, e0)) + (1.0 - smoothstep(0.72, 1.05, e1));
      // Jagged mouth: scraped white zigzag under the valve.
      let mx = fu;
      let my = fv - 0.28;
      let zig = abs(fract(mx * 7.0 + 0.15) - 0.5);
      let mouthBand = 1.0 - smoothstep(0.035, 0.09, abs(my + zig * 0.07));
      let mouthWidth = 1.0 - smoothstep(0.34, 0.48, abs(mx));
      let mouth = mouthBand * mouthWidth * sat(hand);
      // Inflation valve as nose (black) with a small leather halo.
      let nose = length(vec2<f32>(fu - 0.02, fv - 0.06));
      let valve = 1.0 - smoothstep(0.028, 0.045, nose);
      let valveHalo = (1.0 - smoothstep(0.045, 0.09, nose)) * (1.0 - valve);
      let wilson = vec3<f32>(0.72, 0.07, 0.10);
      let mottled = wilson * (0.82 + 0.28 * n2(vec2<f32>(fu * 13.0, fv * 11.0)));
      alb = mix(alb, mottled, sat(hand - eyes - mouth - valveHalo * 0.85));
      alb = mix(alb, leather * 1.02, sat(eyes + mouth));
      alb = mix(alb, leather, sat(valveHalo));
      alb = mix(alb, vec3<f32>(0.06, 0.06, 0.07), sat(valve));
      n = normalize(n + vec3<f32>((seamU - 0.25) * 0.35, (panel - 0.7) * 0.2, (seamV - 0.25) * 0.35) * 0.4);
      gloss = 0.08 + 0.06 * panel + 0.12 * valve;
    }
    if (kind == 8) {
      let p = in.world;
      let sub = i32(in.uv.x + 0.5);
      let fine = sat(1.6 - length(F.camPos - p) * 0.22);
      let mott = n3(p * 8.0);
      let polyp = n3(p * 150.0);
      let drift = vec3<f32>(
        n3(p * 0.55 + vec3<f32>(2.1, 0.7, 5.3)),
        n3(p * 0.55 + vec3<f32>(5.3, 2.1, 0.7)),
        n3(p * 0.55 + vec3<f32>(0.7, 5.3, 2.1))
      );
      let rose = vec3<f32>(0.62, 0.36, 0.34);
      let olive = vec3<f32>(0.42, 0.44, 0.28);
      let mauve = vec3<f32>(0.46, 0.34, 0.46);
      let ochre = vec3<f32>(0.58, 0.44, 0.28);
      let tintC = mix(mix(ochre, rose, drift.x), mix(olive, mauve, drift.y), drift.z);
      alb = mix(alb, alb * tintC * 1.15, 0.38 + 0.22 * mott);
      alb *= 0.8 + 0.34 * mott;
      // Soft wet sheen, never plastic.
      gloss = mix(gloss, 0.08, 0.35);
      if (sub == 0) {
        alb = mix(alb, alb * 1.22 + vec3<f32>(0.08, 0.07, 0.06), smoothstep(0.75, 1.0, in.uv.y));
        alb = mix(alb, rose * 0.9, smoothstep(0.35, 0.75, drift.x) * 0.18 * fine);
        alb *= 1.0 - 0.28 * smoothstep(0.45, 0.6, polyp) * fine;
      } else if (sub == 1) {
        let q = p * 85.0;
        let g0 = n3(q);
        let maze = smoothstep(0.0, 0.16, abs(g0 - 0.5));
        alb *= mix(1.0, 0.68 + 0.36 * maze, fine);
        alb = mix(alb, ochre * 0.95, (1.0 - maze) * 0.2 * fine);
        let gr = vec3<f32>(n3(q + vec3<f32>(0.3, 0.0, 0.0)), n3(q + vec3<f32>(0.0, 0.3, 0.0)), n3(q + vec3<f32>(0.0, 0.0, 0.3))) - g0;
        n = normalize(n - gr * sign(g0 - 0.5) * (1.0 - maze) * 2.6 * fine);
        let lump = n3(p * 5.0) - 0.5;
        alb *= 1.0 + 0.28 * lump;
      } else if (sub == 2) {
        let bud = n3(p * vec3<f32>(60.0, 20.0, 60.0));
        let gb = vec3<f32>(n3(p * vec3<f32>(60.0, 20.0, 60.0) + vec3<f32>(0.4, 0.0, 0.0)) - bud, 0.0, n3(p * vec3<f32>(60.0, 20.0, 60.0) + vec3<f32>(0.0, 0.0, 0.4)) - bud);
        n = normalize(n - gb * 2.4 * fine);
        alb *= 1.0 + (bud - 0.4) * 0.85 * fine;
        alb = mix(alb, mix(ochre, rose, 0.4) * 1.05, smoothstep(0.78, 1.0, in.uv.y) * 0.45);
      } else if (sub == 4) {
        let a = n3(p * 2.2);
        let b = n3(p * 9.0 + vec3<f32>(3.1, 0.0, 1.7));
        let c = n3(p * 34.0);
        let d = n3(p * 110.0);
        let rough = a * 0.4 + b * 0.3 + c * 0.2 + d * 0.1;
        alb = mix(alb, vec3<f32>(0.44, 0.31, 0.30), smoothstep(0.42, 0.62, a * 0.6 + c * 0.4) * 0.5);
        alb = mix(alb, vec3<f32>(0.21, 0.23, 0.12), smoothstep(0.4, 0.62, b * 0.6 + d * 0.4) * smoothstep(0.1, 0.8, n.y) * 0.65);
        alb *= 0.45 + 1.1 * rough * (0.75 + 0.5 * d * fine);
        let q = p * 34.0;
        let gr = vec3<f32>(n3(q + vec3<f32>(0.3, 0.0, 0.0)), n3(q + vec3<f32>(0.0, 0.3, 0.0)), n3(q + vec3<f32>(0.0, 0.0, 0.3))) - c;
        let q2 = p * 9.0 + vec3<f32>(3.1, 0.0, 1.7);
        let gr2 = vec3<f32>(n3(q2 + vec3<f32>(0.3, 0.0, 0.0)), n3(q2 + vec3<f32>(0.0, 0.3, 0.0)), n3(q2 + vec3<f32>(0.0, 0.0, 0.3))) - b;
        n = normalize(n - gr * 2.6 * sat(fine + 0.3) - gr2 * 1.8);
      } else {
        gloss = 0.35;
      }
    }
  }
  var crownLeaf = leaf;
  var crownGloss = gloss;
  if (kind == 3) {
    let anC = abs(n);
    var pqC = in.rest.xz;
    if (anC.x > anC.y && anC.x > anC.z) { pqC = in.rest.zy; } else if (anC.z > anC.y) { pqC = in.rest.xy; }
    let cells = leafCells(pqC * 0.9 + 11.0);
    let thinEdge = smoothstep(0.28, 0.58, cells.x);
    // Keep crown shells matte-green. High transmission (was up to ~1.6) milked a
    // soft haze around tropical branch silhouettes against the sky.
    crownLeaf = mix(0.18, 0.55, thinEdge) * (0.7 + 0.3 * cells.w);
    crownGloss = 0.0;
  }
  // Phase 1: mesh kinds → Material family. Preserve authored leaf/gloss (do not clamp leaf).
  // kind: 1=bark, 2=leaf, 3=crown, 4=rock, 8=coral, 9=wood, 10=ball (world-gen constants).
  let meshLeaf = select(leaf, crownLeaf, kind == 3);
  let meshGloss = select(gloss, crownGloss, kind == 3);
  var meshMat = materialLook(alb, meshLeaf, meshGloss, 0.0);
  if (kind == 2 || kind == 3 || meshLeaf >= 0.05) {
    meshMat = materialLook(alb, meshLeaf, 0.0, 0.0);
  } else if (kind == 1 || kind == 9) {
    meshMat = matPresetBark(alb);
    meshMat.gloss = max(meshMat.gloss, meshGloss);
  } else if (kind == 8) {
    meshMat = matPresetCoral(alb, meshGloss);
  } else if (kind == 4) {
    let shR = shoreFetch(in.world.xz);
    let rockFilm = max(
      smoothstep(0.85, 0.12, in.world.y) * smoothstep(-0.22, 0.06, in.world.y) * 0.65,
      shR.wet * shR.inside * smoothstep(1.4, 0.05, in.world.y)
    );
    if (rockFilm > 0.15) {
      meshMat = matPresetWetRock(alb);
      meshMat.wet = max(meshMat.wet, rockFilm);
      meshMat.gloss = max(meshMat.gloss, meshGloss);
    } else {
      meshMat = matPresetRock(alb, meshGloss);
    }
  }
  landSpecRoughAA(n);
  if (F.clipBelow > 0.5 && in.world.y < -0.2) { discard; }
  if (lodCull) { discard; }
  if (${samples} > 1) {
    if (mask == 0u) { discard; }
  } else if (kind == 2 && meshLeafCov < 0.55) {
    discard;
  }
  ${deferred ? `{
    var gb = gbufOf(meshMat.albedo, n, meshMat.leaf, meshMat.gloss, meshMat.wet);
    gb.vel = screenVel(in.world, in.prevWorld);
    return MeshOut(gb.albedo, gb.nrm, gb.vel, mask);
  }` : `var col = shadeMaterial(in.world, n, meshMat);
  // kind==3: no grazing rim add — it read as a green haze halo around branch tips.
  // TideGlass sea cave tags 40..43 — wet rock chamber + oculus skylight fill.
  {
    let tag = i32(floor(in.uv.x + 1e-3));
    if (tag >= 40 && tag <= 43) {
      let u = fract(in.uv.x);
      let v = in.uv.y;
      let p = in.world;
      let mott = n2(p.xz * 0.55 + vec2<f32>(p.y * 0.2, 2.1));
      let wet = n2(p.xz * 1.8 + vec2<f32>(3.0, p.y));
      if (tag == 40) {
        // Wet floor trough: darker, slightly glossy.
        alb *= 0.55 + 0.35 * mott;
        alb = mix(alb, alb * vec3<f32>(0.55, 0.62, 0.68), smoothstep(0.35, 0.8, wet) * 0.45);
        gloss = 0.12 + 0.1 * wet;
        n = normalize(n + vec3<f32>(mott - 0.5, 0.0, wet - 0.5) * 0.35);
      } else if (tag == 41) {
        alb *= 0.62 + 0.4 * mott;
        alb = mix(alb, alb * vec3<f32>(0.7, 0.66, 0.6), 0.2);
        gloss = 0.04;
        n = normalize(n + vec3<f32>((mott - 0.5) * 0.6, (wet - 0.5) * 0.25, (mott - 0.5) * 0.4));
      } else if (tag == 42) {
        alb *= 0.48 + 0.28 * mott;
        gloss = 0.03;
      } else {
        // Rim / arch — catches skylight.
        alb *= 0.7 + 0.35 * mott;
        gloss = 0.08;
      }
      col = shade(in.world, n, alb, 0.0, gloss);
      // Oculus shafts: soft sun shafts under the three ceiling openings (sea-cave.js locals).
      // Origin matches __wwSeaCaveSite CX/CZ = (202, 55).
      let caveOrigin = vec2<f32>(202.0, 55.0);
      let dxS = p.x - caveOrigin.x; let dzS = p.z - caveOrigin.y;
      // Chamber yaw = 0: local X = world X - CX.
      let lx = dxS; let lz = dzS;
      let insideCave = sat(1.0 - max(abs(lz) - 7.0, 0.0) * 1.2)
        * sat(1.0 - max(-(lx - (-8.3)), 0.0) * 0.35)
        * sat(1.0 - max(lx - 8.5, 0.0) * 0.5);
      if (insideCave > 0.02) {
        let sun = normalize(F.sunDir);
        var shaft = 0.0;
        var floorPool = 0.0;
        // xyz = local hole center (x,y,z); w = aperture radius (matches sea-cave OCULI).
        let holes = array<vec4<f32>, 3>(
          vec4<f32>(8.2 - 5.5, 7.2, 0.0, 2.45),
          vec4<f32>(8.2 - 9.8, 7.2, -2.4, 1.35),
          vec4<f32>(8.2 - 9.2, 7.2, 2.6, 1.25)
        );
        for (var hi = 0; hi < 3; hi++) {
          let h = holes[hi];
          let toH = vec3<f32>(h.x - lx, h.y - p.y, h.z - lz);
          let dH = length(toH);
          let align = sat(dot(normalize(toH), sun));
          let disk = sat(1.0 - length(vec2<f32>(lx - h.x, lz - h.z)) / (h.w * 1.22));
          shaft += pow(align, 6.5) * disk * smoothstep(16.0, 1.6, dH);
          floorPool += disk * smoothstep(7.2, 0.25, abs(p.y - (-0.35)));
        }
        let day = smoothstep(0.02, 0.14, F.sunTrue.y);
        let beam = F.sunCol * vec3<f32>(0.98, 0.99, 1.06) * shaft * day * insideCave * 1.05;
        let bounce = F.day.rgb * vec3<f32>(0.58, 0.74, 0.82) * insideCave * 0.22;
        let mouth = sat((lx - 2.6) / 5.0) * sat(1.0 - abs(lz) / 6.4);
        let entrance = F.sunCol * vec3<f32>(0.82, 0.94, 1.08) * mouth * day * 0.58;
        let pool = F.sunCol * vec3<f32>(1.0, 0.97, 0.9) * floorPool * day * insideCave
          * select(0.58, 0.12, tag != 40);
        col += beam + bounce + entrance + pool;
      }
    } else if (tag >= 30 && tag <= 39) {
  // Overlook cabin interior tags: floor uv.x = tag + fract(u). Tags 30..39 (lanterns stay ≥50).
  // Reuses n2 procedural beds — rustic boards / stone / linen, matte not plastic.
  // Warm lamp + open-window daylight fill keeps rooms readable (no black cave).

      let u = fract(in.uv.x);
      let v = in.uv.y;
      let p = in.world;
      if (tag == 30) {
        // Floor planks: long boards with gaps and wear (kept bright enough to read).
        let board = floor(u * 6.0);
        let across = fract(u * 6.0);
        let gap = smoothstep(0.0, 0.04, across) * smoothstep(1.0, 0.96, across);
        let grain = n2(vec2<f32>(board * 1.7 + v * 18.0, across * 3.0));
        let wear = n2(vec2<f32>(p.x * 1.3, p.z * 1.1));
        alb *= (0.72 + 0.28 * gap) * (0.88 + 0.22 * grain) * (0.92 + 0.14 * wear);
        alb = mix(alb, alb * vec3<f32>(0.82, 0.65, 0.45), smoothstep(0.62, 0.9, wear) * 0.16);
        n = normalize(n + vec3<f32>((across - 0.5) * 0.35, 0.0, (grain - 0.5) * 0.2));
        gloss = 0.015;
      } else if (tag == 31) {
        // Interior wall paneling: vertical boards + soft grain.
        let board = floor(u * 5.0);
        let across = fract(u * 5.0);
        let gap = smoothstep(0.0, 0.05, across) * smoothstep(1.0, 0.95, across);
        let grain = n2(vec2<f32>(v * 22.0 + board, across * 4.0));
        let knot = n2(vec2<f32>(u * 9.0, v * 7.0));
        alb *= (0.78 + 0.22 * gap) * (0.9 + 0.22 * grain);
        alb = mix(alb, alb * vec3<f32>(0.7, 0.52, 0.34), smoothstep(0.72, 0.92, knot) * 0.22);
        n = normalize(n + ((across - 0.5) * 0.55) * cross(n, vec3<f32>(0.0, 1.0, 0.0)) + vec3<f32>(0.0, (grain - 0.5) * 0.15, 0.0));
        gloss = 0.02;
      } else if (tag == 32) {
        // Ceiling boards: light wash so lamps bounce.
        let across = fract(u * 4.0);
        let gap = smoothstep(0.0, 0.05, across) * smoothstep(1.0, 0.95, across);
        let grain = n2(vec2<f32>(v * 14.0, across * 5.0));
        alb *= (0.82 + 0.18 * gap) * (0.92 + 0.16 * grain);
        alb = mix(alb, alb * vec3<f32>(1.08, 0.98, 0.86), 0.18);
        gloss = 0.01;
      } else if (tag == 33) {
        // Furniture timber.
        let fur = n2(vec2<f32>(u * 36.0, v * 14.0));
        let plate = n2(vec2<f32>(u * 11.0, v * 5.0));
        let blotch = n2(vec2<f32>(u * 4.5 + 2.0, v * 3.2));
        alb *= (0.55 + 0.45 * smoothstep(0.25, 0.55, fur)) * (0.82 + 0.3 * plate);
        alb = mix(alb, alb * vec3<f32>(0.78, 0.62, 0.45), smoothstep(0.65, 0.88, blotch) * 0.22);
        n = normalize(n + ((fur - 0.5) * 0.9) * cross(n, vec3<f32>(0.0, 1.0, 0.0)));
        gloss = 0.025;
      } else if (tag == 34) {
        // Stone / ceramic counters and bath fixtures.
        let mott = n2(p.xz * 7.0 + vec2<f32>(p.y * 3.0, 1.2));
        let fine = n2(p.xy * 22.0 + vec2<f32>(p.z, 0.0));
        alb *= 0.82 + 0.32 * mott;
        alb = mix(alb, alb * vec3<f32>(0.9, 0.92, 0.94), smoothstep(0.55, 0.85, fine) * 0.22);
        n = normalize(n + vec3<f32>(mott - 0.5, (fine - 0.5) * 0.35, mott - 0.5) * 0.45);
        gloss = 0.06 + 0.05 * fine;
      } else if (tag == 35) {
        // Linen / soft goods: woven noise, very matte.
        let weave = n2(vec2<f32>(u * 48.0, v * 48.0));
        let soft = n2(vec2<f32>(u * 6.0, v * 5.0));
        alb *= 0.9 + 0.18 * weave;
        alb = mix(alb, alb * vec3<f32>(0.95, 0.92, 0.86), soft * 0.18);
        gloss = 0.008;
      }
      col = shade(in.world, n, alb, 0.0, gloss);
      // Local cabin frame matches overlook-cabin.js (CX/CZ/yaw + lamp locals).
      let yawC = 5.497787143782138;
      let csC = cos(yawC); let snC = sin(yawC);
      let dxC = p.x + 20.0; let dzC = p.z - 102.0;
      let lx = dxC * csC + dzC * snC;
      let lz = -dxC * snC + dzC * csC;
      let ly = p.y - sampleField(vec2<f32>(-20.0, 102.0)).x;
      let inside = sat(1.0 - max(abs(lx) - 3.35, 0.0) * 2.0)
        * sat(1.0 - max(abs(lz) - 4.15, 0.0) * 2.0)
        * sat(ly + 0.2) * sat(3.1 - ly);
      if (inside > 0.01) {
        let warm = vec3<f32>(1.0, 0.72, 0.42);
        let dayTint = F.day.rgb * mix(vec3<f32>(1.0, 0.95, 0.88), F.sunCol, 0.35);
        // Soft inverse-square lamps (living / kitchen / bedroom / bath / porch).
        var lamp = vec3<f32>(0.0);
        let lamps = array<vec4<f32>, 8>(
          vec4<f32>(-0.15, 2.12, 1.85, 7.5),
          vec4<f32>(0.95, 2.12, 2.55, 5.8),
          vec4<f32>(2.6, 2.12, 1.55, 6.6),
          vec4<f32>(2.7, 1.05, 0.85, 3.4),
          vec4<f32>(1.55, 2.05, -2.8, 5.5),
          vec4<f32>(-2.6, 2.05, -3.1, 4.6),
          vec4<f32>(-1.05, 1.9, -4.47, 3.2),
          vec4<f32>(1.05, 1.9, -4.47, 3.2)
        );
        for (var i = 0; i < 8; i++) {
          let lp = lamps[i];
          let toL = vec3<f32>(lp.x - lx, lp.y - ly, lp.z - lz);
          let d2 = max(dot(toL, toL), 0.35);
          let Ldir = toL * inverseSqrt(d2);
          let wrap = sat(dot(n, Ldir)) * 0.55 + 0.45;
          lamp += warm * (lp.w * wrap / d2);
        }
        // Daylight through open ocean (+Z) and side (±X) windows + open doorway (−Z).
        let winY = sat(1.0 - abs(ly - 1.55) / 1.15);
        let oceanWin = (sat(1.0 - abs(lx + 1.85) / 1.05) + sat(1.0 - abs(lx - 1.85) / 1.05))
          * winY * sat((lz - 2.2) * 0.55 + 0.35);
        let sideWin = sat(1.0 - abs(lz - 1.0) / 1.0) * winY
          * (sat((abs(lx) - 2.6) * 1.4) );
        let doorDay = sat(1.0 - abs(lx) / 0.95) * sat(1.35 - ly) * sat((-lz - 3.2) * 0.7 + 0.25);
        let dayFill = dayTint * (0.22 + 0.85 * oceanWin + 0.55 * sideWin + 0.4 * doorDay);
        let bounce = warm * (0.18 + 0.12 * sat(n.y) + 0.08 * sat(-n.y));
        col += alb * (lamp * 0.55 + dayFill + bounce) * inside;
      }
    }
  }
  // Cabin lanterns: SOLID verts with uv.x >= 50 mark warm emissive bulbs (not foliage).
  if (kind == 0 && in.uv.x > 49.5) {
    let glow = clamp(in.uv.y, 0.15, 1.0);
    col += alb * vec3<f32>(1.35, 0.9, 0.42) * (1.1 + 2.4 * glow);
  }
  let above = in.world.y - sampleField(in.world.xz).x;
  if (in.world.y > -0.05 && above < 1.1) {
    let reach = select(0.65, 1.1, leaf > 0.4);
    let floorK = mix(0.4, 1.0, smoothstep(0.0, reach, above));
    let bladeFoot = select(1.0, mix(0.58, 1.0, smoothstep(0.0, 0.48, sat(in.uv.y))), leaf > 0.4);
    col *= mix(1.0, floorK * bladeFoot, select(1.0, 0.9, leaf > 0.4));
  }
  return MeshOut(vec4<f32>(col, 1.0), mask);`}
}

struct GrassV {
  @builtin(position) clip: vec4<f32>,
  @location(0) @interpolate(perspective, centroid) world: vec3<f32>,
  @location(1) @interpolate(perspective, centroid) nrm: vec3<f32>,
  @location(2) @interpolate(perspective, centroid) uv: vec2<f32>,
  @location(3) @interpolate(perspective, centroid) kind: f32,
  @location(4) tone: f32,
  @location(5) @interpolate(perspective, centroid) prevWorld: vec3<f32>,
}
@vertex fn vsGrass(@location(0) p: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) inst: vec4<f32>) -> GrassV {
  let sc = abs(inst.w);
  let weed = select(0.0, 1.0, inst.w < 0.0);
  let s = sin(inst.z); let c = cos(inst.z);
  let tone = fract(sin(dot(inst.xy, vec2<f32>(12.9898, 78.233))) * 43758.5);
  var lp = vec3<f32>(p.x * sc * (1.45 - 0.9 * tone), p.y * sc * (0.32 + 1.05 * tone), p.z * sc * (1.45 - 0.9 * tone));
  let fadeEnd = select(F.grassFade, 30.0, inst.z > 7.0);
  let gd = length(inst.xy - F.camPos.xz);
  // Start shrinking earlier so meadow/lawn tufts ease out before the stream cull.
  let keepG = select(1.0, 1.0 - smoothstep(fadeEnd * 0.42, fadeEnd, gd), fadeEnd > 1.0);
  var o: GrassV;
  o.tone = tone;
  if (keepG < 0.02 || (uv.y < 0.0 && weed < 0.5)) {
    o.world = vec3<f32>(inst.x, 0.0, inst.y);
    o.prevWorld = o.world;
    o.nrm = vec3<f32>(0.0, 1.0, 0.0);
    o.uv = uv;
    o.kind = weed;
    o.clip = vec4<f32>(0.0, 0.0, 2.0, 1.0);
    return o;
  }
  lp *= keepG;
  let x = lp.x * c - lp.z * s;
  let z = lp.x * s + lp.z * c;
  let ground = sampleField(vec2<f32>(inst.x, inst.y)).x;
  if (weed < 0.5) { lp.y *= 0.3 + 0.7 * smoothstep(0.12, 1.45, ground); }
  var w = vec3<f32>(inst.x + x, ground + lp.y, inst.y + z);
  var ph = 0.0;
  var dir = vec2<f32>(1.0, 0.35);
  var bend = 0.0;
  if (weed < 0.5) {
    let g = grassGust(inst.xy, uv.y);
    dir = g.xy;
    ph = g.z;
    bend = ph * sqrt(max(uv.y, 0.0)) * lp.y;
    w.y -= bend * bend * 0.5 / max(lp.y, 0.02);
  } else {
    let id = fract(inst.x * 0.731 + inst.y * 0.417);
    let sw = uwVegSway(inst.xy, ground, lp.y, max(uv.y, 0.0), id, 0.72);
    w += sw;
    w.y = min(w.y, -0.12);
    dir = vec2<f32>(1.0, 0.0);
    bend = 0.0;
    ph = length(sw.xz);
  }
  w.x += bend * dir.x;
  w.z += bend * dir.y;
  if (gd < 16.0) {
    var d = bodyPush(w, 1.05);
    d *= min(1.0, lp.y / max(length(d), 1e-3)) * pow(max(uv.y, 0.0), 0.85);
    w += d;
    w.y -= dot(d, d) * 0.5 / max(lp.y, 0.05);
  }
  o.world = w;
  // Previous blade pose for the foliage motion vector. Same gust, one frame earlier.
  windClock = max(F.time - frameDt(), 0.0);
  var prev = vec3<f32>(inst.x + x, ground + lp.y, inst.y + z);
  var prevBend = 0.0;
  var prevDir = dir;
  if (weed < 0.5) {
    let gPrev = grassGust(inst.xy, uv.y);
    prevDir = gPrev.xy;
    prevBend = gPrev.z * sqrt(max(uv.y, 0.0)) * lp.y;
    prev.y -= prevBend * prevBend * 0.5 / max(lp.y, 0.02);
  } else {
    let idPrev = fract(inst.x * 0.731 + inst.y * 0.417);
    prev += uwVegSway(inst.xy, ground, lp.y, max(uv.y, 0.0), idPrev, 0.72);
    prev.y = min(prev.y, -0.12);
  }
  prev.x += prevBend * prevDir.x;
  prev.z += prevBend * prevDir.y;
  windClock = -1.0;
  o.prevWorld = prev;
  // Face of the blade, with enough skyward bias that a side-on tuft still reads.
  let face = vec3<f32>(-s, 0.58, c);
  o.nrm = normalize(face + vec3<f32>(dir.x * ph, 0.1, dir.y * ph));
  o.uv = uv;
  o.kind = weed;
  o.clip = F.viewProj * vec4<f32>(w, 1.0);
  return o;
}
@fragment fn fsGrass(in: GrassV) -> ${deferred ? 'GBuf' : '@location(0) vec4<f32>'} {
  landSpecRoughAA(in.nrm);
  if (in.uv.y < 0.0) { discard; }
  let ground = sampleField(in.world.xz).x;
  let mott = n2(in.world.xz * 0.35);
  var col = mix(vec3<f32>(0.1, 0.32, 0.07), vec3<f32>(0.46, 0.62, 0.16), in.uv.y);
  col = mix(col, mix(vec3<f32>(0.16, 0.4, 0.08), vec3<f32>(0.58, 0.66, 0.18), in.uv.y), mott * 0.42);
  if (ground > 4.0) {
    col = mix(col, col * vec3<f32>(0.78, 0.96, 0.74), 0.28 * smoothstep(4.0, 10.0, ground));
  }
  if (in.kind > 0.5) {
    // Shelf kelp and lagoon weed: honey-olive, luminous at the tip.
    col = mix(vec3<f32>(0.07, 0.26, 0.1), vec3<f32>(0.36, 0.56, 0.16), in.uv.y);
    col = mix(col, vec3<f32>(0.14, 0.4, 0.14), mott * 0.24);
    col = mix(col, col * vec3<f32>(1.02, 1.26, 0.7), n2(in.world.xz * 0.2) * 0.4);
    col *= 0.94 + 0.16 * n2(in.world.xz * 3.6 + vec2<f32>(in.uv.y, 0.0));
  } else {
    let sp = floor(in.tone * 4.0);
    var tipc = vec3<f32>(0.12, 0.42, 0.12);
    if (sp > 0.5) { tipc = vec3<f32>(0.58, 0.72, 0.14); }
    if (sp > 1.5) { tipc = vec3<f32>(0.72, 0.58, 0.16); }
    if (sp > 2.5) { tipc = vec3<f32>(0.46, 0.22, 0.07); }
    col = mix(col * (0.82 + 0.08 * sp), tipc, in.uv.y * 0.62);
    let dune = smoothstep(1.7, 0.35, ground) * smoothstep(0.05, 0.55, ground);
    col = mix(col, mix(vec3<f32>(0.38, 0.36, 0.14), vec3<f32>(0.62, 0.52, 0.18), in.uv.y), dune * 0.85);
  }
  let rib = smoothstep(0.1, 0.0, abs(in.uv.x - 0.5));
  col *= 0.72 + 0.14 * n2(in.world.xz * 1.6 + vec2<f32>(in.uv.y, 0.3)) + 0.06 * n2(in.uv * vec2<f32>(18.0, 7.0)) - rib * 0.06;
  col *= mix(0.58, 1.0, smoothstep(0.0, 0.32, in.uv.y));
  if (in.kind < 0.5) {
    col *= mix(0.62, 1.0, smoothstep(0.0, 0.5, max(in.world.y - ground, 0.0)));
  }
  // Geometric blade coverage — hard rim/tip cut (no soft alpha fringe haze).
  let edge = smoothstep(0.44, 0.5, abs(in.uv.x - 0.5));
  let tipA = smoothstep(0.90, 1.0, in.uv.y);
  var leafAlpha = clamp(1.0 - max(edge, tipA), 0.0, 1.0);
  var leafAmt = 0.82 + 0.5 * in.uv.y;
  if (in.kind > 0.5) {
    leafAlpha *= mix(1.0, 0.88, tipA);
    leafAmt = 1.15 + 0.5 * in.uv.y;
  }
  if (leafAlpha < 0.55) { discard; }
  // Phase 1: grass / weed blades share the Material preset path.
  let grassMat = matPresetGrass(col, leafAmt);
  ${deferred ? '{ var gb = gbufOf(grassMat.albedo, in.nrm, grassMat.leaf, grassMat.gloss, grassMat.wet); gb.vel = screenVel(in.world, in.prevWorld); return gb; }' : 'return vec4<f32>(shadeMaterial(in.world, in.nrm, grassMat), 1.0);'}
}

${typeof UNDERWATER_WGSL === 'string' ? UNDERWATER_WGSL : ''}
${FISH_WGSL}
${BUG_WGSL}
${BIRD_WGSL}
${typeof LAND_WGSL === 'string' ? LAND_WGSL : ''}
fn steepQ(i: i32) -> f32 {
  let v = F.steep[i >> 2];
  let k = i & 3;
  if (k == 0) { return v.x; }
  if (k == 1) { return v.y; }
  if (k == 2) { return v.z; }
  return v.w;
}

fn waveGain(len: f32, dist: f32) -> f32 {
  let squeezed = dist * dist * 0.0011 / max(abs(F.camPos.y), 1.0);
  let minLen = max(max(dist * 0.012, 2.5), squeezed);
  return smoothstep(minLen * 0.45, minLen * 1.5, len);
}

fn seaFade(dist: f32) -> f32 {
  let elev = max(abs(F.camPos.y), 1.0);
  let reach = mix(5200.0, 9200.0, sat(elev / 140.0));
  let squeezed = dist * dist * 0.00055 / elev;
  let low = smoothstep(reach, reach * 0.22, dist);
  let bandFade = 1.0 - smoothstep(elev * 5.0, elev * 36.0, squeezed);
  return low * bandFade;
}

fn seaBands(dist: f32, foot: f32) -> vec4<f32> {
  let elev = max(abs(F.camPos.y), 0.5);
  let alt = sat((elev - 12.0) / 200.0);
  let fine = smoothstep(420.0, 18.0, dist) * (1.0 - smoothstep(0.18, 3.2, foot));
  let farK = smoothstep(180.0, 980.0, dist) * mix(0.32, 0.72, alt) * (0.5 + 0.5 * smoothstep(0.12, 1.8, foot));
  let midK = sat(1.0 - fine - farK * 0.45);
  let roughLift = sat(farK * 0.7 + smoothstep(0.1, 1.6, foot) * 0.5 + alt * farK * 0.22);
  return vec4<f32>(fine, midK, farK, roughLift);
}

// Vapor 2026 / Cox–Munk RMS slope: grazing chrome damps as sigma rises (not flat Schlick).
fn waterFresnel(ndv: f32, rough: f32) -> f32 {
  let sigma = clamp(rough, 0.002, 0.45);
  let n = max(ndv, 0.001);
  let p = 5.0 * exp(-2.69 * sigma);
  return 0.02 + 0.98 * pow(1.0 - n, p) / (1.0 + 22.7 * pow(sigma, 1.5));
}

// One optical model for the FFT sheet and the FLIP sheet. The solvers stay where they are.
struct WaterLit {
  deep: vec3<f32>,
  shal: vec3<f32>,
  hemi: vec3<f32>,
}
fn waterBody(sunLit: f32) -> WaterLit {
  let skyHemi = hazeColor(vec3<f32>(0.0, 1.0, 0.0)) * 0.55
    + hazeColor(vec3<f32>(0.7, 0.35, 0.0)) * 0.12
    + hazeColor(vec3<f32>(-0.7, 0.35, 0.0)) * 0.12
    + hazeColor(vec3<f32>(0.0, 0.35, 0.7)) * 0.12
    + hazeColor(vec3<f32>(0.0, 0.35, -0.7)) * 0.12;
  // WPR-08: water fill tracks the same baked skyIrr * lit.y as ground shade().
  let bakeHemi = skyIrr(vec3<f32>(0.0, 1.0, 0.0));
  let skyHemiSync = mix(skyHemi, bakeHemi, 0.55);
  // One lighting state — moon fills hemi at night so shore water matches the sky bake.
  let night = sat(F.sunTrue.w);
  let moonLift = night * sat(F.astroB.w * 16.0);
  let hemi = skyHemiSync * (1.4 + 0.7 * max(F.sunDir.y, 0.0) + moonLift * 0.55);
  let hemiNorm = hemi / max(max(hemi.r, hemi.g), max(hemi.b, 1e-3));
  let bodyK = mix(0.45, 1.0, sunLit);
  var o: WaterLit;
  o.deep = F.deepC.rgb * bodyK * mix(vec3<f32>(1.0), hemiNorm, 0.22);
  o.shal = F.shalC.rgb * bodyK * mix(vec3<f32>(1.0), hemiNorm, 0.18);
  o.hemi = hemi;
  return o;
}
// Absorption from W_KD, plus a blue-green scatter. bedK raises absorption on the sand sheet.
fn waterSigma(bedK: f32) -> vec3<f32> {
  let sigmaA = W_KD * mix(9.2, 10.6, bedK);
  return sigmaA + vec3<f32>(0.020, 0.058, 0.066) + vec3<f32>(0.012, 0.004, 0.002);
}
// metres is the path through water. A short path on sand (bedK) is the sand.
fn waterColumn(sceneCol: vec3<f32>, metres: f32, sunLit: f32, bedK: f32, lit: WaterLit) -> vec3<f32> {
  let p = max(metres, 0.02);
  let sigmaT = waterSigma(bedK);
  let sigmaS = vec3<f32>(0.020, 0.058, 0.066);
  var trans = exp(-p * sigmaT);
  let mu = max(F.sunDir.y, 0.0);
  let sunIn = exp(-p * sigmaT * (0.32 + 0.28 * (1.0 - mu)));
  let insc = (sigmaS / max(sigmaT, vec3<f32>(1e-3))) * lit.shal * sunIn * (0.70 + 0.30 * mu) * (0.85 + 0.15 * sunLit);
  var scatter = mix(lit.shal * vec3<f32>(0.90, 1.14, 1.06), lit.deep, sat(p / 4.8)) * 0.62 + insc;
  // Thin sand path: prefer pore-dark wet film over high-trans glass tint.
  let sheet = bedK * smoothstep(0.55, 0.06, p);
  trans = mix(trans, max(trans, vec3<f32>(0.58, 0.62, 0.60)), sheet * 0.72);
  scatter = mix(scatter, sceneCol * vec3<f32>(0.58, 0.54, 0.48), sheet);
  return sceneCol * trans + scatter * (1.0 - trans);
}
// Bubbles take the sun on the lit side and the sky in shadow. Thin cover stays in the sky.
fn foamShade(N: vec3<f32>, cover: f32, sunLit: f32, hemi: vec3<f32>) -> vec3<f32> {
  let ndl = sat(dot(N, F.sunDir) * 0.62 + 0.38);
  // Warm grey bubble scatter — chalk 0.94 reads as soap foam under MagIC eyes.
  let alb = vec3<f32>(0.78, 0.82, 0.80);
  let sky = hemi * 0.22;
  let sun = F.sunCol * ndl * mix(0.55, 1.08, sunLit);
  // Dupuy–Bruneton: bubble multiple-scatter wrap so foam is not a Lambert slab.
  let wrap = sat((-dot(N, F.sunDir)) * 0.35 + 0.12) * sat(cover);
  return alb * (sky + sun * mix(0.45, 1.0, sat(cover)) + F.sunCol * wrap * 0.28 * sunLit);
}
// Photoreal foam: optical-depth aeration — green water transmits under lace; not chalk paint.
// Soft-sat dens so dense whitewater stays aerated water, not detergent white.
fn foamOptical(base: vec3<f32>, foamCol: vec3<f32>, cover: f32, optPath: f32, sunLit: f32) -> vec3<f32> {
  let dens = sat(cover);
  // Soft high-cover knee: dense crest stays aerated water, not detergent chalk.
  let densSoft = dens * mix(0.68, 0.86, dens);
  let path = max(optPath, 0.04);
  let tau = densSoft * densSoft * (0.78 + 1.55 * path);
  // Bubble extinction: red dies first; green-blue survives under thin lace.
  let sigma = vec3<f32>(2.2, 1.28, 1.08);
  let T = exp(-tau * sigma);
  let ms = foamCol * (0.42 + 0.38 * sunLit) * vec3<f32>(0.82, 0.98, 0.94);
  // Keep more base tint through dense lace so crest reads as water body.
  let keep = mix(1.0, 0.22, densSoft);
  let floorT = vec3<f32>(keep * 0.42);
  return base * max(T, floorT) + ms * (1.0 - T) * densSoft;
}
// A crest a few decimetres thick. The same W_KD: red dies, green-blue comes through.
fn crestGlow(V: vec3<f32>, amount: f32, sunLit: f32) -> vec3<f32> {
  let back = pow(sat(dot(normalize(vec3<f32>(F.sunDir.x, max(F.sunDir.y, 0.06), F.sunDir.z)), -V)), 2.6);
  let tint = exp(-W_KD * 28.0);
  // Vapor / Beer SSS: emerald scatter toward the eye through a thin crest.
  return F.sunCol * tint * vec3<f32>(0.62, 1.12, 1.08) * sat(amount) * (0.25 + 0.75 * back) * sunLit;
}

// Unpolarized dielectric. eta = n_incident / n_transmitted. Returns 1 inside total internal reflection.
fn fresnelDielectric(cosI: f32, eta: f32) -> f32 {
  let c = clamp(cosI, 0.0, 1.0);
  let sin2T = eta * eta * (1.0 - c * c);
  if (sin2T >= 1.0) { return 1.0; }
  let cosT = sqrt(1.0 - sin2T);
  let rs = (eta * c - cosT) / (eta * c + cosT);
  let rp = (c - eta * cosT) / (c + eta * cosT);
  return 0.5 * (rs * rs + rp * rp);
}

// Cox–Munk 1954 glitter (Vapor WebGPU 2026): Beckmann slope PDF + wind sheen. Dual GGX was a stand-in.
fn coxMunkGlint(N: vec3<f32>, V: vec3<f32>, sigma2: f32, fres: f32) -> vec3<f32> {
  let H = normalize(V + F.sunDir);
  let wind = normalize(F.wind.xy + vec2<f32>(1e-5, 0.0));
  let slope = H.xz / max(H.y, 0.08);
  let along = sat(dot(normalize(slope + wind * 1e-4), wind));
  let s2 = max(sigma2 * mix(1.32, 0.70, along * along), 0.0015);
  let c = max(dot(N, H), 0.05);
  let c2 = c * c;
  let lobe = exp(-(1.0 - c2) / (c2 * s2)) / (PI * s2 * c2 * c2);
  let sheen = exp(-(1.0 - c2) / (c2 * s2 * 7.0));
  let ndl = max(dot(N, F.sunDir), 0.0);
  return F.sunCol * (min(lobe, 30.0) + sheen * 0.32) * fres * ndl;
}

fn capillary(xz: vec2<f32>, dist: f32) -> vec2<f32> {
  let pix = max(dist * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.012);
  let chop = mix(0.22, 1.0, sat(F.ctrl.x)) * clamp(windAt(xz) / 4.5, 0.3, 2.2);
  let place = vec2<f32>(cos(F.ctrl.w), sin(F.ctrl.w));
  let trade = normalize(F.wind.xy + vec2<f32>(1e-5, 0.0));
  let wind = normalize(mix(place, trade, 0.55));
  var slope = vec2<f32>(0.0);
  let bands = array<vec3<f32>, 4>(
    vec3<f32>(3.1, 0.045, 0.85),
    vec3<f32>(1.15, 0.055, 1.15),
    vec3<f32>(0.42, 0.05, 1.55),
    vec3<f32>(0.16, 0.035, 2.1)
  );
  for (var b = 0; b < 4; b++) {
    let len = bands[b].x;
    let keep = smoothstep(pix * 0.9, pix * 7.0, len);
    if (keep <= 0.001) { continue; }
    for (var k = 0; k < 3; k++) {
      let ang = (f32(k) - 1.0) * 0.62 + f32(b) * 0.31;
      let ca = cos(ang);
      let sa = sin(ang);
      let dir = vec2<f32>(wind.x * ca - wind.y * sa, wind.x * sa + wind.y * ca);
      let kk = 6.2831853 / len;
      let ph = kk * dot(dir, xz) - sqrt(G * kk) * F.time * bands[b].z * max(F.ctrl.y, 0.0);
      let w = bands[b].y * keep * chop * select(0.4, 0.75, k < 2);
      slope += dir * cos(ph) * w;
    }
  }
  return slope;
}

struct Sea {
  disp: vec3<f32>,
  nrm: vec3<f32>,
  jac: f32,
  brk: f32,
}

fn shoreK(k: f32, depth: f32, band: f32) -> vec2<f32> {
  let kh0 = k * depth;
  let th0 = tanh(min(kh0, 8.0));
  let bunch = smoothstep(2.05, 0.28, kh0) * (1.0 - smoothstep(3.5, 4.5, band));
  let kHold = k / max(th0, 0.32);
  let kUse = mix(k, min(kHold, k * 1.55), bunch);
  let th = tanh(min(kUse * depth, 8.0));
  return vec2<f32>(kUse, max(th, 0.045));
}

fn shoalAmp(kUse: f32, th: f32, depth: f32) -> f32 {
  let kh = min(kUse * depth, 6.0);
  let kh2 = min(kh * 2.0, 10.0);
  let cgFrac = 0.5 * (1.0 + kh2 / max(sinh(kh2), 1e-3));
  let cgRel = max(sqrt(th) * cgFrac, 0.08) / 0.5;
  let grow = clamp(sqrt(1.0 / min(cgRel, 1.0)), 1.0, 1.4);
  return mix(1.0, grow, smoothstep(1.95, 0.15, kh));
}
fn depthAmpCap(As: f32, depth: f32) -> f32 {
  return min(As, 0.85 * depth + 0.62);
}

fn seaAt(xz: vec2<f32>, scale: f32, depth: f32) -> Sea {
  var d = vec3<f32>(0.0);
  var n = vec3<f32>(0.0, 1.0, 0.0);
  var jxx = 0.0;
  var jzz = 0.0;
  var jxz = 0.0;
  var brk = 0.0;
  let D = max(depth, 0.25);
  let scaleUse = max(scale, 0.7 * smoothstep(5.0, 0.6, D));
  let dist = length(F.camPos.xz - xz);
  let ampK = max(F.ctrl.x, 0.0);
  let spdK = F.ctrl.y;
  let frqK = max(F.ctrl.z, 0.2);
  let cs = cos(F.ctrl.w);
  let sn = sin(F.ctrl.w);
  let detailK = max(F.ripO.w, 0.0);
  let kP = 6.2831853 / F.waves[0].w * frqK;
  let wP = sqrt(G * kP);
  for (var i = 0; i < 8; i++) {
    if (f32(i) >= F.lit.z) { break; }
    let w = F.waves[i];
    let dir = vec2<f32>(w.x * cs - w.y * sn, w.x * sn + w.y * cs);
    let len = w.w / frqK;
    let k = 6.2831853 / len;
    let fade = waveGain(len, dist) * select(1.0, detailK, i >= 4);
    let feel = 1.0 - smoothstep(len * 0.08, len * 0.45, D);
    var As = w.z * ampK * scaleUse * fade * (1.0 + feel * 0.55);
    let Q = min(steepQ(i) + feel * 0.45, 1.05);
    // so the open sea is not a row of identical steep ridges.
    let deepW = smoothstep(1.6, 7.5, D);
    if (i < 2) { As *= mix(1.0, 0.42, deepW); }
    if (i == 0) { As *= 0.4 + 0.6 * sin(dot(dir, xz) * 0.062 - F.time * 0.045); }
    if (i == 1) { As *= 0.5 + 0.5 * sin(dot(dir, xz) * 0.09 + 1.3); }
    if (i >= 6) { As *= 0.65 + 0.35 * sin(dot(dir, xz) * 0.041 + F.time * 0.03); }
    let steep = k * As * Q;
    if (steep > 0.72) { As *= 0.72 / steep; }
    let collapse = 1.0 - smoothstep(0.35, 2.2, D);
    As *= 1.0 - collapse * 0.18;
    if (i < 2) { As *= mix(1.0, 1.04, smoothstep(4.5, 0.6, D)); }
    if (i >= 3 && i < 6) { As *= 0.22; }
    let sk = shoreK(k, D, f32(i));
    let kUse = sk.x;
    let thK = sk.y;
    let slow = sqrt(thK);
    if (i < 3) { As *= shoalAmp(kUse, thK, D); }
    As = depthAmpCap(As, D);
    let steepShore = kUse * As * Q;
    if (steepShore > 0.72) { As *= 0.72 / steepShore; }
    var omega = sqrt(G * kUse) * spdK * slow;
    if (i == 1) { omega = wP * (kUse / max(kP, 1e-3)) * spdK * slow; }
    // One heading for the whole crest. A per-vertex turn tears the phase, and
    // the torn height is a sawtooth along the skyline. The surf itself is the
    // shallow-water sheet, which runs up the beach.
    let dirN = dir;
    let drift = (n2(xz * 0.0041 + vec2<f32>(f32(i) * 7.3, 2.0)) + 0.5 * n2(xz * 0.011 + vec2<f32>(3.0, f32(i) * 4.1)) - 0.75) * 4.4 * deepW;
    let phase = kUse * dot(dirN, xz) + omega * F.time + drift;
    let s = sin(phase);
    let c = cos(phase);
    let wa = kUse * As;
    // Crest radius: horizontal fold stops before a Gerstner cusp. Height stays.
    let qFold = min(Q, 0.35 / max(kUse * max(As, 0.02), 0.15));
    d.x += qFold * As * dirN.x * c;
    d.z += qFold * As * dirN.y * c;
    d.y += As * s;
    n.x -= dirN.x * wa * c;
    n.z -= dirN.y * wa * c;
    n.y -= qFold * wa * s;
    if (i <= 2 && kUse * D < 2.35) {
      // Raised-cosine lip. Zero slope at the top, no sideways throw.
      let crestS = sat(s);
      let lobe = crestS * crestS * (3.0 - 2.0 * crestS);
      let breakK = lobe * smoothstep(2.8, 0.4, D) * fade;
      brk += breakK * select(0.7, select(1.0, 1.3, i == 0), i == 1);
      jxx += breakK * 0.45;
      jzz += breakK * 0.3;
    }
    // Height-only steepen in the surf. Horizontal throw folds the grid into a skirt.
    if (i < 2) {
      let shoreLean = smoothstep(2.15, 0.9, D) * (1.0 - smoothstep(0.6, 0.22, D));
      let crestLean = sat(s);
      let lean = shoreLean * crestLean * crestLean;
      d.y += As * lean * 0.16;
      brk = sat(brk + lean);
    }
    jxx += qFold * dirN.x * dirN.x * wa * s;
    jzz += qFold * dirN.y * dirN.y * wa * s;
    jxz += qFold * dirN.x * dirN.y * wa * s;
  }
  let flatten = seaFade(dist);
  n.x *= flatten;
  n.z *= flatten;
  n.y = mix(1.0, n.y, flatten);
  var o: Sea;
  o.disp = d;
  o.nrm = normalize(n);
  o.jac = (1.0 - jxx) * (1.0 - jzz) - jxz * jxz;
  o.brk = sat(brk);
  return o;
}

fn farOcean(xz: vec2<f32>) -> vec3<f32> {
  let S = seaAt(xz, 1.0, 30.0);
  let world = vec3<f32>(xz.x, 0.0, xz.y);
  let distS = length(world - F.camPos);
  let V = normalize(F.camPos - world);
  let pix = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.02);
  let elev = max(abs(F.camPos.y), 0.5);
  let foot = pix / pow(elev / max(distS, 0.1), 0.6);
  let band = seaBands(distS, foot);
  let cap = capillary(xz, distS / pow(max(V.y, 0.02), 0.6));
  let toCam = normalize(F.camPos.xz - xz + vec2<f32>(1e-4, 0.0));
  let calm = smoothstep(mix(2200.0, 5200.0, sat(elev / 120.0)), mix(280.0, 720.0, sat(elev / 120.0)), distS);
  let Nmacro = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), S.nrm, calm * 0.95));
  var N = normalize(Nmacro
    + vec3<f32>(cap.x, 0.0, cap.y) * calm * band.x * 0.45
    + vec3<f32>(toCam.x, 0.0, toCam.y) * 0.05 * (1.0 - calm * 0.45));
  N = normalize(vec3<f32>(N.x * (1.0 - band.z * 0.55), mix(N.y, 1.0, band.z * 0.28), N.z * (1.0 - band.z * 0.55)));
  let ndv = max(dot(N, V), 0.02);
  let rough = clamp(0.022 + sat(F.mat.x) * 0.08 + band.w * 0.06, 0.018, 0.16);
  let fres = waterFresnel(ndv, rough);
  var reflCol = skyColor(reflect(-V, N));
  let Rd = reflect(-V, N);
  if (Rd.y < 0.02) {
    reflCol = mix(F.deepC.rgb, reflCol, sat(Rd.y * 12.0 + 0.15));
  }
  reflCol = mix(reflCol, hazeColor(Rd), band.z * 0.22);
  let crest = smoothstep(0.5, 0.18, S.jac);
  let grain = n2(xz * 0.11 + vec2<f32>(F.time * 0.04, 0.0));
  let foam = sat(crest - 0.55) * smoothstep(0.42, 0.78, grain) * seaFade(distS)
    * max(F.mood.w, 0.0) * calm * (1.0 - smoothstep(0.4, 1.8, foot)) * (1.0 - band.z * 0.7);
  var base = mix(F.deepC.rgb, hazeColor(vec3<f32>(V.x, max(V.y, 0.02), V.z)) * 0.35 + F.deepC.rgb * 0.65, band.z * 0.55);
  base = mix(base, vec3<f32>(0.94, 0.95, 0.92) * F.day.rgb, foam * 0.4);
  let cs = cloudShade(xz, 0.0);
  base *= mix(0.55, 1.0, cs);
  var col = mix(base, reflCol, fres * (1.0 - foam * 0.5) * (1.0 - band.z * 0.15));
  col += coxMunkGlint(N, V, max(rough, 0.032) * max(rough, 0.032), fres) * mix(0.09, 0.03, band.z) * (1.0 - foam) * cs;
  col += boltOnSurf(world, N, 0.2);
  return airMix(col, -V, distS);
}

fn boltKink(y: f32, s: f32) -> f32 {
  let a = y / 310.0 + s;
  let b = y / 83.0 + s * 3.1;
  let c = y / 21.0 + s * 7.3;
  let fa = fract(a); let fb = fract(b); let fc = fract(c);
  return (mix(hash21(vec2<f32>(floor(a), s)), hash21(vec2<f32>(floor(a) + 1.0, s)), fa * fa * (3.0 - 2.0 * fa)) - 0.5) * 240.0
    + (mix(hash21(vec2<f32>(floor(b), s + 5.0)), hash21(vec2<f32>(floor(b) + 1.0, s + 5.0)), fb) - 0.5) * 60.0
    + (mix(hash21(vec2<f32>(floor(c), s + 9.0)), hash21(vec2<f32>(floor(c) + 1.0, s + 9.0)), fc) - 0.5) * 15.0;
}
fn boltLine(d: f32, w: f32) -> f32 {
  return w * w / (d * d + w * w) + 0.05 * w / (abs(d) + 12.0 * w);
}
fn boltSeen(rd: vec3<f32>) -> vec3<f32> {
  if (F.bolt.w * F.boltB.y <= 0.0) { return vec3<f32>(0.0); }
  let h = rd.xz;
  let hl = max(length(h), 1e-4);
  let to = F.bolt.xz - F.camPos.xz;
  let t = dot(to, h) / (hl * hl);
  if (t <= 0.0) { return vec3<f32>(0.0); }
  let y = F.camPos.y + rd.y * t;
  let top = F.cldB.z * 1000.0 + 120.0;
  if (y < 0.0 || y > top) { return vec3<f32>(0.0); }
  let q = (to.x * h.y - to.y * h.x) / hl;
  let s = F.boltB.x;
  let w = max(2.6, t * hl * 0.0014);
  let k0 = boltKink(y, s) - boltKink(0.0, s);
  var g = boltLine(q - k0, w);
  for (var i = 0; i < 2; i++) {
    let fs = s + 13.0 + f32(i) * 17.0;
    let y0 = top * (0.5 + 0.3 * hash21(vec2<f32>(fs, 1.0)));
    let y1 = y0 * (0.25 + 0.4 * hash21(vec2<f32>(fs, 2.0)));
    if (y < y0 && y > y1) {
      let side = select(-1.0, 1.0, hash21(vec2<f32>(fs, 3.0)) > 0.5);
      let kf = boltKink(y0, s) - boltKink(0.0, s) + (y0 - y) * side * (0.35 + 0.5 * hash21(vec2<f32>(fs, 4.0)))
        + (boltKink(y, fs) - boltKink(y0, fs)) * 0.6;
      g += boltLine(q - kf, w * 0.7) * 0.4 * smoothstep(y1, y1 + (y0 - y1) * 0.4, y);
    }
  }
  // Channel is a thin guide; volume scatter (boltAt) carries the storm look — keep this modest.
  return BOLT_C * (F.bolt.w * 22.0 * g * smoothstep(top, top - 160.0, y) * exp(-t * hl * F.wx.x * 0.00012));
}
@fragment fn fsSky(in: SkyV) -> @location(0) vec4<f32> {
  let rd = normalize(F.fwd + F.right * in.ndc.x * F.tanHalf * F.aspect + F.upv * in.ndc.y * F.tanHalf);
  let ukSky = max(underK(), 1.0 - smoothstep(-0.05, 0.42, F.camPos.y));
  var colUw = vec3<f32>(0.0);
  var haveUw = false;
  if (ukSky > 0.02) {
    if (rd.y < 0.12) {
      let bed0 = seaBedAt(F.camPos.xz);
      var t = 1.0;
      var hit = false;
      if (rd.y < -1e-4) {
        t = clamp((bed0 - F.camPos.y) / rd.y, 0.5, 2400.0);
        for (var k = 0; k < 10; k++) {
          let pk = F.camPos + rd * t;
          let dyk = pk.y - seaBedAt(pk.xz);
          if (abs(dyk) < 0.12) { break; }
          t = clamp(t - dyk / min(rd.y, -1e-4), 0.5, 2400.0);
        }
        hit = true;
      } else {
        var wp = F.camPos + rd * t;
        for (var i = 0; i < 40; i++) {
          let bed = seaBedAt(wp.xz);
          let dy = wp.y - bed;
          if (dy < 0.12) { hit = true; break; }
          t += clamp(dy * 0.9 / 0.08, 0.6, 28.0);
          if (t > 900.0) { break; }
          wp = F.camPos + rd * t;
        }
      }
      if (hit) {
        var t0 = max(t * 0.92, 0.2);
        var t1 = min(t * 1.08 + 8.0, 2500.0);
        for (var j = 0; j < 14; j++) {
          let tm = 0.5 * (t0 + t1);
          let pm = F.camPos + rd * tm;
          if (pm.y > seaBedAt(pm.xz)) { t0 = tm; } else { t1 = tm; }
        }
        let ph = F.camPos + rd * t1;
        let hy = seaBedAt(ph.xz);
        let n = seaBedNormal(ph.xz);
        colUw = shadeFarBed(vec3<f32>(ph.x, hy, ph.z), n);
        haveUw = true;
      }
    }
    if (!haveUw) {
      let haze = waterFogIn(F.camPos, rd, mix(90.0, 160.0, sat(-rd.y * 0.5 + 0.5)));
      let up = sat(rd.y * 2.2);
      colUw = haze * mix(1.0, 0.62, up) * mix(vec3<f32>(1.0), vec3<f32>(1.06, 0.94, 0.86), up);
      haveUw = true;
    }
    if (ukSky > 0.94) { return vec4<f32>(colUw, 1.0); }
  }
  let seen = boltSeen(rd);
  var colAir = skyColor(rd) + seen;
  if (rd.y < -0.0003 && F.camPos.y > -0.15 && ukSky < 0.92) {
    let t = -F.camPos.y / rd.y;
    if (t > 1.0 && t < 250000.0) {
      let xz = F.camPos.xz + rd.xz * t;
      colAir = mix(farOcean(xz) + seen, colAir, sat(ukSky * 1.15));
    }
  }
  if (haveUw) { return vec4<f32>(mix(colAir, colUw, ukSky), 1.0); }
  return vec4<f32>(colAir, 1.0);
}

struct WaterV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) xz0: vec2<f32>,
  @location(2) sheet: f32,
  @location(3) live: f32,
  @location(4) nrm: vec3<f32>,
  @location(5) wash: f32,
}
struct BrkEvt {
  live: f32, curl: f32, collapse: f32, brk: f32, jac: f32,
  disp: vec3<f32>, nrm: vec3<f32>, dirN: vec2<f32>, depth: f32, vel: vec2<f32>,
  h: f32, lean: f32, foam: f32, wet: f32,
}
fn breakerEvt(xz: vec2<f32>) -> BrkEvt {
  var o: BrkEvt;
  o.live = 0.0; o.curl = 0.0; o.collapse = 0.0; o.brk = 0.0; o.jac = 1.0;
  o.disp = vec3<f32>(0.0); o.nrm = vec3<f32>(0.0, 1.0, 0.0);
  o.dirN = -SH.sea; o.depth = 30.0; o.vel = vec2<f32>(0.0);
  o.h = 0.0; o.lean = 0.0; o.foam = 0.0; o.wet = 0.0;
  let field = sampleField(xz);
  o.depth = max(-field.x, 0.2);
  let belt = smoothstep(3.2, 0.35, o.depth) * smoothstep(0.35, -0.15, field.x);
  if (belt < 0.01) { return o; }
  let S = seaAt(xz, field.y, o.depth);
  o.disp = S.disp; o.nrm = S.nrm; o.jac = S.jac;
  o.dirN = -SH.sea;
  let sh = shoreFetch(xz);
  o.vel = select(S.disp.xz, sh.vel, sh.inside > 0.5);
  let crest = sat(S.disp.y * 1.4);
  o.h = max(S.disp.y, 0.0) * belt;
  o.brk = S.brk * belt;
  o.curl = sat(S.brk * crest) * belt;
  o.collapse = sat(S.brk * (1.0 - crest * 0.35)) * belt;
  o.lean = o.curl;
  o.foam = o.brk;
  o.wet = sat(o.collapse + sh.wet * 0.5) * belt;
  o.live = sat(o.brk + o.curl) * belt;
  return o;
}
fn ripAt(xz: vec2<f32>) -> vec3<f32> {
  let dom = max(F.ripO.z, 1.0);
  let uv = (xz - F.ripO.xy) / dom;
  let fade = smoothstep(0.0, 0.07, uv.x) * smoothstep(1.0, 0.93, uv.x)
           * smoothstep(0.0, 0.07, uv.y) * smoothstep(1.0, 0.93, uv.y);
  if (fade <= 0.0) { return vec3<f32>(0.0); }
  let p = clamp(vec2<i32>(uv * 255.0), vec2<i32>(0), vec2<i32>(254));
  let h = textureLoad(ripTex, p, 0).r;
  let hx = textureLoad(ripTex, p + vec2<i32>(1, 0), 0).r;
  let hz = textureLoad(ripTex, p + vec2<i32>(0, 1), 0).r;
  let e = dom / 255.0;
  let k = F.shalC.w * fade;
  return vec3<f32>(h * k, (h - hx) / e * k * 0.85, (h - hz) / e * k * 0.85);
}
fn oceanRot(xz: vec2<f32>) -> vec2<f32> {
  let cs = cos(F.ctrl.w);
  let sn = sin(F.ctrl.w);
  return vec2<f32>(xz.x * cs - xz.y * sn, xz.x * sn + xz.y * cs);
}
${OCEAN_TAP_WGSL}

fn oceanDispArr(layer: i32, xz: vec2<f32>, size: f32) -> vec4<f32> {
  let d = oceanTapArr(oceanArr, layer, oceanRot(xz) / size);
  let h = oceanVecWorld(vec2<f32>(d.x, d.z), F.ctrl.w);
  return vec4<f32>(h.x, d.y, h.y, d.w);
}

fn oceanGradArr(layer: i32, xz: vec2<f32>, size: f32) -> vec4<f32> {
  let g = oceanTapArr(oceanArr, layer, oceanRot(xz) / size);
  let s = oceanVecWorld(g.xy, F.ctrl.w);
  return vec4<f32>(s.x, s.y, g.z, g.w);
}
fn momTapArr(layer: i32, xz: vec2<f32>, size: f32, mip: i32) -> vec4<f32> {
  let dim = max(128 >> u32(mip), 1);
  let q = fract(oceanRot(xz) / size) * f32(dim);
  let i = vec2<i32>(floor(q));
  let f = fract(q);
  let mask = i32(dim) - 1;
  let k = i & vec2<i32>(mask);
  let j = (i + 1) & vec2<i32>(mask);
  return mix(
    mix(textureLoad(oceanArr, k, layer, mip), textureLoad(oceanArr, vec2<i32>(j.x, k.y), layer, mip), f.x),
    mix(textureLoad(oceanArr, vec2<i32>(k.x, j.y), layer, mip), textureLoad(oceanArr, j, layer, mip), f.x),
    f.y
  );
}
fn slopeMipVar(layer: i32, xz: vec2<f32>, size: f32, foot: f32) -> f32 {
  let texel = size / 128.0;
  let mip = clamp(log2(max(foot / max(texel, 0.001), 1.0)), 0.0, 7.0);
  let m0 = i32(floor(mip));
  let m1 = min(m0 + 1, 7);
  let m = mix(momTapArr(layer, xz, size, m0), momTapArr(layer, xz, size, m1), fract(mip));
  let vx = max(m.z - m.x * m.x, 0.0);
  let vz = max(m.w - m.y * m.y, 0.0);
  return vx + vz;
}

fn shapeDisp(xz: vec2<f32>) -> vec4<f32> {
  let a = oceanDispArr(0, xz, 180.0);
  let r = vec2<f32>(xz.x * 0.80 - xz.y * 0.60, xz.x * 0.60 + xz.y * 0.80);
  let b = oceanDispArr(0, r + vec2<f32>(37.0, 19.0), 113.0);
  let bh = vec2<f32>(b.x * 0.80 + b.z * 0.60, -b.x * 0.60 + b.z * 0.80);
  let seaE = mix(0.32, 1.12, sat(F.ctrl.x));
  return vec4<f32>(
    (a.x + bh.x * 0.28) * seaE,
    (a.y + b.y * 0.28) * seaE,
    (a.z + bh.y * 0.28) * seaE,
    min(a.w, mix(1.0, b.w, 0.35))
  );
}

fn shapeField(xz: vec2<f32>) -> vec4<f32> {
  let a = oceanGradArr(1, xz, 180.0);
  let dist = length(xz - F.camPos.xz);
  let close = 1.0 - smoothstep(180.0, 1800.0, dist);
  let r = vec2<f32>(xz.x * 0.80 - xz.y * 0.60, xz.x * 0.60 + xz.y * 0.80);
  let b = oceanGradArr(1, r + vec2<f32>(37.0, 19.0), 113.0);
  let bs = vec2<f32>(b.x * 0.80 + b.y * 0.60, -b.x * 0.60 + b.y * 0.80);
  let seaE = mix(0.32, 1.12, sat(F.ctrl.x));
  return vec4<f32>(
    (a.x + bs.x * 0.28 * close) * seaE,
    (a.y + bs.y * 0.28 * close) * seaE,
    sat(a.z + b.z * 0.32 * close),
    (a.w + b.w * 0.28 * close) * seaE
  );
}

fn chopDisp(xz: vec2<f32>) -> vec4<f32> {
  let a = oceanDispArr(2, xz, 28.0);
  let r = vec2<f32>(xz.x * 0.87 + xz.y * 0.49, -xz.x * 0.49 + xz.y * 0.87);
  let b = oceanDispArr(2, r + vec2<f32>(11.0, 5.0), 17.3);
  let bh = vec2<f32>(b.x * 0.87 - b.z * 0.49, b.x * 0.49 + b.z * 0.87);
  let seaE = mix(0.35, 1.15, sat(F.ctrl.x));
  return vec4<f32>(
    (a.x + bh.x * 0.36) * seaE,
    (a.y + b.y * 0.36) * seaE,
    (a.z + bh.y * 0.36) * seaE,
    min(a.w, mix(1.0, b.w, 0.4))
  );
}

fn chopField(xz: vec2<f32>, pix: f32) -> vec4<f32> {
  let keep = 1.0 - smoothstep(0.16, 3.6, pix);
  if (keep <= 0.001) { return vec4<f32>(0.0); }
  let seaE = mix(0.35, 1.15, sat(F.ctrl.x));
  let a = oceanGradArr(3, xz, 28.0);
  let r = vec2<f32>(xz.x * 0.87 + xz.y * 0.49, -xz.x * 0.49 + xz.y * 0.87);
  let b = oceanGradArr(3, r + vec2<f32>(11.0, 5.0), 17.3);
  let bs = vec2<f32>(b.x * 0.87 - b.y * 0.49, b.x * 0.49 + b.y * 0.87);
  return vec4<f32>(
    (a.x + bs.x * 0.48) * keep * seaE,
    (a.y + bs.y * 0.48) * keep * seaE,
    sat(a.z + b.z * 0.45) * keep,
    (a.w + b.w * 0.48) * keep * seaE
  );
}

fn glintField(xz: vec2<f32>) -> vec2<f32> {
  let g = oceanGradArr(5, xz, 4.5);
  return g.xy * mix(0.45, 1.15, sat(F.ctrl.x));
}

// Universal whole-island breaking-wave & shoaling surf field (Tier B):
// Runs around all 360 degrees of the island shoreline (sDist in [-1.2, 26] m) using the
// exact same coastal phase equation as the active 3D FLIP solver (openWaveAt) so Tier A
// and Tier B seamlessly lock crests, foam lines, and swash with zero boundary seam.
// Returns zero outside sDist >= 26 m so open-sea spectral FFT displacement is 100% untouched.
struct CoastWave {
  eta: f32,
  grad: vec2<f32>,
  dispXZ: vec2<f32>,
  weight: f32,
  crest: f32,
  bore: f32,
  swash: f32,
  sss: f32,
}

fn islandShoreWave(xz: vec2<f32>, coast: vec4<f32>) -> CoastWave {
  var o: CoastWave;
  o.eta = 0.0; o.grad = vec2<f32>(0.0); o.dispXZ = vec2<f32>(0.0);
  o.weight = 0.0; o.crest = 0.0; o.bore = 0.0; o.swash = 0.0; o.sss = 0.0;
  let sDist = coast.z;
  if (sDist >= 26.0 || sDist <= -1.4) { return o; }

  let bed = coast.x;
  let shoreExp = clamp(coast.w, 0.55, 1.05);
  let surfW = smoothstep(26.0, 12.0, sDist) * smoothstep(-1.3, 0.25, sDist);
  if (surfW <= 0.002) { return o; }

  let amp = max(SH.amp, 0.25) * shoreExp;
  let spd = max(SH.spd, 0.4);
  let frq = clamp(SH.frq, 0.5, 1.8);
  let D = clamp(-bed, 0.35, 6.0);

  // Along-shore groupiness so crests are not a perfect SDF ring of identical peaks.
  let alongMod = 0.42 * sin(xz.x * 0.041 - xz.y * 0.033)
    + 0.28 * sin(xz.x * 0.073 + xz.y * 0.058 + 1.1)
    + 0.16 * sin(xz.x * 0.118 - xz.y * 0.092 + 2.4);
  let alongMod2 = -0.22 * sin(xz.x * 0.056 + xz.y * 0.047)
    + 0.18 * cos(xz.x * 0.089 - xz.y * 0.071);

  let k1 = 0.44 * frq;
  let w1 = sqrt(G * k1 * tanh(min(k1 * max(D, 1.3), 6.0))) * spd;
  let grp = 0.78 + 0.24 * sin(0.065 * sDist + 0.16 * F.time + alongMod * 0.6);
  // Stronger whole-island crash energy (still C∞ cnoidal — no Stokes/skew saw).
  // Phase-locked with shore.openWaveAt a1 so Tier A/B lips match.
  let a1 = 0.78 * amp * grp;
  let ph1 = k1 * sDist + alongMod + w1 * F.time;

  let k2 = 0.66 * frq;
  let w2 = sqrt(G * k2 * tanh(min(k2 * max(D, 1.0), 6.0))) * spd;
  let a2 = 0.18 * amp;
  let ph2 = k2 * sDist + alongMod2 + w2 * F.time + 1.4;

  // Cnoidal-style train (C∞). No Stokes 2nd-harmonic saw and no phase-skew kinks:
  // those read as a repeating triangle wave on the polar sea disk. Shoaling only
  // raises the peak power; the trough stays round.
  let shoal = smoothstep(18.0, 4.5, sDist) * smoothstep(-0.2, 2.2, sDist);
  let c1 = cos(ph1);
  let s1 = sin(ph1);
  let c2 = cos(ph2);
  let s2 = sin(ph2);
  let mCn = mix(1.38, 2.62, shoal);
  let raised = max(0.5 + 0.5 * c1, 1e-4);
  let cn = pow(raised, mCn);
  // Same crash envelope as shore.openWaveAt (was 0.92 — Tier B undercut FLIP lips).
  let eta = clamp(a1 * (1.68 * cn - 0.50) + a2 * c2 * 0.42, -0.70, 1.85);

  let seaN = coastNormal(xz);
  let dCn = mCn * pow(raised, mCn - 1.0) * (-0.5 * s1);
  let dEta1 = a1 * 1.68 * dCn * k1;
  let dEta2 = -a2 * 0.42 * s2 * k2;
  let gradS = clamp(dEta1 + dEta2, -1.15, 1.15);
  let gradUse = mix(gradS, clamp(gradS, -0.42, 0.42), smoothstep(12.0, 2.2, sDist));

  let swashFade = smoothstep(-0.6, 1.6, sDist);
  o.eta = eta * swashFade;
  o.grad = seaN * gradUse * swashFade;
  // Gentle onshore Stokes drift. A large throw on a coarse cell is a polygon lip.
  o.dispXZ = -seaN * (a1 * 0.22 * shoal * s1) * smoothstep(0.9, 6.5, sDist);
  o.weight = surfW;

  // Plunging/spilling breaker: foam and a smooth roller, not a kinked face.
  let brkEnv = smoothstep(15.5, 4.8, sDist) * smoothstep(0.3, 2.4, sDist);
  o.crest = smoothstep(0.22, 0.92, cn) * brkEnv * smoothstep(0.25, 0.72, amp);
  o.bore = smoothstep(0.08, 0.76, cos(ph1 + 0.72)) * smoothstep(9.5, 2.2, sDist) * smoothstep(0.35, 1.7, sDist) * shoreExp;
  let swPhase = cos(ph1 + 1.25);
  let swWave = smoothstep(-0.05, 0.78, swPhase);
  let tipAt = mix(1.45, 0.10, swWave);
  let tip = exp(-abs(sDist - tipAt) * mix(1.8, 4.2, swWave));
  let sheet = smoothstep(2.6, 0.25, sDist) * smoothstep(-0.9, 0.06, sDist);
  o.swash = sheet * tip * swWave * shoreExp;
  o.sss = smoothstep(0.12, 0.88, cn) * brkEnv * (0.45 + 0.55 * shoal);
  let front = sat(smoothstep(0.02, 0.62, -s1)) * smoothstep(0.12, 0.78, c1) * shoal;
  let lean = min(0.30, a1 * 0.40) * front * smoothstep(1.1, 6.0, sDist);
  o.dispXZ -= seaN * lean;
  let crestLift = front * smoothstep(9.0, 2.4, sDist) * smoothstep(1.0, 2.8, sDist) * min(0.22, a1 * 0.32);
  o.eta += crestLift;
  let up = smoothstep(0.1, 0.8, swWave);
  let beach = smoothstep(0.85, -0.08, sDist) * smoothstep(-1.32, -0.18, sDist);
  let sheetH = up * beach * min(0.20, 0.07 + a1 * 0.24) * shoreExp;
  let drain = (1.0 - up) * beach;
  o.eta = mix(o.eta, max(o.eta * mix(1.0, 0.18, drain) + sheetH, sheetH * (1.0 - drain * 0.55)), beach);
  o.dispXZ += seaN * drain * 0.08;
  o.grad += seaN * front * min(0.16, a1 * 0.26);
  o.crest = max(o.crest * 0.82, front * 0.62);
  o.bore = max(o.bore, front * 0.42 * smoothstep(10.0, 2.5, sDist));
  return o;
}

// Smooth ownership mask for the active camera-following 3D FLIP/PIC shoreline fluid patch:
// Keeps Tier B whole-island surf solid underneath the seaward & lateral coupling margins so
// Tier A 3D breaking waves transition into Tier B with zero visible seam or exposed gap.
// Wide feathers: ownership never snaps when the patch remaps or the eye approaches from height.
fn fluidZoneOwn(xz: vec2<f32>) -> f32 {
  if (SH.pad < 0.5) { return 0.0; }
  let d = xz - SH.origin;
  let u = dot(d, SH.along);
  let v = dot(d, SH.sea);
  let lu = SH.nx * SH.dx;
  let lv = SH.nz * SH.dx;
  // Extra-wide feathers so the 96×32 FLIP+SSFR patch remaps into FFT/coast with no pop.
  let uIn = smoothstep(0.2, 16.0, u) * smoothstep(lu - 0.2, lu - 16.0, u);
  let vIn = smoothstep(lv - 2.0, lv - 20.0, v) * smoothstep(-3.6, 4.0, v);
  let bed = sampleCoast(xz).x;
  let shallowIn = smoothstep(-1.45, -0.05, bed);
  return uIn * vIn * shallowIn;
}

// surface never disagrees with the mesh at grazing views.
fn waveWeights(dist: f32, foot: f32, footLong: f32, scale: f32) -> vec4<f32> {
  let open = mix(0.45, 1.0, scale);
  let band = seaBands(dist, foot);
  let swell = seaFade(dist);
  let elev = max(abs(F.camPos.y), 0.5);
  let elevK = sat(elev / 180.0);
  // Wider near band so shape/chop morph with altitude instead of popping at a fixed radius.
  let shape = smoothstep(mix(1400.0, 3000.0, elevK), mix(80.0, 220.0, elevK), dist)
    * (1.0 - smoothstep(4.5, 85.0, footLong))
    * open * mix(1.0, 0.55, band.z);
  let chopCut = mix(3.4, 1.45, sat(elev / 120.0));
  let chop = (1.0 - smoothstep(0.12, chopCut, foot)) * smoothstep(1100.0, mix(48.0, 120.0, elevK), dist)
    * open * (0.28 + 0.72 * band.x);
  let cap = mix(0.02, 0.30, band.x) * (1.0 - smoothstep(0.05, 1.7, foot)) * open;
  return vec4<f32>(swell, shape, chop, cap);
}

const WGRID: f32 = ${(wgrid - 1).toFixed(1)};
// exponent, F.gridO the snapped centre.
const SEA_SPLIT: f32 = 0.72;
const SEA_INNER: f32 = 8000.0;
fn seaRadius(t: f32) -> f32 {
  let k = max(F.pad0, 2.0);
  let reach = max(F.cover, SEA_INNER);
  if (t <= SEA_SPLIT) {
    let u = t / SEA_SPLIT;
    return SEA_INNER * (exp(k * u) - 1.0) / (exp(k) - 1.0);
  }
  let u = (t - SEA_SPLIT) / (1.0 - SEA_SPLIT);
  return SEA_INNER * exp(log(reach / SEA_INNER) * u);
}
fn seaCell(dist: f32) -> f32 {
  let k = max(F.pad0, 2.0);
  let radial = k * (dist + SEA_INNER / (exp(k) - 1.0)) / (SEA_SPLIT * WGRID);
  let arc = dist * 6.28318530718 / WGRID;
  return max(radial, arc);
}
// smoothstep, so a grid snap cannot pop a ring.
fn seaLod(dist: f32, depth: f32) -> vec2<f32> {
  let elev = max(abs(F.camPos.y), 0.5);
  // Wider graze morph so chop does not pop when diving from altitude or skimming.
  let graze = sat(elev / max(dist * 0.42, 1.0));
  let cell = seaCell(dist);
  let shallow = 1.0 - smoothstep(0.4, 3.5, depth);
  // Broader Nyquist handoffs so cascade detail eases out instead of ringing off.
  let swell = 1.0 - smoothstep(mix(3.6, 5.8, shallow), mix(24.0, 36.0, shallow), cell);
  let chopL = (1.0 - smoothstep(mix(0.75, 1.5, shallow), mix(7.2, 11.5, shallow), cell))
            * smoothstep(0.004, 0.28, graze);
  return vec2<f32>(swell, chopL);
}

// Pure spectral 3D open-sea displacement with Nyquist-safe LOD and whole-island
// coastal shoaling (open sea beyond sDist >= 26 m is 100% untouched).
fn spectralSurf(xz: vec2<f32>, coast: vec4<f32>, depth: f32) -> vec3<f32> {
  let scale = coast.y;
  let dist = length(xz - F.camPos.xz);
  let elev = max(abs(F.camPos.y), 0.15);
  let cell = seaCell(dist);
  let lod = seaLod(dist, depth);
  // Continuous geom LOD from any eye height — very wide near edge so displacement never pops in.
  let elevK = sat(elev / 200.0);
  let geomFar = mix(1600.0, 3600.0, elevK);
  let geomNear = mix(160.0, 360.0, elevK);
  let geom = smoothstep(geomFar, geomNear, dist);
  let open = mix(0.26, 1.0, scale);
  let dFade = smoothstep(0.02, 1.6, depth);
  let horizK = smoothstep(1.8, 5.5, depth) * smoothstep(260.0, 35.0, dist) * open;

  let d0 = shapeDisp(xz);
  let d1 = chopDisp(xz);
  let ySpec = (d0.y * lod.x + d1.y * lod.y * 0.55) * geom * open * dFade;
  var dxz = (d0.xz * lod.x + d1.xz * lod.y * 0.45) * horizK * geom;

  let cw = islandShoreWave(xz, coast);
  // Open-sea chop stays inside the cell cap. The shore pitch is added after
  // it, and islandShoreWave already keeps that pitch at or under 0.22 m.
  let chopCap = max(cell * 0.32, 0.12);
  let chopLen = length(dxz);
  if (chopLen > chopCap) { dxz *= chopCap / chopLen; }
  dxz += cw.dispXZ * cw.weight * geom;

  let y = mix(ySpec, ySpec * 0.32 + cw.eta * 0.95, cw.weight * 0.88)
        + ripAt(xz).x * geom * lod.y * dFade;
  // Overhead rings are wider than the face. Ease residual cell edges lightly;
  // denser nearshore packing already kills most jagged faces — keep crash height.
  let coarse = smoothstep(1.15, 2.8, cell) * cw.weight;
  let yOut = mix(y, y * 0.90, coarse);
  let dxzOut = dxz * mix(1.0, 0.70, coarse);
  return vec3<f32>(dxzOut.x, yOut, dxzOut.y);
}

@vertex fn vsWater(@location(0) uv: vec2<f32>) -> WaterV {
  let ang = uv.x * 6.28318530718;
  let xz = F.gridO + vec2<f32>(cos(ang), sin(ang)) * seaRadius(uv.y);
  let coast = sampleCoast(xz);
  let depth = max(-coast.x, 0.05);
  let disp = spectralSurf(xz, coast, depth);
  let coastOwn = coastOwnership(coast.z, coast.x);
  let fOwn = fluidZoneOwn(xz);
  // One mesh. Open sea is spectralSurf. Inside the camera's shore volume the
  // FLIP column drives the same vertices: crash, wash, run-up, backwash.
  // An empty column stays on the heightfield. The step is clamped to 0.28 m
  // so the triangles do not fold. A coarse cell fades back to the wave.
  // Splash spheres stay off; the continuous volume is the visible fluid.
  var ySurf = disp.y;
  var push = vec2<f32>(0.0);
  var pSlope = vec2<f32>(0.0);
  var wash = 0.0;
  var coastDepth = 0.0;
  if (coastOwn > 0.0) {
    let surface = coastSurface(xz);
    coastDepth = surface.y;
    ySurf = mix(ySurf, surface.x, coastOwn);
    pSlope = surface.zw;
  }
  if (fOwn > 0.02) {
    let sh = shoreFetch(xz);
    let has = smoothstep(0.025, 0.10, sh.h);
    let cell = seaCell(length(xz - F.camPos.xz));
    let fine = 1.0 - smoothstep(0.65, 2.1, cell);
    let meet = smoothstep(0.04, 0.62, fOwn) * sh.inside * has * fine;
    // Let the particle free surface raise the mesh lip (old ±0.28 m erased plunging crests).
    let eta = clamp(sh.eta, ySurf - 0.40, ySurf + 0.95);
    ySurf = mix(ySurf, eta, meet);
    push = sh.vel * meet * 0.08;
    let pLen = length(push);
    if (pLen > 0.16) { push *= 0.16 / pLen; }
    if (meet > 0.08) {
      let e = max(SH.dx, 0.45);
      let hx = shoreFetch(xz + vec2<f32>(e, 0.0)).eta;
      let hz = shoreFetch(xz + vec2<f32>(0.0, e)).eta;
      let localSlope = vec2<f32>(hx - sh.eta, hz - sh.eta) / e;
      pSlope = mix(pSlope, localSlope * min(1.0, 0.55 / max(length(localSlope), 1e-4)), meet);
    }
    wash = meet;
  }
  // Shin-deep water lies down outside the particle sheet. The sheet itself
  // is the wash, so it is not flattened back into the sand.
  let lay = smoothstep(1.8, 0.12, depth) * smoothstep(7.0, 1.0, coast.z) * (1.0 - max(wash, coastOwn));
  ySurf = mix(ySurf, ySurf * 0.6, lay);
  let flat = 1.0 - lay * 0.7;
  var o: WaterV;
  let horizontal = (disp.xz * (1.0 - coastOwn) + push) * flat;
  o.world = vec3<f32>(xz.x + horizontal.x, ySurf, xz.y + horizontal.y);
  o.xz0 = xz;
  o.sheet = coastDepth;
  o.live = coastOwn;
  o.nrm = vec3<f32>(pSlope.x, 0.0, pSlope.y);
  o.wash = wash;
  o.clip = F.viewProj * vec4<f32>(o.world, 1.0);
  return o;
}

@vertex fn vsShore(@location(0) uv: vec2<f32>) -> WaterV {
  var o: WaterV;
  o.world = vec3<f32>(0.0, -8.0, 0.0);
  o.xz0 = vec2<f32>(0.0);
  o.sheet = 1.0;
  o.live = 0.0;
  o.nrm = vec3<f32>(0.0);
  o.wash = 0.0;
  o.clip = vec4<f32>(0.0, -2.0, 0.0, 1.0);
  return o;
}

@vertex fn vsBreaker(@location(0) uv: vec2<f32>) -> WaterV {
  var o: WaterV;
  o.world = vec3<f32>(0.0, -8.0, 0.0);
  o.xz0 = vec2<f32>(0.0);
  o.sheet = 2.0;
  o.live = 0.0;
  o.nrm = vec3<f32>(0.0);
  o.wash = 0.0;
  o.clip = vec4<f32>(0.0, -2.0, 0.0, 1.0);
  return o;
}

fn worldAt(frag: vec2<f32>, depth: f32) -> vec3<f32> {
  let uv = frag / F.res;
  let ndc = vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
  let w = F.invViewProj * ndc;
  return w.xyz / max(w.w, 1e-4);
}

fn depthNormal(px: vec2<i32>, dep: f32) -> vec3<f32> {
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let o = worldAt(vec2<f32>(px) + 0.5, dep);
  let pxR = min(px + vec2<i32>(1, 0), lim);
  let pxU = min(px + vec2<i32>(0, 1), lim);
  let r = worldAt(vec2<f32>(pxR) + 0.5, textureLoad(sceneDepth, pxR, 0));
  let u = worldAt(vec2<f32>(pxU) + 0.5, textureLoad(sceneDepth, pxU, 0));
  return normalize(cross(r - o, u - o));
}

fn clipPx(clip: vec4<f32>) -> vec2<f32> {
  let ndc = clip.xy / max(clip.w, 1e-4);
  return vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * F.res;
}

// Jimenez GTAO + screen-space bounce (SSGI). Horizon cosine on both sides of
// each slice (XeGTAO scalar, no spatial denoise — denoise would soften High).
fn giGather(px: vec2<i32>, dep: f32) -> vec4<f32> {
  if (dep >= SKY_DEPTH) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let origin = worldAt(vec2<f32>(px) + 0.5, dep);
  let n = depthNormal(px, dep);
  let viewV = normalize(F.camPos - origin);
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  // Two spun rays. Both slice sides, three taps: GTAO visibility, same AO radius.
  let spin = fract(F.time * 0.37) * 3.1416;
  var occ = 0.0;
  var bounce = vec3<f32>(0.0);
  // XeGTAO directional component: accumulate unoccluded sample directions into a bent normal.
  var bent = vec3<f32>(0.0);
  for (var s = 0; s < 2; s++) {
    let a = f32(s) * 1.5708 + 0.31 + spin;
    let dir = vec2<f32>(cos(a), sin(a));
    var hPos = -1.0;
    var hNeg = -1.0;
    var b = vec3<f32>(0.0);
    for (var k = 1; k <= 3; k++) {
      let stepPx = dir * f32(k) * 5.5;
      let spP = clamp(vec2<i32>(vec2<f32>(px) + stepPx), vec2<i32>(0), lim);
      let sdP = textureLoad(sceneDepth, spP, 0);
      if (sdP < SKY_DEPTH) {
        let swP = worldAt(vec2<f32>(spP) + 0.5, sdP);
        let vP = swP - origin;
        let distP = length(vP);
        let dirP = vP / max(distP, 1e-3);
        hPos = max(hPos, dot(dirP, viewV));
        bent += dirP * sat(1.0 - max(hPos, 0.0));
        let wP = sat(dot(n, dirP)) * exp(-distP * 0.07);
        b += textureLoad(sceneTex, spP, 0).rgb * wP;
      }
      let spN = clamp(vec2<i32>(vec2<f32>(px) - stepPx), vec2<i32>(0), lim);
      let sdN = textureLoad(sceneDepth, spN, 0);
      if (sdN < SKY_DEPTH) {
        let swN = worldAt(vec2<f32>(spN) + 0.5, sdN);
        let vN = swN - origin;
        let distN = length(vN);
        let dirN = vN / max(distN, 1e-3);
        hNeg = max(hNeg, dot(dirN, viewV));
        bent += dirN * sat(1.0 - max(hNeg, 0.0));
        let wN = sat(dot(n, dirN)) * exp(-distN * 0.07);
        b += textureLoad(sceneTex, spN, 0).rgb * wN;
      }
    }
    // Cosine-weighted horizon: 0 = open, 1 = fully blocked. No half-res blur.
    let vis = 1.0 - sat((max(hPos, 0.0) + max(hNeg, 0.0)) * 0.5);
    occ += 1.0 - vis;
    bounce += b;
  }
  let aoRaw = mix(1.0, 1.0 - occ * 0.34, 0.82);
  let bentN = normalize(bent + n);
  // Bent tilt darkens creases; open sky-facing samples keep the scalar GTAO.
  let ao = aoRaw * mix(0.90, 1.0, sat(dot(bentN, n)));
  return vec4<f32>(bounce * 0.18, ao);
}
fn gtao(px: vec2<i32>, dep: f32) -> f32 {
  return giGather(px, dep).a;
}

// Depth-only bent normal for GTSO. Same two spun slices as giGather, no bounce fetch.
fn bentFromDepth(px: vec2<i32>, dep: f32) -> vec3<f32> {
  if (dep >= SKY_DEPTH) { return vec3<f32>(0.0, 1.0, 0.0); }
  let origin = worldAt(vec2<f32>(px) + 0.5, dep);
  let n = depthNormal(px, dep);
  let viewV = normalize(F.camPos - origin);
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let spin = fract(F.time * 0.37) * 3.1416;
  var bent = vec3<f32>(0.0);
  for (var s = 0; s < 2; s++) {
    let a = f32(s) * 1.5708 + 0.31 + spin;
    let dir = vec2<f32>(cos(a), sin(a));
    var hPos = -1.0;
    var hNeg = -1.0;
    for (var k = 1; k <= 3; k++) {
      let stepPx = dir * f32(k) * 5.5;
      let spP = clamp(vec2<i32>(vec2<f32>(px) + stepPx), vec2<i32>(0), lim);
      let sdP = textureLoad(sceneDepth, spP, 0);
      if (sdP < SKY_DEPTH) {
        let dirP = normalize(worldAt(vec2<f32>(spP) + 0.5, sdP) - origin);
        hPos = max(hPos, dot(dirP, viewV));
        bent += dirP * sat(1.0 - max(hPos, 0.0));
      }
      let spN = clamp(vec2<i32>(vec2<f32>(px) - stepPx), vec2<i32>(0), lim);
      let sdN = textureLoad(sceneDepth, spN, 0);
      if (sdN < SKY_DEPTH) {
        let dirN = normalize(worldAt(vec2<f32>(spN) + 0.5, sdN) - origin);
        hNeg = max(hNeg, dot(dirN, viewV));
        bent += dirN * sat(1.0 - max(hNeg, 0.0));
      }
    }
  }
  return normalize(bent + n);
}

// Jimenez GTSO: visibility cone around the bent normal, specular cone around the reflection.
// Open surfaces keep bent near the normal, so a reflection inside that cone stays lit.
fn gtsoCone(n: vec3<f32>, bentN: vec3<f32>, V: vec3<f32>, rough: f32, ao: f32) -> f32 {
  let R = reflect(-V, n);
  let bent = normalize(bentN);
  let cosOcc = sat(dot(n, bent));
  let visA = acos(clamp(mix(cosOcc, 1.0, sat(ao)), 0.0, 1.0));
  let specA = max(rough * rough, 0.04) * 1.15;
  let sep = acos(clamp(dot(bent, R), -1.0, 1.0));
  let overlap = sat((visA + specA - sep) / max(specA, 0.04));
  // Grazing open ground: bent stays near n and the reflection leaves the cone.
  // Keep a floor so an unoccluded horizon does not go black.
  return mix(0.42, 1.0, overlap);
}

fn gtsoAt(px: vec2<i32>, dep: f32, n: vec3<f32>, V: vec3<f32>, rough: f32) -> f32 {
  if (dep >= SKY_DEPTH || F.dynPace >= 1.0) { return 1.0; }
  let bentN = bentFromDepth(px, dep);
  let ao = sat(dot(bentN, normalize(n)) * 0.5 + 0.5);
  return gtsoCone(n, bentN, V, rough, ao);
}

// Screen-space contact shadows along the sun. Pixel DDA (McGuire/Mara) so thin
// leaflets stay on the projected ray. Same four-step budget as the world march.
fn ssShadow(px: vec2<i32>, dep: f32) -> f32 {
  if (dep >= SKY_DEPTH || F.sunDir.y < 0.02) { return 1.0; }
  let origin = worldAt(vec2<f32>(px) + 0.5, dep);
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let start = origin + F.sunDir * 0.07;
  let finish = start + F.sunDir * 1.12;
  let clipA = F.viewProj * vec4<f32>(start, 1.0);
  let clipB = F.viewProj * vec4<f32>(finish, 1.0);
  if (clipA.w <= 1e-4 || clipB.w <= 1e-4) { return 1.0; }
  let pxA = clipPx(clipA);
  let pxB = clipPx(clipB);
  var occ = 0.0;
  for (var i = 0; i < 4; i++) {
    let t = (f32(i) + 1.0) / 4.0;
    let pix = mix(pxA, pxB, t);
    let uv = pix / F.res;
    if (min(uv.x, uv.y) < 0.002 || max(uv.x, uv.y) > 0.998) { break; }
    let sp = clamp(vec2<i32>(pix), vec2<i32>(0), lim);
    let sd = textureLoad(sceneDepth, sp, 0);
    if (sd >= SKY_DEPTH) { continue; }
    let rayP = mix(start, finish, t);
    let sw = worldAt(vec2<f32>(sp) + 0.5, sd);
    let along = dot(sw - origin, F.sunDir);
    let rayZ = length(rayP - F.camPos);
    let scnZ = length(sw - F.camPos);
    if (along > 0.04 && scnZ + 0.02 < rayZ && rayZ - scnZ < 0.48 + f32(i) * 0.08) {
      occ = max(occ, exp(-along * 0.35));
    }
  }
  return 1.0 - occ * 0.72;
}

// Karis TAA: reproject with prevVP, neighborhood-clamp history. Sky/stars skip (WPR-02 opaque).
// Default on. ?taa=0 clears postFlags bit 1 and stops Halton jitter.
// History is the previous lit scene. Resolve that same signal, before air and bloom,
// or the previous frame shows through as a second offset island.
fn taaResolve(px: vec2<i32>, col: vec3<f32>, dep: f32) -> vec3<f32> {
  if (!postBit(1u) && !postBit(8u)) { return col; }
  // Cleared sky is depth 1. Reconstructing it puts history on the far plane and doubles the skyline.
  if (dep >= SKY_DEPTH) { return col; }
  let world = worldAt(vec2<f32>(px) + 0.5, dep);
  let prev = F.prevVP * vec4<f32>(world, 1.0);
  if (prev.w <= 1e-4) { return col; }
  let puv = prev.xy / prev.w;
  var huv = vec2<f32>(puv.x * 0.5 + 0.5, 0.5 - puv.y * 0.5);
  // Foliage and plant meshes write a motion vector. Terrain leaves w = 0 and keeps camera reprojection.
  let vel = textureLoad(velTex, px, 0);
  if (vel.w > 0.5) {
    huv = (vec2<f32>(px) + 0.5) / F.res - vel.xy;
  } else if (world.y < -0.04 && F.camPos.y > world.y) {
    // Seabed caustics slide with the chop. History is the lit floor, not the water surface.
    let kChop = 6.2831853 / 28.0;
    let cPhase = sqrt(9.81 / kChop);
    let dir = normalize(F.wind.xy + vec2<f32>(1e-3, 0.0));
    let slid = world - vec3<f32>(dir.x, 0.0, dir.y) * cPhase * frameDt();
    let prevC = F.prevVP * vec4<f32>(slid, 1.0);
    if (prevC.w > 1e-4) {
      let puvC = prevC.xy / prevC.w;
      huv = vec2<f32>(puvC.x * 0.5 + 0.5, 0.5 - puvC.y * 0.5);
    }
  }
  if (min(huv.x, huv.y) < 0.002 || max(huv.x, huv.y) > 0.998) { return col; }
  let hist = histSample(huv);
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  var mn = col;
  var mx = col;
  for (var oy = -1; oy <= 1; oy++) {
    for (var ox = -1; ox <= 1; ox++) {
      let sp = clamp(px + vec2<i32>(ox, oy), vec2<i32>(0), lim);
      let c = textureLoad(sceneTex, sp, 0).rgb;
      mn = min(mn, c);
      mx = max(mx, c);
    }
  }
  let clamped = clamp(hist, mn, mx);
  let motion = length((huv - (vec2<f32>(px) + 0.5) / F.res) * F.res);
  // A moving camera used to keep 62% of last frame even after the island had slid.
  let keep = mix(0.84, 0.18, sat(motion * 0.20));
  let mixK = select(keep, 0.72, postBit(8u) && !postBit(1u));
  return mix(col, clamped, mixK);
}

fn histSample(uv: vec2<f32>) -> vec3<f32> {
  let dim = vec2<f32>(textureDimensions(histTex));
  let p = uv * dim - vec2<f32>(0.5);
  let base = vec2<i32>(floor(p));
  let f = fract(p);
  let lim = vec2<i32>(dim) - vec2<i32>(1);
  let c00 = textureLoad(histTex, clamp(base, vec2<i32>(0), lim), 0).rgb;
  let c10 = textureLoad(histTex, clamp(base + vec2<i32>(1, 0), vec2<i32>(0), lim), 0).rgb;
  let c01 = textureLoad(histTex, clamp(base + vec2<i32>(0, 1), vec2<i32>(0), lim), 0).rgb;
  let c11 = textureLoad(histTex, clamp(base + vec2<i32>(1, 1), vec2<i32>(0), lim), 0).rgb;
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

// Screen-space DDA SSR (McGuire/Mara, Babylon linear SSR without glossy blur).
// Binary refine on hit (Three.js SSRNode binaryRefine). Hi-Z min/max skips empty
// cells when postFlags bit 64 is set; ?hiz=0 falls back to the per-pixel DDA.
// Adaptive mip: longer screen steps sample coarser Hi-Z (Uludag GPU Pro 5 / Frostbite SSSR).
// rgb = hit color, a = confidence. Miss → 0 so caller keeps sky/planar.
fn hizCell(sp: vec2<i32>, lod: i32) -> vec2<f32> {
  // Water binds the min/max pyramid at group 1 binding 13, the cloud slot those draws do not read.
  let dim = vec2<i32>(textureDimensions(cloudTex, lod));
  let scale = i32(1u << u32(lod));
  let p = clamp(sp / vec2<i32>(scale), vec2<i32>(0), dim - vec2<i32>(1));
  return textureLoad(cloudTex, p, lod).rg;
}
fn ssrHit(origin: vec3<f32>, R: vec3<f32>, rough: f32) -> vec4<f32> {
  // Roughness cone: GGX-style jitter of the reflection ray (stochastic SSR).
  // Pixel-locked hash. Time jitter boiled wet reflections and read as shimmer.
  // M1 ≥30: fewer depth marches under dyn pace; miss still falls back to sky/planar.
  if (F.dynPace >= 2.5) { return vec4<f32>(0.0); }
  if (rough > 0.34) { return vec4<f32>(0.0); }
  let jx = n2(origin.xz * 0.31 + vec2<f32>(3.1, 1.7)) - 0.5;
  let jy = n2(origin.xz * 0.27 + vec2<f32>(8.2, 4.4)) - 0.5;
  var Rd = normalize(R + vec3<f32>(jx, 0.0, jy) * rough * 0.55);
  let start = origin + Rd * 0.18;
  let finish = origin + Rd * 6.4;
  let clipA = F.viewProj * vec4<f32>(start, 1.0);
  let clipB = F.viewProj * vec4<f32>(finish, 1.0);
  if (clipA.w <= 1e-4 || clipB.w <= 1e-4) { return vec4<f32>(0.0); }
  let pxA = clipPx(clipA);
  let pxB = clipPx(clipB);
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let ssrSteps = select(7, select(5, 3, F.dynPace >= 2.0), F.dynPace >= 1.0);
  var prevT = 0.0;
  var hitT = -1.0;
  var hitSp = vec2<i32>(0);
  // Seven longer steps ≈ prior ten-step reach at pace 0; shorter under load.
  for (var i = 0; i < 7; i++) {
    if (i >= ssrSteps) { break; }
    let t = (f32(i) + 1.0) / f32(ssrSteps);
    let pix = mix(pxA, pxB, t);
    let uv = pix / F.res;
    if (min(uv.x, uv.y) < 0.004 || max(uv.x, uv.y) > 0.996) { break; }
    let sp = clamp(vec2<i32>(pix), vec2<i32>(0), lim);
    let rayP = mix(start, finish, t);
    if (postBit(64u)) {
      let spanPx = length(pxB - pxA);
      let lodF = clamp(log2(max(spanPx / f32(max(ssrSteps, 1)), 1.0)), 0.0, 4.0);
      let lod = min(i32(lodF), i32(textureNumLevels(cloudTex)) - 1);
      let cell = hizCell(sp, lod);
      let rc = F.viewProj * vec4<f32>(rayP, 1.0);
      let rayD = rc.z / max(rc.w, 1e-5);
      if (cell.x >= SKY_DEPTH) { prevT = t; continue; }
      if (rayD + 0.0004 < cell.x) { prevT = t; continue; }
    }
    let sd = textureLoad(sceneDepth, sp, 0);
    if (sd >= SKY_DEPTH) { prevT = t; continue; }
    let sw = worldAt(vec2<f32>(sp) + 0.5, sd);
    let along = dot(sw - origin, Rd);
    if (along < 0.08) { prevT = t; continue; }
    let rayZ = length(rayP - F.camPos);
    let scnZ = length(sw - F.camPos);
    let thick = 0.55 + t * 1.15;
    if (scnZ + 0.04 < rayZ && (rayZ - scnZ) < thick && length(sw - rayP) < thick) {
      hitT = t;
      hitSp = sp;
      break;
    }
    prevT = t;
  }
  if (hitT < 0.0) { return vec4<f32>(0.0); }
  var lo = prevT;
  var hi = hitT;
  for (var r = 0; r < 3; r++) {
    let mid = 0.5 * (lo + hi);
    let pix = mix(pxA, pxB, mid);
    let sp = clamp(vec2<i32>(pix), vec2<i32>(0), lim);
    let sd = textureLoad(sceneDepth, sp, 0);
    if (sd >= SKY_DEPTH) { lo = mid; continue; }
    let rayP = mix(start, finish, mid);
    let sw = worldAt(vec2<f32>(sp) + 0.5, sd);
    let rayZ = length(rayP - F.camPos);
    let scnZ = length(sw - F.camPos);
    if (scnZ <= rayZ + 0.05) { hi = mid; hitSp = sp; }
    else { lo = mid; }
  }
  let uv = (vec2<f32>(hitSp) + vec2<f32>(0.5)) / F.res;
  let edge = 1.0 - smoothstep(0.92, 0.998, max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0);
  let conf = sat(1.0 - rough * 2.4) * sat(1.0 - hi) * edge;
  return vec4<f32>(textureLoad(sceneTex, hitSp, 0).rgb, conf);
}

// Reflection resolve shared by wet film / water / SSFR (sky → planar → SSR).
fn reflectStack(world: vec3<f32>, R: vec3<f32>, rough: f32, foamGate: f32) -> vec3<f32> {
  var reflCol = skyReflect(R);
  if (F.reflOn > 0.5) {
    var ruv = vec2<f32>(
      sat(dot(R, F.right) * 0.5 + 0.5),
      sat(0.5 - dot(R, F.upv) * 0.5)
    );
    ruv = clamp(ruv, vec2<f32>(0.004), vec2<f32>(0.996));
    // Rough water and distant water read a coarser mirror mip. Calm near water stays on mip 0.
    let levels = f32(textureNumLevels(reflTex));
    let lodMax = max(levels - 1.0, 0.0);
    let distR = length(world - F.camPos);
    let lod = clamp(rough * 18.0 + smoothstep(24.0, 180.0, distR) * 1.4, 0.0, lodMax);
    let rs = textureSampleLevel(reflTex, reflSamp, ruv, lod);
    let reflConf = sat(rs.a) * (1.0 - foamGate * 0.7);
    reflCol = mix(reflCol, rs.rgb / max(rs.a, 1e-3), reflConf * 0.55);
    let ssr = ssrHit(world, R, rough);
    reflCol = mix(reflCol, ssr.rgb, ssr.a * (1.0 - foamGate * 0.65));
  } else {
    let ssr = ssrHit(world, R, rough);
    reflCol = mix(reflCol, ssr.rgb, ssr.a * (1.0 - foamGate * 0.65));
  }
  return reflCol;
}

@fragment fn fsBoltVol(in: SkyV) -> @location(0) vec4<f32> {
  // Soft halo only: dense-core scatter lives in fsCloudVol via boltAt (cloudOwn is always on).
  if (F.bolt.w <= 0.0 || underK() > 0.55) { discard; }
  let rd = normalize(F.fwd + F.right * in.ndc.x * F.tanHalf * F.aspect + F.upv * in.ndc.y * F.tanHalf);
  if (boltMiss(rd) > 4.8) { discard; }
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = vec2<i32>(clamp(uv * F.res, vec2<f32>(0.0), F.res - 1.0));
  let dep = textureLoad(sceneDepth, px, 0);
  if (dep < SKY_DEPTH) { discard; }
  return vec4<f32>(boltMarch(rd), 1.0);
}


fn rainRings(xz: vec2<f32>) -> vec2<f32> {
  // TideGlass Phase E: denser / stronger rings under storm rain (F.wx.x).
  var s = vec2<f32>(0.0);
  let rainK = sat(F.wx.x);
  for (var k = 0; k < 3; k++) {
    let p = xz * (1.9 + f32(k) * 1.3) + vec2<f32>(f32(k) * 17.3, f32(k) * 5.1);
    let c = floor(p);
    let h = hash22(c + vec2<f32>(f32(k) * 3.1, 1.0));
    let cyc = F.time * (1.1 + 0.7 * h.x) + h.y * 7.0;
    if (hash21(c + vec2<f32>(floor(cyc), 9.0)) > rainK * 1.55) { continue; }
    let t = fract(cyc);
    let d = fract(p) - 0.5 - (hash22(c + vec2<f32>(floor(cyc), 4.0)) - 0.5) * 0.5;
    let r = length(d);
    let x = (r - t * 0.42) * 11.0;
    s += d / max(r, 1e-3) * sin(x * 5.5) * exp(-x * x) * (1.0 - t) * (1.0 - t);
  }
  return s * (0.5 + 0.35 * rainK);
}

struct DropV {
  @builtin(position) clip: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) col: vec4<f32>,
  @location(2) form: f32,
  @location(3) seed: f32,
  @location(4) dist: f32,
}
const DROP_SPLASH: u32 = 20000u;
const DROP_MOTE: u32 = 40000u;
const DROP_SPRAY: u32 = 60000u;
const DROP_BREACH: u32 = 90000u;
@vertex fn vsDrops(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> DropV {
  var corner = array<vec2<f32>, 6>(vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, 1.0), vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0));
  let c = corner[vi];
  let id = f32(ii);
  let h = vec3<f32>(hash21(vec2<f32>(id, 1.3)), hash21(vec2<f32>(id, 7.1)), hash21(vec2<f32>(id, 13.7)));
  let pxw = F.tanHalf * 2.0 / max(F.res.y, 1.0);
  var o: DropV;
  o.uv = c;
  o.seed = h.x;
  var pos = vec3<f32>(0.0);
  var a = 0.0;
  var light = F.amb.rgb;
  if (ii >= DROP_BREACH) {
    // Spinner breach splash: wide crown sheet, lofted streaks, mist — not shore spheres.
    let idx = ii - DROP_BREACH;
    let slot = min(idx / 48u, 7u);
    let local = idx % 48u;
    let b = F.splash[slot];
    let force = abs(b.w);
    let isEnter = b.w > 0.0;
    let age = F.time - b.y;
    // Exit keeps the longer, stronger sheet; reentry is shorter and quieter.
    let life = select(0.7, 0.48, isEnter);
    let t = clamp(age / max(life, 1e-3), 0.0, 1.0);
    let surf = sin(b.x * 0.085 + F.time * 0.82) * 0.22
      + sin(b.z * 0.055 - F.time * 0.51 + b.x * 0.02) * 0.12;
    var alive = force > 0.04 && age >= 0.0 && age < life && sampleField(vec2<f32>(b.x, b.z)).x < 0.2;
    if (!alive) {
      a = 0.0;
      pos = F.camPos;
      o.form = 2.0;
      o.dist = 1.0;
    } else if (local < 18u) {
      // Expanding white crown / sheet on the contact swell (elongated, not a ball).
      let ang = (f32(local) + h.x) * 0.349066 + h.y * 6.2832;
      let radGrow = mix(0.45, select(2.4, 1.55, isEnter), pow(t, 0.5)) * (0.75 + 0.5 * force);
      let elev = surf + select(0.05, 0.04, isEnter) * (1.0 - t) * force
        + sin(t * 3.14159) * select(0.12, 0.08, isEnter) * (1.0 - abs(c.y) * 0.25);
      let home = vec3<f32>(b.x + cos(ang) * radGrow, elev, b.z + sin(ang) * radGrow);
      let d = length(home - F.camPos);
      let along = normalize(vec3<f32>(-sin(ang), 0.0, cos(ang)));
      let out = normalize(vec3<f32>(cos(ang), 0.15, sin(ang)));
      let span = max(0.1 + 0.16 * (1.0 - t) * force, d * pxw * 1.1);
      pos = home + along * c.x * span * 1.35 + out * c.y * span * 0.55 + F.upv * c.y * span * 0.35;
      let back = pow(sat(dot(normalize(home - F.camPos), F.sunDir)), 3.5);
      light = F.amb.rgb * 0.85 + F.sunCol * (0.35 + 1.6 * back) + vec3<f32>(0.12, 0.14, 0.15);
      a = force * sin((1.0 - t) * 3.14159) * select(0.42, 0.22, isEnter)
        * smoothstep(1.2, 9.0, d) * smoothstep(85.0, 12.0, d);
      o.form = 2.0;
      o.dist = d;
    } else if (local < 34u) {
      // Lofted water streaks (rain-streak form), not round shore droplets.
      let ang = (f32(local) + h.z * 9.0) * 0.392699;
      let throwR = mix(0.25, select(1.7, 1.05, isEnter), pow(t, 0.42)) * (0.7 + 0.6 * h.x) * force;
      let launch = select(1.5, 1.05, isEnter) * force * (0.55 + 0.7 * h.y);
      let rise = launch * t - 4.9 * t * t;
      let home = vec3<f32>(
        b.x + cos(ang) * throwR,
        surf + max(rise, 0.0) + 0.04,
        b.z + sin(ang) * throwR
      );
      let d = length(home - F.camPos);
      let vd = normalize(vec3<f32>(cos(ang) * 0.35, max(0.4, 1.1 - t * 1.4), sin(ang) * 0.35));
      let side = normalize(cross(vd, home - F.camPos));
      let wid = max(0.01, d * pxw * 0.7);
      pos = home + vd * c.y * (0.18 + 0.22 * force * (1.0 - t)) + side * c.x * wid;
      let back = pow(sat(dot(normalize(home - F.camPos), F.sunDir)), 4.5);
      light = F.amb.rgb * 0.65 + F.sunCol * (0.4 + 2.4 * back);
      a = force * sat(1.0 - t * 1.02) * select(0.4, 0.22, isEnter)
        * step(0.0, rise + 0.06) * smoothstep(1.0, 8.0, d) * smoothstep(70.0, 11.0, d);
      o.form = 0.0;
      o.dist = d;
    } else {
      // Soft mist veil that hangs a moment after the crown.
      let ang = h.x * 6.2832 + f32(local) * 0.55;
      let spread = mix(0.55, select(2.4, 1.5, isEnter), t) * (0.7 + 0.5 * h.y);
      let home = vec3<f32>(
        b.x + cos(ang) * spread,
        surf + 0.16 + select(0.35, 0.18, isEnter) * sin(t * 3.14159) * (0.5 + 0.5 * h.z),
        b.z + sin(ang) * spread
      );
      let d = length(home - F.camPos);
      let rad = (0.18 + 0.5 * t) * (0.7 + 0.55 * force);
      let bill = max(rad, d * pxw * 1.25);
      pos = home + (F.right * c.x + F.upv * c.y) * bill;
      light = F.amb.rgb * 0.95 + F.sunCol * 0.4 + vec3<f32>(0.08, 0.09, 0.1);
      a = force * sin((1.0 - t) * 3.14159) * select(0.16, 0.09, isEnter)
        * (rad * rad) / max(bill * bill, 1e-5)
        * smoothstep(1.5, 11.0, d) * smoothstep(75.0, 14.0, d);
      o.form = 2.0;
      o.dist = d;
    }
  } else if (ii < DROP_SPLASH) {
    let box = vec3<f32>(22.0, 14.0, 22.0);
    let vel = vec3<f32>(F.wind.x * F.wind.z * 0.8, -(7.5 + 2.5 * h.y), F.wind.y * F.wind.z * 0.8);
    let w = (fract((h * box + vel * F.time - F.camPos) / box) - 0.5) * box + F.camPos;
    let vd = normalize(vel);
    let side = normalize(cross(vd, w - F.camPos));
    let d = length(w - F.camPos);
    let wid = max(0.003, d * pxw * 0.6);
    pos = w + vd * c.y * 0.26 + side * c.x * wid;
    let cell = smoothstep(0.25, 0.7, n2(w.xz * 0.0016 + F.windOff.xy * 1.6));
    a = 0.8 * (0.003 / wid) * (0.35 + 0.65 * cell) * step(max(sampleField(w.xz).x, 0.0), w.y) * smoothstep(0.5, 1.6, d);
    light = F.amb.rgb * 1.3 + F.sunCol * (0.3 + 1.5 * pow(sat(0.5 + 0.5 * dot(normalize(w - F.camPos), F.sunDir)), 6.0))
      + BOLT_C * boltNear(w) * 0.08;
    o.form = 0.0;
    o.dist = d;
  } else if (ii < DROP_MOTE) {
    let cyc = F.time * 4.5 + h.x * 10.0;
    let life = fract(cyc);
    let at = F.camPos.xz + (hash22(vec2<f32>(id, floor(cyc))) - 0.5) * 20.0;
    let g = max(sampleField(at).x, 0.0);
    let toE = normalize(F.camPos - vec3<f32>(at.x, g, at.y));
    let side = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), toE));
    pos = vec3<f32>(at.x, g, at.y) + side * c.x * (0.012 + 0.035 * life) + vec3<f32>(0.0, (c.y * 0.5 + 0.5) * (0.012 + 0.07 * sin(life * 3.14159)), 0.0);
    a = (1.0 - life) * 0.5;
    light = F.amb.rgb * 1.2 + F.sunCol * 0.4;
    o.form = 1.0;
    o.dist = length(pos - F.camPos);
  } else if (ii < DROP_SPRAY) {
    let box = vec3<f32>(9.0, 5.0, 9.0);
    let t = F.time;
    let drift = vec3<f32>(F.wind.x, 0.0, F.wind.y) * windAt(F.camPos.xz) * 0.22 * t
      + vec3<f32>(sin(t * 0.7 + h.x * 40.0), sin(t * 0.5 + h.y * 40.0) * 0.6 - t * 0.03, cos(t * 0.6 + h.z * 40.0)) * 0.14;
    let w = (fract((h * box + drift - F.camPos) / box) - 0.5) * box + F.camPos;
    let d = length(w - F.camPos);
    let r = 0.0007 + 0.0012 * h.z;
    let rad = max(r, d * pxw * 0.6);
    pos = w + (F.right * c.x + F.upv * c.y) * rad;
    let mu = dot(normalize(w - F.camPos), F.sunDir);
    let lit = sunVis(w) * cloudShade(w.xz, w.y) * step(max(sampleField(w.xz).x, 0.0), w.y);
    light = F.sunCol * lit * (0.2 + 5.5 * pow(sat(0.5 + 0.5 * mu), 8.0));
    a = min(1.0, (r * r) / (rad * rad)) * (0.7 + 0.45 * sat(F.wx.w))
      * smoothstep(0.02, 0.2, dot(light, vec3<f32>(0.33)));
    o.form = 1.0;
    o.dist = d;
  } else if (ii < DROP_BREACH) {
    let k = ii - DROP_SPRAY;
    let kind = k % 3u;
    let stormOpen = sat(F.mood.y) * 0.55 + sat(F.wx.x) * 0.35;
    let mistSlot = select(0u, 1u, (k % 3u) == 2u);
    let slotStride = select(4u, 2u, stormOpen > 0.45);
    let slotOn = select(0u, 1u, (k % slotStride) == 0u || mistSlot > 0u);
    let cellc = floor(F.camPos.xz / 3.6) + vec2<f32>(f32(k % 32u), f32(k / 32u)) - 16.0;
    let hh = hash22(cellc);
    let home = (cellc + hh) * 3.6;
    let fld = sampleField(home);
    let deep = max(-fld.x, 0.2);
    var force = 0.0;
    var top = 0.0;
    var jet = vec2<f32>(0.0);
    var breakDir = vec2<f32>(0.0);
    if (slotOn > 0u && fld.x < 0.15 && fld.x > -2.2) {
      let ev = breakerEvt(home);
      let focus = sat((1.0 - ev.jac) * 1.25) + sat(length(ev.nrm.xz) * 1.3) * 0.28;
      let collapse = sat(ev.collapse * 1.15 + focus * 0.45 + ev.brk * 0.55);
      force = collapse * max(ev.live, 0.35) * smoothstep(2.4, 0.35, deep) * (0.65 + 0.45 * stormOpen);
      if (mistSlot == 0u) { force *= smoothstep(0.15, 0.48, collapse); }
      top = ev.disp.y;
      breakDir = ev.dirN;
      jet = ev.dirN * sat(ev.collapse * 1.85 + ev.curl * 0.7) * (0.85 + 0.55 * ev.live);
      jet += ev.vel * 0.22;
      let sh = shoreFetch(home);
      if (sh.inside > 0.5) {
        let spd = length(sh.vel);
        force = max(force, sat(sh.foam * 0.95) * smoothstep(0.4, 1.9, spd) * (0.4 + 0.3 * stormOpen) * sat(ev.collapse + 0.25));
        force = max(force, smoothstep(-0.25, 0.2, sh.bed) * sat(sh.foam + spd * 0.1) * 0.32 * sat(ev.live + 0.2));
        top = max(top, sh.eta);
        jet += sh.vel * 0.25;
        breakDir += sh.vel * 0.15;
      }
    }
    let life = fract(F.time * (0.38 + 0.32 * hh.x) + hh.y * 9.0);
    let local = windAt(home);
    let blow = clamp(local / 5.0, 0.2, 2.2);
    let humid = sat(F.wx.w);
    let launch = 0.55 + 0.9 * force * (0.4 + 0.6 * hh.y);
    let rise = (0.1 + launch * pow(life, 0.38) * (select(0.55, 1.15, mistSlot == 0u)))
      * (0.45 + 0.5 * blow) - (1.05 + 0.35 * force) * life * life;
    let throwK = select(1.6, 3.2, mistSlot == 0u);
    let w = vec3<f32>(
      home.x + jet.x * life * throwK + breakDir.x * life * 0.35,
      max(top, 0.0) + rise,
      home.y + jet.y * life * throwK + breakDir.y * life * 0.35
    )
      + vec3<f32>(F.wind.x, 0.0, F.wind.y) * local * 0.55 * life * life * 1.6
      + vec3<f32>(0.0, sin(life * 9.0 + hh.x * 20.0) * select(0.015, 0.04, mistSlot == 0u), 0.0);
    let rad = select(0.06 + 0.22 * life, 0.16 + 0.62 * life, mistSlot == 0u)
      * (0.5 + 0.55 * hh.x) * (0.7 + 0.25 * humid) * (1.0 + 0.2 * stormOpen);
    // Kind 0 lies on the water along the break. Kind 1 is the droplet that
    // leaves the crest, the part one height cannot fold. Kind 2 stays mist.
    if (kind == 0u) {
      let span = max(length(breakDir), 1e-3);
      let ax = breakDir.x / span;
      let az = breakDir.y / span;
      pos = vec3<f32>(
        home.x + jet.x * life * 0.4 + ax * c.y * rad * 1.15 - az * c.x * rad * 0.42,
        max(top, 0.0) + 0.035,
        home.y + jet.y * life * 0.4 + az * c.y * rad * 1.15 + ax * c.x * rad * 0.42
      );
    } else {
      pos = w + (F.right * c.x + F.upv * c.y) * rad * step(select(0.04, 0.05, mistSlot == 0u), force);
      if (kind == 2u) { pos.y += 0.28 + 0.45 * life; }
    }
    let mu = dot(normalize(w - F.camPos), F.sunDir);
    // Backlit spray glows; mist is a softer veil.
    let back = pow(sat(mu), select(3.2, 4.5, mistSlot == 0u));
    light = F.amb.rgb * select(0.55, 0.4, mistSlot == 0u)
      + F.sunCol * sunVis(w) * cloudShade(w.xz, 0.0)
        * (0.1 + select(1.1, 1.55, mistSlot == 0u) * back);
    o.dist = length(w - F.camPos);
    a = force * sin(life * 3.14159) * (select(0.07, 0.13, mistSlot == 0u) + 0.08 * humid + 0.05 * stormOpen) * blow
      * smoothstep(1.2, 8.0, o.dist) * smoothstep(select(36.0, 52.0, mistSlot == 0u), 10.0, o.dist);
    if (kind == 0u) { a *= 0.62; }
    if (kind == 2u) { a *= 0.7; }
    o.form = 2.0;
  }
  if (F.under > 0.35 && ii >= DROP_SPRAY && ii < DROP_BREACH) {
    let k = ii - DROP_SPRAY;
    let bubOn = select(0u, 1u, (k % 5u) == 0u);
    let cellc = floor(F.camPos.xz / 2.8) + vec2<f32>(f32(k % 28u), f32(k / 28u)) - 14.0;
    let hh = hash22(cellc + 17.0);
    let home = (cellc + hh) * 2.8;
    let fld = sampleField(home);
    let bed = fld.x;
    var ba = 0.0;
    var bpos = vec3<f32>(0.0);
    if (bubOn > 0u && bed < -0.4 && F.camPos.y < 0.6) {
      let life = fract(F.time * (0.22 + 0.18 * hh.x) + hh.y * 11.0);
      let deep = max(-bed, 0.5);
      let rise = bed + 0.15 + life * min(deep - 0.25, 4.5);
      let drift = seaCurrent(home) * life * 0.8;
      // Wreck / reef bubble bias at both 1800s hull sites.
      let nearWreck = max(
        exp(-length(home - vec2<f32>(232.0, -45.0)) * 0.08),
        exp(-length(home - vec2<f32>(240.0, 10.0)) * 0.08)
      );
      let rate = 0.35 + 0.55 * nearWreck + 0.25 * sat((-bed - 2.0) / 5.0) + 0.2 * sat((-bed - 10.0) / 8.0);
      bpos = vec3<f32>(home.x + drift.x, rise, home.y + drift.y);
      let d = length(bpos - F.camPos);
      let rad = max(0.008 + 0.02 * hh.x * (1.0 - life * 0.5), d * pxw * 0.55);
      pos = bpos + (F.right * c.x + F.upv * c.y) * rad;
      light = F.amb.rgb * 0.8 + F.sunCol * 0.25 * sat(F.sunDir.y + 0.2);
      ba = rate * (1.0 - life) * life * 4.0 * smoothstep(0.4, 3.0, d) * smoothstep(28.0, 8.0, d)
        * step(bpos.y, -0.05) * step(bed + 0.08, bpos.y);
      o.dist = d;
      o.form = 3.0;
      a = ba;
    }
  }
  let aboveK = select(1.0 - F.under, 1.0, o.form > 2.5);
  o.col = vec4<f32>(airMix(light, normalize(pos - F.camPos), o.dist), a * aboveK);
  o.clip = F.viewProj * vec4<f32>(pos, 1.0);
  return o;
}
@fragment fn fsDrops(in: DropV) -> @location(0) vec4<f32> {
  if (hidden(in.clip)) { discard; }
  var a = in.col.a;
  let r = length(in.uv);
  if (in.form < 0.5) {
    a *= (1.0 - abs(in.uv.x)) * (1.0 - in.uv.y * in.uv.y);
  } else if (in.form < 1.5) {
    a *= smoothstep(1.0, 0.25, r);
  } else if (in.form < 2.5) {
    let n = n2(in.uv * 1.7 + vec2<f32>(in.seed * 31.0, in.seed * 17.0)) * 0.6 + n2(in.uv * 4.3 + vec2<f32>(in.seed * 7.0, 3.0)) * 0.4;
    a *= smoothstep(1.0, 0.28, r) * smoothstep(0.28, 0.82, n) * 0.72;
    let dep = textureLoad(sceneDepth, vec2<i32>(in.clip.xy), 0);
    if (dep < SKY_DEPTH) { a *= sat((length(worldAt(in.clip.xy, dep) - F.camPos) - in.dist) / 0.8 + 0.3); }
  } else {
    // Rising bubble: bright rim, soft core.
    a *= smoothstep(1.0, 0.55, r) * (0.35 + 0.65 * smoothstep(0.15, 0.55, r));
  }
  if (a < 0.003) { discard; }
  return vec4<f32>(in.col.rgb, a);
}

fn sunVis(p: vec3<f32>) -> f32 {
  let q = p + F.sunDir * 0.04;
  let cn = F.nearVP * vec4<f32>(q, 1.0);
  let nearIn = max(abs(cn.x), abs(cn.y));
  let un = clamp(vec2<f32>(cn.x * 0.5 + 0.5, 0.5 - cn.y * 0.5), vec2<f32>(0.001), vec2<f32>(0.999));
  let nearLit = textureSampleCompareLevel(shadowNear, shadowSamp, un, clamp(cn.z - 0.0006, 0.0, 1.0));
  let c = F.shadowVP * vec4<f32>(q, 1.0);
  let uv = clamp(vec2<f32>(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5), vec2<f32>(0.001), vec2<f32>(0.999));
  let farLit = textureSampleCompareLevel(shadowMap, shadowSamp, uv, clamp(c.z - 0.001, 0.0, 1.0));
  let wn = 1.0 - smoothstep(0.7, 0.96, nearIn);
  let inside = smoothstep(0.0, 0.04, uv.x) * smoothstep(1.0, 0.96, uv.x)
    * smoothstep(0.0, 0.04, uv.y) * smoothstep(1.0, 0.96, uv.y);
  return mix(mix(1.0, farLit, inside), nearLit, wn);
}
fn airLayer(H: f32, ya: f32, yb: f32, seg: f32) -> f32 {
  let lo = max(min(ya, yb), 0.0);
  let hi = max(max(ya, yb), 0.0);
  let dy = hi - lo;
  if (dy < 0.02 * H) { return seg * exp(-lo / H); }
  return seg * H / dy * (exp(-lo / H) - exp(-hi / H));
}
// the piece, y0 and y1 the heights of its ends.
fn airTau(p: vec3<f32>, fld: vec2<f32>, y0: f32, y1: f32, seg: f32) -> f32 {
  let g = max(fld.x, 0.0);
  let ya = y0 - g;
  let yb = y1 - g;
  let q = (p.xz - F.windOff.zw * 0.5) * 0.017;
  let n = n2(q) * 0.62 + n2(q * 3.3 + vec2<f32>(5.0, 1.0)) * 0.38;
  let mistAmt = sat(F.wx.z + F.wx.w * 0.35);
  var d = mistAmt * 0.034 * smoothstep(0.22, 0.78, n) * (1.0 - smoothstep(12.0, 52.0, g)) * airLayer(2.0 + 10.0 * n, ya, yb, seg);
  let wood = smoothstep(1.9, 4.4, fld.x) * smoothstep(-0.62, -0.12, forestNoise(p.xz));
  d += F.wx.w * F.wx.w * (0.00055 + 0.0030 * wood) * airLayer(22.0, ya, yb, seg);
  d += F.day.w * 0.00072 * airLayer(36.0, ya, yb, seg);
  let sea = smoothstep(-1.8, -0.05, fld.x) * smoothstep(0.9, -0.2, fld.x);
  d += sea * F.wx.w * 0.00032 * (0.45 + 0.55 * n) * airLayer(3.2, ya, yb, seg) * (1.0 - sat(F.sunTrue.w));
  let surf = smoothstep(-1.6, -0.35, fld.x) * smoothstep(0.85, 0.05, fld.x) * fld.y;
  d += surf * surf * 0.00012 * F.wind.z * (0.35 + n) * airLayer(2.2, ya, yb, seg);
  // Rain hangs in grey curtains under the heavier cells.
  d += F.wx.x * 0.0022 * smoothstep(0.3, 0.75, n2(p.xz * 0.0016 + F.windOff.xy * 1.6)) * step(p.y, 900.0) * seg;
  return d;
}
fn motes(p: vec3<f32>, fld: vec2<f32>) -> f32 {
  let wood = smoothstep(1.9, 4.4, fld.x) * smoothstep(-0.62, -0.12, forestNoise(p.xz));
  let land = smoothstep(-0.3, 0.6, fld.x);
  let h = max(p.y - max(fld.x, 0.0), 0.0);
  let dust = exp(-h / 16.0);
  // so the beams stay shafts and the ground stays a surface.
  let beam = smoothstep(0.35, 1.8, h) * exp(-max(h - 2.2, 0.0) / 14.0);
  let hang = mix(dust, beam, wood);
  let gleam = mix(0.7, 1.22, sat(F.day.w)) * (1.0 - 0.65 * sat(F.wx.x));
  return (0.0009 * land + 0.018 * wood * gleam) * hang;
}
@fragment fn fsAir(in: SkyV) -> @location(0) vec4<f32> {
  let rd = normalize(F.fwd + F.right * in.ndc.x * F.tanHalf * F.aspect + F.upv * in.ndc.y * F.tanHalf);
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = vec2<i32>(clamp(uv * F.res, vec2<f32>(0.0), F.res - 1.0));
  let dep = textureLoad(sceneDepth, px, 0);
  var far = 4000.0;
  if (dep < SKY_DEPTH) { far = length(worldAt(vec2<f32>(px) + 0.5, dep) - F.camPos); }
  let jit = fract(52.9829189 * fract(dot(in.clip.xy, vec2<f32>(0.06711056, 0.00583715))));
  let mu = dot(rd, F.sunDir);
  var L = vec3<f32>(0.0);
  var T = 1.0;
  let ukAir = underK();
  var LUw = vec3<f32>(0.0);
  if (ukAir > 0.02) {
    LUw = uwGodRays(rd, far, jit);
    if (ukAir > 0.92) { return foldCloud(vec4<f32>(LUw, 1.0), in.clip.xy); }
  }
  if (rd.y < -1e-4) { far = min(far, F.camPos.y / -rd.y); }
  let dayK = smoothstep(-0.02, 0.04, F.sunTrue.y);
  let ph = 0.07 + 0.18 * hg(mu, 0.75);
  let phM = (0.05 + 0.3 * hg(mu, 0.5)) * dayK;
  let amb = skyDim(normalize(vec3<f32>(rd.x, abs(rd.y) + 0.6, rd.z))) * 0.75 + F.amb.rgb * 0.08;
  let samples = select(10, 14, F.cloudOct >= 2.5);
  let nearEnd = min(far, 56.0);
  let dn = nearEnd / f32(samples);
  for (var i = 0; i < 14; i++) {
    if (i >= samples) { break; }
    let t = dn * (f32(i) + jit);
    let p = F.camPos + rd * t;
    let fld = sampleField(p.xz);
    let a = 1.0 - exp(-airTau(p, fld, F.camPos.y + rd.y * dn * f32(i), F.camPos.y + rd.y * dn * f32(i + 1), dn));
    let litA = sunVis(p - rd * (dn * 0.28));
    let litB = sunVis(p);
    let litC = sunVis(p + rd * (dn * 0.28));
    let lit = (litA + litB + litC) * 0.333 * cloudShade(p.xz, p.y);
    L += T * (a * (F.sunCol * (lit * ph * dayK) + amb) + F.sunCol * (lit * phM * motes(p, fld) * dn));
    L += BOLT_C * boltNear(p) * 0.00055 * dn;
    T *= 1.0 - a;
  }
  if (far > 56.0) {
    let span = min(far, 1500.0) - 56.0;
    let farN = select(6, 9, F.cloudOct >= 2.5);
    for (var i = 0; i < 9; i++) {
      if (i >= farN) { break; }
      let t0 = 56.0 + span * f32(i * i) / 81.0;
      let t1 = 56.0 + span * f32((i + 1) * (i + 1)) / 81.0;
      let p = F.camPos + rd * mix(t0, t1, jit);
      let fld = sampleField(p.xz);
      let a = 1.0 - exp(-airTau(p, fld, F.camPos.y + rd.y * t0, F.camPos.y + rd.y * t1, t1 - t0));
      let lit = sunVis(p) * cloudShade(p.xz, p.y);
      L += T * (a * (F.sunCol * (lit * ph * dayK) + amb) + F.sunCol * (lit * phM * motes(p, fld) * (t1 - t0) * 0.5 * exp(-(t0 - 56.0) / 90.0)));
      L += BOLT_C * boltNear(p) * 0.00055 * (t1 - t0);
      T *= 1.0 - a;
    }
  }
  if (ukAir > 0.02) {
    return foldCloud(vec4<f32>(mix(L, LUw, ukAir), mix(T, 1.0, ukAir)), in.clip.xy);
  }
  return foldCloud(vec4<f32>(L, T), in.clip.xy);
}
fn foldCloud(air: vec4<f32>, px: vec2<f32>) -> vec4<f32> {
  let p = vec2<i32>(px);
  let c = textureLoad(cloudTex, p, 0);
  return vec4<f32>(c.rgb * air.a + air.rgb, c.a * air.a);
}
fn cloudSlab(y: f32, dy: f32, y0: f32, y1: f32) -> vec2<f32> {
  if (abs(dy) < 1e-3) {
    if (y > y0 && y < y1) { return vec2<f32>(0.0, 6000.0); }
    return vec2<f32>(1.0, 0.0);
  }
  let ta = (y0 - y) / dy;
  let tb = (y1 - y) / dy;
  return vec2<f32>(min(ta, tb), max(ta, tb));
}
// thick first step does not tonemap white.
fn volStep(rd: vec3<f32>, t: f32, dt: f32, nLight: i32, ld: vec3<f32>, mu: f32, stormK: f32, sigK: f32, lightC: vec3<f32>, byMoon: bool, hEye: f32) -> vec4<f32> {
  let pm = (F.camPos + rd * t) * 0.001;
  let w = wxAt(pm.xz);
  var d = 0.0;
  if (cloudMay(w, pm.y)) {
    let fine = 1.0 - smoothstep(1.2, 8.0, t * 0.001);
    d = cloudDenW(pm, w, fine);
  }
  let dC = cirrusDen(pm);
  if (dC > d) { d = dC; }
  if (d <= 0.003) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  var tau = d * mix(2.4, 5.4, stormK);
  if (d >= 0.14) {
    let marched = lightColumn(pm, ld, max(nLight, 2));
    tau = mix(tau, marched * sigK * 0.07, smoothstep(0.14, 0.55, d));
  }
  let E = cloudEnergy(mu, tau, d, stormK);
  let hr = sat((pm.y - F.cldA.z) / 2.5);
  let hRel = sat((pm.y - F.cldA.z) / max(F.cldA.w - F.cldA.z, 0.05));
  let topLit = mix(0.85, 1.1, smoothstep(0.05, 0.65, hRel));
  let belly = mix(1.0, mix(0.92, 0.72, stormK), smoothstep(0.38, 0.04, hRel) * (1.0 - sat(mu) * 0.3));
  let ambC = F.amb.rgb * mix(1.15, 0.5, stormK);
  let fluff = mix(vec3<f32>(1.08, 1.06, 1.04), vec3<f32>(0.9, 0.93, 0.98), stormK);
  let Ls = (lightC * select(sunTLut(pm.y, F.sunTrue.y), vec3<f32>(1.0), byMoon) * E * mix(0.48, 0.24, stormK)
    + ambC * (0.1 + 0.28 * hr)) * (topLit * belly) * fluff;
  let al = 1.0 - exp(-d * sigK * max(dt, 0.4) * mix(0.00055, 0.00105, stormK));
  let keep = pathKeep(t * 0.001, hEye, pm.y);
  return vec4<f32>(al * (Ls + boltAt(pm, d)) * keep, 1.0 - al);
}
fn volMarch(rd: vec3<f32>, tA: f32, tB: f32, nNear: i32, nFar: i32, nLight: i32, jit: f32, ld: vec3<f32>, mu: f32, stormK: f32, sigK: f32, lightC: vec3<f32>, byMoon: bool, hEye: f32, nearEye: bool) -> vec4<f32> {
  var C = vec3<f32>(0.0);
  var Tr = 1.0;
  let spanAll = max(tB - tA, 0.0);
  if (spanAll <= 1.0) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let nMax = min(nNear + nFar, 40);
  var t = tA;
  let tEnd = tB;
  // Prefer smaller steps near the eye; stretch farther out.
  let nearSpan = select(spanAll, min(spanAll, 2200.0), nearEye);
  for (var i = 0; i < 40; i++) {
    if (i >= nMax || t >= tEnd || Tr < 0.02) { break; }
    let along = (t - tA) / spanAll;
    var dt = mix(spanAll / f32(max(nMax, 1)), spanAll * 0.08, sat(along));
    if (nearEye && t < tA + nearSpan) {
      dt = nearSpan / f32(max(nNear, 1));
    }
    let pm = (F.camPos + rd * (t + dt * jit)) * 0.001;
    let w = wxAt(pm.xz);
    if (!cloudMay(w, pm.y) && cirrusDen(pm) <= 0.0) {
      t += dt * 1.65;
      continue;
    }
    // Tighten steps near the stroke so scatter through the volume is resolved.
    if (F.bolt.w > 0.004) {
      let src = boltSrcKm(pm);
      let br = length(pm - src);
      if (br < 3.2) { dt *= mix(0.42, 1.0, sat(br / 3.2)); }
    }
    let bit = volStep(rd, t + dt * jit, dt, nLight, ld, mu, stormK, sigK, lightC, byMoon, hEye);
    C += Tr * bit.rgb;
    Tr *= bit.a;
    let dens = select(0.0, 1.0 - bit.a, bit.a < 0.995);
    dt *= mix(1.35, 0.55, sat(dens * 4.0));
    t += max(dt, spanAll * 0.012);
  }
  return vec4<f32>(C, Tr);
}
@fragment fn fsCloudVol(in: SkyV) -> @location(0) vec4<f32> {
  let ukVol = underK();
  if (F.cloudOwn < 0.5 || ukVol > 0.92) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let rd = normalize(F.fwd + F.right * in.ndc.x * F.tanHalf * F.aspect + F.upv * in.ndc.y * F.tanHalf);
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = vec2<i32>(clamp(uv * F.res, vec2<f32>(0.0), F.res - 1.0));
  let dep = textureLoad(sceneDepth, px, 0);
  var farM = 24000.0;
  if (dep < SKY_DEPTH) { farM = length(worldAt(vec2<f32>(px) + 0.5, dep) - F.camPos); }
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  let nNear = i32(10.0 + 7.0 * cq);
  let nFar = i32(5.0 + 3.0 * cq);
  let nLight = i32(2.0 + cq);
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  // Storms: denser extinction so towers read thick; boltAt still lights from inside.
  let sigK = C_SIG * mix(1.0, 1.55, stormK);
  let byMoon = F.sunTrue.y < -0.16;
  let ld = select(F.sunTrue.xyz, F.moon.xyz, byMoon);
  let stormDim = mix(1.0, 0.7, stormK) * mix(1.0, 0.9, sat(F.wx.x));
  let lightC = select(F.disc.rgb * stormDim * mix(vec3<f32>(1.0), vec3<f32>(0.78, 0.84, 0.98), stormK), vec3<f32>(0.62, 0.72, 0.9) * F.astroB.w * 1.7, byMoon);
  let mu = dot(rd, ld);
  let jit = 0.5;
  let hEye = max(F.camPos.y, 0.0) * 0.001;
  var acc = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  let baseM = F.cldA.z * 1000.0;
  let topM = max(F.cldA.w, F.cldA.z + 0.05) * 1000.0;
  let slab = cloudSlab(F.camPos.y, rd.y, baseM, topM);
  let tA = max(slab.x, 0.0);
  let tB = min(slab.y, max(farM - 1.0, 0.0));
  // Extra near steps while a stroke is on so boltAt is sampled through the lit volume.
  let nNearLit = select(nNear, nNear + i32(4.0 + 2.0 * cq), F.bolt.w > 0.004);
  if (slab.y > 0.0 && tB > tA + 3.0) {
    let eyeIn = F.camPos.y > baseM && F.camPos.y < topM;
    acc = volMarch(rd, tA, tB, nNearLit, nFar, nLight, jit, ld, mu, stormK, sigK, lightC, byMoon, hEye, eyeIn);
  }
  if (hEye >= C_HIGH - 0.7) {
    let hi = cloudSlab(F.camPos.y, rd.y, (C_HIGH - 0.2) * 1000.0, (C_HIGH + 0.5) * 1000.0);
    let hA = max(hi.x, 0.0);
    let hB = min(hi.y, max(farM - 1.0, 0.0));
    if (hi.y > 0.0 && hB > hA + 3.0) {
      let eyeHi = F.camPos.y > (C_HIGH - 0.2) * 1000.0 && F.camPos.y < (C_HIGH + 0.5) * 1000.0;
      let b = volMarch(rd, hA, hB, nFar, 0, nLight, jit, ld, mu, stormK, sigK, lightC, byMoon, hEye, eyeHi);
      acc = vec4<f32>(acc.rgb + acc.a * b.rgb, acc.a * b.a);
    }
  }
  let fade = 1.0 - smoothstep(0.22, 0.9, ukVol);
  return vec4<f32>(acc.rgb * max(F.lit.y, 0.0) * fade, mix(1.0, acc.a, fade));
}

fn airOver(col: vec3<f32>, frag: vec2<f32>) -> vec3<f32> {
  // Half-res air, bilinear, but a tap whose transmittance disagrees with the
  // centre is dropped. A plain bilinear mix painted sky air onto tree edges.
  let uv = frag / F.res;
  let dim = vec2<i32>(textureDimensions(airTex));
  let src = uv * vec2<f32>(dim) - vec2<f32>(0.5);
  let base = vec2<i32>(floor(src));
  let f = fract(src);
  let lim = dim - vec2<i32>(1);
  let p = clamp(vec2<i32>(uv * vec2<f32>(dim)), vec2<i32>(0), lim);
  let centre = textureLoad(airTex, p, 0);
  var acc = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var oy = 0; oy <= 1; oy++) {
    for (var ox = 0; ox <= 1; ox++) {
      let tap = textureLoad(airTex, clamp(base + vec2<i32>(ox, oy), vec2<i32>(0), lim), 0);
      let bw = mix(1.0 - f.x, f.x, f32(ox)) * mix(1.0 - f.y, f.y, f32(oy));
      let agree = exp(-abs(tap.a - centre.a) * 10.0);
      let w = bw * agree;
      acc += tap * w;
      wsum += w;
    }
  }
  let air = select(centre, acc / max(wsum, 1e-4), wsum > 1e-3);
  return col * air.a + air.rgb;
}
// One pixel of the farther neighbor, only where the depth jumps. Flat sand is left alone.
fn silhouetteAA(px: vec2<i32>, col: vec3<f32>) -> vec3<f32> {
  let d0 = textureLoad(sceneDepth, px, 0);
  if (d0 >= SKY_DEPTH) { return col; }
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let pxR = min(px + vec2<i32>(1, 0), lim);
  let pxL = max(px - vec2<i32>(1, 0), vec2<i32>(0));
  let pxU = min(px + vec2<i32>(0, 1), lim);
  let pxD = max(px - vec2<i32>(0, 1), vec2<i32>(0));
  let dR = textureLoad(sceneDepth, pxR, 0);
  let dL = textureLoad(sceneDepth, pxL, 0);
  let dU = textureLoad(sceneDepth, pxU, 0);
  let dD = textureLoad(sceneDepth, pxD, 0);
  var farD = d0;
  var farPx = px;
  if (dR > farD) { farD = dR; farPx = pxR; }
  if (dL > farD) { farD = dL; farPx = pxL; }
  if (dU > farD) { farD = dU; farPx = pxU; }
  if (dD > farD) { farD = dD; farPx = pxD; }
  let edge = smoothstep(0.0008, 0.0035, farD - d0);
  if (edge < 0.04) { return col; }
  let farCol = textureLoad(sceneTex, farPx, 0).rgb;
  return mix(col, farCol, edge * ${edgeGain.toFixed(2)});
}
// Spatial glow for energy above the same 1.28 knee present() already shoulders.
// Linear only — not a second grade. Cine restraint: bloom is lens flare, not a wash.
// WPR night look / #207 + TideGlass Phase E: reject lone-tap star ghosts
// (8-dot flashing octagons). Stars stay in nightSky; bloom only on hot /
// extended highlights.
fn bloomAdd(px: vec2<i32>, center: vec3<f32>) -> vec3<f32> {
  // Spatial bloom is on by default as a tight 4-tap glow. ?bloom=0 turns it off.
  // The old 8-tap ring stays removed; it smeared highlights into a haze halo.
  if (!postBit(4u)) {
    return (center - center) + vec3<f32>(0.0 * f32(px.x + px.y));
  }
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  var acc = vec3<f32>(0.0);
  let offs = array<vec2<i32>, 4>(vec2<i32>(2, 0), vec2<i32>(-2, 0), vec2<i32>(0, 2), vec2<i32>(0, -2));
  for (var i = 0; i < 4; i++) {
    let tap = textureLoad(sceneTex, clamp(px + offs[i], vec2<i32>(0), lim), 0).rgb;
    let luma = dot(tap, vec3<f32>(0.2126, 0.7152, 0.0722));
    acc += tap * sat((luma - 1.28) * 0.55);
  }
  return acc * 0.045;
}
fn fxaaLuma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}
fn smaaApply(px: vec2<i32>, col: vec3<f32>) -> vec3<f32> {
  // SMAA 1x-style luma edge search. Default on; ?smaa=0 skips it.
  if (!postBit(32u)) { return col; }
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let lc = fxaaLuma(col);
  let lL = fxaaLuma(textureLoad(sceneTex, clamp(px + vec2<i32>(-1, 0), vec2<i32>(0), lim), 0).rgb);
  let lT = fxaaLuma(textureLoad(sceneTex, clamp(px + vec2<i32>(0, -1), vec2<i32>(0), lim), 0).rgb);
  let edgeK = 0.08 * max(lc, 1.0);
  let edgeH = abs(lc - lL) > edgeK;
  let edgeV = abs(lc - lT) > edgeK;
  if (!edgeH && !edgeV) { return col; }
  var span = 0.0;
  let dir = select(vec2<i32>(1, 0), vec2<i32>(0, 1), edgeH);
  for (var i = 1; i <= 4; i++) {
    let a = fxaaLuma(textureLoad(sceneTex, clamp(px + dir * i, vec2<i32>(0), lim), 0).rgb);
    let b = fxaaLuma(textureLoad(sceneTex, clamp(px - dir * i, vec2<i32>(0), lim), 0).rgb);
    if (abs(a - lc) < edgeK && abs(b - lc) < edgeK) { span = f32(i); break; }
  }
  let w = sat(0.18 + span * 0.06);
  let n0 = textureLoad(sceneTex, clamp(px + dir, vec2<i32>(0), lim), 0).rgb;
  let n1 = textureLoad(sceneTex, clamp(px - dir, vec2<i32>(0), lim), 0).rgb;
  return mix(col, (n0 + n1) * 0.5, w * 0.45);
}
fn fxaaApply(px: vec2<i32>, col: vec3<f32>) -> vec3<f32> {
  if (!postBit(2u)) { return col; }
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let n = textureLoad(sceneTex, clamp(px + vec2<i32>(0, -1), vec2<i32>(0), lim), 0).rgb;
  let s = textureLoad(sceneTex, clamp(px + vec2<i32>(0, 1), vec2<i32>(0), lim), 0).rgb;
  let e = textureLoad(sceneTex, clamp(px + vec2<i32>(1, 0), vec2<i32>(0), lim), 0).rgb;
  let w = textureLoad(sceneTex, clamp(px + vec2<i32>(-1, 0), vec2<i32>(0), lim), 0).rgb;
  let lc = fxaaLuma(col);
  let edge = abs(fxaaLuma(n) - fxaaLuma(s)) + abs(fxaaLuma(e) - fxaaLuma(w));
  if (edge < 0.12) { return col; }
  return mix(col, (n + s + e + w) * 0.25, sat(edge * 0.35));
}
@fragment fn fsBlit(in: SkyV) -> @location(0) vec4<f32> {
  let px = vec2<i32>(in.clip.xy);
  if (F.uwDebug > 1.5 && F.uwDebug < 2.5) {
    // NON-PRODUCTION debug exit: tonemap-only (skips present vignette/sat).
    let rayCol = airOver(vec3<f32>(0.0), in.clip.xy);
    return vec4<f32>(tonemap(rayCol * 2.2), 1.0);
  }
  if (F.uwDebug > 0.5) {
    // NON-PRODUCTION debug exit: tonemap-only or raw-linear isolation.
    let raw = textureLoad(sceneTex, px, 0).rgb;
    return vec4<f32>(clamp(select(raw, tonemap(raw * 1.35), F.uwDebug < 1.5), vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
  }
  let sceneCol = textureLoad(sceneTex, px, 0).rgb;
  let dep = textureLoad(sceneDepth, px, 0);
  // History stores the raw lit scene. Resolve that same signal before air, bloom,
  // or a neighbor filter. SMAA and FXAA read sceneTex; mixing them into a TAA'd
  // pixel pastes a second island, and that paste slides when the camera moves.
  // Silhouette neighbor mix stays off (edgeGain 0) and is not called.
  var lit = taaResolve(px, sceneCol, dep);
  if (dep < SKY_DEPTH && !postBit(1u) && !postBit(8u)) {
    lit = smaaApply(px, lit);
    lit = fxaaApply(px, lit);
  }
  // Sky / far depth: skip GTAO + contact-shadow marches (same result as their early-outs,
  // without walking depthNormal / sun strides on every empty pixel — big on M1 fill).
  if (dep < SKY_DEPTH) {
    // Pace 0 keeps full AO + contact. Pace ≥1: cheap sky-facing fill so solids
    // do not go flat without the march. High stays at pace 0.
    if (F.dynPace < 1.0) {
      let gi = giGather(px, dep);
      // Multi-bounce AO (three.js r188 / Jimenez): bright surfaces keep more indirect light.
      let alb = sat(dot(lit, vec3<f32>(0.2126, 0.7152, 0.0722)));
      let aoMb = gi.a / max(1.0 - alb * (1.0 - gi.a), 0.12);
      lit = lit * mix(1.0, aoMb, 0.45) + gi.rgb * 0.14;
      lit *= mix(1.0, ssShadow(px, dep), 0.34);
    } else {
      let nFast = depthNormal(px, dep);
      lit *= mix(0.90, 1.0, sat(nFast.y * 0.55 + 0.45));
    }
  }
  // Bloom the lit neighbors, then add marched air. Distance haze already sits
  // in the lit scene; blit cannot call applyFog, which reads the geo bindings.
  var linear = lit + bloomAdd(px, lit);
  linear = airOver(linear, in.clip.xy);
  // The display grade waits until water, spray, and insects are in the same linear frame.
  return vec4<f32>(linear, 1.0);
}

@fragment fn fsPresent(in: SkyV) -> @location(0) vec4<f32> {
  let px = vec2<i32>(in.clip.xy);
  let linear = textureLoad(sceneTex, px, 0).rgb;
  // NON-PRODUCTION debug exit: blit and water already wrote the debug color.
  if (F.uwDebug > 0.5) { return vec4<f32>(linear, 1.0); }
  return vec4<f32>(present(linear, in.clip.xy), 1.0);
}

@fragment fn fsDeferredLit(in: SkyV) -> @location(0) vec4<f32> {
  // Bindings are copies. Sampling the lighting pass colour or depth attachment is a WebGPU hazard
  // and dropped every default-on frame, which left the canvas black.
  let px = vec2<i32>(in.clip.xy);
  let dep = textureLoad(sceneDepth, px, 0);
  let g0 = textureLoad(gAlbedoTex, px, 0);
  let g1 = textureLoad(gNrmTex, px, 0);
  let nLit = octDecode(g1.xy);
  landSpecRoughAA(nLit);
  // Cleared sky is depth 1. Land past ~159 m is still land; returning the sky
  // copy here erased the island from aerial and fly cameras.
  if (dep >= SKY_DEPTH) {
    return vec4<f32>(textureLoad(sceneTex, px, 0).rgb, 1.0);
  }
  if (g0.a < -0.5) { return vec4<f32>(g0.rgb, 1.0); }
  let world = worldAt(vec2<f32>(px) + 0.5, dep);
  let n = nLit;
  var lit = shadeWet(world, n, g0.rgb, g0.a, g1.z, g1.w);
  // GTSO on the specular share only. Diffuse stays on the existing GTAO path in blit.
  let V = normalize(F.camPos - world);
  let rough = clamp(1.0 - g1.z, 0.08, 1.0);
  let so = gtsoAt(px, dep, n, V, rough);
  let spec = max(lit - g0.rgb * 0.62, vec3<f32>(0.0));
  lit = lit - spec * (1.0 - so) * (1.0 - sat(g0.a));
  return vec4<f32>(lit, 1.0);
}

@fragment fn fsFsr(in: SkyV) -> @location(0) vec4<f32> {
  // AMD FSR 1: EASU-style edge adaptive upsample + RCAS sharpen. Default on; ?fsr=0 skips it.
  let outPx = in.clip.xy;
  let dst = vec2<f32>(max(F.postPad0, 1.0), max(F.postPad1, 1.0));
  let scale = vec2<f32>(textureDimensions(sceneTex)) / dst;
  let src = outPx * scale;
  let base = vec2<i32>(floor(src));
  let f = fract(src);
  let dim = vec2<i32>(textureDimensions(sceneTex)) - vec2<i32>(1);
  var acc = vec3<f32>(0.0);
  var wsum = 0.0;
  for (var oy = -1; oy <= 2; oy++) {
    for (var ox = -1; ox <= 2; ox++) {
      let sp = clamp(base + vec2<i32>(ox, oy), vec2<i32>(0), dim);
      let tap = textureLoad(sceneTex, sp, 0).rgb;
      let d = vec2<f32>(f32(ox), f32(oy)) - f;
      let r2 = dot(d, d);
      let w = exp(-r2 * 1.45) * (1.0 + 0.35 * sat(1.0 - r2));
      acc += tap * w;
      wsum += w;
    }
  }
  var col = acc / max(wsum, 1e-4);
  let c0 = textureLoad(sceneTex, clamp(base, vec2<i32>(0), dim), 0).rgb;
  col += (col - c0) * 0.18;
  return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}

// is not a number is hidden too.
fn hidden(clip: vec4<f32>) -> bool {
  return !(clip.z < textureLoad(sceneDepth, vec2<i32>(clip.xy), 0));
}

@fragment fn fsWater(in: WaterV) -> @location(0) vec4<f32> {
  var dep = 0.0;
  var clear = 0.0;
  for (var i = 0; i < ${samples}; i++) {
    let di = textureLoad(sceneDepth, vec2<i32>(in.clip.xy), i);
    dep = max(dep, di);
    if (in.clip.z < di) { clear += ${(1 / samples).toFixed(4)}; }
  }
  if (clear <= 0.0) {
    discard;
    return vec4<f32>(0.0);
  }
  let fOwn = fluidZoneOwn(in.xz0);
  // No hard ownership discard — alpha feathers FFT under FLIP so geometry never pops out.
  let gnd = sampleField(in.world.xz).x;
  // Fully underground mesh is gone. Waterline and wash runup use alpha, not an 8 cm cliff.
  if (gnd > in.world.y + 0.32) { discard; }

  let coast = sampleCoast(in.xz0);
  let scale = coast.y;
  let bed = coast.x;
  let depthW = max(-bed, 0.08);
  let distS = length(in.world - F.camPos);
  let distH = length(in.xz0 - F.camPos.xz);
  let pix = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.004);
  let open = mix(0.28, 1.0, scale);
  let elev = max(abs(F.camPos.y - in.world.y), 0.08);
  let foot = pix / pow(elev / max(distS, 0.1), 0.6);
  let footLong = pix / max(elev / max(distS, 0.1), 0.01);
  let ww = waveWeights(distS, foot, footLong, scale);
  let band = seaBands(distS, foot);
  let lod = seaLod(distH, depthW);
  let dFade = smoothstep(0.02, 1.35, depthW);

  // Multi-cascade spectral slopes, Jacobian folding, and whole-island breaking-wave surf (Tier B)
  let shD = shapeDisp(in.xz0);
  let ocn = shapeField(in.xz0);
  let chp = chopField(in.xz0, foot);
  let gl = glintField(in.xz0);
  let rip = ripAt(in.xz0);
  var cap = vec2<f32>(0.0);
  if (ww.w > 0.015) { cap = capillary(in.xz0, distS); }
  let cw = islandShoreWave(in.xz0, coast);

  // Spectral slopes quiet as the FLIP sheet takes the pixel, so the two normals meet.
  let slopeSwell = ocn.xy * ww.y * lod.x * dFade * (1.0 - fOwn * 0.65);
  let slopeChop = chp.xy * ww.z * dFade;
  let slopeGlint = gl * (ww.w * 0.55 * (1.0 - band.z * 0.75)) * open;
  let slopeCoast = cw.grad * cw.weight * 0.92 * smoothstep(-0.3, 0.45, coast.z);
  let slopeTot = mix(slopeSwell, slopeSwell * 0.32 + slopeCoast, cw.weight * 0.88)
    + slopeChop + slopeGlint
    + vec2<f32>(-rip.y * ww.y * lod.y, -rip.z * ww.y * lod.y) * dFade
    - cap * ww.w;

  let slopeVar = dot(slopeChop + slopeGlint, slopeChop + slopeGlint);
  // LEAN moments: unresolved neighbour slopes widen roughness without a moment pyramid.
  let leanStep = max(foot, 0.35);
  let sL = chopField(in.xz0 - vec2<f32>(leanStep, 0.0), foot).xy + glintField(in.xz0 - vec2<f32>(leanStep, 0.0));
  let sR = chopField(in.xz0 + vec2<f32>(leanStep, 0.0), foot).xy + glintField(in.xz0 + vec2<f32>(leanStep, 0.0));
  let sD = chopField(in.xz0 - vec2<f32>(0.0, leanStep), foot).xy + glintField(in.xz0 - vec2<f32>(0.0, leanStep));
  let sU = chopField(in.xz0 + vec2<f32>(0.0, leanStep), foot).xy + glintField(in.xz0 + vec2<f32>(0.0, leanStep));
  let sMean = (sL + sR + sD + sU) * 0.25;
  let leanMom = (dot(sL - sMean, sL - sMean) + dot(sR - sMean, sR - sMean) + dot(sD - sMean, sD - sMean) + dot(sU - sMean, sU - sMean)) * 0.25;
  // LEAN slope-moment mips sit beside the neighbour moments and the slopeVar line.
  let leanMip = slopeMipVar(10, in.xz0, 180.0, foot) * 0.35
    + slopeMipVar(11, in.xz0, 28.0, foot) * 0.55
    + slopeMipVar(12, in.xz0, 4.5, foot) * 0.85;
  var N = normalize(vec3<f32>(-slopeTot.x, 1.0, -slopeTot.y));
  let simNormal = max(in.live, in.wash * 0.8);
  if (simNormal > 0.02) {
    let pN = normalize(vec3<f32>(-in.nrm.x, 1.0, -in.nrm.z));
    // Resolved bore slope plus the ocean's small-scale surface structure.
    let nSim = normalize(pN + vec3<f32>(-slopeChop.x - slopeGlint.x, 0.0, -slopeChop.y - slopeGlint.y) * 0.68);
    N = normalize(mix(N, nSim, simNormal));
  }
  let nearShoreKeep = 1.0 - 0.45 * smoothstep(2.8, 0.4, depthW) * band.x;
  N = normalize(vec3<f32>(
    N.x * (1.0 - band.z * 0.52 * nearShoreKeep),
    mix(N.y, 1.0, band.z * 0.28 * nearShoreKeep),
    N.z * (1.0 - band.z * 0.52 * nearShoreKeep)
  ));
  if (F.wx.x > 0.01 && pix < 0.05 && band.x > 0.2) {
    let rr = rainRings(in.xz0) * (1.0 - smoothstep(0.02, 0.05, pix));
    N = normalize(N + vec3<f32>(rr.x, 0.0, rr.y) * ww.w);
  }
  // A coarse overhead sample shades as a hard edge even after the height is
  // rounded. Ease the lighting normal on this same mesh.
  let coarseLit = smoothstep(0.9, 2.2, foot) * cw.weight;
  N = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), coarseLit * 0.32));

  let V = normalize(F.camPos - in.world);
  let ndv = max(dot(N, V), 0.02);
  let reflK = sat(F.mat.y);
  // Toksvig micro-slope variance -> silky grazing sheen without distant aliasing
  let toksvig = sat((slopeVar + leanMom * 1.8 + leanMip * 0.9) * 0.16) * smoothstep(20.0, 260.0, distS);
  let rough = clamp(0.014 + sat(F.mat.x) * 0.055 + 0.012 * scale + band.w * 0.06
    + toksvig * 0.09 + 0.004 * smoothstep(30.0, 500.0, distS), 0.012, 0.18);
  let nF = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), mix(0.06, 0.42, smoothstep(18.0, 90.0, distH))));
  let fres = waterFresnel(max(dot(nF, V), 0.02), rough);

  // True spectral Jacobian whitecaps + whole-island Tier B breaking-crest, bore, and swash foam
  let shoal = smoothstep(3.5, 0.35, depthW);
  // Storm cover + rain lift whitecaps; pairs with FFT chopScale storm boost in app.js.
  // TideGlass Phase E: Tempest-class whitecap lift (still Jacobian foam — no new sim).
  let stormFoam = 1.0 + 0.88 * sat(F.mood.y) + 0.62 * sat(F.wx.x);
  let jacFold = sat(ocn.z * 0.85 + chp.z * 0.95 + smoothstep(0.76, 0.34, shD.w) * 0.65);
  let streakN = n2(oceanRot(in.xz0) * vec2<f32>(0.055, 0.26) + vec2<f32>(F.time * 0.06, 1.7));
  // The swell crest fold lands near 0.4 after the 0.85 scale. The old 0.28..0.88
  // ramp turned that into almost nothing, so the open sea stayed bare.
  let openCap = smoothstep(0.12, 0.58, jacFold) * smoothstep(0.18, 0.7, scale)
    * (0.42 + 0.58 * streakN) * (1.0 - shoal * 0.48);
  let openFoam = openCap * 0.82 * max(F.mood.w, 0.35) * stormFoam
    * (1.0 - smoothstep(0.65, 3.2, foot) * 0.72) * (1.0 - band.z * 0.65);
  // Persistent foam: Jacobian whitecaps advect downwind and decay. The crest ramp above stays.
  let foamWind = normalize(F.wind.xy + vec2<f32>(1e-3, 0.0));
  let jacA = sat(shapeField(in.xz0 - foamWind * 1.7).z * 0.85 + chopField(in.xz0 - foamWind * 1.7, foot).z * 0.95);
  let jacB = sat(shapeField(in.xz0 - foamWind * 3.4).z * 0.85 + chopField(in.xz0 - foamWind * 3.4, foot).z * 0.95);
  let foamAge = max(smoothstep(0.12, 0.58, jacA) * 0.62, smoothstep(0.12, 0.58, jacB) * 0.34);
  let persistFoam = foamAge * (1.0 - shoal * 0.48) * max(F.mood.w, 0.35) * stormFoam * 0.55;
  // Stored foam maps. The two-sample lookback above stays as the fallback.
  // Foam maps are centred on the world origin. Texel (0,0) is the corner, not the island.
  let foamNear = max(oceanTapArr(oceanArr, 6, in.xz0 / 256.0 + vec2<f32>(0.5)).x, oceanTapArr(oceanArr, 8, in.xz0 / 256.0 + vec2<f32>(0.5)).x);
  let foamFar = max(oceanTapArr(oceanArr, 7, in.xz0 / 1024.0 + vec2<f32>(0.5)).x, oceanTapArr(oceanArr, 9, in.xz0 / 1024.0 + vec2<f32>(0.5)).x);
  let storedFoam = max(foamNear, foamFar * 0.82) * (1.0 - shoal * 0.48) * max(F.mood.w, 0.35) * stormFoam * 0.62;
  let brkNoise = 0.55 + 0.45 * n2(in.xz0 * 0.32 + vec2<f32>(F.time * 0.18, -F.time * 0.14));
  // Crest and bore used to be continuous lines of constant shore distance.
  // From above that is zebra stripes. Break them along the coast. The swash
  // sheet stays water and does not add a bright band.
  let nSea = coastNormal(in.xz0);
  let alongS = dot(in.xz0, vec2<f32>(-nSea.y, nSea.x));
  let gap = n2(vec2<f32>(alongS * 0.041, coast.z * 0.03) + vec2<f32>(F.time * 0.04, 3.0));
  let gap2 = n2(vec2<f32>(alongS * 0.12, F.time * 0.07));
  let foamGap = smoothstep(0.42, 0.8, gap * 0.62 + gap2 * 0.38);
  var shoreFoam = sat(cw.crest * 0.4 * foamGap + cw.bore * 0.1 * foamGap * brkNoise) * cw.weight;
  // Solver foam rides this mesh, broken along the coast so it is not a stripe.
  let shSea = shoreFetch(in.xz0);
  shoreFoam = sat(max(shoreFoam, shSea.foam * shSea.inside * foamGap));
  if (in.live > 0.01) {
    let flow = coastRead(in.xz0);
    let entrained = sat(flow.w / max(flow.x, 0.025));
    shoreFoam = mix(shoreFoam, max(entrained, shSea.foam * shSea.inside * fOwn), in.live);
  }
  let foamDens = sat(openFoam + persistFoam + storedFoam + shoreFoam);
  // Lace only. Mixing the raw band back in painted a solid white stripe.
  let foam = foamCover(in.xz0, foamDens, foot);

  let ukSurf = underK();
  var colU = vec3<f32>(0.0);
  var haveU = false;
  if (ukSurf > 0.015) {
    let lit0 = cloudShade(in.xz0, 0.0);
    let I = normalize(in.world - F.camPos);
    // cosUp > 0 means the ray is leaving the water. The old test dotted I with the
    // downward normal, which is negative on every upward view, so that window transmitted nothing.
    let cosUp = dot(I, N);
    var win = 0.0;
    var fr = 1.0;
    var sky = vec3<f32>(0.0);
    if (cosUp > 0.0) {
      fr = fresnelDielectric(cosUp, 1.333);
      win = 1.0 - fr;
      let rr = refract(I, -N, 1.333);
      let r2 = dot(rr, rr);
      if (r2 > 1e-6 && win > 0.001) {
        // skyColor already draws the solar disc. A second analytic sun is not added here.
        sky = skyColor(rr * inverseSqrt(r2)) * vec3<f32>(0.94, 0.97, 0.98) * (0.76 + 0.26 * lit0);
      }
    } else {
      let ci = sat(-cosUp);
      let kWin = 1.0 - 1.769 * (1.0 - ci * ci);
      win = smoothstep(-0.04, 0.34, kWin);
      let rr = refract(I, -N, 1.333);
      let sd = max(dot(normalize(rr + vec3<f32>(1e-5)), F.sunDir), 0.0);
      fr = pow5(1.0 - sqrt(max(kWin, 0.0))) * 0.7;
      sky = skyColor(normalize(rr)) * vec3<f32>(0.94, 0.97, 0.98) * (0.76 + 0.26 * lit0)
        + F.sunCol * (pow(sd, 72.0) * 0.48 + pow(sd, 340.0) * 2.4) * (1.0 - fr) * lit0;
    }
    let down = reflect(I, -N);
    let deep = max(-bed, 0.2);
    let reachB = deep / max(-down.y, 0.05);
    // WPR-07 two-sided: underside bed uses the same waterColumn as the look-down sheet.
    let sandC = vec3<f32>(0.44, 0.52, 0.47) * F.day.rgb * mix(0.5, 1.0, lit0);
    let wbU = waterBody(lit0);
    let shoreBedU = smoothstep(-0.12, 0.05, bed);
    let bedCol = waterColumn(sandC, min(reachB, 28.0), lit0, shoreBedU, wbU);
    let refl = waterFogIn(in.world, down, min(reachB, 60.0)) * 0.78;
    colU = mix(mix(refl, bedCol, exp(-reachB * 0.09) * 0.55), sky, win);
    if (cosUp <= 0.0) {
      colU = mix(colU, sky * vec3<f32>(0.58, 0.72, 0.78), (1.0 - win) * fr * 0.2);
    }
    colU = applyFog(colU, in.world);
    colU = mix(colU, vec3<f32>(0.75, 0.78, 0.76) * F.day.rgb, foam * 0.28);
    haveU = true;
    if (ukSurf > 0.97) {
      if (F.uwDebug > 1.5 && F.uwDebug < 2.5) {
        // NON-PRODUCTION debug exit: tonemap-only (skips present vignette/sat).
        return vec4<f32>(tonemap(airOver(vec3<f32>(0.0), in.clip.xy) * 2.2), 1.0);
      }
      return vec4<f32>(airOver(colU, in.clip.xy), 1.0);
    }
  }

  let frag = in.clip;
  let lost = sat(smoothstep(0.24, 1.7, foot) * mix(0.45, 1.0, scale) + band.z * 0.55);
  let toCam = normalize(F.camPos.xz - in.xz0 + vec2<f32>(1e-4, 0.0));
  let sigV = length(N.xz) * 0.52 + 0.02;
  let aV = max(V.y, 1e-3) / max(sqrt(1.0 - V.y * V.y), 1e-3) / (1.4142 * sigV);
  let tilt = 0.28 * sigV * (1.0 - smoothstep(0.0, 2.5, aV));
  var reflN = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), N, 1.0 - 0.58 * lost)
    + vec3<f32>(toCam.x, 0.0, toCam.y) * (0.045 * lost + tilt));
  let leeCalm = shoal * sat(1.05 - scale) * sat(abs(V.y) * 1.5);
  var Rdir = reflect(-V, reflN);
  Rdir.y = abs(Rdir.y) * 0.38 + max(Rdir.y, 0.0) * 0.62;
  Rdir = normalize(Rdir);
  // One reflection model with SSFR (sky → planar → SSR) so alongshore seams match.
  var reflCol = reflectStack(in.world, Rdir, rough, foam) * reflK;
  reflCol = mix(reflCol, hazeColor(Rdir), band.z * 0.28);
  // Lee calm / lost energy still softens reflection strength without a second resolver.
  reflCol *= mix(1.0, 0.78, leeCalm * 0.55 + lost * 0.35);

  let lit = sunShadow(in.world);
  let sunLit = lit * cloudShade(in.xz0, 0.0);
  let wb = waterBody(sunLit);
  var base = wb.deep;
  if (dep < SKY_DEPTH) {
    var look = in.clip.xy;
    var sp = worldAt(look, dep);
    var d = in.world.y - sp.y;
    if (d > -0.05) {
      let bendScale = 6.8 * F.mat.z * (1.0 - sat(1.0 - distS / 6.0) * 0.62)
        * mix(1.0, 0.35, sat(1.0 - abs(V.y))) * mix(1.0, 0.35, leeCalm);
      let bend = N.xz * clamp(d, 0.0, 3.0) * bendScale;
      let shifted = clamp(look + bend, vec2<f32>(1.0), F.res - vec2<f32>(1.0));
      let rd = textureLoad(sceneDepth, vec2<i32>(shifted), 0);
      if (rd < SKY_DEPTH) {
        let rw = worldAt(shifted, rd);
        if (rw.y < in.world.y - 0.02 && rw.y < F.camPos.y + 2.0) { look = shifted; sp = rw; d = in.world.y - rw.y; }
      }
      let depth = max(d, 0.02);
      let sceneCol = textureLoad(sceneTex, vec2<i32>(look), 0).rgb;
      // NON-PRODUCTION debug exits: tonemap-only peek / raw-linear bypass.
      if (F.uwDebug > 0.5 && F.uwDebug < 1.5) { return vec4<f32>(tonemap(sceneCol * 1.4), 1.0); }
      if (F.uwDebug > 2.5) { return vec4<f32>(clamp(sceneCol, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0); }
      // Same column as the FLIP sheet. bedK is sand under a short path.
      let shoreBed = smoothstep(-0.12, 0.05, sp.y);
      base = waterColumn(sceneCol, depth, sunLit, shoreBed, wb);
    }
  } else {
    base = waterColumn(wb.deep * 0.15, 8.0, sunLit, 0.0, wb);
  }
  base = mix(wb.deep, base, sat(F.mat.w));

  // Crest transmission uses the same W_KD as the column.
  let crestH = sat((in.world.y + 0.06) / 0.85) + sat(ocn.w * 0.85 + chp.w * 0.45) * 0.45 + cw.sss * cw.weight * 0.85;
  let crestThin = sat(0.45 + 0.55 * (1.0 - N.y) * 2.2) * sat(crestH)
    * exp(-distS / 520.0) * (1.0 - foam * 0.82);
  base += crestGlow(V, crestThin, sunLit);

  let fu = (in.xz0 - vec2<f32>(ORIGIN)) / (SPAN * 2.0) - 0.5;
  base = mix(base, wb.deep, smoothstep(0.56, 0.78, max(abs(fu.x), abs(fu.y)) * 2.0));

  var film = 1.0;
  if (dep < SKY_DEPTH) {
    film = smoothstep(0.0, 0.09, in.world.y - worldAt(in.clip.xy, dep).y);
  }
  let foamCol = foamShade(N, foam, sunLit, wb.hemi);
  // Photorealism P0-C: thin sheet over sand eases Fresnel toward wet-sand F0 so shore optics
  // meet terrain wet film (P0-B) without a hard water/sand cut. FFT η / FLIP solvers untouched.
  var fresShore = fres;
  var bedPath = 0.12;
  if (dep < SKY_DEPTH) {
    let bedY = worldAt(in.clip.xy, dep).y;
    let thinSand = smoothstep(0.32, 0.05, in.world.y - bedY) * smoothstep(-0.1, 0.08, bedY);
    fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.38, thinSand * 0.7);
    bedPath = max(in.world.y - bedY, 0.04);
  }
  let fresK = fresShore * reflK * (1.0 - foam * 0.62) * film;
  var col = mix(base, reflCol, fresK);
  // Optical-depth foam (not chalk albedo lerp). Shore lace stays translucent until dense.
  let shoreK = smoothstep(0.12, 0.55, shoreFoam);
  let laceCover = mix(foam * 0.86, foam * smoothstep(0.04, 0.78, foam), shoreK);
  col = foamOptical(col, foamCol, laceCover, bedPath * 0.55 + foam * 0.22, sunLit);

  // Cox–Munk sun glitter (tight sparkle + wind sheen in one PDF; FFT sheet).
  let foamK = 1.0 - foam * 0.88;
  let glK = open * ww.w * (1.0 - band.z * 0.82);
  let glRough = mix(0.016, 0.068, band.w) + clamp(foot * 0.04 + toksvig * 0.04, 0.0, 0.08);
  let glN = normalize(N + vec3<f32>(-gl.x, 0.0, -gl.y) * glK * 0.85);
  let spec = coxMunkGlint(glN, V, glRough * glRough, fresShore * reflK);
  col += spec * foamK * sunLit * mix(0.95, 0.45, band.z) * (1.0 - fresK * 0.18);
  col += boltOnSurf(in.world, N, 0.22);

  col = airMix(col, -V, distS);
  // ?fdebug=cov whole-island coverage overlay on water:
  // Emerald = active Tier A 3D FLIP zone, Gold = Tier A/B feather margin,
  // Cyan = Tier B whole-island surf band (sDist <= 26m), Navy = untouched open ocean,
  // White = exact sDist=0 shoreline, Magenta = active 3D FLIP patch bounds.
  if (SH.pad > 3.5) {
    let sD = coast.z;
    var ov = vec3<f32>(0.05, 0.14, 0.42);
    if (sD < 26.0) {
      let bandAmt = smoothstep(26.0, 12.0, sD);
      ov = mix(ov, vec3<f32>(0.04, 0.78, 0.98) * (0.65 + 0.35 * coast.w), bandAmt);
    }
    if (fOwn > 0.03) {
      ov = mix(vec3<f32>(1.0, 0.84, 0.10), vec3<f32>(0.08, 0.95, 0.36), smoothstep(0.08, 0.60, fOwn));
    }
    if (abs(sD) < 0.6) { ov = vec3<f32>(1.0, 1.0, 1.0); }
    let pd = in.xz0 - SH.origin;
    let pu = dot(pd, SH.along);
    let pv = dot(pd, SH.sea);
    let plu = SH.nx * SH.dx;
    let plv = SH.nz * SH.dx;
    let onBox = (pu >= -0.6 && pu <= plu + 0.6 && pv >= -0.6 && pv <= plv + 0.6)
      && (min(min(abs(pu), abs(pu - plu)), min(abs(pv), abs(pv - plv))) < 0.75);
    if (onBox) { ov = vec3<f32>(1.0, 0.12, 0.92); }
    let covT = mix(airOver(col, in.clip.xy), ov, 0.68);
    return vec4<f32>(covT, clear);
  }
  // WPR-07: runup (in.wash) holds the sheet on wet sand; thinSand still lowers Fresnel.
  let lineA = max(smoothstep(0.055, -0.045, gnd), smoothstep(0.06, 0.28, in.wash));
  let flowingLine = max(smoothstep(0.008, 0.055, min(in.sheet, in.world.y - gnd)), smoothstep(0.06, 0.28, in.wash));
  let buriedA = 1.0 - smoothstep(0.10, 0.30, gnd - in.world.y);
  // The mesh stays opaque over open water. Fading it here used to open a hole for a second sheet.
  let alpha = clear * mix(lineA, flowingLine, in.live) * buriedA;
  if (alpha < 0.006 && !haveU) { discard; }
  let aboveT = airOver(col, in.clip.xy);
  if (haveU) {
    let underT = airOver(colU, in.clip.xy);
    return vec4<f32>(mix(aboveT, underT, ukSurf), mix(max(alpha, 0.006), 1.0, ukSurf));
  }
  return vec4<f32>(aboveT, alpha);
}

// ---------- 3D Shoreline Fluid Surface Composite (Screen-Space Fluid Rendering) ----------

fn fluidWorldAt(ndc: vec2<f32>, linZ: f32) -> vec3<f32> {
  return F.camPos + (F.fwd + F.right * ndc.x * F.tanHalf * F.aspect + F.upv * ndc.y * F.tanHalf) * linZ;
}

fn fluidSampleZ(fCoord: vec2<f32>, dim: vec2<i32>) -> f32 {
  let c = clamp(fCoord, vec2<f32>(0.0), vec2<f32>(dim) - vec2<f32>(1.001));
  let i0 = vec2<i32>(floor(c));
  let f = fract(c);
  let i1 = min(i0 + vec2<i32>(1, 1), dim - vec2<i32>(1, 1));
  let z00 = textureLoad(fluidZTex, vec2<i32>(i0.x, i0.y), 0).x;
  let z10 = textureLoad(fluidZTex, vec2<i32>(i1.x, i0.y), 0).x;
  let z01 = textureLoad(fluidZTex, vec2<i32>(i0.x, i1.y), 0).x;
  let z11 = textureLoad(fluidZTex, vec2<i32>(i1.x, i1.y), 0).x;
  // Pick closest valid reference depth so silhouette boundaries never smear
  var zRef = 1e9;
  if (z00 > 0.001) { zRef = min(zRef, z00); }
  if (z10 > 0.001) { zRef = min(zRef, z10); }
  if (z01 > 0.001) { zRef = min(zRef, z01); }
  if (z11 > 0.001) { zRef = min(zRef, z11); }
  if (zRef > 1e8) { return 0.0; }
  let maxJump = 0.35 + zRef * 0.015;
  var wSum = 0.0;
  var zSum = 0.0;
  let w00 = (1.0 - f.x) * (1.0 - f.y);
  let w10 = f.x * (1.0 - f.y);
  let w01 = (1.0 - f.x) * f.y;
  let w11 = f.x * f.y;
  if (z00 > 0.001 && abs(z00 - zRef) < maxJump) { zSum += z00 * w00; wSum += w00; }
  if (z10 > 0.001 && abs(z10 - zRef) < maxJump) { zSum += z10 * w10; wSum += w10; }
  if (z01 > 0.001 && abs(z01 - zRef) < maxJump) { zSum += z01 * w01; wSum += w01; }
  if (z11 > 0.001 && abs(z11 - zRef) < maxJump) { zSum += z11 * w11; wSum += w11; }
  if (wSum <= 0.001) { return zRef; }
  return zSum / wSum;
}

fn fluidSample4(tex: texture_2d<f32>, fCoord: vec2<f32>, dim: vec2<i32>) -> vec4<f32> {
  let c = clamp(fCoord, vec2<f32>(0.0), vec2<f32>(dim) - vec2<f32>(1.001));
  let i0 = vec2<i32>(floor(c));
  let f = fract(c);
  let i1 = min(i0 + vec2<i32>(1, 1), dim - vec2<i32>(1, 1));
  let a = textureLoad(tex, vec2<i32>(i0.x, i0.y), 0);
  let b = textureLoad(tex, vec2<i32>(i1.x, i0.y), 0);
  let d = textureLoad(tex, vec2<i32>(i0.x, i1.y), 0);
  let e = textureLoad(tex, vec2<i32>(i1.x, i1.y), 0);
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}

@fragment fn fsFluidShade(in: SkyV) -> @location(0) vec4<f32> {
  // Soft under fade — hard F.under>0.65 discard popped the shore sheet at the waterline.
  if (SH.pad < 0.5 || F.under > 0.88) { discard; }
  let dim = vec2<i32>(textureDimensions(fluidZTex));
  let dimF = vec2<f32>(dim);
  let uv = in.clip.xy / F.res;
  let fc = uv * dimF - vec2<f32>(0.5);
  let zC = fluidSampleZ(fc, dim);
  if (zC <= 0.01) { discard; }

  let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let W = fluidWorldAt(ndc, zC);
  let clipW = F.viewProj * vec4<f32>(W, 1.0);
  let zNdc = clipW.z / max(clipW.w, 1e-4);

  // Full-resolution MSAA scene occlusion (palm trunks, foreground rocks, dry dunes)
  var dep = 0.0;
  var clear = 0.0;
  for (var i = 0; i < ${samples}; i++) {
    let di = textureLoad(sceneDepth, vec2<i32>(in.clip.xy), i);
    dep = max(dep, di);
    if (zNdc < di + 0.00018) { clear += ${(1 / samples).toFixed(4)}; }
  }
  if (clear <= 0.01) { discard; }

  // Optional debug views (?fdebug=depth, ?fdebug=pos, or ?fdebug=cov)
  if (SH.pad > 1.5) {
    let thickDbg = max(fluidSample4(fluidThickTex, fc, dim).x, 0.0);
    if (SH.pad > 3.5) {
      // Coverage overlay: live 3D FLIP fluid pixels in bright neon emerald with white crest peaks
      let foamDbg = sat(fluidSample4(fluidAttrTex, fc, dim).x);
      let c = mix(vec3<f32>(0.08, 0.98, 0.46), vec3<f32>(0.95, 1.0, 0.98), foamDbg * 0.55);
      return vec4<f32>(c, sat(smoothstep(0.08, 0.26, thickDbg) * 0.82 * clear));
    }
    if (SH.pad > 2.5) {
      // Raw particle dots colored by world Y: blue(<0), green(0..0.7), yellow(0.7..1.4), red(>1.4)
      let y01 = sat((W.y + 0.4) / 2.2);
      var c = vec3<f32>(0.1, 0.35, 1.0);
      if (W.y >= 1.4) { c = vec3<f32>(1.0, 0.12, 0.08); }
      else if (W.y >= 0.7) { c = vec3<f32>(1.0, 0.85, 0.1); }
      else if (W.y >= 0.0) { c = vec3<f32>(0.1, 0.92, 0.32); }
      return vec4<f32>(c * (0.65 + 0.35 * y01), 0.95);
    }
    // Depth/height/thickness view: R = nearness (1 at 0m, 0 at 50m), G = W.y / 2.5, B = thick / 3.0
    let nearR = sat(1.0 - zC / 50.0);
    let hG = sat((W.y + 0.5) / 3.0);
    let tB = sat(thickDbg / 3.0);
    let band = select(0.0, 0.45, abs(fract(W.y) - 0.5) > 0.46);
    return vec4<f32>(vec3<f32>(nearR, hG, tB) + vec3<f32>(band), 0.92);
  }

  // Wider depth taps so particle bumps average into one fluid surface.
  let stepPx = 2.6;
  let dNdcX = (2.0 * stepPx) / max(dimF.x, 1.0);
  let dNdcY = (2.0 * stepPx) / max(dimF.y, 1.0);
  let zR = fluidSampleZ(fc + vec2<f32>(stepPx, 0.0), dim);
  let zL = fluidSampleZ(fc - vec2<f32>(stepPx, 0.0), dim);
  let zD = fluidSampleZ(fc + vec2<f32>(0.0, stepPx), dim);
  let zU = fluidSampleZ(fc - vec2<f32>(0.0, stepPx), dim);

  let maxD = 0.28 + zC * 0.016;
  let okR = zR > 0.01 && abs(zR - zC) < maxD;
  let okL = zL > 0.01 && abs(zL - zC) < maxD;
  let okD = zD > 0.01 && abs(zD - zC) < maxD;
  let okU = zU > 0.01 && abs(zU - zC) < maxD;

  var dPdx = F.right * 0.1;
  if (okR && okL) {
    let pR = fluidWorldAt(ndc + vec2<f32>(dNdcX, 0.0), zR);
    let pL = fluidWorldAt(ndc - vec2<f32>(dNdcX, 0.0), zL);
    let dR = pR - W;
    let dL = W - pL;
    dPdx = select(dL, dR, abs(zR - zC) < abs(zL - zC));
    if (abs(zR - zC) < maxD * 0.45 && abs(zL - zC) < maxD * 0.45) {
      dPdx = (pR - pL) * 0.5;
    }
  } else if (okR) {
    dPdx = fluidWorldAt(ndc + vec2<f32>(dNdcX, 0.0), zR) - W;
  } else if (okL) {
    dPdx = W - fluidWorldAt(ndc - vec2<f32>(dNdcX, 0.0), zL);
  }

  var dPdy = -F.upv * 0.1;
  if (okD && okU) {
    let pD = fluidWorldAt(ndc - vec2<f32>(0.0, dNdcY), zD);
    let pU = fluidWorldAt(ndc + vec2<f32>(0.0, dNdcY), zU);
    let dD = pD - W;
    let dU = W - pU;
    dPdy = select(dU, dD, abs(zD - zC) < abs(zU - zC));
    if (abs(zD - zC) < maxD * 0.45 && abs(zU - zC) < maxD * 0.45) {
      dPdy = (pD - pU) * 0.5;
    }
  } else if (okD) {
    dPdy = fluidWorldAt(ndc - vec2<f32>(0.0, dNdcY), zD) - W;
  } else if (okU) {
    dPdy = W - fluidWorldAt(ndc + vec2<f32>(0.0, dNdcY), zU);
  }

  let V = normalize(F.camPos - W);
  let distS = length(F.camPos - W);
  var N = cross(dPdy, dPdx);
  let nLen = length(N);
  if (nLen > 1e-6) {
    N /= nLen;
  } else {
    N = vec3<f32>(0.0, 1.0, 0.0);
  }
  if (dot(N, V) < 0.0) { N = -N; }

  // Read volume thickness and particle foam/speed attributes (normalize by thick, not weight)
  let attr = fluidSample4(fluidAttrTex, fc, dim);
  let thickV = fluidSample4(fluidThickTex, fc, dim);
  // Fill pinholes between kernels so the sheet does not break into beads.
  let thickN = (
    fluidSample4(fluidThickTex, fc + vec2<f32>(2.0, 0.0), dim).x
    + fluidSample4(fluidThickTex, fc - vec2<f32>(2.0, 0.0), dim).x
    + fluidSample4(fluidThickTex, fc + vec2<f32>(0.0, 2.0), dim).x
    + fluidSample4(fluidThickTex, fc - vec2<f32>(0.0, 2.0), dim).x
  ) * 0.25;
  let thick = max(thickV.x, thickN * 0.82);
  let invThick = 1.0 / max(thick, 1e-4);
  let volFoam = clamp(thickV.y * invThick, 0.0, 1.0);
  let edgeFade = clamp(min(attr.z, thickV.z * invThick), 0.0, 1.0);
  let partFoam = clamp(mix(attr.x, volFoam, 0.45), 0.0, 1.0);
  let spd = attr.y;

  // Fine animated capillary + surf-face micro-normal
  let cap = capillary(W.xz, distS);
  let surfN2 = vec2<f32>(
    n2(W.xz * 2.8 + vec2<f32>(F.time * 0.7, 1.3)) - 0.5,
    n2(W.xz * 2.8 + vec2<f32>(4.1, -F.time * 0.6)) - 0.5
  ) * 0.14;
  let detailK = smoothstep(55.0, 6.0, distS) * (1.0 - sat(partFoam) * 0.5);
  N = normalize(N + vec3<f32>(cap.x * 0.16 + surfN2.x * 0.55, 0.0, cap.y * 0.16 + surfN2.y * 0.55) * detailK);
  // Ease leftover particle curvature toward a continuous sheet normal.
  N = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), 0.16 * sat(N.y)));

  let ndv = max(dot(N, V), 0.02);
  let field = sampleField(W.xz);
  let bedY = field.x;
  let aboveBed = max(W.y - bedY, 0.0);

  // Aerated whitewater stays on the crest, the plunging lip, and the particles
  // that still hold bubbles. A thin sheet over sand is clear water, not foam.
  let steepFace = smoothstep(0.26, 0.76, 1.0 - abs(N.y));
  let lipHeight = smoothstep(0.24, 0.62, W.y);
  let crestFoam = smoothstep(0.42, 0.78, W.y) * smoothstep(0.18, 0.55, 1.0 - abs(N.y));
  let lip = smoothstep(0.09, 0.012, aboveBed) * smoothstep(0.0, 0.04, aboveBed) * smoothstep(-0.02, 0.18, bedY);
  let rawFoam = sat(partFoam * 0.95 + steepFace * lipHeight * 0.48 + crestFoam * 0.52 + lip * sat(partFoam * 0.65 + spd * 0.45) * 0.55);
  let foot = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.004);
  let lacy = foamCover(W.xz + vec2<f32>(W.y * 0.35, -W.y * 0.25), rawFoam, foot);
  let foam = sat(mix(lacy, rawFoam, smoothstep(0.50, 0.88, rawFoam) * 0.58));

  // Same column as the FFT sheet. optPath stays the fluid thickness, not the height above the bed.
  let lit = sunShadow(W);
  let sunLit = lit * cloudShade(W.xz, W.y);
  let wb = waterBody(sunLit);
  let overSea = smoothstep(-0.02, -0.35, bedY);
  // Dense fine kernels accumulate less thickness per splat — lean on path length so the sheet
  // still reads as absorbing water rather than clear glass beads.
  let optPath = max(thick * 0.92, aboveBed * 0.62 * overSea);
  // Thin swash on dry/intertidal sand → wet dielectric film, not clear glass beads.
  // Phase A: trigger earlier / wider so the tip dies into damp sand before glass-bead silhouette.
  let thinSwash = smoothstep(0.58, 0.05, thick) * smoothstep(-0.12, 0.18, bedY) * smoothstep(0.68, 0.05, aboveBed);
  var base = wb.deep;
  if (dep < SKY_DEPTH) {
    let bend = N.xz * clamp(optPath, 0.02, 1.6) * 6.5 * F.mat.z;
    var look = clamp(in.clip.xy + bend, vec2<f32>(1.0), F.res - vec2<f32>(1.0));
    var rd = textureLoad(sceneDepth, vec2<i32>(look), 0);
    if (rd < zNdc - 0.0002) { look = in.clip.xy; rd = dep; }
    var sceneCol = textureLoad(sceneTex, vec2<i32>(look), 0).rgb;
    // Live 3D wave-refracted shallow caustics + grounded foam shadow under the crashing fluid
    let bedW = worldAt(look, rd);
    let foamShadow = 1.0 - foam * smoothstep(0.05, 0.42, optPath) * 0.34;
    sceneCol *= foamShadow;
    if (sunLit > 0.02 && F.sunDir.y > 0.03 && bedW.y > -3.0 && optPath > 0.025) {
      let lensPos = vec3<f32>(bedW.x + N.x * optPath * 0.55, -max(optPath, 0.08), bedW.z + N.z * optPath * 0.55);
      let waveCaus = caustic(lensPos, foot);
      let lensFocus = 1.0 + sat(length(N.xz) * 1.45) * 0.72;
      let shallowK = smoothstep(0.025, 0.16, optPath) * exp(-optPath * 0.42) * smoothstep(-3.0, -0.25, bedW.y);
      let clearK = (1.0 - foam * 0.88) * sunLit * shallowK;
      sceneCol += sceneCol * waveCaus * F.sunCol * (0.95 * lensFocus * clearK);
    }
    let onSandK = smoothstep(-0.06, 0.16, bedY);
    base = waterColumn(sceneCol, max(optPath, 0.02), sunLit, onSandK, wb);
    if (thinSwash > 0.08) {
      // Pore-dark wet sand under a film; keep a thin absorbing path so crash body stays volume.
      let wetAlb = sceneCol * vec3<f32>(0.72, 0.70, 0.66);
      let filmPath = max(optPath, aboveBed * 0.85 + 0.04);
      let wetCol = waterColumn(wetAlb, filmPath, sunLit, 1.0, wb);
      base = mix(base, wetCol, thinSwash * 0.82);
    }
  } else {
    base = waterColumn(wb.deep * 0.15, max(optPath, 1.2), sunLit, 0.0, wb);
  }

  // Crest glow on thin elevated curling faces over water (backlit emerald-turquoise SSS)
  let thinWall = smoothstep(2.6, 0.42, thick) * smoothstep(0.18, 0.48, thick);
  let elevated = smoothstep(0.14, 0.70, W.y) * smoothstep(0.20, 0.62, aboveBed) * overSea;
  let sssAmt = (thinWall * 0.82 + steepFace * 0.68) * elevated * (1.0 - foam * 0.72);
  base += crestGlow(V, sssAmt, sunLit);

  // Schlick Fresnel + sky / planar / SSR (wet-sand F0 on thin swash).
  let reflK = sat(F.mat.y);
  let rough = clamp(0.018 + sat(F.mat.x) * 0.045 + foam * 0.18 + spd * 0.025, 0.016, 0.28);
  let fres = waterFresnel(ndv, rough);
  // WPR-07: same thin-sand Fresnel ease as the FFT sheet (P0-C) so FLIP/terrain meet.
  let sandSheetF = smoothstep(-0.06, 0.16, bedY) * smoothstep(0.62, 0.1, thick);
  let thinSand = smoothstep(0.32, 0.05, aboveBed) * smoothstep(-0.1, 0.08, bedY);
  let fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.32, max(thinSand, thinSwash) * 0.85);
  // Thin swash tip: kill glass-bead Fresnel harder so FLIP meets wet sand, not chrome.
  let fresUse = fresShore * mix(1.0, 0.55, sandSheetF) * mix(1.0, 0.11, thinSwash) * mix(0.72, 1.0, smoothstep(0.08, 0.28, thick));
  var Rdir = reflect(-V, N);
  Rdir.y = abs(Rdir.y) * 0.35 + max(Rdir.y, 0.0) * 0.65;
  Rdir = normalize(Rdir);
  let reflCol = reflectStack(W, Rdir, rough, foam) * reflK * mix(1.0, 0.7, sandSheetF);

  // Billowing 3D bubble micro-relief on aerated crashing whitewater
  let fRel = vec2<f32>(
    n2(W.xz * 4.2 + vec2<f32>(F.time * 0.55, W.y * 1.4)) - 0.5,
    n2(W.xz * 4.2 + vec2<f32>(7.3 - W.y * 1.2, -F.time * 0.48)) - 0.5
  ) * 0.42 * smoothstep(0.15, 0.75, foam) * smoothstep(45.0, 5.0, distS);
  let foamN = normalize(N + vec3<f32>(fRel.x, 0.0, fRel.y));
  let foamCol = foamShade(foamN, foam, sunLit, wb.hemi);

  var col = mix(base, reflCol, fresUse * (1.0 - foam * 0.55));
  let onSand = smoothstep(-0.05, 0.16, bedY);
  let laceCover = mix(foam * 0.92, foam * smoothstep(0.08, 0.72, foam), onSand);
  col = foamOptical(col, foamCol, laceCover, max(optPath, 0.12 + onSand * 0.1), sunLit);

  // WPR-07 / Cox–Munk: same glitter PDF as the FFT sheet (wind-anisotropic Beckmann).
  let glRough = clamp(rough * 0.85 + spd * 0.02, 0.016, 0.12);
  col += coxMunkGlint(N, V, glRough * glRough, fresUse * reflK) * (1.0 - foam * 0.88) * sunLit;
  col += boltOnSurf(W, N, 0.22);

  col = airMix(col, -V, distS);
  // Kill sparse loner beads; keep the crashing sheet opaque where kernels overlap.
  // Open-water floor rejects isolated particle spheres; sand tip still feathers to wet film.
  let onDrySand = smoothstep(-0.08, 0.14, bedY);
  let edgeOrg = (n2(W.xz * 2.1 + vec2<f32>(F.time * 0.14, -F.time * 0.10)) - 0.5) * 0.11 * onDrySand;
  let thickFloor = mix(0.062, 0.20, onDrySand);
  let thickCeil = mix(0.20, 0.44, onDrySand);
  let thickSoft = thick + edgeOrg + foam * 0.10 * (1.0 - onDrySand * 0.55);
  let sheetAlpha = smoothstep(thickFloor, thickCeil, thickSoft);
  let sandFade = smoothstep(0.40, 0.05, bedY);
  let underFade = 1.0 - smoothstep(0.48, 0.85, F.under);
  // Crash body stays nearly opaque once thickness builds — #114 feel, not glass beads.
  let bodyAlpha = mix(0.90, 1.0, smoothstep(thickFloor, thickCeil + 0.22, thick));
  let alpha = sat(sheetAlpha * bodyAlpha * edgeFade * clear * mix(1.0, sandFade, onDrySand) * underFade);
  if (alpha < 0.015) { discard; }
  return vec4<f32>(airOver(col, in.clip.xy), alpha);
}

`;
}
