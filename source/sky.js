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

function createSky(device, o) {
  const N = SKY_NOISE_N, W = o.dim[0], H = o.dim[1], NS = o.dim[2], CSN = o.dim[3], WXN = 512;
  const T = GPUTextureUsage;
  const noise = device.createTexture({ size: [N, N, N], dimension: '3d', format: 'rgba8unorm', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING | T.COPY_SRC });
  {
    const code = SKY_NOISE_WGSL.replace(/NORM_[RGBA]/g, (k) => (o.norm || SKY_NOISE_NORM)[k]);
    const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: code }), entryPoint: 'noise' } });
    const enc = device.createCommandEncoder(), cp = enc.beginComputePass();
    cp.setPipeline(pipe);
    cp.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: noise.createView() }] }));
    cp.dispatchWorkgroups(N / 4, N / 4, N / 4);
    cp.end();
    device.queue.submit([enc.finish()]);
  }
  // Two panoramas, as two layers of one texture. Each strip of sky is baked into one and then
  // the other, and what is shown leans on whichever is further from being replaced. A small
  // mip of the first layer holds the sky gathered coarsely, for lighting things by it.
  const pano = device.createTexture({ size: [W, H, 2], mipLevelCount: 5, format: o.format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC | T.COPY_DST });
  const layer = (i, mip) => pano.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1, baseMipLevel: mip, mipLevelCount: 1 });
  const wx = targetOf(device, WXN, WXN, o.format).createView(), shade = targetOf(device, CSN, CSN, o.format).createView();
  const samp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  const lutSamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const transTex = device.createTexture({ size: [256, 64], format: 'rgba16float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
  const multiTex = device.createTexture({ size: [32, 32], format: 'rgba16float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
  const skyViewTex = device.createTexture({ size: [192, 108], format: 'rgba16float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING });
  let aerialTex = null;
  const transView = transTex.createView();
  const multiView = multiTex.createView();
  const skyViewView = skyViewTex.createView();
  const lutU = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const lutF = new Float32Array(8);
  const lutMod = device.createShaderModule({ code: SKY_LUT_WGSL });
  const lutPipe = (entry) => device.createComputePipeline({ layout: 'auto', compute: { module: lutMod, entryPoint: entry } });
  const transPipe = lutPipe('bakeTrans');
  const multiPipe = lutPipe('bakeMulti');
  const skyViewPipe = lutPipe('bakeSkyView');
  const aerialPipe = lutPipe('bakeAerial');
  const transBG = device.createBindGroup({ layout: transPipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: lutU } }, { binding: 1, resource: transTex.createView() }
  ] });
  const multiBG = device.createBindGroup({ layout: multiPipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: lutU } }, { binding: 2, resource: transView }, { binding: 3, resource: lutSamp }, { binding: 4, resource: multiTex.createView() }
  ] });
  const skyViewBG = device.createBindGroup({ layout: skyViewPipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: lutU } }, { binding: 2, resource: transView }, { binding: 3, resource: lutSamp },
    { binding: 5, resource: multiView }, { binding: 6, resource: skyViewTex.createView() }
  ] });
  let aerialBG = null;
  const bakeLuts = (sunX, sunY, sunZ, camY) => {
    lutF[0] = sunX; lutF[1] = sunY; lutF[2] = sunZ; lutF[3] = Math.max(camY, 2) * 0.001;
    device.queue.writeBuffer(lutU, 0, lutF);
    const enc = device.createCommandEncoder();
    const run = (pipe, bg, x, y, z) => {
      const cp = enc.beginComputePass();
      cp.setPipeline(pipe); cp.setBindGroup(0, bg); cp.dispatchWorkgroups(x, y, z || 1);
      cp.end();
    };
    run(transPipe, transBG, 32, 8);
    run(multiPipe, multiBG, 4, 4);
    run(skyViewPipe, skyViewBG, 24, 14);
    if (aerialBG) run(aerialPipe, aerialBG, 16, 16, 4);
    device.queue.submit([enc.finish()]);
  };
  bakeLuts(0.25, 0.72, 0.35, 8);
  let lutSun = [0.25, 0.72, 0.35, 8];
  const nv = noise.createView();
  const L = o.layouts;
  const groups = [groupOf(device, L[0], [nv, samp], 8), groupOf(device, L[1], [nv, samp, wx], 8),
    groupOf(device, L[2], [nv, samp, wx, shade, null, null, null, null, null, transView, multiView, skyViewView], 8),
    groupOf(device, L[3], [null, samp, null, null, pano.createView({ dimension: '2d-array', mipLevelCount: 1 })], 8)];
  // The gathered sky again, as a source: only the small mip, so the mip beside it can be drawn into.
  const irrGroup = groupOf(device, L[3], [null, samp, null, null, pano.createView({ dimension: '2d-array', baseMipLevel: 4, mipLevelCount: 1 })], 8);
  const wxPass = passOf(wx), shadePass = passOf(shade), panoPass = [passOf(layer(0, 0)), passOf(layer(1, 0))], dimPass = passOf(layer(0, 4)), irrPass = passOf(layer(0, 3));
  let count = -1, todo = 0, tick = 0;
  return {
    view: pano.createView({ dimension: '2d-array' }), shade: shade, wx: wx, noise: noise, samp: samp, nSamp: samp, pano: pano, trans: transView,
    bindAerial(tex) {
      aerialTex = tex;
      aerialBG = device.createBindGroup({ layout: aerialPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: lutU } }, { binding: 2, resource: transView }, { binding: 3, resource: lutSamp },
        { binding: 5, resource: multiView }, { binding: 7, resource: tex.createView({ dimension: '2d-array', baseArrayLayer: 13, arrayLayerCount: 4, baseMipLevel: 0, mipLevelCount: 1 }) }
      ] });
      bakeLuts(lutSun[0], lutSun[1], lutSun[2], lutSun[3]);
    },
    // Bake everything again, at once: the weather was set, not drifted into.
    reset() { count = -1; },
    // Decide how many strips this frame bakes and tell the shaders where the blend stands.
    // `pace` asks for more when the light, the weather or the camera is moving quickly.
    plan(arr, pace) {
      todo = count < 0 ? NS : Math.max(1, Math.min(NS >> 2, pace | 0));
      arr[232] = (count < 0 ? NS : count + todo) % (NS * 2); arr[233] = NS;
      arr[234] = (Math.max(1, Math.min(NS >> 2, pace)) + 2.5) / NS;
      arr[236] = W; arr[237] = H;
    },
    encode(enc, pipes, ub, sunX, sunY, sunZ, camY) {
      if (!pipes.skyBake || !pipes.weather || !pipes.cloudShadow || !pipes.skyDim) return;
      const sx = sunX == null ? lutSun[0] : sunX, sy = sunY == null ? lutSun[1] : sunY, sz = sunZ == null ? lutSun[2] : sunZ;
      const cy = camY == null ? lutSun[3] : camY;
      if (Math.abs(sx - lutSun[0]) + Math.abs(sy - lutSun[1]) + Math.abs(sz - lutSun[2]) > 0.004 || Math.abs(cy - lutSun[3]) > 40) {
        lutSun = [sx, sy, sz, cy];
        bakeLuts(sx, sy, sz, cy);
      }
      const one = (pass, pipe, group, k) => {
        const p = enc.beginRenderPass(pass);
        p.setPipeline(pipe); p.setBindGroup(0, ub); p.setBindGroup(1, group);
        if (k) p.setBlendConstant([k, k, k, k]);
        p.draw(3); p.end();
      };
      const first = count < 0;
      // The weather and its shadow drift a few centimetres a frame: every fourth frame is enough.
      if (first || (tick++ & 3) === 0) {
        one(wxPass, pipes.weather, groups[0]);
        one(shadePass, pipes.cloudShadow, groups[1]);
      }
      if (first) count = 0;
      const sw = W / NS;
      while (todo > 0) {
        const s = count % NS, run = Math.min(todo, NS - s);
        const p = enc.beginRenderPass(panoPass[(count / NS) | 0]);
        p.setPipeline(pipes.skyBake); p.setBindGroup(0, ub); p.setBindGroup(1, groups[2]);
        p.setScissorRect(s * sw, 0, run * sw, H);
        p.draw(3); p.end();
        count = (count + run) % (NS * 2); todo -= run;
      }
      if (first) enc.copyTextureToTexture({ texture: pano }, { texture: pano, origin: [0, 0, 1] }, [W, H, 1]);
      one(dimPass, pipes.skyDim, groups[3], first ? 1 : 0.15);
      // What the whole sky sheds on a surface facing each way: a corner of the next mip.
      if (pipes.skyIrr) {
        const p = enc.beginRenderPass(irrPass);
        p.setPipeline(pipes.skyIrr); p.setBindGroup(0, ub); p.setBindGroup(1, irrGroup);
        p.setViewport(0, 0, 34, 16, 0, 1); p.setScissorRect(0, 0, 34, 16);
        p.draw(3); p.end();
      }
    }
  };
}

// The sky's shaders: air, weather, cloud, the light under it. Distances here are kilometres.
function skyWGSL() {
  return `
// ---- Sky. The panorama holds the air and the clouds as seen from where the camera stands.
// u is azimuth; v is elevation, with most of its rows near the horizon. Two copies are kept,
// baked alternately a strip at a time, and what is read is a blend of the two.
const SKY_E0: f32 = 0.05;
const RE: f32 = 6360.0;
@group(1) @binding(17) var transLut: texture_2d<f32>;
@group(1) @binding(18) var multiLut: texture_2d<f32>;
@group(1) @binding(19) var skyViewLut: texture_2d<f32>;
// How far from the island the weather map and the cloud-shadow map have half their texels.
const WX_K: f32 = 30.0;
const CS_K: f32 = 5.0;
// Extinction of full cloud per kilometre, the width of one tile of cloud noise, and the cirrus level.
// Kept mild so fair-weather cumulus stays light and fluffy rather than chalky.
const C_SIG: f32 = 36.0;
const C_TILE: f32 = 9.6;
const C_HIGH: f32 = 12.0;
const BR = vec3<f32>(5.8e-3, 13.5e-3, 33.1e-3);
// Ozone takes green out of the long horizontal paths, which keeps the horizon from going teal.
const BO = vec3<f32>(1.3e-3, 3.8e-3, 0.2e-3);
fn mieB() -> f32 { return 23.1e-3 * mix(0.7, 2.4, sat(F.mood.z)); }
fn skyUV(rd: vec3<f32>) -> vec2<f32> {
  let el = asin(clamp(rd.y, -1.0, 1.0));
  let v = sqrt(sat((el + SKY_E0) / (1.5708 + SKY_E0)));
  let e = 0.5 / F.skyD.y;
  return vec2<f32>(atan2(rd.z, rd.x) / 6.2831853 + 0.5, clamp(v, e, 1.0 - e));
}
// A strip counts for most when it is half way between two bakes and for nothing while it is
// being replaced, so no bake is ever seen arriving.
fn skyBlend(t: texture_2d_array<f32>, s: sampler, uv: vec2<f32>) -> vec4<f32> {
  let ns = F.skyS.y;
  let ph = fract((F.skyS.x - fract(uv.x) * ns - 0.5) / (2.0 * ns));
  let w = sat((1.0 - abs(2.0 * ph - 1.0) - F.skyS.z) / (1.0 - 2.0 * F.skyS.z));
  return mix(textureSampleLevel(t, s, uv, 1, 0.0), textureSampleLevel(t, s, uv, 0, 0.0), w);
}

// The air a ray of sunlight has crossed to reach height h, in scale heights of that air.
// X is the earth's radius and h the height, both in scale heights; c is the cosine of the
// sun's zenith angle. The day branch is the usual approximation. It is a few percent short
// overhead and much shorter on a long path: at 8 degrees of sun the blue transmittance was
// 79% high against an 8000-step integral of exp(-h/8 km). chapScale is that ratio, fitted
// for c in [0.04, 1] and faded out just under the horizon so the twilight branch is the
// one this function already had. It scales the Rayleigh column only. Mie was already
// within a few percent, and this Rayleigh fit over-corrects it.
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
// What is left of sunlight at height h. It reddens and fails as the sun goes down, and the
// ground loses it before the cloud tops do.
fn sunT(h: f32, c: f32) -> vec3<f32> { return exp(-min(sunDepth(max(h, 0.0), c), vec3<f32>(60.0))); }
// Same UV as the LUT bake. The bake module is separate, so this shader carries its own copy.
fn transUV(h: f32, c: f32) -> vec2<f32> {
  return vec2<f32>(clamp(c * 0.5 + 0.5, 0.0, 1.0), clamp(h / 100.0, 0.0, 1.0));
}
// Cloud sun colour reads the marched transmittance LUT once the bake has landed.
// Alpha 0 means the bake is not ready, and the Chapman sunT column stays the fallback.
fn sunTLut(h: f32, c: f32) -> vec3<f32> {
  let lut = textureSampleLevel(transLut, nSamp, transUV(max(h, 0.0), c), 0.0);
  return select(sunT(h, c), lut.rgb, lut.a > 0.5);
}
fn airHit(p: vec3<f32>, d: vec3<f32>) -> f32 {
  let b = dot(p, d);
  return -b + sqrt(max(b * b - dot(p, p) + 6420.0 * 6420.0, 0.0));
}
fn sat3(x: vec3<f32>) -> vec3<f32> { return clamp(x, vec3<f32>(0.0), vec3<f32>(1.0)); }
fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
struct Air { c: vec3<f32>, t: vec3<f32> }
// Rayleigh and Mie scattering along a ray from height h0 out through the shell of air:
// the light scattered toward the eye, and how much of what lies beyond comes through.
fn atmosphere(rd: vec3<f32>, h0: f32) -> Air {
  let bM = mieB();
  let d = normalize(vec3<f32>(rd.x, max(rd.y, 0.0), rd.z));
  // Sky-view LUT. Alpha is the view transmittance written by the bake. Zero means the
  // bake has not landed, and the 16-step march below stays the fallback.
  let skyLut = textureSampleLevel(skyViewLut, nSamp, skyUV(d), 0.0);
  let o = vec3<f32>(0.0, RE + h0, 0.0);
  let tmax = airHit(o, d);
  var od = vec2<f32>(0.0);
  var sR = vec3<f32>(0.0);
  var sM = vec3<f32>(0.0);
  var sS = vec3<f32>(0.0);
  for (var i = 0; i < 16; i++) {
    // Steps grow with distance, so the dense air near the ground is resolved.
    let f0 = pow(f32(i) / 16.0, 2.0);
    let f1 = pow(f32(i + 1) / 16.0, 2.0);
    let p = o + d * tmax * (f0 + f1) * 0.5;
    let r = length(p);
    let h = max(r - RE, 0.0);
    let dn = vec2<f32>(exp(-h / 8.0), exp(-h / 1.2)) * tmax * (f1 - f0);
    od += dn * 0.5;
    let view = (BR + BO) * od.x + bM * od.y;
    let sun = sunDepth(h, dot(p, F.sunTrue.xyz) / r);
    let att = exp(-min(view + sun, vec3<f32>(60.0)));
    sR += att * dn.x;
    sM += att * dn.y;
    // Light scattered more than once has come by many paths and lost less on the way. But
    // it began as sunlight, and where the sun's own path is long enough to have taken most
    // of a colour, the paths round it are long too: the dome dims and loses its blue with
    // a low sun, as it is measured to, and does not stay a midday blue over a red one.
    sS += exp(-min(view + sun * 0.4 + max(sun - vec3<f32>(1.0), vec3<f32>(0.0)) * 0.6, vec3<f32>(60.0))) * (BR * dn.x + bM * dn.y);
    od += dn * 0.5;
  }
  let mu = dot(d, F.sunTrue.xyz);
  let pR = 0.0597 * (1.0 + mu * mu);
  let g = 0.8;
  let pM = 0.1194 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  var a: Air;
  // disc is the sun as the light it puts on a matt white surface, so its light scattered once
  // is pi times the sums. The rest of the factor stands for the light that reaches the eye after
  // several scatterings, which this sum leaves out: with it the sky sheds on level ground about
  // a quarter of what the high sun does, as it is measured to. The forward glare round the sun
  // is nearly all first scattering and is not raised by it.
  // Multi-scatter term lifted slightly at low sun so the dome stays softly luminous
  // without bleaching midday blue (sS already carries sun-path reddening).
  // Hillaire 2020 isotropic multi-scatter: Psi_ms grows as single-scatter transmittance falls.
  // Noon stays on the authored mix; a long sun path adds the missing higher-order light.
  let tSun = sunT(h0, max(F.sunTrue.y, 0.0));
  let tMean = (tSun.x + tSun.y + tSun.z) * 0.333;
  let ms = mix(0.02, 0.028, sat(F.day.w)) * (1.0 + 0.45 * (1.0 - sat(tMean)));
  a.c = F.disc.rgb * 5.6 * (sR * BR * pR + sM * bM * pM * 0.44 + sS * ms);
  if (skyLut.a > 0.001) { a.c = skyLut.rgb; }
  // Once the sun leaves the high sky the long path is the horizon, not the dome.
  // Overhead stays blue; the glow sits on the sun; the opposite horizon takes the
  // earth's shadow and the pink arch above it. Above ~24 deg this factor is zero,
  // so the framed afternoon is the same sky.
  let lowEl = smoothstep(0.42, 0.06, F.sunTrue.y);
  if (lowEl > 0.001) {
    let away = 1.0 - pow(sat(mu), 4.0);
    let zen = smoothstep(0.04, 0.58, d.y) * away;
    a.c = mix(a.c, a.c * vec3<f32>(0.88, 0.94, 1.08) + vec3<f32>(0.004, 0.008, 0.022), zen * lowEl * 0.58);
    let toSun = pow(sat(mu), 6.0) * exp(-d.y * 6.5);
    a.c += F.disc.rgb * sunT(h0, max(F.sunTrue.y, 0.0)) * toSun * lowEl * 0.16;
    let belt = smoothstep(0.18, 0.0, F.sunTrue.y) * smoothstep(-0.30, -0.06, F.sunTrue.y);
    if (belt > 0.001) {
      let horiz = normalize(F.sunTrue.xz + vec2<f32>(1e-4, 0.0));
      let opp = sat(-dot(d.xz, horiz));
      let edge = sat(-F.sunTrue.y) * 0.36;
      let arch = exp(-abs(d.y - edge - 0.04) * 18.0) * opp;
      let shade = smoothstep(edge + 0.09, edge - 0.015, d.y) * opp;
      a.c += vec3<f32>(0.14, 0.06, 0.038) * arch * belt;
      a.c *= mix(vec3<f32>(1.0), vec3<f32>(0.72, 0.76, 0.90), shade * belt * 0.82);
    }
  }
  // Light that left the same solar disc, bounced off sea and beach, and came back.
  // It is in the integral's units (F.disc through sunT), so the horizon the eye
  // sees is the horizon the wet sand mirrors. Gone by about four degrees up.
  let hAir = exp(-max(d.y, 0.0) * 22.0);
  let sunHere = F.disc.rgb * sunT(h0, max(F.sunTrue.y, 0.0));
  let groundAlb = vec3<f32>(0.42, 0.40, 0.32);
  a.c += sunHere * groundAlb * hAir * 0.055 * (1.0 - sat(F.mood.y) * 0.5);
  a.t = exp(-((BR + BO) * od.x + bM * od.y));
  if (skyLut.a > 0.001) { a.t = vec3<f32>(skyLut.a); }
  return a;
}
// The mean density of air between two heights, as a share of its density at the sea.
fn layerMean(a: f32, b: f32, H: f32) -> f32 {
  let x = (b - a) / H;
  let e = exp(-a / H);
  if (abs(x) < 1e-3) { return e; }
  return e * (1.0 - exp(-x)) / x;
}
// How much of a thing t away at height hb reaches an eye at height ha.
fn pathKeep(t: f32, ha: f32, hb: f32) -> vec3<f32> {
  return exp(-t * ((BR + BO) * layerMean(ha, hb, 8.0) + vec3<f32>(mieB() * layerMean(ha, hb, 1.2))));
}
// Distance along a ray to the height dh above its start, and the height gained after t,
// over a round earth. b is the ray's climb times Rc, the start's distance from the centre.
fn shellT(b: f32, Rc: f32, dh: f32) -> f32 {
  let cc = dh * (2.0 * Rc + dh);
  let sq = sqrt(b * b + cc);
  return select(-b + sq, cc / (b + sq), b >= 0.0);
}
// Distance to a shell dh above the start, or -1 when that shell is not ahead.
// shellT is the historical form and is kept for the view from under the clouds;
// this one refuses a negative discriminant, which is what a camera inside or
// above the deck would hand it.
fn shellAhead(b: f32, Rc: f32, dh: f32) -> f32 {
  if (abs(dh) < 1e-5) { return 0.0; }
  let cc = dh * (2.0 * Rc + dh);
  let disc = b * b + cc;
  if (disc <= 0.0) { return -1.0; }
  let sq = sqrt(disc);
  let t = select(-b + sq, cc / max(b + sq, 1e-5), b >= 0.0);
  if (t >= 0.0) { return t; }
  return -1.0;
}
fn riseAt(b: f32, Rc: f32, t: f32) -> f32 {
  let x = 2.0 * b * t + t * t;
  return x / (sqrt(Rc * Rc + x) + Rc);
}

// ---- Weather. One map for the whole sky, centred on the island and coarser with distance.
// r: how much of the air here holds cumulus. g: a convective tower, 1 at its core.
// b: the anvil spread from a tower's top. a: the stratocumulus deck.
fn nz(p: vec3<f32>) -> vec4<f32> { return textureSampleLevel(noiseTex, nSamp, p, 0.0); }
fn wxAt(g: vec2<f32>) -> vec4<f32> { return textureSampleLevel(wxMap, nSamp, g / (length(g) + WX_K) * 0.5 + 0.5, 0.0); }
fn mapPlace(ndc: vec2<f32>, k: f32) -> vec2<f32> {
  let q = ndc * vec2<f32>(1.0, -1.0);
  let l = length(q);
  let m = min(l, 0.992);
  return q / max(l, 1e-5) * (k * m / (1.0 - m));
}
@fragment fn fsWeather(in: SkyV) -> @location(0) vec4<f32> {
  let g = mapPlace(in.ndc, WX_K);
  let evo = F.cldB.w;
  let gd = g + F.windOff.xy;
  // Moist and dry provinces a hundred kilometres across, and clusters within them.
  let prov = nz(vec3<f32>(gd / 288.0, evo)).a;
  let cl = nz(vec3<f32>(gd / 72.0 + vec2<f32>(0.37, 0.11), evo * 3.0 + 0.5));
  let cum = F.cldA.x;
  // Moist provinces run a little larger than the dry ones, so a fair day still has
  // scattered cumulus and a cloudy day has fields of it, with holes either way.
  let moist = (prov - 0.4) * 1.05 + (cl.a - 0.46) * 0.7;
  let c = sat(cum * 1.2 + 0.06 + moist * (0.4 + cum));
  let dn = nz(vec3<f32>((g + F.cldC.zw) / 144.0 + vec2<f32>(0.61, 0.23), evo * 2.0 + 0.25)).a;
  let dk = F.cldB.y;
  // A small deck amount is a broken layer. Only a high amount closes the gaps.
  let deck = sat(dk * 1.15 + (dn - 0.42) * (0.35 + dk) - 0.08 * (1.0 - dk));
  // Towers stand on a loose grid of sites. Each grows, spreads an anvil downwind and rains
  // out, on its own clock, and unstable air fills more of the sites.
  // Storm (rain × instability) fattens cores and shelves so the volume march has thick Cb.
  let stormWx = sat(F.wx.x) * sat(F.cldA.y * 0.85);
  let gw = g + F.skyD.zw + (cl.ar - 0.5) * 9.0;
  let cell = floor(gw / 36.0);
  var body = 0.0;
  var anv = 0.0;
  var sink = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let id = cell + vec2<f32>(f32(i), f32(j));
      let m = id - 8.0 * floor(id / 8.0);
      let h = hash22(m * 1.37 + 17.3);
      let k = hash22(m * 2.11 + 5.7);
      let ctr = (id + 0.15 + 0.7 * h) * 36.0;
      let life = fract(k.x + evo * 4.0);
      let grow = smoothstep(0.0, 0.35, life) * smoothstep(1.0, 0.8, life);
      let there = sat((F.cldA.y * mix(1.25, 1.55, stormWx) - 0.22 - k.y * mix(0.65, 0.4, stormWx)) * 4.0);
      // A gap over the island, narrower than the old one, so towers stand offshore.
      // Rain fills it. The thundercloud pass darkens these towers; it does not add more.
      let clear = mix(smoothstep(3.5, 12.0, length(ctr - F.skyD.zw)), 1.0, sat(F.wx.x * 2.0));
      let s = grow * there * clear * (0.62 + 0.38 * h.x);
      let R = mix(5.0, 10.0, h.y) * mix(1.0, 1.45, stormWx);
      let dr = length(gw - ctr) / R;
      body = max(body, s * (1.0 - smoothstep(mix(0.12, 0.06, stormWx), 1.0, dr)) * mix(1.0, 1.18, stormWx));
      // Air sinks round a tower, and the small cloud there dries out.
      sink = max(sink, s * (1.0 - smoothstep(1.0, 3.2, dr)) * mix(1.0, 0.72, stormWx));
      let am = smoothstep(mix(0.7, 0.55, stormWx), 0.86, s) * smoothstep(0.4, 0.75, life);
      let da = length(gw - ctr - vec2<f32>(0.7071) * R * (0.4 + 0.9 * am)) / (R * (0.8 + 1.0 * am) * mix(1.0, 1.35, stormWx));
      anv = max(anv, am * (1.0 - smoothstep(0.35, 1.0, da)) * mix(1.0, 1.25, stormWx));
    }
  }
  return vec4<f32>(c * (1.0 - 0.5 * sink), body, anv, deck);
}
// Whether any cloud can stand in this column at this height. The march takes long strides
// wherever this says no.
fn cloudMay(w: vec4<f32>, y: f32) -> bool {
  let rel = y - F.cldA.z;
  let hT = rel / (F.cldA.w - F.cldA.z);
  let inCol = hT >= 0.0 && hT <= 1.0;
  let hD = (y - F.cldB.z) / F.cldE.z;
  let cir = y > C_HIGH - 0.22 && y < C_HIGH + 0.5;
  if (!inCol && !cir) { return false; }
  return (inCol && w.r > 0.08 && rel < F.skyS.w * (0.55 + 1.15 * w.r))
    || (inCol && w.g > 0.16 && hT < pow(max(w.g - 0.14, 0.0) / 0.45, 1.2))
    || (inCol && w.b > 0.08 && hT > 0.7)
    || (inCol && w.a > 0.08 && hD > 0.0 && hD < 1.0)
    || (cir && F.cldB.x > 0.02);
}
// World-space sample point for density: lean with height, rise of billows, and a slow
  // domain warp so shapes evolve instead of rigidly scrolling with the wind.
fn cloudQ(p: vec3<f32>) -> vec3<f32> {
  let rel = p.y - F.cldA.z;
  var q = vec3<f32>(p.x + F.windOff.x + F.cldE.x * rel, p.y - F.cldE.w, p.z + F.windOff.y + F.cldE.y * rel) / C_TILE;
  let evo = F.cldB.w;
  let warp = nz(vec3<f32>(q.x * 0.31 + 0.17, q.y * 0.22 + evo * 1.7, q.z * 0.31 + 0.41));
  let w2 = nz(vec3<f32>(q.z * 0.55 + 0.7, evo * 2.4 + 0.3, q.x * 0.55 + 0.2));
  q += vec3<f32>((warp.a - 0.5) * 0.42 + (w2.a - 0.5) * 0.18, (warp.r - 0.5) * 0.12, (warp.a - 0.5) * 0.34 + (w2.r - 0.5) * 0.16);
  return q;
}
// Soft density remapping: mild gain keeps fluffy edges without hard noise banding.
fn cloudRemap(n: f32, cov: f32, gain: f32) -> f32 {
  return sat((n - 1.0 + cov) * gain);
}
// Cloud at a place, from the weather there. Each family has its own profile with height,
// and one Perlin–Worley field carves them all. fine adds a soft mid-scale loft for what
// the eye sees; light and shadow use the cloud without it. No high-frequency Worley cut —
// that read as dithered noise banding on the half-res volume pass.
fn cloudDenW(p: vec3<f32>, w: vec4<f32>, fine: f32) -> f32 {
  let rel = p.y - F.cldA.z;
  let hT = rel / max(F.cldA.w - F.cldA.z, 0.05);
  let q = cloudQ(p);
  let n0 = nz(q);
  let n1 = nz(q * 1.55 + vec3<f32>(0.19, 0.07, 0.33));
  // Soft billows: mostly smooth Perlin (n0.a / n0.r blend), light mid octave — cotton fluff.
  let s = n0.r * 0.45 + n0.a * 0.4 + n1.r * 0.15;
  // d: how full the cloud is here, 0 to 1. k: how dense that kind of cloud is when full.
  // cut: how much of the fine scale it takes.
  var d = 0.0;
  var k = 1.0;
  var cut = 1.0;
  // Cumulus: flat base at the condensation level, widest there, narrowing to a rounded crown.
  let h1 = rel / (F.skyS.w * (0.55 + 1.15 * w.r));
  if (w.r > 0.02 && h1 > 0.0 && h1 < 1.0) {
    let base = smoothstep(0.0, 0.08, h1) * smoothstep(1.0, 0.55, h1);
    let width = 1.0 - 0.35 * pow(h1, 1.1);
    // Lateral puff: mild billows so the mass stays soft and cottony.
    let puff = sat(0.7 + (s - 0.5) * 0.35 + (n0.a - 0.5) * 0.12);
    // Mild coverage so fair days keep soft isolated puffs, not a grey sheet.
    let cov = w.r * width * (1.05 + 0.12 * n0.a) * puff;
    d = cloudRemap(s, cov * 1.15, 2.35) * base;
  }
  // Storm mass: cover × rain. Thickens Cb cores and keeps anvil ice denser for volume light.
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  // Cumulonimbus towers: a column that tapers as it climbs, billows pushing the sides.
  if (w.g > 0.14 && hT > 0.0 && hT < 1.0) {
    let m = w.g + (s - 0.5) * mix(0.16, 0.1, stormK) + (n1.a - 0.5) * 0.07;
    let taper = mix(0.26, 0.18, stormK) + mix(0.4, 0.32, stormK) * pow(hT, 0.75);
    let f = sat((m - taper) * mix(4.4, 5.2, stormK)) * smoothstep(0.0, 0.04, hT) * smoothstep(1.0, 0.94, hT);
    if (f > d) { d = f; k = mix(1.28, 1.72, stormK); cut = mix(1.0, 0.55, stormK); }
  }
  // Anvil: thin ice shelf under the tropopause. Storms build a real shelf; fair weather a sheet.
  if (w.b > 0.02 && hT > 0.68 && hT < 1.0) {
    let f = cloudRemap(s * 0.55 + n0.a * 0.45, w.b * mix(0.95, 1.15, stormK) + 0.22, mix(2.1, 2.55, stormK))
      * smoothstep(mix(0.68, 0.62, stormK), 0.8, hT) * smoothstep(1.0, 0.92, hT);
    if (f > d) { d = f; k = mix(0.32, mix(0.68, 0.95, stormK), sat(F.mood.y * F.wx.x)); cut = mix(0.18, 0.1, stormK); }
  }
  // Altocumulus: a broken band well above the trade cumulus, not a second deck.
  let yA = (p.y - 2.7) / 1.45;
  if (yA > 0.0 && yA < 1.0 && hT > 0.0 && hT < 1.0 && w.a > 0.12) {
    let nA = nz(vec3<f32>((p.x + F.cldC.x) / 22.0, p.y / 2.2 + 0.2 + F.cldB.w, (p.z + F.cldC.y) / 22.0));
    let covA = sat(w.r * 0.5 + F.cldB.x * 0.4) * sat(6.0 * yA * (1.0 - yA));
    let fA = cloudRemap(nA.r * 0.7 + nA.a * 0.3, covA * 0.95 + 0.12, 2.4);
    if (fA > d) { d = fA; k = 0.36; cut = 0.28; }
  }
  // Stratocumulus deck: broad shallow cells with soft breaks and vertical heave between them.
  let hD = (p.y - F.cldB.z) / max(F.cldE.z, 0.05);
  if (w.a > 0.02 && hD > 0.0 && hD < 1.0) {
    let n = nz(vec3<f32>((p.x + F.cldC.z) / 14.4, p.y / 3.2 + 0.37 + F.cldB.w * 0.5, (p.z + F.cldC.w) / 14.4));
    let heave = sat(5.0 * hD * (1.0 - hD)) * (0.78 + 0.28 * n.a);
    let cov = w.a * (0.48 + 0.52 * heave);
    let f = cloudRemap(n.r * 0.62 + n.g * 0.38, cov * 1.08 + 0.12, 2.45);
    if (f > d) { d = f; k = 0.7; cut = 0.35; }
  }
  if (d <= 0.0) { return 0.0; }
  // Soft mid-scale loft only — no Worley seam carve (that speckled the volume pass).
  var e = 0.14;
  if (fine > 0.0) {
    let n = nz(q * 2.6 + vec3<f32>(0.13, 0.41 + F.cldB.w * 0.4, 0.77));
    let loft = n.a * 0.7 + n.r * 0.3;
    e = mix(0.14, 0.08 + loft * 0.14, fine);
  }
  let stormKeep = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  let erode = e * cut * (0.16 + 0.14 * sat(hT * 2.0)) * max(1.02 - d, 0.0) * mix(1.0, 0.48, stormKeep);
  // Fair weather stays translucent fluff; storms keep more body.
  let fair = 1.0 - sat(F.mood.y) * 0.55;
  return k * max(d - erode, 0.0) * mix(1.0, 0.72, fair * (1.0 - sat(F.wx.x))) * mix(1.0, 1.12, stormKeep);
}
fn cloudDen(p: vec3<f32>) -> f32 {
  let w = wxAt(p.xz);
  if (!cloudMay(w, p.y)) { return 0.0; }
  return cloudDenW(p, w, 0.0);
}
// How much cloud a short chain finds between this sample and the sun.
// The old chain took growing steps of a fixed length, about 0.69 km at four taps,
// and walked out of a low sun's slant. A base then kept a fraction of the column
// the shadow map integrates; the top, where the cloud ends at once, was already right.
// The same tap count is spread from the sample to the layer top along the light.
// A smooth slab's 200-step integral matches this within a few percent, and the
// framed afternoon's mid-cloud column stays within 3% of the old one. The march
// stops at 3.2 km so a sun on the horizon does not run off the weather map.
fn lightColumn(p: vec3<f32>, ld: vec3<f32>, taps: i32) -> f32 {
  let rise = max(ld.y, 0.1);
  let room = clamp((max(F.cldA.w, p.y + 0.05) - p.y) / rise, 0.08, 3.2);
  let n = clamp(taps, 2, 6);
  let sl = room / f32(n);
  var sum = 0.0;
  for (var k = 0; k < 6; k++) {
    if (k >= n) { break; }
    sum += cloudDen(p + ld * ((f32(k) + 0.5) * sl));
  }
  return sum * sl;
}
// Ice fibres at the cirrus sheet. The panorama draws that sheet on its own;
// this is the same band once a ray is up there, so it stays out of the bake march.
fn cirrusDen(p: vec3<f32>) -> f32 {
  let yC = p.y - (C_HIGH - 0.2);
  if (F.cldB.x <= 0.02 || yC <= 0.0 || yC >= 0.7) { return 0.0; }
  let al = dot(p.xz, vec2<f32>(0.7071)) + F.cldC.x;
  let ac = dot(p.xz, vec2<f32>(-0.7071, 0.7071)) + F.cldC.y;
  let evo = F.cldB.w;
  let field = nz(vec3<f32>(al / 288.0, ac / 144.0, 0.21 + evo * 0.4)).a;
  let bend = ac + (nz(vec3<f32>(al / 144.0 + 0.3, ac / 144.0 + 0.7, 0.63 + evo)).a - 0.5) * 22.0;
  let tuft = nz(vec3<f32>(al / 72.0, bend / 18.0, 0.4 + yC + evo * 0.6));
  let covC = sat((field - 0.76 + F.cldB.x * 0.85) * 2.2);
  let fC = sat((tuft.a * 0.65 + tuft.r * 0.35 - 0.4) * 2.5) * covC * sat(10.0 * yC * (0.7 - yC));
  return fC * 0.28;
}

// ---- Cloud shadow. For each place on the sea, how much sunlight the clouds let through
// and the height of whatever is taking it. The ground, the water, the air and the animals all
// read this, so a shadow on the sand belongs to a cloud that is there in the sky.
fn shadeDir() -> vec3<f32> {
  // After the sun has set, cloud shadows fall along the moon, kept a little above the sea.
  if (F.sunTrue.y < -0.02 && F.moon.y > 0.04) {
    return normalize(vec3<f32>(F.moon.x, max(F.moon.y, 0.08), F.moon.z));
  }
  return normalize(vec3<f32>(F.sunTrue.x, max(F.sunTrue.y, 0.08), F.sunTrue.z));
}
@fragment fn fsCloudShadow(in: SkyV) -> @location(0) vec4<f32> {
  let g = mapPlace(in.ndc, CS_K);
  let foot = max(length(dpdx(g)), length(dpdy(g)));
  let sd = shadeDir();
  let base = F.cldA.z;
  let top = max(F.cldA.w, base + 0.05);
  // Stratified height samples with empty-space skip so ocean shadows match visible towers
  // without a full-res march. Density uses the same world-space field as the sky bake.
  var tau = 0.0;
  var hs = 0.0;
  var h = base;
  let hSpan = top - base;
  for (var i = 0; i < 32; i++) {
    if (h >= top) { break; }
    let w = wxAt(g + sd.xz * (h / sd.y));
    var dh = hSpan * 0.085;
    if (!cloudMay(w, h)) {
      dh = hSpan * 0.14;
      h += dh;
      continue;
    }
    let p = vec3<f32>(g.x + sd.x * h / sd.y, h, g.y + sd.z * h / sd.y);
    let dens = cloudDen(p);
    if (dens > 0.02) { dh = hSpan * mix(0.085, 0.04, sat(dens * 1.6)); }
    let dt = C_SIG * dens * dh / sd.y;
    tau += dt;
    hs += dt * h;
    h += dh;
  }
  // Far out one texel of this map is wider than a cloud, and what it holds is the share of
  // the sea in shadow, not which part.
  let w = wxAt(g + sd.xz * (base + 0.5) / sd.y);
  let mean = 1.0 - 0.88 * sat(w.r * 1.2 + w.a + w.g * 2.0);
  let far = smoothstep(0.22, 0.82, foot);
  return vec4<f32>(mix(exp(-tau), mean, far), select(top, hs / max(tau, 1e-5), tau > 1e-4), 0.0, 1.0);
}
// Sunlight left at a place g and height alt. Above whatever casts the shadow there is none.
fn cloudLight(t: texture_2d<f32>, s: sampler, g: vec2<f32>, alt: f32) -> f32 {
  let sd = shadeDir();
  let f = g - sd.xz * (alt / sd.y);
  let v = textureSampleLevel(t, s, f / (length(f) + CS_K) * 0.5 + 0.5, 0.0);
  return mix(v.r, 1.0, smoothstep(-0.25, 0.05, alt - v.g));
}
fn cloudShade(xz: vec2<f32>, y: f32) -> f32 {
  let dayK = smoothstep(-0.02, 0.08, F.sunTrue.y);
  let moonK = (1.0 - dayK) * smoothstep(0.02, 0.22, F.moon.y) * smoothstep(0.0, 0.04, F.astroB.w);
  let k = max(dayK, moonK);
  if (k < 0.01) { return 1.0; }
  let lit = cloudLight(cshMap, skySamp, xz * 0.001, max(y, 0.0) * 0.001);
  let rest = mix(0.42, 0.05, dayK);
  return mix(1.0, rest + (1.0 - rest) * lit, k);
}
// How a sample throws the sun. Dual HG for a soft fluffy body, generous powder /
// multi-scatter so fair weather stays bright and light, and a mild silver lining.
fn cloudEnergy(mu: f32, tau: f32, d: f32, stormK: f32) -> f32 {
  let fwd = hg(mu, 0.72);
  let back = hg(mu, -0.18);
  let mid = hg(mu, 0.32);
  let p0 = mix(back, fwd, 0.58);
  let p1 = mix(hg(mu, -0.06), mid, 0.55);
  let beer = exp(-tau * mix(0.72, 1.0, stormK));
  // Powder / multi-scatter: keeps light fluffy cores from going chalky or black.
  let powder = 1.0 - exp(-tau * 1.55 * d);
  let multi = exp(-tau * mix(0.12, 0.32, stormK)) * (0.62 + 0.38 * powder);
  let body = p0 * beer * (0.72 + 0.28 * powder) + 0.62 * p1 * multi;
  let glow = mix(0.28, 0.08, stormK) / (1.0 + mix(0.16, 0.55, stormK) * tau);
  let skin = sat(d * 2.2) * exp(-d * 0.55);
  // A low sun opens the silver edge so the same cloud reads gold without a tint.
  let rim = pow(sat(mu), mix(4.5, 3.1, sat(F.day.w))) * exp(-tau * 0.35) * skin * mix(0.95, 0.2, stormK) * (0.5 + 0.5 * fwd) * mix(1.0, 1.4, sat(F.day.w));
  return body + glow + rim;
}

struct SkyBake { @location(0) c: vec4<f32> }
@fragment fn fsSkyBake(in: SkyV) -> SkyBake {
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let az = (uv.x - 0.5) * 6.2831853;
  let el = uv.y * uv.y * (1.5708 + SKY_E0) - SKY_E0;
  let rd = vec3<f32>(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  // Real eye height, up through the cloud deck and past the cirrus. The old 400 m
  // cap kept every bake under the cloud base, so the march could assume that.
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let A = atmosphere(rd, h0);
  // Single scattering goes dark soon after the sun sets. The real sky does not: light that has
  // been scattered more than once keeps the whole dome a deep blue through twilight.
  // After dark what is left is airglow and whatever the moon puts into the air.
  let dusk = smoothstep(0.06, -0.08, F.sunTrue.y);
  let air = A.c + F.amb.rgb * vec3<f32>(0.5, 0.72, 1.1) * dusk * (0.5 + 0.5 * sat(rd.y))
    + vec3<f32>(0.0035, 0.0055, 0.011) * F.sunTrue.w * (0.35 + 0.65 * sat(F.astroB.w * 18.0)) * (1.0 + 0.8 * pow(1.0 - sat(rd.y), 4.0));
  var o: SkyBake;
  o.c = vec4<f32>(air, 1.0);
  // The rows under the horizon hold the air alone: they are the colour of the haze.
  if (rd.y <= 0.0) { return o; }
  let sy = F.sunTrue.y;
  // The sun lights the clouds until it is well under the horizon, the high ones last. Then the moon does.
  let byMoon = sy < -0.16;
  let ld = select(F.sunTrue.xyz, F.moon.xyz, byMoon);
  // F.mood.y = cloud cover, F.wx.x = rain. A storm is a dark cumulonimbus: charcoal
  // belly, a brighter anvil, billows still visible. Not a black cutout in the sky.
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  let stormDim = mix(1.0, 0.7, stormK) * mix(1.0, 0.9, sat(F.wx.x));
  let lightC = select(F.disc.rgb * stormDim * mix(vec3<f32>(1.0), vec3<f32>(0.78, 0.84, 0.98), stormK), vec3<f32>(0.62, 0.72, 0.9) * F.astroB.w * 1.7, byMoon);
  let mu = dot(rd, ld);
  let Rc = RE + h0;
  let b = Rc * rd.y;
  let base = F.cldA.z;
  let top = max(F.cldA.w, base + 0.05);
  let org = F.camPos.xz * 0.001;
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  // Under the deck the march still starts just under the base, so the first step is
  // the same kind for every ray. Once the eye is near the base, pad0 hands low cloud
  // to the per-frame volume pass: a strip bake would lag inside the deck and draw it twice.
  // F.cloudOwn is that handoff. F.pad0 is the sea disk's ring exponent.
  // tShaft is how far the upward air is still in cloud shadow, for the shafts below.
  var t0 = 0.0;
  var t1 = 0.0;
  var tShaft = 0.0;
  if (F.cloudOwn > 0.5 || h0 > top + 0.02) {
    t0 = 1.0;
    t1 = 0.0;
    if (h0 < base - 0.01) { tShaft = shellT(b, Rc, base - h0); }
  } else if (h0 < base - 0.02) {
    t0 = shellT(b, Rc, base - 0.01 - h0);
    t1 = min(shellT(b, Rc, top - h0), 320.0);
    tShaft = t0;
  } else {
    t0 = 0.0;
    t1 = min(max(shellAhead(b, Rc, top - h0), 0.0), 80.0);
    tShaft = t0;
  }
  let span = 1.0 / (1.0 - A.t + 1e-4);
  var C = vec3<f32>(0.0);
  var T = 1.0;
  // Adaptive 3D density march for the panorama: empty-space skip, smaller steps in dense
  // cloud, early out on opacity. Cap is fixed so a full-dome bake still finishes on soft GPU.
  // Self-shadow: a short Beer march toward the sun so tops stay bright and bases go dark.
  let nBake = i32(10.0 + 4.0 * cq);
  var t = t0;
  for (var i = 0; i < 24; i++) {
    if (i >= nBake || t > t1 || T < 0.02) { break; }
    let p = vec3<f32>(org.x + rd.x * t, h0 + riseAt(b, Rc, t), org.y + rd.z * t);
    let w = wxAt(p.xz);
    var d = 0.0;
    var ds = 0.55;
    if (cloudMay(w, p.y)) {
      d = cloudDenW(p, w, 0.28);
      ds = mix(0.4, 0.18, sat(d * 2.0));
    } else {
      ds = 0.72;
    }
    if (d > 0.012) {
      // Optical depth toward the light. The cheap grade covers thin cloud.
      // Dense cloud uses the same slant column as the volume pass.
      var tau = d * mix(2.6, 5.4, stormK);
      if (d > 0.16) {
        let marched = lightColumn(p, ld, i32(2.0 + cq));
        tau = mix(tau, marched * C_SIG * 0.07, smoothstep(0.16, 0.5, d));
      }
      let E = cloudEnergy(mu, tau, d, stormK);
      let hr = sat((p.y - base) / 2.5);
      let hRel = sat((p.y - base) / max(F.cldA.w - base, 0.05));
      // Soft sunlit tops, gently shaded bases — fluffy fair weather.
      let topLit = mix(0.88, 1.1, smoothstep(0.06, 0.68, hRel));
      let belly = mix(1.0, mix(0.94, 0.76, stormK), smoothstep(0.4, 0.05, hRel) * (1.0 - sat(mu) * 0.25));
      let anvilK = smoothstep(0.55, 0.92, hRel);
      let bellyK = smoothstep(0.4, 0.02, hRel);
      let grade = topLit * belly * mix(1.0, mix(0.86, 1.18, anvilK) * mix(1.0, 0.8, bellyK), stormK);
      let fluff = mix(vec3<f32>(1.02, 1.0, 0.97), vec3<f32>(0.86, 0.90, 0.96), stormK);
      let direct = lightC * select(sunTLut(p.y, sy), vec3<f32>(1.0), byMoon) * E * 0.78 * fluff;
      let ambFair = F.amb.rgb * (0.14 + 0.48 * hr);
      let ambStorm = vec3<f32>(0.18, 0.21, 0.28) * (0.28 + 0.5 * hr);
      let L = (direct + mix(ambFair, ambStorm, stormK)) * grade;
      let al = 1.0 - exp(-d * mix(3.4, 6.4, stormK));
      let keep = pathKeep(t, h0, p.y);
      C += T * al * (L * keep + air * sat3((1.0 - keep) * span));
      T *= 1.0 - al;
    }
    t += ds;
  }
  // Mid band: three samples where the ray crosses it. The fine march stays with
  // the cumulus, so a broken deck does not multiply the cost of every strip.
  if (h0 < 4.15 && T > 0.04) {
    var tAl = 0.0;
    if (h0 < 2.7) { tAl = shellT(b, Rc, 2.7 - h0); }
    if (tAl >= 0.0 && tAl < 90.0) {
      for (var ia = 0; ia < 3; ia++) {
        let tm = tAl + f32(ia) * 0.45;
        let pm = vec3<f32>(org.x + rd.x * tm, h0 + riseAt(b, Rc, tm), org.y + rd.z * tm);
        let yA = (pm.y - 2.7) / 1.45;
        if (yA > 0.0 && yA < 1.0) {
          let wm = wxAt(pm.xz);
          if (wm.a > 0.12) {
            let nA = nz(vec3<f32>((pm.x + F.cldC.x) / 22.0, pm.y / 2.2 + 0.2, (pm.z + F.cldC.y) / 22.0));
            let covA = sat(wm.r * 0.5 + F.cldB.x * 0.4) * sat(6.0 * yA * (1.0 - yA));
            let fA = sat((nA.r * 0.7 + nA.a * 0.3 - 0.9 + covA) * 3.0);
            if (fA > 0.04) {
              let dm = fA * 0.42;
              let Em = cloudEnergy(mu, dm * 1.4, dm, stormK);
              let Lm = lightC * select(sunTLut(pm.y, sy), vec3<f32>(1.0), byMoon) * Em * 0.4 + F.amb.rgb * 0.12;
              let am = 1.0 - exp(-dm * 3.0);
              C += T * am * Lm * pathKeep(tm, h0, pm.y);
              T *= 1.0 - am;
            }
          }
        }
      }
    }
  }
  // Cirrus: a sheet of ice far above, combed into streaks along the upper wind.
  var back = air;
  var open = 1.0;
  if (F.cldB.x > 0.01 && h0 < C_HIGH - 0.7) {
    let tc = shellAhead(b, Rc, C_HIGH - h0);
    if (tc > 0.0) {
    let pc = org + rd.xz * tc;
    let al = dot(pc, vec2<f32>(0.7071)) + F.cldC.x;
    let ac = dot(pc, vec2<f32>(-0.7071, 0.7071)) + F.cldC.y;
    // Where the high cloud is at all, in fields a hundred kilometres across; within a field,
    // tufts; within a tuft, fibres drawn out along the wind and bent by slow eddies.
    let field = nz(vec3<f32>(al / 288.0, ac / 144.0, 0.21)).a;
    let bend = ac + (nz(vec3<f32>(al / 144.0 + 0.3, ac / 144.0 + 0.7, 0.63)).a - 0.5) * 22.0;
    let tuft = nz(vec3<f32>(al / 72.0, bend / 24.0, 0.4));
    let fb = mix(0.5, nz(vec3<f32>(al / 36.0, bend / 2.4, 0.8)).g, 1.0 - smoothstep(30.0, 110.0, tc));
    let cov = sat((field - 0.76 + F.cldB.x * 0.85) * 2.2);
    let dc = sat((tuft.a * 0.6 + tuft.r * 0.4 - 0.4) * 2.4) * (0.25 + 0.75 * fb * fb) * cov;
    let aC = 1.0 - exp(-0.42 * dc / max((b + tc) / (Rc + C_HIGH - h0), 0.15));
    let Lc = lightC * select(sunTLut(C_HIGH, sy), vec3<f32>(1.0), byMoon) * (0.22 + 0.26 * hg(mu, 0.6)) + F.amb.rgb * 0.28;
    let keep = pathKeep(tc, h0, C_HIGH);
    back = air * (1.0 - aC * (1.0 - sat3((1.0 - keep) * span))) + aC * Lc * keep;
    open = 1.0 - aC;
    }
  }
  var col = C + T * back;
  // Shafts. Under the clouds the air is lit only where the sun finds a gap, so the light
  // the air sends to the eye is taken away along each stretch of the ray that lies in shadow.
  let shaftK = smoothstep(-0.02, 0.06, sy);
  let tS = min(tShaft, 60.0);
  if (shaftK > 0.0 && tS > 0.4) {
    let grow = pow(tS / 0.3, 1.0 / 20.0);
    var ta = 0.3;
    var ka = pathKeep(ta, h0, h0 + riseAt(b, Rc, ta));
    var dark = vec3<f32>(0.0);
    for (var k = 0; k < 20; k++) {
      let tb = ta * grow;
      let hb = h0 + riseAt(b, Rc, tb);
      let kb = pathKeep(tb, h0, hb);
      let tm = (ta + tb) * 0.5;
      let lit = cloudLight(cshBake, nSamp, org + rd.xz * tm, h0 + riseAt(b, Rc, tm));
      dark += (ka - kb) * (1.0 - lit);
      ta = tb;
      ka = kb;
    }
    col -= A.c * sat3(dark * span) * 0.85 * shaftK;
  }
  o.c = vec4<f32>(col, T * open);
  return o;
}
// The sky's light gathered coarsely, for lighting things by it. Lives in a small mip of the panorama.
@fragment fn fsSkyDim(in: SkyV) -> @location(0) vec4<f32> {
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = 16.0 / F.skyD.xy;
  var acc = vec4<f32>(0.0);
  var ws = 0.0;
  for (var j = 0; j < 6; j++) {
    for (var i = 0; i < 6; i++) {
      let f = (vec2<f32>(f32(i), f32(j)) + 0.5) / 3.0 - 1.0;
      let w = (1.0 - abs(f.x)) * (1.0 - abs(f.y));
      let u = uv + f * 3.0 * px;
      acc += skyBlend(skyBase, nSamp, vec2<f32>(u.x, clamp(u.y, 0.5 / F.skyD.y, 1.0 - 0.5 / F.skyD.y))) * w;
      ws += w;
    }
  }
  return acc / ws;
}
// ---- Irradiance. The light the whole sky and the ground under it shed on a surface, for
// each way the surface can face: the sky gathered over the hemisphere and weighted by the
// cosine, which is what a matt surface answers to. Kept in a 34 by 16 corner of the
// panorama's mip 3: across is the facing's azimuth with a column of overlap at each end,
// up is its height from straight down to straight up. In the units of sunCol.
@fragment fn fsSkyIrr(in: SkyV) -> @location(0) vec4<f32> {
  let az = (in.clip.x - 1.0) / 32.0 * 6.2831853 - PI;
  let ny = clamp((in.clip.y - 0.5) / 7.5 - 1.0, -1.0, 1.0);
  let nh = sqrt(max(1.0 - ny * ny, 0.0));
  let n = vec3<f32>(nh * cos(az), ny, nh * sin(az));
  let e = 8.0 / F.skyD.y;
  var acc = vec3<f32>(0.0);
  var up = vec3<f32>(0.0);
  // 24 by 6 directions, each standing for the same share of the dome.
  for (var j = 0; j < 6; j++) {
    let sy = (f32(j) + 0.5) / 6.0;
    let ch = sqrt(1.0 - sy * sy);
    for (var i = 0; i < 24; i++) {
      let a = (f32(i) + 0.5 * f32(j & 1)) / 24.0 * 6.2831853;
      let d = vec3<f32>(ch * cos(a), sy, ch * sin(a));
      let uv = skyUV(d);
      let L = textureSampleLevel(skyBase, nSamp, vec2<f32>(uv.x, clamp(uv.y, e, 1.0 - e)), 0, 0.0).rgb;
      acc += L * max(dot(n, d), 0.0);
      up += L * sy;
    }
  }
  // Each direction is 2 pi / 144 of solid angle, and a matt surface divides by pi.
  let k = 2.0 / 144.0;
  // Under the horizon is the ground and the sea, lit by the sun and by that same sky.
  let gl = vec3<f32>(0.2, 0.2, 0.17) * (up * k + F.sunCol / max(F.lit.y, 1e-3) * max(F.sunDir.y, 0.0) * (1.0 - 0.7 * sat(F.mood.y)));
  return vec4<f32>(acc * k + gl * (1.0 - ny) * 0.5, 1.0);
}
// Lightning is light from inside the cloud. A bake takes many frames and a flash does
// not, so the panorama never holds it. Low cloud is always owned by fsCloudVol, which
// adds boltAt on each density sample (Beer + multi-scatter through the volume). fsBoltVol
// remains a soft additive halo for sky pixels the volume left open.
const BOLT_C = vec3<f32>(0.76, 0.84, 1.0);
// How much of the flash reaches a point in metres. A ground stroke lights its column;
// a stroke that stays in the cloud is a point. Soft, wide falloff for rain/air glow.
fn boltNear(p: vec3<f32>) -> f32 {
  if (F.bolt.w <= 0.0) { return 0.0; }
  let r = select(length(p - F.bolt.xyz), length(p.xz - F.bolt.xz), F.boltB.y > 0.5);
  return F.bolt.w * exp(-r * r / 5.5e6);
}
// What the flash throws on a surface. gain is higher for leaves, which are then
// multiplied by a dark albedo, than for water, which is added as a finished colour.
fn boltOnSurf(world: vec3<f32>, n: vec3<f32>, gain: f32) -> vec3<f32> {
  if (F.bolt.w <= 0.0) { return vec3<f32>(0.0); }
  var src = F.bolt.xyz;
  if (F.boltB.y > 0.5) { src.y = world.y; }
  let d = src - world;
  let r = length(d);
  let ndl = sat(dot(n, d / max(r, 1.0)) * 0.55 + 0.45);
  let fall = 1.0 / (1.0 + r * r / 9.0e6);
  return BOLT_C * (F.bolt.w * fall * ndl * gain);
}
// Channel source in kilometres. Ground strokes light the whole vertical column in the deck.
fn boltSrcKm(p: vec3<f32>) -> vec3<f32> {
  let bp = F.bolt.xyz * 0.001;
  if (F.boltB.y > 0.5) {
    return vec3<f32>(bp.x, clamp(p.y, min(bp.y, F.cldA.z), max(bp.y, F.cldA.w)), bp.z);
  }
  return bp;
}
// Radiance one cloud sample (kilometres, density d) sends from the flash.
// Direct Beer term + isotropic multi-scatter so the facing belly glows, not a flat sheet.
// fsCloudVol adds this per step; fsBoltVol integrates the same field with boltMarch.
fn boltAt(p: vec3<f32>, d: f32) -> vec3<f32> {
  if (F.bolt.w <= 0.0) { return vec3<f32>(0.0); }
  let dens = max(d, 0.0);
  let src = boltSrcKm(p);
  let off = p - src;
  let r = length(off);
  if (r > 8.5 && dens < 0.02) { return vec3<f32>(0.0); }
  let dir = off / max(r, 1e-3);
  // Two taps between channel and sample — intervening cloud extinguishes the stroke.
  let mid1 = cloudDen(p - dir * min(r * 0.33, 0.9));
  let mid2 = cloudDen(p - dir * min(r * 0.66, 1.6));
  let tau = r * (0.42 * dens + 0.32 * mid1 + 0.22 * mid2);
  let beer = exp(-tau * 0.62);
  // Single scatter along the stroke: bright near the channel in dense cloud.
  let direct = dens * beer * exp(-r * 0.1) * 2.15;
  // Multi-scatter fill: powder + soft range so whole towers bloom white-blue.
  let powder = 1.0 - exp(-dens * 2.8);
  let multi = powder * beer * exp(-r * 0.048) * (0.4 + 0.7 * dens) * 2.85;
  // Thin-air halo so the flash softens the near cloud edge instead of a hard cut.
  let halo = exp(-r * r / 9.5) * (0.035 + 0.16 * dens);
  return BOLT_C * (F.bolt.w * (direct + multi + halo));
}
// Kilometres by which the view ray misses the channel. A large value is "not this pixel".
fn boltMiss(rd: vec3<f32>) -> f32 {
  if (rd.y <= 0.02) { return 1e3; }
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let org = F.camPos.xz * 0.001;
  let horiz = rd.xz;
  let hl2 = max(dot(horiz, horiz), 1e-6);
  let tc = dot(F.bolt.xz * 0.001 - org, horiz) / hl2;
  if (tc <= 0.0) { return 1e3; }
  return length(org + horiz * tc - F.bolt.xz * 0.001);
}
// Soft additive halo along one view ray for sky left open by the volume pass.
// Steps follow cloud quality; window is wider so scatter fills neighbouring towers.
fn boltMarch(rd: vec3<f32>) -> vec3<f32> {
  if (F.bolt.w <= 0.0 || boltMiss(rd) > 4.8) { return vec3<f32>(0.0); }
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let org = F.camPos.xz * 0.001;
  let bp = F.bolt.xyz * 0.001;
  let Rc = RE + h0;
  let b = Rc * rd.y;
  let base = F.cldA.z;
  let topH = F.cldA.w;
  let tA = shellT(b, Rc, max(base - h0, 0.0));
  let tB = min(shellT(b, Rc, topH - h0), 90.0);
  if (tB <= tA + 0.02) { return vec3<f32>(0.0); }
  let horiz = rd.xz;
  let hl2 = max(dot(horiz, horiz), 1e-6);
  let tc = clamp(dot(bp.xz - org, horiz) / hl2, tA, tB);
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  let n = i32(10.0 + 6.0 * cq);
  let t0 = max(tA, tc - 3.8);
  let t1 = min(tB, tc + 3.8);
  if (t1 <= t0) { return vec3<f32>(0.0); }
  var acc = vec3<f32>(0.0);
  var Tr = 1.0;
  let dt = (t1 - t0) / f32(n);
  for (var i = 0; i < 28; i++) {
    if (i >= n || Tr < 0.03) { break; }
    let t = t0 + (f32(i) + 0.5) * dt;
    let p = vec3<f32>(org.x + rd.x * t, h0 + riseAt(b, Rc, t), org.y + rd.z * t);
    let w = wxAt(p.xz);
    if (!cloudMay(w, p.y)) { continue; }
    let dens = cloudDenW(p, w, 0.7);
    if (dens <= 0.001) { continue; }
    let al = 1.0 - exp(-dens * C_SIG * dt * 0.85);
    // Halo only — fsCloudVol already carries the dense-core boltAt. Keep this soft.
    let src = boltSrcKm(p);
    let rr = length(p - src);
    let soft = boltAt(p, dens) * mix(0.22, 0.55, sat(1.0 - dens * 1.6)) * exp(-rr * 0.08);
    acc += Tr * al * soft * pathKeep(t, h0, p.y);
    Tr *= 1.0 - al;
  }
  return acc;
}
fn skyIrr(n: vec3<f32>) -> vec3<f32> {
  let u = atan2(n.z, n.x) / 6.2831853 + 0.5;
  let px = vec2<f32>(1.0 + u * 32.0, 0.5 + (clamp(n.y, -1.0, 1.0) + 1.0) * 7.5);
  return textureSampleLevel(skyMap, skySamp, px / floor(F.skyD.xy / 8.0), 0, 3.0).rgb * max(F.lit.y, 0.0);
}
fn skyDimRaw(rd: vec3<f32>) -> vec3<f32> {
  let uv = skyUV(rd);
  let e = 8.0 / F.skyD.y;
  return textureSampleLevel(skyMap, skySamp, vec2<f32>(uv.x, clamp(uv.y, e, 1.0 - e)), 0, 4.0).rgb;
}
fn skyDim(rd: vec3<f32>) -> vec3<f32> {
  return skyDimRaw(rd) * max(F.lit.y, 0.0);
}

// Saint Lucia. Kept in step with ASTRO_LAT in astro.js.
const ASTRO_LAT: f32 = 0.24276483;
// A view direction back to the celestial sphere. The same sum as astroDirToRaDec.
fn astroRaDec(rd: vec3<f32>) -> vec2<f32> {
  let east = rd.x * F.astroC.x + rd.z * F.astroC.y;
  let north = rd.x * F.astroC.z + rd.z * F.astroC.w;
  let alt = asin(clamp(rd.y, -1.0, 1.0));
  let az = atan2(east, north);
  let lat = ASTRO_LAT;
  let sinDec = sin(alt) * sin(lat) + cos(alt) * cos(lat) * cos(az);
  let dec = asin(clamp(sinDec, -1.0, 1.0));
  let cosDec = max(cos(dec), 1e-4);
  let sinH = -sin(az) * cos(alt) / cosDec;
  let cosH = (sin(alt) - sin(dec) * sin(lat)) / (cosDec * cos(lat));
  let H = atan2(sinH, cosH);
  return vec2<f32>(F.astro.x - H, dec);
}
const ASTRO_GN_RA: f32 = 3.36603292;
const ASTRO_GN_DEC: f32 = 0.47347879;
const ASTRO_GL0: f32 = 2.14556676;
const STAR_GW: i32 = 64;
const STAR_GH: i32 = 32;
fn wrapPi(a: f32) -> f32 {
  return a - floor(a * 0.15915494 + 0.5) * 6.2831853;
}
fn starBV(bv: f32) -> vec3<f32> {
  let t = clamp(bv, -0.35, 1.9);
  let r = select(1.0, 0.72 + (t + 0.35) * 0.45, t < 0.15);
  let g = select(clamp(0.98 - (t - 0.2) * 0.28, 0.45, 1.0), 0.86 + t * 0.25, t < 0.2);
  let b = select(clamp(1.0 - t * 0.48, 0.38, 1.0), 1.0, t < 0.0);
  let m = max(r, max(g, b));
  return vec3<f32>(r, g, b) / m;
}
fn milkyWay(eq: vec2<f32>) -> vec3<f32> {
  let sd = sin(eq.y); let cd = cos(eq.y);
  let cra = cos(eq.x - ASTRO_GN_RA); let sra = sin(eq.x - ASTRO_GN_RA);
  let sb = sd * sin(ASTRO_GN_DEC) + cd * cos(ASTRO_GN_DEC) * cra;
  let b = asin(clamp(sb, -1.0, 1.0));
  let gl = ASTRO_GL0 - atan2(cd * sra, sd * cos(ASTRO_GN_DEC) - cd * sin(ASTRO_GN_DEC) * cra);
  let dl = atan2(sin(gl), cos(gl));
  let band = exp(-0.5 * (b * b) / 0.010);
  let wide = exp(-0.5 * (b * b) / 0.078);
  let center = exp(-0.5 * (dl * dl) / 0.30);
  let dC = atan2(sin(gl - 1.40), cos(gl - 1.40));
  let cyg = exp(-0.5 * (dC * dC) / 0.12) * exp(-0.5 * (b * b) / 0.014);
  let rift = exp(-0.5 * ((b + 0.015) * (b + 0.015)) / 0.0020) * exp(-0.5 * ((dl - 0.35) * (dl - 0.35)) / 0.20);
  let clump = 0.82 + 0.18 * sin(gl * 6.0 + b * 11.0);
  let glow = (0.05 * wide + 0.13 * band * clump) * (0.38 + 1.15 * center) * (1.0 - 0.62 * rift) + 0.07 * cyg;
  return vec3<f32>(0.62, 0.70, 0.95) * glow;
}
fn faintStars(eq: vec2<f32>) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let sd = sin(eq.y); let cd = cos(eq.y);
  let cra = cos(eq.x - ASTRO_GN_RA);
  let sb = sd * sin(ASTRO_GN_DEC) + cd * cos(ASTRO_GN_DEC) * cra;
  let gate = exp(-0.5 * (sb * sb) / 0.045);
  for (var layer = 0; layer < 2; layer++) {
    let dens = select(220.0, 420.0, layer == 0);
    let cell = vec2<f32>(eq.x * dens * 0.15915494, (eq.y * 0.31830989 + 0.5) * dens * 0.5);
    let i = floor(cell);
    let f = fract(cell);
    let h = hash22(i + vec2<f32>(f32(layer) * 19.0, 7.3));
    let thresh = select(0.045, 0.072, layer == 0) * (0.55 + 0.9 * gate);
    if (h.x < thresh) {
      let sp = hash22(i + vec2<f32>(3.1, 5.7 + f32(layer)));
      let d = f - sp;
      let scale = 6.2831853 / dens;
      let d2 = dot(d * d, vec2<f32>(scale * scale * max(cd * cd, 0.04), (3.14159265 / dens) * (3.14159265 / dens)));
      let mag = select(7.35, 6.4, layer == 0) + h.y * 1.4;
      let amp = pow(10.0, -0.4 * mag) * 1.15;
      let soft = 0.00022 + 0.00012 * f32(layer);
      let tw = 0.82 + 0.18 * sin(F.time * (1.7 + h.x * 3.4) + h.y * 6.2831853);
      let w = exp(-d2 / (2.0 * soft * soft));
      let tint = mix(vec3<f32>(0.75, 0.82, 1.0), vec3<f32>(1.0, 0.92, 0.78), sp.x);
      col += tint * amp * w * tw;
    }
  }
  return col;
}
fn catalogStars(eq: vec2<f32>) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let u = fract(eq.x * 0.15915494);
  let v = clamp(eq.y * 0.31830989 + 0.5, 0.0, 0.9999);
  let cx = i32(u * f32(STAR_GW));
  let cy = i32(v * f32(STAR_GH));
  let cosDec = max(cos(eq.y), 0.04);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let x = (cx + i + STAR_GW) % STAR_GW;
      let y = clamp(cy + j, 0, STAR_GH - 1);
      let cellHdr = starCat[y * STAR_GW + x];
      let start = i32(cellHdr.x);
      let count = min(i32(cellHdr.y), 28);
      for (var k = 0; k < count; k++) {
        let s = starCat[start + k];
        let dra = wrapPi(s.x - eq.x) * cosDec;
        let ddec = s.y - eq.y;
        let d2 = dra * dra + ddec * ddec;
        let mag = s.z;
        let flux = pow(10.0, -0.4 * mag) * 0.62;
        let soft = 0.00028 + 0.00085 * sqrt(max(flux, 1e-5));
        let soft2 = soft * soft;
        if (d2 > soft2 * 18.0) { continue; }
        let core = exp(-d2 / (2.0 * soft2 * 0.55));
        let halo = exp(-d2 / (2.0 * soft2 * 3.2)) * 0.22;
        let seed = hash21(vec2<f32>(s.x * 17.0, s.y * 13.0));
        let tw = 0.78 + 0.22 * sin(F.time * (1.3 + seed * 4.5 + flux * 8.0) + seed * 6.2831853);
        col += starBV(s.w) * flux * (core + halo) * tw;
      }
    }
  }
  return col;
}
// The moon's own face. Phase is the angle between the real sun and the outward normal,
// so a crescent is a crescent and a full moon is not a flat disc scaled down.
fn moonDisc(rd: vec3<f32>) -> vec3<f32> {
  let m = normalize(F.moon.xyz);
  if (m.y < -0.02) { return vec3<f32>(0.0); }
  let cosA = dot(rd, m);
  if (cosA < 0.982) { return vec3<f32>(0.0); }
  let ang = acos(min(cosA, 1.0));
  // True radius is about a quarter of a degree. The 60 degree view would draw that as a
  // few pixels, too small to show a crescent, so the face is enlarged. The centre stays
  // on the true direction and the terminator is still the real sun.
  let rad = max(F.astro.z, 0.0042) * 5.5;
  let night = sat(F.sunTrue.w);
  let gain = (night * 1.25 + (1.0 - night) * 0.2) * smoothstep(-0.01, 0.05, m.y);
  // A tight glow. It uses a radius near the true one, so enlarging the face does not
  // paint a disc of haze around it.
  let glowR = max(F.astro.z, 0.0042) * 9.0;
  var col = vec3<f32>(0.72, 0.78, 0.95) * exp(-ang / glowR) * 0.04 * gain;
  if (ang < rad * 1.2) {
    let r = ang / rad;
    let limb = smoothstep(1.04, 0.82, r);
    var tng = cross(vec3<f32>(0.0, 1.0, 0.0), m);
    if (length(tng) < 0.05) { tng = cross(vec3<f32>(1.0, 0.0, 0.0), m); }
    tng = normalize(tng);
    let bng = normalize(cross(m, tng));
    let off = rd - m * cosA;
    let u = dot(off, tng) / rad;
    let v = dot(off, bng) / rad;
    let z = sqrt(max(1.0 - r * r, 0.0));
    // The near face points back at the eye. Full when the sun is behind us, dark when it is with the moon.
    let N = normalize(tng * u + bng * v - m * z);
    let ndl = dot(N, normalize(F.astroB.xyz));
    let lit = smoothstep(-0.03, 0.06, ndl);
    let maria = 0.62 + 0.38 * n2(vec2<f32>(u, v) * 3.2);
    let earth = (1.0 - lit) * 0.055;
    let face = vec3<f32>(0.95, 0.94, 0.88) * maria * (lit + earth);
    col += face * (0.45 + 0.55 * z) * limb * gain * 3.2;
  }
  return col;
}
fn nightSky(rd: vec3<f32>, cover: f32) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let night = sat(F.sunTrue.w);
  if (night > 0.02 && rd.y > 0.0) {
    let eq = astroRaDec(rd);
    let horizon = sat(rd.y * 5.0);
    let moonWash = sat(F.astroB.w * 14.0);
    // TideGlass Phase E: keep catalog points below bloom knee so lone-tap
    // ghost reject in bloomAdd is not fighting over-bright star cores.
    let field = milkyWay(eq) * (0.85 + 0.15 * (1.0 - moonWash))
      + catalogStars(eq) * 0.88
      + faintStars(eq) * (1.0 - 0.55 * moonWash) * 0.92;
    col += (field * 3.85 + field * field * 1.15) * night * horizon * cover;
  }
  // The iris opens for the dark ground. Divide it back out so the disc keeps its shape
  // instead of the whole face clipping to white. Same trick as the insects.
  col += moonDisc(rd) * cover / max(F.exposure, 0.15);
  return col;
}

// disc is 1 where the sun itself may show, 0 for the glow of the air alone.
fn skyLook(rd: vec3<f32>, disc: f32) -> vec3<f32> {
  let s = skyBlend(skyMap, skySamp, skyUV(rd));
  var col = s.rgb;
  let mu = dot(rd, F.sunTrue.xyz);
  // Limb-darkened disc at the true solar radius, plus an aureole that widens with
  // air mass (F.disc.a). A high sun stays inside a tight glow; golden hour opens it.
  if (disc > 0.0 && mu > 0.90 && F.sunTrue.y > -0.045) {
    let ang = acos(min(mu, 1.0));
    let tr = sunT(max(F.camPos.y, 0.0) * 0.001, max(F.sunTrue.y, 0.0));
    let rad = 0.00465;
    let u = min(ang / rad, 1.0);
    // The limb is about a third of the centre. A high sun keeps a tight white
    // bloom; as the sun lowers the bloom opens and takes the transmitted colour.
    let face = smoothstep(1.08, 0.72, ang / rad) * (0.30 + 0.70 * sqrt(max(1.0 - u * u, 0.0)));
    let am = sat((F.disc.a - 1.15) / 9.0);
    let w = mix(0.008, 0.055, am);
    let halo = exp(-ang / w) * mix(0.18, 1.05, am);
    col += F.disc.rgb * tr * (16.0 * face + halo) * s.a * disc;
  }
  col *= max(F.lit.y, 0.0);
  if (rd.y > 0.0) { col += nightSky(rd, s.a); }
  return col;
}
fn skyColor(rd: vec3<f32>) -> vec3<f32> { return skyLook(rd, 1.0); }
// The air a distant thing is seen through. One sample of the sky that ray faces.
// Horizon air is mixed in only while the view is level. A look up a cliff or down
// at the beach is not painted with the horizon strip.
fn hazeColor(dir: vec3<f32>) -> vec3<f32> {
  let d = normalize(dir + vec3<f32>(1e-5, 0.0, 0.0));
  // Tighter graze — island silhouettes keep their own sky color (cine clarity).
  let graze = smoothstep(0.20, 0.02, abs(d.y));
  let y = mix(clamp(d.y, -0.08, 0.28), -0.02, 0.22 + 0.40 * graze);
  return skyLook(normalize(vec3<f32>(d.x, y, d.z)), 0.0);
}

// What a tilted piece of water or wet sand mirrors. A ray that dips under the
// horizon is looking at more sea.
fn skyReflect(rd: vec3<f32>) -> vec3<f32> {
  var col = skyColor(normalize(vec3<f32>(rd.x, max(rd.y, 0.004), rd.z)));
  if (rd.y < 0.0) {
    // That water is itself a mirror at this angle, so half of what comes back is still sky.
    col = mix(mix(F.deepC.rgb, col, 0.5), col, exp(rd.y * 9.0));
  }
  return col;
}
`;
}
