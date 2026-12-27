// Shore wave height. Scratch stays allocated across frames.
const waveScratch = { dir: NaN, frq: NaN, n: 0, dx: new Float32Array(8), dz: new Float32Array(8), k: new Float32Array(8), len: new Float32Array(8), kP: 0, wP: 0 };
const heardScratch = {};
function heardMix(bugs, birds) {
  for (const k in heardScratch) delete heardScratch[k];
  if (bugs) for (const k in bugs) heardScratch[k] = bugs[k];
  if (birds) for (const k in birds) heardScratch[k] = birds[k];
  return heardScratch;
}
function waveAxes(n, frq) {
  if (waveScratch.dir === wp.dir && waveScratch.frq === frq && waveScratch.n === n) return;
  const cs = Math.cos(wp.dir), sn = Math.sin(wp.dir);
  waveScratch.kP = Math.PI * 2 / WAVES[0][3] * frq;
  waveScratch.wP = Math.sqrt(9.81 * waveScratch.kP);
  for (let i = 0; i < n; i++) {
    const w = WAVES[i];
    const len0 = Math.hypot(w[0], w[1]) || 1;
    const dx0 = w[0] / len0, dz0 = w[1] / len0;
    waveScratch.dx[i] = dx0 * cs - dz0 * sn;
    waveScratch.dz[i] = dx0 * sn + dz0 * cs;
    waveScratch.len[i] = w[3] / frq;
    waveScratch.k[i] = Math.PI * 2 / waveScratch.len[i];
  }
  waveScratch.dir = wp.dir;
  waveScratch.frq = frq;
  waveScratch.n = n;
}
function waveY(world, x, z, time) {
  // CPU walk/swim surface — track GPU seaAt height family (not tip XZ throw).
  // Dry / barely-wet bed must not invent a high Gerstner free surface (underwater false +).
  const damp0 = fieldDamp(world, x, z);
  const bed = fieldSample(world, x, z);
  const D = Math.max(-bed, 0.25);
  const damp = Math.max(damp0, 0.7 * smooth01(5, 0.6, D));
  const frq = Math.max(wp.frq, 0.2);
  let y = 0;
  const n = Math.max(1, Math.min(WAVES.length, wp.layers | 0));
  waveAxes(n, frq);
  const kP = waveScratch.kP, wP = waveScratch.wP;
  for (let i = 0; i < n; i++) {
    const w = WAVES[i];
    const dx = waveScratch.dx[i], dz = waveScratch.dz[i];
    const len = waveScratch.len[i];
    const k = waveScratch.k[i];
    const feel = 1 - smooth01(len * 0.08, len * 0.45, D);
    let As = w[2] * wp.amp * env.sea * damp * (1 + feel * 0.55);
    if (i < 2) As *= 1 - 0.58 * smooth01(1.6, 7.5, D);
    if (i >= 4) As *= wp.cx;
    if (i >= 3 && i < 6) As *= 0.22;
    const Q = Math.min(w[4] + feel * 0.45, 1.05);
    const steep = k * As * Q;
    if (steep > 0.72) As *= 0.72 / steep;
    As *= 1 - (1 - smooth01(0.35, 2.2, D)) * 0.18;
    const kh = Math.min(k * D, 8);
    const th = Math.max(Math.tanh(kh), 0.045);
    const kUse = k / Math.max(Math.sqrt(th), 0.2);
    if (i < 3) {
      const kh2 = Math.min(kUse * D * 2, 10);
      const cgFrac = 0.5 * (1 + kh2 / Math.max(Math.sinh(kh2), 1e-3));
      const cgRel = Math.max(Math.sqrt(th) * cgFrac, 0.08) / 0.5;
      const grow = Math.min(1.4, Math.max(1, Math.sqrt(1 / Math.min(cgRel, 1))));
      As *= 1 + (grow - 1) * smooth01(1.95, 0.15, Math.min(kUse * D, 6));
    }
    // Helio/Rockstar depth amp cap — match GPU seaAt / shore couple.
    As = Math.min(As, 0.42 * D + 0.14);
    const omega = (i === 1 ? wP * (kUse / kP) : Math.sqrt(9.81 * kUse)) * wp.spd * Math.sqrt(th);
    const s = Math.sin(kUse * (dx * x + dz * z) - omega * time);
    y += As * s;
    if (i <= 2 && kUse * D < 2.35) {
      const tip = Math.pow(Math.max(0, Math.min(1, s)), 2.05);
      const bandK = i === 0 ? 0.55 : i === 1 ? 0.38 : 0.28;
      const plunge = tip * smooth01(2.8, 0.5, D) * 0.28;
      y += As * tip * plunge * (0.18 + 0.28 * tip) * bandK;
    }
  }
  // Walkable foreshore: collapse phantom crest toward bed/film so dry sand ≠ underwater.
  if (bed > -0.15) {
    const dryK = smooth01(-0.15, 0.12, bed);
    const filmCap = Math.max(bed - 0.02, -0.08);
    y = y * (1 - dryK) + Math.min(y, filmCap) * dryK;
  }
  return y;
}

function lerpAng(a, b, u) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * u;
}
function ease01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
function smoother01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}
