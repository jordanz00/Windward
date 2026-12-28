// Water and shore-fluid WGSL.
// Assembled by shaderCode. The WGSL text is the same shader the page already compiled.
function shaderWaterWgsl(c) {
  const res = c.res, span = c.span, wgrid = c.wgrid, samples = c.samples;
  const texel = c.texel, edgeGain = c.edgeGain, deferred = c.deferred, aces = c.aces;
  return `@fragment fn fsWater(in: WaterV) -> @location(0) vec4<f32> {
  var dep = 0.0;
  var clear = 0.0;
  for (var i = 0; i < ${samples}; i++) {
    let di = textureLoad(sceneDepth, vec2<i32>(in.clip.xy), i);
    dep = max(dep, di);
    if (in.clip.z < di) { clear += ${(1 / samples).toFixed(4)}; }
  }
  if (clear <= 0.0) {
    discard;
    return vec4<f32>(0.0);
  }
  let fOwn = fluidZoneOwn(in.xz0);
  // No hard ownership discard — alpha feathers FFT under FLIP so geometry never pops out.
  let gnd = sampleField(in.world.xz).x;
  // Fully underground mesh is gone. Waterline and wash runup use alpha, not an 8 cm cliff.
  if (gnd > in.world.y + 0.32) { discard; }

  let coast = sampleCoast(in.xz0);
  let scale = coast.y;
  let bed = coast.x;
  let depthW = max(-bed, 0.08);
  let distS = length(in.world - F.camPos);
  let distH = length(in.xz0 - F.camPos.xz);
  let pix = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.004);
  let open = mix(0.28, 1.0, scale);
  let elev = max(abs(F.camPos.y - in.world.y), 0.08);
  let foot = pix / pow(elev / max(distS, 0.1), 0.6);
  let footLong = pix / max(elev / max(distS, 0.1), 0.01);
  let ww = waveWeights(distS, foot, footLong, scale);
  let band = seaBands(distS, foot);
  let lod = seaLod(distH, depthW);
  let dFade = smoothstep(0.02, 1.35, depthW);

  // Multi-cascade spectral slopes, Jacobian folding, and whole-island breaking-wave surf (Tier B)
  let shD = shapeDisp(in.xz0);
  let ocn = shapeField(in.xz0);
  let chp = chopField(in.xz0, foot);
  let gl = glintSlope(in.xz0, max(foot, footLong * 0.5));
  let rip = ripAt(in.xz0);
  var cap = vec2<f32>(0.0);
  if (ww.w > 0.015) { cap = capillary(in.xz0, distS * foot / pix); }
  let cw = islandShoreWave(in.xz0, coast);

  // Spectral slopes quiet as the FLIP sheet takes the pixel, so the two normals meet.
  // Slopes are read at the size of the pixel's footprint. Seen low, that footprint is long,
  // and a point sample of the cascades there comes back as a regular lattice of glints.
  let span = max(foot, footLong * 0.5);
  let slopeSwell = shapeSlope(in.xz0, span) * ww.y * lod.x * dFade * (1.0 - fOwn * 0.65 * smoothstep(34.0, 6.0, distS));
  let slopeChop = chopSlope(in.xz0, foot, span) * ww.z * dFade;
  let slopeGlint = gl * (ww.w * 0.55 * (1.0 - band.z * 0.75)) * open;
  let slopeCoast = cw.grad * cw.weight * 0.92 * smoothstep(-0.3, 0.45, coast.z);
  let slopeTot = mix(slopeSwell, slopeSwell * 0.32 + slopeCoast, cw.weight * 0.88)
    + slopeChop + slopeGlint
    + vec2<f32>(-rip.y * ww.y * lod.y, -rip.z * ww.y * lod.y) * dFade
    - cap * ww.w;

  let slopeVar = dot(slopeChop + slopeGlint, slopeChop + slopeGlint);
  // LEAN moments: unresolved neighbour slopes widen roughness without a moment pyramid.
  let leanStep = max(foot, 0.35);
  // The 4.5 m tile repeats many times inside a far pixel. There the moment mips below hold it.
  let glintK = 1.0 - smoothstep(0.25, 1.1, foot);
  let sL = chopSlope(in.xz0 - vec2<f32>(leanStep, 0.0), foot, span) + glintK * glintSlope(in.xz0 - vec2<f32>(leanStep, 0.0), span);
  let sR = chopSlope(in.xz0 + vec2<f32>(leanStep, 0.0), foot, span) + glintK * glintSlope(in.xz0 + vec2<f32>(leanStep, 0.0), span);
  let sD = chopSlope(in.xz0 - vec2<f32>(0.0, leanStep), foot, span) + glintK * glintSlope(in.xz0 - vec2<f32>(0.0, leanStep), span);
  let sU = chopSlope(in.xz0 + vec2<f32>(0.0, leanStep), foot, span) + glintK * glintSlope(in.xz0 + vec2<f32>(0.0, leanStep), span);
  let sMean = (sL + sR + sD + sU) * 0.25;
  let leanMom = (dot(sL - sMean, sL - sMean) + dot(sR - sMean, sR - sMean) + dot(sD - sMean, sD - sMean) + dot(sU - sMean, sU - sMean)) * 0.25;
  // LEAN slope-moment mips sit beside the neighbour moments and the slopeVar line.
  let leanMip = slopeMipVar(10, in.xz0, 180.0, span) * 0.35
    + slopeMipVar(11, in.xz0, 28.0, span) * 0.55
    + slopeMipVar(12, in.xz0, 4.5, span) * 0.85;
  var N = normalize(vec3<f32>(-slopeTot.x, 1.0, -slopeTot.y));
  let simNormal = max(in.live, in.wash * 0.8);
  if (simNormal > 0.02) {
    let pN = normalize(vec3<f32>(-in.nrm.x, 1.0, -in.nrm.z));
    // Resolved bore slope plus the ocean's small-scale surface structure.
    let nSim = normalize(pN + vec3<f32>(-slopeChop.x - slopeGlint.x, 0.0, -slopeChop.y - slopeGlint.y) * 0.68);
    N = normalize(mix(N, nSim, simNormal));
  }
  let nearShoreKeep = 1.0 - 0.45 * smoothstep(2.8, 0.4, depthW) * band.x;
  N = normalize(vec3<f32>(
    N.x * (1.0 - band.z * 0.52 * nearShoreKeep),
    mix(N.y, 1.0, band.z * 0.28 * nearShoreKeep),
    N.z * (1.0 - band.z * 0.52 * nearShoreKeep)
  ));
  if (F.wx.x > 0.01 && pix < 0.05 && band.x > 0.2) {
    let rr = rainRings(in.xz0) * (1.0 - smoothstep(0.02, 0.05, pix));
    N = normalize(N + vec3<f32>(rr.x, 0.0, rr.y) * ww.w);
  }
  // A coarse overhead sample shades as a hard edge even after the height is
  // rounded. Ease the lighting normal on this same mesh.
  let coarseLit = smoothstep(0.9, 2.2, foot) * cw.weight;
  N = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), coarseLit * 0.32));

  let V = normalize(F.camPos - in.world);
  let ndv = max(dot(N, V), 0.02);
  let reflK = sat(F.mat.y);
  // Toksvig micro-slope variance -> silky grazing sheen without distant aliasing
  let toksvig = sat((slopeVar + leanMom * 1.8 + leanMip * 0.9) * 0.16) * smoothstep(20.0, 260.0, distS);
  let rough = clamp(0.014 + sat(F.mat.x) * 0.055 + 0.012 * scale + band.w * 0.06
    + toksvig * 0.09 + 0.004 * smoothstep(30.0, 500.0, distS), 0.012, 0.18);
  let nF = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), mix(0.06, 0.42, smoothstep(18.0, 90.0, distH))));
  let fres = waterFresnel(max(dot(nF, V), 0.02), rough);

  // True spectral Jacobian whitecaps + whole-island Tier B breaking-crest, bore, and swash foam
  let shoal = smoothstep(3.5, 0.35, depthW);
  // Storm cover + rain lift whitecaps; pairs with FFT chopScale storm boost in app.js.
  // TideGlass Phase E: Tempest-class whitecap lift (still Jacobian foam — no new sim).
  let stormFoam = 1.0 + 0.88 * sat(F.mood.y) + 0.62 * sat(F.wx.x);
  let jacFold = sat(ocn.z * 0.85 + chp.z * 0.95 + smoothstep(0.76, 0.34, shD.w) * 0.65);
  // Seas break in groups, where the swell stands up under a gust. The short tiles fold
  // everywhere at once, so without this the whole sea carries the same even flecks.
  let gustQ = in.xz0 - F.windOff.zw;
  let gustN = n2(gustQ * 0.0083 + vec2<f32>(3.1, 7.7)) * 0.62 + n2(gustQ * 0.031 + vec2<f32>(9.4, 1.3)) * 0.38;
  let rough0 = sat(F.mood.y * 0.8 + F.wx.x);
  // Even a storm sea breaks in patches. Fully even cover laid a white sheet over it.
  let breaking = mix(smoothstep(0.50, 0.74, gustN) * smoothstep(0.02, 0.62, shD.y), 0.55 + 0.45 * smoothstep(0.30, 0.70, gustN), rough0);
  let wake = mix(smoothstep(0.50, 0.74, gustN) * smoothstep(-0.25, 0.45, shD.y), 0.55 + 0.45 * smoothstep(0.30, 0.70, gustN), rough0);
  let streakN = n2(oceanRot(in.xz0) * vec2<f32>(0.055, 0.26) + vec2<f32>(F.time * 0.06, 1.7));
  // The swell crest fold lands near 0.4 after the 0.85 scale. The old 0.28..0.88
  // ramp turned that into almost nothing, so the open sea stayed bare.
  let openCap = smoothstep(0.12, 0.58, jacFold) * smoothstep(0.18, 0.7, scale)
    * (0.42 + 0.58 * streakN) * (1.0 - shoal * 0.48);
  let openFoam = breaking * openCap * 0.82 * max(F.mood.w, 0.35) * stormFoam
    * (1.0 - smoothstep(0.65, 3.2, foot) * 0.72) * (1.0 - band.z * 0.65);
  // Persistent foam: Jacobian whitecaps advect downwind and decay. The crest ramp above stays.
  let foamWind = normalize(F.wind.xy + vec2<f32>(1e-3, 0.0));
  let jacA = sat(shapeField(in.xz0 - foamWind * 1.7).z * 0.85 + chopField(in.xz0 - foamWind * 1.7, foot).z * 0.95);
  let jacB = sat(shapeField(in.xz0 - foamWind * 3.4).z * 0.85 + chopField(in.xz0 - foamWind * 3.4, foot).z * 0.95);
  let foamAge = max(smoothstep(0.12, 0.58, jacA) * 0.62, smoothstep(0.12, 0.58, jacB) * 0.34);
  let persistFoam = wake * foamAge * (1.0 - shoal * 0.48) * max(F.mood.w, 0.35) * stormFoam * 0.55;
  // Stored foam maps. The two-sample lookback above stays as the fallback.
  // Foam maps are centred on the world origin. Texel (0,0) is the corner, not the island.
  let foamNear = max(oceanTapArr(oceanArr, 6, in.xz0 / 256.0 + vec2<f32>(0.5)).x, oceanTapArr(oceanArr, 8, in.xz0 / 256.0 + vec2<f32>(0.5)).x);
  let foamFar = max(oceanTapArr(oceanArr, 7, in.xz0 / 1024.0 + vec2<f32>(0.5)).x, oceanTapArr(oceanArr, 9, in.xz0 / 1024.0 + vec2<f32>(0.5)).x);
  let storedFoam = wake * max(foamNear, foamFar * 0.82) * (1.0 - shoal * 0.48) * max(F.mood.w, 0.35) * stormFoam * 0.62;
  let brkNoise = 0.55 + 0.45 * n2(in.xz0 * 0.32 + vec2<f32>(F.time * 0.18, -F.time * 0.14));
  // Crest and bore used to be continuous lines of constant shore distance.
  // From above that is zebra stripes. Break them along the coast. The swash
  // sheet stays water and does not add a bright band.
  let nSea = coastNormal(in.xz0);
  let alongS = dot(in.xz0, vec2<f32>(-nSea.y, nSea.x));
  let gap = n2(vec2<f32>(alongS * 0.041, coast.z * 0.03) + vec2<f32>(F.time * 0.04, 3.0));
  let gap2 = n2(vec2<f32>(alongS * 0.12, F.time * 0.07));
  let foamGap = smoothstep(0.42, 0.8, gap * 0.62 + gap2 * 0.38);
  var shoreFoam = sat(cw.crest * 0.4 * foamGap + cw.bore * 0.1 * foamGap * brkNoise) * cw.weight;
  // Solver foam rides this mesh, broken along the coast so it is not a stripe.
  let shSea = shoreFetch(in.xz0);
  shoreFoam = sat(max(shoreFoam, shSea.foam * shSea.inside * foamGap));
  if (in.live > 0.01) {
    let flow = coastRead(in.xz0);
    let entrained = sat(flow.w / max(flow.x, 0.025));
    shoreFoam = mix(shoreFoam, max(entrained, shSea.foam * shSea.inside * fOwn), in.live);
  }
  let foamDens = sat(openFoam + persistFoam + storedFoam + shoreFoam);
  // Lace only. Mixing the raw band back in painted a solid white stripe.
  let foam = foamCover(in.xz0, foamDens, foot);

  let ukSurf = underK();
  var colU = vec3<f32>(0.0);
  var haveU = false;
  if (ukSurf > 0.015) {
    let lit0 = cloudShade(in.xz0, 0.0);
    let I = normalize(in.world - F.camPos);
    // cosUp > 0 means the ray is leaving the water. The old test dotted I with the
    // downward normal, which is negative on every upward view, so that window transmitted nothing.
    let cosUp = dot(I, N);
    var win = 0.0;
    var fr = 1.0;
    var sky = vec3<f32>(0.0);
    if (cosUp > 0.0) {
      fr = fresnelDielectric(cosUp, 1.333);
      win = 1.0 - fr;
      let rr = refract(I, -N, 1.333);
      let r2 = dot(rr, rr);
      if (r2 > 1e-6 && win > 0.001) {
        // skyColor already draws the solar disc. A second analytic sun is not added here.
        sky = skyColor(rr * inverseSqrt(r2)) * vec3<f32>(0.94, 0.97, 0.98) * (0.76 + 0.26 * lit0);
      }
    } else {
      let ci = sat(-cosUp);
      let kWin = 1.0 - 1.769 * (1.0 - ci * ci);
      win = smoothstep(-0.04, 0.34, kWin);
      let rr = refract(I, -N, 1.333);
      let sd = max(dot(normalize(rr + vec3<f32>(1e-5)), F.sunDir), 0.0);
      fr = pow5(1.0 - sqrt(max(kWin, 0.0))) * 0.7;
      sky = skyColor(normalize(rr)) * vec3<f32>(0.94, 0.97, 0.98) * (0.76 + 0.26 * lit0)
        + F.sunCol * (pow(sd, 72.0) * 0.48 + pow(sd, 340.0) * 2.4) * (1.0 - fr) * lit0;
    }
    let down = reflect(I, -N);
    let deep = max(-bed, 0.2);
    let reachB = deep / max(-down.y, 0.05);
    // WPR-07 two-sided: underside bed uses the same waterColumn as the look-down sheet.
    let sandC = vec3<f32>(0.44, 0.52, 0.47) * F.day.rgb * mix(0.5, 1.0, lit0);
    let wbU = waterBody(lit0);
    let shoreBedU = smoothstep(-0.12, 0.05, bed);
    let bedCol = waterColumn(sandC, min(reachB, 28.0), lit0, shoreBedU, wbU);
    let refl = waterFogIn(in.world, down, min(reachB, 60.0)) * 0.78;
    colU = mix(mix(refl, bedCol, exp(-reachB * 0.09) * 0.55), sky, win);
    if (cosUp <= 0.0) {
      colU = mix(colU, sky * vec3<f32>(0.58, 0.72, 0.78), (1.0 - win) * fr * 0.2);
    }
    colU = applyFog(colU, in.world);
    colU = mix(colU, vec3<f32>(0.75, 0.78, 0.76) * F.day.rgb, foam * 0.28);
    haveU = true;
    if (ukSurf > 0.97) {
      if (F.uwDebug > 1.5 && F.uwDebug < 2.5) {
        // NON-PRODUCTION debug exit: tonemap-only (skips present vignette/sat).
        return vec4<f32>(tonemap(airOver(vec3<f32>(0.0), in.clip.xy) * 2.2), 1.0);
      }
      return vec4<f32>(airOver(colU, in.clip.xy), 1.0);
    }
  }

  let frag = in.clip;
  let lost = sat(smoothstep(0.24, 1.7, foot) * mix(0.45, 1.0, scale) + band.z * 0.55);
  let toCam = normalize(F.camPos.xz - in.xz0 + vec2<f32>(1e-4, 0.0));
  let sigV = length(N.xz) * 0.52 + 0.02;
  let aV = max(V.y, 1e-3) / max(sqrt(1.0 - V.y * V.y), 1e-3) / (1.4142 * sigV);
  let tilt = 0.28 * sigV * (1.0 - smoothstep(0.0, 2.5, aV));
  var reflN = normalize(mix(vec3<f32>(0.0, 1.0, 0.0), N, 1.0 - 0.58 * lost)
    + vec3<f32>(toCam.x, 0.0, toCam.y) * (0.045 * lost + tilt));
  let leeCalm = shoal * sat(1.05 - scale) * sat(abs(V.y) * 1.5);
  var Rdir = reflect(-V, reflN);
  Rdir.y = abs(Rdir.y) * 0.38 + max(Rdir.y, 0.0) * 0.62;
  Rdir = normalize(Rdir);
  // One reflection model with SSFR (sky → planar → SSR) so alongshore seams match.
  var reflCol = reflectStack(in.world, Rdir, rough, foam) * reflK;
  reflCol = mix(reflCol, hazeColor(Rdir), band.z * 0.28);
  // Lee calm / lost energy still softens reflection strength without a second resolver.
  reflCol *= mix(1.0, 0.78, leeCalm * 0.55 + lost * 0.35);

  let lit = sunShadow(in.world);
  let sunLit = lit * cloudShade(in.xz0, 0.0);
  let wb = waterBody(sunLit);
  var base = wb.deep;
  if (dep < SKY_DEPTH) {
    var look = in.clip.xy;
    var sp = worldAt(look, dep);
    var d = in.world.y - sp.y;
    if (d > -0.05) {
      let bendScale = 6.8 * F.mat.z * (1.0 - sat(1.0 - distS / 6.0) * 0.62)
        * mix(1.0, 0.35, sat(1.0 - abs(V.y))) * mix(1.0, 0.35, leeCalm);
      let bend = N.xz * clamp(d, 0.0, 3.0) * bendScale;
      let shifted = clamp(look + bend, vec2<f32>(1.0), F.res - vec2<f32>(1.0));
      let rd = textureLoad(sceneDepth, vec2<i32>(shifted), 0);
      if (rd < SKY_DEPTH) {
        let rw = worldAt(shifted, rd);
        if (rw.y < in.world.y - 0.02 && rw.y < F.camPos.y + 2.0) { look = shifted; sp = rw; d = in.world.y - rw.y; }
      }
      let depth = max(d, 0.02);
      let sceneCol = textureLoad(sceneTex, vec2<i32>(look), 0).rgb;
      // NON-PRODUCTION debug exits: tonemap-only peek / raw-linear bypass.
      if (F.uwDebug > 0.5 && F.uwDebug < 1.5) { return vec4<f32>(tonemap(sceneCol * 1.4), 1.0); }
      if (F.uwDebug > 2.5) { return vec4<f32>(clamp(sceneCol, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0); }
      // Same column as the FLIP sheet. bedK is sand under a short path.
      let shoreBed = smoothstep(-0.12, 0.05, sp.y);
      base = waterColumn(sceneCol, depth, sunLit, shoreBed, wb);
    }
  } else {
    base = waterColumn(wb.deep * 0.15, 8.0, sunLit, 0.0, wb);
  }
  base = mix(wb.deep, base, sat(F.mat.w));

  // Crest transmission uses the same W_KD as the column.
  let crestH = sat((in.world.y + 0.06) / 0.85) + sat(ocn.w * 0.85 + chp.w * 0.45) * 0.45 + cw.sss * cw.weight * 0.85;
  let crestThin = sat(0.45 + 0.55 * (1.0 - N.y) * 2.2) * sat(crestH)
    * exp(-distS / 520.0) * (1.0 - foam * 0.82);
  base += crestGlow(V, crestThin, sunLit);

  let fu = (in.xz0 - vec2<f32>(ORIGIN)) / (SPAN * 2.0) - 0.5;
  base = mix(base, wb.deep, smoothstep(0.56, 0.78, max(abs(fu.x), abs(fu.y)) * 2.0));

  // The unshifted bed under this pixel. Refraction above may move sp; film and
  // the thin-sand path still read the bed at the pixel itself.
  var bedY = 0.0;
  var film = 1.0;
  if (dep < SKY_DEPTH) {
    bedY = worldAt(in.clip.xy, dep).y;
    film = smoothstep(0.0, 0.09, in.world.y - bedY);
  }
  let foamCol = foamShade(N, foam, sunLit, wb.hemi);
  // Photorealism P0-C: thin sheet over sand eases Fresnel toward wet-sand F0 so shore optics
  // meet terrain wet film (P0-B) without a hard water/sand cut. FFT η / FLIP solvers untouched.
  var fresShore = fres;
  var bedPath = 0.12;
  if (dep < SKY_DEPTH) {
    let thinSand = smoothstep(0.32, 0.05, in.world.y - bedY) * smoothstep(-0.1, 0.08, bedY);
    fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.38, thinSand * 0.7);
    bedPath = max(in.world.y - bedY, 0.04);
  }
  let fresK = fresShore * reflK * (1.0 - foam * 0.62) * film;
  var col = mix(base, reflCol, fresK);
  // Optical-depth foam (not chalk albedo lerp). Shore lace stays translucent until dense.
  let shoreK = smoothstep(0.12, 0.55, shoreFoam);
  let laceCover = mix(foam * 0.86, foam * smoothstep(0.04, 0.78, foam), shoreK);
  col = foamOptical(col, foamCol, laceCover, bedPath * 0.55 + foam * 0.22, sunLit);

  // Cox–Munk sun glitter (tight sparkle + wind sheen in one PDF; FFT sheet).
  let foamK = 1.0 - foam * 0.88;
  let glK = open * ww.w * (1.0 - band.z * 0.82);
  let glRough = mix(0.016, 0.068, band.w) + clamp(foot * 0.04 + toksvig * 0.04, 0.0, 0.08);
  let glN = normalize(N + vec3<f32>(-gl.x, 0.0, -gl.y) * glK * 0.85);
  let spec = coxMunkGlint(glN, V, glRough * glRough, fresShore * reflK);
  col += spec * foamK * sunLit * mix(0.95, 0.45, band.z) * (1.0 - fresK * 0.18);
  col += boltOnSurf(in.world, N, 0.22);

  col = airMix(col, -V, distS);
  // ?fdebug=cov whole-island coverage overlay on water:
  // Emerald = active Tier A 3D FLIP zone, Gold = Tier A/B feather margin,
  // Cyan = Tier B whole-island surf band (sDist <= 26m), Navy = untouched open ocean,
  // White = exact sDist=0 shoreline, Magenta = active 3D FLIP patch bounds.
  if (SH.pad > 3.5) {
    let sD = coast.z;
    var ov = vec3<f32>(0.05, 0.14, 0.42);
    if (sD < 26.0) {
      let bandAmt = smoothstep(26.0, 12.0, sD);
      ov = mix(ov, vec3<f32>(0.04, 0.78, 0.98) * (0.65 + 0.35 * coast.w), bandAmt);
    }
    if (fOwn > 0.03) {
      ov = mix(vec3<f32>(1.0, 0.84, 0.10), vec3<f32>(0.08, 0.95, 0.36), smoothstep(0.08, 0.60, fOwn));
    }
    if (abs(sD) < 0.6) { ov = vec3<f32>(1.0, 1.0, 1.0); }
    let pd = in.xz0 - SH.origin;
    let pu = dot(pd, SH.along);
    let pv = dot(pd, SH.sea);
    let plu = SH.nx * SH.dx;
    let plv = SH.nz * SH.dx;
    let onBox = (pu >= -0.6 && pu <= plu + 0.6 && pv >= -0.6 && pv <= plv + 0.6)
      && (min(min(abs(pu), abs(pu - plu)), min(abs(pv), abs(pv - plv))) < 0.75);
    if (onBox) { ov = vec3<f32>(1.0, 0.12, 0.92); }
    let covT = mix(airOver(col, in.clip.xy), ov, 0.68);
    return vec4<f32>(covT, clear);
  }
  // WPR-07: runup (in.wash) holds the sheet on wet sand; thinSand still lowers Fresnel.
  let lineA = max(smoothstep(0.055, -0.045, gnd), smoothstep(0.06, 0.28, in.wash));
  let flowingLine = max(smoothstep(0.008, 0.055, min(in.sheet, in.world.y - gnd)), smoothstep(0.06, 0.28, in.wash));
  let buriedA = 1.0 - smoothstep(0.10, 0.30, gnd - in.world.y);
  // The mesh stays opaque over open water. Fading it here used to open a hole for a second sheet.
  let alpha = clear * mix(lineA, flowingLine, in.live) * buriedA;
  if (alpha < 0.006 && !haveU) { discard; }
  let aboveT = airOver(col, in.clip.xy);
  if (haveU) {
    let underT = airOver(colU, in.clip.xy);
    return vec4<f32>(mix(aboveT, underT, ukSurf), mix(max(alpha, 0.006), 1.0, ukSurf));
  }
  return vec4<f32>(aboveT, alpha);
}

// ---------- 3D Shoreline Fluid Surface Composite (Screen-Space Fluid Rendering) ----------

fn fluidWorldAt(ndc: vec2<f32>, linZ: f32) -> vec3<f32> {
  return F.camPos + (F.fwd + F.right * ndc.x * F.tanHalf * F.aspect + F.upv * ndc.y * F.tanHalf) * linZ;
}

fn fluidSampleZ(fCoord: vec2<f32>, dim: vec2<i32>) -> f32 {
  let c = clamp(fCoord, vec2<f32>(0.0), vec2<f32>(dim) - vec2<f32>(1.001));
  let i0 = vec2<i32>(floor(c));
  let f = fract(c);
  let i1 = min(i0 + vec2<i32>(1, 1), dim - vec2<i32>(1, 1));
  let z00 = textureLoad(fluidZTex, vec2<i32>(i0.x, i0.y), 0).x;
  let z10 = textureLoad(fluidZTex, vec2<i32>(i1.x, i0.y), 0).x;
  let z01 = textureLoad(fluidZTex, vec2<i32>(i0.x, i1.y), 0).x;
  let z11 = textureLoad(fluidZTex, vec2<i32>(i1.x, i1.y), 0).x;
  // Pick closest valid reference depth so silhouette boundaries never smear
  var zRef = 1e9;
  if (z00 > 0.001) { zRef = min(zRef, z00); }
  if (z10 > 0.001) { zRef = min(zRef, z10); }
  if (z01 > 0.001) { zRef = min(zRef, z01); }
  if (z11 > 0.001) { zRef = min(zRef, z11); }
  if (zRef > 1e8) { return 0.0; }
  // Level water seen from eye height runs away fast: one texel up the screen is metres on.
  let run = zRef * zRef * 2.0 * F.tanHalf / (f32(dim.y) * max(abs(F.camPos.y), 0.4));
  let maxJump = 0.35 + zRef * 0.015 + run * 1.5;
  var wSum = 0.0;
  var zSum = 0.0;
  let w00 = (1.0 - f.x) * (1.0 - f.y);
  let w10 = f.x * (1.0 - f.y);
  let w01 = (1.0 - f.x) * f.y;
  let w11 = f.x * f.y;
  if (z00 > 0.001 && abs(z00 - zRef) < maxJump) { zSum += z00 * w00; wSum += w00; }
  if (z10 > 0.001 && abs(z10 - zRef) < maxJump) { zSum += z10 * w10; wSum += w10; }
  if (z01 > 0.001 && abs(z01 - zRef) < maxJump) { zSum += z01 * w01; wSum += w01; }
  if (z11 > 0.001 && abs(z11 - zRef) < maxJump) { zSum += z11 * w11; wSum += w11; }
  if (wSum <= 0.001) { return zRef; }
  return zSum / wSum;
}

fn fluidSample4(tex: texture_2d<f32>, fCoord: vec2<f32>, dim: vec2<i32>) -> vec4<f32> {
  let c = clamp(fCoord, vec2<f32>(0.0), vec2<f32>(dim) - vec2<f32>(1.001));
  let i0 = vec2<i32>(floor(c));
  let f = fract(c);
  let i1 = min(i0 + vec2<i32>(1, 1), dim - vec2<i32>(1, 1));
  let a = textureLoad(tex, vec2<i32>(i0.x, i0.y), 0);
  let b = textureLoad(tex, vec2<i32>(i1.x, i0.y), 0);
  let d = textureLoad(tex, vec2<i32>(i0.x, i1.y), 0);
  let e = textureLoad(tex, vec2<i32>(i1.x, i1.y), 0);
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}

@fragment fn fsFluidShade(in: SkyV) -> @location(0) vec4<f32> {
  // Soft under fade — hard F.under>0.65 discard popped the shore sheet at the waterline.
  if (SH.pad < 0.5 || F.under > 0.88) { discard; }
  let dim = vec2<i32>(textureDimensions(fluidZTex));
  let dimF = vec2<f32>(dim);
  let uv = in.clip.xy / F.res;
  let fc = uv * dimF - vec2<f32>(0.5);
  let zC = fluidSampleZ(fc, dim);
  if (zC <= 0.01) { discard; }

  let ndc = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let W = fluidWorldAt(ndc, zC);
  let clipW = F.viewProj * vec4<f32>(W, 1.0);
  let zNdc = clipW.z / max(clipW.w, 1e-4);

  // Full-resolution MSAA scene occlusion (palm trunks, foreground rocks, dry dunes)
  var dep = 0.0;
  var clear = 0.0;
  for (var i = 0; i < ${samples}; i++) {
    let di = textureLoad(sceneDepth, vec2<i32>(in.clip.xy), i);
    dep = max(dep, di);
    if (zNdc < di + 0.00018) { clear += ${(1 / samples).toFixed(4)}; }
  }
  if (clear <= 0.01) { discard; }

  // Optional debug views (?fdebug=depth, ?fdebug=pos, or ?fdebug=cov)
  if (SH.pad > 1.5) {
    let thickDbg = max(fluidSample4(fluidThickTex, fc, dim).x, 0.0);
    if (SH.pad > 3.5) {
      // Coverage overlay: live 3D FLIP fluid pixels in bright neon emerald with white crest peaks
      let foamDbg = sat(fluidSample4(fluidAttrTex, fc, dim).x);
      let c = mix(vec3<f32>(0.08, 0.98, 0.46), vec3<f32>(0.95, 1.0, 0.98), foamDbg * 0.55);
      return vec4<f32>(c, sat(smoothstep(0.08, 0.26, thickDbg) * 0.82 * clear));
    }
    if (SH.pad > 2.5) {
      // Raw particle dots colored by world Y: blue(<0), green(0..0.7), yellow(0.7..1.4), red(>1.4)
      let y01 = sat((W.y + 0.4) / 2.2);
      var c = vec3<f32>(0.1, 0.35, 1.0);
      if (W.y >= 1.4) { c = vec3<f32>(1.0, 0.12, 0.08); }
      else if (W.y >= 0.7) { c = vec3<f32>(1.0, 0.85, 0.1); }
      else if (W.y >= 0.0) { c = vec3<f32>(0.1, 0.92, 0.32); }
      return vec4<f32>(c * (0.65 + 0.35 * y01), 0.95);
    }
    // Depth/height/thickness view: R = nearness (1 at 0m, 0 at 50m), G = W.y / 2.5, B = thick / 3.0
    let nearR = sat(1.0 - zC / 50.0);
    let hG = sat((W.y + 0.5) / 3.0);
    let tB = sat(thickDbg / 3.0);
    let band = select(0.0, 0.45, abs(fract(W.y) - 0.5) > 0.46);
    return vec4<f32>(vec3<f32>(nearR, hG, tB) + vec3<f32>(band), 0.92);
  }

  // Taps a hand's width of water apart, so particle bumps average into one fluid surface.
  let stepPx = clamp(0.30 * dimF.y / (zC * 2.0 * F.tanHalf), 2.6, 9.0);
  let dNdcX = (2.0 * stepPx) / max(dimF.x, 1.0);
  let dNdcY = (2.0 * stepPx) / max(dimF.y, 1.0);
  let zR = fluidSampleZ(fc + vec2<f32>(stepPx, 0.0), dim);
  let zL = fluidSampleZ(fc - vec2<f32>(stepPx, 0.0), dim);
  let zD = fluidSampleZ(fc + vec2<f32>(0.0, stepPx), dim);
  let zU = fluidSampleZ(fc - vec2<f32>(0.0, stepPx), dim);

  let maxD = 0.28 + zC * 0.016;
  // Down the screen the depth of a flat sheet changes by this much per step. Judged without
  // it, every pixel past a few metres failed, and the sheet turned to face the camera.
  let graze = max(abs(F.camPos.y - W.y) / max(zC, 0.1), 0.02);
  let maxDy = maxD + zC * dNdcY * F.tanHalf / graze * 1.8;
  let okR = zR > 0.01 && abs(zR - zC) < maxD;
  let okL = zL > 0.01 && abs(zL - zC) < maxD;
  let okD = zD > 0.01 && abs(zD - zC) < maxDy;
  let okU = zU > 0.01 && abs(zU - zC) < maxDy;

  var dPdx = F.right * 0.1;
  if (okR && okL) {
    let pR = fluidWorldAt(ndc + vec2<f32>(dNdcX, 0.0), zR);
    let pL = fluidWorldAt(ndc - vec2<f32>(dNdcX, 0.0), zL);
    let dR = pR - W;
    let dL = W - pL;
    dPdx = select(dL, dR, abs(zR - zC) < abs(zL - zC));
    if (abs(zR - zC) < maxD * 0.45 && abs(zL - zC) < maxD * 0.45) {
      dPdx = (pR - pL) * 0.5;
    }
  } else if (okR) {
    dPdx = fluidWorldAt(ndc + vec2<f32>(dNdcX, 0.0), zR) - W;
  } else if (okL) {
    dPdx = W - fluidWorldAt(ndc - vec2<f32>(dNdcX, 0.0), zL);
  }

  // With no neighbour to measure, the sheet is level.
  var dPdy = vec3<f32>(-F.fwd.x, 0.0, -F.fwd.z) * 0.1;
  if (okD && okU) {
    let pD = fluidWorldAt(ndc - vec2<f32>(0.0, dNdcY), zD);
    let pU = fluidWorldAt(ndc + vec2<f32>(0.0, dNdcY), zU);
    let dD = pD - W;
    let dU = W - pU;
    dPdy = select(dU, dD, abs(zD - zC) < abs(zU - zC));
    if (abs(zD - zC) < maxDy * 0.7 && abs(zU - zC) < maxDy * 0.7) {
      dPdy = (pD - pU) * 0.5;
    }
  } else if (okD) {
    dPdy = fluidWorldAt(ndc - vec2<f32>(0.0, dNdcY), zD) - W;
  } else if (okU) {
    dPdy = W - fluidWorldAt(ndc + vec2<f32>(0.0, dNdcY), zU);
  }

  let V = normalize(F.camPos - W);
  let distS = length(F.camPos - W);
  var N = cross(dPdy, dPdx);
  let nLen = length(N);
  if (nLen > 1e-6) {
    N /= nLen;
  } else {
    N = vec3<f32>(0.0, 1.0, 0.0);
  }
  if (dot(N, V) < 0.0) { N = -N; }

  // Read volume thickness and particle foam/speed attributes (normalize by thick, not weight)
  let attr = fluidSample4(fluidAttrTex, fc, dim);
  let thickV = fluidSample4(fluidThickTex, fc, dim);
  // Fill pinholes between kernels so the sheet does not break into beads.
  let thickN = (
    fluidSample4(fluidThickTex, fc + vec2<f32>(2.0, 0.0), dim).x
    + fluidSample4(fluidThickTex, fc - vec2<f32>(2.0, 0.0), dim).x
    + fluidSample4(fluidThickTex, fc + vec2<f32>(0.0, 2.0), dim).x
    + fluidSample4(fluidThickTex, fc - vec2<f32>(0.0, 2.0), dim).x
  ) * 0.25;
  let thick = max(thickV.x, thickN * 0.82);
  let invThick = 1.0 / max(thick, 1e-4);
  let volFoam = clamp(thickV.y * invThick, 0.0, 1.0);
  let edgeFade = clamp(min(attr.z, thickV.z * invThick), 0.0, 1.0);
  let partFoam = clamp(mix(attr.x, volFoam, 0.45), 0.0, 1.0);
  let spd = attr.y;

  // Fine animated capillary + surf-face micro-normal
  let cap = capillary(W.xz, distS);
  let surfN2 = vec2<f32>(
    n2(W.xz * 2.8 + vec2<f32>(F.time * 0.7, 1.3)) - 0.5,
    n2(W.xz * 2.8 + vec2<f32>(4.1, -F.time * 0.6)) - 0.5
  ) * 0.14;
  let detailK = smoothstep(55.0, 6.0, distS) * (1.0 - sat(partFoam) * 0.5);
  N = normalize(N + vec3<f32>(cap.x * 0.16 + surfN2.x * 0.55, 0.0, cap.y * 0.16 + surfN2.y * 0.55) * detailK);
  // Ease leftover particle curvature toward a continuous sheet normal.
  N = normalize(mix(N, vec3<f32>(0.0, 1.0, 0.0), 0.16 * sat(N.y)));
  // Farther off a particle is under a pixel and its tilt is noise. The sea's own slopes
  // carry the light there, the same ones the mesh around this sheet is lit by.
  let farK = smoothstep(6.0, 34.0, distS);
  if (farK > 0.01) {
    let pixF = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.004);
    let slopeF = shapeSlope(W.xz, pixF) * 0.45 + chopSlope(W.xz, pixF, pixF) * 0.8;
    N = normalize(mix(N, normalize(vec3<f32>(-slopeF.x, 1.0, -slopeF.y)), farK * 0.85));
  }

  let ndv = max(dot(N, V), 0.02);
  let field = sampleField(W.xz);
  let bedY = field.x;
  let aboveBed = max(W.y - bedY, 0.0);

  // Aerated whitewater stays on the crest, the plunging lip, and the particles
  // that still hold bubbles. A thin sheet over sand is clear water, not foam.
  let steepFace = smoothstep(0.26, 0.76, 1.0 - abs(N.y));
  let lipHeight = smoothstep(0.24, 0.62, W.y);
  let crestFoam = smoothstep(0.42, 0.78, W.y) * smoothstep(0.18, 0.55, 1.0 - abs(N.y));
  let lip = smoothstep(0.09, 0.012, aboveBed) * smoothstep(0.0, 0.04, aboveBed) * smoothstep(-0.02, 0.18, bedY);
  let rawFoam = sat(partFoam * 0.95 + steepFace * lipHeight * 0.48 + crestFoam * 0.52 + lip * sat(partFoam * 0.65 + spd * 0.45) * 0.55);
  let foot = max(distS * F.tanHalf * 2.0 / max(F.res.y, 1.0), 0.004);
  let lacy = foamCover(W.xz + vec2<f32>(W.y * 0.35, -W.y * 0.25), rawFoam, foot);
  // Only a deep pile of water is white right through. A lone splash is lace.
  let foam = sat(mix(lacy, rawFoam, smoothstep(0.50, 0.88, rawFoam) * 0.58 * smoothstep(0.35, 1.3, thick)));

  // Same column as the FFT sheet. optPath is the fluid thickness; the column below may run deeper.
  let lit = sunShadow(W);
  let sunLit = lit * cloudShade(W.xz, W.y);
  let wb = waterBody(sunLit);
  let overSea = smoothstep(-0.02, -0.35, bedY);
  // Dense fine kernels accumulate less thickness per splat — lean on path length so the sheet
  // still reads as absorbing water rather than clear glass beads.
  let optPath = max(thick * 0.92, aboveBed * 0.62 * overSea);
  // Thin swash on dry/intertidal sand → wet dielectric film, not clear glass beads.
  // Phase A: trigger earlier / wider so the tip dies into damp sand before glass-bead silhouette.
  let thinSwash = smoothstep(0.58, 0.05, thick) * smoothstep(-0.12, 0.18, bedY) * smoothstep(0.68, 0.05, aboveBed);
  var base = wb.deep;
  if (dep < SKY_DEPTH) {
    let bend = N.xz * clamp(optPath, 0.02, 1.6) * 6.5 * F.mat.z;
    var look = clamp(in.clip.xy + bend, vec2<f32>(1.0), F.res - vec2<f32>(1.0));
    var rd = textureLoad(sceneDepth, vec2<i32>(look), 0);
    if (rd < zNdc - 0.0002) { look = in.clip.xy; rd = dep; }
    var sceneCol = textureLoad(sceneTex, vec2<i32>(look), 0).rgb;
    // Live 3D wave-refracted shallow caustics + grounded foam shadow under the crashing fluid
    let bedW = worldAt(look, rd);
    let foamShadow = 1.0 - foam * smoothstep(0.05, 0.42, optPath) * 0.34;
    sceneCol *= foamShadow;
    if (sunLit > 0.02 && F.sunDir.y > 0.03 && bedW.y > -3.0 && optPath > 0.025) {
      let lensPos = vec3<f32>(bedW.x + N.x * optPath * 0.55, -max(optPath, 0.08), bedW.z + N.z * optPath * 0.55);
      let waveCaus = caustic(lensPos, foot);
      let lensFocus = 1.0 + sat(length(N.xz) * 1.45) * 0.72;
      let shallowK = smoothstep(0.025, 0.16, optPath) * exp(-optPath * 0.42) * smoothstep(-3.0, -0.25, bedW.y);
      let clearK = (1.0 - foam * 0.88) * sunLit * shallowK;
      sceneCol += sceneCol * waveCaus * F.sunCol * (0.95 * lensFocus * clearK);
    }
    let onSandK = smoothstep(-0.06, 0.16, bedY);
    // Out over the sea the light crosses the water down to the bed the eye lands on, as it
    // does through the mesh. The depth under the sheet itself left clear sand in deep water.
    let rayPath = max(optPath, (W.y - bedW.y) * overSea);
    base = waterColumn(sceneCol, max(rayPath, 0.02), sunLit, onSandK, wb);
    if (thinSwash > 0.08) {
      // Pore-dark wet sand under a film; keep a thin absorbing path so crash body stays volume.
      let wetAlb = sceneCol * vec3<f32>(0.72, 0.70, 0.66);
      let filmPath = max(optPath, aboveBed * 0.85 + 0.04);
      let wetCol = waterColumn(wetAlb, filmPath, sunLit, 1.0, wb);
      base = mix(base, wetCol, thinSwash * 0.82);
    }
  } else {
    base = waterColumn(wb.deep * 0.15, max(optPath, 1.2), sunLit, 0.0, wb);
  }

  // Crest glow on thin elevated curling faces over water (backlit emerald-turquoise SSS)
  let thinWall = smoothstep(2.6, 0.42, thick) * smoothstep(0.18, 0.48, thick);
  let elevated = smoothstep(0.14, 0.70, W.y) * smoothstep(0.20, 0.62, aboveBed) * overSea;
  let sssAmt = (thinWall * 0.82 + steepFace * 0.68) * elevated * (1.0 - foam * 0.72);
  base += crestGlow(V, sssAmt, sunLit);

  // Schlick Fresnel + sky / planar / SSR (wet-sand F0 on thin swash).
  let reflK = sat(F.mat.y);
  let rough = clamp(0.018 + sat(F.mat.x) * 0.045 + foam * 0.18 + spd * 0.025, 0.016, 0.28);
  let fres = waterFresnel(ndv, rough);
  // WPR-07: same thin-sand Fresnel ease as the FFT sheet (P0-C) so FLIP/terrain meet.
  let sandSheetF = smoothstep(-0.06, 0.16, bedY) * smoothstep(0.62, 0.1, thick);
  let thinSand = smoothstep(0.32, 0.05, aboveBed) * smoothstep(-0.1, 0.08, bedY);
  let fresShore = mix(fres, 0.02 + (fres - 0.02) * 0.32, max(thinSand, thinSwash) * 0.85);
  // Thin swash tip: kill glass-bead Fresnel harder so FLIP meets wet sand, not chrome.
  let fresUse = fresShore * mix(1.0, 0.55, sandSheetF) * mix(1.0, 0.11, thinSwash) * mix(0.72, 1.0, smoothstep(0.08, 0.28, thick));
  var Rdir = reflect(-V, N);
  Rdir.y = abs(Rdir.y) * 0.35 + max(Rdir.y, 0.0) * 0.65;
  Rdir = normalize(Rdir);
  let reflCol = reflectStack(W, Rdir, rough, foam) * reflK * mix(1.0, 0.7, sandSheetF);

  // Billowing 3D bubble micro-relief on aerated crashing whitewater
  let fRel = vec2<f32>(
    n2(W.xz * 4.2 + vec2<f32>(F.time * 0.55, W.y * 1.4)) - 0.5,
    n2(W.xz * 4.2 + vec2<f32>(7.3 - W.y * 1.2, -F.time * 0.48)) - 0.5
  ) * 0.42 * smoothstep(0.15, 0.75, foam) * smoothstep(45.0, 5.0, distS);
  let foamN = normalize(N + vec3<f32>(fRel.x, 0.0, fRel.y));
  let foamCol = foamShade(foamN, foam, sunLit, wb.hemi);

  var col = mix(base, reflCol, fresUse * (1.0 - foam * 0.55));
  let onSand = smoothstep(-0.05, 0.16, bedY);
  let laceCover = mix(foam * 0.92, foam * smoothstep(0.08, 0.72, foam), onSand);
  col = foamOptical(col, foamCol, laceCover, max(optPath, 0.12 + onSand * 0.1), sunLit);

  // WPR-07 / Cox–Munk: same glitter PDF as the FFT sheet (wind-anisotropic Beckmann).
  let glRough = clamp(rough * 0.85 + spd * 0.02, 0.016, 0.12);
  col += coxMunkGlint(N, V, glRough * glRough, fresUse * reflK) * (1.0 - foam * 0.88) * sunLit;
  col += boltOnSurf(W, N, 0.22);

  col = airMix(col, -V, distS);
  // Kill sparse loner beads; keep the crashing sheet opaque where kernels overlap.
  // Open-water floor rejects isolated particle spheres; sand tip still feathers to wet film.
  let onDrySand = smoothstep(-0.08, 0.14, bedY);
  let edgeOrg = (n2(W.xz * 2.1 + vec2<f32>(F.time * 0.14, -F.time * 0.10)) - 0.5) * 0.11 * onDrySand;
  let thickFloor = mix(0.062, 0.20, onDrySand);
  // The sea is already drawn under this sheet, so over open water thin parts can give way to it.
  let thickCeil = mix(0.68, 0.44, onDrySand);
  let thickSoft = thick + edgeOrg + foam * 0.10 * (1.0 - onDrySand * 0.55);
  let sheetAlpha = smoothstep(thickFloor, thickCeil, thickSoft);
  let sandFade = smoothstep(0.40, 0.05, bedY);
  let underFade = 1.0 - smoothstep(0.48, 0.85, F.under);
  // Crash body stays nearly opaque once thickness builds — #114 feel, not glass beads.
  let bodyAlpha = mix(0.90, 1.0, smoothstep(thickFloor, thickCeil + 0.22, thick));
  // Far off only the broken water is worth drawing over the mesh.
  let farBody = mix(1.0, 0.25 + 0.75 * smoothstep(0.10, 0.45, foam), farK);
  // A round edge gives a particle away. Foam frays into its own lace before it ends.
  let fray = foam * (1.0 - onDrySand) * (1.0 - smoothstep(0.45, 1.4, thick));
  let torn = mix(1.0, smoothstep(0.10, 0.60, lacy), sat(fray * 1.6));
  let alpha = sat(torn * sheetAlpha * bodyAlpha * edgeFade * clear * mix(1.0, sandFade, onDrySand) * underFade * farBody);
  if (alpha < 0.015) { discard; }
  return vec4<f32>(airOver(col, in.clip.xy), alpha);
}

`;
}
