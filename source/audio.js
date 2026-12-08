// Procedural voices: surf, wind, rain, insects, birds, thunder.
// makeAudio closes over muted, sfxOn, musicOn, musicVol, and score in app.js.
// The graph is the one the page already built.

// score.js ships as type=text/plain (AEI critical-gzip deferral). Eval it before createScore.
// MUST stay at module scope — nested inside boot/frame leaves makeAudio unable to see it (silent music).
function ensureScore() {
  if (typeof createScore === 'function') return true;
  const el = document.getElementById('ww-deferred-score');
  if (!el) return false;
  try { (0, eval)(el.textContent); } catch (err) { console.error(err); return false; }
  return typeof createScore === 'function';
}
function startIslandScore(ac, dest) {
  if (!ensureScore()) return null;
  try {
    const sc = createScore(ac, dest);
    sc.start();
    sc.setAudible(musicOn && !muted, musicVol);
    return sc;
  } catch (err) {
    console.error(err);
    return null;
  }
}
function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ac = new AC();
  const seconds = 28;
  const dur = ac.sampleRate * seconds;
  const buf = ac.createBuffer(1, dur, ac.sampleRate);
  const data = buf.getChannelData(0);
  let s = 123456789;
  for (let i = 0; i < dur; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    data[i] = ((s >>> 0) / 4294967296) * 2 - 1;
  }
  const fade = (ac.sampleRate * 0.6) | 0;
  for (let i = 0; i < fade; i++) {
    const u = i / fade;
    data[dur - fade + i] = data[dur - fade + i] * (1 - u) + data[i] * u;
  }
  const burst = ac.createBuffer(1, (ac.sampleRate * 1.6) | 0, ac.sampleRate);
  burst.getChannelData(0).set(data.subarray(0, burst.length));
  const master = ac.createGain();
  master.gain.value = 0.85;
  // Underwater muffler only — open above water. Category EQ lives on ocean/insect/bird buses.
  const under = ac.createBiquadFilter();
  under.type = 'lowpass'; under.frequency.value = 16000; under.Q.value = 0.2;
  const sfx = ac.createGain();
  sfx.gain.value = sfxOn ? 1 : 0;
  master.connect(sfx); sfx.connect(under); under.connect(ac.destination);
  // Category buses: gentle LPF + upper-mid peaking cuts (not one global muffler).
  function catEq(lpHz, cutHz, cutDb, cutQ) {
    const bus = ac.createGain(); bus.gain.value = 1;
    const cut = ac.createBiquadFilter();
    cut.type = 'peaking'; cut.frequency.value = cutHz; cut.Q.value = cutQ; cut.gain.value = cutDb;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = lpHz; lp.Q.value = 0.35;
    bus.connect(cut); cut.connect(lp); lp.connect(master);
    return { bus: bus, cut: cut, lp: lp };
  }
  const oceanEq = catEq(9800, 2600, -3.5, 0.85);
  // Insects: cut piercing upper-mids + gentle LPF (texture remains; not muted).
  const insectEq = catEq(4800, 3100, -9.5, 1.25);
  const insectBite = ac.createBiquadFilter();
  insectBite.type = 'peaking'; insectBite.frequency.value = 4500; insectBite.Q.value = 1.05; insectBite.gain.value = -8.5;
  insectEq.cut.disconnect(); insectEq.cut.connect(insectBite); insectBite.connect(insectEq.lp);
  const birdEq = catEq(6000, 3800, -5.5, 1.05);
  const airEq = catEq(7200, 2200, -2.5, 0.7);
  function bed(type, freq, q, dest) {
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(dest || master);
    src.start(0, Math.random() * 20);
    return { gain: g, filter: f };
  }
  // Ocean-first foundation: deep swell + mid body + soft foam (synth noise only).
  const oceanPan = ac.createStereoPanner(); oceanPan.pan.value = 0;
  oceanPan.connect(oceanEq.bus);
  const swell = bed('lowpass', 120, 0.4, oceanEq.bus);
  const surf = bed('lowpass', 340, 0.48, oceanEq.bus);
  const body = bed('bandpass', 680, 0.6, oceanPan);
  const hiss = bed('bandpass', 1400, 0.55, oceanPan);
  const wind = bed('bandpass', 240, 0.35, airEq.bus);
  const insects = bed('bandpass', 2600, 0.5, insectEq.bus);
  // Subtle air — same shared gust as plants/ocean; sits under ocean in the mix.
  function windBed(type, freq, q) {
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = 0;
    const p = ac.createStereoPanner(); p.pan.value = 0;
    src.connect(f); f.connect(g); g.connect(p); p.connect(airEq.bus);
    src.start(0, Math.random() * 20);
    return { gain: g, filter: f, pan: p };
  }
  const airFar = windBed('lowpass', 180, 0.4);
  const airCoast = windBed('bandpass', 520, 0.55);
  const airPalm = windBed('bandpass', 1200, 0.6);
  const airCanopy = windBed('bandpass', 820, 0.45);
  const airGrass = windBed('bandpass', 2100, 0.4);
  // Ocean stereo wash + filter breathe.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.034;
  const lfoG = ac.createGain(); lfoG.gain.value = 100;
  lfo.connect(lfoG); lfoG.connect(surf.filter.frequency); lfo.start();
  const lfoSwell = ac.createOscillator();
  lfoSwell.frequency.value = 0.019;
  const lfoSwellG = ac.createGain(); lfoSwellG.gain.value = 40;
  lfoSwell.connect(lfoSwellG); lfoSwellG.connect(swell.filter.frequency); lfoSwell.start();
  const lfoBody = ac.createOscillator();
  lfoBody.frequency.value = 0.048;
  const lfoBodyG = ac.createGain(); lfoBodyG.gain.value = 160;
  lfoBody.connect(lfoBodyG); lfoBodyG.connect(body.filter.frequency); lfoBody.start();
  const lfo2 = ac.createOscillator();
  lfo2.frequency.value = 0.013;
  const lfo2G = ac.createGain(); lfo2G.gain.value = 70;
  lfo2.connect(lfo2G); lfo2G.connect(wind.filter.frequency); lfo2.start();
  const panLfo = ac.createOscillator(); panLfo.frequency.value = 0.021;
  const panAmt = ac.createGain(); panAmt.gain.value = 0.35;
  panLfo.connect(panAmt); panAmt.connect(airCoast.pan.pan); panLfo.start();
  const panLfo2 = ac.createOscillator(); panLfo2.frequency.value = 0.017;
  const panAmt2 = ac.createGain(); panAmt2.gain.value = 0.25;
  panLfo2.connect(panAmt2); panAmt2.connect(airPalm.pan.pan); panLfo2.start();
  const seaPanLfo = ac.createOscillator(); seaPanLfo.frequency.value = 0.027;
  const seaPanAmt = ac.createGain(); seaPanAmt.gain.value = 0.32;
  seaPanLfo.connect(seaPanAmt); seaPanAmt.connect(oceanPan.pan); seaPanLfo.start();
  // Underwater rush (Abyssal): same noise bed, bandpass that opens with swim speed.
  const rush = bed('bandpass', 280, 0.55, master);
  const api = {
    ac: ac, master: master, under: under, sfx: sfx,
    oceanEq: oceanEq, insectEq: insectEq, birdEq: birdEq, airCat: airEq,
    swell: swell.gain, surf: surf.gain, body: body.gain, hiss: hiss.gain,
    wind: wind.gain, insects: insects.gain,
    airFar: airFar.gain, airCoast: airCoast.gain, airPalm: airPalm.gain,
    airCanopy: airCanopy.gain, airGrass: airGrass.gain,
    airCoastF: airCoast.filter, airPalmF: airPalm.filter, airCanopyF: airCanopy.filter,
    rush: rush.gain, rushF: rush.filter,
    shoreAmt: 0.4, underAmt: 0, deepAmt: 0, wreckNear: 0, alive: true, hush: 1, birds: 1, _gustPeak: 0, _tBub: 0, _underGoal: 16000
  };
  // Deep pressure rumble — low filtered noise that rises with immersion depth.
  const pressure = bed('lowpass', 90, 0.7, master);
  api.pressure = pressure.gain;
  api.pressureF = pressure.filter;
  // ---- What lives in the air, by ear. Nothing here is a loop: each singer keeps its own
  // time, and how many are singing follows the hour, the rain, the wind and the trees.
  // A rasp: a band of noise beaten at a steady rate, which is how a cicada's tymbal and a
  // dragonfly's wings both make their sound.
  // Soft amplitude breath — sine LFO only. Square AM edges read as metallic ticks.
  const rasp = (band, q, beatHz, depth, to) => {
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = band; f.Q.value = q;
    const beat = ac.createGain(); beat.gain.value = 1 - depth;
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = beatHz;
    const od = ac.createGain(); od.gain.value = depth; o.connect(od); od.connect(beat.gain);
    const g = ac.createGain(); g.gain.value = 0;
    const p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
    src.connect(f); f.connect(beat); beat.connect(g); g.connect(p); p.connect(to);
    src.start(0, Math.random() * 20); o.start();
    return g.gain;
  };
  // Insects = subtle texture through insectEq (upper-mid cut + LPF), not muted.
  const bus = () => { const g = ac.createGain(); g.gain.value = 0; g.connect(insectEq.bus); return g; };
  const cicadas = bus(), crickets = bus(), chorus = bus();
  for (let i = 0; i < 2; i++) {
    // Soft tymbal air — mid band + low Q; slow bouts only (no HF ring / tick).
    const g = rasp(1800 + Math.random() * 700, 1.35, 18 + Math.random() * 14, 0.14, cicadas);
    const bout = () => {
      if (!api.alive) return;
      const t = ac.currentTime, len = 10 + Math.random() * 16, peak = 0.05 + Math.random() * 0.08;
      g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t);
      g.exponentialRampToValueAtTime(peak, t + 3.5 + Math.random() * 3);
      g.setValueAtTime(peak, t + len); g.exponentialRampToValueAtTime(0.0001, t + len + 4.5);
      setTimeout(bout, (len + 14 + Math.random() * 18) * 1000);
    };
    setTimeout(bout, 8000 + Math.random() * 20000);
  }
  // Crickets: continuous soft mid air only — no pulsed oscillator ticks (those read as metallic clanks every few seconds).
  for (let i = 0; i < 2; i++) {
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1600 + Math.random() * 500; f.Q.value = 1.1;
    const g = ac.createGain(); g.gain.value = 0.025 + Math.random() * 0.03;
    const p = ac.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
    src.connect(f); f.connect(g); g.connect(p); p.connect(crickets);
    src.start(0, Math.random() * 20);
  }
  // Far night chorus: soft shimmer, not a high resonant scream.
  rasp(3200, 1.6, 12, 0.22, chorus).value = 0.45;
  const rain = bed('bandpass', 1600, 0.35, airEq.bus), patter = bed('bandpass', 420, 0.5, airEq.bus), rustle = bed('bandpass', 2400, 0.35, airEq.bus);
  const hum = (type, f) => {
    const o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
    o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = f * 5; g.gain.value = 0;
    o.connect(lp); lp.connect(g); g.connect(master); o.start();
    return { g: g.gain, f: o.frequency };
  };
  // Wings close to the ear: a bee's drone, a mosquito's whine, the dry rattle of a dragonfly.
  const bee = hum('sawtooth', 210), mosq = hum('triangle', 590), dfly = rasp(700, 1.2, 33, 0.9, master);
  let wetness = 0, woods = 0;
  // s: heat, dark, low, dawn, rain, gust m/s, wood, shore, palm, alt, under, heard.
  api.air = (s) => {
    const m = muted ? 0 : 1, dry = 1 - Math.min(1, s.rain * 3), up = Math.exp(-Math.max(s.alt, 0) * 0.04) * (s.under ? 0 : 1);
    const near = (d, r) => (d == null ? 0 : Math.pow(Math.max(0, 1 - d / r), 2));
    const ease = (p, v) => { p.value += (v - p.value) * 0.12; };
    const g2 = Math.min(3, (s.gust * s.gust) / 25);
    const breeze = Math.min(1, s.gust / 6);
    const blow = Math.min(1, s.gust / 11);
    // Hierarchy: ocean carries the bed; insects stay a quiet texture (no metal ring).
    // Ease AudioParams (not GainNode expandos) so air textures do not hitch with a frame spike.
    ease(cicadas.gain, m * 0.032 * s.heat * dry * (0.25 + 0.75 * s.wood) * up * api.hush * (1 - 0.4 * blow));
    ease(crickets.gain, m * 0.024 * s.dark * dry * (0.4 + 0.6 * s.wood) * up * (1 - 0.5 * blow));
    ease(chorus.gain, m * 0.016 * Math.max(s.dark, s.low * 0.5) * dry * up);
    // Open hiss vs leaf patter. Same rain amount, split by the canopy in wwAudioMix.
    ease(rain.gain.gain, s.mix.rainOpen);
    ease(patter.gain.gain, s.mix.patter);
    ease(rustle.gain.gain, m * 0.02 * g2 * (0.25 + 0.75 * s.wood) * up);
    // Subtle air under the ocean bed (windBed.gain is the GainNode).
    ease(airFar.gain.gain, m * 0.022 * (0.2 + 0.8 * breeze) * up);
    ease(airCoast.gain.gain, m * 0.032 * blow * (0.35 + 0.65 * (s.shore || 0)) * up);
    ease(airPalm.gain.gain, m * 0.026 * g2 * (0.2 + 0.8 * (s.palm || 0)) * up);
    ease(airCanopy.gain.gain, m * 0.028 * g2 * (0.15 + 0.85 * s.wood) * up);
    ease(airGrass.gain.gain, m * 0.014 * breeze * (1 - 0.6 * s.wood) * (1 - (s.shore || 0) * 0.3) * up);
    // Gust whoosh: open filters briefly when a strong cell arrives.
    if (s.gust > api._gustPeak + 1.8 && s.gust > 7) {
      api._gustPeak = s.gust;
      const t = ac.currentTime;
      airCoast.filter.frequency.cancelScheduledValues(t);
      airCoast.filter.frequency.setValueAtTime(airCoast.filter.frequency.value, t);
      airCoast.filter.frequency.exponentialRampToValueAtTime(900, t + 0.15);
      airCoast.filter.frequency.exponentialRampToValueAtTime(520, t + 1.4);
    }
    api._gustPeak += (s.gust - api._gustPeak) * 0.04;
    ease(bee.g, m * 0.05 * near(s.heard.bee, 1.2)); bee.f.value = 205 + 18 * Math.sin(ac.currentTime * 11);
    ease(mosq.g, m * 0.02 * near(s.heard.mosquito, 1));
    ease(dfly, m * 0.07 * near(s.heard.dragonfly, 1.2));
    // Cicadas go quiet when a bird calls close by, and take a while to start again.
    api.hush += (1 - api.hush) * 0.004;
    api.birds = (1 - s.dark) * dry * (0.5 + s.dawn) * (1 - 0.35 * blow);
    wetness = s.rain; woods = s.wood;
  };
  // Soft leaf drip under trees in rain — rare, low, no metallic ping.
  const drip = () => {
    if (!api.alive) return;
    if (!muted && wetness > 0.08 && Math.random() < 0.12 + woods * 0.25) {
      const t = ac.currentTime, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
      src.buffer = burst; f.type = 'lowpass'; f.frequency.value = 900 + Math.random() * 500; f.Q.value = 0.5; p.pan.value = Math.random() * 2 - 1;
      g.gain.setValueAtTime(0.003 + Math.random() * 0.006, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08 + Math.random() * 0.06);
      src.connect(f); f.connect(g); g.connect(p); p.connect(master);
      src.start(t, Math.random()); src.stop(t + 0.12);
    }
    setTimeout(drip, 180 + Math.random() * 520 / Math.max(wetness, 0.12));
  };
  drip();
  // Underwater bubble bursts (Abyssal): short rising blips while submerged.
  // Deeper water uses softer, lower blips; wreck proximity adds a wood groan cue.
  const bubble = () => {
    if (!api.alive) return;
    if (!muted && api.underAmt > 0.4 && Math.random() < 0.45) {
      const t = ac.currentTime;
      const deep = Math.min(1, api.deepAmt || 0);
      const n = 1 + ((Math.random() * (5 - deep * 2)) | 0);
      for (let i = 0; i < n; i++) {
        const o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
        const f0 = (320 + Math.random() * 700) * (1 - 0.45 * deep), len = 0.04 + Math.random() * 0.08;
        const a = t + i * (0.03 + Math.random() * 0.05);
        o.type = 'sine'; o.frequency.setValueAtTime(f0, a); o.frequency.exponentialRampToValueAtTime(f0 * (1.4 + 0.4 * (1 - deep)), a + len);
        g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime((0.01 + Math.random() * 0.018) * (1 - 0.35 * deep), a + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, a + len);
        p.pan.value = Math.random() * 1.6 - 0.8;
        o.connect(g); g.connect(p); p.connect(sfx); o.start(a); o.stop(a + len + 0.02);
      }
    }
    // Occasional hull creak when near a colonised wreck underwater.
    if (!muted && api.underAmt > 0.5 && api.wreckNear > 0.35 && Math.random() < 0.12 * api.wreckNear) {
      const t = ac.currentTime;
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'triangle';
      const f0 = 55 + Math.random() * 40;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + 0.35);
      f.type = 'bandpass'; f.frequency.value = f0 * 1.4; f.Q.value = 3.5;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018 * api.wreckNear, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(f); f.connect(g); g.connect(sfx); o.start(t); o.stop(t + 0.45);
    }
    setTimeout(bubble, 180 + Math.random() * 520 / Math.max(api.underAmt, 0.15));
  };
  bubble();
  // Birds: category EQ from ambient mix; phrases spatial (pan + distance) from living agents.
  const note = (t, f0, f1, len, peak, pan, type, trill) => {
    const o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner();
    o.type = type; p.pan.value = pan;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    if (trill) {
      const v = ac.createOscillator(), vg = ac.createGain();
      v.frequency.value = trill; vg.gain.value = f0 * 0.055; v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(t + len + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.04, len * 0.35));
    g.gain.setValueAtTime(peak, t + len * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(p); p.connect(birdEq.bus); o.start(t); o.stop(t + len + 0.05);
  };
  const R = (a, b) => a + Math.random() * (b - a);
  // Sparse tropical song, synthesised only: warblers, trills, chirp cascades; varied distance.
  const singers = [0, 0, 1, 1, 2].map((kind) => {
    const ph = [];
    const dist = R(0.2, 1);
    if (kind === 0) {
      for (let k = 0, t = 0, n = 3 + ((Math.random() * 3) | 0); k < n; k++) { const f = R(2400, 4000), len = R(0.06, 0.13); ph.push([t, f, f * R(0.82, 1.22), len, 0]); t += len + R(0.05, 0.12); }
    } else if (kind === 1) {
      const f = R(2700, 3800);
      ph.push([0, f * 0.88, f * 0.96, 0.07, 0], [0.12, f * 0.96, f, 0.07, 0], [0.26, f, f * R(0.98, 1.02), R(0.35, 0.75), R(11, 18)]);
    } else {
      for (let k = 0, t = 0, f = R(3000, 4500), n = 4 + ((Math.random() * 3) | 0); k < n; k++) {
        const len = R(0.04, 0.075);
        ph.push([t, f, f * R(0.84, 0.95), len, 0]);
        f *= R(0.9, 0.97); t += len + R(0.03, 0.07);
      }
    }
    const pan = (dist > 0.55 ? R(-0.9, 0.9) : R(-0.35, 0.35));
    return { kind: kind, ph: ph, pan: pan, far: dist, x: 0, z: 0 };
  });
  api._birdEar = { x: 0, z: 0, yaw: 0 };
  api.birdListen = (x, z, yaw) => { api._birdEar.x = x; api._birdEar.z = z; api._birdEar.yaw = yaw; };
  function birdSpatialize(bx, bz) {
    const e = api._birdEar;
    const dx = bx - e.x, dz = bz - e.z, dist = Math.hypot(dx, dz);
    const localX = dx * Math.cos(-e.yaw) - dz * Math.sin(-e.yaw);
    const pan = Math.max(-1, Math.min(1, localX / Math.max(8, dist * 0.35)));
    const far = Math.pow(Math.max(0.12, 1 - dist / 55), 1.4);
    return { pan, far, dist };
  }
  function sing(b, again) {
    if (!api.alive || muted) return;
    const t = ac.currentTime + 0.03, pace = R(0.94, 1.08), tune = R(0.988, 1.012);
    const spat = (b.x || b.z) ? birdSpatialize(b.x, b.z) : { pan: b.pan, far: b.far, dist: 20 };
    if (spat.dist > 52) return;
    const peak = [0.013, 0.01, 0.011][b.kind] * (0.35 + 0.65 * spat.far);
    for (const n of b.ph) note(t + n[0] * pace, n[1] * tune, n[2] * tune, n[3] * pace, peak, spat.pan, 'sine', n[4]);
    if (spat.far > 0.55 && spat.dist < 18) api.hush = 0.45;
    const end = (b.ph[b.ph.length - 1][0] + 0.6) * pace;
    if (again > 0 && Math.random() < 0.55) setTimeout(() => sing(b, again - 1), (end + R(1.4, 3.5)) * 1000);
    else if (Math.random() < 0.22) { const o = singers.filter((x) => x.kind === b.kind && x !== b)[0]; if (o) setTimeout(() => sing(o, 0), (end + R(1.2, 3.2)) * 1000); }
  }
  // Prefer a perched/forest agent as the singer when the ecosystem exposes one.
  api.singFrom = (agents) => {
    if (!agents || !agents.length) return false;
    const a = agents[(Math.random() * agents.length) | 0];
    const b = singers[(Math.random() * singers.length) | 0];
    b.x = a.x; b.z = a.z; b.far = 1;
    sing(b, (Math.random() * 2) | 0);
    return true;
  };
  // Thunder: a crack when the stroke was close, then the low roll of the rest of the channel
  // arriving from further and further off. Distance takes the top off it and stretches it out.
  api.thunder = (d) => {
    if (!api.alive || muted) return;
    const t = ac.currentTime, near = Math.exp(-d / 2600), len = 3.5 + 3.5 * Math.random() + d / 2200;
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    f.type = 'lowpass'; f2.type = 'lowpass'; f2.frequency.value = 900; p.pan.value = Math.random() - 0.5;
    f.frequency.setValueAtTime(180 + 1500 * near, t); f.frequency.exponentialRampToValueAtTime(60, t + len);
    const peak = 0.5 + 2.6 * near;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.04 + 0.5 * (1 - near));
    let at = t + 0.3 + 0.5 * (1 - near), lvl = peak;
    while (at < t + len - 0.8) {
      lvl *= 0.5 + 0.35 * Math.random();
      g.gain.exponentialRampToValueAtTime(lvl * (0.35 + 0.3 * Math.random()), at);
      at += 0.2 + 0.5 * Math.random();
      g.gain.exponentialRampToValueAtTime(lvl, at);
      at += 0.25 + 0.6 * Math.random();
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f); f.connect(f2); f2.connect(g); g.connect(p); p.connect(master);
    src.start(t, Math.random() * 20); src.stop(t + len + 0.1);
    if (near > 0.45) {
      const c = ac.createBufferSource(), cf = ac.createBiquadFilter(), cg = ac.createGain();
      c.buffer = burst; cf.type = 'highpass'; cf.frequency.value = 700;
      cg.gain.setValueAtTime(0.5 * near * near, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      c.connect(cf); cf.connect(cg); cg.connect(master);
      c.start(t, Math.random()); c.stop(t + 0.3);
    }
  };
  // No scheduled breaker crash pulses — looping noise beds carry the ocean.
  // (Old crash() every 3–8 s / 14–28 s read as a repeating metallic bang.)
  function later(fn, lo, hi) {
    const wait = (lo + Math.random() * (hi - lo)) * 1000;
    setTimeout(() => {
      if (!api.alive) return;
      fn();
      later(fn, lo, hi);
    }, wait);
  }
  later(() => {
    // Sparse tropical calls with long natural pauses; strongest at dawn.
    if (Math.random() > api.birds * 0.65) return;
    if (api._singLiving && api._singLiving()) return;
    const b = singers[(Math.random() * singers.length) | 0];
    b.x = api._birdEar.x + R(-25, 25); b.z = api._birdEar.z + R(-25, 25);
    sing(b, Math.random() < 0.35 ? 1 : 0);
  }, 7, 18);
  // Eval deferred score.js then start Beneath the Blue (module-scope ensureScore).
  score = startIslandScore(ac, under);
  return api;
}
