// Underwater world: spectral-FFT caustics & volumetric god rays, variable procedural seabed,
// mossy boulder fields & ledges, organic multi-species coral reefs, semi-transparent swaying
// underwater vegetation (incl. long Abyssal Garden–look ferns, reimplemented) with wave-orbital
// physics, and benthic marine life. Preserves Windward FFT ocean — no second water system.

const UW_ROCK = 4, UW_CORAL = 8, UW_LEAF = 2;

const UNDERWATER_WGSL = `
// ---- Spectral wave-lens. uwLensWeb is the filament field shared by caustics and god rays.
// Samples oceanArr layers 1 (180m swell slope), 3 (28m chop slope), 5 (4.5m capillary slope).
struct UwWeb {
  web: f32,
  slopeLen: f32,
  fftLens: f32,
  ocnZ: f32,
  ocnW: f32,
  rx: f32,
  rz: f32,
}

fn uwLensWeb(xz: vec2<f32>, depth: f32) -> UwWeb {
  var o: UwWeb;
  let r = oceanRot(xz);
  let gCap = oceanTapArr(oceanArr, 5, r * (1.0 / 4.5));
  let gChp = oceanTapArr(oceanArr, 3, r * (1.0 / 28.0));
  let gOcn = oceanTapArr(oceanArr, 1, r * (1.0 / 180.0));
  // sunUnder refracts with 0.75 = 3/4, so the lateral shift is depth * slope * (1 - 3/4).
  let slope = gCap.xy * 0.62 + gChp.xy * 0.55 + gOcn.xy * 0.35;
  let refractOff = slope * clamp(depth, 0.15, 7.5) * 0.25;
  let rW = oceanRot(xz + refractOff);
  let t = F.time;
  let dir = vec2<f32>(cos(F.ctrl.w), sin(F.ctrl.w));
  let uq0 = vec2<f32>(dot(xz + refractOff, dir), dot(xz + refractOff, vec2<f32>(-dir.y, dir.x)));
  // Pitch stays at the shallow cell. It used to grow from 0.48 to 1.05 by 10 m.
  // Ridge width is a fixed fraction of the cell, so that growth turned the net
  // into metre-wide white bands: on the floor through uwCaustic, and on the
  // surface view through uwGodRays, which samples this same web. The exponents
  // below already stay 3.8 and 3.4; holding them did not hold the band width.
  // Holding the pitch left the two sine grids rectangular. Past 3.5 m those
  // rectangles are the flat cells under the shafts. The bend is zero below that,
  // so a shallow filament is the same sample.
  let cell = 0.48;
  let bend = smoothstep(3.5, 9.0, depth);
  let wobA = sin(dot(xz, vec2<f32>(0.23, 0.11)) + t * 0.17);
  let wobB = sin(dot(xz, vec2<f32>(-0.09, 0.27)) - t * 0.13);
  let wobC = sin(dot(xz, vec2<f32>(0.41, -0.19)) + wobA * 1.4);
  let uq = uq0 + vec2<f32>(wobA + wobC * 0.65, wobB - wobC * 0.45) * bend * 0.85;
  let pA = uq / (1.85 * cell) + gCap.xy * 0.45;
  let pB = vec2<f32>(uq.x * 0.82 - uq.y * 0.57, uq.x * 0.57 + uq.y * 0.82) / (1.42 * cell) + gChp.xy * 0.38;
  let w1 = abs(sin(pA.x * 3.1 + t * 1.15 + sin(pA.y * 2.6 - t * 0.85) * 0.95)
             + sin(pA.y * 3.3 - t * 0.95 + cos(pA.x * 2.4 + t * 0.72) * 0.92));
  let w2 = abs(sin(pB.x * 3.7 - t * 1.32 + cos(pB.y * 3.1 + t * 1.05) * 0.88)
             + sin(pB.y * 3.5 + t * 1.18 + sin(pB.x * 2.9 - t * 0.92) * 0.88));
  // Exponents stay 3.8 and 3.4. They used to fall to 1.9/1.7 by 11 m, which
  // filled the cells. Cell pitch no longer grows either: that was the remaining
  // way a ridge became a plate.
  let ridge1 = pow(sat(1.0 - w1 * 0.52), 3.8);
  let ridge2 = pow(sat(1.0 - w2 * 0.52), 3.4);
  o.web = sat(ridge1 * 0.75 + ridge2 * 0.65 + ridge1 * ridge2 * 1.65);
  o.slopeLen = length(slope);
  o.fftLens = sat(0.32 + gChp.w * 1.85 + gChp.z * 1.15 + gCap.w * 1.25 + length(gCap.xy) * 0.85);
  o.ocnZ = gOcn.z;
  o.ocnW = gOcn.w;
  o.rx = rW.x;
  o.rz = rW.y;
  return o;
}

// Returns (focused, web, slopeLen, chop+swell convergence).
fn uwWaveFocus(xz: vec2<f32>, depth: f32) -> vec4<f32> {
  let w = uwLensWeb(xz, depth);
  let rW = vec2<f32>(w.rx, w.rz);
  // Capillary slope derivative at the refracted point. The old center tap was the unrefracted sample.
  let eps = mix(0.11, 0.42, sat(depth / 12.0));
  let gC0 = oceanTapArr(oceanArr, 5, rW * (1.0 / 4.5));
  let gCx = oceanTapArr(oceanArr, 5, (rW + vec2<f32>(eps, 0.0)) * (1.0 / 4.5));
  let gCz = oceanTapArr(oceanArr, 5, (rW + vec2<f32>(0.0, eps)) * (1.0 / 4.5));
  let gCxz = oceanTapArr(oceanArr, 5, (rW + vec2<f32>(eps, eps)) * (1.0 / 4.5));
  let gCh = oceanTapArr(oceanArr, 3, rW * (1.0 / 28.0));
  let dSx = (gCx.x - gC0.x) / eps;
  let dSz = (gCz.y - gC0.y) / eps;
  // Jacobian of the refracted map. Focus is 1/|det J|, shared by floor caustics and shafts.
  let dSxz = (gCxz.x - gCz.x) / eps;
  let dSzx = (gCxz.y - gCx.y) / eps;
  let detJ = (1.0 + dSx) * (1.0 + dSz) - dSxz * dSzx;
  let jacFocus = sat((1.0 / max(abs(detJ), 0.18) - 1.0) * 0.55);
  let convCap = sat(0.45 * (-(dSx + dSz) * clamp(depth, 0.25, 4.5) * 0.32 + gC0.w * 1.45 + gC0.z * 0.85) + jacFocus * 0.35);
  let convChp = sat(gCh.w * 1.35 + gCh.z * 0.95);
  let convOcn = sat(w.ocnW * 1.1 + w.ocnZ * 0.7);
  let fftMod = 0.62 + 0.95 * convCap + 0.68 * convChp + 0.35 * convOcn;
  let focused = w.web * fftMod + pow(sat(convCap * 0.72 + convChp * 0.55), 1.8) * 0.65;
  return vec4<f32>(focused, w.web, w.slopeLen, convChp + convOcn * 0.5);
}

// Chromatically-dispersed spectral-FFT caustics (fixed sun projection sign: surf = p.xz + L.xz * d / L.y).
fn uwCaustic(p: vec3<f32>, foot: f32) -> vec3<f32> {
  let depth = max(-p.y, 0.04);
  if (F.sunDir.y < 0.03) { return vec3<f32>(0.0); }
  let L = sunUnder();
  // Trace UP along refracted sun ray to the water surface directly above
  let surf = p.xz + L.xz * (depth / max(L.y, 0.22));
  // Fade pitch matches the 0.48 m web. It used to grow to 0.95 by 9 m, which
  // kept a coarse net sharp. The web no longer coarsens, so neither does this.
  let cell = 0.38;
  let seen = sat(1.85 - foot / (0.34 * cell));
  var net = vec3<f32>(0.32, 0.36, 0.38);
  if (seen > 0.005) {
    // Chromatic dispersion: slightly different Snell refraction indices for R, G, B
    let disp = L.xz * clamp(depth, 0.15, 5.5) * 0.018 + vec2<f32>(0.022, -0.014) * clamp(depth * 0.35, 0.15, 1.1);
    let fR = uwWaveFocus(surf + disp, depth);
    let fG = uwWaveFocus(surf, depth);
    let fB = uwWaveFocus(surf - disp * 1.15, depth);
    var rgb = vec3<f32>(fR.x, fG.x, fB.x);
    // Crispness stays at the shallow filament. It used to fall to 0.95 by 10 m,
    // and pow() below 1 lifts the cell interiors into soft squares.
    let crisp = 1.42;
    rgb = pow(max(rgb, vec3<f32>(0.0)), vec3<f32>(crisp)) * mix(2.35, 1.15, sat(depth / 12.0));
    // Subtle iridescent turquoise-gold prism tint on bright caustic cusps
    let cusp = sat((fG.x - 0.55) * 1.6);
    rgb *= vec3<f32>(1.04, 1.02, 0.98) + vec3<f32>(-0.08, 0.04, 0.10) * cusp;
    rgb = min(rgb, vec3<f32>(3.4));
    net = mix(net, rgb, seen);
  }
  let lit = cloudShade(surf, 0.0);
  let day = smoothstep(0.02, 0.12, F.sunTrue.y);
  let moon = (1.0 - day) * smoothstep(0.04, 0.25, F.moon.y) * sat(F.astroB.w * 16.0);
  // Smooth focus ramp right under surface (0 -> 0.22m), then realistic Beer-Lambert depth decay.
  // Photorealism P0-C: gain 1.05 (was 1.18) so caustic * shade causK * present() UW lift
  // stays coherent with the surface Fresnel transmission window. FFT lens web unchanged.
  let rampIn = smoothstep(0.03, 0.24, depth);
  let depthAtt = exp(-depth * vec3<f32>(0.16, 0.068, 0.052));
  return net * depthAtt * (rampIn * lit * (day + moon * 0.32) * 1.05);
}

// ---- Volumetric underwater god rays (real FFT wave shafts + shadow occlusion + marine snow).
fn uwGodRays(rd: vec3<f32>, farIn: f32, jit: f32) -> vec3<f32> {
  if (F.sunDir.y < 0.03) { return vec3<f32>(0.0); }
  var farU = farIn;
  if (rd.y > 1e-4) {
    farU = min(farU, max(-F.camPos.y + 0.15, 0.1) / rd.y);
  }
  let endDist = min(farU, 34.0);
  if (endDist < 0.15) { return vec3<f32>(0.0); }
  let sr = sunUnder();
  let mu = dot(rd, sr);
  // Dual-lobe Mie forward scatter (bright radiant shafts toward sun, soft volumetric curtains across view)
  let mieFwd = hg(mu, 0.72) * 1.35;
  let mieSide = 0.28 + 0.72 * pow(sat(0.5 + 0.5 * mu), 2.6);
  let phase = mieSide + mieFwd * 0.85;
  let day = smoothstep(0.02, 0.12, F.sunTrue.y);
  let tNow = F.time;
  var acc = vec3<f32>(0.0);
  let N_STEPS = 22;
  let invN = 1.0 / f32(N_STEPS);
  // Quadratic step distribution: dense detail near camera, long smooth shafts farther out
  for (var i = 0; i < 22; i++) {
    let f0 = f32(i) * invN;
    let f1 = f32(i + 1) * invN;
    let t0 = endDist * (0.28 * f0 + 0.72 * f0 * f0);
    let t1 = endDist * (0.28 * f1 + 0.72 * f1 * f1);
    let dt = t1 - t0;
    let t = mix(t0, t1, jit);
    let p = F.camPos + rd * t;
    let deep = max(-p.y, 0.04);
    let sxz = p.xz + sr.xz * (deep / max(sr.y, 0.22));
    // Same filament field as the caustic web. 0.66 is the shallow shaft scale.
    // It is not raised to buy back the light the filled cells used to add at depth.
    let lens = uwLensWeb(sxz, deep);
    let shaft = pow(sat(lens.web), 1.75) * lens.fftLens * 0.66;
    // Same focused field as uwCaustic. The locked web curve and 0.66 gain stay.
    let focus = uwWaveFocus(sxz, deep);
    let shaftShared = shaft * mix(0.78, 1.16, sat(focus.x));
    let beam = smoothstep(0.14, 0.92, shaftShared);
    // Terrain/cliff/reef shadow occlusion + clouds (sampled every step — fast single depth compare)
    let sh = sunShadow(p) * cloudShade(sxz, 0.0);
    // Two-way Beer-Lambert spectral absorption: surface-to-point + point-to-eye
    let colAtt = exp(-deep * vec3<f32>(0.24, 0.068, 0.044) / max(sr.y, 0.24)
                     - t * vec3<f32>(0.11, 0.036, 0.028));
    // Subtle sunlit particulate / marine snow catching the shaft
    let drift = p * vec3<f32>(1.65, 1.25, 1.65) + vec3<f32>(tNow * 0.09, -tNow * 0.04, tNow * 0.06);
    let snowCell = n3(drift * 2.4);
    let snow = smoothstep(0.76, 0.94, snowCell) * smoothstep(18.0, 2.0, t) * 0.65;
    let scatterK = (0.12 + beam * 1.18 + snow * (0.4 + beam)) * sh;
    // Slight warm-aqua near surface -> vivid luminous cyan deeper
    let beamTint = mix(vec3<f32>(0.82, 1.04, 1.00), vec3<f32>(0.36, 0.86, 0.98), sat(deep / 9.0));
    // TideGlass sea-cave silhouette pocket + enterable chamber (CX=202). God-ray
    // boost tracks the deferred mesh / island lip; Y band covers swim-in floor.
    var caveK = exp(-((p.x - 204.0) * (p.x - 204.0) + (p.z - 55.0) * (p.z - 55.0)) / 280.0);
    caveK *= smoothstep(2.5, -0.2, p.y) * smoothstep(-8.5, -1.2, p.y);
    // P0-C: shaft scatter 0.048 (was 0.056) — god-ray energy tracks caustic peak vs present().
    acc += F.sunCol * beamTint * colAtt * scatterK * phase * dt * 0.048 * (1.0 + 0.58 * caveK);
  }
  return acc * day;
}

// ---- Procedural, variable seabed biome synthesizer (sand, ripples, silt, gravel/rubble, rock shelves, moss).
struct UwSeabed {
  alb: vec3<f32>,
  nrm: vec3<f32>,
  rough: f32,
  dbg: vec3<f32>,
}

fn uwSeabedShade(wp: vec3<f32>, nIn: vec3<f32>, slope: f32, foot: f32, albIn: vec3<f32>) -> UwSeabed {
  let q = wp.xz;
  let depth = max(-wp.y, 0.0);
  // Domain-warped multi-scale biome coordinates so transitions form natural beds, channels, & aprons
  let warp = vec2<f32>(
    n2(q * 0.034 + vec2<f32>(5.3, 1.7)) - 0.5,
    n2(q * 0.034 + vec2<f32>(13.1, 8.9)) - 0.5
  ) * 14.0;
  let bq = q + warp;
  // 0.28/m is a 3.6 m square. Cobbles hide it up close. In the mid-ground the
  // pebbles alias away and that one axis-aligned cell is the flat light-blue
  // rectangle. Above 3 m the sample is the original one.
  let deepB = smoothstep(3.0, 8.0, depth);
  let macroA0 = n2(bq * 0.045 + vec2<f32>(2.1, 4.7));
  let macroB0 = n2(bq * 0.095 + vec2<f32>(9.4, 3.2));
  let macroAr = n2(vec2<f32>(bq.y * 0.040 - bq.x * 0.025, bq.x * 0.030 + bq.y * 0.038) + vec2<f32>(1.2, 8.8));
  let macroBr = n2(vec2<f32>(bq.x * 0.070 + bq.y * 0.050, -bq.x * 0.038 + bq.y * 0.082) + vec2<f32>(4.0, 2.2));
  let macroA = mix(macroA0, macroA0 * 0.45 + macroAr * 0.55, deepB);
  let macroB = mix(macroB0, macroB0 * 0.45 + macroBr * 0.55, deepB);
  let mid0 = n2(q * 0.28 + vec2<f32>(1.3, 7.6));
  let midR = n2(vec2<f32>(q.y * 0.22 - q.x * 0.16, q.x * 0.19 + q.y * 0.24) + vec2<f32>(5.5, 1.4));
  let midN = mix(mid0, mid0 * 0.35 + midR * 0.65, deepB);
  // Two crossed octaves, about 0.3 m. One n2 at 1.45/m was a 0.7 m square lattice
  // aligned to the world axes, and it is the grain the deep silt and rock ride on
  // after the sand ripples have faded. That lattice read as checked boxes.
  let fineA = n2(q * 3.6 + vec2<f32>(6.2, 2.8));
  let fineB = n2(vec2<f32>(q.y * 2.9 - q.x * 1.1, q.x * 2.4 + q.y * 1.6) + vec2<f32>(1.7, 8.4));
  let fineN = fineA * 0.58 + fineB * 0.42;
  let microN = n2(q * 6.8 + vec2<f32>(3.1, 9.4));
  let nearK = sat(1.65 - foot * 16.0);

  // Biome weights driven by depth, slope, and domain-warped substrate noise.
  // Organic sand/silt basins are first-class (not leftover after rock); rock shelves
  // and soft sediment transition continuously — no harsh noise-rubble floors.
  // Sediment province mirrors heightfield seaFloorSediment character (macro basins).
  let sedProv = smoothstep(0.38, 0.64, (1.0 - macroA) * 0.55 + macroB * 0.25 + midN * 0.20);

  // 1) Rock shelves / submarine limestone & basalt ledges (slopes, drop-offs, & patchy reef rock plates)
  let rockPatch = smoothstep(0.58, 0.82, macroA * 0.68 + macroB * 0.32) * smoothstep(0.65, 2.2, depth) * (1.0 - sedProv * 0.72);
  let rockW = sat(smoothstep(0.13, 0.34, slope) * 1.05 + rockPatch * 0.75) * (1.0 - sedProv * 0.55);

  // 2) Coral rubble & pebble gravel aprons (margins of rock shelves — thinner, transition only)
  let gravelBand = smoothstep(0.40, 0.68, macroB * 0.65 + midN * 0.35) * (1.0 - rockW * 0.55) * (1.0 - sedProv * 0.45);
  let gravelW = sat(gravelBand * (0.32 + 0.48 * smoothstep(0.05, 0.18, slope) + 0.22 * smoothstep(0.5, 4.0, depth)));

  // 3) Fine marine silt (calmer troughs and deeper basins — soft organic beds)
  let siltW = sat((smoothstep(2.0, 7.5, depth) * 0.85 + sedProv * 0.55)
    * smoothstep(0.28, 0.72, 1.0 - macroA) * (1.0 - rockW) * (1.0 - gravelW * 0.4));

  // 4) Smooth & rippled coral sand (sunlit channels, beaches, and open sediment basins)
  let sandW = sat(max(1.0 - max(rockW, max(gravelW * 0.85, siltW * 0.70)), sedProv * 0.85 * (1.0 - rockW)));

  // 5) Benthic sea moss / turf algae / crustose coralline algae encrusting rock shelves & cobbles
  let mossPatch = smoothstep(0.38, 0.72, n2(bq * 0.14 + vec2<f32>(17.3, 4.1)) * 0.65 + midN * 0.35);
  let mossW = sat((rockW * 0.82 + gravelW * 0.42) * mossPatch * smoothstep(0.35, 1.4, depth) * smoothstep(14.0, 4.0, depth));
  let corallineW = sat(rockW * smoothstep(0.58, 0.82, n2(q * 0.42 + vec2<f32>(21.0, 9.0))) * smoothstep(0.6, 2.2, depth));

  var n = nIn;
  var alb = albIn;

  // --- Sand & asymmetrical wave-aligned sand ripples (two intersecting sets + sparkle flecks)
  let rDir1 = vec2<f32>(0.93, 0.36);
  let rDir2 = vec2<f32>(0.68, -0.73);
  let rWarp = n2(q * 0.35) * 4.5 + n2(q * 1.4 + vec2<f32>(3.1, 1.2)) * 1.3;
  let ph1 = dot(q, rDir1) * 15.5 + rWarp;
  let ph2 = dot(q, rDir2) * 24.0 + rWarp * 0.7;
  let ripAmp = sandW * nearK * smoothstep(11.0, 1.2, depth) * (0.45 + 0.55 * smoothstep(0.25, 0.65, macroB));
  // Asymmetrical wave-ripple profile (steeper lee face)
  let ripCrest = sin(ph1) + 0.32 * sin(ph1 * 2.0 + 0.6) + 0.25 * sin(ph2);
  let ripDeriv = cos(ph1) + 0.64 * cos(ph1 * 2.0 + 0.6);
  n = normalize(n + vec3<f32>(rDir1.x * ripDeriv + rDir2.x * cos(ph2) * 0.22, 0.0, rDir1.y * ripDeriv + rDir2.y * cos(ph2) * 0.22) * 0.26 * ripAmp);
  let sandWarm = mix(vec3<f32>(0.76, 0.71, 0.56), vec3<f32>(0.60, 0.56, 0.44), smoothstep(0.2, 0.85, midN));
  // Brighter sunlit coral sand on crests, cooler shell-flecked sand in troughs
  var sandCol = sandWarm * (0.90 + 0.14 * ripCrest * ripAmp);
  let shellFleck = smoothstep(0.76, 0.90, microN);
  sandCol = mix(sandCol, vec3<f32>(0.92, 0.88, 0.78), shellFleck * 0.38 * nearK);

  // --- Fine marine silt (soft pale ochre-olive-grey)
  let siltCol = mix(vec3<f32>(0.36, 0.40, 0.34), vec3<f32>(0.48, 0.49, 0.40), midN) * (0.88 + 0.22 * fineN);

  // --- Coral rubble & pebble gravel (cellular multi-size cobbles + relief normals)
  // 3.8/m is a 26 cm cobble. Past 4 m the sand ripples are gone and those cobbles
  // read as rounded squares, so the pitch tightens to a pebble.
  let gScale = mix(3.8, 9.5, smoothstep(4.0, 9.0, depth));
  let pq1 = q * gScale;
  let pc1 = floor(pq1);
  let pf1 = pq1 - pc1;
  var minD = 9.0;
  var pId = 0.0;
  var pGrad = vec2<f32>(0.0);
  if (gravelW > 0.02 && nearK > 0.04) {
    for (var j = -1; j <= 1; j++) {
      for (var i = -1; i <= 1; i++) {
        let g = vec2<f32>(f32(i), f32(j));
        let h = hash22(pc1 + g);
        let dv = g + 0.15 + 0.7 * h - pf1;
        let d = dot(dv, dv);
        if (d < minD) {
          minD = d;
          pId = hash21(pc1 + g + vec2<f32>(11.0, 5.0));
          pGrad = dv;
        }
      }
    }
    let dome = smoothstep(0.45, 0.05, sqrt(minD));
    n = normalize(n - vec3<f32>(pGrad.x, 0.0, pGrad.y) * dome * gravelW * nearK * 1.45);
  }
  let pebA = mix(vec3<f32>(0.64, 0.59, 0.49), vec3<f32>(0.34, 0.33, 0.30), smoothstep(0.25, 0.75, pId));
  let pebB = mix(pebA, vec3<f32>(0.58, 0.44, 0.38), smoothstep(0.72, 0.94, pId) * 0.65);
  let rubbleGap = smoothstep(0.22, 0.52, sqrt(minD));
  let gravelCol = pebB * mix(1.08, 0.66, rubbleGap * nearK);

  // --- Rocky submarine shelves, terraced limestone strata, and fracture cracks
  let strata = sin(wp.y * 6.5 + n2(q * 0.65) * 4.2 + midN * 2.0);
  let ledgeStep = smoothstep(-0.35, 0.45, strata);
  // Warped. A single n2 at 1.65/m draws the 0.5 contour as a square cell network.
  var cq = vec2<f32>(q.x * 1.2 + q.y * 1.15, -q.x * 0.85 + q.y * 1.35);
  cq += vec2<f32>(n2(q * 0.5), n2(q * 0.5 + vec2<f32>(3.3, 6.1))) * 1.8;
  let crack = smoothstep(0.06, 0.0, abs(n2(cq + vec2<f32>(wp.y * 0.8, 0.0)) - 0.5));
  let rockBase = mix(vec3<f32>(0.22, 0.25, 0.26), vec3<f32>(0.42, 0.41, 0.36), ledgeStep * 0.7 + fineN * 0.3);
  let rockCol = rockBase * (0.72 + 0.42 * fineN) * (1.0 - crack * 0.48);
  if (rockW > 0.02) {
    // Rotated and warped. The old shelf sample was an axis-aligned lattice, so
    // normals caught the light as a square grid once the floor was deep enough for rock.
    var rq = vec2<f32>(q.x * 1.55 + q.y * 1.35, -q.x * 1.15 + q.y * 1.72);
    rq += vec2<f32>(n2(q * 0.41 + vec2<f32>(2.2, 7.1)), n2(q * 0.41 + vec2<f32>(8.4, 1.3))) * 1.7;
    rq += vec2<f32>(wp.y * 1.1, 0.0);
    let r0 = n2(rq);
    let rx = n2(rq + vec2<f32>(0.18, 0.0)) - r0;
    let rz = n2(rq + vec2<f32>(0.0, 0.18)) - r0;
    n = normalize(n + vec3<f32>(-rx * 1.9, (ledgeStep - 0.5) * 0.45, -rz * 1.9) * rockW * (0.65 + 0.55 * nearK));
  }

  // Blend substrate albedos
  let wSum = max(sandW + siltW + gravelW + rockW, 1e-3);
  alb = (sandCol * sandW + siltCol * siltW + gravelCol * gravelW + rockCol * rockW) / wSum;

  // --- Benthic sea moss / olive-emerald turf algae + pink/mauve crustose coralline algae
  let mossCol = mix(vec3<f32>(0.07, 0.24, 0.10), vec3<f32>(0.18, 0.36, 0.13), fineN * 0.65 + microN * 0.35);
  alb = mix(alb, mossCol, mossW * 0.78);
  let corCol = mix(vec3<f32>(0.46, 0.24, 0.32), vec3<f32>(0.58, 0.34, 0.38), fineN);
  alb = mix(alb, corCol, corallineW * 0.58);

  // Continuous living floor: seagrass meadows, fern turf, and sparse deep growth.
  // Domain-warped weights blend into sand/silt/rock so neighbouring beds do not seam.
  let grassMeadow = sandW * smoothstep(0.55, -0.75, wp.y) * smoothstep(-9.8, -1.15, wp.y);
  let fernTurf = (0.35 + 0.65 * (1.0 - sandW)) * smoothstep(-1.25, -2.8, wp.y) * smoothstep(-16.5, -5.2, wp.y);
  let deepTurf = smoothstep(-8.0, -12.0, wp.y) * smoothstep(-24.0, -14.0, wp.y);
  let grassCover = sat(smoothstep(0.26, 0.62, n2(bq * 0.052 + vec2<f32>(21.4, 8.2))) * grassMeadow);
  let fernCover = sat(smoothstep(0.30, 0.68, n2(bq * 0.068 + vec2<f32>(4.8, 16.1))) * fernTurf);
  let deepCover = sat(smoothstep(0.42, 0.78, n2(bq * 0.044 + vec2<f32>(9.1, 2.6))) * deepTurf * 0.72);
  let bladeDir = vec2<f32>(0.82, 0.57);
  let swayPh = sin(dot(q, bladeDir) * 6.8 + F.time * 1.28 + grassCover * 3.4);
  let blade = 0.5 + 0.5 * sin(dot(q, vec2<f32>(-bladeDir.y, bladeDir.x)) * 16.5 + swayPh * 1.35);
  let grassAlb = mix(vec3<f32>(0.07, 0.26, 0.09), vec3<f32>(0.20, 0.48, 0.16), sat(blade * 0.7 + fineN * 0.3));
  let fernAlb = mix(vec3<f32>(0.05, 0.20, 0.18), vec3<f32>(0.16, 0.42, 0.34), sat(blade));
  let turfAlb = mix(vec3<f32>(0.10, 0.16, 0.14), vec3<f32>(0.18, 0.28, 0.22), fineN);
  alb = mix(alb, grassAlb, grassCover * 0.74);
  alb = mix(alb, fernAlb, fernCover * 0.66);
  alb = mix(alb, turfAlb, deepCover * 0.48);
  n = normalize(n + vec3<f32>(bladeDir.x, 0.0, bladeDir.y) * (grassCover + fernCover) * swayPh * 0.07);

  // Smooth shoreline transition: blend back cleanly to beach/land albedo above -0.15m
  let subK = smoothstep(0.08, -0.55, wp.y);
  // Subtle depth-dependent wetness & mineral color grading
  let wetGrade = mix(vec3<f32>(1.0), vec3<f32>(0.88, 0.96, 0.98), sat(depth / 10.0));
  var outS: UwSeabed;
  outS.alb = mix(albIn, alb * wetGrade, subK);
  outS.nrm = normalize(mix(nIn, n, subK));
  // Phase 1: rough feeds matPresetSeabed → shared dielectric Material / evalBRDF (not a private BRDF).
  outS.rough = mix(0.85, 0.62, rockW * subK);
  // Debug false-color biome visualization: sand=gold, silt=grey, gravel=orange, rock=blue, moss=green, coralline=magenta
  var dbg = (vec3<f32>(0.92, 0.80, 0.32) * sandW
           + vec3<f32>(0.55, 0.58, 0.52) * siltW
           + vec3<f32>(0.85, 0.45, 0.18) * gravelW
           + vec3<f32>(0.22, 0.42, 0.82) * rockW) / wSum;
  dbg = mix(dbg, vec3<f32>(0.14, 0.82, 0.28), mossW * 0.8);
  dbg = mix(dbg, vec3<f32>(0.88, 0.26, 0.64), corallineW * 0.75);
  outS.dbg = mix(vec3<f32>(0.45), dbg * (0.65 + 0.35 * outS.nrm.y), subK);
  return outS;
}

// ---- Underwater wave-orbital physics sway for all submerged vegetation (real FFT wave field + depth decay + whip).
fn uwWaveOrbit(baseXZ: vec2<f32>, depth: f32) -> vec3<f32> {
  let r = oceanRot(baseXZ);
  // Real spectral FFT displacements: layer 2 (28m chop) + layer 0 (180m swell) + layer 3 slope
  let dChp = oceanTapArr(oceanArr, 2, r * (1.0 / 28.0));
  let dOcn = oceanTapArr(oceanArr, 0, r * (1.0 / 180.0));
  let gChp = oceanTapArr(oceanArr, 3, r * (1.0 / 28.0));
  // Airy orbital decay e^{-k d}, k = 2π/λ, for the 28 m chop and the 180 m swell.
  let decayChp = exp(-depth * 0.2244);
  let decayOcn = exp(-depth * 0.03491);
  // Rotate ocean-local displacement back to world XZ
  let ang = -F.ctrl.w;
  let ca = cos(ang); let sa = sin(ang);
  let chpXZ = vec2<f32>(dChp.x * ca - dChp.z * sa, dChp.x * sa + dChp.z * ca) * decayChp;
  let ocnXZ = vec2<f32>(dOcn.x * ca - dOcn.z * sa, dOcn.x * sa + dOcn.z * ca) * decayOcn;
  let heave = (dChp.y * decayChp * 0.45 + dOcn.y * decayOcn * 0.25);
  // Add gentle persistent swell oscillation in sheltered lagoons so plants never look frozen
  let sl = length(gChp.xy);
  let swellDir = vec2<f32>(cos(F.ctrl.w + 0.35), sin(F.ctrl.w + 0.35));
  let osc = sin(windTime() * 1.15 + dot(baseXZ, swellDir) * 0.28) * 0.24 * exp(-depth * 0.14);
  let surge = chpXZ * 0.65 + ocnXZ * 0.22 + swellDir * osc * (1.0 + sl * 0.8);
  return vec3<f32>(surge.x, heave, surge.y);
}

// Computes physical 3D sway offset for a submerged plant vertex.
// normH: 0 at holdfast/root -> 1 at blade tip. heightM: local height above holdfast in metres.
// stiff: higher = stiffer stem; phaseSeed: per-plant phase variation.
fn uwVegSway(baseXZ: vec2<f32>, baseY: f32, heightM: f32, normH: f32, phaseSeed: f32, stiff: f32) -> vec3<f32> {
  let depth = max(-baseY - heightM * 0.5, 0.15);
  let h = max(heightM, 0.0);
  let t = sat(normH);
  // Primary wave-orbital surge + steady sea current
  let orb = uwWaveOrbit(baseXZ, depth);
  let cur = seaCurrent(baseXZ) * 0.68;
  // Secondary traveling wave (phase lag up the blade + elastic whip at the tip)
  let kStiff = max(stiff, 0.35);
  let lagPhase = windTime() * (1.28 + 0.35 * fract(phaseSeed * 3.7)) + phaseSeed * 19.3
               + dot(baseXZ, vec2<f32>(0.22, 0.17)) - t * 3.6;
  let lagWave = sin(lagPhase) * 0.58 + sin(lagPhase * 1.85 + phaseSeed * 7.1) * 0.28;
  // Cross-stream flutter (vortex shedding / blade ribbon undulation)
  let mainDir = normalize(cur + orb.xz + vec2<f32>(0.015, 0.008));
  let perpDir = vec2<f32>(-mainDir.y, mainDir.x);
  let tipWhip = sin(lagPhase * 1.45 - t * 2.8 + phaseSeed * 11.0) * t * t;
  // Cantilever bending grows non-linearly with height (t^1.55) and scales with actual blade height
  let bendFac = (pow(t, 1.55) / kStiff) * clamp(0.45 + h * 0.38, 0.35, 1.85);
  var dxz = (cur * 0.85 + orb.xz * (0.95 + 0.45 * lagWave)) * bendFac;
  dxz += mainDir * (lagWave * 0.22 * bendFac) + perpDir * (tipWhip * 0.26 * bendFac);
  // Clamp max lateral excursion to physically plausible arc (< 82% of blade height)
  let maxEx = max(h * 0.82, 0.04);
  let exLen = length(dxz);
  if (exLen > maxEx) { dxz *= maxEx / exLen; }
  // Arc-length conservation: lateral sweep naturally lowers the blade tip (plus orbital heave)
  let dropY = -(dot(dxz, dxz) * 0.48) / max(h, 0.12) + orb.y * t * 0.22;
  // Never poke blades above the water surface!
  let maxY = max(-0.18 - (baseY + heightM), -h * 0.5);
  let dy = min(dropY, maxY);
  return vec3<f32>(dxz.x, dy, dxz.y);
}

// ---- Semi-transparent Underwater Vegetation Pipeline (depth-tested, no depth write, alpha-blended)
// Species encoded in in.n.w:
//   0 = Giant Ribbon Kelp, 1 = Gossamer Sea Lettuce (Ulva), 2 = Feathery Red Algae,
//   3 = Bushy Rockweed / Sargassum, 4 = Long Seagrass / Eelgrass, 5 = Benthic Sea Moss,
//   6 = Long Abyssal Ferns (AG-look reimplement: arched rachis + paired pinnae, teal/violet/amber).
struct UwVegV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) col: vec3<f32>,
  @location(3) uv: vec2<f32>,
  @location(4) @interpolate(flat) vmeta: vec4<f32>, // x: species, y: instSeed, z: heightNorm, w: fade
}

@vertex fn vsUwVeg(in: MeshIn) -> UwVegV {
  var o: UwVegV;
  let sp = in.n.w;
  let sc = in.i1.x;
  let sy = in.i1.y;
  let stiff = max(in.i1.w, 0.45);
  let seed = in.i2.w;
  let loc = spinY(in.p * vec3<f32>(sc, sc * sy, sc), in.i0.w);
  var w = loc + in.i0.xyz;
  let localH = max(loc.y, 0.0);
  let normH = sat(in.uv.y);
  let swayK = sat(in.c.w);
  // Wave-orbital sway + secondary tip whip
  let sw = uwVegSway(in.i0.xz, in.i0.y, localH, normH, seed + in.i0.x * 0.07 + in.i0.z * 0.11, stiff);
  // Subtle micro-ruffle along ribbon edges (especially sea lettuce & ribbon kelp)
  let edgeRuffle = sin(F.time * 2.1 + seed * 23.0 + normH * 7.5 + in.uv.x * 2.4) * abs(in.uv.x) * 0.032 * sc * swayK;
  let nBase = spinY(normalize(in.n.xyz / vec3<f32>(1.0, max(sy, 0.1), 1.0)), in.i0.w);
  w += sw * (0.45 + 0.55 * swayK) + nBase * edgeRuffle;
  // Swimmer/camera parting
  let camD = length(w.xz - F.camPos.xz);
  if (camD < 6.0 && normH > 0.05) {
    let push = bodyPush(w, 1.05) * pow(normH, 0.9) * swayK;
    w += push;
    w.y -= dot(push.xz, push.xz) * 0.35 / max(localH, 0.12);
  }
  // Keep every blade safely submerged beneath the waves
  w.y = min(w.y, -0.14);
  o.world = w;
  // Tilt normal subtly with sway direction for organic catching of sunlight & caustics
  let tiltN = normalize(nBase + vec3<f32>(sw.x * 0.14, 0.06, sw.z * 0.14));
  o.nrm = tiltN;
  o.col = in.c.rgb * in.i2.rgb;
  o.uv = in.uv;
  o.vmeta = vec4<f32>(sp, seed, normH, floor(in.i1.z * 0.5));
  o.clip = F.viewProj * vec4<f32>(w, 1.0);
  return o;
}

@fragment fn fsUwVeg(in: UwVegV) -> @location(0) vec4<f32> {
  if (F.clipBelow > 0.5 && in.world.y < -0.15) { discard; }
  if (in.world.y > -0.05) { discard; }
  let sp = i32(in.vmeta.x + 0.5);
  let seed = in.vmeta.y;
  let u = in.uv.x;      // -1..1 across blade width
  let v = sat(in.uv.y); // 0 base -> 1 tip
  let V = normalize(F.camPos - in.world);
  let dist = length(F.camPos - in.world);
  let foot = dist * F.tanHalf * 2.0 / max(F.res.y, 1.0);
  var n = normalize(in.nrm);
  let front = dot(n, V) >= 0.0;
  if (!front) { n = -n; }

  // Procedural botanical texture (central midrib, delicate venation, ruffled thin translucent margin)
  let edge = abs(u);
  let rib = smoothstep(0.24, 0.0, edge);
  let cellN = n2(vec2<f32>(u * 6.5 + seed * 11.0, v * 14.0 + seed * 7.0));
  let vein = 0.5 + 0.5 * sin(v * 34.0 - edge * 8.0 + cellN * 2.2);

  // Per-species base opacity, edge translucency, and backlit subsurface glow color.
  // Greens transmit as chlorophyll, not as an amber coat.
  var baseAlpha = 0.42;
  var sssTint = vec3<f32>(0.42, 1.08, 0.4);
  var alb = in.col;
  if (sp == 0) {
    // Giant Ribbon Kelp: honey-olive stipe, thin chartreuse margins.
    baseAlpha = 0.44;
    sssTint = vec3<f32>(0.52, 1.08, 0.32);
    alb = mix(alb * 0.9, alb * vec3<f32>(1.12, 1.18, 0.62), edge * 0.5 + v * 0.32);
    alb *= 0.9 + 0.16 * vein;
  } else if (sp == 1) {
    // Gossamer Sea Lettuce (Ulva): a thin luminous sheet.
    baseAlpha = 0.28;
    sssTint = vec3<f32>(0.4, 1.22, 0.46);
    alb = mix(alb, alb * vec3<f32>(1.08, 1.28, 0.78), edge * 0.55 + cellN * 0.2);
  } else if (sp == 2) {
    // Feathery Red Algae (Rhodophyta): delicate translucent burgundy-rose fronds.
    baseAlpha = 0.36;
    sssTint = vec3<f32>(1.15, 0.32, 0.42);
    alb = mix(alb * 0.86, alb * vec3<f32>(1.22, 0.72, 0.82), v * 0.5 + edge * 0.32);
    let feather = 0.45 + 0.55 * sin(v * 28.0 + seed * 13.0);
    baseAlpha *= mix(1.0, feather, smoothstep(0.28, 0.92, edge));
  } else if (sp == 3) {
    // Bushy Rockweed / Sargassum: olive fronds, gold only at the tip.
    baseAlpha = 0.5;
    sssTint = vec3<f32>(0.7, 1.02, 0.3);
    alb = mix(alb * 0.88, alb * vec3<f32>(1.12, 1.1, 0.5), v * 0.42 + cellN * 0.18);
  } else if (sp == 4) {
    // Long seagrass: semi-translucent emerald, brighter at the tip.
    baseAlpha = 0.42;
    sssTint = vec3<f32>(0.42, 1.16, 0.4);
    alb = mix(alb * 0.82, alb * vec3<f32>(1.08, 1.26, 0.7), v * 0.58);
    alb *= 0.92 + 0.12 * rib;
  } else if (sp == 5) {
    // Benthic sea moss: soft olive tufts, not a solid cushion.
    baseAlpha = 0.36;
    sssTint = vec3<f32>(0.46, 1.12, 0.36);
    alb *= 0.88 + 0.24 * cellN;
  } else {
    // Long Abyssal Ferns (AG-inspired): high translucency, teal→violet iridescence, bright tips.
    baseAlpha = 0.4;
    let form = fract(seed * 17.13);
    if (form < 0.38) {
      // Teal / cyan frond (AG leaf type 2 palette).
      sssTint = vec3<f32>(0.45, 1.18, 0.95);
      alb = mix(alb * vec3<f32>(0.85, 1.05, 1.12), alb * vec3<f32>(1.15, 1.2, 1.05), v * 0.55 + edge * 0.25);
    } else if (form < 0.72) {
      // Dark violet-blue iridescent (AG leaf type 3).
      sssTint = vec3<f32>(0.72, 0.55, 1.25);
      alb = mix(alb * vec3<f32>(0.9, 0.78, 1.2), alb * vec3<f32>(1.15, 0.7, 1.25), v * 0.5);
      let ir = 0.5 + 0.5 * cos(6.2832 * (vec3<f32>(0.0, 0.33, 0.67) + (1.0 - sat(dot(n, V))) * 1.1 + seed));
      alb = mix(alb, alb * 0.55 + ir * vec3<f32>(0.18, 0.14, 0.35), (1.0 - sat(dot(n, V))) * 0.55);
    } else {
      // Honey-amber rachis / frond (AG leaf type 4).
      sssTint = vec3<f32>(1.15, 0.95, 0.42);
      alb = mix(alb * vec3<f32>(1.05, 0.95, 0.55), alb * vec3<f32>(1.25, 1.1, 0.45), v * 0.48);
    }
    alb *= 0.9 + 0.14 * vein + 0.1 * rib;
    baseAlpha *= mix(1.0, 0.72 + 0.28 * sin(v * 22.0 + seed * 9.0), smoothstep(0.2, 0.9, edge));
  }

  // Per-instance opacity variability (species + individual + thicker midrib + gossamer edges/tips)
  let instVar = (fract(seed * 9.73) - 0.5) * 0.16;
  let edgeThin = mix(1.0, 0.32, smoothstep(0.2, 0.96, edge));
  let tipThin = mix(1.0, 0.46, smoothstep(0.42, 1.0, v));
  let ribThick = mix(1.0, 1.12, rib);
  let distFade = 1.0 - smoothstep(38.0, 52.0, dist);
  let alpha = clamp((baseAlpha + instVar) * edgeThin * tipThin * ribThick, 0.1, 0.68) * distFade;
  if (alpha < 0.02) { discard; }

  // Debug modes: caustics or absorption
  let Lw = sunUnder();
  let sh = sunShadow(in.world) * cloudShade(in.world.xz, 0.0);
  let caus = uwCaustic(in.world, foot);
  if (F.uwDebug > 0.5 && F.uwDebug < 1.5) {
    return vec4<f32>(caus * (0.45 + 0.55 * sh), alpha);
  }
  let depth = max(-in.world.y, 0.05);
  if (F.uwDebug > 2.5 && F.uwDebug < 3.5) {
    let tr = exp(-depth * vec3<f32>(0.24, 0.07, 0.048) - dist * vec3<f32>(0.085, 0.024, 0.016));
    return vec4<f32>(tr, alpha);
  }

  // Underwater lighting: Beer-Lambert attenuated sun + wrap diffuse + backlit SSS + animated caustics
  let sunE = sunEUnder(in.world.y);
  let nl = dot(n, Lw);
  let diff = sat(nl * 0.82 + 0.18);
  // Backlit tissue. The glow scales with how thin the pixel is, so a face stays matte.
  let backScatter = pow(sat(dot(-V, Lw)), 2.4) * (0.85 + (1.0 - alpha) * 0.7);
  let wrapBack = max(-nl, 0.0) * (0.7 + (1.0 - alpha) * 0.55);
  let sss = (backScatter * 0.62 + wrapBack * 0.8) * (0.3 + 0.7 * (1.0 - rib)) * (0.5 + 0.5 * sh);
  let causLit = caus * (0.42 + 0.58 * sat(n.y * 0.6 + 0.5)) * (0.45 + 0.55 * sh);
  let amb = waterAmbAG(in.world, n) * 1.22 + waterSideAG(in.world, n) * 0.95;
  var col = alb * (sunE * (diff * sh * 1.02 + causLit * 1.18) + amb);
  col += alb * sssTint * sunE * (sss * (0.45 + 0.7 * (1.0 - alpha)) + causLit * (1.0 - alpha) * 0.28);
  // Distance fog & underwater spectral extinction
  col = applyFog(col, in.world);
  return vec4<f32>(col, alpha);
}
`;

// ---- Procedural underwater boulders, rock ledges, rubble aprons, organic corals, & 6 vegetation types.

function makeSeaBoulder(seed, lod, style) {
  // style: 0 craggy mossy boulder, 1 flat layered reef shelf-slab, 2 encrusted coral bommie rock, 3 rubble cluster
  const rnd = seeded(seed * 41 + style * 17 + 5);
  const m = new Mesh();
  const count = style === 3 ? (lod ? 3 : 5) : 1;
  const sub = style === 3 ? (lod ? 1 : 2) : (lod === 0 ? 3 : lod === 1 ? 2 : 1);
  for (let c = 0; c < count; c++) {
    const src = icosphere(sub, 1, [0.4, 0.4, 0.4]);
    const ox = count > 1 ? (rnd() - 0.5) * 1.35 : 0;
    const oz = count > 1 ? (rnd() - 0.5) * 1.35 : 0;
    const sc = count > 1 ? (0.32 + rnd() * 0.48) : 1;
    const ax = (style === 1 ? 1.35 : 0.85) + rnd() * 0.45;
    const ay = (style === 1 ? 0.34 : style === 2 ? 0.78 : 0.62) + rnd() * (style === 1 ? 0.22 : 0.38);
    const az = (style === 1 ? 1.15 : 0.82) + rnd() * 0.45;
    const planes = [];
    const nPl = style === 1 ? 6 : 8;
    for (let i = 0; i < nPl; i++) {
      const a = rnd() * 6.2832;
      const py = style === 1 ? (i < 2 ? 0.85 : (rnd() - 0.5) * 0.7) : (rnd() * 1.6 - 0.45);
      const l = Math.hypot(1, py);
      planes.push([Math.cos(a) / l, py / l, Math.sin(a) / l, (style === 1 ? 0.32 : 0.42) + rnd() * 0.42]);
    }
    const nv = src.pos.length / 3;
    const P = new Float32Array(nv * 3);
    const sd = seed * 13 + c * 7;
    for (let i = 0; i < nv; i++) {
      let x = src.pos[i * 3] * ax, y = src.pos[i * 3 + 1] * ay, z = src.pos[i * 3 + 2] * az;
      const lump = 1 + (vnoise(x * 1.8 + sd, z * 1.8 + y * 1.5) - 0.5) * 0.68;
      x *= lump; y *= lump; z *= lump;
      for (let k = 0; k < planes.length; k++) {
        const pl = planes[k];
        const d = x * pl[0] + y * pl[1] + z * pl[2] - pl[3];
        if (d > 0) { x -= pl[0] * d; y -= pl[1] * d; z -= pl[2] * d; }
      }
      const crag = (vnoise(x * 6.5 + sd, z * 6.5 + y * 5.2) - 0.5) * 0.11;
      x = (x + src.nrm[i * 3] * crag) * sc + ox;
      y = (y + src.nrm[i * 3 + 1] * crag) * (y < 0 ? 0.38 : 0.88) * sc;
      z = (z + src.nrm[i * 3 + 2] * crag) * sc + oz;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    }
    const N = new Float32Array(nv * 3);
    for (let f = 0; f < src.idx.length; f += 3) {
      const ia = src.idx[f] * 3, ib = src.idx[f + 1] * 3, ic = src.idx[f + 2] * 3;
      const ux = P[ib] - P[ia], uy = P[ib + 1] - P[ia + 1], uz = P[ib + 2] - P[ia + 2];
      const wx = P[ic] - P[ia], wy = P[ic + 1] - P[ia + 1], wz = P[ic + 2] - P[ia + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      for (const k of [ia, ib, ic]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    const v0 = m.pos.length / 3;
    const isBommie = style === 2;
    const baseCol = isBommie ? [0.44, 0.39, 0.35] : style === 1 ? [0.38, 0.40, 0.36] : [0.30, 0.33, 0.31];
    for (let i = 0; i < nv; i++) {
      let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const up = Math.max(0, ny);
      const moss = up * (0.45 + 0.55 * vnoise(P[i * 3] * 3.1 + sd, P[i * 3 + 2] * 3.1));
      const shadeV = 0.72 + 0.34 * up;
      const cr = baseCol[0] * shadeV * (1 - moss * 0.45) + 0.08 * moss;
      const cg = baseCol[1] * shadeV * (1 - moss * 0.25) + 0.24 * moss;
      const cb = baseCol[2] * shadeV * (1 - moss * 0.45) + 0.09 * moss;
      m.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nx, ny, nz, cr, cg, cb, 0, isBommie ? UW_CORAL : UW_ROCK, isBommie ? 4 : 0, up);
    }
    for (let f = 0; f < src.idx.length; f += 3) {
      m.tri(v0 + src.idx[f], v0 + src.idx[f + 1], v0 + src.idx[f + 2]);
    }
  }
  return m;
}

// Rich organic coral prototypes:
// type 0: Staghorn Acropora (antlered coral with pale growth tips)
// type 1: Multi-tiered Ruffled Table/Plate Coral
// type 2: Clustered Hollow Tube Sponges (warm golden-amber & violet-magenta)
// type 3: Lacy Gorgonian Sea Fan (sways gently with wave surge)
// type 4: Grooved Brain Coral Dome (sculpted meandering ridges)
// type 5: Lush Flowing Sea Anemone (swaying petal crown)
const RICH_CORAL_PALETTES = [
  // Staghorn: terracotta, coral-peach, rose-pink, golden-ochre, pale lavender, seafoam-cream
  [[0.78, 0.42, 0.24], [0.80, 0.34, 0.38], [0.76, 0.56, 0.22], [0.58, 0.42, 0.66], [0.46, 0.62, 0.50], [0.82, 0.50, 0.32]],
  // Table: warm ochre, rose-terra, muted olive-gold, dusky plum
  [[0.68, 0.46, 0.26], [0.66, 0.34, 0.34], [0.54, 0.52, 0.28], [0.54, 0.36, 0.48]],
  // Tube sponges: sunlit amber-gold, burnt-orange, deep violet-rose, warm mustard
  [[0.82, 0.56, 0.16], [0.76, 0.36, 0.18], [0.62, 0.26, 0.48], [0.72, 0.62, 0.20]],
  // Sea fans: crimson-rose, burnt coral-orange, magenta-plum, golden-ochre
  [[0.72, 0.22, 0.30], [0.78, 0.38, 0.20], [0.60, 0.26, 0.48], [0.72, 0.50, 0.22]],
  // Brain domes: honey-ochre, sage-olive, warm sienna, dusty rose
  [[0.66, 0.52, 0.28], [0.42, 0.52, 0.30], [0.62, 0.38, 0.26], [0.58, 0.36, 0.38]],
  // Anemones: rose-magenta, sunlit cream-gold, emerald-mint, coral-orange
  [[0.74, 0.28, 0.46], [0.82, 0.72, 0.44], [0.34, 0.68, 0.54], [0.82, 0.42, 0.24]],
];

function makeRichCoral(type, seed, lod) {
  const rnd = seeded(seed * 67 + type * 31 + 11);
  const m = new Mesh();
  const pal = RICH_CORAL_PALETTES[type];
  const col = pal[(rnd() * pal.length) | 0];

  if (type === 0) {
    // Staghorn Acropora: multi-stem branching thicket with pale cream/ivory tips
    const stems = lod === 0 ? 5 : lod === 1 ? 4 : 3;
    const maxD = lod === 0 ? 3 : lod === 1 ? 2 : 1;
    const sides = lod === 0 ? 5 : 4;
    const grow = (p, dir, len, rad, dLeft, t0) => {
      const segs = lod === 0 ? 3 : 2;
      const pts = [p];
      let q = p, d = dir;
      for (let i = 1; i <= segs; i++) {
        d = [d[0] + (rnd() - 0.5) * 0.34, d[1] + 0.16 + (rnd() - 0.5) * 0.14, d[2] + (rnd() - 0.5) * 0.34];
        const l = Math.hypot(d[0], d[1], d[2]) || 1;
        d = [d[0] / l, d[1] / l, d[2] / l];
        q = [q[0] + d[0] * len / segs, q[1] + d[1] * len / segs, q[2] + d[2] * len / segs];
        pts.push(q);
      }
      const t1 = Math.min(1, t0 + 0.32);
      coralTube(m, pts, rad, rad * 0.62, sides, col, t0, t1, 0, 1.0);
      if (dLeft > 0) {
        const forks = dLeft === maxD ? 3 : 2;
        for (let f = 0; f < forks; f++) {
          const a = rnd() * 6.2832;
          const sp = 0.42 + rnd() * 0.34;
          const nd = [d[0] + Math.cos(a) * sp, Math.max(0.25, d[1] + 0.12), d[2] + Math.sin(a) * sp];
          const nl = Math.hypot(nd[0], nd[1], nd[2]) || 1;
          grow(pts[pts.length - 1], [nd[0] / nl, nd[1] / nl, nd[2] / nl], len * (0.68 + rnd() * 0.16), rad * 0.62, dLeft - 1, t1);
        }
      }
    };
    for (let s = 0; s < stems; s++) {
      const a = (s / stems) * 6.2832 + rnd() * 0.6;
      const lean = 0.25 + rnd() * 0.45;
      const dir = [Math.cos(a) * lean, 0.85, Math.sin(a) * lean];
      const l = Math.hypot(dir[0], dir[1], dir[2]);
      grow([Math.cos(a) * 0.06, -0.02, Math.sin(a) * 0.06], [dir[0] / l, dir[1] / l, dir[2] / l], 0.24 + rnd() * 0.14, 0.042 + rnd() * 0.014, maxD, 0);
    }
  } else if (type === 1) {
    // Multi-tiered Ruffled Table / Plate Coral
    const tiers = lod === 0 ? 3 : 2;
    const segs = lod === 0 ? 22 : lod === 1 ? 14 : 10;
    coralTube(m, [[0, -0.05, 0], [0, 0.22, 0]], 0.14, 0.09, lod ? 5 : 7, [col[0] * 0.72, col[1] * 0.72, col[2] * 0.72], 0, 0.3, 0, 0.4);
    for (let t = 0; t < tiers; t++) {
      const hy = 0.16 + t * 0.14;
      const rad = (0.58 - t * 0.13) * (0.85 + rnd() * 0.28);
      const ox = (t ? (rnd() - 0.5) * 0.22 : 0), oz = (t ? (rnd() - 0.5) * 0.22 : 0);
      const center = m.v(ox, hy + 0.02, oz, 0, 1, 0, col[0] * 0.88, col[1] * 0.88, col[2] * 0.88, 0, UW_CORAL, 2, 0.15);
      const botC = m.v(ox, hy - 0.05, oz, 0, -1, 0, col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 0, UW_CORAL, 2, 0.1);
      const midR = [], rimR = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * 6.2832;
        const lobe = 1 + 0.16 * Math.sin(a * 5 + seed + t * 2.1) + 0.09 * Math.cos(a * 9 - t);
        const ruff = Math.sin(a * 7 + t * 3) * 0.032;
        const rm = rad * 0.55 * lobe, rr = rad * lobe;
        const ca = Math.cos(a), sa = Math.sin(a);
        midR.push(m.v(ox + ca * rm, hy + 0.03 + ruff * 0.5, oz + sa * rm, ca * 0.12, 0.99, sa * 0.12, col[0], col[1], col[2], 0, UW_CORAL, 2, 0.55));
        rimR.push(m.v(ox + ca * rr, hy + 0.015 + ruff, oz + sa * rr, ca * 0.32, 0.94, sa * 0.32, Math.min(1, col[0] * 1.18 + 0.08), Math.min(1, col[1] * 1.14 + 0.07), Math.min(1, col[2] * 1.1 + 0.06), 0, UW_CORAL, 2, 1.0));
      }
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        m.tri(center, midR[j], midR[i]);
        m.tri(midR[i], midR[j], rimR[j]);
        m.tri(midR[i], rimR[j], rimR[i]);
        m.tri(botC, rimR[i], rimR[j]);
      }
    }
  } else if (type === 2) {
    // Clustered Hollow Tube Sponges
    const pipesN = lod === 0 ? 6 : lod === 1 ? 4 : 3;
    const sides = lod === 0 ? 8 : 6;
    const rings = lod === 0 ? 6 : 4;
    for (let p = 0; p < pipesN; p++) {
      const a = (p / pipesN) * 6.2832 + rnd() * 0.5;
      const dist = p === 0 ? 0 : 0.07 + rnd() * 0.12;
      const bx = Math.cos(a) * dist, bz = Math.sin(a) * dist;
      const h = (0.34 + rnd() * 0.46) * (p === 0 ? 1.15 : 0.85);
      const r0 = 0.042 + rnd() * 0.025;
      const lean = 0.14 + rnd() * 0.24;
      const ringIds = [];
      for (let r = 0; r <= rings; r++) {
        const t = r / rings;
        const cx = bx + Math.cos(a) * lean * h * t * t;
        const cz = bz + Math.sin(a) * lean * h * t * t;
        const cy = h * t - 0.02;
        const rad = r0 * (0.82 + 0.45 * Math.sin(t * 2.4) + 0.12 * Math.sin(t * 14.0));
        const row = [];
        for (let k = 0; k < sides; k++) {
          const ka = (k / sides) * 6.2832;
          const nx = Math.cos(ka), nz = Math.sin(ka);
          const sh = 0.65 + 0.45 * t;
          row.push(m.v(cx + nx * rad, cy, cz + nz * rad, nx, 0.15, nz, col[0] * sh, col[1] * sh, col[2] * sh, t * 0.06, UW_CORAL, 0, t));
        }
        ringIds.push(row);
      }
      for (let r = 0; r < rings; r++) {
        for (let k = 0; k < sides; k++) {
          const kn = (k + 1) % sides;
          m.tri(ringIds[r][k], ringIds[r][kn], ringIds[r + 1][kn]);
          m.tri(ringIds[r][k], ringIds[r + 1][kn], ringIds[r + 1][k]);
        }
      }
      // Dark hollow osculum opening at top of each sponge tube
      const topR = ringIds[rings];
      const topCx = bx + Math.cos(a) * lean * h, topCz = bz + Math.sin(a) * lean * h;
      const hole = m.v(topCx, h - 0.09, topCz, 0, 1, 0, col[0] * 0.16, col[1] * 0.14, col[2] * 0.16, 0.05, UW_CORAL, 0, 0.2);
      for (let k = 0; k < sides; k++) m.tri(topR[k], topR[(k + 1) % sides], hole);
    }
  } else if (type === 3) {
    // Lacy Gorgonian Sea Fan (broad flat reticulated fan that sways with wave surge)
    const maxD = lod === 0 ? 4 : lod === 1 ? 3 : 2;
    const sides = lod === 0 ? 4 : 3;
    const growFan = (p, dx, dy, len, rad, dLeft, t0) => {
      const q = [p[0] + dx * len, p[1] + dy * len, p[2] + (rnd() - 0.5) * 0.035];
      const t1 = Math.min(1, t0 + 0.24);
      coralTube(m, [p, q], rad, rad * 0.68, sides, col, t0, t1, 0.24, 0.6);
      if (dLeft > 0) {
        const spread = 0.42 + rnd() * 0.22;
        for (const sg of [-1, 1]) {
          const ang = Math.atan2(dy, dx) + sg * spread * (0.7 + rnd() * 0.45);
          growFan(q, Math.cos(ang), Math.max(0.18, Math.sin(ang)), len * (0.72 + rnd() * 0.14), rad * 0.68, dLeft - 1, t1);
        }
      }
    };
    growFan([0, -0.02, 0], 0, 1, 0.18, 0.028, maxD, 0);
  } else if (type === 4) {
    // Grooved Brain Coral Dome
    const src = icosphere(lod === 0 ? 3 : lod === 1 ? 2 : 1, 1, col);
    const nv = src.pos.length / 3;
    const rx = 0.48 + rnd() * 0.22, ry = 0.34 + rnd() * 0.18, rz = 0.46 + rnd() * 0.22;
    for (let i = 0; i < nv; i++) {
      let x = src.pos[i * 3] * rx, y = src.pos[i * 3 + 1] * ry, z = src.pos[i * 3 + 2] * rz;
      const g = Math.sin(x * 16 + Math.sin(z * 11 + seed) * 2.2) * 0.028;
      const rBoost = 1 + g + (vnoise(x * 4 + seed, z * 4) - 0.5) * 0.14;
      x *= rBoost; z *= rBoost; y = y < 0 ? y * 0.25 : y * rBoost;
      const l = Math.hypot(x, y, z) || 1;
      const up = Math.max(0, y / l);
      m.v(x, y, z, x / l, y / l, z / l, col[0] * (0.78 + 0.32 * up), col[1] * (0.78 + 0.32 * up), col[2] * (0.78 + 0.32 * up), 0, UW_CORAL, 1, up);
    }
    for (let f = 0; f < src.idx.length; f += 3) m.tri(src.idx[f], src.idx[f + 1], src.idx[f + 2]);
  } else {
    // Lush Flowing Sea Anemone (swaying bulbous tentacles)
    const nTent = lod === 0 ? 28 : lod === 1 ? 16 : 10;
    const segs = lod === 0 ? 4 : 3;
    for (let k = 0; k < nTent; k++) {
      const a = k * 2.39996 + seed;
      const ring = Math.sqrt((k + 0.5) / nTent);
      const bx = Math.cos(a) * ring * 0.14, bz = Math.sin(a) * ring * 0.14;
      const h = 0.18 + (1 - ring * 0.45) * 0.16 + rnd() * 0.06;
      const lean = 0.28 + ring * 0.65;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pts.push([bx + Math.cos(a) * lean * h * t * t, h * t - 0.01, bz + Math.sin(a) * lean * h * t * t]);
      }
      coralTube(m, pts, 0.024, 0.014, lod ? 3 : 4, col, 0.2, 1.0, 0.52, 1.2);
    }
  }
  return m;
}

// ---- 7 Diverse Semi-Transparent Underwater Vegetation Meshes (species encoded in kind/n.w = 0..6).
// Vertex layout: uv.x in [-1, 1] across blade width, uv.y in [0, 1] base->tip, sway in [0, 1].
// Species 6 reimplements the Abyssal Garden long-fern look (MIT Noniv/abyssal-garden idea adapt —
// arched translucent fronds with paired pinnae; Windward mesh/scatter/FFT ocean path, no AG import).
function makeUwVegMesh(species, seed, lod) {
  const rnd = seeded(seed * 89 + species * 37 + 13);
  const m = new Mesh();

  const addRibbon = (x0, y0, z0, yaw, h, w0, w1, curl, segs, col0, col1, ruffle, swayMul) => {
    const fx = Math.cos(yaw), fz = Math.sin(yaw);
    const rx = -fz, rz = fx;
    let prevL = -1, prevM = -1, prevR = -1;
    const midrib = segs >= 6 && lod === 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bend = curl * t * t;
      const cx = x0 + fx * bend * h;
      const cz = z0 + fz * bend * h;
      const cy = y0 + h * t;
      const w = (w0 + (w1 - w0) * Math.pow(t, 0.85)) * (1 + ruffle * Math.sin(t * 14.0 + yaw * 3.0));
      const waveZ = ruffle * 0.55 * w * Math.sin(t * 11.0 + yaw * 2.0);
      const rC = col0[0] + (col1[0] - col0[0]) * t;
      const gC = col0[1] + (col1[1] - col0[1]) * t;
      const bC = col0[2] + (col1[2] - col0[2]) * t;
      const sw = Math.min(1, Math.pow(t, 1.1) * swayMul);
      const l = m.v(cx - rx * w + fx * waveZ, cy, cz - rz * w + fz * waveZ, fx, 0.28, fz, rC, gC, bC, sw, species, -1, t);
      const r = m.v(cx + rx * w - fx * waveZ, cy, cz + rz * w - fz * waveZ, fx, 0.28, fz, rC, gC, bC, sw, species, 1, t);
      if (midrib) {
        const mid = m.v(cx, cy, cz, fx, 0.35, fz, rC * 0.94, gC * 0.96, bC * 0.92, sw, species, 0, t);
        if (prevL >= 0) {
          m.tri(prevL, l, prevM); m.tri(prevM, l, mid);
          m.tri(prevM, mid, prevR); m.tri(prevR, mid, r);
        }
        prevL = l; prevM = mid; prevR = r;
      } else {
        if (prevL >= 0) { m.tri(prevL, l, prevR); m.tri(prevR, l, r); }
        prevL = l; prevR = r;
      }
    }
  };

  if (species === 0) {
    // 0: Giant Ribbon / Bull Kelp (tall 2.5 - 5.2m graceful translucent golden-olive ribbons)
    const blades = lod === 0 ? 7 : lod === 1 ? 5 : 3;
    const segs = lod === 0 ? 11 : lod === 1 ? 7 : 5;
    const hMax = 2.6 + rnd() * 2.4;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * 6.2832 + (rnd() - 0.5) * 0.55;
      const h = hMax * (0.58 + rnd() * 0.44);
      const g = 0.78 + rnd() * 0.34;
      const c0 = [0.12 * g, 0.32 * g, 0.07 * g];
      const c1 = [0.42 * g, 0.58 * g, 0.12 * g];
      addRibbon(Math.cos(a) * 0.07, -0.04, Math.sin(a) * 0.07, a, h, 0.085 + rnd() * 0.045, 0.015, 0.14 + rnd() * 0.24, segs, c0, c1, 0.28, 1.0);
    }
  } else if (species === 1) {
    // 1: Gossamer Sea Lettuce / Ulva (broad ruffled translucent bright emerald sheets)
    const sheets = lod === 0 ? 6 : lod === 1 ? 4 : 3;
    const segs = lod === 0 ? 6 : 4;
    for (let s = 0; s < sheets; s++) {
      const a = (s / sheets) * 6.2832 + rnd() * 0.5;
      const h = 0.36 + rnd() * 0.48;
      const g = 0.8 + rnd() * 0.32;
      const c0 = [0.08 * g, 0.4 * g, 0.14 * g];
      const c1 = [0.2 * g, 0.7 * g, 0.24 * g];
      addRibbon(Math.cos(a) * 0.05, -0.02, Math.sin(a) * 0.05, a, h, 0.13 + rnd() * 0.08, 0.09 + rnd() * 0.05, 0.22 + rnd() * 0.32, segs, c0, c1, 0.42, 0.95);
    }
  } else if (species === 2) {
    // 2: Feathery Red Algae / Rhodophyta (delicate burgundy-rose-crimson translucent fronds)
    const fronds = lod === 0 ? 9 : lod === 1 ? 6 : 4;
    const segs = lod === 0 ? 7 : 4;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.45;
      const h = 0.42 + rnd() * 0.68;
      const g = 0.82 + rnd() * 0.32;
      const c0 = [0.28 * g, 0.05 * g, 0.10 * g];
      const c1 = [0.58 * g, 0.13 * g, 0.22 * g];
      addRibbon(Math.cos(a) * 0.06, -0.02, Math.sin(a) * 0.06, a, h, 0.055 + rnd() * 0.035, 0.012, 0.20 + rnd() * 0.35, segs, c0, c1, 0.32, 0.92);
    }
  } else if (species === 3) {
    // 3: Bushy Rockweed / Sargassum (dense olive-amber swirling rocky-habitat clusters)
    const fronds = lod === 0 ? 11 : lod === 1 ? 7 : 4;
    const segs = lod === 0 ? 7 : 5;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.5;
      const rOff = 0.04 + rnd() * 0.14;
      const h = 0.65 + rnd() * 1.15;
      const g = 0.78 + rnd() * 0.35;
      const c0 = [0.14 * g, 0.28 * g, 0.06 * g];
      const c1 = [0.38 * g, 0.5 * g, 0.12 * g];
      addRibbon(Math.cos(a) * rOff, -0.03, Math.sin(a) * rOff, a, h, 0.052 + rnd() * 0.032, 0.016, 0.18 + rnd() * 0.34, segs, c0, c1, 0.26, 0.88);
    }
  } else if (species === 4) {
    // 4: Long Flowing Eelgrass / Seagrass (lush dense meadows of long emerald-jade ribbons)
    const blades = lod === 0 ? 14 : lod === 1 ? 9 : 5;
    const segs = lod === 0 ? 7 : 5;
    for (let b = 0; b < blades; b++) {
      const a = rnd() * 6.2832;
      const rOff = Math.sqrt(rnd()) * 0.34;
      const h = 0.72 + rnd() * 1.18;
      const g = 0.75 + rnd() * 0.38;
      const c0 = [0.06 * g, 0.3 * g, 0.1 * g];
      const c1 = [0.2 * g, 0.6 * g, 0.18 * g];
      addRibbon(Math.cos(a) * rOff, -0.03, Math.sin(a) * rOff, a, h, 0.024 + rnd() * 0.018, 0.005, 0.16 + rnd() * 0.30, segs, c0, c1, 0.12, 1.0);
    }
  } else if (species === 5) {
    // 5: Benthic Sea Moss Tufts (soft translucent olive-emerald swaying turf cushions on boulders/shelves)
    const tufts = lod === 0 ? 12 : lod === 1 ? 8 : 5;
    const segs = lod === 0 ? 4 : 3;
    for (let t = 0; t < tufts; t++) {
      const a = rnd() * 6.2832;
      const rOff = Math.sqrt(rnd()) * 0.28;
      const h = 0.16 + rnd() * 0.26;
      const g = 0.76 + rnd() * 0.38;
      const c0 = [0.08 * g, 0.32 * g, 0.09 * g];
      const c1 = [0.24 * g, 0.56 * g, 0.15 * g];
      addRibbon(Math.cos(a) * rOff, -0.02, Math.sin(a) * rOff, a, h, 0.032 + rnd() * 0.024, 0.01, 0.22 + rnd() * 0.26, segs, c0, c1, 0.18, 0.72);
    }
  } else {
    // 6: Long Abyssal Ferns — AG-look reimplement.
    // Primary silhouette = AG ribbon-leaf clusters (type 2/3/4 palettes, 1–3.5 m curved strips).
    // Secondary = arched rachis with paired pinnae so close LOD reads as fern, not kelp.
    // Forms: 0 teal (type-2), 1 violet-iridescent (type-3), 2 honey-amber (type-4).
    const form = seed % 3;
    const segs = lod === 0 ? 10 : lod === 1 ? 7 : 5;
    const g = 0.95 + rnd() * 0.28;
    const pal = form === 0
      ? [[0.08 * g, 0.32 * g, 0.26 * g], [0.18 * g, 0.52 * g, 0.38 * g]]
      : form === 1
        ? [[0.06 * g, 0.08 * g, 0.14 * g], [0.16 * g, 0.1 * g, 0.28 * g]]
        : [[0.36 * g, 0.22 * g, 0.05 * g], [0.55 * g, 0.38 * g, 0.08 * g]];
    // AG-style long ribbon fronds (ground cluster look) — wide, wavy, translucent.
    const ribbons = lod === 0 ? 10 : lod === 1 ? 7 : 4;
    for (let i = 0; i < ribbons; i++) {
      const a = (i / ribbons) * 6.2832 + (rnd() - 0.5) * 0.55;
      const r = Math.sqrt(rnd()) * 0.22;
      const h = (form === 1 ? 1.4 : 1.8) + rnd() * (form === 1 ? 1.6 : 2.2);
      const w0 = (form === 1 ? 0.1 : 0.14) + rnd() * 0.12;
      addRibbon(
        Math.cos(a) * r, -0.03, Math.sin(a) * r, a, h,
        w0, w0 * 0.12, 0.2 + rnd() * 0.45, segs, pal[0], pal[1], 0.32 + rnd() * 0.18, 1.15
      );
    }
    // Fern crown: fewer tall rachises with paired pinnae (readable at near LOD).
    const fronds = lod === 0 ? 5 : lod === 1 ? 3 : 2;
    const H = 2.4 + rnd() * 2.2;
    for (let f = 0; f < fronds; f++) {
      const a = (f / fronds) * 6.2832 + rnd() * 0.4;
      const len = H * (0.7 + rnd() * 0.35);
      const curl = 0.18 + rnd() * 0.28;
      const dx = Math.cos(a), dz = Math.sin(a);
      const sx = -dz, sz = dx;
      addRibbon(dx * 0.05, -0.03, dz * 0.05, a, len, 0.04, 0.01, curl, segs, pal[0], pal[1], 0.1, 1.05);
      if (lod > 1) continue;
      const pins = lod === 0 ? 8 : 5;
      for (let p = 1; p < pins; p++) {
        const t = p / pins;
        const bell = Math.sin(t * Math.PI);
        const px = dx * (0.08 + t * len * 0.55);
        const pz = dz * (0.08 + t * len * 0.55);
        const py = -0.02 + t * len * 0.82 - t * t * len * 0.18;
        const pinLen = (0.18 + bell * 0.55) * (0.8 + rnd() * 0.4);
        const pinW0 = 0.035 + bell * 0.04;
        for (let side = -1; side <= 1; side += 2) {
          addRibbon(
            px + sx * side * 0.03, py, pz + sz * side * 0.03,
            a + side * (1.05 + rnd() * 0.4),
            pinLen, pinW0, 0.008, 0.1 + rnd() * 0.2, lod === 0 ? 5 : 3,
            pal[0], pal[1], 0.2, 0.9 + t * 0.2
          );
        }
      }
    }
  }
  return m;
}

// ---- Biome-clustered Underwater World Placement (boulders, organic coral reefs, heavy translucent vegetation).
// Respects wreck clearance zones (336,-150 r=32m; 232,-45 r=12m; 240,10 r=12m) and dry shore surf zone.
function uwClearOfWrecks(x, z) {
  if ((x - 336) * (x - 336) + (z + 150) * (z + 150) < 34 * 34) return false;
  if ((x - 232) * (x - 232) + (z + 45) * (z + 45) < 13 * 13) return false;
  if ((x - 240) * (x - 240) + (z - 10) * (z - 10) < 13 * 13) return false;
  return true;
}

function plantUnderwaterWorld(world, scatter, uwVegScatter, reef, q) {
  const rnd = seeded(4817);
  const f = q.forest || 1;
  const bedAt = (x, z) => fieldSample(world, x, z);
  const slopeAt = (x, z) => {
    const h = bedAt(x, z);
    return Math.hypot(bedAt(x + 1.4, z) - h, bedAt(x, z + 1.4) - h) / 1.4;
  };
  const patchN = (x, z, sc) => 0.5 + 0.5 * Math.sin(x * sc + Math.cos(z * sc * 1.3) * 2.1) * Math.cos(z * sc * 0.87 - Math.sin(x * sc * 1.1) * 1.8);

  // 1) Register opaque prototypes in main `scatter`: 4 boulder/ledge styles + 6 organic coral types (x2 variants)
  const bProtos = [0, 1, 2, 3].map((st) => [0, 1].map((v) =>
    scatter.proto([0, 1, 2].map((l) => makeSeaBoulder(101 + st * 17 + v * 7, l, st)), 2.4, [24, 58, 120], [18, 44, 88])
  ));
  const cProtos = [0, 1, 2, 3, 4, 5].map((tp) => [0, 1].map((v) =>
    scatter.proto([0, 1, 2].map((l) => makeRichCoral(tp, 211 + tp * 23 + v * 9, l)), 1.3, [18, 42, 76], [14, 30, 52])
  ));

  // 2) Register translucent underwater vegetation prototypes in `uwVegScatter` (7 species x 2 variants)
  const vProtos = [0, 1, 2, 3, 4, 5, 6].map((sp) => [0, 1].map((v) => {
    const maxR = sp === 0 ? 54 : sp === 6 ? 52 : sp === 4 ? 46 : sp === 3 ? 44 : 38;
    const proxR = sp === 0 || sp === 6 ? 3.0 : 1.4;
    const farR = maxR + 16;
    return uwVegScatter.proto([0, 1, 2].map((l) => makeUwVegMesh(sp, 307 + sp * 29 + v * 11, l)), proxR, [16, 32, farR], [12, 24, farR * 0.72]);
  }));

  const pick = (arr) => arr[(rnd() * arr.length) | 0];
  const tintVar = (a, b, c) => [a * (0.86 + rnd() * 0.28), b * (0.86 + rnd() * 0.28), c * (0.86 + rnd() * 0.28)];
  const extraAnchors = []; // [x, bed, z, radius, habitatKind] for reef/boulder/vegetation clusters

  // Helper: place a full organic coral + boulder + translucent algae micro-cluster around (cx, cz)
  const dressReefCluster = (cx, cz, rich) => {
    const bed = bedAt(cx, cz);
    if (bed > -0.75 || bed < -14.5 || !uwClearOfWrecks(cx, cz)) return;
    // Anchor boulder / bommie base
    if (rnd() < (rich ? 0.85 : 0.55)) {
      const st = rnd() < 0.45 ? 2 : rnd() < 0.78 ? 0 : 1;
      const sc = (0.75 + rnd() * 1.15) * (rich ? 1.12 : 0.92);
      const sy = st === 1 ? (0.55 + rnd() * 0.4) : (0.65 + rnd() * 0.5);
      scatter.add(pick(bProtos[st]), cx, bed - 0.14 * sc, cz, rnd() * 6.2832, sc, tintVar(0.92, 0.94, 0.92), sy, 1, rnd());
      reef.blocks.push(cx, bed + 0.35 * sc, cz, sc * 0.85);
    }
    // Companion rubble cluster beside boulder
    if (rnd() < 0.72) {
      const a = rnd() * 6.2832, d = 0.8 + rnd() * 1.4;
      const rx = cx + Math.cos(a) * d, rz = cz + Math.sin(a) * d, rb = bedAt(rx, rz);
      if (rb < -0.45) {
        scatter.add(pick(bProtos[3]), rx, rb - 0.06, rz, rnd() * 6.2832, 0.65 + rnd() * 0.75, tintVar(0.95, 0.94, 0.9), 0.75, 1, rnd());
      }
    }
    // Organic coral heads: staghorn, table, brain, tube sponge, sea fan, anemone
    const nCor = rich ? (4 + ((rnd() * 5) | 0)) : (2 + ((rnd() * 3) | 0));
    for (let k = 0; k < nCor; k++) {
      const a = (k / nCor) * 6.2832 + (rnd() - 0.5) * 0.8;
      const d = 0.35 + rnd() * (rich ? 2.5 : 1.7);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, b = bedAt(x, z);
      if (b > -0.55 || b < -16) continue;
      const tp = k === 0 ? (rnd() < 0.55 ? 0 : 1) : ((rnd() * 6) | 0);
      const sc = (tp === 1 ? 0.78 + rnd() * 0.75 : tp === 0 ? 0.75 + rnd() * 0.8 : 0.68 + rnd() * 0.72) * (rich ? 1.08 : 0.92);
      const sy = 0.82 + rnd() * 0.36;
      scatter.add(pick(cProtos[tp]), x, b - 0.03, z, rnd() * 6.2832, sc, tintVar(1.0, 0.98, 0.96), sy, 1, rnd());
    }
    // Translucent swaying algae tucked right into boulder & coral edges (sea lettuce, red algae, moss, rockweed)
    const nAlg = rich ? (5 + ((rnd() * 5) | 0)) : (3 + ((rnd() * 3) | 0));
    for (let k = 0; k < nAlg; k++) {
      const a = rnd() * 6.2832, d = 0.45 + rnd() * (rich ? 3.2 : 2.2);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, b = bedAt(x, z);
      if (b > -0.52 || b < -15) continue;
      // Pick rocky/reef translucent species based on depth (incl. long abyssal ferns).
      const rSp = rnd();
      const sp = (b < -2.2 && rSp < 0.2) ? 0
        : (b < -1.6 && rSp < 0.42) ? 6
        : (rSp < 0.55 ? 1 : rSp < 0.72 ? 2 : rSp < 0.88 ? 3 : 5);
      const maxH = Math.max(0.35, -b - 0.32);
      const baseSc = sp === 0 || sp === 6
        ? Math.min(sp === 6 ? 1.12 : 1.05, maxH / (sp === 6 ? 3.8 : 3.4)) * (0.72 + rnd() * 0.45)
        : (0.78 + rnd() * 0.65);
      const stiff = sp === 0 ? 0.78 : sp === 6 ? 0.58 : sp === 1 ? 0.55 : sp === 2 ? 0.65 : sp === 3 ? 0.85 : 0.95;
      uwVegScatter.add(pick(vProtos[sp]), x, b - 0.02, z, rnd() * 6.2832, baseSc, tintVar(1.0, 1.0, 0.98), 0.85 + rnd() * 0.38, stiff, rnd());
    }
  };

  // A) Enrich ALL existing `reef.heads` (guarantees `shot=6`, close-up, and lagoon reefs burst with life!)
  for (let i = 0; i < reef.heads.length; i++) {
    const h = reef.heads[i];
    dressReefCluster(h.x, h.z, true);
    extraAnchors.push([h.x, h.top, h.z, h.r || 2.0, 0]);
  }

  // B) Biome-driven coastal boulder aprons, rocky shelves, & drop-off outcrops around the island
  const nBoulders = Math.round(140 * Math.min(f, 1.25));
  for (let i = 0; i < nBoulders; i++) {
    const ang = rnd() * 6.2832;
    const rad = 115 + rnd() * 145;
    const x = Math.cos(ang) * rad + (rnd() - 0.5) * 35;
    const z = Math.sin(ang) * rad + (rnd() - 0.5) * 35;
    if (!uwClearOfWrecks(x, z)) continue;
    const b = bedAt(x, z);
    if (b > -0.45 || b < -14.5) continue;
    // Stay clear of western surf beach shallow strip (shore.js domain)
    if (x < -112 && b > -1.8) continue;
    const sl = slopeAt(x, z);
    const rockyBias = patchN(x, z, 0.032) * 0.65 + Math.min(1, sl * 4.5) * 0.55;
    if (rockyBias < 0.44 && rnd() > 0.25) continue;
    // Cluster 2-5 boulders + rubble + sea moss + kelp on rocky shelves!
    const grp = 2 + ((rnd() * 4) | 0);
    for (let g = 0; g < grp; g++) {
      const gx = x + (rnd() - 0.5) * 5.5, gz = z + (rnd() - 0.5) * 5.5;
      const gb = bedAt(gx, gz);
      if (gb > -0.35 || gb < -15.5) continue;
      const st = g === 0 ? (sl > 0.14 ? 1 : 0) : (rnd() < 0.35 ? 3 : rnd() < 0.68 ? 0 : 1);
      const sc = (g === 0 ? 1.05 + rnd() * 1.45 : 0.55 + rnd() * 0.95);
      const sy = st === 1 ? (0.45 + rnd() * 0.35) : (0.58 + rnd() * 0.55);
      scatter.add(pick(bProtos[st]), gx, gb - 0.14 * sc, gz, rnd() * 6.2832, sc, tintVar(0.92, 0.95, 0.92), sy, 1, rnd());
      if (g === 0) {
        reef.blocks.push(gx, gb + 0.35 * sc, gz, sc * 0.95);
        extraAnchors.push([gx, gb, gz, sc, 1]);
      }
      // Sea moss & rockweed & red algae clinging right around every submerged boulder
      for (let m = 0; m < 2; m++) {
        const ma = rnd() * 6.2832, md = sc * (0.45 + rnd() * 0.7);
        const mx = gx + Math.cos(ma) * md, mz = gz + Math.sin(ma) * md, mb = bedAt(mx, mz);
        if (mb < -0.38 && mb > -14) {
          const sp = rnd() < 0.35 ? 5 : rnd() < 0.65 ? 3 : rnd() < 0.85 ? 1 : 2;
          uwVegScatter.add(pick(vProtos[sp]), mx, mb - 0.02, mz, rnd() * 6.2832, 0.72 + rnd() * 0.65, tintVar(1.0, 1.0, 0.98), 0.82 + rnd() * 0.38, sp === 1 ? 0.55 : 0.82, rnd());
        }
      }
    }
    // Add organic coral bommie on ~40% of sunlit boulder clusters
    if (b < -1.0 && b > -10.5 && rnd() < 0.42) dressReefCluster(x + (rnd() - 0.5) * 2.5, z + (rnd() - 0.5) * 2.5, false);
  }

  // C) Dense Heavy Underwater Vegetation Beds (Giant Kelp Forests + Seagrass Meadows + Rocky Seaweed Gardens)
  // 1) Giant Kelp Forests on deeper rocky shelves & reef edges (-2.4m to -12.5m)
  const nKelpGroves = Math.round(68 * Math.min(f, 1.25));
  for (let g = 0; g < nKelpGroves; g++) {
    let gx, gz;
    if (g < extraAnchors.length && rnd() < 0.55) {
      const a = extraAnchors[g];
      const ang = rnd() * 6.2832, d = 2.8 + rnd() * 6.5;
      gx = a[0] + Math.cos(ang) * d; gz = a[2] + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 128 + rnd() * 135;
      gx = Math.cos(ang) * rad; gz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(gx, gz)) continue;
    const gb = bedAt(gx, gz);
    if (gb > -2.1 || gb < -12.5) continue;
    // Plant a dense swaying kelp stand (5-11 tall kelp stalks + rockweed + sea lettuce understory)
    const stalks = 5 + ((rnd() * 6) | 0);
    for (let k = 0; k < stalks; k++) {
      const ka = rnd() * 6.2832, kd = Math.sqrt(rnd()) * 4.2;
      const kx = gx + Math.cos(ka) * kd, kz = gz + Math.sin(ka) * kd, kb = bedAt(kx, kz);
      if (kb > -1.9 || kb < -13) continue;
      const avail = Math.max(0.9, -kb - 0.35);
      const sc = Math.min(1.18, avail / 3.3) * (0.72 + rnd() * 0.48);
      uwVegScatter.add(pick(vProtos[0]), kx, kb - 0.04, kz, rnd() * 6.2832, sc, tintVar(0.96, 1.0, 0.94), 0.85 + rnd() * 0.35, 0.68 + rnd() * 0.22, rnd());
      // Understory: long ferns take the AG shelf look; rockweed / red / lettuce fill gaps.
      if (rnd() < 0.78) {
        const sp = rnd() < 0.48 ? 6 : rnd() < 0.7 ? 3 : rnd() < 0.88 ? 2 : 1;
        const maxH = Math.max(0.5, -kb - 0.3);
        const scU = sp === 6
          ? Math.min(1.08, maxH / 3.6) * (0.7 + rnd() * 0.45)
          : (0.75 + rnd() * 0.62);
        uwVegScatter.add(pick(vProtos[sp]), kx + (rnd() - 0.5) * 1.1, kb - 0.02, kz + (rnd() - 0.5) * 1.1, rnd() * 6.2832, scU, tintVar(1.0, 1.0, 0.98), 0.8 + rnd() * 0.4, sp === 6 ? 0.55 : sp === 1 ? 0.52 : 0.74, rnd());
      }
    }
  }

  // 1b) Long Abyssal Fern groves — AG-style dense frond stands on mid shelves & basin lips.
  // Seeded near outer-reef camera (shot 6 ~235,-4.5,20) so Places stills show the look.
  const fernAnchors = [
    [228, 12], [238, 18], [242, 28], [222, 8], [248, 6],
    [-48, -72], [8, -78], [62, -30], [-28, 88], [18, 70],
    [160, -40], [190, 40], [280, -160], [300, -180]
  ];
  const nFernGroves = Math.round(42 * Math.min(f, 1.25));
  for (let g = 0; g < nFernGroves; g++) {
    let gx, gz;
    if (g < fernAnchors.length) {
      const a = fernAnchors[g];
      gx = a[0] + (rnd() - 0.5) * 14;
      gz = a[1] + (rnd() - 0.5) * 14;
    } else if (g < extraAnchors.length + fernAnchors.length && rnd() < 0.5) {
      const a = extraAnchors[(g - fernAnchors.length) % Math.max(1, extraAnchors.length)];
      const ang = rnd() * 6.2832, d = 2.2 + rnd() * 7.5;
      gx = a[0] + Math.cos(ang) * d; gz = a[2] + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 120 + rnd() * 140;
      gx = Math.cos(ang) * rad; gz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(gx, gz)) continue;
    const gb = bedAt(gx, gz);
    if (gb > -1.5 || gb < -11.5) continue;
    if (gx < -112 && gb > -1.8) continue;
    const stalks = 9 + ((rnd() * 8) | 0);
    for (let k = 0; k < stalks; k++) {
      const ka = rnd() * 6.2832, kd = Math.sqrt(rnd()) * 3.8;
      const kx = gx + Math.cos(ka) * kd, kz = gz + Math.sin(ka) * kd, kb = bedAt(kx, kz);
      if (kb > -1.35 || kb < -12) continue;
      const avail = Math.max(0.9, -kb - 0.32);
      // Keep tips submerged: scale from available water column, but prefer fuller AG height.
      const sc = Math.min(1.35, avail / 3.2) * (0.85 + rnd() * 0.45);
      uwVegScatter.add(pick(vProtos[6]), kx, kb - 0.03, kz, rnd() * 6.2832, sc, tintVar(1.02, 1.05, 1.04), 0.92 + rnd() * 0.28, 0.48 + rnd() * 0.22, rnd());
      // Companion ground-cluster ferns at the feet (AG dense carpet without cloning AG types 5/7).
      if (rnd() < 0.72) {
        const sc2 = sc * (0.55 + rnd() * 0.4);
        uwVegScatter.add(pick(vProtos[6]), kx + (rnd() - 0.5) * 1.2, kb - 0.02, kz + (rnd() - 0.5) * 1.2, rnd() * 6.2832, sc2, tintVar(1.0, 1.02, 1.0), 0.85 + rnd() * 0.3, 0.48, rnd());
      }
    }
  }

  // 2) Lush Long Swaying Seagrass / Eelgrass Meadows across sandy & silty lagoon channels (-0.75m to -7.5m)
  const nMeadows = Math.round(92 * Math.min(f, 1.25));
  for (let m = 0; m < nMeadows; m++) {
    let mx, mz;
    if (m < reef.heads.length * 2 && reef.heads.length > 0) {
      const h = reef.heads[m % reef.heads.length];
      const ang = rnd() * 6.2832, d = 1.8 + rnd() * 7.8;
      mx = h.x + Math.cos(ang) * d; mz = h.z + Math.sin(ang) * d;
    } else {
      const ang = rnd() * 6.2832, rad = 110 + rnd() * 118;
      mx = Math.cos(ang) * rad; mz = Math.sin(ang) * rad;
    }
    if (!uwClearOfWrecks(mx, mz)) continue;
    const mb = bedAt(mx, mz);
    if (mb > -0.7 || mb < -8.0 || (mx < -112 && mb > -1.8)) continue;
    const clumps = 6 + ((rnd() * 8) | 0);
    for (let c = 0; c < clumps; c++) {
      const ca = rnd() * 6.2832, cd = Math.sqrt(rnd()) * 4.8;
      const cx = mx + Math.cos(ca) * cd, cz = mz + Math.sin(ca) * cd, cb = bedAt(cx, cz);
      if (cb > -0.6 || cb < -8.5) continue;
      const avail = Math.max(0.42, -cb - 0.25);
      const sp = rnd() < 0.78 ? 4 : rnd() < 0.90 ? 1 : 5;
      const sc = Math.min(1.35, avail / 1.15) * (0.72 + rnd() * 0.55);
      uwVegScatter.add(pick(vProtos[sp]), cx, cb - 0.03, cz, rnd() * 6.2832, sc, tintVar(0.95, 1.02, 0.96), 0.82 + rnd() * 0.42, sp === 1 ? 0.5 : 0.62 + rnd() * 0.25, rnd());
    }
  }

  // D) Full heightfield floor cover. Existing reef / kelp / fern groves stay.
  // A jittered grid fills the rest of the submerged bed so a dive off the coral
  // garden is planted, with habitat weights that fade rather than hard-cut.
  const coverRnd = seeded(7721);
  const coverK = Math.min(((q.seagrass || 760) / 1720), 1.35);
  const step = coverK < 0.48 ? 12.4 : coverK < 0.92 ? 9.6 : 8.2;
  const extent = 528;
  const sat01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  for (let gz = -extent; gz <= extent; gz += step) {
    for (let gx = -extent; gx <= extent; gx += step) {
      const x = gx + (coverRnd() - 0.5) * step * 0.88;
      const z = gz + (coverRnd() - 0.5) * step * 0.88;
      if (Math.hypot(x, z) > 534) continue;
      if (!uwClearOfWrecks(x, z)) continue;
      const b = bedAt(x, z);
      if (b > -0.52 || b < -22.5) continue;
      if (x < -112 && b > -1.8) continue;
      const sl = slopeAt(x, z);
      if (sl > 0.74) continue;
      const sandMeadow = sat01((-b - 0.52) / 1.35) * sat01((8.4 + b) / 3.1) * sat01(0.58 - sl);
      const kelpShelf = sat01((-b - 1.7) / 2.1) * sat01((13.8 + b) / 4.1) * sat01(0.12 + sl * 1.5);
      const fernShelf = sat01((-b - 1.35) / 1.9) * sat01((15.0 + b) / 4.6);
      const deepTurf = sat01((-b - 7.6) / 4.2) * sat01((22.4 + b) / 6.2);
      const patch = patchN(x, z, 0.041);
      const density = sat01(0.32 + 0.58 * sandMeadow + 0.68 * fernShelf + 0.42 * kelpShelf + 0.30 * deepTurf) * (0.62 + 0.38 * patch);
      if (coverRnd() > density * Math.min(coverK + 0.22, 1.28)) continue;
      const nHere = 2 + ((coverRnd() * (2.2 + 3.4 * Math.max(sandMeadow, fernShelf))) | 0);
      for (let k = 0; k < nHere; k++) {
        const px = x + (coverRnd() - 0.5) * step * 0.72;
        const pz = z + (coverRnd() - 0.5) * step * 0.72;
        if (!uwClearOfWrecks(px, pz)) continue;
        const pb = bedAt(px, pz);
        if (pb > -0.5 || pb < -22.5) continue;
        const avail = Math.max(0.38, -pb - 0.28);
        let sp = 4;
        if (fernShelf > 0.22 && coverRnd() < 0.48 + 0.36 * fernShelf) sp = 6;
        else if (kelpShelf > 0.22 && coverRnd() < 0.42) sp = 0;
        else if (deepTurf > 0.3 && coverRnd() < 0.5) sp = coverRnd() < 0.62 ? 6 : 5;
        else if (sandMeadow > 0.25) sp = coverRnd() < 0.74 ? 4 : coverRnd() < 0.88 ? 1 : 5;
        else sp = coverRnd() < 0.4 ? 3 : coverRnd() < 0.7 ? 2 : 5;
        const sc = (sp === 0 || sp === 6)
          ? Math.min(sp === 6 ? 1.32 : 1.14, avail / (sp === 6 ? 3.2 : 3.5)) * (0.8 + coverRnd() * 0.42)
          : Math.min(1.32, avail / 1.08) * (0.72 + coverRnd() * 0.5);
        const stiff = sp === 0 ? 0.74 : sp === 6 ? 0.5 : sp === 4 ? 0.58 : 0.7;
        uwVegScatter.add(pick(vProtos[sp]), px, pb - 0.025, pz, coverRnd() * 6.2832, sc, tintVar(0.98, 1.02, 0.98), 0.86 + coverRnd() * 0.36, stiff, coverRnd());
        // Companion ferns at the feet so shelf stands read as groves, not isolated stalks.
        if (sp === 6 && coverRnd() < 0.62) {
          const fx = px + (coverRnd() - 0.5) * 1.35, fz = pz + (coverRnd() - 0.5) * 1.35;
          const fb = bedAt(fx, fz);
          if (fb < -0.55 && fb > -16 && uwClearOfWrecks(fx, fz)) {
            uwVegScatter.add(pick(vProtos[6]), fx, fb - 0.02, fz, coverRnd() * 6.2832, sc * (0.52 + coverRnd() * 0.38), tintVar(1.0, 1.02, 1.0), 0.84 + coverRnd() * 0.28, 0.48, coverRnd());
          }
        }
      }
      if (coverRnd() < 0.08 + 0.12 * kelpShelf) {
        const st = sl > 0.16 ? 1 : coverRnd() < 0.55 ? 0 : 3;
        const scB = 0.55 + coverRnd() * 0.95;
        scatter.add(pick(bProtos[st]), x, b - 0.1 * scB, z, coverRnd() * 6.2832, scB, tintVar(0.92, 0.94, 0.92), 0.62 + coverRnd() * 0.4, 1, coverRnd());
        if (coverRnd() < 0.35) extraAnchors.push([x, b, z, scB, 2]);
      }
      if (b < -1.05 && b > -11.5 && coverRnd() < 0.045 + 0.06 * fernShelf) {
        dressReefCluster(x + (coverRnd() - 0.5) * 2.2, z + (coverRnd() - 0.5) * 2.2, false);
      }
    }
  }

  return { anchors: extraAnchors };
}

// ---- Expanded Marine Life: Yellow Tang, Neon Anthias, plus Benthic Reef Crab, Sea Star, and Sea Urchin!
// Species indices appended via __wwAppendFishSpecies:
//   sp 12: Yellow Tang (vibrant lemon-gold disc tang schooling over coral)
//   sp 13: Reef Anthias (luminous coral-orange / magenta clouds hovering over coral heads)
//   sp 14: Reef Crab (benthic sideways scuttler on seabed & rocks)
//   sp 15: Reef Sea Star / Starfish (5-armed vermilion/cobalt benthic crawler clinging to rocks & sand)
//   sp 16: Purple Sea Urchin (spiny crevice grazer clustering around boulders & coral bases)
let UW_SP0 = -1;
function registerExtraMarineSpecies() {
  if (UW_SP0 >= 0) return UW_SP0;
  UW_SP0 = FISH_SPECIES.length;
  FISH_SPECIES.push(
    { name: 'yellow tang', skinId: 90, len: [0.14, 0.19], sb: 0.76, top: [0.28, 0.48, 0.95], bot: [0.27, 0.50, 0.95], wid: [0.055, 0.40, 0.75], ped: 0.042,
      tail: [0.22, 0.28, 0.15], dorsal: [0.22, 0.76, 0.095, 3], anal: [0.46, 0.76, 0.095, 3], pect: [0.28, -0.03, 0.19, 0.55], eye: [0.10, 0.05, 0.025, 0.08],
      fin: [[0.92, 0.78, 0.08], [0.98, 0.88, 0.18]],
      role: 2, cruise: 0.28, burst: 1.2, turn: 4.5, sep: 0.18, clear: 0.14, top_: 0.42, shy: 1.5, wander: 0.35, idle: 0.35, coh: 1.35, ali: 0.65, wag: 0.95, scull: 1.15, prey: 1, graze: 0.55 },
    { name: 'reef anthias', skinId: 91, len: [0.075, 0.11], sb: 0.72, top: [0.14, 0.40, 0.78], bot: [0.13, 0.44, 0.82], wid: [0.055, 0.36, 0.72], ped: 0.032,
      tail: [0.68, 0.38, 0.05], dorsal: [0.24, 0.70, 0.08, 3], anal: [0.48, 0.70, 0.07, 0], pect: [0.26, -0.03, 0.18, 0.55], eye: [0.08, 0.035, 0.026, 0.1],
      fin: [[0.94, 0.38, 0.18], [0.88, 0.24, 0.56]],
      role: 0, cruise: 0.24, burst: 1.1, turn: 6.5, sep: 0.09, clear: 0.12, top_: 0.38, shy: 1.4, wander: 0.55, idle: 0.25, coh: 1.45, ali: 0.6, wag: 1.1, scull: 1.1, prey: 1 },
    { name: 'reef crab', skinId: 92, len: [0.18, 0.28], benthic: 1, customMesh: 'crab',
      role: 3, cruise: 0.16, burst: 0.55, turn: 6.0, sep: 0.25, clear: 0, top_: 0.1, shy: 1.2, wander: 0.3, idle: 0.5, coh: 0.4, ali: 0, wag: 0.2, scull: 0.2, prey: 1 },
    { name: 'reef starfish', skinId: 93, len: [0.20, 0.32], benthic: 2, customMesh: 'starfish',
      role: 3, cruise: 0.015, burst: 0.03, turn: 1.5, sep: 0.25, clear: 0, top_: 0.1, shy: 0.1, wander: 0.1, idle: 1.0, coh: 0.2, ali: 0, wag: 0.02, scull: 0.02, prey: 0 },
    { name: 'sea urchin', skinId: 94, len: [0.14, 0.22], benthic: 3, customMesh: 'urchin',
      role: 3, cruise: 0.008, burst: 0.015, turn: 1.0, sep: 0.18, clear: 0, top_: 0.1, shy: 0.05, wander: 0.05, idle: 1.0, coh: 0.2, ali: 0, wag: 0.01, scull: 0.01, prey: 0 }
  );
  return UW_SP0;
}

// Procedural 3-LOD benthic invertebrate meshes (scaled to unit length = 1m, rendered via fish pipeline!)
function makeBenthicMesh(kind, lod) {
  const m = new Mesh();
  const addEllip = (cx, cy, cz, rx, ry, rz, segU, segV, col, vKind, uvx) => {
    const rows = [];
    for (let j = 0; j <= segV; j++) {
      const v = j / segV, th = v * Math.PI, st = Math.sin(th), ct = Math.cos(th);
      const row = [];
      for (let i = 0; i <= segU; i++) {
        const u = i / segU, ph = u * 6.2832, cp = Math.cos(ph), sp = Math.sin(ph);
        const nx = st * cp, ny = ct, nz = st * sp;
        row.push(m.v(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, col[0], col[1], col[2], 0, vKind, uvx, ny));
      }
      rows.push(row);
    }
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        m.tri(rows[j][i], rows[j + 1][i], rows[j][i + 1]);
        m.tri(rows[j][i + 1], rows[j + 1][i], rows[j + 1][i + 1]);
      }
    }
  };
  const addLimb = (pts, r0, r1, sides, col, sw) => {
    tube(m, pts, sides, false, (u) => [r0 + (r1 - r0) * u, col[0], col[1], col[2], sw * u, 5, 0.5, u]);
  };

  if (kind === 'crab') {
    const sU = lod === 0 ? 10 : 6, sV = lod === 0 ? 6 : 4;
    // Broad sculpted crimson-rust carapace
    addEllip(0, 0.14, 0, 0.30, 0.13, 0.38, sU, sV, [0.76, 0.24, 0.14], 5, 0.45);
    // Two eyestalks & dark eyes
    for (const sg of [-1, 1]) {
      addEllip(0.24, 0.23, sg * 0.11, 0.036, 0.036, 0.036, 5, 4, [0.05, 0.05, 0.05], 7, 0);
      // Raised front pincers
      addLimb([[0.18, 0.11, sg * 0.18], [0.36, 0.16, sg * 0.32], [0.46, 0.20, sg * 0.20]], 0.055, 0.032, lod ? 4 : 5, [0.84, 0.32, 0.16], 0.12);
      // 4 splayed walking legs per side
      const nLegs = lod === 2 ? 2 : 4;
      for (let l = 0; l < nLegs; l++) {
        const lx = 0.08 - l * 0.10;
        const spread = 0.30 + l * 0.04;
        addLimb([[lx, 0.11, sg * 0.24], [lx - 0.04, 0.18, sg * (spread + 0.18)], [lx - 0.08, 0.01, sg * (spread + 0.34)]], 0.028, 0.012, lod ? 3 : 4, [0.68, 0.22, 0.12], 0.25);
      }
    }
  } else if (kind === 'starfish') {
    // 5-armed tapered textured reef starfish
    const sides = lod === 0 ? 6 : 4;
    addEllip(0, 0.055, 0, 0.18, 0.065, 0.18, lod ? 6 : 10, 4, [0.90, 0.34, 0.14], 5, 0.35);
    for (let arm = 0; arm < 5; arm++) {
      const a = (arm / 5) * 6.2832;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [
        [ca * 0.08, 0.055, sa * 0.08],
        [ca * 0.26, 0.045, sa * 0.26],
        [ca * 0.44, 0.032, sa * 0.44],
        [ca * 0.56, 0.022, sa * 0.56],
      ];
      addLimb(pts, 0.095, 0.018, sides, [0.90, 0.34, 0.14], 0.01);
    }
  } else {
    // Spiny purple-obsidian sea urchin
    addEllip(0, 0.16, 0, 0.22, 0.16, 0.22, lod ? 6 : 10, lod ? 4 : 6, [0.16, 0.08, 0.26], 5, 0.5);
    const nSp = lod === 0 ? 28 : lod === 1 ? 16 : 9;
    const sides = 3;
    for (let k = 0; k < nSp; k++) {
      const y = 0.08 + (k / nSp) * 0.90;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = k * 2.39996;
      const dx = Math.cos(a) * r, dy = y, dz = Math.sin(a) * r;
      addLimb([[dx * 0.16, 0.14 + dy * 0.13, dz * 0.16], [dx * 0.48, 0.14 + dy * 0.44, dz * 0.48]], 0.018, 0.003, sides, [0.12, 0.06, 0.22], 0.04);
    }
  }
  return m;
}

// Called at the end of FishLife constructor to enrich marine life (yellow tangs, anthias, more turtles & rays, crabs, starfish, urchins)
function spawnExtraMarineLife(ctx, world, reef, q) {
  const sp0 = registerExtraMarineSpecies();
  const { S, school, tour, heads, rnd, f } = ctx;
  const bedAt = (x, z) => fieldSample(world, x, z);
  const clampSchool = Math.min(f, 1.25);

  // 1) Vibrant Yellow Tang foraging trios & schools around reef heads
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    if (rnd() < 0.65) {
      school(sp0, Math.max(3, Math.round((4 + rnd() * 5) * clampSchool)), [h.x, Math.min(h.top + 0.55, -0.45), h.z], 1.4, tour(h, 22, 4, 0.7, 0.55), 5);
    }
    // 2) Luminous Reef Anthias clouds hovering over coral heads
    if (rnd() < 0.72) {
      school(sp0 + 1, Math.max(5, Math.round((8 + rnd() * 10) * clampSchool)), [h.x + (rnd() - 0.5) * 1.4, Math.min(h.top + 0.72, -0.45), h.z + (rnd() - 0.5) * 1.4], 1.25, null, 0);
    }
  }

  // 3) Extra Green Sea Turtles (sp 8) & Spotted Eagle Rays (sp 9) gliding gracefully over lagoon & drop-offs
  if (heads.length > 2) {
    for (let t = 0; t < 2; t++) {
      const h = heads[(t * 3 + 1) % heads.length];
      const rt = tour(h, 34, 5, 1.0, 0.9);
      if (rt.length > 2) school(8, 1, [h.x, Math.min(h.top + 1.05, -0.9), h.z], 1.2, rt, 6);
    }
    for (let r = 0; r < 2; r++) {
      const h = heads[(r * 4 + 2) % heads.length];
      const rt = tour(h, 42, 6, 1.1, 1.1);
      if (rt.length > 2) school(9, 2, [h.x, Math.min(h.top + 1.2, -1.0), h.z], 2.2, rt, 2);
    }
  }

  // 4) Benthic fauna around reef heads & lagoon shallows: Crabs (sp0+2), Starfish (sp0+3), Urchins (sp0+4)
  for (let i = 0; i < heads.length; i++) {
    const h = heads[i];
    // Reef crabs scuttling near reef margins
    if (rnd() < 0.78) {
      const a = rnd() * 6.2832, d = 1.0 + rnd() * 2.4;
      const cx = h.x + Math.cos(a) * d, cz = h.z + Math.sin(a) * d, cb = bedAt(cx, cz);
      if (cb < -0.5 && cb > -10) school(sp0 + 2, 2 + ((rnd() * 3) | 0), [cx, cb + 0.02, cz], 1.8, null, 0);
    }
    // Starfish clinging on sandy reef beds & rock margins
    if (rnd() < 0.88) {
      const a = rnd() * 6.2832, d = 0.75 + rnd() * 2.5;
      const sx = h.x + Math.cos(a) * d, sz = h.z + Math.sin(a) * d, sb = bedAt(sx, sz);
      if (sb < -0.45 && sb > -11) school(sp0 + 3, 2 + ((rnd() * 4) | 0), [sx, sb + 0.01, sz], 2.2, null, 0);
    }
    // Sea urchins tucked in coral & boulder crevices
    if (rnd() < 0.82) {
      const a = rnd() * 6.2832, d = 0.45 + rnd() * 1.9;
      const ux = h.x + Math.cos(a) * d, uz = h.z + Math.sin(a) * d, ub = bedAt(ux, uz);
      if (ub < -0.5 && ub > -12) school(sp0 + 4, 3 + ((rnd() * 5) | 0), [ux, ub + 0.01, uz], 1.4, null, 0);
    }
  }
}
