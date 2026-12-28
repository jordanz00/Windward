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
  // mip of the first layer holds the sky gathered coarsely, for lighting things by it. Layers
  // 2 and 3 are the low cloud of those same two bakes, which only mirrors and that gathering read.
  const pano = device.createTexture({ size: [W, H, 4], mipLevelCount: 5, format: o.format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC | T.COPY_DST });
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
  const wxPass = passOf(wx), shadePass = passOf(shade), panoPass = [0, 1].map((i) => ({ colorAttachments: [i, i + 2].map((l) => ({ view: layer(l, 0), loadOp: 'load', storeOp: 'store' })) })), dimPass = passOf(layer(0, 4)), irrPass = passOf(layer(0, 3));
  let count = -1, todo = 0, tick = 0;
  const skyStrip = (enc, pass, pipe, ub, group, k) => {
    const p = enc.beginRenderPass(pass);
    p.setPipeline(pipe); p.setBindGroup(0, ub); p.setBindGroup(1, group);
    if (k) p.setBlendConstant([k, k, k, k]);
    p.draw(3); p.end();
  };
  return {
    view: pano.createView({ dimension: '2d-array' }), base: pano.createView({ dimension: '2d-array', mipLevelCount: 1 }), shade: shade, wx: wx, noise: noise, samp: samp, nSamp: samp, pano: pano, trans: transView,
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
        lutSun[0] = sx; lutSun[1] = sy; lutSun[2] = sz; lutSun[3] = cy;
        bakeLuts(sx, sy, sz, cy);
      }
      const first = count < 0;
      // The weather and its shadow drift a few centimetres a frame: every fourth frame is enough.
      if (first || (tick++ & 3) === 0) {
        skyStrip(enc, wxPass, pipes.weather, ub, groups[0]);
        skyStrip(enc, shadePass, pipes.cloudShadow, ub, groups[1]);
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
      if (first) for (const l of [0, 2]) enc.copyTextureToTexture({ texture: pano, origin: [0, 0, l] }, { texture: pano, origin: [0, 0, l + 1] }, [W, H, 1]);
      skyStrip(enc, dimPass, pipes.skyDim, ub, groups[3], first ? 1 : 0.15);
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
