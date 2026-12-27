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
  const ssfrClear = [0, 0, 0, 0];
  let ssfrSplatPass = null, ssfrThickPass = null;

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
  for (let i = 0; i < 4; i++) {
    shF[16 + i * 4] = waveAxis[i * 4]; shF[17 + i * 4] = waveAxis[i * 4 + 1];
    shF[18 + i * 4] = waveAxis[i * 4 + 2]; shF[19 + i * 4] = waveAxis[i * 4 + 3];
    shF[32 + i] = WAVES[i][4];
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
      ssfrSplatPass = {
        colorAttachments: [
          { view: ssfrZViewA, loadOp: 'clear', storeOp: 'store', clearValue: ssfrClear },
          { view: ssfrAViewA, loadOp: 'clear', storeOp: 'store', clearValue: ssfrClear }
        ],
        depthStencilAttachment: { view: ssfrDepthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' }
      };
      ssfrThickPass = {
        colorAttachments: [{ view: ssfrTViewA, loadOp: 'clear', storeOp: 'store', clearValue: ssfrClear }]
      };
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
    if (!simLive || !ssfrBG || !ssfrZViewA || !ssfrSplatPass) return;
    const sp = enc.beginRenderPass(ssfrSplatPass);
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
    ssfrThickPass.colorAttachments[0].loadOp = redrawThick ? 'clear' : 'load';
    const tp = enc.beginRenderPass(ssfrThickPass);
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

  function getStats(out) {
    const o = out || {};
    const grid = o.grid && o.grid.length === 3 ? o.grid : (o.grid = [0, 0, 0]);
    const ssfrRes = o.ssfrRes && o.ssfrRes.length === 2 ? o.ssfrRes : (o.ssfrRes = [0, 0]);
    const domain = o.domainMeters && o.domainMeters.length === 3 ? o.domainMeters : (o.domainMeters = [0, 0, 0]);
    const anchor = o.anchor && o.anchor.length === 2 ? o.anchor : (o.anchor = [0, 0]);
    grid[0] = preset.gx; grid[1] = preset.gy; grid[2] = preset.gz;
    ssfrRes[0] = ssfrW; ssfrRes[1] = ssfrH;
    domain[0] = lu; domain[1] = FLUID_LY; domain[2] = lv;
    anchor[0] = +curAnchor.x.toFixed(1); anchor[1] = +curAnchor.z.toFixed(1);
    o.quality = preset.name;
    o.particles = preset.particles;
    o.sprayParticles = preset.spray;
    o.pRad = preset.pRad;
    o.cells = preset.gx * preset.gy * preset.gz;
    o.jacobiIters = preset.iters;
    o.ssfrEffPace = effPace;
    o.ssfrPolish = !skipPolishBlur;
    o.ssfrActive = !!(simLive && preset.particles > 0 && ssfrBG);
    o.simLive = !!simLive;
    o.shoreAnchors = world.shoreAnchors ? world.shoreAnchors.length : 0;
    return o;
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
