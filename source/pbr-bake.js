// Sand and rock PBR maps, baked once on the GPU at load. No image files.
// Albedo rgb + roughness in alpha, tangent normal in rgb. Mip chains and a repeat sampler.

const PBR_BAKE_WGSL = `
struct BakeU {
  size: u32,
  kind: u32,
}
@group(0) @binding(0) var<uniform> U: BakeU;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;

fn pbrHash(p: vec2<f32>) -> f32 {
  var q = fract(p * vec2<f32>(0.1031, 0.1030));
  q += dot(q, q.yx + 33.33);
  return fract((q.x + q.y) * q.x);
}
fn pbrNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = pbrHash(i);
  let b = pbrHash(i + vec2<f32>(1.0, 0.0));
  let c = pbrHash(i + vec2<f32>(0.0, 1.0));
  let d = pbrHash(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn pbrFbm(p: vec2<f32>) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 5; i++) {
    v += a * pbrNoise(q);
    q = q * 2.03 + vec2<f32>(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}
fn sandHeight(uv: vec2<f32>) -> f32 {
  let warp = vec2<f32>(pbrFbm(uv * 3.0), pbrFbm(uv * 3.0 + vec2<f32>(4.2, 1.7)));
  let rip = sin((uv.x * 14.0 + warp.x * 2.4) * 6.2831853) * 0.045;
  let grain = pbrNoise(uv * 96.0) * 0.55 + pbrNoise(uv * 210.0) * 0.25;
  let pit = smoothstep(0.72, 0.9, pbrNoise(uv * 38.0));
  return rip + grain * 0.16 + pbrFbm(uv * 7.0 + warp) * 0.22 - pit * 0.08;
}
fn rockHeight(uv: vec2<f32>) -> f32 {
  let bed = sin((uv.y * 9.0 + pbrFbm(uv * 2.4) * 1.6) * 6.2831853);
  let crack = 1.0 - smoothstep(0.0, 0.045, abs(pbrFbm(uv * 6.5) - 0.52));
  let chip = pbrNoise(uv * 42.0);
  return bed * 0.18 + pbrFbm(uv * 5.0) * 0.34 + chip * 0.1 - crack * 0.22;
}
fn heightAt(uv: vec2<f32>) -> f32 {
  if (U.kind == 0u || U.kind == 1u) { return sandHeight(uv); }
  return rockHeight(uv);
}

@compute @workgroup_size(8, 8)
fn bakeMap(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= U.size || gid.y >= U.size) { return; }
  let uv = (vec2<f32>(gid.xy) + vec2<f32>(0.5)) / f32(U.size);
  let e = 1.0 / f32(U.size);
  let h = heightAt(uv);
  let hx = heightAt(uv + vec2<f32>(e, 0.0)) - heightAt(uv - vec2<f32>(e, 0.0));
  let hy = heightAt(uv + vec2<f32>(0.0, e)) - heightAt(uv - vec2<f32>(0.0, e));
  let n = normalize(vec3<f32>(-hx * 7.5, -hy * 7.5, 1.0));
  var col = vec4<f32>(0.0);
  if (U.kind == 1u || U.kind == 3u) {
    col = vec4<f32>(n * 0.5 + vec3<f32>(0.5), 1.0);
  } else if (U.kind == 0u) {
    let grain = pbrNoise(uv * 140.0);
    let shell = smoothstep(0.78, 0.93, pbrNoise(uv * 11.0 + vec2<f32>(2.0, 6.0)));
    var alb = vec3<f32>(0.78, 0.68, 0.50) * (0.78 + 0.36 * h);
    alb *= 0.88 + 0.2 * grain;
    alb = mix(alb, vec3<f32>(0.90, 0.84, 0.70), shell * 0.45);
    alb = mix(alb, alb * vec3<f32>(0.62, 0.55, 0.42), smoothstep(0.2, 0.02, pbrNoise(uv * 17.0)) * 0.35);
    let rough = clamp(0.74 + 0.18 * (1.0 - h) + shell * 0.04, 0.55, 0.96);
    col = vec4<f32>(alb, rough);
  } else {
    let bed = 0.5 + 0.5 * sin((uv.y * 9.0 + pbrFbm(uv * 2.4) * 1.6) * 6.2831853);
    let crack = 1.0 - smoothstep(0.0, 0.05, abs(pbrFbm(uv * 6.5) - 0.52));
    var alb = vec3<f32>(0.34, 0.30, 0.26) * (0.7 + 0.45 * bed) * (0.82 + 0.3 * h);
    alb = mix(alb, vec3<f32>(0.18, 0.16, 0.14), crack * 0.7);
    alb = mix(alb, vec3<f32>(0.42, 0.28, 0.18), smoothstep(0.62, 0.86, pbrNoise(uv * 13.0)) * 0.28);
    let rough = clamp(0.62 + crack * 0.28 + (1.0 - bed) * 0.08, 0.45, 0.97);
    col = vec4<f32>(alb, rough);
  }
  textureStore(dst, vec2<i32>(gid.xy), col);
}
`;

const PBR_MIP_WGSL = `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn bakeMip(@builtin(global_invocation_id) gid: vec3<u32>) {
  let dim = textureDimensions(dst);
  if (gid.x >= dim.x || gid.y >= dim.y) { return; }
  let s = vec2<i32>(gid.xy) * 2;
  let a = textureLoad(src, s, 0);
  let b = textureLoad(src, s + vec2<i32>(1, 0), 0);
  let c = textureLoad(src, s + vec2<i32>(0, 1), 0);
  let d = textureLoad(src, s + vec2<i32>(1, 1), 0);
  textureStore(dst, vec2<i32>(gid.xy), (a + b + c + d) * 0.25);
}
`;

function pbrTex(device, size) {
  const mips = Math.floor(Math.log2(size)) + 1;
  return device.createTexture({
    size: [size, size],
    mipLevelCount: mips,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
  });
}

async function bakePbrMaps(device) {
  const t0 = performance.now();
  const size = 512;
  const bakeMod = device.createShaderModule({ code: PBR_BAKE_WGSL });
  const mipMod = device.createShaderModule({ code: PBR_MIP_WGSL });
  const bakePipe = device.createComputePipeline({ layout: 'auto', compute: { module: bakeMod, entryPoint: 'bakeMap' } });
  const mipPipe = device.createComputePipeline({ layout: 'auto', compute: { module: mipMod, entryPoint: 'bakeMip' } });
  const maps = [pbrTex(device, size), pbrTex(device, size), pbrTex(device, size), pbrTex(device, size)];
  const enc = device.createCommandEncoder();
  for (let kind = 0; kind < 4; kind++) {
    const ub = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub, 0, new Uint32Array([size, kind, 0, 0]));
    const pass = enc.beginComputePass();
    pass.setPipeline(bakePipe);
    pass.setBindGroup(0, device.createBindGroup({
      layout: bakePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: ub } },
        { binding: 1, resource: maps[kind].createView({ baseMipLevel: 0, mipLevelCount: 1 }) }
      ]
    }));
    pass.dispatchWorkgroups(size / 8, size / 8);
    pass.end();
    const mips = maps[kind].mipLevelCount;
    for (let mip = 1; mip < mips; mip++) {
      const dim = Math.max(1, size >> mip);
      const mp = enc.beginComputePass();
      mp.setPipeline(mipPipe);
      mp.setBindGroup(0, device.createBindGroup({
        layout: mipPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: maps[kind].createView({ baseMipLevel: mip - 1, mipLevelCount: 1 }) },
          { binding: 1, resource: maps[kind].createView({ baseMipLevel: mip, mipLevelCount: 1 }) }
        ]
      }));
      mp.dispatchWorkgroups(Math.ceil(dim / 8), Math.ceil(dim / 8));
      mp.end();
    }
  }
  device.queue.submit([enc.finish()]);
  await device.queue.onSubmittedWorkDone();
  const samp = device.createSampler({
    magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
    addressModeU: 'repeat', addressModeV: 'repeat'
  });
  const ms = performance.now() - t0;
  return {
    sandAlb: maps[0].createView(),
    sandNrm: maps[1].createView(),
    rockAlb: maps[2].createView(),
    rockNrm: maps[3].createView(),
    samp,
    ms
  };
}
