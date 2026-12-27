// Persistent, world-space nearshore water. A depth-averaged finite-volume layer
// carries the bore and run-up everywhere; the local FLIP volume resolves the lip in 3D.
const COAST_TILE = 8;
const COAST_CELL = 1.25;
const COAST_SPRAY = 3072;

const COAST_GRID_WGSL = `
struct CoastGrid {
  origin: vec2<f32>,
  size: vec2<u32>,
  cell: f32,
  dt: f32,
  time: f32,
  amp: f32,
  heading: f32,
  wind: f32,
  speed: f32,
  frequency: f32,
  sources: u32,
  tick: u32,
  enabled: u32,
  pad: u32,
}
fn coastIndex(g: CoastGrid, ip: vec2<i32>) -> u32 {
  let p = vec2<u32>(clamp(ip, vec2<i32>(0), vec2<i32>(g.size) - 1));
  return p.y * g.size.x + p.x;
}
fn coastCoord(g: CoastGrid, xz: vec2<f32>) -> vec2<f32> {
  return (xz - g.origin) / g.cell - 0.5;
}
`;

function coastFluidWgsl() {
  return `${COAST_GRID_WGSL}
${OCEAN_TAP_WGSL}
@group(0) @binding(0) var<uniform> C: CoastGrid;
@group(0) @binding(1) var<storage, read> topo: array<vec4<f32>>; // bed, signed distance, seaward normal * exposure
@group(0) @binding(2) var<storage, read> src: array<vec4<f32>>; // h, hu, hv, h * air fraction
@group(0) @binding(3) var<storage, read_write> dst: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> tiles: array<vec2<u32>>;
@group(0) @binding(5) var fftOcean: texture_2d_array<f32>;
@group(0) @binding(6) var<storage, read> emitters: array<u32>;
struct CoastDrop { posLife: vec4<f32>, velSize: vec4<f32> }
@group(0) @binding(7) var<storage, read_write> drops: array<CoastDrop>;
const CG: f32 = 9.81;

fn velocity(q: vec4<f32>) -> vec2<f32> { return q.yz / max(q.x, 0.025); }
fn hydroCut(q: vec4<f32>, bed: f32, face: f32) -> vec4<f32> {
  let h = max(0.0, q.x + (bed - face));
  return vec4<f32>(h, q.yzw * (h / max(q.x, 1e-6)));
}
fn physicalFlux(q: vec4<f32>, n: vec2<f32>, un: f32) -> vec4<f32> {
  return q * un + vec4<f32>(0.0, n * (0.5 * CG * q.x * q.x), 0.0);
}
// Outward face flux with hydrostatic reconstruction. Free-surface elevation,
// not water depth, determines whether water can cross an uphill face.
fn faceFlux(q: vec4<f32>, bed: f32, r: vec4<f32>, rb: f32, n: vec2<f32>) -> vec4<f32> {
  let face = max(bed, rb);
  let a = hydroCut(q, bed, face);
  let b = hydroCut(r, rb, face);
  let ua = dot(velocity(a), n);
  let ub = dot(velocity(b), n);
  let jump = max(abs(ua) + sqrt(CG * a.x), abs(ub) + sqrt(CG * b.x));
  let flux = 0.5 * (physicalFlux(a, n, ua) + physicalFlux(b, n, ub) - jump * (b - a));
  return flux + vec4<f32>(0.0, n * (0.5 * CG * (q.x * q.x - a.x * a.x)), 0.0);
}

fn incident(xz: vec2<f32>, b: vec4<f32>, t: f32, gain: f32) -> vec4<f32> {
  // Phase-lock to shore.openWaveAt / islandShoreWave (C∞ cnoidal). Old Stokes-ish
  // incident fought the FLIP driver and smeared the bore under the "locked crest" claim.
  let cs = cos(C.heading);
  let sn = sin(C.heading);
  let rp = vec2<f32>(xz.x * cs - xz.y * sn, xz.x * sn + xz.y * cs);
  let swell = oceanTapArr(fftOcean, 0, rp / 180.0).y;
  let chop = oceanTapArr(fftOcean, 2, rp / 28.0).y;
  let exposure = length(b.zw);
  let normal = b.zw / max(exposure, 0.01);
  let sDist = b.y;
  let bed = b.x;
  let amp = max(C.amp, 0.25) * clamp(exposure, 0.55, 1.05);
  let spd = max(C.speed, 0.4);
  let frq = clamp(C.frequency, 0.5, 1.8);
  let D = clamp(-bed, 0.35, 6.0);
  let alongMod = 0.42 * sin(xz.x * 0.041 - xz.y * 0.033)
    + 0.28 * sin(xz.x * 0.073 + xz.y * 0.058 + 1.1)
    + 0.16 * sin(xz.x * 0.118 - xz.y * 0.092 + 2.4);
  let alongMod2 = -0.22 * sin(xz.x * 0.056 + xz.y * 0.047)
    + 0.18 * cos(xz.x * 0.089 - xz.y * 0.071);
  let k1 = 0.44 * frq;
  let w1 = sqrt(CG * k1 * tanh(min(k1 * max(D, 1.3), 6.0))) * spd;
  let grp = 0.78 + 0.24 * sin(0.065 * sDist + 0.16 * t + alongMod * 0.6);
  let a1 = 0.78 * amp * grp;
  let ph1 = k1 * sDist + alongMod + w1 * t;
  let k2 = 0.66 * frq;
  let w2 = sqrt(CG * k2 * tanh(min(k2 * max(D, 1.0), 6.0))) * spd;
  let a2 = 0.18 * amp;
  let ph2 = k2 * sDist + alongMod2 + w2 * t + 1.4;
  let shoal = smoothstep(18.0, 4.5, sDist) * smoothstep(-0.2, 2.2, sDist);
  let c1 = cos(ph1);
  let c2 = cos(ph2);
  let mCn = mix(1.38, 2.62, shoal);
  let raised = max(0.5 + 0.5 * c1, 1e-4);
  let cn = pow(raised, mCn);
  let etaSwell = a1 * (1.68 * cn - 0.50) + a2 * c2 * 0.42;
  let edge = smoothstep(25.0, 37.0, sDist);
  let etaNear = etaSwell + swell * 0.24;
  let ySpec = (swell + chop * 0.52) * clamp(mix(0.32, 1.12, clamp(C.amp, 0.0, 1.0)), 0.32, 1.12);
  let eta = clamp(mix(ySpec, ySpec * 0.28 + etaNear * 0.94, (1.0 - edge) * 0.88 + 0.12), -0.70, 1.85) * gain;
  let h = max(0.0, eta - bed);
  let local = max(-bed, 0.28);
  // Characteristic inflow from ∂η/∂t-style orbital (crest → shoreward).
  let dCn = mCn * pow(raised, mCn - 1.0) * (-0.5 * sin(ph1));
  let dEtaDt = -(a1 * 1.68 * dCn * w1 + a2 * w2 * c2 * 0.42) * gain;
  let un = mix(-eta * sqrt(CG / local), dEtaDt / max(sqrt(CG / local), 0.35), 0.55);
  return vec4<f32>(h, normal * un * h, 0.0);
}

@compute @workgroup_size(8, 8)
fn advanceCoast(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) loc: vec3<u32>) {
  let p = vec2<i32>(tiles[wg.x] + loc.xy);
  let i = coastIndex(C, p);
  let b = topo[i];
  if (b.y < -13.0 || b.y > 39.0 || b.x > 3.2) { return; }
  let xz = C.origin + (vec2<f32>(p) + 0.5) * C.cell;
  if (C.tick == 0u) {
    // Prime the incoming train, without initializing water on the dry beach.
    dst[i] = incident(xz, b, C.time, smoothstep(1.0, 12.0, b.y));
    return;
  }
  let ix = coastIndex(C, p + vec2<i32>(1, 0));
  let jx = coastIndex(C, p - vec2<i32>(1, 0));
  let iz = coastIndex(C, p + vec2<i32>(0, 1));
  let jz = coastIndex(C, p - vec2<i32>(0, 1));
  let q = src[i];
  let rx = src[ix]; let lx = src[jx];
  let rz = src[iz]; let lz = src[jz];
  if (b.y < 16.0 && max(max(rx.x, lx.x), max(rz.x, lz.x)) + q.x <= 0.0) {
    dst[i] = vec4<f32>(0.0);
    return;
  }
  let f = faceFlux(q, b.x, rx, topo[ix].x, vec2<f32>(1, 0))
        + faceFlux(q, b.x, lx, topo[jx].x, vec2<f32>(-1, 0))
        + faceFlux(q, b.x, rz, topo[iz].x, vec2<f32>(0, 1))
        + faceFlux(q, b.x, lz, topo[jz].x, vec2<f32>(0, -1));
  var a = q - f * (C.dt / C.cell);
  if (a.x < 1e-5) { a = vec4<f32>(0.0); }
  let v = velocity(a);
  let speed = length(v);
  let drag = 1.0 / (1.0 + C.dt * (0.16 + 0.22 * speed / max(a.x, 0.10)));
  a = vec4<f32>(a.x, a.yz * (drag * min(1.0, 6.0 / max(speed, 1e-4))), a.w);
  // Bore aeration from fluid compression and local Froude number, not a phase stripe.
  let div = (velocity(rx).x - velocity(lx).x + velocity(rz).y - velocity(lz).y) / (2.0 * C.cell);
  let fr = speed * inverseSqrt(CG * max(a.x, 0.05));
  let breaking = smoothstep(0.22, 1.35, -div) * smoothstep(0.32, 0.95, fr)
    * smoothstep(0.025, 0.16, a.x) * (1.0 - smoothstep(1.0, 2.4, a.x));
  a.w = clamp(a.w * exp(-0.66 * C.dt) + a.x * breaking * C.dt * 5.5, 0.0, a.x);
  if (b.y > 16.0) {
    let rim = smoothstep(16.0, 35.0, b.y);
    a = mix(a, incident(xz, b, C.time, 1.0), C.dt * rim * 5.5);
  }
  dst[i] = a;
}

fn coastRand(seed: u32) -> f32 {
  var h = (seed ^ (seed >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return f32((h ^ (h >> 16u)) & 65535u) / 65536.0;
}
@compute @workgroup_size(64)
fn advanceCoastSpray(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= ${COAST_SPRAY}u || C.sources == 0u) { return; }
  var d = drops[i];
  let dt = C.dt * 2.0;
  let air = vec2<f32>(cos(C.heading), sin(C.heading)) * C.wind;
  if (d.posLife.w > 0.0) {
    let mist = d.velSize.w < 0.0;
    let drag = select(0.65, 2.1, mist) * dt;
    let horiz = mix(d.velSize.xz, air * 0.58, drag);
    let vy = d.velSize.y - dt * select(CG, 3.8, mist);
    d.velSize = vec4<f32>(horiz.x, vy, horiz.y, d.velSize.w);
    d.posLife += vec4<f32>(d.velSize.xyz * dt, -dt);
    if (vy < 0.0) {
      let j = coastIndex(C, vec2<i32>(round(coastCoord(C, d.posLife.xz))));
      if (d.posLife.y < topo[j].x + src[j].x) { d.posLife.w = 0.0; }
    }
  } else {
    let seed = i * 713u + C.tick * 947u;
    let j = emitters[u32(coastRand(seed) * f32(C.sources))];
    let q = src[j];
    let aer = q.w / max(q.x, 0.04);
    let v = velocity(q);
    if (q.x > 0.10 && aer > 0.10 && length(v) > 0.66 && coastRand(seed + 13u) < aer * 0.23) {
      let p = vec2<f32>(f32(j % C.size.x), f32(j / C.size.x));
      let r = vec2<f32>(coastRand(seed + 9u), coastRand(seed + 37u));
      let xz = C.origin + (p + mix(vec2<f32>(0.12), vec2<f32>(0.88), r)) * C.cell;
      let mist = r.y > 0.65;
      let vv = v + (r - 0.5) * 2.0;
      let vy = 0.85 + r.x * 1.1 + min(length(v) * 0.45, 1.4);
      d.posLife = vec4<f32>(xz.x, topo[j].x + q.x + 0.06, xz.y, 0.25 + r.y * 0.55);
      d.velSize = vec4<f32>(vv.x, vy, vv.y, select(0.024 + r.x * 0.024, -0.095, mist));
    }
  }
  drops[i] = d;
}
`;
}

function makeCoastGrid(world) {
  // Scan the authored SDF rather than the camera's anchor list: lagoon,
  // disconnected islets and any new coast generated by a different seed qualify.
  let minX = world.res, minZ = world.res, maxX = -1, maxZ = -1;
  for (let z = 0; z < world.res; z++) for (let x = 0; x < world.res; x++) {
    if (Math.abs(world.data[(z * world.res + x) * 4 + 2]) > 40) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  if (maxX < 0) { minX = minZ = maxX = maxZ = 0; }
  const ox = world.org + minX * world.step - 4, oz = world.org + minZ * world.step - 4;
  const cells = (n) => Math.ceil((n * world.step + 8) / (COAST_CELL * COAST_TILE)) * COAST_TILE;
  const nx = cells(maxX - minX), nz = cells(maxZ - minZ);
  const topo = new Float32Array(nx * nz * 4), initial = new Float32Array(topo.length);
  const tiles = [], sources = [];
  for (let tz = 0; tz < nz; tz += COAST_TILE) for (let tx = 0; tx < nx; tx += COAST_TILE) {
    let hasWater = false;
    for (let z = tz; z < tz + COAST_TILE; z++) for (let x = tx; x < tx + COAST_TILE; x++) {
      const px = ox + (x + 0.5) * COAST_CELL, pz = oz + (z + 0.5) * COAST_CELL;
      const j = z * nx + x, i = j * 4;
      const bed = Math.max(-4, fieldSample(world, px, pz));
      const d = fieldSDist(world, px, pz);
      const dx = fieldSDist(world, px + 1, pz) - fieldSDist(world, px - 1, pz);
      const dz = fieldSDist(world, px, pz + 1) - fieldSDist(world, px, pz - 1);
      const exp = fieldShoreExp(world, px, pz) / Math.max(Math.hypot(dx, dz), 1e-3);
      topo.set([bed, d, dx * exp, dz * exp], i);
      initial[i] = Math.max(0, -bed);
      if (d >= -13 && d <= 39 && bed <= 3.2) hasWater = true;
      if (d > -5 && d < 14 && bed > -2.0 && bed < 0.8) sources.push(j);
    }
    if (hasWater) tiles.push(tx, tz);
  }
  return { ox, oz, nx, nz, topo, initial, tiles, sources };
}

async function createCoastFluid(device, world, oceanView) {
  const g = makeCoastGrid(world);
  const upload = (values, usage) => {
    const b = device.createBuffer({ size: Math.max(values.byteLength, 8), usage: usage | GPUBufferUsage.COPY_DST });
    if (values.length) device.queue.writeBuffer(b, 0, values);
    return b;
  };
  const S = GPUBufferUsage.STORAGE;
  const topo = upload(g.topo, S);
  const state = [upload(g.initial, S | GPUBufferUsage.COPY_SRC), upload(g.initial, S)];
  const tiles = upload(new Uint32Array(g.tiles), S);
  const sources = upload(new Uint32Array(g.sources), S);
  const spray = device.createBuffer({ size: COAST_SPRAY * 32, usage: S | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(spray, 0, new Float32Array(COAST_SPRAY * 8));
  const raw = new ArrayBuffer(64), f = new Float32Array(raw), u = new Uint32Array(raw);
  const uniforms = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  f[0] = g.ox; f[1] = g.oz; u[2] = g.nx; u[3] = g.nz; f[4] = COAST_CELL; u[12] = g.sources.length;
  const mod = device.createShaderModule({ code: coastFluidWgsl(), label: 'coast finite-volume fluid' });
  const errors = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(errors.map((e) => `${e.lineNum}: ${e.message}`).join('\n'));
  const make = (entryPoint) => device.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint } });
  const [step, stepSpray] = await Promise.all([make('advanceCoast'), make('advanceCoastSpray')]);
  const buf = (binding, buffer) => ({ binding, resource: { buffer } });
  const groups = state.map((s, i) => device.createBindGroup({ layout: step.getBindGroupLayout(0), entries: [
    buf(0, uniforms), buf(1, topo), buf(2, s), buf(3, state[1 - i]), buf(4, tiles), { binding: 5, resource: oceanView }
  ] }));
  const sprayGroup = device.createBindGroup({ layout: stepSpray.getBindGroupLayout(0), entries: [
    buf(0, uniforms), buf(1, topo), buf(2, state[0]), buf(6, sources), buf(7, spray)
  ] });
  let tick = 0, enabled = false;
  const stepPass = { label: 'world shoreline flow and spray' };
  const tileCount = g.tiles.length / 2;
  const coastStats = { tick: 0, tiles: tileCount, grid: [g.nx, g.nz], cell: COAST_CELL, spray: COAST_SPRAY };
  function encode(enc, time, dt, controls, on) {
    if (!on && !enabled) return;
    enabled = on;
    // Two substeps at most 25 ms each; for h <= 6.0 and |v| <= 6 m/s,
    // the 2D sum CFL stays below 0.5. The frame loop already caps wall dt.
    // Keep the full island grid; only pace spray (not cell size) for M1 FPS.
    // Under dyn pace ≥1 with small dt: one physics substep + dt=0 identity copy
    // so state[0] stays the consumer buffer without a second flux solve.
    const capped = Math.min(dt, 0.05);
    const pace = (controls && controls.pace) | 0;
    const oneStep = pace >= 1 && capped <= 0.02 && tick !== 0;
    f[5] = oneStep ? capped : capped * 0.5; f[6] = time;
    f[7] = Math.min(1.8, Math.max(0, controls.amp));
    f[8] = controls.heading; f[9] = controls.wind;
    f[10] = Math.max(0.4, controls.speed); f[11] = Math.min(1.8, Math.max(0.5, controls.frequency));
    u[13] = tick; u[14] = on ? 1 : 0;
    device.queue.writeBuffer(uniforms, 0, raw);
    if (!on || !tileCount || dt <= 0) return;
    const pass = enc.beginComputePass(stepPass);
    pass.setPipeline(step);
    // Two substeps leave the latest field in state[0] (coastFluid.state / spray src).
    // Tick 0 primes the incident train on both passes (same uniforms.tick).
    pass.setBindGroup(0, groups[0]); pass.dispatchWorkgroups(tileCount);
    if (oneStep) {
      f[5] = 0;
      device.queue.writeBuffer(uniforms, 0, raw);
      pass.setBindGroup(0, groups[1]); pass.dispatchWorkgroups(tileCount);
    } else {
      pass.setBindGroup(0, groups[1]); pass.dispatchWorkgroups(tileCount);
    }
    // Spray every other tick — mist persists visually; halves emitter compute on Metal.
    if (tick !== 0 && (tick & 1) === 1) {
      pass.setPipeline(stepSpray);
      pass.setBindGroup(0, sprayGroup);
      pass.dispatchWorkgroups(COAST_SPRAY / 64);
    }
    pass.end();
    tick++;
  }
  return { encode, uniforms, topo, state: state[0], spray,
    stats: () => { coastStats.tick = tick; return coastStats; } };
}
