// The sky's own machinery. Four things are kept on the GPU and everything that looks at the
// sky, or stands under it, reads them:
//   a block of tiling noise, made once, that every cloud is carved from;
//   a weather map: for each place, how much cloud its air holds and how deep that cloud grows;
//   a shadow map: how much sunlight is left under the cloud, for the ground, the sea and the air;
//   the panorama: air and cloud as seen from where the camera stands, baked a strip a frame.
// The WGSL for the last three is with the other shaders; this is the noise and the scheduling.

const SKY_NOISE_N = 96;
// Tiling Perlin and Worley noise. Each channel is stretched to fill 0..1 with its middle at a half,
// so a threshold on it means a share of the sky. r: billows, Perlin lifted by Worley. g, b: cells
// at two finer scales. a: smooth, for the slow fields and for bending the others.
const SKY_NOISE_WGSL = `
@group(0) @binding(0) var dst: texture_storage_3d<rgba8unorm, write>;
const N: f32 = ${SKY_NOISE_N}.0;
fn h3(p: vec3<u32>) -> vec3<f32> {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3<u32>(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3<f32>(v) * (1.0 / 4294967296.0);
}
fn cellPt(c: vec3<i32>, f: i32, seed: u32) -> vec3<f32> {
  let m = vec3<u32>((c % f + f) % f);
  return h3(m + vec3<u32>(seed * 131u + 7u, seed * 17u + 3u, seed * 61u + 11u));
}
fn worley(p: vec3<f32>, f: i32, seed: u32) -> f32 {
  let q = p * f32(f);
  let i = vec3<i32>(floor(q));
  let fr = fract(q);
  var d = 1.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let o = vec3<i32>(x, y, z);
        let r = vec3<f32>(o) + cellPt(i + o, f, seed) - fr;
        d = min(d, dot(r, r));
      }
    }
  }
  return 1.0 - min(sqrt(d), 1.0);
}
fn perlin(p: vec3<f32>, f: i32, seed: u32) -> f32 {
  let q = p * f32(f);
  let i = vec3<i32>(floor(q));
  let fr = fract(q);
  let u = fr * fr * fr * (fr * (fr * 6.0 - 15.0) + 10.0);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3<i32>(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    let g = normalize(cellPt(i + o, f, seed) * 2.0 - 1.0 + vec3<f32>(1e-4));
    v[k] = dot(g, fr - vec3<f32>(o));
  }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z);
}
fn fit(x: f32, mid: f32, half: f32) -> f32 { return clamp(0.5 + (x - mid) / (2.0 * half), 0.0, 1.0); }
@compute @workgroup_size(4, 4, 4) fn noise(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = (vec3<f32>(id) + 0.5) / N;
  let pf = perlin(p, 4, 1u) + 0.5 * perlin(p, 8, 2u) + 0.25 * perlin(p, 16, 3u);
  let wf = worley(p, 4, 4u) * 0.625 + worley(p, 8, 5u) * 0.25 + worley(p, 16, 6u) * 0.125;
  let pw = wf + clamp(0.5 + pf * 0.9, 0.0, 1.0) * (1.0 - wf);
  let g = worley(p, 8, 7u) * 0.65 + worley(p, 16, 8u) * 0.35;
  let b = worley(p, 16, 9u) * 0.65 + worley(p, 32, 10u) * 0.35;
  let a = perlin(p, 2, 11u) + 0.5 * perlin(p, 4, 12u) + 0.25 * perlin(p, 8, 13u);
  textureStore(dst, vec3<i32>(id), vec4<f32>(fit(pw, NORM_R), fit(g, NORM_G), fit(b, NORM_B), fit(a, NORM_A)));
}`;
// Measured middle and half-range of each raw channel (2nd to 98th percentile).
const SKY_NOISE_NORM = { NORM_R: '0.704, 0.245', NORM_G: '0.484, 0.253', NORM_B: '0.483, 0.259', NORM_A: '0.0, 0.5' };

// Hillaire LUTs. Transmittance keeps the same chapScale Rayleigh fit as sunDepth.
const SKY_LUT_WGSL = `
struct LutU {
  sunX: f32,
  sunY: f32,
  sunZ: f32,
  camH: f32,
  slice: f32,
  pad0: f32,
  pad1: f32,
  pad2: f32,
}
@group(0) @binding(0) var<uniform> L: LutU;
@group(0) @binding(1) var transOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var transTex: texture_2d<f32>;
@group(0) @binding(3) var lutSamp: sampler;
@group(0) @binding(4) var multiOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var multiTex: texture_2d<f32>;
@group(0) @binding(6) var skyOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var aerialOut: texture_storage_2d_array<rgba16float, write>;

const RE: f32 = 6360.0;
const BR = vec3<f32>(5.8e-3, 13.5e-3, 33.1e-3);
const BO = vec3<f32>(1.3e-3, 3.8e-3, 0.2e-3);
fn mieB() -> f32 { return 16.2e-3; }
fn chap(X: f32, h: f32, c: f32) -> f32 {
  let q = sqrt(X + h);
  if (c >= 0.0) { return q / (q * c + 1.0) * exp(-h); }
  let x0 = sqrt(1.0 - c * c) * (X + h);
  return 2.0 * sqrt(x0) * exp(min(X - x0, 60.0)) - q / (1.0 - q * c) * exp(-h);
}
fn chapScale(c: f32) -> f32 {
  let u = clamp(1.0 - c, 0.0, 1.0);
  let s = 1.0 + u * u * (0.16 + 0.13 * u);
  let w = smoothstep(-0.015, 0.02, c);
  return mix(1.0, s, w);
}
fn sunDepth(h: f32, c: f32) -> vec3<f32> {
  return (BR + BO) * (8.0 * chap(795.0, h / 8.0, c) * chapScale(c)) + vec3<f32>(mieB() * 1.2 * chap(5300.0, h / 1.2, c));
}
fn airHit(p: vec3<f32>, d: vec3<f32>) -> f32 {
  let b = dot(p, d);
  return -b + sqrt(max(b * b - dot(p, p) + 6420.0 * 6420.0, 0.0));
}
fn transUV(h: f32, c: f32) -> vec2<f32> {
  return vec2<f32>(clamp(c * 0.5 + 0.5, 0.0, 1.0), clamp(h / 100.0, 0.0, 1.0));
}
fn ozone(h: f32) -> f32 { return max(0.0, 1.0 - abs(h - 25.0) / 15.0); }
fn hitsGround(h: f32, c: f32) -> bool {
  let oy = RE + h;
  let b = oy * c;
  let disc = b * b - oy * oy + RE * RE;
  if (disc < 0.0) { return false; }
  return (-b - sqrt(disc)) > 0.001;
}
// Marched optical depth. chapScale stays on the fallback Chapman column.
fn marchOD(h: f32, c: f32) -> vec3<f32> {
  if (hitsGround(h, c)) { return vec3<f32>(80.0); }
  let horiz = sqrt(max(1.0 - c * c, 0.0));
  let o = vec3<f32>(0.0, RE + h, 0.0);
  let dir = vec3<f32>(horiz, c, 0.0);
  let span = airHit(o, dir);
  var od = vec3<f32>(0.0);
  for (var i = 0; i < 32; i++) {
    let t = span * (f32(i) + 0.5) / 32.0;
    let p = o + dir * t;
    let hh = max(length(p) - RE, 0.0);
    let ds = span / 32.0;
    od += (BR * exp(-hh / 8.0) + BO * ozone(hh) + vec3<f32>(mieB() * 1.2 * exp(-hh / 1.2))) * ds;
  }
  return od;
}
fn sunTrans(h: f32, c: f32) -> vec3<f32> {
  return textureSampleLevel(transTex, lutSamp, transUV(h, c), 0.0).rgb;
}
fn phaseR(mu: f32) -> f32 { return 0.0597 * (1.0 + mu * mu); }
fn phaseM(mu: f32) -> f32 {
  let g = 0.8;
  return 0.1194 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
}

@compute @workgroup_size(8, 8)
fn bakeTrans(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= 256u || id.y >= 64u) { return; }
  let keepU = L.pad0 * 0.0;
  let c = (f32(id.x) + 0.5) / 256.0 * 2.0 - 1.0 + keepU;
  let h = (f32(id.y) + 0.5) / 64.0 * 100.0;
  let tr = exp(-min(marchOD(h, c), vec3<f32>(60.0)));
  textureStore(transOut, vec2<i32>(i32(id.x), i32(id.y)), vec4<f32>(tr, 1.0));
}

@compute @workgroup_size(8, 8)
fn bakeMulti(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= 32u || id.y >= 32u) { return; }
  let c = (f32(id.x) + 0.5) / 32.0 * 2.0 - 1.0 + L.pad0 * 0.0;
  let h = (f32(id.y) + 0.5) / 32.0 * 100.0;
  let sun = vec3<f32>(sqrt(max(1.0 - c * c, 0.0)), c, 0.0);
  var second = vec3<f32>(0.0);
  var feed = vec3<f32>(0.0);
  // Hillaire multi-scatter: isotropic second bounce, then the infinite series.
  for (var iy = 0; iy < 6; iy++) {
    for (var ix = 0; ix < 6; ix++) {
      let u = (f32(ix) + 0.5) / 6.0;
      let v = (f32(iy) + 0.5) / 6.0;
      let z = 1.0 - 2.0 * u;
      let rxy = sqrt(max(1.0 - z * z, 0.0));
      let phi = v * 6.2831853;
      let dir = vec3<f32>(rxy * cos(phi), z, rxy * sin(phi));
      let o = vec3<f32>(0.0, RE + h, 0.0);
      var span = airHit(o, dir);
      if (hitsGround(h, dir.y)) {
        let oy = RE + h;
        let b = oy * dir.y;
        span = max(-b - sqrt(max(b * b - oy * oy + RE * RE, 0.0)), 0.0);
      }
      var thr = vec3<f32>(1.0);
      var gathered = vec3<f32>(0.0);
      for (var s = 0; s < 8; s++) {
        let t = span * (f32(s) + 0.5) / 8.0;
        let p = o + dir * t;
        let r = length(p);
        let hh = max(r - RE, 0.0);
        let ds = span / 8.0;
        let dnR = exp(-hh / 8.0) * ds;
        let dnM = exp(-hh / 1.2) * ds;
        let ts = sunTrans(hh, dot(p, sun) / r);
        let scatter = BR * dnR + vec3<f32>(mieB() * dnM);
        gathered += thr * ts * scatter * 0.0796;
        feed += thr * scatter * 0.0796;
        let ext = (BR + BO) * dnR + vec3<f32>(mieB() * dnM);
        thr *= exp(-min(ext, vec3<f32>(20.0)));
      }
      second += gathered;
    }
  }
  second /= 36.0;
  feed /= 36.0;
  let ms = second / max(vec3<f32>(1.0) - feed, vec3<f32>(0.05));
  textureStore(multiOut, vec2<i32>(i32(id.x), i32(id.y)), vec4<f32>(ms, 1.0));
}

fn skyRadiance(rd: vec3<f32>, h0: f32) -> vec4<f32> {
  let sun = normalize(vec3<f32>(L.sunX, L.sunY, L.sunZ));
  let d = normalize(rd);
  let o = vec3<f32>(0.0, RE + h0, 0.0);
  let tmax = airHit(o, d);
  let mu = dot(d, sun);
  var od = vec2<f32>(0.0);
  var sum = vec3<f32>(0.0);
  var thr = vec3<f32>(1.0);
  for (var i = 0; i < 16; i++) {
    let f0 = pow(f32(i) / 16.0, 2.0);
    let f1 = pow(f32(i + 1) / 16.0, 2.0);
    let p = o + d * tmax * (f0 + f1) * 0.5;
    let r = length(p);
    let h = max(r - RE, 0.0);
    let dn = vec2<f32>(exp(-h / 8.0), exp(-h / 1.2)) * tmax * (f1 - f0);
    od += dn;
    let c = dot(p, sun) / r;
    let ts = sunTrans(h, c);
    let ms = textureSampleLevel(multiTex, lutSamp, vec2<f32>(c * 0.5 + 0.5, clamp(h / 100.0, 0.0, 1.0)), 0.0).rgb;
    let scatter = BR * dn.x * phaseR(mu) + vec3<f32>(mieB() * dn.y * phaseM(mu));
    sum += thr * ts * scatter;
    sum += thr * ms * (BR * dn.x + vec3<f32>(mieB() * dn.y)) * 0.0796;
    let view = (BR + BO) * dn.x + mieB() * dn.y;
    thr *= exp(-min(view, vec3<f32>(20.0)));
  }
  let trans = exp(-min((BR + BO) * od.x + mieB() * od.y, vec3<f32>(20.0)));
  let tMean = max((trans.x + trans.y + trans.z) * 0.333, 0.02);
  // Solar scale puts the phased march in the same numeric band as the previous sky sample.
  return vec4<f32>(sum * 72.0, tMean);
}

@compute @workgroup_size(8, 8)
fn bakeSkyView(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= 192u || id.y >= 108u) { return; }
  let u = (f32(id.x) + 0.5) / 192.0;
  let v = (f32(id.y) + 0.5) / 108.0;
  let az = (u - 0.5) * 6.2831853;
  let el = v * v * (1.5708 + 0.05) - 0.05;
  let rd = vec3<f32>(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  textureStore(skyOut, vec2<i32>(i32(id.x), i32(id.y)), skyRadiance(rd, L.camH));
}

@compute @workgroup_size(8, 8)
fn bakeAerial(@builtin(global_invocation_id) id: vec3<u32>) {
  let dim = textureDimensions(aerialOut);
  if (id.x >= dim.x || id.y >= dim.y || id.z >= 4u) { return; }
  let u = (f32(id.x) + 0.5) / f32(dim.x);
  let v = (f32(id.y) + 0.5) / f32(dim.y);
  let az = (u - 0.5) * 6.2831853;
  let el = v * v * (1.5708 + 0.05) - 0.05;
  let rd = vec3<f32>(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  // Slice z is z*6 km, matching airMix's dist/6000 m sample.
  let dist = f32(id.z) * 6.0;
  let sun = normalize(vec3<f32>(L.sunX, L.sunY, L.sunZ));
  let d = normalize(rd);
  let o = vec3<f32>(0.0, RE + L.camH, 0.0);
  let span = min(dist, airHit(o, d));
  let mu = dot(d, sun);
  var sum = vec3<f32>(0.0);
  var thr = vec3<f32>(1.0);
  for (var i = 0; i < 8; i++) {
    let t = span * (f32(i) + 0.5) / 8.0;
    let p = o + d * t;
    let r = length(p);
    let h = max(r - RE, 0.0);
    let ds = span / 8.0;
    let dnR = exp(-h / 8.0) * ds;
    let dnM = exp(-h / 1.2) * ds;
    let ts = sunTrans(h, dot(p, sun) / r);
    let ms = textureSampleLevel(multiTex, lutSamp, vec2<f32>(dot(p, sun) / r * 0.5 + 0.5, clamp(h / 100.0, 0.0, 1.0)), 0.0).rgb;
    sum += thr * ts * (BR * dnR * phaseR(mu) + vec3<f32>(mieB() * dnM * phaseM(mu)));
    sum += thr * ms * (BR * dnR + vec3<f32>(mieB() * dnM)) * 0.0796;
    thr *= exp(-min((BR + BO) * dnR + vec3<f32>(mieB() * dnM), vec3<f32>(20.0)));
  }
  let tMean = max((thr.x + thr.y + thr.z) * 0.333, 0.02);
  textureStore(aerialOut, vec2<i32>(i32(id.x), i32(id.y)), i32(id.z), vec4<f32>(sum * 72.0, tMean));
}
`;

