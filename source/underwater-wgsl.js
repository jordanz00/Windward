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
// God rays already hold the web for this point. Focus reads that same web.
fn uwWaveFocusFrom(w: UwWeb, depth: f32) -> vec4<f32> {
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
fn uwWaveFocus(xz: vec2<f32>, depth: f32) -> vec4<f32> {
  return uwWaveFocusFrom(uwLensWeb(xz, depth), depth);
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
    let focus = uwWaveFocusFrom(lens, deep);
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

