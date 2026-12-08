#!/usr/bin/env node
// The procedural voice graph, after it left app.js.
// A fake AudioContext. Not a listen test and not a picture.
// The air beds still ease the gain node, so their AudioParams stay at 0.
import { readFileSync } from 'fs';
import vm from 'vm';

const audioJs = readFileSync(new URL('./audio.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

check('the frame eases ocean beds via setTargetAtTime', app.includes('audio.swell.gain.setTargetAtTime(mix.swell') && app.includes('audio = makeAudio()'));
check('rush uses GainNode.gain AudioParam', app.includes('audio.rush.gain.setTargetAtTime(rushGoal') && !app.includes('audio.rush.setTargetAtTime('));
check('bed tau keeps env-sim mix (no second climate)', app.includes('rain: sim.rain, sea: sim.sea, gust: gust'));
check('score is still evaluated from the deferred chunk', audioJs.includes("getElementById('ww-deferred-score')") && audioJs.includes('(0, eval)(el.textContent)'));
check('air textures ease AudioParams (decoupled from hard assigns)', audioJs.includes('ease(cicadas.gain') && audioJs.includes('ease(rain.gain.gain') && audioJs.includes('ease(airFar.gain.gain'));

function round(v) {
  return Math.round(v * 1e6) / 1e6;
}

function boot(seed) {
  const filters = [];
  const gains = [];
  const osc = [];
  let nodes = 0;
  function Param(v) {
    return {
      value: v,
      cancelScheduledValues() {},
      setValueAtTime(val) { this.value = val; },
      exponentialRampToValueAtTime(val) { this.value = val; },
      setTargetAtTime(val) { this.value = val; },
    };
  }
  function Node(kind) {
    nodes++;
    const n = { kind, connections: 0 };
    n.connect = () => { n.connections++; return n; };
    n.disconnect = () => { n.connections = 0; };
    n.start = () => {};
    n.stop = () => {};
    return n;
  }
  function AudioContext() {}
  AudioContext.prototype.sampleRate = 48000;
  AudioContext.prototype.currentTime = 10;
  AudioContext.prototype.destination = Node('dest');
  AudioContext.prototype.createBuffer = function (ch, len) {
    const data = new Float32Array(len);
    return { length: len, getChannelData: () => data };
  };
  AudioContext.prototype.createGain = function () {
    const n = Node('gain');
    n.gain = Param(1);
    gains.push(n);
    return n;
  };
  AudioContext.prototype.createBiquadFilter = function () {
    const n = Node('biquad');
    n.type = 'lowpass';
    n.frequency = Param(350);
    n.Q = Param(1);
    n.gain = Param(0);
    filters.push(n);
    return n;
  };
  AudioContext.prototype.createBufferSource = function () {
    const n = Node('buffer');
    n.loop = false;
    return n;
  };
  AudioContext.prototype.createStereoPanner = function () {
    const n = Node('pan');
    n.pan = Param(0);
    return n;
  };
  AudioContext.prototype.createOscillator = function () {
    const n = Node('osc');
    n.type = 'sine';
    n.frequency = Param(440);
    osc.push(n);
    return n;
  };
  let s = seed >>> 0;
  const math = Object.create(Math);
  math.random = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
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
  return { api: ctx.audioResult, filters, gains, osc, nodes };
}

const a = boot(1);
const b = boot(99);
const clear = {
  heat: 1, dark: 0, low: 0, dawn: 0, rain: 0, gust: 0,
  wood: 1, shore: 0, palm: 0, alt: 0, under: 0,
  heard: { bee: 9, mosquito: 9, dragonfly: 9 },
  mix: { rainOpen: 0.02, patter: 0.01 },
};
a.api.air(clear);
b.api.air(clear);
// One air() tick only eases partway (decoupled); converge for identity locks.
for (let i = 0; i < 80; i++) { a.api.air(clear); b.api.air(clear); }
check('makeAudio returns a live graph', a.api && a.api.alive === true && a.nodes === 130, 'nodes ' + a.nodes);

const spec = (filters) => filters.map((f) => [f.type, round(f.frequency.value), round(f.Q.value), round(f.gain.value)].join('|')).sort();
const stableFilters = spec(a.filters).filter((x) => spec(b.filters).includes(x));
const expectFilters = [
  'bandpass|1200|0.6|0', 'bandpass|1400|0.55|0', 'bandpass|1600|0.35|0', 'bandpass|2100|0.4|0',
  'bandpass|2400|0.35|0', 'bandpass|240|0.35|0', 'bandpass|2600|0.5|0', 'bandpass|280|0.55|0',
  'bandpass|3200|1.6|0', 'bandpass|420|0.5|0', 'bandpass|520|0.55|0', 'bandpass|680|0.6|0',
  'bandpass|700|1.2|0', 'bandpass|820|0.45|0', 'lowpass|1050|1|0', 'lowpass|120|0.4|0',
  'lowpass|16000|0.2|0', 'lowpass|180|0.4|0', 'lowpass|2950|1|0', 'lowpass|340|0.48|0',
  'lowpass|4800|0.35|0', 'lowpass|6000|0.35|0', 'lowpass|7200|0.35|0', 'lowpass|90|0.7|0',
  'lowpass|9800|0.35|0', 'peaking|2200|0.7|-2.5', 'peaking|2600|0.85|-3.5', 'peaking|3100|1.25|-9.5',
  'peaking|3800|1.05|-5.5', 'peaking|4500|1.05|-8.5',
];
check('30 filters match the pre-split graph', stableFilters.length === 30 && stableFilters.join(',') === expectFilters.join(','), stableFilters.length + ' stable');

const oscSpec = (list) => list.map((o) => [o.type, round(o.frequency.value)].join('|')).sort();
const stableOsc = oscSpec(a.osc).filter((x) => oscSpec(b.osc).includes(x));
const expectOsc = [
  'sawtooth|204.203632', 'sine|0.013', 'sine|0.017', 'sine|0.019', 'sine|0.021', 'sine|0.027',
  'sine|0.034', 'sine|0.048', 'sine|12', 'sine|33', 'triangle|590',
];
check('oscillators match, including the bee at t=10', stableOsc.join(',') === expectOsc.join(','));
check('master, muffler, and effects bus', a.api.master.gain.value === 0.85 && a.api.under.frequency.value === 16000 && a.api.sfx.gain.value === 1);

// Cicadas: 0.032 * heat * dry * (0.25 + 0.75 * wood) * up * hush, with this clear noon.
const cicada = 0.032 * 1 * 1 * (0.25 + 0.75 * 1) * 1 * 1;
const gainValues = a.gains.map((g) => round(g.gain.value));
check('a clear noon eases the cicada bus to 0.032', Math.abs(cicada - 0.032) < 1e-12 && gainValues.some((v) => Math.abs(v - 0.032) < 1e-4));
check('bird amount on that noon is 0.5', Math.abs(a.api.birds - 0.5) < 1e-12);
// breeze=0 → airFar target 0.0044; coast/palm/canopy/grass stay near 0 without gust/wood/shore.
check('airFar eases toward the calm bed', Math.abs(a.api.airFar.gain.value - 0.0044) < 1e-4);
check('ungusted air beds stay near silence', a.api.airCoast.gain.value < 1e-4 && a.api.airPalm.gain.value < 1e-4 && a.api.airCanopy.gain.value < 1e-4 && a.api.airGrass.gain.value < 1e-3);

if (failed) {
  console.error('audio-graph-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('audio-graph-check passed');
