// Terrain, mesh, grass, and shadow WGSL.
// Assembled by shaderCode. The WGSL text is the same shader the page already compiled.
function shaderGeoWgsl(c) {
  const res = c.res, span = c.span, wgrid = c.wgrid, samples = c.samples;
  const texel = c.texel, edgeGain = c.edgeGain, deferred = c.deferred, aces = c.aces;
  return `// Two rotated taps break the repeat of a tiling bake. Derivatives stay in the fragment stage.
fn pbrAnti(tex: texture_2d<f32>, uv: vec2<f32>) -> vec4<f32> {
  let a = textureSample(tex, pbrSamp, uv);
  let uvB = vec2<f32>(uv.y, -uv.x) * 1.37 + vec2<f32>(0.19, 0.41);
  let b = textureSample(tex, pbrSamp, uvB);
  let w = smoothstep(0.34, 0.7, n2(uv * 0.09));
  return mix(a, b, w * 0.55);
}
fn pbrTri(tex: texture_2d<f32>, n: vec3<f32>, p: vec3<f32>, scale: f32) -> vec4<f32> {
  var w = pow(abs(n), vec3<f32>(4.0));
  w = w / max(w.x + w.y + w.z, 1e-4);
  let x = pbrAnti(tex, p.zy * scale);
  let y = pbrAnti(tex, p.xz * scale);
  let z = pbrAnti(tex, p.xy * scale);
  return x * w.x + y * w.y + z * w.z;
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
  // Past the reach of the grass and leaf litter the open ground is low scrub: rounded clumps
  // with shaded gaps. Without it the interior is one flat olive wash from the air.
  let scrubK = (1.0 - sandy) * smoothstep(1.5, 3.2, in.world.y) * (1.0 - smoothstep(0.18, 0.34, slope)) * smoothstep(0.04, 0.24, foot);
  if (scrubK > 0.01) {
    let q = in.world.xz;
    let e = max(0.22, foot * 0.8);
    let k1 = sat(1.5 - foot * 1.1);
    let k2 = sat(1.5 - foot * 2.6);
    let s0 = n2(q * 0.62) * 0.62 + mix(0.19, n2(q * 1.9 + vec2<f32>(4.0, 9.0)) * 0.38, k2);
    let sx = n2((q + vec2<f32>(e, 0.0)) * 0.62) * 0.62 + mix(0.19, n2((q + vec2<f32>(e, 0.0)) * 1.9 + vec2<f32>(4.0, 9.0)) * 0.38, k2);
    let sz = n2((q + vec2<f32>(0.0, e)) * 0.62) * 0.62 + mix(0.19, n2((q + vec2<f32>(0.0, e)) * 1.9 + vec2<f32>(4.0, 9.0)) * 0.38, k2);
    n = normalize(n + vec3<f32>(s0 - sx, 0.0, s0 - sz) / e * 1.5 * scrubK * k1);
    let kind = n2(q * 0.052 + vec2<f32>(2.0, 6.0));
    var scrub = mix(vec3<f32>(0.040, 0.078, 0.022), vec3<f32>(0.105, 0.135, 0.036), smoothstep(0.35, 0.75, kind));
    scrub = mix(scrub, vec3<f32>(0.150, 0.118, 0.052), smoothstep(0.70, 0.90, n2(q * 0.21 + vec2<f32>(8.0, 3.0))) * 0.55);
    scrub *= mix(0.85, 0.42 + 1.15 * smoothstep(0.22, 0.78, s0), k1);
    alb = mix(alb, scrub, scrubK * 0.78);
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
  // textureSample needs uniform control flow, so the maps are read for every terrain pixel.
  let sandTap = pbrAnti(sandAlb, in.world.xz * 0.48);
  let sandNm = pbrAnti(sandNrm, in.world.xz * 0.48).xyz * 2.0 - vec3<f32>(1.0);
  let rockTap = pbrTri(rockAlb, n, in.world, 0.62);
  let rockNm = pbrTri(rockNrm, n, in.world, 0.62).xyz * 2.0 - vec3<f32>(1.0);
  alb = mix(alb, alb * (0.58 + 0.62 * sandTap.rgb), sandy * 0.88);
  n = normalize(n + vec3<f32>(sandNm.x, 0.0, sandNm.y) * 0.72 * sandy);
  // Scrub covers the ground it grows on, so the rock map shows through it only in part.
  let rockK = (1.0 - sandy) * smoothstep(0.08, 0.42, slope + (1.0 - sandy) * 0.25) * (1.0 - 0.7 * scrubK);
  alb = mix(alb, alb * (0.55 + 0.7 * rockTap.rgb), rockK * 0.9);
  n = normalize(n + vec3<f32>(rockNm.x, rockNm.z * 0.35, rockNm.y) * 0.55 * rockK);
  // Photorealism P0-B: shoreline silhouette / wet-sand meso on the baked sand.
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
  let matGloss = max(max(gloss, sat(1.0 - sandTap.a) * 0.24 * sandy), max(smoothstep(0.55, 0.88, slope) * 0.04 * (1.0 - sandy), sat(1.0 - rockTap.a) * 0.16 * rockK));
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
  // Phase 1: terrain routes through Material presets. Sand and rock maps are baked at load.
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
  let meshRockTap = pbrTri(rockAlb, n, in.world, 0.85);
  let meshRockNm = pbrTri(rockNrm, n, in.world, 0.85).xyz * 2.0 - vec3<f32>(1.0);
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
    // Only sunlight that reaches the crown warms it. Under cloud and after dusk it stays olive.
    let sunFace = sat(dot(n, F.sunDir)) * smoothstep(0.0, 0.12, F.sunTrue.y) * sat(cloudShade(in.world.xz, in.world.y) * 1.25 - 0.1);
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
      alb = mix(alb, alb * (0.52 + 0.78 * meshRockTap.rgb), 0.82);
      n = normalize(n + vec3<f32>(meshRockNm.x, meshRockNm.z * 0.4, meshRockNm.y) * 0.7);
      gloss = 0.02 + salt * 0.08 + 0.03 * F.wx.y + (1.0 - meshRockTap.a) * 0.06;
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
fn foamGrey() -> f32 { return smoothstep(0.45, 0.85, max(sat(F.mood.y), sat(F.wx.x))); }
fn foamShade(N: vec3<f32>, cover: f32, sunLit: f32, hemi: vec3<f32>) -> vec3<f32> {
  let ndl = sat(dot(N, F.sunDir) * 0.62 + 0.38);
  // Warm grey bubble scatter — chalk 0.94 reads as soap foam under MagIC eyes.
  let alb = vec3<f32>(0.78, 0.82, 0.80);
  // Foam is a white diffuser, so shade is lit by the whole sky. hemi carries a gain of about
  // 1.7 for the water body; this takes it back out.
  // Under a closed or raining deck the sky that lights foam is the grey one, and little of
  // the sun is left to scatter through it.
  let grey = foamGrey();
  let sky = hemi * mix(0.56, 0.22, grey);
  let sun = F.sunCol * ndl * mix(mix(0.55, 0.25, grey), 1.08, sunLit);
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
  let ms = foamCol * mix(0.74 + 0.10 * sunLit, 0.42 + 0.38 * sunLit, foamGrey()) * vec3<f32>(0.82, 0.98, 0.94);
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
  // Past the edge of the water mesh this strip is all that is left of the sea. It takes the
  // mesh's own far shading, or the join draws a bright line along the horizon.
  let nF = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), 0.42));
  let ndv = max(dot(nF, V), 0.02);
  let rough = clamp(0.014 + sat(F.mat.x) * 0.055 + 0.012 + band.w * 0.06 + 0.004, 0.012, 0.18);
  let fres = waterFresnel(ndv, rough);
  let reflK = sat(F.mat.y);
  let reflN = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), N, 0.42) + vec3<f32>(toCam.x, 0.0, toCam.y) * 0.045);
  var Rd = reflect(-V, reflN);
  Rd.y = abs(Rd.y) * 0.38 + max(Rd.y, 0.0) * 0.62;
  Rd = normalize(Rd);
  var reflCol = mix(skyReflect(Rd), skyDim(Rd), 0.6) * reflK;
  reflCol = mix(reflCol, hazeColor(Rd), band.z * 0.28) * mix(1.0, 0.78, 0.35);
  let crest = smoothstep(0.5, 0.18, S.jac);
  let grain = n2(xz * 0.11 + vec2<f32>(F.time * 0.04, 0.0));
  let foam = sat(crest - 0.55) * smoothstep(0.42, 0.78, grain) * seaFade(distS)
    * max(F.mood.w, 0.0) * calm * (1.0 - smoothstep(0.4, 1.8, foot)) * (1.0 - band.z * 0.7);
  let cs = cloudShade(xz, 0.0);
  let wb = waterBody(cs);
  var base = mix(wb.deep, waterColumn(wb.deep * 0.15, 8.0, cs, 0.0, wb), sat(F.mat.w));
  base = mix(base, vec3<f32>(0.94, 0.95, 0.92) * F.day.rgb, foam * 0.4);
  var col = mix(base, reflCol, fres * reflK * (1.0 - foam * 0.62));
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
}`;
}
