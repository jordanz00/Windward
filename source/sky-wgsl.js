function skyWGSL() {
  return `
// ---- Sky. The panorama holds the air and the clouds as seen from where the camera stands.
// u is azimuth; v is elevation, with most of its rows near the horizon. Two copies are kept,
// baked alternately a strip at a time, and what is read is a blend of the two.
const SKY_E0: f32 = 0.05;
const RE: f32 = 6360.0;
@group(1) @binding(17) var transLut: texture_2d<f32>;
@group(1) @binding(18) var multiLut: texture_2d<f32>;
@group(1) @binding(19) var skyViewLut: texture_2d<f32>;
// How far from the island the weather map and the cloud-shadow map have half their texels.
const WX_K: f32 = 30.0;
const CS_K: f32 = 5.0;
// Extinction of full cloud per kilometre, the width of one tile of cloud noise, and the cirrus level.
// A real cumulus runs 30 to 100 per km. The edge is made soft by the density, not by this number.
const C_SIG: f32 = 46.0;
const C_TILE: f32 = 9.6;
const C_HIGH: f32 = 12.0;
// Past this distance low cloud is lost in the haze over the horizon.
const C_FAR: f32 = 75.0;
const BR = vec3<f32>(5.8e-3, 13.5e-3, 33.1e-3);
// Ozone takes green out of the long horizontal paths, which keeps the horizon from going teal.
const BO = vec3<f32>(1.3e-3, 3.8e-3, 0.2e-3);
fn mieB() -> f32 { return 23.1e-3 * mix(0.7, 2.4, sat(F.mood.z)); }
fn skyUV(rd: vec3<f32>) -> vec2<f32> {
  let el = asin(clamp(rd.y, -1.0, 1.0));
  let v = sqrt(sat((el + SKY_E0) / (1.5708 + SKY_E0)));
  let e = 0.5 / F.skyD.y;
  return vec2<f32>(atan2(rd.z, rd.x) / 6.2831853 + 0.5, clamp(v, e, 1.0 - e));
}
// A strip counts for most when it is half way between two bakes and for nothing while it is
// being replaced, so no bake is ever seen arriving.
fn skyBlend(t: texture_2d_array<f32>, s: sampler, uv: vec2<f32>) -> vec4<f32> {
  let ns = F.skyS.y;
  let ph = fract((F.skyS.x - fract(uv.x) * ns - 0.5) / (2.0 * ns));
  let w = sat((1.0 - abs(2.0 * ph - 1.0) - F.skyS.z) / (1.0 - 2.0 * F.skyS.z));
  return mix(textureSampleLevel(t, s, uv, 1, 0.0), textureSampleLevel(t, s, uv, 0, 0.0), w);
}
// The low cloud of the same two bakes, in the two layers after them.
fn skyBlendK(t: texture_2d_array<f32>, s: sampler, uv: vec2<f32>) -> vec4<f32> {
  let ns = F.skyS.y;
  let ph = fract((F.skyS.x - fract(uv.x) * ns - 0.5) / (2.0 * ns));
  let w = sat((1.0 - abs(2.0 * ph - 1.0) - F.skyS.z) / (1.0 - 2.0 * F.skyS.z));
  return mix(textureSampleLevel(t, s, uv, 3, 0.0), textureSampleLevel(t, s, uv, 2, 0.0), w);
}

// The air a ray of sunlight has crossed to reach height h, in scale heights of that air.
// X is the earth's radius and h the height, both in scale heights; c is the cosine of the
// sun's zenith angle. The day branch is the usual approximation. It is a few percent short
// overhead and much shorter on a long path: at 8 degrees of sun the blue transmittance was
// 79% high against an 8000-step integral of exp(-h/8 km). chapScale is that ratio, fitted
// for c in [0.04, 1] and faded out just under the horizon so the twilight branch is the
// one this function already had. It scales the Rayleigh column only. Mie was already
// within a few percent, and this Rayleigh fit over-corrects it.
fn chap(X: f32, h: f32, c: f32) -> f32 {
  let q = sqrt(X + h);
  if (c >= 0.0) { return q / (q * c + 1.0) * exp(-h); }
  let x0 = sqrt(1.0 - c * c) * (X + h);
  return 2.0 * sqrt(x0) * exp(min(X - x0, 60.0)) - q / (1.0 - q * c) * exp(-h);
}
fn chapScale(c: f32) -> f32 {
  let u = clamp(1.0 - c, 0.0, 1.0);
  let s = 1.0 + u * u * (0.16 + 0.13 * u);
  let w = smoothstep(-0.015, 0.02, c);
  return mix(1.0, s, w);
}
fn sunDepth(h: f32, c: f32) -> vec3<f32> {
  return (BR + BO) * (8.0 * chap(795.0, h / 8.0, c) * chapScale(c)) + vec3<f32>(mieB() * 1.2 * chap(5300.0, h / 1.2, c));
}
// What is left of sunlight at height h. It reddens and fails as the sun goes down, and the
// ground loses it before the cloud tops do.
fn sunT(h: f32, c: f32) -> vec3<f32> { return exp(-min(sunDepth(max(h, 0.0), c), vec3<f32>(60.0))); }
// Same UV as the LUT bake. The bake module is separate, so this shader carries its own copy.
fn transUV(h: f32, c: f32) -> vec2<f32> {
  return vec2<f32>(clamp(c * 0.5 + 0.5, 0.0, 1.0), clamp(h / 100.0, 0.0, 1.0));
}
// Cloud sun colour reads the marched transmittance LUT once the bake has landed.
// Alpha 0 means the bake is not ready, and the Chapman sunT column stays the fallback.
fn sunTLut(h: f32, c: f32) -> vec3<f32> {
  let lut = textureSampleLevel(transLut, nSamp, transUV(max(h, 0.0), c), 0.0);
  return select(sunT(h, c), lut.rgb, lut.a > 0.5);
}
fn airHit(p: vec3<f32>, d: vec3<f32>) -> f32 {
  let b = dot(p, d);
  return -b + sqrt(max(b * b - dot(p, p) + 6420.0 * 6420.0, 0.0));
}
fn sat3(x: vec3<f32>) -> vec3<f32> { return clamp(x, vec3<f32>(0.0), vec3<f32>(1.0)); }
fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
struct Air { c: vec3<f32>, t: vec3<f32> }
// Rayleigh and Mie scattering along a ray from height h0 out through the shell of air:
// the light scattered toward the eye, and how much of what lies beyond comes through.
fn atmosphere(rd: vec3<f32>, h0: f32) -> Air {
  let bM = mieB();
  let d = normalize(vec3<f32>(rd.x, max(rd.y, 0.0), rd.z));
  // Sky-view LUT. Alpha is the view transmittance written by the bake. Zero means the
  // bake has not landed, and the 16-step march below stays the fallback.
  let skyLut = textureSampleLevel(skyViewLut, nSamp, skyUV(d), 0.0);
  let mu = dot(d, F.sunTrue.xyz);
  var od = vec2<f32>(0.0);
  var a: Air;
  // The bake already wrote this view into the LUT. The march below is only the
  // fallback before that bake lands; its sums are unused once the LUT is live.
  if (skyLut.a > 0.001) {
    a.c = skyLut.rgb;
  } else {
    let o = vec3<f32>(0.0, RE + h0, 0.0);
    let tmax = airHit(o, d);
    var sR = vec3<f32>(0.0);
    var sM = vec3<f32>(0.0);
    var sS = vec3<f32>(0.0);
    for (var i = 0; i < 16; i++) {
      // Steps grow with distance, so the dense air near the ground is resolved.
      let f0 = pow(f32(i) / 16.0, 2.0);
      let f1 = pow(f32(i + 1) / 16.0, 2.0);
      let p = o + d * tmax * (f0 + f1) * 0.5;
      let r = length(p);
      let h = max(r - RE, 0.0);
      let dn = vec2<f32>(exp(-h / 8.0), exp(-h / 1.2)) * tmax * (f1 - f0);
      od += dn * 0.5;
      let view = (BR + BO) * od.x + bM * od.y;
      let sun = sunDepth(h, dot(p, F.sunTrue.xyz) / r);
      let att = exp(-min(view + sun, vec3<f32>(60.0)));
      sR += att * dn.x;
      sM += att * dn.y;
      // Light scattered more than once has come by many paths and lost less on the way. But
      // it began as sunlight, and where the sun's own path is long enough to have taken most
      // of a colour, the paths round it are long too: the dome dims and loses its blue with
      // a low sun, as it is measured to, and does not stay a midday blue over a red one.
      sS += exp(-min(view + sun * 0.4 + max(sun - vec3<f32>(1.0), vec3<f32>(0.0)) * 0.6, vec3<f32>(60.0))) * (BR * dn.x + bM * dn.y);
      od += dn * 0.5;
    }
    let pR = 0.0597 * (1.0 + mu * mu);
    let g = 0.8;
    let pM = 0.1194 * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
    // disc is the sun as the light it puts on a matt white surface, so its light scattered once
    // is pi times the sums. The rest of the factor stands for the light that reaches the eye after
    // several scatterings, which this sum leaves out: with it the sky sheds on level ground about
    // a quarter of what the high sun does, as it is measured to. The forward glare round the sun
    // is nearly all first scattering and is not raised by it.
    // Multi-scatter term lifted slightly at low sun so the dome stays softly luminous
    // without bleaching midday blue (sS already carries sun-path reddening).
    // Hillaire 2020 isotropic multi-scatter: Psi_ms grows as single-scatter transmittance falls.
    // Noon stays on the authored mix; a long sun path adds the missing higher-order light.
    let tSun = sunT(h0, max(F.sunTrue.y, 0.0));
    let tMean = (tSun.x + tSun.y + tSun.z) * 0.333;
    let ms = mix(0.02, 0.028, sat(F.day.w)) * (1.0 + 0.45 * (1.0 - sat(tMean)));
    a.c = F.disc.rgb * 5.6 * (sR * BR * pR + sM * bM * pM * 0.44 + sS * ms);
  }
  // Once the sun leaves the high sky the long path is the horizon, not the dome.
  // Overhead stays blue; the glow sits on the sun; the opposite horizon takes the
  // earth's shadow and the pink arch above it. Above ~24 deg this factor is zero,
  // so the framed afternoon is the same sky.
  let lowEl = smoothstep(0.42, 0.06, F.sunTrue.y);
  if (lowEl > 0.001) {
    let away = 1.0 - pow(sat(mu), 4.0);
    let zen = smoothstep(0.04, 0.58, d.y) * away;
    a.c = mix(a.c, a.c * vec3<f32>(0.88, 0.94, 1.08) + vec3<f32>(0.004, 0.008, 0.022), zen * lowEl * 0.58);
    let toSun = pow(sat(mu), 6.0) * exp(-d.y * 6.5);
    a.c += F.disc.rgb * sunT(h0, max(F.sunTrue.y, 0.0)) * toSun * lowEl * 0.16;
    let belt = smoothstep(0.18, 0.0, F.sunTrue.y) * smoothstep(-0.30, -0.06, F.sunTrue.y);
    if (belt > 0.001) {
      let horiz = normalize(F.sunTrue.xz + vec2<f32>(1e-4, 0.0));
      let opp = sat(-dot(d.xz, horiz));
      let edge = sat(-F.sunTrue.y) * 0.36;
      let arch = exp(-abs(d.y - edge - 0.04) * 18.0) * opp;
      let shade = smoothstep(edge + 0.09, edge - 0.015, d.y) * opp;
      a.c += vec3<f32>(0.14, 0.06, 0.038) * arch * belt;
      a.c *= mix(vec3<f32>(1.0), vec3<f32>(0.72, 0.76, 0.90), shade * belt * 0.82);
    }
  }
  // Light that left the same solar disc, bounced off sea and beach, and came back.
  // It is in the integral's units (F.disc through sunT), so the horizon the eye
  // sees is the horizon the wet sand mirrors. Gone by about four degrees up.
  let hAir = exp(-max(d.y, 0.0) * 22.0);
  let sunHere = F.disc.rgb * sunT(h0, max(F.sunTrue.y, 0.0));
  let groundAlb = vec3<f32>(0.42, 0.40, 0.32);
  a.c += sunHere * groundAlb * hAir * 0.055 * (1.0 - sat(F.mood.y) * 0.5);
  if (skyLut.a > 0.001) { a.t = vec3<f32>(skyLut.a); }
  else { a.t = exp(-((BR + BO) * od.x + bM * od.y)); }
  return a;
}
// The mean density of air between two heights, as a share of its density at the sea.
fn layerMean(a: f32, b: f32, H: f32) -> f32 {
  let x = (b - a) / H;
  let e = exp(-a / H);
  if (abs(x) < 1e-3) { return e; }
  return e * (1.0 - exp(-x)) / x;
}
// How much of a thing t away at height hb reaches an eye at height ha.
fn pathKeep(t: f32, ha: f32, hb: f32) -> vec3<f32> {
  return exp(-t * ((BR + BO) * layerMean(ha, hb, 8.0) + vec3<f32>(mieB() * layerMean(ha, hb, 1.2))));
}
// Distance along a ray to the height dh above its start, and the height gained after t,
// over a round earth. b is the ray's climb times Rc, the start's distance from the centre.
fn shellT(b: f32, Rc: f32, dh: f32) -> f32 {
  let cc = dh * (2.0 * Rc + dh);
  let sq = sqrt(b * b + cc);
  return select(-b + sq, cc / (b + sq), b >= 0.0);
}
// Distance to a shell dh above the start, or -1 when that shell is not ahead.
// shellT is the historical form and is kept for the view from under the clouds;
// this one refuses a negative discriminant, which is what a camera inside or
// above the deck would hand it.
fn shellAhead(b: f32, Rc: f32, dh: f32) -> f32 {
  if (abs(dh) < 1e-5) { return 0.0; }
  let cc = dh * (2.0 * Rc + dh);
  let disc = b * b + cc;
  if (disc <= 0.0) { return -1.0; }
  let sq = sqrt(disc);
  let t = select(-b + sq, cc / max(b + sq, 1e-5), b >= 0.0);
  if (t >= 0.0) { return t; }
  return -1.0;
}
fn riseAt(b: f32, Rc: f32, t: f32) -> f32 {
  let x = 2.0 * b * t + t * t;
  return x / (sqrt(Rc * Rc + x) + Rc);
}

// ---- Weather. One map for the whole sky, centred on the island and coarser with distance.
// r: how much of the air here holds cumulus. g: a convective tower, 1 at its core.
// b: the anvil spread from a tower's top. a: the stratocumulus deck.
fn nz(p: vec3<f32>) -> vec4<f32> { return textureSampleLevel(noiseTex, nSamp, p, 0.0); }
fn wxAt(g: vec2<f32>) -> vec4<f32> { return textureSampleLevel(wxMap, nSamp, g / (length(g) + WX_K) * 0.5 + 0.5, 0.0); }
fn mapPlace(ndc: vec2<f32>, k: f32) -> vec2<f32> {
  let q = ndc * vec2<f32>(1.0, -1.0);
  let l = length(q);
  let m = min(l, 0.992);
  return q / max(l, 1e-5) * (k * m / (1.0 - m));
}
@fragment fn fsWeather(in: SkyV) -> @location(0) vec4<f32> {
  let g = mapPlace(in.ndc, WX_K);
  let evo = F.cldB.w;
  let gd = g + F.windOff.xy;
  // Moist and dry provinces a hundred kilometres across, and clusters within them.
  let prov = nz(vec3<f32>(gd / 288.0, evo)).a;
  let cl = nz(vec3<f32>(gd / 72.0 + vec2<f32>(0.37, 0.11), evo * 3.0 + 0.5));
  let cum = F.cldA.x;
  // Moist provinces run a little larger than the dry ones, so a fair day still has
  // scattered cumulus and a cloudy day has fields of it, with holes either way.
  let moist = (prov - 0.4) * 1.05 + (cl.a - 0.46) * 0.7;
  let c = sat(cum * 1.2 + 0.06 + moist * (0.4 + cum));
  let dn = nz(vec3<f32>((g + F.cldC.zw) / 144.0 + vec2<f32>(0.61, 0.23), evo * 2.0 + 0.25)).a;
  let dk = F.cldB.y;
  // A small deck amount is a broken layer. Only a high amount closes the gaps.
  let deck = sat(dk * 1.15 + (dn - 0.42) * (0.35 + dk) - 0.08 * (1.0 - dk));
  // Towers stand on a loose grid of sites. Each grows, spreads an anvil downwind and rains
  // out, on its own clock, and unstable air fills more of the sites.
  // Storm (rain × instability) fattens cores and shelves so the volume march has thick Cb.
  let stormWx = sat(F.wx.x) * sat(F.cldA.y * 0.85);
  let gw = g + F.skyD.zw + (cl.ar - 0.5) * 9.0;
  let cell = floor(gw / 36.0);
  var body = 0.0;
  var anv = 0.0;
  var sink = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let id = cell + vec2<f32>(f32(i), f32(j));
      let m = id - 8.0 * floor(id / 8.0);
      let h = hash22(m * 1.37 + 17.3);
      let k = hash22(m * 2.11 + 5.7);
      let ctr = (id + 0.15 + 0.7 * h) * 36.0;
      let life = fract(k.x + evo * 4.0);
      let grow = smoothstep(0.0, 0.35, life) * smoothstep(1.0, 0.8, life);
      let there = sat((F.cldA.y * mix(1.25, 1.55, stormWx) - 0.22 - k.y * mix(0.65, 0.4, stormWx)) * 4.0);
      // A gap over the island, narrower than the old one, so towers stand offshore.
      // Rain fills it. The thundercloud pass darkens these towers; it does not add more.
      let clear = mix(smoothstep(3.5, 12.0, length(ctr - F.skyD.zw)), 1.0, sat(F.wx.x * 2.0));
      let s = grow * there * clear * (0.62 + 0.38 * h.x);
      let R = mix(5.0, 10.0, h.y) * mix(1.0, 1.45, stormWx);
      let dr = length(gw - ctr) / R;
      body = max(body, s * (1.0 - smoothstep(mix(0.12, 0.06, stormWx), 1.0, dr)) * mix(1.0, 1.18, stormWx));
      // Air sinks round a tower, and the small cloud there dries out.
      sink = max(sink, s * (1.0 - smoothstep(1.0, 3.2, dr)) * mix(1.0, 0.72, stormWx));
      let am = smoothstep(mix(0.7, 0.55, stormWx), 0.86, s) * smoothstep(0.4, 0.75, life);
      let da = length(gw - ctr - vec2<f32>(0.7071) * R * (0.4 + 0.9 * am)) / (R * (0.8 + 1.0 * am) * mix(1.0, 1.35, stormWx));
      anv = max(anv, am * (1.0 - smoothstep(0.35, 1.0, da)) * mix(1.0, 1.25, stormWx));
    }
  }
  return vec4<f32>(c * (1.0 - 0.5 * sink), body, anv, deck);
}
// Tallest a cumulus can stand over its base in this column.
fn cumRise(w: vec4<f32>) -> f32 { return F.skyS.w * (0.55 + 1.15 * w.r); }
// Whether any cloud can stand in this column at this height. The march takes long strides
// wherever this says no.
fn cloudMay(w: vec4<f32>, y: f32) -> bool {
  let rel = y - F.cldA.z;
  let hT = rel / (F.cldA.w - F.cldA.z);
  let inCol = hT >= 0.0 && hT <= 1.0;
  let hD = (y - F.cldB.z) / F.cldE.z;
  let cir = y > C_HIGH - 0.22 && y < C_HIGH + 0.5;
  if (!inCol && !cir) { return false; }
  return (inCol && w.r > 0.08 && rel < cumRise(w))
    || (inCol && w.g > 0.16 && hT < pow(max(w.g - 0.14, 0.0) / 0.45, 1.2))
    || (inCol && w.b > 0.08 && hT > 0.62)
    || (inCol && w.a > 0.08 && hD > 0.0 && hD < 1.0)
    || (inCol && w.a > 0.12 && y > 2.7 && y < 4.15)
    || (cir && F.cldB.x > 0.02);
}
// Height the cloud in this column reaches. Light and shade are measured against it, not
// against the top of the sky, so a shallow cumulus still runs from a grey base to a white crown.
fn cloudCrest(w: vec4<f32>, y: f32) -> f32 {
  var top = F.cldA.z + cumRise(w);
  if (w.a > 0.08) { top = max(top, F.cldB.z + F.cldE.z); }
  top = mix(top, F.cldA.w, smoothstep(0.14, 0.4, max(w.g, w.b)));
  return max(top, y + 0.05);
}
// World-space sample point for density: lean with height, rise of billows, and a slow
// domain warp so shapes evolve instead of rigidly scrolling with the wind.
fn cloudQ(p: vec3<f32>) -> vec3<f32> {
  let rel = p.y - F.cldA.z;
  var q = vec3<f32>(p.x + F.windOff.x + F.cldE.x * rel, p.y - F.cldE.w, p.z + F.windOff.y + F.cldE.y * rel) / C_TILE;
  let warp = nz(vec3<f32>(q.x * 0.3 + 0.17, q.y * 0.22 + F.cldB.w * 2.0, q.z * 0.3 + 0.41));
  q += vec3<f32>((warp.a - 0.5) * 0.30, 0.0, (warp.r - 0.5) * 0.22);
  return q;
}
// Soft density remapping: mild gain keeps fluffy edges without hard noise banding.
fn cloudRemap(n: f32, cov: f32, gain: f32) -> f32 {
  return sat((n - 1.0 + cov) * gain);
}
// Cloud at a place, from the weather there. Each family has its own shape with height; the
// same billows roughen them all. Shapes are kept as a depth inside the cloud, which is
// negative outside it, so billows push the surface in and out the way turrets do, and do
// not merely thin it. fine carves wisps and small turrets for what the eye sees up close;
// light and shadow use the cloud without them. The finest octave is 38 m across, so it is
// faded by distance before a pixel can no longer hold it.
fn cloudDenW(p: vec3<f32>, w: vec4<f32>, fine: f32) -> f32 {
  let rel = p.y - F.cldA.z;
  let hT = rel / max(F.cldA.w - F.cldA.z, 0.05);
  let q = cloudQ(p);
  // Billows of 1200 m down to 150 m. Worley is high at the middle of a cell, which makes
  // rounded heads with creases between them.
  let bl = nz(q * 2.0 + vec3<f32>(0.19, 0.07, 0.33));
  let puff = bl.r * 0.40 + bl.g * 0.36 + bl.b * 0.24 - 0.5;
  // d: how far inside the cloud, 0 at its skin and 1 in full cloud. k: how dense that kind
  // of cloud is when full. cut: how much of the fine scale it takes.
  var d = 0.0;
  var k = 1.0;
  var cut = 1.0;
  // Cumulus: each one stands on its own footprint. The base is flat at the condensation
  // level; the crown is highest over the middle of the footprint, so the group reads as domes.
  let h1 = rel / cumRise(w);
  if (w.r > 0.02 && h1 > 0.0 && h1 < 1.0) {
    let evo = F.cldB.w;
    // The footprint drifts with height, or its edge is drawn up the cloud as a curtain.
    let f0 = nz(vec3<f32>(q.x * 1.5, q.y * 0.7 + 0.13 + evo * 2.0, q.z * 1.5));
    let foot = f0.r * 0.55 + f0.a * 0.45;
    let th = mix(0.96, 0.22, sat(w.r * 1.05));
    let b0 = (foot - th) / 0.30;
    // Steep at the rim and level in the middle: a dome. Outside the footprint it runs on
    // below zero, so a billow can lean out over the edge.
    let body = select(b0 * 3.2, sqrt(max(b0, 0.0)), b0 > 0.0);
    let lift = h1 * h1 * 0.86 + h1 * 0.10;
    // The base takes little of the billow, so it stays level.
    let f = body - lift - 0.10 + puff * mix(0.22, 1.45, smoothstep(0.02, 0.40, h1));
    d = sat(f * 5.5) * smoothstep(0.0, 0.045, h1);
    // Liquid water grows with height above the base.
    k = mix(0.62, 1.0, sat(h1 * 1.6));
  }
  // Storm mass: cover × rain. Thickens Cb cores and keeps anvil ice denser for volume light.
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  // Cumulonimbus towers: a column that tapers as it climbs, billows pushing the sides.
  if (w.g > 0.14 && hT > 0.0 && hT < 1.0) {
    // A slow billow for the bulk of each turret, the shared ones for its heads, and a crown
    // that rounds over under the tropopause.
    let bulk = nz(q * 0.5 + vec3<f32>(0.61, 0.23, 0.37)).r - 0.5;
    let m = w.g + puff * 0.44 + bulk * 0.30 - 0.55 * pow(hT, 7.0);
    let taper = mix(0.26, 0.18, stormK) + mix(0.4, 0.32, stormK) * pow(hT, 0.75);
    let f = sat((m - taper) * mix(4.4, 5.2, stormK)) * smoothstep(0.0, 0.04, hT) * smoothstep(1.0, 0.94, hT);
    if (f > d) { d = f; k = mix(1.1, 1.5, stormK); cut = mix(1.0, 0.7, stormK); }
  }
  // Anvil: thin ice shelf under the tropopause. Storms build a real shelf; fair weather a sheet.
  if (w.b > 0.02 && hT > 0.62 && hT < 1.0) {
    let n0 = nz(q);
    let f = cloudRemap(n0.r * 0.55 + n0.a * 0.45, w.b * mix(0.95, 1.15, stormK) + 0.22, mix(2.1, 2.55, stormK))
      * smoothstep(mix(0.68, 0.62, stormK), 0.8, hT) * smoothstep(1.0, 0.92, hT);
    if (f > d) { d = f; k = mix(0.16, mix(0.34, 0.6, stormK), sat(F.mood.y * F.wx.x)); cut = mix(0.5, 0.3, stormK); }
  }
  // Altocumulus: a broken band well above the trade cumulus, not a second deck.
  let yA = (p.y - 2.7) / 1.45;
  if (yA > 0.0 && yA < 1.0 && hT > 0.0 && hT < 1.0 && w.a > 0.12) {
    let nA = nz(vec3<f32>((p.x + F.cldC.x) / 22.0, p.y / 2.2 + 0.2 + F.cldB.w, (p.z + F.cldC.y) / 22.0));
    let covA = sat(w.r * 0.5 + F.cldB.x * 0.4) * sat(6.0 * yA * (1.0 - yA));
    let fA = cloudRemap(nA.r * 0.7 + nA.a * 0.3 + puff * 0.22, covA * 0.95 + 0.12, 2.4);
    if (fA > d) { d = fA; k = 0.22; cut = 0.6; }
  }
  // Stratocumulus deck: broad shallow cells with soft breaks and vertical heave between them.
  let hD = (p.y - F.cldB.z) / max(F.cldE.z, 0.05);
  if (w.a > 0.02 && hD > 0.0 && hD < 1.0) {
    let n = nz(vec3<f32>((p.x + F.cldC.z) / 14.4, p.y / 3.2 + 0.37 + F.cldB.w * 0.5, (p.z + F.cldC.w) / 14.4));
    // The underside hangs lower under the thick cells and is drawn up between them.
    let hang = sat(hD - (0.62 - puff - n.a * 0.4) * 0.34 * (1.0 - hD));
    let heave = sat(5.0 * hang * (1.0 - hang)) * (0.78 + 0.28 * n.a);
    let cov = w.a * (0.48 + 0.52 * heave);
    let f = cloudRemap(n.r * 0.62 + n.g * 0.38 + puff * 0.55, cov * 1.08 + 0.12, 3.6);
    if (f > d) { d = f; k = 0.5; cut = 0.7; }
  }
  if (d <= 0.0) { return 0.0; }
  // Only the skin is carved. Low on the cloud the cut leaves wisps, higher up it leaves
  // small turrets, which is the same noise read from its other side.
  if (fine > 0.0 && d < 0.999) {
    let n = nz(q * 8.0 + vec3<f32>(0.13, 0.41 - F.cldE.w * 0.6, 0.77));
    let t = n.g * 0.6 + n.b * 0.4;
    let bite = mix(t, 1.0 - t, smoothstep(0.10, 0.42, max(h1, hT)));
    d = sat(d - bite * cut * fine * 1.7 * (1.0 - d));
  }
  return k * d * mix(1.0, 1.12, stormK);
}
fn cloudDen(p: vec3<f32>) -> f32 {
  let w = wxAt(p.xz);
  if (!cloudMay(w, p.y)) { return 0.0; }
  return cloudDenW(p, w, 0.0);
}
// How much cloud a short chain finds between this sample and the sun.
// The old chain took growing steps of a fixed length, about 0.69 km at four taps,
// and walked out of a low sun's slant. A base then kept a fraction of the column
// the shadow map integrates; the top, where the cloud ends at once, was already right.
// The same tap count now always reaches the crest of the cloud in this column, along the
// light. The stretches grow as the square of the way there: cloud is opaque within some 40 m,
// so the first of them decides whether a face is lit. lightJit moves the taps from pixel to
// pixel, or a shallow chain draws its own steps on the cloud as contour lines.
// The march stops at 3.2 km so a sun on the horizon does not run off the weather map.
// Left alone it sits just past the middle, which is where a widening stretch balances.
var<private> lightJit: f32 = 0.52;
// How much of the carving the first tap sees. With none, small turrets have no shaded side.
var<private> lightFine: f32 = 0.0;
fn lightColumn(p: vec3<f32>, ld: vec3<f32>, taps: i32) -> f32 {
  let rise = max(ld.y, 0.1);
  let room = clamp((cloudCrest(wxAt(p.xz), p.y) - p.y) / rise, 0.08, 3.2);
  let n = clamp(taps, 2, 6);
  var sum = 0.0;
  var s0 = 0.0;
  for (var k = 1; k <= 6; k++) {
    if (k > n) { break; }
    let f = f32(k) / f32(n);
    let s1 = room * f * f;
    let q = p + ld * mix(s0, s1, lightJit);
    let w = wxAt(q.xz);
    if (cloudMay(w, q.y)) { sum += cloudDenW(q, w, select(0.0, lightFine, k == 1)) * (s1 - s0); }
    s0 = s1;
  }
  return sum;
}
// Ice fibres at the cirrus sheet. The panorama draws that sheet on its own;
// this is the same band once a ray is up there, so it stays out of the bake march.
fn cirrusDen(p: vec3<f32>) -> f32 {
  let yC = p.y - (C_HIGH - 0.2);
  if (F.cldB.x <= 0.02 || yC <= 0.0 || yC >= 0.7) { return 0.0; }
  let al = dot(p.xz, vec2<f32>(0.7071)) + F.cldC.x;
  let ac = dot(p.xz, vec2<f32>(-0.7071, 0.7071)) + F.cldC.y;
  let evo = F.cldB.w;
  let field = nz(vec3<f32>(al / 288.0, ac / 144.0, 0.21 + evo * 0.4)).a;
  let bend = ac + (nz(vec3<f32>(al / 144.0 + 0.3, ac / 144.0 + 0.7, 0.63 + evo)).a - 0.5) * 22.0;
  let tuft = nz(vec3<f32>(al / 72.0, bend / 18.0, 0.4 + yC + evo * 0.6));
  let covC = sat((field - 0.76 + F.cldB.x * 0.85) * 2.2);
  let fC = sat((tuft.a * 0.65 + tuft.r * 0.35 - 0.4) * 2.5) * covC * sat(10.0 * yC * (0.7 - yC));
  return fC * 0.28;
}

// ---- Cloud shadow. For each place on the sea, how much sunlight the clouds let through
// and the height of whatever is taking it. The ground, the water, the air and the animals all
// read this, so a shadow on the sand belongs to a cloud that is there in the sky.
fn shadeDir() -> vec3<f32> {
  // After the sun has set, cloud shadows fall along the moon, kept a little above the sea.
  if (F.sunTrue.y < -0.02 && F.moon.y > 0.04) {
    return normalize(vec3<f32>(F.moon.x, max(F.moon.y, 0.08), F.moon.z));
  }
  return normalize(vec3<f32>(F.sunTrue.x, max(F.sunTrue.y, 0.08), F.sunTrue.z));
}
@fragment fn fsCloudShadow(in: SkyV) -> @location(0) vec4<f32> {
  let g = mapPlace(in.ndc, CS_K);
  let foot = max(length(dpdx(g)), length(dpdy(g)));
  let sd = shadeDir();
  let base = F.cldA.z;
  let top = max(F.cldA.w, base + 0.05);
  // Stratified height samples with empty-space skip so ocean shadows match visible towers
  // without a full-res march. Density uses the same world-space field as the sky bake. The
  // cumulus layer is thin beside the towers, so it takes the short steps.
  var tau = 0.0;
  var hs = 0.0;
  var h = base + 0.03;
  let cumTop = base + F.skyS.w * 1.7;
  for (var i = 0; i < 32; i++) {
    if (h >= top) { break; }
    let w = wxAt(g + sd.xz * (h / sd.y));
    var dh = select((top - base) * 0.085, F.skyS.w * 0.11, h < cumTop);
    if (!cloudMay(w, h)) {
      h += dh * 1.6;
      continue;
    }
    let p = vec3<f32>(g.x + sd.x * h / sd.y, h, g.y + sd.z * h / sd.y);
    let dens = cloudDen(p);
    if (dens > 0.02 && h >= cumTop) { dh *= mix(1.0, 0.5, sat(dens * 1.6)); }
    let dt = C_SIG * dens * dh / sd.y;
    tau += dt;
    hs += dt * h;
    h += dh;
  }
  // Far out one texel of this map is wider than a cloud, and what it holds is the share of
  // the sea in shadow, not which part.
  let w = wxAt(g + sd.xz * (base + 0.5) / sd.y);
  let mean = 1.0 - 0.88 * sat(w.r * 1.2 + w.a + w.g * 2.0);
  let far = smoothstep(0.22, 0.82, foot);
  // Sunlight a cloud does not absorb leaks out underneath it. A two-stream slab passes about
  // 1 / (1 + 0.11 tau), and a heap loses half of that through its sides, so ground in shadow
  // is dim and soft but never cut off from the sun.
  let direct = exp(-tau);
  // Under a closed or raining deck that light is the sky's own, which skyIrr already holds.
  // Added to the sun as well, it lit the rain and the sea as on a fair day.
  let leak = 0.5 * (1.0 - smoothstep(0.35, 0.8, max(sat(F.mood.y), sat(F.wx.x))));
  let through = direct + (1.0 - direct) * leak / (1.0 + 0.11 * tau);
  return vec4<f32>(mix(through, mean, far), select(top, hs / max(tau, 1e-5), tau > 1e-4), 0.0, 1.0);
}
// Sunlight left at a place g and height alt. Above whatever casts the shadow there is none.
fn cloudLight(t: texture_2d<f32>, s: sampler, g: vec2<f32>, alt: f32) -> f32 {
  let sd = shadeDir();
  let f = g - sd.xz * (alt / sd.y);
  let v = textureSampleLevel(t, s, f / (length(f) + CS_K) * 0.5 + 0.5, 0.0);
  return mix(v.r, 1.0, smoothstep(-0.25, 0.05, alt - v.g));
}
fn cloudShade(xz: vec2<f32>, y: f32) -> f32 {
  let dayK = smoothstep(-0.02, 0.08, F.sunTrue.y);
  let moonK = (1.0 - dayK) * smoothstep(0.02, 0.22, F.moon.y) * smoothstep(0.0, 0.04, F.astroB.w);
  let k = max(dayK, moonK);
  if (k < 0.01) { return 1.0; }
  let lit = cloudLight(cshMap, skySamp, xz * 0.001, max(y, 0.0) * 0.001);
  let rest = mix(0.42, 0.05, dayK);
  return mix(1.0, rest + (1.0 - rest) * lit, k);
}
// How a sample throws the sun, as a share of what a matt white wall facing it would send.
// tau is the optical depth of cloud between the sample and the sun. The first term is light
// scattered once: a tight forward lobe, which is the silver lining, over a weak back lobe.
// The rest stands for light scattered many times. Each further order forgets more of its
// direction and gets deeper into the cloud, so a thick cloud is white on the sunlit side,
// grey underneath, and never black (Wrenninge's octaves; a thick bank returns about 0.75).
fn cloudEnergy(mu: f32, tau: f32, d: f32, stormK: f32) -> f32 {
  let once = mix(hg(mu, -0.25), hg(mu, 0.82), 0.62) * exp(-tau);
  let few = mix(hg(mu, -0.30), hg(mu, 0.48), 0.5) * exp(-tau * 0.36);
  let many = mix(1.0, hg(mu, 0.18), 0.5) * exp(-tau * 0.12);
  let deep = exp(-tau * mix(0.024, 0.036, stormK));
  // Light needs cloud round it to be scattered back. A thin skin and a crease between two
  // heads have less of it, and read a little darker than the full face beside them.
  let round = 1.0 - 0.60 * exp(-(d * 3.2 + tau * 0.5));
  return once * 0.20 + (few * 0.50 + many * 0.40 + deep * 0.21) * round;
}
// Light a sample of cloud sends to the eye, before the air in front of it. sunC is the
// sunlight (or moonlight) that reaches this height. The sky lights a cloud from above and
// the sea lights it from below; both lose their way inside, most in the middle of the base.
fn cloudGlow(p: vec3<f32>, w: vec4<f32>, ld: vec3<f32>, mu: f32, tau: f32, d: f32, stormK: f32, sunC: vec3<f32>) -> vec3<f32> {
  let hRel = sat((p.y - F.cldA.z) / max(cloudCrest(w, p.y) - F.cldA.z, 0.05));
  let open = mix(0.20, 0.66, hRel * hRel) * mix(1.0, 0.70, sat(d));
  // Light off the sea is dim and has lost its red. It only reaches the underside.
  let sea = (sunC * max(ld.y, 0.0) * vec3<f32>(0.045, 0.062, 0.070) + F.amb.rgb * 0.16) * (1.0 - hRel);
  let skyC = mix(F.amb.rgb, vec3<f32>(dot(F.amb.rgb, vec3<f32>(0.3, 0.5, 0.2))), 0.35)
    + vec3<f32>(0.0040, 0.0058, 0.0100) * F.sunTrue.w;
  return sunC * cloudEnergy(mu, tau, d, stormK) + skyC * open + sea;
}
// Where a view ray is while the low cloud is marched: distances in km over a round earth.
struct CloudRay { org: vec2<f32>, h0: f32, Rc: f32, b: f32, tA: f32, tB: f32 }
fn cloudRay(rd: vec3<f32>, farKm: f32) -> CloudRay {
  var r: CloudRay;
  r.org = F.camPos.xz * 0.001;
  r.h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  r.Rc = RE + r.h0;
  r.b = r.Rc * rd.y;
  let base = F.cldA.z;
  let top = max(F.cldA.w, base + 0.05);
  r.tA = 0.0;
  r.tB = 0.0;
  if (r.h0 < base) {
    if (rd.y > -0.02) {
      r.tA = shellAhead(r.b, r.Rc, base - r.h0);
      r.tB = shellAhead(r.b, r.Rc, top - r.h0);
    }
  } else if (r.h0 <= top) {
    let dn = shellAhead(r.b, r.Rc, base - r.h0);
    let up = shellAhead(r.b, r.Rc, top - r.h0);
    r.tB = select(up, dn, rd.y < 0.0 && dn >= 0.0);
  } else if (rd.y < 0.0) {
    // The near crossing of each shell, from above.
    let ct = (top - r.h0) * (2.0 * r.Rc + top - r.h0);
    let cb = (base - r.h0) * (2.0 * r.Rc + base - r.h0);
    let dt = r.b * r.b + ct;
    let db = r.b * r.b + cb;
    if (dt > 0.0) {
      r.tA = -r.b - sqrt(dt);
      r.tB = select(-r.b + sqrt(dt), -r.b - sqrt(max(db, 0.0)), db > 0.0);
    }
  }
  r.tB = min(r.tB, min(farKm, C_FAR));
  return r;
}
fn cloudAt(r: CloudRay, rd: vec3<f32>, t: f32) -> vec3<f32> {
  return vec3<f32>(r.org.x + rd.x * t, r.h0 + riseAt(r.b, r.Rc, t), r.org.y + rd.z * t);
}

// c is the air, the high cloud and the light of both. k is the low cloud on its own, its light
// already multiplied by its cover, with what still shows through it in a. They are kept apart
// because the eye's own low cloud is marched every frame, and only mirrors and the light of
// the whole sky read this copy.
struct SkyBake { @location(0) c: vec4<f32>, @location(1) k: vec4<f32> }
@fragment fn fsSkyBake(in: SkyV) -> SkyBake {
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let az = (uv.x - 0.5) * 6.2831853;
  let el = uv.y * uv.y * (1.5708 + SKY_E0) - SKY_E0;
  let rd = vec3<f32>(cos(el) * cos(az), sin(el), cos(el) * sin(az));
  // Real eye height, up through the cloud deck and past the cirrus. The old 400 m
  // cap kept every bake under the cloud base, so the march could assume that.
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let A = atmosphere(rd, h0);
  // Single scattering goes dark soon after the sun sets. The real sky does not: light that has
  // been scattered more than once keeps the whole dome a deep blue through twilight.
  // After dark what is left is airglow and whatever the moon puts into the air.
  let dusk = smoothstep(0.06, -0.08, F.sunTrue.y);
  let air = A.c + F.amb.rgb * vec3<f32>(0.5, 0.72, 1.1) * dusk * (0.5 + 0.5 * sat(rd.y))
    + vec3<f32>(0.0035, 0.0055, 0.011) * F.sunTrue.w * (0.35 + 0.65 * sat(F.astroB.w * 18.0)) * (1.0 + 0.8 * pow(1.0 - sat(rd.y), 4.0));
  var o: SkyBake;
  o.c = vec4<f32>(air, 1.0);
  o.k = vec4<f32>(0.0, 0.0, 0.0, 1.0);
  // The rows under the horizon hold the air alone: they are the colour of the haze.
  if (rd.y <= 0.0) { return o; }
  let sy = F.sunTrue.y;
  // The sun lights the clouds until it is well under the horizon, the high ones last. Then the moon does.
  let byMoon = sy < -0.16;
  let ld = select(F.sunTrue.xyz, F.moon.xyz, byMoon);
  // F.mood.y = cloud cover, F.wx.x = rain. A storm is a dark cumulonimbus: charcoal
  // belly, a brighter anvil, billows still visible. Not a black cutout in the sky.
  let stormK = sat(F.mood.y) * (0.45 + 0.55 * sat(F.wx.x));
  let stormDim = mix(1.0, 0.7, stormK) * mix(1.0, 0.9, sat(F.wx.x));
  let lightC = select(F.disc.rgb * stormDim * mix(vec3<f32>(1.0), vec3<f32>(0.78, 0.84, 0.98), stormK), vec3<f32>(0.62, 0.72, 0.9) * F.astroB.w * 1.7, byMoon);
  let mu = dot(rd, ld);
  let Rc = RE + h0;
  let b = Rc * rd.y;
  let base = F.cldA.z;
  let org = F.camPos.xz * 0.001;
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  // tShaft is how far the upward air is still in cloud shadow, for the shafts below.
  var tShaft = 0.0;
  if (h0 < base - 0.01) { tShaft = shellT(b, Rc, base - h0); }
  let span = 1.0 / (1.0 - A.t + 1e-4);
  // The low cloud, coarsely: no carving, and long steps. Strides are longer in clear air.
  let ray = cloudRay(rd, C_FAR);
  let nBake = i32(18.0 + 6.0 * cq);
  let least = (ray.tB - ray.tA) / (f32(nBake) * 0.62);
  // Mirrors read this bake texel by texel, so the start of the march wanders slowly across
  // the panorama. A per-texel start showed up on the sea as grain.
  let grain = 0.5 + 0.35 * sin(uv.x * 6.2831853 * 23.0 + uv.y * 41.0) * sin(uv.y * 29.0 - uv.x * 6.2831853 * 17.0);
  var kC = vec3<f32>(0.0);
  var kT = 1.0;
  var t = ray.tA + grain * max((0.09 + 0.022 * ray.tA) * 1.3, least);
  for (var i = 0; i < 36; i++) {
    if (i >= nBake || t >= ray.tB || kT < 0.02) { break; }
    let p = cloudAt(ray, rd, t);
    let w = wxAt(p.xz);
    let ds = 0.09 + 0.022 * t;
    if (!cloudMay(w, p.y)) { t += max(ds * 1.8, least); continue; }
    let d = cloudDenW(p, w, 0.0);
    if (d <= 0.01) { t += max(ds * 1.3, least); continue; }
    let tau = lightColumn(p, ld, i32(2.0 + cq)) * C_SIG * mix(1.0, 1.55, stormK);
    let sunC = lightC * select(sunTLut(p.y, sy), vec3<f32>(1.0), byMoon);
    let L = cloudGlow(p, w, ld, mu, tau, d, stormK, sunC);
    let al = 1.0 - exp(-d * C_SIG * ds);
    let keep = pathKeep(t, h0, p.y);
    kC += kT * al * (L * keep + air * sat3((1.0 - keep) * span));
    kT *= 1.0 - al;
    t += ds;
  }
  o.k = vec4<f32>(kC, kT);
  // Cirrus: a sheet of ice far above, combed into streaks along the upper wind.
  var back = air;
  var open = 1.0;
  if (F.cldB.x > 0.01 && h0 < C_HIGH - 0.7) {
    let tc = shellAhead(b, Rc, C_HIGH - h0);
    if (tc > 0.0) {
    let pc = org + rd.xz * tc;
    let al = dot(pc, vec2<f32>(0.7071)) + F.cldC.x;
    let ac = dot(pc, vec2<f32>(-0.7071, 0.7071)) + F.cldC.y;
    // Where the high cloud is at all, in fields a hundred kilometres across; within a field,
    // tufts; within a tuft, fibres drawn out along the wind and bent by slow eddies.
    let field = nz(vec3<f32>(al / 288.0, ac / 144.0, 0.21)).a;
    let bend = ac + (nz(vec3<f32>(al / 144.0 + 0.3, ac / 144.0 + 0.7, 0.63)).a - 0.5) * 22.0;
    let tuft = nz(vec3<f32>(al / 72.0, bend / 24.0, 0.4));
    let fb = mix(0.5, nz(vec3<f32>(al / 36.0, bend / 2.4, 0.8)).g, 1.0 - smoothstep(30.0, 110.0, tc));
    let cov = sat((field - 0.76 + F.cldB.x * 0.85) * 2.2);
    let dc = sat((tuft.a * 0.6 + tuft.r * 0.4 - 0.4) * 2.4) * (0.25 + 0.75 * fb * fb) * cov;
    let aC = 1.0 - exp(-0.42 * dc / max((b + tc) / (Rc + C_HIGH - h0), 0.15));
    let Lc = lightC * select(sunTLut(C_HIGH, sy), vec3<f32>(1.0), byMoon) * (0.22 + 0.26 * hg(mu, 0.6)) + F.amb.rgb * 0.28;
    let keep = pathKeep(tc, h0, C_HIGH);
    back = air * (1.0 - aC * (1.0 - sat3((1.0 - keep) * span))) + aC * Lc * keep;
    open = 1.0 - aC;
    }
  }
  var col = back;
  // Shafts. Under the clouds the air is lit only where the sun finds a gap, so the light
  // the air sends to the eye is taken away along each stretch of the ray that lies in shadow.
  let shaftK = smoothstep(-0.02, 0.06, sy);
  let tS = min(tShaft, 60.0);
  if (shaftK > 0.0 && tS > 0.4) {
    let grow = pow(tS / 0.3, 1.0 / 20.0);
    var ta = 0.3;
    var ka = pathKeep(ta, h0, h0 + riseAt(b, Rc, ta));
    var dark = vec3<f32>(0.0);
    for (var k = 0; k < 20; k++) {
      let tb = ta * grow;
      let hb = h0 + riseAt(b, Rc, tb);
      let kb = pathKeep(tb, h0, hb);
      let tm = (ta + tb) * 0.5;
      let lit = cloudLight(cshBake, nSamp, org + rd.xz * tm, h0 + riseAt(b, Rc, tm));
      dark += (ka - kb) * (1.0 - lit);
      ta = tb;
      ka = kb;
    }
    col -= A.c * sat3(dark * span) * 0.85 * shaftK;
  }
  o.c = vec4<f32>(col, open);
  return o;
}
// The sky's light gathered coarsely, for lighting things by it. Lives in a small mip of the panorama.
@fragment fn fsSkyDim(in: SkyV) -> @location(0) vec4<f32> {
  let uv = vec2<f32>(in.ndc.x * 0.5 + 0.5, 0.5 - in.ndc.y * 0.5);
  let px = 16.0 / F.skyD.xy;
  var acc = vec4<f32>(0.0);
  var ws = 0.0;
  for (var j = 0; j < 6; j++) {
    for (var i = 0; i < 6; i++) {
      let f = (vec2<f32>(f32(i), f32(j)) + 0.5) / 3.0 - 1.0;
      let w = (1.0 - abs(f.x)) * (1.0 - abs(f.y));
      let u = uv + f * 3.0 * px;
      let at = vec2<f32>(u.x, clamp(u.y, 0.5 / F.skyD.y, 1.0 - 0.5 / F.skyD.y));
      let c = skyBlend(skyBase, nSamp, at);
      let k = skyBlendK(skyBase, nSamp, at);
      acc += vec4<f32>(c.rgb * k.a + k.rgb, c.a * k.a) * w;
      ws += w;
    }
  }
  return acc / ws;
}
// ---- Irradiance. The light the whole sky and the ground under it shed on a surface, for
// each way the surface can face: the sky gathered over the hemisphere and weighted by the
// cosine, which is what a matt surface answers to. Kept in a 34 by 16 corner of the
// panorama's mip 3: across is the facing's azimuth with a column of overlap at each end,
// up is its height from straight down to straight up. In the units of sunCol.
@fragment fn fsSkyIrr(in: SkyV) -> @location(0) vec4<f32> {
  let az = (in.clip.x - 1.0) / 32.0 * 6.2831853 - PI;
  let ny = clamp((in.clip.y - 0.5) / 7.5 - 1.0, -1.0, 1.0);
  let nh = sqrt(max(1.0 - ny * ny, 0.0));
  let n = vec3<f32>(nh * cos(az), ny, nh * sin(az));
  let e = 8.0 / F.skyD.y;
  var acc = vec3<f32>(0.0);
  var up = vec3<f32>(0.0);
  // 24 by 6 directions, each standing for the same share of the dome.
  for (var j = 0; j < 6; j++) {
    let sy = (f32(j) + 0.5) / 6.0;
    let ch = sqrt(1.0 - sy * sy);
    for (var i = 0; i < 24; i++) {
      let a = (f32(i) + 0.5 * f32(j & 1)) / 24.0 * 6.2831853;
      let d = vec3<f32>(ch * cos(a), sy, ch * sin(a));
      let uv = skyUV(d);
      let at = vec2<f32>(uv.x, clamp(uv.y, e, 1.0 - e));
      // fsSkyDim has already folded the low cloud into this mip. Only layer 0 of it is drawn.
      let L = textureSampleLevel(skyBase, nSamp, at, 0, 0.0).rgb;
      acc += L * max(dot(n, d), 0.0);
      up += L * sy;
    }
  }
  // Each direction is 2 pi / 144 of solid angle, and a matt surface divides by pi.
  let k = 2.0 / 144.0;
  // Under the horizon is the ground and the sea, lit by the sun and by that same sky.
  let gl = vec3<f32>(0.2, 0.2, 0.17) * (up * k + F.sunCol / max(F.lit.y, 1e-3) * max(F.sunDir.y, 0.0) * (1.0 - 0.7 * sat(F.mood.y)));
  return vec4<f32>(acc * k + gl * (1.0 - ny) * 0.5, 1.0);
}
// Lightning is light from inside the cloud. A bake takes many frames and a flash does
// not, so the panorama never holds it. Low cloud is always owned by fsCloudVol, which
// adds boltAt on each density sample (Beer + multi-scatter through the volume). fsBoltVol
// remains a soft additive halo for sky pixels the volume left open.
const BOLT_C = vec3<f32>(0.76, 0.84, 1.0);
// How much of the flash reaches a point in metres. A ground stroke lights its column;
// a stroke that stays in the cloud is a point. Soft, wide falloff for rain/air glow.
fn boltNear(p: vec3<f32>) -> f32 {
  if (F.bolt.w <= 0.0) { return 0.0; }
  let r = select(length(p - F.bolt.xyz), length(p.xz - F.bolt.xz), F.boltB.y > 0.5);
  return F.bolt.w * exp(-r * r / 5.5e6);
}
// What the flash throws on a surface. gain is higher for leaves, which are then
// multiplied by a dark albedo, than for water, which is added as a finished colour.
fn boltOnSurf(world: vec3<f32>, n: vec3<f32>, gain: f32) -> vec3<f32> {
  if (F.bolt.w <= 0.0) { return vec3<f32>(0.0); }
  var src = F.bolt.xyz;
  if (F.boltB.y > 0.5) { src.y = world.y; }
  let d = src - world;
  let r = length(d);
  let ndl = sat(dot(n, d / max(r, 1.0)) * 0.55 + 0.45);
  let fall = 1.0 / (1.0 + r * r / 9.0e6);
  return BOLT_C * (F.bolt.w * fall * ndl * gain);
}
// Channel source in kilometres. Ground strokes light the whole vertical column in the deck.
fn boltSrcKm(p: vec3<f32>) -> vec3<f32> {
  let bp = F.bolt.xyz * 0.001;
  if (F.boltB.y > 0.5) {
    return vec3<f32>(bp.x, clamp(p.y, min(bp.y, F.cldA.z), max(bp.y, F.cldA.w)), bp.z);
  }
  return bp;
}
// Radiance one cloud sample (kilometres, density d) sends from the flash.
// Direct Beer term + isotropic multi-scatter so the facing belly glows, not a flat sheet.
// fsCloudVol adds this per step; fsBoltVol integrates the same field with boltMarch.
fn boltAt(p: vec3<f32>, d: f32) -> vec3<f32> {
  if (F.bolt.w <= 0.0) { return vec3<f32>(0.0); }
  let dens = max(d, 0.0);
  let src = boltSrcKm(p);
  let off = p - src;
  let r = length(off);
  if (r > 8.5 && dens < 0.02) { return vec3<f32>(0.0); }
  let dir = off / max(r, 1e-3);
  // Two taps between channel and sample — intervening cloud extinguishes the stroke.
  let mid1 = cloudDen(p - dir * min(r * 0.33, 0.9));
  let mid2 = cloudDen(p - dir * min(r * 0.66, 1.6));
  let tau = r * (0.42 * dens + 0.32 * mid1 + 0.22 * mid2);
  let beer = exp(-tau * 0.62);
  // Single scatter along the stroke: bright near the channel in dense cloud.
  let direct = dens * beer * exp(-r * 0.1) * 2.15;
  // Multi-scatter fill: powder + soft range so whole towers bloom white-blue.
  let powder = 1.0 - exp(-dens * 2.8);
  let multi = powder * beer * exp(-r * 0.048) * (0.4 + 0.7 * dens) * 2.85;
  // Thin-air halo so the flash softens the near cloud edge instead of a hard cut.
  let halo = exp(-r * r / 9.5) * (0.035 + 0.16 * dens);
  return BOLT_C * (F.bolt.w * (direct + multi + halo));
}
// Kilometres by which the view ray misses the channel. A large value is "not this pixel".
fn boltMiss(rd: vec3<f32>) -> f32 {
  if (rd.y <= 0.02) { return 1e3; }
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let org = F.camPos.xz * 0.001;
  let horiz = rd.xz;
  let hl2 = max(dot(horiz, horiz), 1e-6);
  let tc = dot(F.bolt.xz * 0.001 - org, horiz) / hl2;
  if (tc <= 0.0) { return 1e3; }
  return length(org + horiz * tc - F.bolt.xz * 0.001);
}
// Soft additive halo along one view ray for sky left open by the volume pass.
// Steps follow cloud quality; window is wider so scatter fills neighbouring towers.
fn boltMarch(rd: vec3<f32>) -> vec3<f32> {
  if (F.bolt.w <= 0.0 || boltMiss(rd) > 4.8) { return vec3<f32>(0.0); }
  let h0 = clamp(F.camPos.y, 2.0, 16500.0) * 0.001;
  let org = F.camPos.xz * 0.001;
  let bp = F.bolt.xyz * 0.001;
  let Rc = RE + h0;
  let b = Rc * rd.y;
  let base = F.cldA.z;
  let topH = F.cldA.w;
  let tA = shellT(b, Rc, max(base - h0, 0.0));
  let tB = min(shellT(b, Rc, topH - h0), 90.0);
  if (tB <= tA + 0.02) { return vec3<f32>(0.0); }
  let horiz = rd.xz;
  let hl2 = max(dot(horiz, horiz), 1e-6);
  let tc = clamp(dot(bp.xz - org, horiz) / hl2, tA, tB);
  let cq = clamp(F.cloudOct, 1.0, 3.0);
  let n = i32(10.0 + 6.0 * cq);
  let t0 = max(tA, tc - 3.8);
  let t1 = min(tB, tc + 3.8);
  if (t1 <= t0) { return vec3<f32>(0.0); }
  var acc = vec3<f32>(0.0);
  var Tr = 1.0;
  let dt = (t1 - t0) / f32(n);
  for (var i = 0; i < 28; i++) {
    if (i >= n || Tr < 0.03) { break; }
    let t = t0 + (f32(i) + 0.5) * dt;
    let p = vec3<f32>(org.x + rd.x * t, h0 + riseAt(b, Rc, t), org.y + rd.z * t);
    let w = wxAt(p.xz);
    if (!cloudMay(w, p.y)) { continue; }
    let dens = cloudDenW(p, w, 0.7);
    if (dens <= 0.001) { continue; }
    let al = 1.0 - exp(-dens * C_SIG * dt * 0.85);
    // Halo only — fsCloudVol already carries the dense-core boltAt. Keep this soft.
    let src = boltSrcKm(p);
    let rr = length(p - src);
    let soft = boltAt(p, dens) * mix(0.22, 0.55, sat(1.0 - dens * 1.6)) * exp(-rr * 0.08);
    acc += Tr * al * soft * pathKeep(t, h0, p.y);
    Tr *= 1.0 - al;
  }
  return acc;
}
fn skyIrr(n: vec3<f32>) -> vec3<f32> {
  let u = atan2(n.z, n.x) / 6.2831853 + 0.5;
  let px = vec2<f32>(1.0 + u * 32.0, 0.5 + (clamp(n.y, -1.0, 1.0) + 1.0) * 7.5);
  return textureSampleLevel(skyMap, skySamp, px / floor(F.skyD.xy / 8.0), 0, 3.0).rgb * max(F.lit.y, 0.0);
}
fn skyDimRaw(rd: vec3<f32>) -> vec3<f32> {
  let uv = skyUV(rd);
  let e = 8.0 / F.skyD.y;
  return textureSampleLevel(skyMap, skySamp, vec2<f32>(uv.x, clamp(uv.y, e, 1.0 - e)), 0, 4.0).rgb;
}
fn skyDim(rd: vec3<f32>) -> vec3<f32> {
  return skyDimRaw(rd) * max(F.lit.y, 0.0);
}

// Saint Lucia. Kept in step with ASTRO_LAT in astro.js.
const ASTRO_LAT: f32 = 0.24276483;
// A view direction back to the celestial sphere. The same sum as astroDirToRaDec.
fn astroRaDec(rd: vec3<f32>) -> vec2<f32> {
  let east = rd.x * F.astroC.x + rd.z * F.astroC.y;
  let north = rd.x * F.astroC.z + rd.z * F.astroC.w;
  let alt = asin(clamp(rd.y, -1.0, 1.0));
  let az = atan2(east, north);
  let lat = ASTRO_LAT;
  let sinDec = sin(alt) * sin(lat) + cos(alt) * cos(lat) * cos(az);
  let dec = asin(clamp(sinDec, -1.0, 1.0));
  let cosDec = max(cos(dec), 1e-4);
  let sinH = -sin(az) * cos(alt) / cosDec;
  let cosH = (sin(alt) - sin(dec) * sin(lat)) / (cosDec * cos(lat));
  let H = atan2(sinH, cosH);
  return vec2<f32>(F.astro.x - H, dec);
}
const ASTRO_GN_RA: f32 = 3.36603292;
const ASTRO_GN_DEC: f32 = 0.47347879;
const ASTRO_GL0: f32 = 2.14556676;
const STAR_GW: i32 = 64;
const STAR_GH: i32 = 32;
fn wrapPi(a: f32) -> f32 {
  return a - floor(a * 0.15915494 + 0.5) * 6.2831853;
}
fn starBV(bv: f32) -> vec3<f32> {
  let t = clamp(bv, -0.35, 1.9);
  let r = select(1.0, 0.72 + (t + 0.35) * 0.45, t < 0.15);
  let g = select(clamp(0.98 - (t - 0.2) * 0.28, 0.45, 1.0), 0.86 + t * 0.25, t < 0.2);
  let b = select(clamp(1.0 - t * 0.48, 0.38, 1.0), 1.0, t < 0.0);
  let m = max(r, max(g, b));
  return vec3<f32>(r, g, b) / m;
}
fn milkyWay(eq: vec2<f32>) -> vec3<f32> {
  let sd = sin(eq.y); let cd = cos(eq.y);
  let cra = cos(eq.x - ASTRO_GN_RA); let sra = sin(eq.x - ASTRO_GN_RA);
  let sb = sd * sin(ASTRO_GN_DEC) + cd * cos(ASTRO_GN_DEC) * cra;
  let b = asin(clamp(sb, -1.0, 1.0));
  let gl = ASTRO_GL0 - atan2(cd * sra, sd * cos(ASTRO_GN_DEC) - cd * sin(ASTRO_GN_DEC) * cra);
  let dl = atan2(sin(gl), cos(gl));
  let band = exp(-0.5 * (b * b) / 0.010);
  let wide = exp(-0.5 * (b * b) / 0.078);
  let center = exp(-0.5 * (dl * dl) / 0.30);
  let dC = atan2(sin(gl - 1.40), cos(gl - 1.40));
  let cyg = exp(-0.5 * (dC * dC) / 0.12) * exp(-0.5 * (b * b) / 0.014);
  let rift = exp(-0.5 * ((b + 0.015) * (b + 0.015)) / 0.0020) * exp(-0.5 * ((dl - 0.35) * (dl - 0.35)) / 0.20);
  let clump = 0.82 + 0.18 * sin(gl * 6.0 + b * 11.0);
  let glow = (0.05 * wide + 0.13 * band * clump) * (0.38 + 1.15 * center) * (1.0 - 0.62 * rift) + 0.07 * cyg;
  return vec3<f32>(0.62, 0.70, 0.95) * glow;
}
fn faintStars(eq: vec2<f32>) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let sd = sin(eq.y); let cd = cos(eq.y);
  let cra = cos(eq.x - ASTRO_GN_RA);
  let sb = sd * sin(ASTRO_GN_DEC) + cd * cos(ASTRO_GN_DEC) * cra;
  let gate = exp(-0.5 * (sb * sb) / 0.045);
  for (var layer = 0; layer < 2; layer++) {
    let dens = select(220.0, 420.0, layer == 0);
    let cell = vec2<f32>(eq.x * dens * 0.15915494, (eq.y * 0.31830989 + 0.5) * dens * 0.5);
    let i = floor(cell);
    let f = fract(cell);
    let h = hash22(i + vec2<f32>(f32(layer) * 19.0, 7.3));
    let thresh = select(0.045, 0.072, layer == 0) * (0.55 + 0.9 * gate);
    if (h.x < thresh) {
      let sp = hash22(i + vec2<f32>(3.1, 5.7 + f32(layer)));
      let d = f - sp;
      let scale = 6.2831853 / dens;
      let d2 = dot(d * d, vec2<f32>(scale * scale * max(cd * cd, 0.04), (3.14159265 / dens) * (3.14159265 / dens)));
      let mag = select(7.35, 6.4, layer == 0) + h.y * 1.4;
      let amp = pow(10.0, -0.4 * mag) * 1.15;
      let soft = 0.00022 + 0.00012 * f32(layer);
      let tw = 0.82 + 0.18 * sin(F.time * (1.7 + h.x * 3.4) + h.y * 6.2831853);
      let w = exp(-d2 / (2.0 * soft * soft));
      let tint = mix(vec3<f32>(0.75, 0.82, 1.0), vec3<f32>(1.0, 0.92, 0.78), sp.x);
      col += tint * amp * w * tw;
    }
  }
  return col;
}
fn catalogStars(eq: vec2<f32>) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let u = fract(eq.x * 0.15915494);
  let v = clamp(eq.y * 0.31830989 + 0.5, 0.0, 0.9999);
  let cx = i32(u * f32(STAR_GW));
  let cy = i32(v * f32(STAR_GH));
  let cosDec = max(cos(eq.y), 0.04);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let x = (cx + i + STAR_GW) % STAR_GW;
      let y = clamp(cy + j, 0, STAR_GH - 1);
      let cellHdr = starCat[y * STAR_GW + x];
      let start = i32(cellHdr.x);
      let count = min(i32(cellHdr.y), 28);
      for (var k = 0; k < count; k++) {
        let s = starCat[start + k];
        let dra = wrapPi(s.x - eq.x) * cosDec;
        let ddec = s.y - eq.y;
        let d2 = dra * dra + ddec * ddec;
        let mag = s.z;
        let flux = pow(10.0, -0.4 * mag) * 0.62;
        let soft = 0.00028 + 0.00085 * sqrt(max(flux, 1e-5));
        let soft2 = soft * soft;
        if (d2 > soft2 * 18.0) { continue; }
        let core = exp(-d2 / (2.0 * soft2 * 0.55));
        let halo = exp(-d2 / (2.0 * soft2 * 3.2)) * 0.22;
        let seed = hash21(vec2<f32>(s.x * 17.0, s.y * 13.0));
        let tw = 0.78 + 0.22 * sin(F.time * (1.3 + seed * 4.5 + flux * 8.0) + seed * 6.2831853);
        col += starBV(s.w) * flux * (core + halo) * tw;
      }
    }
  }
  return col;
}
// The moon's own face. Phase is the angle between the real sun and the outward normal,
// so a crescent is a crescent and a full moon is not a flat disc scaled down.
fn moonDisc(rd: vec3<f32>) -> vec3<f32> {
  let m = normalize(F.moon.xyz);
  if (m.y < -0.02) { return vec3<f32>(0.0); }
  let cosA = dot(rd, m);
  if (cosA < 0.982) { return vec3<f32>(0.0); }
  let ang = acos(min(cosA, 1.0));
  // True radius is about a quarter of a degree. The 60 degree view would draw that as a
  // few pixels, too small to show a crescent, so the face is enlarged. The centre stays
  // on the true direction and the terminator is still the real sun.
  let rad = max(F.astro.z, 0.0042) * 5.5;
  let night = sat(F.sunTrue.w);
  let gain = (night * 1.25 + (1.0 - night) * 0.2) * smoothstep(-0.01, 0.05, m.y);
  // A tight glow. It uses a radius near the true one, so enlarging the face does not
  // paint a disc of haze around it.
  let glowR = max(F.astro.z, 0.0042) * 9.0;
  var col = vec3<f32>(0.72, 0.78, 0.95) * exp(-ang / glowR) * 0.04 * gain;
  if (ang < rad * 1.2) {
    let r = ang / rad;
    let limb = smoothstep(1.04, 0.82, r);
    var tng = cross(vec3<f32>(0.0, 1.0, 0.0), m);
    if (length(tng) < 0.05) { tng = cross(vec3<f32>(1.0, 0.0, 0.0), m); }
    tng = normalize(tng);
    let bng = normalize(cross(m, tng));
    let off = rd - m * cosA;
    let u = dot(off, tng) / rad;
    let v = dot(off, bng) / rad;
    let z = sqrt(max(1.0 - r * r, 0.0));
    // The near face points back at the eye. Full when the sun is behind us, dark when it is with the moon.
    let N = normalize(tng * u + bng * v - m * z);
    let ndl = dot(N, normalize(F.astroB.xyz));
    let lit = smoothstep(-0.03, 0.06, ndl);
    let maria = 0.62 + 0.38 * n2(vec2<f32>(u, v) * 3.2);
    let earth = (1.0 - lit) * 0.055;
    let face = vec3<f32>(0.95, 0.94, 0.88) * maria * (lit + earth);
    col += face * (0.45 + 0.55 * z) * limb * gain * 3.2;
  }
  return col;
}
fn nightSky(rd: vec3<f32>, cover: f32) -> vec3<f32> {
  var col = vec3<f32>(0.0);
  let night = sat(F.sunTrue.w);
  if (night > 0.02 && rd.y > 0.0) {
    let eq = astroRaDec(rd);
    let horizon = sat(rd.y * 5.0);
    let moonWash = sat(F.astroB.w * 14.0);
    // TideGlass Phase E: keep catalog points below bloom knee so lone-tap
    // ghost reject in bloomAdd is not fighting over-bright star cores.
    let field = milkyWay(eq) * (0.85 + 0.15 * (1.0 - moonWash))
      + catalogStars(eq) * 0.88
      + faintStars(eq) * (1.0 - 0.55 * moonWash) * 0.92;
    col += (field * 3.85 + field * field * 1.15) * night * horizon * cover;
  }
  // The iris opens for the dark ground. Divide it back out so the disc keeps its shape
  // instead of the whole face clipping to white. Same trick as the insects.
  col += moonDisc(rd) * cover / max(F.exposure, 0.15);
  return col;
}

// disc is 1 where the sun itself may show, 0 for the glow of the air alone.
fn skyLook(rd: vec3<f32>, disc: f32) -> vec3<f32> {
  let s = skyBlend(skyMap, skySamp, skyUV(rd));
  var col = s.rgb;
  let mu = dot(rd, F.sunTrue.xyz);
  // Limb-darkened disc at the true solar radius, plus an aureole that widens with
  // air mass (F.disc.a). A high sun stays inside a tight glow; golden hour opens it.
  if (disc > 0.0 && mu > 0.90 && F.sunTrue.y > -0.045) {
    let ang = acos(min(mu, 1.0));
    let tr = sunT(max(F.camPos.y, 0.0) * 0.001, max(F.sunTrue.y, 0.0));
    let rad = 0.00465;
    let u = min(ang / rad, 1.0);
    // The limb is about a third of the centre. A high sun keeps a tight white
    // bloom; as the sun lowers the bloom opens and takes the transmitted colour.
    let face = smoothstep(1.08, 0.72, ang / rad) * (0.30 + 0.70 * sqrt(max(1.0 - u * u, 0.0)));
    let am = sat((F.disc.a - 1.15) / 9.0);
    let w = mix(0.008, 0.055, am);
    let halo = exp(-ang / w) * mix(0.18, 1.05, am);
    col += F.disc.rgb * tr * (16.0 * face + halo) * s.a * disc;
  }
  col *= max(F.lit.y, 0.0);
  if (rd.y > 0.0) { col += nightSky(rd, s.a); }
  return col;
}
fn skyColor(rd: vec3<f32>) -> vec3<f32> { return skyLook(rd, 1.0); }
// The air a distant thing is seen through. One sample of the sky that ray faces.
// Horizon air is mixed in only while the view is level. A look up a cliff or down
// at the beach is not painted with the horizon strip.
fn hazeColor(dir: vec3<f32>) -> vec3<f32> {
  let d = normalize(dir + vec3<f32>(1e-5, 0.0, 0.0));
  // Tighter graze — island silhouettes keep their own sky color (cine clarity).
  let graze = smoothstep(0.20, 0.02, abs(d.y));
  let y = mix(clamp(d.y, -0.08, 0.28), -0.02, 0.22 + 0.40 * graze);
  return skyLook(normalize(vec3<f32>(d.x, y, d.z)), 0.0);
}

// What a tilted piece of water or wet sand mirrors. A ray that dips under the
// horizon is looking at more sea.
fn skyReflect(rd: vec3<f32>) -> vec3<f32> {
  let up = normalize(vec3<f32>(rd.x, max(rd.y, 0.004), rd.z));
  let k = skyBlendK(skyMap, skySamp, skyUV(up));
  var col = skyColor(up) * k.a + k.rgb * max(F.lit.y, 0.0);
  if (rd.y < 0.0) {
    // That water is itself a mirror at this angle, so half of what comes back is still sky.
    col = mix(mix(F.deepC.rgb, col, 0.5), col, exp(rd.y * 9.0));
  }
  return col;
}
`;
}
