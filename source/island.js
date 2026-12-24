// Fixed-seed coast. +x is east, +z is north, y is up, meters.
// The shape is an SDF so the beach, the windward cliffs and the lagoon
// stay in the same places; noise only roughens them.

function ihash(ix, iz) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = x - x0, fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = ihash(x0, z0), b = ihash(x0 + 1, z0);
  const c = ihash(x0, z0 + 1), d = ihash(x0 + 1, z0 + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm(x, z, oct) {
  let v = 0, a = 0.5, f = 1, s = 0;
  const n = oct || 4;
  for (let i = 0; i < n; i++) {
    v += a * vnoise(x * f, z * f);
    s += a;
    f *= 2.03;
    a *= 0.5;
  }
  return v / s;
}

function ridged(x, z) {
  let v = 0, a = 0.55, f = 1, s = 0;
  for (let i = 0; i < 3; i++) {
    let n = vnoise(x * f, z * f);
    n = 1 - Math.abs(n * 2 - 1);
    v += a * n * n;
    s += a;
    f *= 2.09;
    a *= 0.5;
  }
  return v / s;
}

// Shared seafloor rock contract — byte-identical formula to shaders.js seaFloorRockProc
// and app.js seaFloorRockProcCPU (hash21/n2, not island ihash/vnoise). One definition.
function hash21Sea(x, z) {
  let p3x = (x * 0.1031) % 1; if (p3x < 0) p3x += 1;
  let p3y = (z * 0.1031) % 1; if (p3y < 0) p3y += 1;
  let p3z = (x * 0.1031) % 1; if (p3z < 0) p3z += 1;
  const d = p3y * p3z + 33.33;
  p3x = (p3x + d) % 1; if (p3x < 0) p3x += 1;
  p3y = (p3y + d) % 1; if (p3y < 0) p3y += 1;
  p3z = (p3z + d) % 1; if (p3z < 0) p3z += 1;
  let o = ((p3x + p3y) * p3z) % 1; if (o < 0) o += 1;
  return o;
}
function n2Sea(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash21Sea(ix, iz), b = hash21Sea(ix + 1, iz);
  const c = hash21Sea(ix, iz + 1), d = hash21Sea(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
// Permanent multi-scale rocky seafloor geology (never a flat/featureless plane).
// Dynamic provinces + fault scarps; fine grit stays subtle so beds read organic,
// not harsh noise rubble. Paired with seaFloorSediment / seaFloorSandRipple.
function seaFloorRock(x, z) {
  const wx = x + (n2Sea(x * 0.0041 + 9.1, z * 0.0041 + 2.7) - 0.5) * 28;
  const wz = z + (n2Sea(x * 0.0037 + 1.4, z * 0.0037 + 6.3) - 0.5) * 28;
  const r1 = 1 - Math.abs(n2Sea(wx * 0.0095 + 1.7, wz * 0.0095) * 2 - 1);
  const r2 = 1 - Math.abs(n2Sea(wx * 0.028 + 2.1, wz * 0.031 + 0.4) * 2 - 1);
  const r2b = 1 - Math.abs(n2Sea(wx * 0.055 + 0.9, wz * 0.052 + 2.2) * 2 - 1);
  const r3 = 1 - Math.abs(n2Sea(wx * 0.12 + 0.6, wz * 0.13 + 1.9) * 2 - 1);
  let rock = (r1 * r1 - 0.42) * 2.9 + (n2Sea(wx * 0.0062 + 4.2, wz * 0.0062 + 0.8) - 0.5) * 2.05;
  rock += (r2 * r2 - 0.45) * 2.35 + (r2b * r2b - 0.48) * 1.55;
  rock += (n2Sea(wx * 0.045 + 3.3, wz * 0.042) - 0.5) * 1.25;
  rock += (n2Sea(wx * 0.07 + 8.4, wz * 0.066 + 1.1) - 0.5) * 0.95;
  rock += (n2Sea(wx * 0.092 + 4.7, wz * 0.088 + 2.6) - 0.5) * 0.85;
  rock += (r3 * r3 - 0.5) * 0.95 + (n2Sea(wx * 0.32 + 5, wz * 0.29) - 0.5) * 0.38;
  rock += (n2Sea(wx * 0.21 + 1.3, wz * 0.19 + 7.2) - 0.5) * 0.42;
  rock += (n2Sea(wx * 0.18 + 2.2, wz * 0.17 + 0.4) - 0.5) * 1.15;
  rock += (n2Sea(wx * 0.26 + 6.1, wz * 0.24 + 3.8) - 0.5) * 0.85;
  rock += (n2Sea(wx * 0.38 + 0.7, wz * 0.35 + 4.4) - 0.5) * 0.55;
  rock += (n2Sea(wx * 0.47 + 3.9, wz * 0.44 + 1.2) - 0.5) * 0.35;
  // Secondary warp — anisotropic fault scarps + block shelves (anti-cancel vs radial).
  const sx = wx + (n2Sea(wx * 0.011 + 12.4, wz * 0.011 + 3.1) - 0.5) * 14;
  const sz = wz + (n2Sea(wx * 0.013 + 0.8, wz * 0.013 + 9.7) - 0.5) * 14;
  const fault = 1 - Math.abs(n2Sea(sx * 0.017 + sz * 0.004 + 5.5, sz * 0.019 - sx * 0.003 + 2.1) * 2 - 1);
  rock += (fault * fault - 0.45) * 1.85;
  const block = 1 - Math.abs(n2Sea(sx * 0.038 + 7.2, sz * 0.041 + 1.6) * 2 - 1);
  rock += (block * block - 0.5) * 1.35;
  // Soft grit only — harsh boulder clutter reads as noise rubble underwater.
  rock += (n2Sea(wx * 0.58 + 2.8, wz * 0.55 + 6.1) - 0.5) * 0.28;
  rock += (n2Sea(wx * 0.71 + 4.1, wz * 0.68 + 0.3) - 0.5) * 0.18;
  // Regional province tilt (very low frequency geological character).
  rock += (n2Sea(x * 0.0018 + 15.0, z * 0.0018 + 4.0) - 0.5) * 1.4;
  return rock;
}

function sat(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
function ler(a, b, t) { return a + (b - a) * t; }
function ss(e0, e1, x) {
  const t = sat((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// Organic sediment province weight in [0,1]: sand/silt basins between rocky shelves.
// Shared with shaders.js / app.js. Never used alone as a flat plane.
function seaFloorSediment(x, z) {
  const wx = x + (n2Sea(x * 0.0028 + 11.2, z * 0.0028 + 4.6) - 0.5) * 40;
  const wz = z + (n2Sea(x * 0.0031 + 2.9, z * 0.0031 + 8.1) - 0.5) * 40;
  const basin = n2Sea(wx * 0.0045 + 1.1, wz * 0.0045 + 3.7);
  const basin2 = n2Sea(wx * 0.009 + 6.4, wz * 0.0085 + 0.5);
  const pocket = n2Sea(wx * 0.022 + 3.8, wz * 0.02 + 9.2);
  return ss(0.40, 0.66, basin * 0.55 + basin2 * 0.30 + pocket * 0.15);
}

// Soft sand-bed undulation (dunes / ripples as height). Non-planar by contract.
function seaFloorSandRipple(x, z) {
  const a = (n2Sea(x * 0.035 + 2.1, z * 0.032 + 4.4) - 0.5) * 0.72;
  const b = (n2Sea(x * 0.08 + 1.7, z * 0.075 + 0.9) - 0.5) * 0.38;
  const c = (n2Sea(x * 0.16 + 5.2, z * 0.15 + 3.1) - 0.5) * 0.18;
  const d = (n2Sea(x * 0.011 + 8.4, z * 0.01 + 1.5) - 0.5) * 0.7;
  const e = (n2Sea(x * 0.0055 + 12.2, z * 0.0052 + 0.7) - 0.5) * 0.5;
  return a + b + c + d + e;
}

// Combined bed geology: rocky shelves blend into sand/silt basins.
// Entire underwater world — every depth/distance. Never smooth/flat fallback.
function seaFloorGeology(x, z) {
  const sed = seaFloorSediment(x, z);
  const rock = seaFloorRock(x, z);
  const sand = seaFloorSandRipple(x, z);
  // Same rock field + sand ripples (no second mid field that can cancel). Sediment
  // leans amplitude toward soft undulation while residual rock keeps coverage floors.
  return rock * (1 - sed * 0.12) + sand * sed;
}
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) { return -smin(-a, -b, k); }

// Normalized island SDF. Negative is land. Units are "ellipse radii", not meters.
function islandSdf(x, z) {
  const w = (fbm(x * 0.0036 + 2.2, z * 0.0036, 3) - 0.5) * 36;
  const wx = x + w;
  const wz = z + (fbm(x * 0.0031, z * 0.0034 + 8.0, 3) - 0.5) * 26;

  // Main mass, a west-facing beach shoulder, a northern headland.
  // Two horns on the east leave a bay between them instead of a closed lake.
  let d = Math.hypot(wx / 176, wz / 124) - 1;
  d = smin(d, Math.hypot((wx + 55) / 140, (wz + 6) / 86) - 1, 0.6);
  d = smin(d, Math.hypot((wx + 6) / 58, (wz - 102) / 78) - 1, 0.4);
  d = smin(d, Math.hypot((wx - 118) / 70, (wz - 58) / 32) - 1, 0.34);
  d = smin(d, Math.hypot((wx - 124) / 64, (wz + 62) / 30) - 1, 0.34);

  // Open bay. Where the bay SDF is negative, land is removed, and because the
  // bay crosses the eastern shoreline it stays connected to the sea.
  const lag = Math.hypot((wx - 128) / 78, (wz + 2) / 48) - 1;
  d = smax(d, -lag, 0.85);

  return { d: d, lag: lag, wx: wx, wz: wz };
}

function isletSdf(x, z) {
  return Math.hypot((x + 214) / 34, (z - 36) / 24) - 1;
}

// Meters. Called once per texel while the field is built.
function coastHeight(x, z) {
  const s = islandSdf(x, z);
  const d = s.d;
  const islet = isletSdf(x, z);
  const mask = ss(0.045, -0.22, d);
  const isletM = ss(0.04, -0.18, islet);

  const peak = Math.exp(-((s.wx + 22) * (s.wx + 22) + (s.wz - 4) * (s.wz - 4)) / (2 * 58 * 58));
  const n = fbm(x * 0.0055, z * 0.0055, 4);
  const ridge = ridged(x * 0.0075, z * 0.007);

  // Broad hills. High frequency roughness is left to the shader, so slopes
  // here stay gentle enough to walk and to read as grass rather than rubble.
  let h = (5 + n * 9 + ridge * 5 + peak * 38) * mask;
  const windward = ss(20, -110, s.wx) * ss(-30, 90, s.wz);
  const coast = ss(-0.38, 0.02, d);
  const flatten = coast * (1 - windward * 0.95);
  h = h * (1 - flatten * 0.92);

  // A walkable beach wherever the coast was flattened: a few meters of sand
  // that crosses sea level.
  const beach = ss(0.02, -0.2, d) * ss(-0.46, -0.16, d) * (1 - windward);
  const beachH = (1 - ss(-0.2, 0.02, d)) * 2.4;
  h = h * (1 - beach) + Math.min(Math.max(h, 0.15), beachH) * beach;

  // Drainage off the summit, south-east, so the slope isn't a uniform dome.
  const along = (s.wz + 10) / 160;
  const vx = -10 + along * 55;
  const valley = Math.exp(-((s.wx - vx) * (s.wx - vx)) / (2 * 22 * 22)) * ss(50, -90, s.wz);
  h *= 1 - valley * mask * 0.42;

  // The bay is a cove, not a hole cut into the hillside.
  const nearBay = ss(0.85, -0.1, s.lag);
  h *= 1.0 - nearBay * 0.8;

  // Headland cliffs: extra height on the northern nose.
  // Photorealism P0-B: fade the boost near the waterline so the face is a bevel, not a knife into the sea.
  const nose = ss(78, 140, s.wz) * ss(0.02, -0.22, d);
  const noseToe = 1 - ss(-0.12, 0.0, d) * 0.62;
  h += nose * (6 + ridge * 6) * noseToe;

  // Islet.
  const ih = isletM * (2.5 + fbm(x * 0.02, z * 0.02, 3) * 5 + ridged(x * 0.015, z * 0.015) * 4);
  h = Math.max(h, ih);

  // Living Deep Ocean bathymetry: reef garden → wall → mid shelf → slope → abyss,
  // with trenches, seamounts, sand channels, shelf notches, and wreck hollows.
  // Height-field only (no true caves/overhangs). Surface FFT / nearshore untouched.
  const dist = Math.hypot(x, z);
  let bed = -4.2 - Math.max(0, dist - 140) * 0.072;
  // Soft regional undulation only — multi-scale seaFloorRock owns irregularity
  // (the old ±1.1 m fbm canceled rock into near-planar 16 m windows at the rim).
  bed += (fbm(x * 0.012 + 3, z * 0.012, 3) - 0.5) * 0.55;

  // Continental slope belt east of the reef wall — smooth reef→abyss handoff.
  const slope = ss(230, 310, x) * ss(420, 340, x) * (1 - ss(80, -40, Math.abs(z + 30)));
  bed -= slope * (5.5 + fbm(x * 0.006, z * 0.006, 2) * 2.0);

  // Broad abyssal basin south-east — dark blue, sparse life, biolum territory.
  const basin = Math.exp(-((x - 310) * (x - 310)) / 28000 - ((z + 190) * (z + 190)) / 24000);
  bed -= basin * (12.0 + fbm(x * 0.007, z * 0.007, 2) * 3.5) * (1 - ss(380, 540, dist) * 0.78);

  // Narrow trench cutting offshore east — elongated deep channel into the abyss.
  // Phase 3: fade far trench/basin tips so SPAN rim vs fieldLike spikes shrink (macro residual).
  // Stronger fade so dense 144-angle rim max stays under the residual band.
  const farMacroFade = 1 - ss(380, 520, dist) * 0.92;
  const trench = Math.exp(-((z + 48) * (z + 48)) / 1100) * ss(220, 380, x) * ss(450, 300, x);
  bed -= trench * (11.5 + ridged(x * 0.01, z * 0.04) * 4.0) * farMacroFade;

  // Secondary trench spur south — feeds the abyssal plain.
  const trenchS = Math.exp(-((x - 300) * (x - 300)) / 1600) * ss(-40, -180, z) * ss(-220, -100, z);
  bed -= trenchS * (7.5 + fbm(x * 0.015, z * 0.02, 2) * 2.2) * farMacroFade;

  // Rocky ridges / seamounts west and north — kelp-capable shelf when shallow enough.
  // Gate every Math.max raise on its weight; a zero-weight max to a constant floor
  // was clamping the open sea and wiping basins/trenches (same class of bug as the bar).
  const ridgeW = Math.exp(-((x + 120) * (x + 120)) / 4800 - ((z - 80) * (z - 80)) / 3600);
  const ridgeN = Math.exp(-((x - 40) * (x - 40)) / 5200 - ((z - 170) * (z - 170)) / 2800);
  if (ridgeW > 0.02) bed = Math.max(bed, -7.5 + ridgeW * (5.2 + ridged(x * 0.02, z * 0.02) * 1.8));
  if (ridgeN > 0.02) bed = Math.max(bed, -8.0 + ridgeN * (4.8 + fbm(x * 0.018, z * 0.018, 3) * 1.6));

  // Deep seamounts in the abyssal basin — soft-coral footholds, not dry land.
  const mountA = Math.exp(-((x - 340) * (x - 340)) / 2200 - ((z + 210) * (z + 210)) / 1800);
  const mountB = Math.exp(-((x - 290) * (x - 290)) / 1600 - ((z + 250) * (z + 250)) / 1400);
  if (mountA > 0.02) bed = Math.max(bed, -18.0 + mountA * (9.5 + ridged(x * 0.03, z * 0.03) * 2.0));
  if (mountB > 0.02) bed = Math.max(bed, -16.5 + mountB * (7.8 + fbm(x * 0.025, z * 0.025, 2) * 1.8));

  // Sand channels: elongated shallow grooves through the lagoon floor.
  const channel = Math.exp(-((z - 18) * (z - 18)) / 420) * ss(40, 170, x) * ss(190, 90, x);
  bed -= channel * (0.85 + fbm(x * 0.04, z * 0.015, 2) * 0.35);

  const inLag = ss(0.35, -0.6, s.lag);
  const lagFloor = -2.15 + (fbm(x * 0.03, z * 0.03, 2) - 0.5) * 0.35;
  bed = ler(bed, Math.max(bed, lagFloor), inLag);

  // Reef crest across the bay mouth + steep seaward reef-wall drop-off.
  const reef = Math.exp(-((x - 196) * (x - 196)) / 520 - ((z + 2) * (z + 2)) / 3200);
  if (reef > 0.02) bed = Math.max(bed, -2.6 + reef * 2.15);
  const wall = Math.exp(-((x - 218) * (x - 218)) / 380 - ((z + 2) * (z + 2)) / 4200);
  bed -= wall * (4.8 + ridged(x * 0.025, z * 0.012) * 1.8) * (1 - reef * 0.85);

  // Phase 3: mid-shelf terrace / bench stack east of the reef wall — measurable flats + steps
  // (not continuous slope theater). Corridor keeps benches out of lagoon sand + open abyss.
  // Three authored mid-shelf benches east of the reef wall (Gaussian flats + risers).
  // Achieved corridor depths are ambient-blend results (not absolute locked plateaus) —
  // gate asserts measurable flats+steps, not exact Y.
  {
    const along = Math.exp(-((z + 8) * (z + 8)) / 520);
    const bA = Math.exp(-((x - 230) * (x - 230)) / 40) * along;
    const bB = Math.exp(-((x - 246) * (x - 246)) / 40) * along;
    const bC = Math.exp(-((x - 262) * (x - 262)) / 45) * along;
    const bw = bA + bB + bC;
    if (bw > 0.03 && bed < -3.5 && bed > -22) {
      // Distinct shelf offsets so risers between benches stay ≥1.2 m along the corridor.
      const bench =
        (bA * (bed * 0.25 - 8.5) +
          bB * (bed * 0.25 - 11.8) +
          bC * (bed * 0.25 - 15.2)) / bw
        + (fbm(x * 0.05, z * 0.05, 2) - 0.5) * 0.15;
      bed = ler(bed, bench, Math.min(0.9, bw * 1.35));
    }
  }

  // Local SW open-floor fold — clears dense 10 m coverage soft cell without plane fallback.
  {
    const foldSW = Math.exp(-((x + 170) * (x + 170)) / 700 - ((z + 320) * (z + 320)) / 700);
    if (foldSW > 0.015) {
      bed -= foldSW * (1.15 + ridged(x * 0.055, z * 0.05) * 0.7 + fbm(x * 0.09, z * 0.08, 2) * 0.35);
    }
  }

  // A shoal toward the islet. It stays under the swell so it reads as pale water, not a wall.
  const bar = Math.exp(-((x + 150) * (x + 150)) / 4200 - ((z - 16) * (z - 16)) / 900);
  if (bar > 0.02) bed = Math.max(bed, -1.7 + bar * 0.85);

  // Shelf notches / overhang hints: local raised lips with a hollow just landward —
  // reads as cave mouths in silhouette even though the field is single-valued.
  // TideGlass Phase D: heightfield pocket aligned with enterable sea-cave mesh
  // (CX=202, mouth ≈ 210.2). True overhang is the deferred chamber — not this field.
  const notch = Math.exp(-((x - 206) * (x - 206)) / 150 - ((z - 55) * (z - 55)) / 120);
  const lip = Math.exp(-((x - 210.5) * (x - 210.5)) / 55 - ((z - 55) * (z - 55)) / 75);
  if (lip > 0.02) bed = Math.max(bed, -3.1 + lip * 2.35);
  bed -= notch * 2.15 * (1 - lip);
  // Soft oculus well under the main ceiling opening (world ≈ 204.7).
  const oculus = Math.exp(-((x - 204.5) * (x - 204.5)) / 95 - ((z - 55) * (z - 55)) / 85);
  bed -= oculus * 1.55 * (1 - lip * 0.85);

  // 1800s wreck hollows — soft depressions on the mid shelf / upper slope (reachable swim band).
  const wreckHollow = Math.exp(-((x - 232) * (x - 232)) / 700 - ((z + 45) * (z + 45)) / 550);
  bed -= wreckHollow * 1.6;
  const wreckHollow2 = Math.exp(-((x - 240) * (x - 240)) / 800 - ((z - 10) * (z - 10)) / 650);
  bed -= wreckHollow2 * 1.9;

  // Ancient wreck scour on the deep shelf (x 336, z -150). Separate from the shelf hulls.
  // Centre drop is 0.55 m; placement in ancient-wreck.js adds that back when seating the bilge.
  // Surrounding bed keeps permanent rocky geology — not a featureless plain.
  const ancientHollow = Math.exp(-((x - 336) * (x - 336)) / 2400 - ((z + 150) * (z + 150)) / 900);
  bed -= ancientHollow * 0.55;

  // Permanent geology on every submerged sample: rocky shelves + organic sand/silt basins
  // with natural transitions (seaFloorGeology). Lagoon / sand-channel deposits bias toward
  // softer sediment but never collapse to a smooth plane. Fade toward the strand; never
  // under the land SDF blend (dry high-ground locks stay put).
  const land = sat(mask + isletM);
  const sandDeposit = inLag * 0.52 + channel * 0.32;
  const strandFade = ss(-0.08, -2.4, bed);
  // Geology already blends rock↔sand provinces; authored lagoon/channel only nudges
  // sediment weight (via sandDeposit lean on ripple) without a second damp that flats beds.
  const sed = Math.min(1, seaFloorSediment(x, z) + sandDeposit * 0.25);
  const rock = seaFloorRock(x, z);
  const sand = seaFloorSandRipple(x, z);
  bed += (rock * (1 - sed * 0.12) + sand * sed) * strandFade * (1 - land);

  // Keep open-sea rock from creating dry land outside the island SDF.
  if (land < 0.02 && bed > -0.22) bed = -0.22 + (bed + 0.22) * 0.12;
  let H = ler(bed, h, land);

  // Dry-beach berm, cusps, and rills. The waterline and the open sea (H <= 0.25)
  // are not moved; ground above the backshore (H >= 2.2) is not moved either.
  H += beachDetail(x, z, H, s);
  // Photorealism P0-B: shoreline silhouette (cliff toe bevel + continuous foreshore).
  // Does not invent PBR/textures. Frozen wet-strand / open-sea / wreck locks stay put.
  H = shoreSilhouette(x, z, H, s, windward, ridge);
  return H;
}

// Shore-following detail. Three incommensurate alongshore scales, not one sine in x.
// Amplitude stays inside ±6 cm so the beach hunt and the swash bed do not jump.
function beachDetail(x, z, H, s) {
  if (!(H > 0.25 && H < 2.2)) return 0;
  const fade = ss(0.25, 0.62, H) * ss(2.2, 1.45, H);
  const along = Math.atan2(s.wz, s.wx);
  const phase = fbm(s.wx * 0.017 + 4.2, s.wz * 0.017 + 1.4, 3);
  const cusp = Math.sin(along * 28.0 + phase * 5.1) * 0.46
    + Math.sin(along * 47.0 + 1.7 + phase * 3.2) * 0.33
    + Math.sin(along * 17.5 + 0.6 + phase * 2.2) * 0.21;
  // P0-B wet-sand meso on the lower dry foreshore: a fourth incommensurate cusp scale.
  const wetMeso = Math.sin(along * 63.0 + phase * 2.4 + 0.9) * 0.18
    * ss(0.28, 0.55, H) * ss(1.15, 0.7, H);
  const berm = Math.exp(-((s.d + 0.11) * (s.d + 0.11)) / 0.0042);
  const rill = (ridged(along * 36.0 + 2.4, s.d * 70.0) - 0.58) * ss(0.85, 1.35, H);
  let dH = (cusp * 0.05 + wetMeso * 0.04 + (berm - 0.35) * 0.03 + rill * 0.028) * fade;
  if (dH > 0.06) dH = 0.06;
  else if (dH < -0.06) dH = -0.06;
  if (dH < 0) dH = Math.max(dH, 0.22 - H);
  return dH;
}

// Photorealism P0-B shoreline silhouette.
// Softens headland cliff→sea knife edges with a rock toe apron, and eases lee foreshores
// into a continuous wet-sand ramp. Scoped away from the frozen west wet-strand samples.
function shoreSilhouette(x, z, H, s, windward, ridge) {
  const d = s.d;
  const headland = ss(72, 145, s.wz) * (0.55 + 0.45 * windward);
  // Land-side bevel: shave steep nearshore faces toward a rock ramp (~continuous LOD silhouette).
  const face = ss(0.55, 7.5, H) * ss(-0.20, 0.01, d) * headland;
  if (face > 0.02) {
    const along = Math.atan2(s.wz, s.wx);
    const rough = (ridge - 0.5) * 0.7 + (fbm(x * 0.04 + along, z * 0.04, 2) - 0.5) * 0.5;
    const target = Math.max(0.25, (-d - 0.015) * 26.0 + rough);
    const shave = sat((H - target) / Math.max(H, 1.0)) * face * 0.7;
    H = H - (H - target) * shave;
  }
  // Seaward rock apron: fill the plunge just offshore of the headland toe.
  const apron = ss(-0.02, 0.15, d) * ss(0.26, 0.02, d) * headland * ss(-6.2, -0.85, H);
  if (apron > 0.02) {
    const apronH = -0.5 + ridged(x * 0.05, z * 0.05) * 0.8 + (fbm(x * 0.022, z * 0.022, 2) - 0.5) * 0.35;
    H = ler(H, Math.max(H, apronH), apron * 0.82);
  }
  // Dry foreshore continuity only (H > 0.4): ease shelf steps on lee beaches.
  // Frozen wet-strand locks (H ≲ 0.25) are never moved here — wet-sand meso lives in beachDetail + fsTerrain.
  const dryFore = (1 - windward) * ss(0.06, -0.2, d) * ss(-0.4, -0.08, d) * ss(0.4, 0.7, H) * ss(1.85, 1.2, H);
  if (dryFore > 0.02) {
    const along = Math.atan2(s.wz, s.wx);
    const meso = (fbm(along * 3.4 + 1.1, d * 40.0, 3) - 0.5) * 0.06;
    const ramp = 0.55 + (-d - 0.08) / 0.18 * 0.9 + meso;
    H = ler(H, Math.max(0.42, Math.min(1.65, ramp)), dryFore * 0.28);
  }
  return H;
}

// rgba field: r = meters, g = wave amplitude 0..1, b = signed shoreline distance (m, +sea/-land), a = coastal surf exposure.
// Rows are filled in slices so the page can paint a progress bar.
function fillHeights(data, res, span, j0, j1) {
  const org = -span;
  const step = (span * 2) / (res - 1);
  for (let j = j0; j < j1; j++) {
    const z = org + j * step;
    for (let i = 0; i < res; i++) data[(j * res + i) * 4] = coastHeight(org + i * step, z);
  }
}

// Inland hydraulic + thermal erosion. Beach H<=2.2, wet strand, and the seafloor
// stay on the authored coastHeight locks. FD8 flow (8-neighbour) plus valley-wet
// talus: concave cells hold a lower angle of repose. Delta is capped so the
// authored island mass stays. Deterministic. Not a Look PASS.
function erodeLand(data, res, span) {
  const step = (span * 2) / (res - 1);
  const n = res * res;
  const h = new Float32Array(n);
  const orig = new Float32Array(n);
  for (let k = 0; k < n; k++) { h[k] = data[k * 4]; orig[k] = h[k]; }
  const nbOff = [-1, 1, -res, res, -res - 1, -res + 1, res - 1, res + 1];
  const nbDist = [step, step, step, step, step * 1.41421356, step * 1.41421356, step * 1.41421356, step * 1.41421356];
  for (let iter = 0; iter < 4; iter++) {
    const next = h.slice();
    for (let j = 1; j < res - 1; j++) {
      for (let i = 1; i < res - 1; i++) {
        const k = j * res + i;
        if (h[k] <= 2.2) continue;
        let mean = 0;
        for (let t = 0; t < 8; t++) mean += h[k + nbOff[t]];
        mean *= 0.125;
        // Valley concavity stands in for moisture: wet talus slumps sooner.
        // Inland damp is the coastal channel and is usually dry here; hydraulic water adds the rest later.
        const damp = Math.min(1, Math.max(0, data[k * 4 + 1]));
        const wet = Math.min(1, Math.max(0, (mean - h[k]) * 0.22) + damp * 0.35);
        // Root cohesion: gentle inland slopes hold a higher talus angle. Steep faces still shed.
        let slope = 0;
        for (let t = 0; t < 8; t++) slope = Math.max(slope, Math.abs(h[k] - h[k + nbOff[t]]) / nbDist[t]);
        const roots = (h[k] > 3.2 && slope < 0.62) ? 0.16 * (1 - slope / 0.62) * (0.55 + 0.45 * damp) : 0;
        const talus = step * (0.78 - 0.22 * wet + roots);
        let drop = 0;
        for (let t = 0; t < 8; t++) {
          const d = h[k] - h[k + nbOff[t]];
          const excess = d - talus * (nbDist[t] / step);
          if (excess > 0) drop += excess * 0.07;
        }
        next[k] = h[k] - drop;
        for (let t = 0; t < 8; t++) {
          const nk = k + nbOff[t];
          const d = h[k] - h[nk];
          const excess = d - talus * (nbDist[t] / step);
          if (excess > 0 && h[nk] > 2.2) next[nk] += excess * 0.0085;
        }
      }
    }
    h.set(next);
  }
  const water = new Float32Array(n);
  const sed = new Float32Array(n);
  const moist = new Float32Array(n);
  for (let k = 0; k < n; k++) moist[k] = Math.min(1, Math.max(0, data[k * 4 + 1]));
  // Orographic rain. Trade wind arrives from the west, the windward cliffs.
  // A cell above its upwind neighbour gains moisture; the lee dries. Beach stays frozen.
  for (let j = 1; j < res - 1; j++) {
    for (let i = 1; i < res - 1; i++) {
      const k = j * res + i;
      if (h[k] <= 2.2) continue;
      const rise = h[k] - h[k - 1];
      const oro = Math.max(-0.35, Math.min(1, rise / (step * 0.28)));
      moist[k] = Math.min(1, Math.max(0, moist[k] + 0.22 * oro));
    }
  }
  for (let iter = 0; iter < 6; iter++) {
    for (let k = 0; k < n; k++) if (h[k] > 2.2) water[k] += 0.010 * (0.72 + 0.28 * moist[k]);
    const nextH = h.slice();
    const nextW = water.slice();
    const nextS = sed.slice();
    const nextM = moist.slice();
    for (let j = 1; j < res - 1; j++) {
      for (let i = 1; i < res - 1; i++) {
        const k = j * res + i;
        if (h[k] <= 2.2 || water[k] < 1e-5) continue;
        const surf = h[k] + water[k];
        let wsum = 0;
        const drop = [0, 0, 0, 0, 0, 0, 0, 0];
        const head = [0, 0, 0, 0, 0, 0, 0, 0];
        for (let t = 0; t < 8; t++) {
          const nk = k + nbOff[t];
          const dh = surf - (h[nk] + water[nk]);
          const d = dh / nbDist[t];
          if (d > 0) { drop[t] = d * d; head[t] = dh; wsum += drop[t]; }
        }
        if (wsum < 1e-8) continue;
        // FD8 flow. Virtual-pipe flux: each edge takes a share, and the cell cannot pay out more water than it holds.
        let fluxSum = 0;
        const flux = [0, 0, 0, 0, 0, 0, 0, 0];
        for (let t = 0; t < 8; t++) {
          if (drop[t] <= 0) continue;
          flux[t] = Math.min(water[k], head[t] * step * 0.22) * (drop[t] / wsum);
          fluxSum += flux[t];
        }
        const outflow = Math.min(water[k] * 0.55, 0.04, fluxSum);
        const scale = fluxSum > 1e-8 ? outflow / fluxSum : 0;
        let slopeAcc = 0;
        for (let t = 0; t < 8; t++) {
          if (flux[t] <= 0) continue;
          const nk = k + nbOff[t];
          const share = flux[t] * scale;
          nextW[k] -= share;
          nextW[nk] += share;
          slopeAcc += (drop[t] / wsum) * (head[t] / nbDist[t]);
        }
        nextM[k] = Math.min(1, moist[k] * 0.92 + water[k] * 4.0);
        const cap = 0.06 * Math.max(0, slopeAcc) * outflow;
        // Shear gate: pickup only after the slope clears a small threshold, scaled by moisture.
        const shear = Math.max(0, slopeAcc - 0.018);
        if (sed[k] < cap) {
          const take = Math.min(cap - sed[k], Math.max(0, h[k] - 2.25) * 0.03 * shear / Math.max(slopeAcc, 0.018) * (0.65 + 0.35 * moist[k]));
          nextH[k] -= take;
          nextS[k] += take;
        } else {
          const dropS = (sed[k] - cap) * 0.28;
          nextH[k] += dropS;
          nextS[k] -= dropS;
        }
      }
    }
    h.set(nextH); water.set(nextW); sed.set(nextS); moist.set(nextM);
  }
  for (let k = 0; k < n; k++) {
    if (orig[k] > 2.2) {
      const lo = Math.max(2.2, orig[k] - 1.4);
      const hi = orig[k] + 0.7;
      data[k * 4] = Math.min(hi, Math.max(lo, h[k]));
    }
  }
}

function fillDamp(data, res, span, j0, j1) {
  const org = -span;
  const step = (span * 2) / (res - 1);
  const look = [8, 16, 28, 44];
  for (let j = j0; j < j1; j++) {
    const z = org + j * step;
    for (let i = 0; i < res; i++) {
      const o = (j * res + i) * 4;
      const h = data[o];
      let damp = 1;
      let shoreExp = 0.92;
      const x = org + i * step;
      if (h > 0.35) damp = 0;
      else {
        let shelter = 0;
        for (let k = 0; k < look.length; k++) {
          const ii = i - ((look[k] / step) | 0);
          if (ii < 0) break;
          if (data[(j * res + ii) * 4] > 1.4) { shelter = 0.55 * (1 - k / look.length); break; }
        }
        // Soft lagoon lee only — keep realistic surf around the entire island including East Lagoon.
        if (h > -2.2 && x > 40 && x < 210 && z > -80 && z < 70) shelter = Math.max(shelter, 0.28);
        damp = 1 - Math.min(shelter, 0.55);
        damp *= ss(0.2, -0.05, h);
      }
      // Coastal surf exposure (0.64 inside sheltered Horseshoe Lagoon up to 1.0 on open coasts)
      let lee = 0;
      if (x > 35 && x < 175 && z > -75 && z < 75) {
        const lx = ss(175, 85, x);
        const lz = ss(75, 30, Math.abs(z));
        lee = 0.32 * lx * lz;
      }
      shoreExp = Math.max(0.64, Math.min(1.0, 1.0 - lee));
      data[o + 1] = damp;
      data[o + 3] = shoreExp;
    }
  }
}

// Exact O(n) 1D squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher)
function edt1d(f, d, v, z, n) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

function fillCoastDist(data, res, span) {
  const step = (span * 2) / (res - 1);
  const n2 = res * res;
  const dist2 = new Float32Array(n2);
  const INF = 1e12;
  dist2.fill(INF);

  // Initialize zero-crossing shoreline texels with sub-texel exact distance to bed = 0
  for (let j = 1; j < res - 1; j++) {
    const row = j * res;
    for (let i = 1; i < res - 1; i++) {
      const idx = row + i;
      const h = data[idx * 4];
      const water = h < 0;
      let best = INF;
      const nbrs = [idx - 1, idx + 1, idx - res, idx + res];
      for (let k = 0; k < 4; k++) {
        const hn = data[nbrs[k] * 4];
        if ((hn < 0) !== water) {
          const frac = Math.abs(h) / Math.max(Math.abs(h - hn), 1e-4);
          const d = frac * frac;
          if (d < best) best = d;
        }
      }
      if (best < INF) dist2[idx] = best;
    }
  }

  const f = new Float32Array(res);
  const d = new Float32Array(res);
  const v = new Int32Array(res);
  const z = new Float32Array(res + 1);

  // Pass 1: rows
  for (let j = 0; j < res; j++) {
    const row = j * res;
    for (let i = 0; i < res; i++) f[i] = dist2[row + i];
    edt1d(f, d, v, z, res);
    for (let i = 0; i < res; i++) dist2[row + i] = d[i];
  }
  // Pass 2: columns
  for (let i = 0; i < res; i++) {
    for (let j = 0; j < res; j++) f[j] = dist2[j * res + i];
    edt1d(f, d, v, z, res);
    for (let j = 0; j < res; j++) {
      const idx = j * res + i;
      const h = data[idx * 4];
      const sd = Math.sqrt(Math.max(d[j], 0)) * step;
      data[idx * 4 + 2] = h < 0 ? sd : -sd;
    }
  }

  // Extract evenly spaced whole-island shoreline anchors (~7.5 m apart) around all beaches, coves, lagoon, and islet
  const org = -span;
  const anchors = [];
  const minSep2 = 7.5 * 7.5;
  for (let j = 2; j < res - 2; j++) {
    for (let i = 2; i < res - 2; i++) {
      const o = (j * res + i) * 4;
      const h = data[o];
      const sd = data[o + 2];
      if (sd < 0 || sd > step * 1.15) continue;
      // Compute smooth seaward normal from sDist gradient
      const gx = data[(j * res + i + 1) * 4 + 2] - data[(j * res + i - 1) * 4 + 2];
      const gz = data[((j + 1) * res + i) * 4 + 2] - data[((j - 1) * res + i) * 4 + 2];
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-3) continue;
      const fx = gx / gl, fz = gz / gl;
      const x = org + i * step - fx * sd;
      const zc = org + j * step - fz * sd;
      let tooClose = false;
      for (let a = 0; a < anchors.length; a++) {
        const dx = anchors[a].x - x, dz = anchors[a].z - zc;
        if (dx * dx + dz * dz < minSep2) { tooClose = true; break; }
      }
      if (!tooClose) {
        anchors.push({ x: x, z: zc, fx: fx, fz: fz, exp: data[o + 3], h: Math.max(h, -0.1) });
      }
    }
  }
  return anchors;
}

function makeWorld(res, span, data, shoreAnchors) {
  return { res: res, span: span, step: (span * 2) / (res - 1), org: -span, data: data, shoreAnchors: shoreAnchors || [] };
}

function buildWorldAsync(res, span, progress) {
  const data = new Float32Array(res * res * 4);
  // Yield by the clock, not by the row. A timer per slice costs more than the slice.
  const tick = () => new Promise(function (r) { setTimeout(r, 0); });
  return (async function () {
    let last = performance.now();
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < res; j += 8) {
        const j1 = Math.min(res, j + 8);
        if (pass === 0) fillHeights(data, res, span, j, j1); else fillDamp(data, res, span, j, j1);
        if (pass === 1 && j1 === res) erodeLand(data, res, span);
        if (performance.now() - last > 48) {
          if (progress) progress(pass ? 0.70 + j1 / res * 0.22 : j1 / res * 0.70);
          await tick();
          last = performance.now();
        }
      }
    }
    const shoreAnchors = fillCoastDist(data, res, span);
    if (progress) progress(1.0);
    return makeWorld(res, span, data, shoreAnchors);
  })();
}

function fieldSample(world, x, z) {
  const u = (x - world.org) / (world.span * 2) * (world.res - 1);
  const v = (z - world.org) / (world.span * 2) * (world.res - 1);
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= world.res - 1 || j >= world.res - 1) return -26;
  const fx = u - i, fz = v - j;
  const r = world.res;
  const d = world.data;
  const a = d[(j * r + i) * 4], b = d[(j * r + i + 1) * 4];
  const c = d[((j + 1) * r + i) * 4], e = d[((j + 1) * r + i + 1) * 4];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

function fieldDamp(world, x, z) {
  const u = (x - world.org) / (world.span * 2) * (world.res - 1);
  const v = (z - world.org) / (world.span * 2) * (world.res - 1);
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= world.res - 1 || j >= world.res - 1) return 1;
  const fx = u - i, fz = v - j;
  const r = world.res;
  const d = world.data;
  const a = d[(j * r + i) * 4 + 1], b = d[(j * r + i + 1) * 4 + 1];
  const c = d[((j + 1) * r + i) * 4 + 1], e = d[((j + 1) * r + i + 1) * 4 + 1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

function fieldSDist(world, x, z) {
  const u = (x - world.org) / (world.span * 2) * (world.res - 1);
  const v = (z - world.org) / (world.span * 2) * (world.res - 1);
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= world.res - 1 || j >= world.res - 1) return 260;
  const fx = u - i, fz = v - j;
  const r = world.res;
  const d = world.data;
  const a = d[(j * r + i) * 4 + 2], b = d[(j * r + i + 1) * 4 + 2];
  const c = d[((j + 1) * r + i) * 4 + 2], e = d[((j + 1) * r + i + 1) * 4 + 2];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

function fieldShoreExp(world, x, z) {
  const u = (x - world.org) / (world.span * 2) * (world.res - 1);
  const v = (z - world.org) / (world.span * 2) * (world.res - 1);
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= world.res - 1 || j >= world.res - 1) return 1;
  const fx = u - i, fz = v - j;
  const r = world.res;
  const d = world.data;
  const a = d[(j * r + i) * 4 + 3], b = d[(j * r + i + 1) * 4 + 3];
  const c = d[((j + 1) * r + i) * 4 + 3], e = d[((j + 1) * r + i + 1) * 4 + 3];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

function fieldSlope(world, x, z) {
  const e = world.step;
  const hx = fieldSample(world, x + e, z) - fieldSample(world, x - e, z);
  const hz = fieldSample(world, x, z + e) - fieldSample(world, x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

// Moisture the ground remembers after the rain stops. Not env.wet (how wet the
// scene is right now) and not fieldDamp (the authored terrain channel). Rain
// fills it. Slope and sun drain it. A time jump is one integral, not a frame loop.
// The grid is coarse on purpose. Plants and animals read it. Nothing new is drawn.
let climateWorld = null;
const FIELD_MOIST_N = 48;

function fieldClimateRates(slope) {
  const rain = (typeof env !== 'undefined' && env.v) ? env.v[1] : 0;
  const sy = (typeof env !== 'undefined' && env.sun) ? Math.max(0, env.sun[1]) : 0;
  const cover = (typeof env !== 'undefined' && env.cover) ? Math.min(1, env.cover) : 0;
  const sl = slope > 1.5 ? 1.5 : (slope < 0 ? 0 : slope);
  const A = rain * 0.85;
  const B = 0.04 + sl * 0.55 + sy * (1 - cover) * 0.35;
  const k = A + B;
  return { A: A, B: B, eq: k > 1e-8 ? A / k : 0 };
}

function fieldClimateBind(world) {
  climateWorld = world;
  const n = FIELD_MOIST_N;
  const g = new Float32Array(n * n);
  const span = world.span * 2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = world.org + (i + 0.5) * span / n;
      const z = world.org + (j + 0.5) * span / n;
      const rates = fieldClimateRates(fieldSlope(world, x, z));
      g[j * n + i] = rates.eq;
    }
  }
  world.moist = g;
  world.moistN = n;
  if (typeof env !== 'undefined') env.moistHours = 0;
}

// Closed form of dM/dt = A - (A+B) M over `hours` of simulation time.
// Returns false when there is no grid yet, or the gap is still a slow tick,
// so the caller keeps the hours and does not drop a jump that arrived early.
function fieldClimateAdvance(hours) {
  const w = climateWorld;
  if (!w || !w.moist || !(hours >= 0.02)) return false;
  const n = w.moistN;
  const g = w.moist;
  const span = w.span * 2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = w.org + (i + 0.5) * span / n;
      const z = w.org + (j + 0.5) * span / n;
      const rates = fieldClimateRates(fieldSlope(w, x, z));
      const k = rates.A + rates.B;
      const m = g[j * n + i];
      g[j * n + i] = k > 1e-8 ? rates.eq + (m - rates.eq) * Math.exp(-k * hours) : m;
    }
  }
  return true;
}

function fieldMemoryAt(x, z) {
  const w = climateWorld;
  if (!w || !w.moist) return null;
  const n = w.moistN;
  const u = (x - w.org) / (w.span * 2) * n - 0.5;
  const v = (z - w.org) / (w.span * 2) * n - 0.5;
  const i0 = u < 0 ? 0 : (u > n - 1 ? n - 1 : u | 0);
  const j0 = v < 0 ? 0 : (v > n - 1 ? n - 1 : v | 0);
  const i1 = i0 + 1 < n ? i0 + 1 : i0;
  const j1 = j0 + 1 < n ? j0 + 1 : j0;
  const fx = u - i0 < 0 ? 0 : (u - i0 > 1 ? 1 : u - i0);
  const fz = v - j0 < 0 ? 0 : (v - j0 > 1 ? 1 : v - j0);
  const a = w.moist[j0 * n + i0], b = w.moist[j0 * n + i1];
  const c = w.moist[j1 * n + i0], e = w.moist[j1 * n + i1];
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
}

// Coarse class. Coast distance is fieldSDist: positive at sea, negative on land.
// fieldDamp stays the authored channel. Memory is the rain the ground still holds.
function fieldHabitatAt(x, z) {
  const w = climateWorld;
  if (!w) return 'dry scrub';
  const h = fieldSample(w, x, z);
  const sl = fieldSlope(w, x, z);
  const coast = fieldSDist(w, x, z);
  const damp = fieldDamp(w, x, z);
  const remembered = fieldMemoryAt(x, z);
  const m = remembered == null ? 0.4 : remembered;
  if (h < -6 || coast > 80) return 'open ocean';
  if (h < -0.4 && coast > 0) return 'reef';
  if (h < 1.4 && coast > -22) return 'beach';
  if (damp > 0.72 && h > 0.4 && h < 6 && coast < -30) return 'fresh water';
  if (h > 26 || (sl > 0.62 && h > 10)) return 'ridge';
  if (h < 3.2 && coast > -48 && m < 0.38) return 'strand';
  if (m > 0.55 && h > 1.6 && coast < -12) return 'wet forest';
  return 'dry scrub';
}

// Plant condition from remembered moisture and habitat. Not a new mesh and not
// growth/death yet — a 0..1 vigor that animals and placers can read. Ideal
// moisture is habitat-specific; drought and saturation both hurt. Marine classes
// return 0 so terrestrial consumers do not invent phantom forage at sea.
function fieldPlantVigorAt(x, z) {
  const remembered = fieldMemoryAt(x, z);
  if (remembered == null) return 0.55;
  const hab = fieldHabitatAt(x, z);
  if (hab === 'open ocean' || hab === 'reef') return 0;
  let ideal = 0.52, width = 0.34;
  if (hab === 'wet forest' || hab === 'fresh water') { ideal = 0.72; width = 0.26; }
  else if (hab === 'strand' || hab === 'beach') { ideal = 0.34; width = 0.28; }
  else if (hab === 'ridge') { ideal = 0.38; width = 0.42; }
  else if (hab === 'dry scrub') { ideal = 0.45; width = 0.36; }
  const d = (remembered - ideal) / width;
  let v = Math.exp(-d * d);
  if (v < 0.02) v = 0.02;
  if (v > 1) v = 1;
  return v;
}
