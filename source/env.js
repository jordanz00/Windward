// The air over the island: one clock, one weather, one wind. The light, the clouds, the
// haze, the rain, the plants, the sea, the animals and the sound all read this state, so
// a gust that bends the palms is the same gust that moves the cloud shadow and the spray.
// Living-world consumers should prefer the named hooks in env-sim.js (envSim / envSimWindAt)
// over digging opaque env.v indices. Bed levels: wwAudioMix reads envSim.sea / rain / gust.

// The hour the place opens at. The sun then stands where the views were framed for.
const ENV_H0 = 15.8;
// The hour the day opens at, and holds until the hour is first changed: the sun a hand above the sea.
const ENV_OPEN = 17.65;
// name, cloud cover, rain, ground mist, humidity, wind in m/s, gustiness, and then the sky:
// how much of the air holds cumulus, the stratocumulus deck, how unstable the air is (which is
// how deep cumulus grows and how many towers stand), and cirrus.
const WEATHER = {
  // Cumulus, deck, instability and cirrus are the coverage. Storm and shower stay dark
  // and dense for the thundercloud march; this row does not brighten them.
  clear: ['Clear', 0.08, 0, 0, 0.25, 4.5, 0.35, 0.24, 0, 0.3, 0.52],
  clouds: ['Clouds', 0.38, 0, 0, 0.35, 6, 0.5, 0.48, 0.26, 0.55, 0.46],
  gusts: ['Gusts', 0.34, 0, 0, 0.3, 11, 1, 0.4, 0.12, 0.42, 0.55],
  overcast: ['Overcast', 0.8, 0, 0, 0.55, 5, 0.4, 0.35, 0.92, 0.3, 0.1],
  drizzle: ['Light rain', 0.86, 0.3, 0.06, 0.8, 4, 0.35, 0.3, 1, 0.35, 0],
  shower: ['Shower', 0.95, 1, 0.05, 1, 9, 0.9, 0.55, 0.85, 1, 0.2],
  // Thunderstorm: full deck, heavy rain, strong trades — thick Cb towers + anvil for the volume march.
  // Sea amp still boosts from speed + stormK. Cumulus/deck/conv drive density; cirrus stays off.
  storm: ['Thunderstorm', 1, 1, 0.04, 1, 15.5, 1, 0.92, 1, 1.4, 0],
  after: ['After rain', 0.3, 0, 0.12, 0.8, 2.5, 0.25, 0.28, 0.1, 0.85, 0.45],
  mist: ['Mist', 0.08, 0, 1, 0.85, 1.2, 0.1, 0.1, 0.1, 0.1, 0.2]
};
// What tends to follow what. A shower builds, falls and clears; it does not switch on.
const WX_NEXT = {
  clear: ['clear', 'clouds', 'clouds', 'gusts'], clouds: ['clear', 'clouds', 'overcast', 'gusts'], gusts: ['clouds', 'clear'],
  overcast: ['drizzle', 'clouds', 'shower'], drizzle: ['shower', 'overcast', 'after'], shower: ['after', 'drizzle', 'after', 'storm'], storm: ['shower', 'after'],
  after: ['clouds', 'clear', 'mist'], mist: ['clear', 'clouds']
};
const DAY_STOPS = [[6.2, 'First light'], [8, 'Morning'], [12, 'Midday'], [ENV_H0, 'Afternoon'], [ENV_OPEN, 'Golden hour'], [18.02, 'Sunset'], [18.55, 'Blue hour'], [22.5, 'Night']];
const env = {
  hour: ENV_H0, rate: 1 / 240, run: true, goal: null,
  wx: 'clear', auto: true, hold: 200,
  v: WEATHER.clear.slice(1), wet: 0, sea: 1,
  ang: 0.36, angGoal: 0.36, wx0: 1, wz0: 0, speed: 4.5, gust: 0.35, cloud: [0, 0], gustOff: [0, 0],
  sun: [0, 1, 0], moon: [0, -1, 0], key: [0, 1, 0], keyCol: [1, 1, 1], amb: [0.34, 0.48, 0.7], disc: [1, 1, 1],
  gnd: 1, expo: 0.92, expoSmooth: null, night: 0, moonUp: 0, mist: 0, humid: 0.25, haze: 0, cover: 0, dew: 0,
  realMoon: true, astroDay: 0, spaceId: 0,
  day: [1, 1, 1], airMass: 1, low: 0,
  // A cinematic space, while one is held: the hour and weather row it eases toward.
  spacePick: -1, pin: null, _cine: null,
  skyDirty: false,
  // Simulation hours of rain and drainage not yet written into the moisture grid.
  moistHours: 0,
  // One-frame place snap: skip eye/immersion easing until the next frame clears it.
  jump: 0,
  // The sky. Heights in km. Each layer of air has carried its clouds its own distance.
  sky: { cum: 0.16, conv: 0.25, base: 1, top: 3, cirrus: 0.35, deck: 0, deckBase: 1.5, deckThick: 0.45, depth: 1.2, lean: [0, 0], evo: 0, rise: 0, high: [0, 0], deckOff: [0, 0], tower: [0, 0] }
};
const envLum = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
// Linear blend (same as WGSL mix). Storm polish used mix() without defining it in JS.
const mix = (a, b, t) => a + (b - a) * t;
function envSunAt(h) {
  if (!env.basis) {
    // A tilted circle through the framed afternoon sun: overhead-ish at noon, on the horizon at six.
    const a0 = (ENV_H0 - 12) * Math.PI / 12, s = Math.sin(a0), c = Math.cos(a0);
    const az = Math.atan2(SUN[2], SUN[0]) + Math.acos(Math.min(1, s / Math.hypot(SUN[0], SUN[2])));
    const wx = Math.cos(az), wz = Math.sin(az);
    env.basis = [(SUN[0] - wx * s) / c, SUN[1] / c, (SUN[2] - wz * s) / c, wx, wz];
  }
  const B = env.basis, a = (h - 12) * Math.PI / 12, c = Math.cos(a), s = Math.sin(a);
  const out = envSunScratch || (envSunScratch = [0, 0, 0]);
  out[0] = B[0] * c + B[3] * s; out[1] = B[1] * c; out[2] = B[2] * c + B[4] * s;
  return out;
}
let envSunScratch = null;
let envAmbScratch = null;
// How much air a ray from the sun crosses, in units of the air straight overhead.
function envAirMass(sy) {
  const el = Math.asin(Math.max(0, Math.min(1, sy))) * 57.2958;
  return 1 / (Math.max(sy, 0) + 0.15 * Math.pow(el + 3.885, -1.253));
}
// What is left of sunlight at the sea, red, green and blue. The same sum as sunT in the
// sky's shaders, so the light on the sand is the colour of the light on the clouds.
// envChapScale is chapScale: the Rayleigh column only, same polynomial, same fade.
function envChap(X, c) {
  const q = Math.sqrt(X);
  if (c >= 0) return q / (q * c + 1);
  const x0 = Math.sqrt(1 - c * c) * X;
  return 2 * Math.sqrt(x0) * Math.exp(Math.min(X - x0, 60)) - q / (1 - q * c);
}
function envChapScale(c) {
  const u = c >= 1 ? 0 : 1 - Math.max(c, 0);
  const s = 1 + u * u * (0.16 + 0.13 * u);
  const t = c <= -0.015 ? 0 : c >= 0.02 ? 1 : (c + 0.015) / 0.035;
  const w = t * t * (3 - 2 * t);
  return 1 + (s - 1) * w;
}
const ENV_SUN_BAND = [0.0071, 0.0173, 0.0333];
const ENV_TAU = [30, 14, 40, 30, 12, 12, 60, 60, 120, 150];
const envTr = [0, 0, 0], envTrM = [0, 0, 0], envTrZ = [0, 0, 0], envGlowT = [0, 0, 0];
function envSunTInto(sy, haze, out) {
  const r = 8 * envChap(795, sy) * envChapScale(sy);
  const m = 0.0231 * (0.7 + 1.7 * Math.max(0, Math.min(1, haze))) * 1.2 * envChap(5300, sy);
  out[0] = Math.exp(-Math.min(ENV_SUN_BAND[0] * r + m, 60));
  out[1] = Math.exp(-Math.min(ENV_SUN_BAND[1] * r + m, 60));
  out[2] = Math.exp(-Math.min(ENV_SUN_BAND[2] * r + m, 60));
  return out;
}
function envSunT(sy, haze) {
  return envSunTInto(sy, haze, [0, 0, 0]);
}
function envLight(cover) {
  const sunNow = envSunAt(env.hour);
  const sunX = sunNow[0], sy = sunNow[1], sunZ = sunNow[2];
  astroSync(env);
  const moon = env.moon;
  // Sunlight reddens with the length of its path: blue is scattered out of the beam first.
  // The sun above the air is one fixed colour; everything warm about a low sun is what the
  // air has taken out of it. It is set so the framed afternoon is lit as it was drawn.
  env.airMass = envAirMass(sy);
  if (!env.space) { const t0 = envSunT(SUN[1], 0); env.space = [1.98 / t0[0], 1.82 / t0[1], 1.51 / t0[2]]; }
  const tr = envSunTInto(sy, env.haze, envTr);
  // Direct solar contribution is fully off once the disc is gone; twilight is amb-only.
  const up = smooth01(-0.02, 0.05, sy);
  const night = smooth01(0.02, -0.18, sy), moonUp = smooth01(0.02, 0.2, moon[1]);
  // Whichever is up lights the ground. Through twilight neither does, and the sky is all there is.
  // Follow the sun down to ~4.6 deg so golden hour rakes. Below that the key is
  // lifted just enough that the shadow maps stay stable. Afternoon is above this.
  const day = sy > -0.06;
  const srcX = day ? sunX : moon[0], srcY = day ? sy : moon[1], srcZ = day ? sunZ : moon[2];
  const ky = Math.max(srcY, day ? 0.08 : 0.2);
  const f = srcY >= ky ? 1 : Math.sqrt(1 - ky * ky) / (Math.hypot(srcX, srcZ) || 1);
  if (!env.key) env.key = [0, 0, 0];
  env.key[0] = srcX * f; env.key[1] = f === 1 ? srcY : ky; env.key[2] = srcZ * f;
  // Moonlight is the same air path as sunlight, scaled by how much of the disc is lit.
  // The colour is the zenith moon dimmed and reddened by the path it actually takes.
  const phaseK = Math.max(env.astro.illum, 0.02);
  const trM = envSunTInto(Math.max(moon[1], 0.02), env.haze, envTrM), trZ = envSunTInto(1, 0, envTrZ);
  const colM = env.colM || (env.colM = [0, 0, 0]);
  colM[0] = trM[0] / Math.max(trZ[0], 1e-4);
  colM[1] = trM[1] / Math.max(trZ[1], 1e-4);
  colM[2] = trM[2] / Math.max(trZ[2], 1e-4);
  const mk = 0.062 * smooth01(-0.08, -0.2, sy) * moonUp * phaseK;
  const dayK = smooth01(-0.1, 0.4, sy), low = 1 - smooth01(0, 0.35, sy);
  // The sky's own light turns bluer as the sun gets low and its direct light warms.
  const gold = smooth01(0.42, 0.04, sy) * smooth01(-0.18, -0.02, sy);
  if (!env.keyCol) env.keyCol = [0, 0, 0];
  if (day) {
    env.keyCol[0] = env.space[0] * tr[0] * up;
    env.keyCol[1] = env.space[1] * tr[1] * up;
    env.keyCol[2] = env.space[2] * tr[2] * up;
  } else {
    env.keyCol[0] = 0.78 * mk * colM[0];
    env.keyCol[1] = 0.86 * mk * colM[1];
    env.keyCol[2] = mk * colM[2];
  }
  const tw = smooth01(-0.24, -0.04, sy) * (1 - smooth01(-0.04, 0.2, sy)), nk = night * (0.35 + 0.65 * moonUp * phaseK);
  env.astro.moonK = 0.048 * moonUp * phaseK * colM[1];
  // Ambient carries shade detail; keep contrast via key strength, not by crushing fill.
  const amb = envAmbScratch || (envAmbScratch = [0, 0, 0]);
  amb[0] = dayK * (0.32 + 0.04 * low) * (1 - 0.2 * gold) + tw * 0.045 + nk * 0.006;
  amb[1] = dayK * (0.48 - 0.02 * low) * (1 + 0.05 * gold) + tw * 0.055 + nk * 0.009;
  amb[2] = dayK * (0.7 - 0.08 * low) * (1 + 0.32 * gold) + tw * 0.11 + nk * 0.020;
  // Blue hour: the shade is the sky, indigo, and it is gone again by full night.
  const blueH = smooth01(0.02, -0.08, sy) * smooth01(-0.34, -0.12, sy);
  amb[0] *= 1 - 0.28 * blueH;
  amb[1] *= 1 - 0.05 * blueH;
  amb[2] *= 1 + 0.38 * blueH;
  // Under cloud the sky is a grey lamp. Storm / heavy rain goes darker still — charcoal
  // decks by day, not a bright overcast that exposure opens into midday sun.
  const rain = env.v ? env.v[1] : 0;
  const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
  const stormK = clamp01(cover) * (0.55 + 0.45 * clamp01(rain));
  const g = envLum(amb) * mix(1.1, 0.38, stormK), oc = cover * mix(0.85, 0.99, stormK);
  if (!env.amb) env.amb = [0, 0, 0];
  env.amb[0] = (amb[0] + (g * 0.88 - amb[0]) * oc) * mix(1, 0.48, stormK * dayK);
  env.amb[1] = (amb[1] + (g - amb[1]) * oc) * mix(1, 0.5, stormK * dayK);
  env.amb[2] = (amb[2] + (g * 1.02 - amb[2]) * oc) * mix(1, 0.55, stormK * dayK);
  // All the light reaching open ground, and the same thing as a colour for whatever has no
  // light of its own in the shaders: foam, and the glow of the water's own body.
  const kd = env.key[1] * (1 - mix(0.85, 0.99, stormK) * cover);
  const D = env.Dscratch || (env.Dscratch = [0, 0, 0]);
  D[0] = env.keyCol[0] * kd + env.amb[0];
  D[1] = env.keyCol[1] * kd + env.amb[1];
  D[2] = env.keyCol[2] * kd + env.amb[2];
  const L = envLum(D);
  if (!env.L0) { env.L0 = L; env.D0 = [D[0], D[1], D[2]]; }
  if (!env.day) env.day = [0, 0, 0];
  env.day[0] = D[0] / env.D0[0];
  env.day[1] = D[1] / env.D0[1];
  env.day[2] = D[2] / env.D0[2];
  // The eye and the camera both open up as the light goes, but not all the way.
  env.gnd = L / env.L0;
  // Exposure target: preserve deep shadows and bright shafts; adaptation is applied in envStep.
  // The meter reads what the camera faces. A sun in the frame brings its bright sky with it,
  // and the lens closes for that, as it would: the land goes toward silhouette, the sky keeps its colour.
  const glare = Math.pow(Math.max(env.face || 0, 0), 3) * (1 - 0.85 * cover);
  // A low sun lights the ground at a glance and weakly, but the sky is lit by light that came
  // in higher and lost less, and it stays bright after the ground has gone dim, brightest
  // round the sun. The meter reads the frame, and half of a frame is that sky: the lens does
  // not open for the dim ground as far as the ground alone would have it, and facing the sun
  // it closes. Otherwise everything warm in an evening sky burns out to white.
  env.low = smooth01(0.4, 0.08, sy) * smooth01(-0.12, -0.02, sy);
  const glowT = envSunTInto(Math.max(sy, -0.03) + 0.06, env.haze, envGlowT);
  const glow = (glowT[0] * env.space[0] * 0.3 + glowT[1] * env.space[1] * 0.6 + glowT[2] * env.space[2] * 0.1) * env.low;
  const Lc = envLum(env.keyCol) * (env.key[1] + 1.5 * glare * up) + glow * (0.5 + 4 * glare) + envLum(env.amb);
  // Cine meter: slight underexposure for deeper print blacks; golden-hour close protects aureole.
  let expo = 0.68 * Math.min(4.8, Math.pow(env.L0 / Math.max(Lc, 1e-4), 0.47))
    * Math.pow(Lc / Math.max(L, 1e-4), 0.22);
  // A daytime storm stays gloomy, but not so shut that the cloud deck becomes a hole.
  expo *= mix(1, 0.52, stormK * dayK);
  // The aureole is brighter than the ground this meter was built on. A small close
  // keeps that glow coloured. env.low is 0 with the sun above ~24 deg.
  expo *= mix(1, 0.90, env.low);
  env.expo = expo;
  // The bake's sun. Enough remains that an anvil and its billows read as cloud.
  const discK = mix(1, 0.55, stormK * dayK);
  if (!env.disc) env.disc = [0, 0, 0];
  env.disc[0] = env.space[0] * discK;
  env.disc[1] = env.space[1] * discK;
  env.disc[2] = env.space[2] * discK;
  if (!env.sun) env.sun = [0, 0, 0];
  env.sun[0] = sunX; env.sun[1] = sy; env.sun[2] = sunZ;
  env.moon = moon; env.night = night; env.moonUp = moonUp;
}
function envSet(wx, snap) {
  if (!WEATHER[wx]) return;
  env.wx = wx; env.hold = 150 + Math.random() * 240;
  if (snap) {
    env.v = WEATHER[wx].slice(1);
    env.wet = wx === 'after' ? 0.85 : env.v[1] > 0 ? 1 : 0;
    envApplySnap(0);
  }
}
// Forward gap, capped so a backward scrub does not invent a day of rain.
function envMoistNote(prev) {
  let dh = env.hour - prev;
  if (dh < -12) dh += 24;
  if (dh > 12) dh -= 24;
  if (dh > 0) env.moistHours += dh;
}
function envMoistFlush() {
  if (typeof fieldClimateAdvance !== 'function') return;
  if (fieldClimateAdvance(env.moistHours)) env.moistHours = 0;
}
function envSnapHour(h) {
  const prev = env.hour;
  env.hour = ((h % 24) + 24) % 24;
  env.goal = null; env.run = false; env.astroDay = 0;
  envMoistNote(prev);
  envApplySnap(0);
  envMoistFlush();
}
// Sky + light now; skyDirty rebakes the panorama next frame.
function envApplySnap(placeCover) {
  const pc = placeCover || 0, v = env.v;
  env.cover = Math.max(pc, v[0]);
  env.speed = v[4]; env.gust = v[5];
  const snapped = envSunAt(env.hour);
  env.sun[0] = snapped[0]; env.sun[1] = snapped[1]; env.sun[2] = snapped[2];
  envSky(0, pc); envLight(env.cover);
  env.expoSmooth = env.expo; env.skyDirty = true;
}
// A cinematic space is one hour and one weather row, eased in over a few seconds and then
// held. The island is not rebuilt. Letting the hour or the weather go releases the hold,
// and the clock and the weather chase carry on from wherever the ease had reached.
function envCineSpec(spec) {
  const d = spec.dur < 2 ? 2 : spec.dur > 4 ? 4 : spec.dur;
  const v = spec.v.slice();
  return {
    pin: { hour: spec.hour, wx: spec.wx, v: v, wet: spec.wet },
    dur: d
  };
}
function envCineBegin(spec) {
  const s = envCineSpec(spec);
  env.pin = s.pin;
  env._cine = {
    t: 0, dur: s.dur, wx: spec.wx,
    h0: env.hour, h1: spec.hour,
    v0: env.v.slice(), v1: s.pin.v.slice(),
    wet0: env.wet, wet1: spec.wet
  };
  env.wx = spec.wx;
  env.auto = false;
  env.run = false;
  env.goal = null;
  env.hold = 1e9;
  env.spacePick = spec.id;
  if (spec.astroDay != null) env.astroDay = spec.astroDay;
  env.spaceId = spec.spaceId || 0;
}
function envCineSnap(spec) {
  const s = envCineSpec(spec);
  env._cine = null;
  env.pin = s.pin;
  env.hour = spec.hour;
  env.wx = spec.wx;
  for (let i = 0; i < 10; i++) env.v[i] = s.pin.v[i];
  env.wet = spec.wet;
  env.auto = false;
  env.run = false;
  env.goal = null;
  env.hold = 1e9;
  env.spacePick = spec.id;
  if (spec.astroDay != null) env.astroDay = spec.astroDay;
  env.spaceId = spec.spaceId || 0;
  envApplySnap(0);
}
function envCineRelease() {
  env._cine = null;
  env.pin = null;
  env.spacePick = -1;
  env.spaceId = 0;
}
// One step of the ease. Returns true while the ease still owns the hour and the weather row.
function envCineAdvance(dt) {
  const c = env._cine;
  if (!c) return false;
  c.t += dt;
  const x = c.t / c.dur;
  const u = x >= 1 ? 1 : x * x * (3 - 2 * x);
  let dh = c.h1 - c.h0;
  if (dh > 12) dh -= 24;
  if (dh < -12) dh += 24;
  env.hour = ((c.h0 + dh * u) % 24 + 24) % 24;
  for (let i = 0; i < 10; i++) env.v[i] = c.v0[i] + (c.v1[i] - c.v0[i]) * u;
  env.wet = c.wet0 + (c.wet1 - c.wet0) * u;
  env.wx = c.wx;
  if (x >= 1) env._cine = null;
  return true;
}
// Lightning. A flash is a few return strokes down one channel, each a sharp rise and a fast
// decay some tens of milliseconds after the last, which is why it flickers. Six in ten reach
// the sea and show their channel; the rest stay inside the cloud and only light it. The
// thunder leaves with the flash and arrives at the speed of sound.
const bolt = { wait: 3, t: 0, end: 0, strokes: [], pos: [0, 900, 4000], show: 0, seed: 0, now: 0, due: [] };
function boltStrike(cx, cz, fx, fz) {
  const R = Math.random;
  const ground = R() < 0.6;
  // Most fall where the eye is turned, so a storm is seen as well as heard.
  const a = Math.atan2(fz, fx) + (R() < 0.7 ? (R() - 0.5) * 1.2 : R() * 6.2832);
  const d = ground ? 1200 + 4800 * Math.pow(R(), 1.5) : 2500 + 9000 * R();
  bolt.pos = [cx + Math.cos(a) * d, ground ? 900 : 1500 + 3000 * R(), cz + Math.sin(a) * d];
  bolt.show = ground ? 1 : 0; bolt.seed = R() * 97; bolt.t = 0; bolt.strokes = [];
  let t = 0;
  // A far flash is a dimmer one.
  const dim = 1 / (1 + d * d / 8e7);
  for (let i = 0, n = ground ? 1 + ((R() * 3) | 0) : 2 + ((R() * 2) | 0); i < n; i++) {
    bolt.strokes.push([t, dim * (ground ? (i ? 0.3 + 0.6 * R() : 1) : 0.35 + 0.5 * R()), ground ? 0.03 + 0.05 * R() : 0.06 + 0.09 * R()]);
    t += 0.045 + (ground ? 0.09 : 0.16) * R();
  }
  bolt.end = t + 0.6;
  bolt.due.push([d / 343, d]);
}
// Never more than three strokes to a flash, so the screen does not strobe. Where the visitor
// has asked for less motion the flicker goes altogether: one slow swell, a third as bright.
const boltCalm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Returns how far off a thunderclap that arrives this frame was struck, or 0.
function boltStep(dt, cx, cz, fx, fz) {
  if (env.wx === 'storm' && env.v[1] > 0.6 && env.v[0] > 0.5) {
    bolt.wait -= dt;
    if (bolt.wait < 0) { bolt.wait = 2.5 + 11 * Math.pow(Math.random(), 1.6); boltStrike(cx, cz, fx, fz); }
  } else bolt.wait = Math.min(bolt.wait, 1.5 + 2 * Math.random());
  bolt.now = 0;
  if (bolt.t < bolt.end) {
    bolt.t += dt;
    let lit = 0, on = false;
    for (let si = 0; si < bolt.strokes.length; si++) {
      const k = bolt.strokes[si];
      if (bolt.t >= k[0]) { lit += k[1] * Math.exp(-(bolt.t - k[0]) / k[2]); on = true; }
    }
    // Between strokes a little current keeps the channel glowing.
    bolt.now = Math.min(1.2, lit) + (on && bolt.t < bolt.end - 0.55 ? 0.06 : 0);
    if (bolt.now < 0.004) bolt.now = 0;
    if (boltCalm) bolt.now = 0.35 * Math.pow(Math.sin(Math.PI * Math.min(1, bolt.t / bolt.end)), 2);
  }
  let heard = 0;
  for (let i = bolt.due.length - 1; i >= 0; i--) if ((bolt.due[i][0] -= dt) <= 0) { heard = bolt.due[i][1]; bolt.due.splice(i, 1); }
  return heard;
}
function envStep(dt, time, placeCover, placeHaze, seaDir, seaAmp) {
  // A space ease owns the hour and the weather row until it arrives, and a held space
  // keeps them there. Otherwise the clock and the slow weather chase run as before.
  const prevHour = env.hour;
  const blending = envCineAdvance(dt);
  if (!blending && env.pin) {
    env.hour = env.pin.hour;
    env.wx = env.pin.wx;
    env.wet = env.pin.wet;
    for (let i = 0; i < 10; i++) env.v[i] = env.pin.v[i];
    env.auto = false;
    env.run = false;
    env.goal = null;
  } else if (!blending) {
    if (env.goal != null) {
      let d = (env.goal - env.hour + 24) % 24;
      const st = Math.min(d, dt * 1.6);
      env.hour += st;
      if (d - st < 1e-3) env.goal = null;
    } else if (env.run) env.hour += dt * env.rate;
    if (env.auto) {
      env.hold -= dt;
      if (env.hold < 0) { const n = WX_NEXT[env.wx]; envSet(n[(Math.random() * n.length) | 0], false); }
    }
    // Rain starts in seconds. A sky takes minutes to build and longer to clear.
    const T = WEATHER[env.wx];
    for (let i = 0; i < 10; i++) env.v[i] += (T[i + 1] - env.v[i]) * (1 - Math.exp(-dt / ENV_TAU[i]));
  }
  env.hour = (env.hour + 24) % 24;
  envMoistNote(prevHour);
  const v = env.v;
  const sy0 = envSunAt(env.hour)[1];
  env.cover = Math.max(placeCover, v[0]);
  // Rain wets everything in half a minute. The sun and the wind take minutes to dry it.
  // A space sets wet itself, so the dryer does not pull against the ease.
  if (!blending && !env.pin) env.wet = Math.max(0, Math.min(1, env.wet + dt * (v[1] * 0.05 - 0.004 * (1 + 2 * Math.max(sy0, 0) * (1 - env.cover)))));
  // Cool still air at first light holds mist in the hollows; the climbing sun burns it off.
  const dawn = smooth01(4.5, 6, env.hour) * (1 - smooth01(7, 9.5, env.hour));
  const heat = smooth01(0.12, 0.6, sy0) * (1 - env.cover);
  env.dew = 0.4 * dawn;
  env.mist = Math.max(v[2], 0.6 * dawn) * (1 - 0.75 * heat) * (1 - smooth01(4, 9, v[4]) * 0.8);
  // The air dampens again as the afternoon cools: the haze of the last hour before sunset,
  // and the reason low sun stands in shafts between the trunks.
  const dusk = env.hour > 12 ? smooth01(0.4, 0.1, sy0) * smooth01(-0.15, 0, sy0) : 0;
  env.humid = Math.min(1, v[3] + 0.3 * dawn + 0.28 * dusk + 0.15 * smooth01(0, -0.2, sy0));
  env.haze = Math.min(1, placeHaze + Math.max(0, env.humid - 0.25) * 0.9);
  // Trade wind follows the sea, with slow backing/veering — never snaps between frames.
  const angGoal = seaDir + 0.36 + 0.3 * Math.sin(time * 0.013) + 0.15 * Math.sin(time * 0.031 + 1);
  env.angGoal = angGoal;
  let dAng = angGoal - env.ang;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  env.ang += dAng * (1 - Math.exp(-dt / 8));
  env.wx0 = Math.cos(env.ang); env.wz0 = Math.sin(env.ang);
  // Night and still weather ease the trades; showers and gusts lift them.
  const nightCalm = 1 - 0.35 * smooth01(0.08, -0.1, sy0);
  const wxBoost = 0.55 + 0.45 * Math.min(seaAmp, 1.5) + 0.15 * v[1] + 0.1 * v[5];
  // During a space ease the wind arrives with the light. Afterwards it keeps its slow chase.
  const windTau = blending ? 0.85 : 3.5, gustTau = blending ? 0.85 : 4;
  env.speed += (v[4] * wxBoost * nightCalm - env.speed) * (1 - Math.exp(-dt / windTau));
  env.gust += (v[5] - env.gust) * (1 - Math.exp(-dt / gustTau));
  // Live sea scale: trades set the base; thunderstorms / heavy rain push swell + breakers up.
  const stormSea = Math.min(1, env.cover * (0.35 + 0.65 * v[1]));
  env.sea = (0.72 + 0.28 * (env.speed / 4.5)) * (1 + 0.75 * stormSea);
  // Cloud rides faster air than the ground feels. Gust cells travel slower than the wind in them.
  envSky(dt, placeCover);
  env.gustOff[0] += env.wx0 * env.speed * 0.6 * dt; env.gustOff[1] += env.wz0 * env.speed * 0.6 * dt;
  envLight(env.cover);
  // Gradual exposure adaptation: forest shade vs bright lagoon should feel like one eye opening.
  const target = env.expo;
  if (env.expoSmooth == null) env.expoSmooth = target;
  // Slower open into shade = more photographic drama (adaptation lag).
  const tauE = blending ? 0.45 : (target > env.expoSmooth ? 1.2 : 1.8);
  env.expoSmooth += (target - env.expoSmooth) * (1 - Math.exp(-Math.max(dt, 1e-3) / tauE));
  env.expo = env.expoSmooth;
  envMoistFlush();
}
// The sky's state: what kinds of cloud, how high, and how far each layer of air has carried
// its own. Humid air condenses lower. Unstable air grows deeper cumulus and stands towers
// in it. The deck sits above the cumulus base, and thickens and sinks when it rains.
function envSky(dt, placeCover) {
  const k = env.sky, v = env.v, s = env.speed * 1.9e-3 * dt;
  // The sun's heat is what lifts fair-weather cumulus: it thins and flattens toward evening,
  // and what is left by night is the shallow cloud the warm sea keeps going.
  const heat = smooth01(0.02, 0.42, env.sun ? env.sun[1] : 0.5);
  const cum = v[6], deck = v[7];
  k.cum = cum * (0.62 + 0.38 * heat); k.conv = v[8]; k.cirrus = v[9];
  k.deck = Math.max(deck, 0.9 * smooth01(0.35, 0.85, placeCover));
  k.base = 1.15 - 0.7 * env.humid - 0.18 * v[1] + 0.12 * (1 - deck) * (1 - cum);
  k.depth = (0.85 + 1.25 * k.conv) * (0.72 + 0.28 * heat) * (0.78 + 0.22 * Math.max(cum, k.conv));
  k.deckBase = k.base + 0.55 + 0.35 * (1 - deck) - 0.35 * v[1];
  k.deckThick = 0.28 + 0.55 * deck + 0.85 * v[1];
  // The floor leaves room for a mid layer on a fair day. Unstable air still
  // pushes the towers well above it; a thunderstorm is the tall case.
  k.top = k.base + Math.max(k.depth * 1.7, smooth01(0.22, 0.32, k.conv) * (4.2 + 9.5 * k.conv), k.deckBase - k.base + k.deckThick, 3.4) + 0.12;
  // Heavy rain + full cover: deepen the Cb column and thicken the raining deck so the
  // volume march reads as a solid thundercloud, not a translucent sheet.
  const stormBody = Math.min(1, Math.max(0, v[0]) * (0.45 + 0.55 * Math.max(0, Math.min(1, v[1]))));
  if (stormBody > 0.55) {
    const sk = (stormBody - 0.55) / 0.45;
    k.depth *= 1 + 0.22 * sk;
    k.deckThick *= 1 + 0.28 * sk;
    k.top += 1.6 * sk;
    k.cum = Math.min(1, k.cum + 0.12 * sk);
  }
  // Wind grows with height, so cloud leans downwind. The low cloud goes with the trades, the
  // deck a little faster and veered, the towers with the slower steering flow, and the cirrus
  // with the upper wind, which keeps its own heading whatever the trades do.
  const lean = 0.08 + 0.03 * env.speed;
  if (!k.lean) k.lean = [0, 0];
  k.lean[0] = env.wx0 * lean; k.lean[1] = env.wz0 * lean;
  // Everything wraps at 288 km, which every scale of cloud noise divides, so nothing jumps.
  const go = (o, x, z) => { o[0] = (((o[0] + x) % 288) + 288) % 288; o[1] = (((o[1] + z) % 288) + 288) % 288; };
  go(env.cloud, env.wx0 * s, env.wz0 * s);
  go(k.deckOff, Math.cos(env.ang + 0.2) * s * 1.25, Math.sin(env.ang + 0.2) * s * 1.25);
  go(k.tower, env.wx0 * s * 0.6, env.wz0 * s * 0.6);
  go(k.high, (0.012 + env.speed * 1.2e-3) * dt, 0.0015 * dt);
  // A slow clock for growth and decay, and the rise of the billows through the cloud.
  k.evo = (k.evo + dt / 7200) % 1;
  k.rise = (k.rise + 0.0013 * dt) % 9.6;
}
// GPU hash21 / n2, in f32, so a gust cell here is the same cell windAt bends a plant with.
const _f = Math.fround;
function _fr(v) { v = _f(v); return _f(v - Math.floor(v)); }
function _h21(x, z) {
  const s = _f(0.1031), c = _f(33.33);
  let ax = _fr(_f(_f(x) * s)), ay = _fr(_f(_f(z) * s)), az = ax;
  const d = _f(_f(_f(ax * _f(ay + c)) + _f(ay * _f(az + c))) + _f(az * _f(ax + c)));
  ax = _f(ax + d); ay = _f(ay + d); az = _f(az + d);
  return _fr(_f(_f(ax + ay) * az));
}
function _n2(x, z) {
  x = _f(x); z = _f(z);
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = _f(x - ix), fz = _f(z - iz);
  const ux = _f(_f(fx * fx) * _f(3 - _f(2 * fx))), uz = _f(_f(fz * fz) * _f(3 - _f(2 * fz)));
  const a = _h21(ix, iz), b = _h21(ix + 1, iz), c = _h21(ix, iz + 1), d = _h21(ix + 1, iz + 1);
  const ab = _f(a + _f((b - a) * ux)), cd = _f(c + _f((d - c) * ux));
  return _f(ab + _f((cd - ab) * uz));
}
// The wind at a place in m/s. Same expression as the GPU windAt, so plants, insects,
// birds, fish and the air all meet the same travelling gust.
function envWindAt(x, z) {
  const px = _f(_f(x) - _f(env.gustOff[0])), pz = _f(_f(z) - _f(env.gustOff[1]));
  const g = _n2(_f(px * _f(0.018)), _f(pz * _f(0.018))) * 0.6 + _n2(_f(_f(px * _f(0.07)) + 7), _f(_f(pz * _f(0.07)) + 3)) * 0.4;
  return env.speed * (1 + (g * g * 2.6 - 0.7) * env.gust);
}
// Same travelling gust as WGSL windPhase. Swell, then the shorter crest.
function envWindPhase(x, z, time) {
  const px = _f(_f(x) - _f(env.gustOff[0])), pz = _f(_f(z) - _f(env.gustOff[1]));
  const dirx = env.wx0, dirz = env.wz0;
  const along = _f(_f(px * dirx) + _f(pz * dirz));
  const across = _f(_f(px * -dirz) + _f(pz * dirx));
  const travel = _f(time * (0.42 + 0.045 * env.speed));
  envPhaseOut[0] = _f(_f(_f(along * 0.034) - _f(travel * 0.28)) + _f(across * 0.004));
  envPhaseOut[1] = _f(_f(_f(along * 0.16) + _f(across * 0.035)) - travel);
  return envPhaseOut;
}
const envPhaseOut = [0, 0];
// plantLeanFromV at a full crest (frontK 1). The shader eases the short crest
// out with distance; a perched animal is beside the branch, so it rides the full gust.
function envGustLean(x, z, scale, soft, v, ph, time, frontK) {
  const id = _fr(_f(_f(_f(x) * _f(0.137)) + _f(_f(z) * _f(0.291))));
  const sat = soft < 0 ? 0 : soft > 1 ? 1 : soft;
  const fk = frontK < 0 ? 0 : frontK > 1 ? 1 : frontK;
  const stiff = 0.55 + 0.8 * sat;
  const vv = v * v;
  const push = vv * 0.011 / (1 + vv * 0.012) * stiff;
  const phs = envWindPhase(x, z, time);
  const lag = Math.sqrt(Math.max(scale, 0.3)) * 0.42;
  const crest = Math.sin(phs[0] - lag);
  const gust = Math.sin(phs[1] - lag * 1.65);
  const nick = Math.sin(phs[1] * 0.5 + id * 1.8);
  const along = push * (0.78 + crest * 0.46 + gust * 0.26 * fk + nick * 0.07 * fk);
  const side = Math.cos(phs[0] * 0.81 - lag + ph) * 0.22 + Math.sin(phs[1] + id * 1.1) * 0.08 * fk;
  return [along, push * side];
}
// Metres a crown moves. plantLeanFromV + plantShift, so a perched animal rides that branch.
function envCrownShift(x, z, scale, expo, soft, sway, time, ph) {
  const v = envWindAt(x, z) * expo;
  const L = envGustLean(x, z, scale, soft, v, ph, time, 1);
  const wx = env.wx0, wz = env.wz0;
  const dx = wx * L[0] - wz * L[1], dz = wz * L[0] + wx * L[1];
  return [dx * sway * 1.15, -Math.hypot(dx, dz) * sway * sway * 0.28, dz * sway * 1.15];
}
function envLabel() {
  const h = env.goal != null ? env.goal : env.hour;
  let name = 'Night';
  for (let i = 0; i < DAY_STOPS.length; i++) if (h >= DAY_STOPS[i][0] - 0.25) name = DAY_STOPS[i][1];
  if (h < 5.6) name = 'Night';
  const m = Math.round(h * 60) % 1440;
  return { title: name + ' · ' + String((m / 60) | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), line: WEATHER[env.wx][0] };
}
function envNextStop(back) {
  const n = DAY_STOPS.length;
  // Count from where the clock is already headed, so two presses go two stops on.
  const from = env.goal != null ? env.goal : env.hour;
  let i = DAY_STOPS.findIndex((s) => s[0] > from + 0.05);
  if (i < 0) i = 0;
  if (back) i = (i - 2 + n * 2) % n;
  env.goal = DAY_STOPS[i][0];
  env.astroDay = 0;
}
// Photorealism P0-A Frame lighting units (see shaders.js Frame contract):
//   arr[52..54]/sunDir  key direction (env.key, island-rotated)
//   arr[56..58]/sunCol  key radiance = env.keyCol * sunK (same air path as sky disc)
//   arr[59]=exposure     display exposure only (tonemap via present)
//   arr[o..o+2]/amb     hemispheric fill; arr[o+3]=env.gnd relative ground luminance
//   arr[o+28..30]/day   open-ground illuminant vs noon ref; arr[o+31]=env.low chroma preserve
//   disc / sunTrue share envSunT with keyCol so sun and sky stay one clock.
function envWrite(arr, o, sunAng, sunK) {
  const ca = Math.cos(sunAng), sa = Math.sin(sunAng);
  const rot = (d, at, w) => { arr[at] = d[0] * ca - d[2] * sa; arr[at + 1] = d[1]; arr[at + 2] = d[0] * sa + d[2] * ca; arr[at + 3] = w; };
  rot(env.key, 52, arr[55]);
  arr[56] = env.keyCol[0] * sunK; arr[57] = env.keyCol[1] * sunK; arr[58] = env.keyCol[2] * sunK; arr[59] = env.expo;
  arr[o] = env.amb[0]; arr[o + 1] = env.amb[1]; arr[o + 2] = env.amb[2]; arr[o + 3] = env.gnd;
  rot(env.sun, o + 4, env.night);
  rot(env.moon, o + 8, env.night * env.moonUp);
  arr[o + 12] = env.wx0; arr[o + 13] = env.wz0; arr[o + 14] = env.speed; arr[o + 15] = env.gust;
  arr[o + 16] = env.cloud[0]; arr[o + 17] = env.cloud[1]; arr[o + 18] = env.gustOff[0]; arr[o + 19] = env.gustOff[1];
  arr[o + 20] = env.v[1]; arr[o + 21] = Math.max(env.wet, env.dew); arr[o + 22] = env.mist; arr[o + 23] = env.humid;
  arr[o + 24] = env.disc[0]; arr[o + 25] = env.disc[1]; arr[o + 26] = env.disc[2]; arr[o + 27] = env.airMass;
  arr[o + 31] = env.low;
  for (let i = 0; i < 3; i++) { arr[o + 28 + i] = env.day[i]; arr[140 + i] *= env.day[i]; arr[144 + i] *= env.day[i]; }
  const k = env.sky;
  arr[o + 32] = k.cum; arr[o + 33] = k.conv; arr[o + 34] = k.base; arr[o + 35] = k.top;
  arr[o + 36] = k.cirrus; arr[o + 37] = k.deck; arr[o + 38] = k.deckBase; arr[o + 39] = k.evo;
  arr[o + 40] = k.high[0]; arr[o + 41] = k.high[1]; arr[o + 42] = k.deckOff[0]; arr[o + 43] = k.deckOff[1];
  arr[o + 47] = k.depth;
  arr[o + 50] = k.tower[0]; arr[o + 51] = k.tower[1];
  arr[o + 52] = k.lean[0]; arr[o + 53] = k.lean[1]; arr[o + 54] = k.deckThick; arr[o + 55] = k.rise;
  // The flash is given in what the eye is opened to, so it dazzles by night and by day alike.
  // Gain feeds boltAt in the cloud volume (always-on) — brighter so scatter through dense Cb reads.
  arr[o + 56] = bolt.pos[0]; arr[o + 57] = bolt.pos[1]; arr[o + 58] = bolt.pos[2];
  arr[o + 59] = bolt.now * 3.4 / Math.max(env.expo, 0.05);
  arr[o + 60] = bolt.seed; arr[o + 61] = bolt.show; arr[o + 62] = 0; arr[o + 63] = 0;
  // The night sky. astro: sidereal time, illuminated fraction, angular radius, real-moon flag.
  // astroB: the real sun, turned with the island, and how much moonlight the clouds take.
  // astroC: east and north in the same frame, so a view direction becomes right ascension.
  const A = env.astro || { lst: 0, illum: 1, rad: 0.0045, real: 1, sun: [0, -1, 0], moonK: 0, ex: 1, ez: 0, nx: 0, nz: 1 };
  arr[o + 64] = A.lst; arr[o + 65] = A.illum; arr[o + 66] = A.rad; arr[o + 67] = A.real;
  rot(A.sun, o + 68, A.moonK);
  arr[o + 72] = A.ex * ca - A.ez * sa;
  arr[o + 73] = A.ex * sa + A.ez * ca;
  arr[o + 74] = A.nx * ca - A.nz * sa;
  arr[o + 75] = A.nx * sa + A.nz * ca;
}
