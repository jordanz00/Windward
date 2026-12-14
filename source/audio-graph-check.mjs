#!/usr/bin/env node
// Structural lock for the chill ambient Web Audio graph (makeAudio).
// Uses a stub AudioContext — no real output. Checks chill EQ, ocean mood API,
// softer insect ease, and stable filter/oscillator identity across seeds.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const audioJs = readFileSync(join(root, 'source/audio.js'), 'utf8');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('OK   ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}
function round(x) {
  return Math.round(x * 1e6) / 1e6;
}

function boot(seed) {
  let s = seed | 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
  const filters = [];
  const gains = [];
  const osc = [];
  let nodeCount = 0;
  class AudioParam {
    constructor(v = 0) { this.value = v; }
    setValueAtTime(v) { this.value = v; return this; }
    setTargetAtTime(v) { this.value = v; return this; }
    exponentialRampToValueAtTime(v) { this.value = v; return this; }
    linearRampToValueAtTime(v) { this.value = v; return this; }
    cancelScheduledValues() { return this; }
  }
  class Node {
    constructor() { nodeCount++; this.connections = []; }
    connect(n) { this.connections.push(n); return n; }
    disconnect() { return this; }
    start() {}
    stop() {}
  }
  class GainNode extends Node {
    constructor() { super(); this.gain = new AudioParam(1); gains.push(this); }
  }
  class BiquadFilterNode extends Node {
    constructor() {
      super();
      this.type = 'lowpass';
      this.frequency = new AudioParam(350);
      this.Q = new AudioParam(1);
      this.gain = new AudioParam(0);
      filters.push(this);
    }
  }
  class OscillatorNode extends Node {
    constructor() {
      super();
      this.type = 'sine';
      this.frequency = new AudioParam(440);
      osc.push(this);
    }
  }
  class StereoPannerNode extends Node {
    constructor() { super(); this.pan = new AudioParam(0); }
  }
  class BufferSourceNode extends Node {
    constructor() { super(); this.buffer = null; this.loop = false; }
  }
  class AudioBuffer {
    constructor(ch, len, sr) {
      this.numberOfChannels = ch; this.length = len; this.sampleRate = sr;
      this._d = new Float32Array(len);
    }
    getChannelData() { return this._d; }
  }
  class AudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.currentTime = 10;
      this.destination = {};
      this.state = 'running';
    }
    createGain() { return new GainNode(); }
    createBiquadFilter() { return new BiquadFilterNode(); }
    createOscillator() { return new OscillatorNode(); }
    createStereoPanner() { return new StereoPannerNode(); }
    createBufferSource() { return new BufferSourceNode(); }
    createBuffer(c, l, s) { return new AudioBuffer(c, l, s); }
  }
  const math = Object.create(Math);
  math.random = rnd;
  const ctx = {
    Math: math,
    Float32Array,
    document: { getElementById: () => null },
    window: {},
    console,
    setTimeout: () => 0,
  };
  ctx.window.AudioContext = AudioContext;
  ctx.window.webkitAudioContext = AudioContext;
  vm.createContext(ctx);
  const prelude = 'let muted = false; let sfxOn = true; let musicOn = true; let musicVol = 0.88; let score = null;\n';
  vm.runInContext(prelude + audioJs + '\nvar audioResult = makeAudio();\n', ctx, { filename: 'audio.js' });
  return { api: ctx.audioResult, filters, gains, osc, nodes: nodeCount };
}

const a = boot(1);
const b = boot(99);
const clear = {
  heat: 1, dark: 0, low: 0, dawn: 0, rain: 0, gust: 0,
  wood: 1, shore: 0, palm: 0, alt: 0, under: 0,
  heard: { bee: 9, mosquito: 9, dragonfly: 9 },
  mix: { rainOpen: 0.02, patter: 0.01, lifeTod: 1, nightLife: 0 },
};
a.api.air(clear);
b.api.air(clear);
for (let i = 0; i < 80; i++) { a.api.air(clear); b.api.air(clear); }

check('makeAudio returns a live graph', a.api && a.api.alive === true && a.nodes >= 130, 'nodes ' + a.nodes);
check('setOceanMood API', typeof a.api.setOceanMood === 'function');
check('chill LPF exposed', a.api.chillLp && a.api.chillLp.frequency.value === 7800);
check('wave breath amount exposed', a.api.waveBreathAmt && a.api.waveBreathAmt.gain);

const spec = (filters) => filters.map((f) => [f.type, round(f.frequency.value), round(f.Q.value), round(f.gain.value)].join('|')).sort();
const stableFilters = spec(a.filters).filter((x) => spec(b.filters).includes(x));
const expectFilters = [
  'bandpass|1200|0.6|0',
  'bandpass|1500|0.35|0',
  'bandpass|1600|0.35|0',
  'bandpass|1900|0.45|0',
  'bandpass|220|0.35|0',
  'bandpass|2400|0.35|0',
  'bandpass|2400|1.35|0',
  'bandpass|280|0.55|0',
  'bandpass|420|0.5|0',
  'bandpass|520|0.55|0',
  'bandpass|560|0.55|0',
  'bandpass|700|1.2|0',
  'bandpass|820|0.45|0',
  'bandpass|980|0.5|0',
  'lowpass|1050|1|0',
  'lowpass|110|0.4|0',
  'lowpass|16000|0.2|0',
  'lowpass|180|0.4|0',
  'lowpass|2950|1|0',
  'lowpass|300|0.45|0',
  'lowpass|3200|0.35|0',
  'lowpass|4200|0.35|0',
  'lowpass|4800|0.35|0',
  'lowpass|5400|0.35|0',
  'lowpass|7800|0.4|0',
  'lowpass|90|0.7|0',
  'peaking|2000|0.75|-4',
  'peaking|2400|0.9|-5.5',
  'peaking|2800|1.15|-11',
  'peaking|3200|1|-7.5',
  'peaking|3800|1|-10',
  'peaking|4200|0.7|-5.5',
];
check(
  'stable chill filters match',
  stableFilters.length === expectFilters.length && stableFilters.join(',') === expectFilters.join(','),
  stableFilters.length + ' stable vs ' + expectFilters.length
);

const oscSpec = (list) => list.map((o) => [o.type, round(o.frequency.value)].join('|')).sort();
const stableOsc = oscSpec(a.osc).filter((x) => oscSpec(b.osc).includes(x));
const expectOsc = [
  'sawtooth|204.203632',
  'sine|0.013',
  'sine|0.016',
  'sine|0.017',
  'sine|0.021',
  'sine|0.027',
  'sine|0.028',
  'sine|0.038',
  'sine|0.09',
  'sine|33',
  'sine|9',
  'triangle|590',
];
check('stable oscillators include wave breath', stableOsc.join(',') === expectOsc.join(','), stableOsc.join(','));

check('master is chill-soft', a.api.master.gain.value === 0.78 && a.api.under.frequency.value === 16000 && a.api.sfx.gain.value === 1);

// Cicadas: 0.022 * heat * dry * woodFrac * up * hush * lifeTod
const cicada = 0.022 * 1 * 1 * (0.25 + 0.75 * 1) * 1 * 1 * 1;
const gainValues = a.gains.map((g) => round(g.gain.value));
check('a clear noon eases the cicada bus to 0.022', Math.abs(cicada - 0.022) < 1e-12 && gainValues.some((v) => Math.abs(v - 0.022) < 1e-4));
check('bird amount on that noon is 0.5', Math.abs(a.api.birds - 0.5) < 1e-12);
check('airFar eases toward the calm bed', Math.abs(a.api.airFar.gain.value - 0.0044) < 1e-4);
check('ungusted air beds stay near silence', a.api.airCoast.gain.value < 1e-4 && a.api.airPalm.gain.value < 1e-4 && a.api.airCanopy.gain.value < 1e-4 && a.api.airGrass.gain.value < 1e-3);

// Mood API moves ocean LPF with weather / night.
a.api.setOceanMood(1, 1.8, 0);
check('storm mood opens ocean LPF', a.api.oceanEq.lp.frequency.value > 5000);
a.api.setOceanMood(0.2, 0.8, 1);
check('night mood softens chill LPF', a.api.chillLp.frequency.value < 7000);

if (failed) {
  console.error('audio-graph-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('audio-graph-check passed');
