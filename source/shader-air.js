// Sky, air, cloud, drop, and post WGSL.
// Assembled by shaderCode. The WGSL text is the same shader the page already compiled.
function shaderAirWgsl(c) {
  const res = c.res, span = c.span, wgrid = c.wgrid, samples = c.samples;
  const texel = c.texel, edgeGain = c.edgeGain, deferred = c.deferred, aces = c.aces;
  return `@fragment fn fsSky(in: SkyV) -> @location(0) vec4<f32> {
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

// The mean slope over a pixel's footprint, from the same moment mips. A single tap of a
// cascade smaller than the pixel it lands in is a lattice of dots across the far sea.
fn slopeMipMean(layer: i32, xz: vec2<f32>, size: f32, foot: f32) -> vec2<f32> {
  let texel = size / 128.0;
  let mip = clamp(log2(max(foot / texel, 1.0)), 0.0, 7.0);
  let m0 = i32(floor(mip));
  let m1 = min(m0 + 1, 7);
  // A coarse texel is the mean of the fine ones under it, so its centre sits half a step on.
  let c0 = vec2<f32>(texel * f32(1u << u32(m0)) - texel) * 0.5;
  let c1 = vec2<f32>(texel * f32(1u << u32(m1)) - texel) * 0.5;
  let g = mix(momTapArr(layer, xz - oceanVecWorld(c0, F.ctrl.w), size, m0).xy,
    momTapArr(layer, xz - oceanVecWorld(c1, F.ctrl.w), size, m1).xy, fract(mip));
  return oceanVecWorld(g, F.ctrl.w);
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

fn shapeSlope(xz: vec2<f32>, foot: f32) -> vec2<f32> {
  let close = 1.0 - smoothstep(180.0, 1800.0, length(xz - F.camPos.xz));
  let r = vec2<f32>(xz.x * 0.80 - xz.y * 0.60, xz.x * 0.60 + xz.y * 0.80);
  let b = slopeMipMean(10, r + vec2<f32>(37.0, 19.0), 113.0, foot);
  let bs = vec2<f32>(b.x * 0.80 + b.y * 0.60, -b.x * 0.60 + b.y * 0.80);
  return (slopeMipMean(10, xz, 180.0, foot) + bs * 0.28 * close) * mix(0.32, 1.12, sat(F.ctrl.x));
}
fn chopSlope(xz: vec2<f32>, pix: f32, foot: f32) -> vec2<f32> {
  let keep = 1.0 - smoothstep(0.16, 3.6, pix);
  if (keep <= 0.001) { return vec2<f32>(0.0); }
  let r = vec2<f32>(xz.x * 0.87 + xz.y * 0.49, -xz.x * 0.49 + xz.y * 0.87);
  let b = slopeMipMean(11, r + vec2<f32>(11.0, 5.0), 17.3, foot);
  let bs = vec2<f32>(b.x * 0.87 - b.y * 0.49, b.x * 0.49 + b.y * 0.87);
  return (slopeMipMean(11, xz, 28.0, foot) + bs * 0.48) * keep * mix(0.35, 1.15, sat(F.ctrl.x));
}
fn glintSlope(xz: vec2<f32>, foot: f32) -> vec2<f32> {
  return slopeMipMean(12, xz, 4.5, foot) * mix(0.45, 1.15, sat(F.ctrl.x));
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

fn depthNormalAt(px: vec2<i32>, o: vec3<f32>) -> vec3<f32> {
  let lim = vec2<i32>(F.res) - vec2<i32>(1);
  let pxR = min(px + vec2<i32>(1, 0), lim);
  let pxU = min(px + vec2<i32>(0, 1), lim);
  let r = worldAt(vec2<f32>(pxR) + 0.5, textureLoad(sceneDepth, pxR, 0));
  let u = worldAt(vec2<f32>(pxU) + 0.5, textureLoad(sceneDepth, pxU, 0));
  return normalize(cross(r - o, u - o));
}
fn depthNormal(px: vec2<i32>, dep: f32) -> vec3<f32> {
  return depthNormalAt(px, worldAt(vec2<f32>(px) + 0.5, dep));
}

fn clipPx(clip: vec4<f32>) -> vec2<f32> {
  let ndc = clip.xy / max(clip.w, 1e-4);
  return vec2<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * F.res;
}

// One horizon march feeds both GTAO and the bent normal. A second depth walk
// for GTSO used to repeat the same taps on every land pixel.
struct GiSample {
  gi: vec4<f32>,
  bent: vec3<f32>,
  origin: vec3<f32>,
}
// Jimenez GTAO + screen-space bounce (SSGI). Horizon cosine on both sides of
// each slice (XeGTAO scalar, no spatial denoise — denoise would soften High).
fn giGather(px: vec2<i32>, dep: f32) -> GiSample {
  if (dep >= SKY_DEPTH) { return GiSample(vec4<f32>(0.0, 0.0, 0.0, 1.0), vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(0.0)); }
  let origin = worldAt(vec2<f32>(px) + 0.5, dep);
  let n = depthNormalAt(px, origin);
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
  return GiSample(vec4<f32>(bounce * 0.18, ao), bentN, origin);
}
fn gtao(px: vec2<i32>, dep: f32) -> f32 {
  return giGather(px, dep).gi.a;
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

fn gtsoFromBent(n: vec3<f32>, bentN: vec3<f32>, V: vec3<f32>, rough: f32) -> f32 {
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
// The sky a patch of water mirrors. Far off one pixel holds many facets, each sending its ray
// a little way off the mean. One sharp ray then picks out single texels of the baked cloud,
// and the sea is stippled with them. The spread grows with the pixel's footprint and roughness.
fn waterSky(world: vec3<f32>, R: vec3<f32>, rough: f32) -> vec3<f32> {
  let toW = world - F.camPos;
  let dist = max(length(toW), 0.1);
  let pix = dist * F.tanHalf * 2.0 / max(F.res.y, 1.0);
  let foot = pix / max(abs(toW.y) / dist, 0.05);
  let spread = smoothstep(0.15, 6.0, foot);
  let sharp = skyReflect(R);
  if (spread <= 0.001) { return sharp; }
  let up = normalize(vec3<f32>(R.x, max(R.y, 0.004), R.z));
  let side = normalize(cross(up, vec3<f32>(0.0, 1.0, 0.0)) + vec3<f32>(1e-4, 0.0, 0.0));
  let lift = cross(side, up);
  let r = (0.012 + rough * 0.6) * spread;
  var acc = sharp;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5707963 + 0.7853982;
    acc += skyReflect(normalize(up + side * (cos(a) * r) + lift * (sin(a) * r * 1.6)));
  }
  let soft = mix(acc * 0.2, skyDim(up), smoothstep(0.55, 1.0, spread) * 0.6);
  return mix(sharp, soft, smoothstep(0.0, 0.35, spread));
}
fn reflectStack(world: vec3<f32>, R: vec3<f32>, rough: f32, foamGate: f32) -> vec3<f32> {
  var reflCol = waterSky(world, R, rough);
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
  let mid = textureLoad(cloudTex, p, 0);
  // Above 1 the pixel is land in front of all cloud, and holds no history either.
  if (mid.a > 1.5) { return air; }
  // A small tent over the neighbours takes the last grain of the jittered march with it.
  let lim = vec2<i32>(textureDimensions(cloudTex)) - vec2<i32>(1);
  var c = mid * 0.4;
  for (var i = 0; i < 4; i++) {
    let s = 1 - (i & 2);
    let o = select(vec2<i32>(0, s), vec2<i32>(s, 0), (i & 1) == 0);
    let n = textureLoad(cloudTex, clamp(p + o, vec2<i32>(0), lim), 0);
    c += select(n, mid, n.a > 1.5) * 0.15;
  }
  return vec4<f32>(c.rgb * air.a + air.rgb, c.a * air.a);
}
struct VolHit { c: vec4<f32>, t: f32 }
// One march through a band of cloud, near to far. Clear air is crossed in long strides on the
// coarse density; on finding cloud it steps back and goes on in short ones, so a surface is
// met close to where it is and not half a stride inside. Steps grow with distance, as a pixel does.
fn volMarch(r: CloudRay, rd: vec3<f32>, tA: f32, tB: f32, nMax: i32, nLight: i32, jit: f32, ld: vec3<f32>, mu: f32, stormK: f32, sigK: f32, lightC: vec3<f32>, byMoon: bool, ice: bool) -> VolHit {
  var o: VolHit;
  o.c = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  o.t = tB;
  if (tB - tA < 0.001) { return o; }
  let qs = mix(1.7, 1.0, sat((F.cloudOct - 1.0) * 0.5));
  let least = (tB - tA) / (f32(nMax) * 0.6);
  // What the clear air between the eye and a cloud adds is the sky's own light, by its share.
  let airC = skyBlend(skyBase, nSamp, skyUV(vec3<f32>(rd.x, max(rd.y, 0.012), rd.z))).rgb;
  let span = 1.0 / (1.0 - exp(-min(sunDepth(r.h0, max(rd.y, 0.0)), vec3<f32>(20.0))) + 1e-4);
  var C = vec3<f32>(0.0);
  var Tr = 1.0;
  var tSum = 0.0;
  var inside = false;
  var clear = 0.0;
  var stride = max((0.030 + 0.0105 * tA) * qs * 2.0, least);
  var t = tA + jit * stride;
  for (var i = 0; i < 88; i++) {
    if (i >= nMax || t >= tB || Tr < 0.012) { break; }
    let dt = (0.030 + 0.0105 * t) * qs;
    let pm = cloudAt(r, rd, t);
    let w = wxAt(pm.xz);
    if (!ice && !cloudMay(w, pm.y)) {
      stride = max(dt * 2.6, least);
      t += stride;
      inside = false;
      continue;
    }
    if (!inside && !ice) {
      if (cloudDenW(pm, w, 0.0) <= 0.0) {
        stride = max(dt * 2.0, least);
        t += stride;
        continue;
      }
      inside = true;
      clear = stride * 1.05 + dt * 3.0;
      // Back over the whole stride, and a fresh start inside it. Without one, every ray meets
      // the cloud on the same shells and they show as level ridges.
      t = max(t - stride, tA) + jit * dt;
      continue;
    }
    var d = 0.0;
    if (ice) { d = cirrusDen(pm); }
    else {
      lightFine = 1.0 - smoothstep(5.0, 22.0, t);
      d = cloudDenW(pm, w, lightFine);
    }
    if (d <= 0.003) {
      clear -= dt;
      if (clear <= 0.0) { inside = false; }
      stride = dt;
      t += dt;
      continue;
    }
    clear = dt * 3.0;
    let tau = select(lightColumn(pm, ld, max(nLight, 2)) * sigK, d * 1.5, ice);
    let sunC = lightC * select(sunTLut(pm.y, F.sunTrue.y), vec3<f32>(1.0), byMoon);
    let Ls = cloudGlow(pm, w, ld, mu, tau, d, stormK, sunC) + boltAt(pm, d);
    let al = 1.0 - exp(-d * sigK * dt * select(1.0, 0.12, ice));
    let keep = pathKeep(t, r.h0, pm.y);
    C += Tr * al * (Ls * keep + airC * sat3((1.0 - keep) * span));
    tSum += Tr * al * t;
    Tr *= 1.0 - al;
    t += dt;
  }
  // The last percent is noise from where the march stopped, not a view through the cloud.
  let cover = 1.0 - Tr;
  let full = select(cover, 1.0, Tr < 0.02);
  if (cover > 1e-4) {
    C *= full / cover;
    o.t = tSum / cover;
  }
  o.c = vec4<f32>(C, 1.0 - full);
  return o;
}
// Last frame's cloud where this ray was then. A texel that was land has nothing to give.
fn cloudPast(uv: vec2<f32>) -> vec4<f32> {
  if (min(uv.x, uv.y) < 0.001 || max(uv.x, uv.y) > 0.999) { return vec4<f32>(0.0, 0.0, 0.0, -1.0); }
  let dim = vec2<i32>(textureDimensions(cloudTex));
  let p = uv * vec2<f32>(dim) - vec2<f32>(0.5);
  let base = vec2<i32>(floor(p));
  let f = fract(p);
  var acc = vec4<f32>(0.0);
  var ws = 0.0;
  for (var j = 0; j <= 1; j++) {
    for (var i = 0; i <= 1; i++) {
      let c = textureLoad(cloudTex, clamp(base + vec2<i32>(i, j), vec2<i32>(0), dim - vec2<i32>(1)), 0);
      if (c.a > 1.5) { continue; }
      let bw = mix(1.0 - f.x, f.x, f32(i)) * mix(1.0 - f.y, f.y, f32(j));
      acc += c * bw;
      ws += bw;
    }
  }
  if (ws < 0.2) { return vec4<f32>(0.0, 0.0, 0.0, -1.0); }
  return acc / ws;
}
@fragment fn fsCloudVol(in: SkyV) -> @location(0) vec4<f32> {
  let ukVol = underK();
  if (F.cloudOwn < 0.5 || ukVol > 0.92) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let rd = normalize(F.fwd + F.right * in.ndc.x * F.tanHalf * F.aspect + F.upv * in.ndc.y * F.tanHalf);
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = vec2<i32>(clamp(uv * F.res, vec2<f32>(0.0), F.res - 1.0));
  let dep = textureLoad(sceneDepth, px, 0);
  var farKm = C_FAR;
  if (dep < SKY_DEPTH) { farKm = length(worldAt(vec2<f32>(px) + 0.5, dep) - F.camPos) * 0.001; }
  let r = cloudRay(rd, farKm);
  let hiEye = r.h0 >= C_HIGH - 0.7;
  if (dep < SKY_DEPTH && r.tA >= farKm && !hiEye) { return vec4<f32>(0.0, 0.0, 0.0, 2.0); }
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  let nMax = i32(26.0 + 18.0 * cq);
  let nLight = i32(2.0 + cq);
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  // Storms: denser extinction so towers read thick; boltAt still lights from inside.
  let sigK = C_SIG * mix(1.0, 1.55, stormK);
  let byMoon = F.sunTrue.y < -0.16;
  let ld = select(F.sunTrue.xyz, F.moon.xyz, byMoon);
  let stormDim = mix(1.0, 0.7, stormK) * mix(1.0, 0.9, sat(F.wx.x));
  let lightC = select(F.disc.rgb * stormDim * mix(vec3<f32>(1.0), vec3<f32>(0.78, 0.84, 0.98), stormK), vec3<f32>(0.62, 0.72, 0.9) * F.astroB.w * 1.7, byMoon);
  let mu = dot(rd, ld);
  // Interleaved gradient noise, slid across the picture each frame, spreads the start of the
  // march. The blend with the last frames averages it away.
  let at = floor(in.clip.xy) + F.skyS.x * vec2<f32>(5.588238, 3.117);
  let jit = fract(52.9829189 * fract(dot(at, vec2<f32>(0.06711056, 0.00583715))));
  lightJit = fract(52.9829189 * fract(dot(at.yx + 17.0, vec2<f32>(0.06711056, 0.00583715))));
  var hit = volMarch(r, rd, r.tA, r.tB, nMax, nLight, jit, ld, mu, stormK, sigK, lightC, byMoon, false);
  if (hiEye) {
    let hi = cloudSlab(F.camPos.y, rd.y, (C_HIGH - 0.2) * 1000.0, (C_HIGH + 0.5) * 1000.0) * 0.001;
    let hA = max(hi.x, 0.0);
    let hB = min(hi.y, farKm);
    if (hi.y > 0.0 && hB > hA) {
      let b = volMarch(r, rd, hA, hB, 14, nLight, jit, ld, mu, stormK, sigK, lightC, byMoon, true);
      if (hA < r.tA || r.tB <= r.tA) { hit.c = vec4<f32>(b.c.rgb + b.c.a * hit.c.rgb, b.c.a * hit.c.a); }
      else { hit.c = vec4<f32>(hit.c.rgb + hit.c.a * b.c.rgb, hit.c.a * b.c.a); }
    }
  }
  let fade = 1.0 - smoothstep(0.22, 0.9, ukVol);
  let now = vec4<f32>(hit.c.rgb * max(F.lit.y, 0.0) * fade, mix(1.0, hit.c.a, fade));
  // Cloud is far off and slow, so most of a pixel can come from the frames before it. A flash
  // is not slow. Under load this pass skips frames, and last frame's camera is then not the
  // one the history was drawn with, so a turning view leans on it less.
  let was = F.prevVP * vec4<f32>(F.camPos + rd * min(hit.t, C_FAR) * 1000.0, 1.0);
  if (was.w <= 1e-4 || F.bolt.w > 0.004) { return now; }
  let huv = vec2<f32>(was.x / was.w * 0.5 + 0.5, 0.5 - was.y / was.w * 0.5);
  let past = cloudPast(huv);
  if (past.a < 0.0) { return now; }
  let slid = length((huv - uv) * F.res);
  let lean = mix(0.90, select(0.80, 0.35, F.dynPace > 0.5), sat(slid * 0.06));
  return mix(now, past, lean);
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
  // Open sky is asked about depth instead. There the air carries the cloud, and the edge of a
  // cloud is a change of transmittance that must blend, or it comes out as a staircase.
  let rayY = F.fwd.y + F.right.y * (uv.x * 2.0 - 1.0) * F.tanHalf * F.aspect + F.upv.y * (1.0 - uv.y * 2.0) * F.tanHalf;
  let open = rayY > 0.0 && textureLoad(sceneDepth, vec2<i32>(frag), 0) >= SKY_DEPTH;
  var acc = vec4<f32>(0.0);
  var wsum = 0.0;
  for (var oy = 0; oy <= 1; oy++) {
    for (var ox = 0; ox <= 1; ox++) {
      let at = clamp(base + vec2<i32>(ox, oy), vec2<i32>(0), lim);
      let tap = textureLoad(airTex, at, 0);
      let bw = mix(1.0 - f.x, f.x, f32(ox)) * mix(1.0 - f.y, f.y, f32(oy));
      var agree = exp(-abs(tap.a - centre.a) * 10.0);
      if (open) {
        let over = vec2<i32>((vec2<f32>(at) + 0.5) * F.res / vec2<f32>(dim));
        agree = select(0.0, 1.0, textureLoad(sceneDepth, over, 0) >= SKY_DEPTH);
      }
      let w = bw * agree;
      acc += tap * w;
      wsum += w;
    }
  }
  let air = select(centre, acc / max(wsum, 1e-4), wsum > 1e-3);
  return col * air.a + air.rgb;
}
// One pixel of the farther neighbor, only where the depth jumps. Flat sand is left alone.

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
      let gathered = giGather(px, dep);
      let gi = gathered.gi;
      // GTSO uses this same bent normal. Lighting no longer walks the horizons again.
      if (DEFERRED) {
        let g0 = textureLoad(gAlbedoTex, px, 0);
        let g1 = textureLoad(gNrmTex, px, 0);
        let nLit = octDecode(g1.xy);
        let world = gathered.origin;
        let V = normalize(F.camPos - world);
        let rough = clamp(1.0 - g1.z, 0.08, 1.0);
        let so = gtsoFromBent(nLit, gathered.bent, V, rough);
        let spec = max(lit - g0.rgb * 0.62, vec3<f32>(0.0));
        lit = lit - spec * (1.0 - so) * (1.0 - sat(g0.a));
      }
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
  // Sky and depth are not attachments of this pass. Sampling the colour or depth
  // attachment of the pass that is writing is a WebGPU hazard and left the canvas black.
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
  let lit = shadeWet(world, n, g0.rgb, g0.a, g1.z, g1.w);
  // Specular occlusion waits for the blit march, which already builds the bent normal.
  return vec4<f32>(lit, 1.0);
}

@fragment fn fsFsr(in: SkyV) -> @location(0) vec4<f32> {
  // AMD FSR 1: EASU-style edge adaptive upsample + RCAS sharpen. Default on; ?fsr=0 skips it.
  let outPx = in.clip.xy;
  let dst = vec2<f32>(max(F.postPad0, 1.0), max(F.postPad1, 1.0));
  let scale = vec2<f32>(textureDimensions(sceneTex)) / dst;
  let src = outPx * scale - vec2<f32>(0.5);
  let base = vec2<i32>(floor(src));
  let f = fract(src);
  let dim = vec2<i32>(textureDimensions(sceneTex)) - vec2<i32>(1);
  var acc = vec3<f32>(0.0);
  var wsum = 0.0;
  var lo = vec3<f32>(1.0);
  var hi = vec3<f32>(0.0);
  for (var oy = -1; oy <= 2; oy++) {
    for (var ox = -1; ox <= 2; ox++) {
      let sp = clamp(base + vec2<i32>(ox, oy), vec2<i32>(0), dim);
      let tap = textureLoad(sceneTex, sp, 0).rgb;
      let d = vec2<f32>(f32(ox), f32(oy)) - f;
      // EASU's Lanczos-2 polynomial. Its negative lobe is what keeps a leaf edge an edge.
      let r2 = min(dot(d, d), 4.0);
      let wB = 0.4 * r2 - 1.0;
      let wA = 0.25 * r2 - 1.0;
      let w = (1.5625 * wB * wB - 0.5625) * wA * wA;
      if (ox >= 0 && ox <= 1 && oy >= 0 && oy <= 1) { lo = min(lo, tap); hi = max(hi, tap); }
      acc += tap * w;
      wsum += w;
    }
  }
  // Ringing stops at the range of the four nearest pixels, as EASU clamps it.
  let col = clamp(acc / max(wsum, 1e-4), lo, hi);
  return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}

// is not a number is hidden too.
fn hidden(clip: vec4<f32>) -> bool {
  return !(clip.z < textureLoad(sceneDepth, vec2<i32>(clip.xy), 0));
}
`;
}
