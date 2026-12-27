#!/usr/bin/env node
// Ambient soundscape upgrade — wiring + chill dynamics smoke.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import assert from 'assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mixSrc = readFileSync(join(root, 'source/audio-mix.js'), 'utf8');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const audioSrc = readFileSync(join(root, 'source/audio.js'), 'utf8');

const ctx = { Math, Number, Infinity };
vm.createContext(ctx);
vm.runInContext(mixSrc, ctx);
const { wwAudioMix, wwSeaRef } = ctx;
const REF = wwSeaRef();

assert.match(audioSrc, /chillLp/, 'chill master LPF');
assert.match(audioSrc, /setOceanMood/, 'ocean mood API');
assert.match(audioSrc, /frogLoop/, 'frog night croaks');
assert.match(audioSrc, /waveBreath/, 'dynamic wave breath');
assert.match(appSrc, /audioMixIn\.dawn = dawnAmt/, 'TOD drivers');
assert.match(appSrc, /audioMixIn\.cover = sim\.cover/, 'cover driver');
assert.match(appSrc, /audioMixIn\.hour = sim\.hour/, 'hour driver');
assert.match(appSrc, /setOceanMood\(mix\.oceanBright/, 'mood wired');
assert.match(appSrc, /1 - 0\.42 \* darkN/, 'night music hush');

const day = wwAudioMix({
  muted: 0, shore: 0.9, near: 1, wood: 0, under: 0, uw: 0,
  rain: 0, sea: REF, gust: 4.5, alt: 2, land: 0.4, dark: 0, dawn: 0, cover: 0.08
});
const night = wwAudioMix({
  muted: 0, shore: 0.9, near: 1, wood: 0, under: 0, uw: 0,
  rain: 0, sea: REF, gust: 4.5, alt: 2, land: 0.4, dark: 1, dawn: 0, cover: 0.08
});
assert.ok(night.swell < day.swell, 'night quieter ocean');
assert.ok(night.nightLife > day.nightLife, 'night life rises');
assert.ok(day.insect >= 0 && night.lifeTod < day.lifeTod, 'day life stronger');

const calm = wwAudioMix({
  muted: 0, shore: 1, near: 1, wood: 0, under: 0, uw: 0,
  rain: 0, sea: REF, gust: 3, alt: 1, land: 0.2, dark: 0, dawn: 0, cover: 0.08
});
const rough = wwAudioMix({
  muted: 0, shore: 1, near: 1, wood: 0, under: 0, uw: 0,
  rain: 0.4, sea: REF * 1.8, gust: 12, alt: 1, land: 0.2, dark: 0, dawn: 0, cover: 0.7
});
assert.ok(rough.swell > calm.swell * 1.2, 'weather raises waves');
assert.ok(rough.oceanBright >= calm.oceanBright, 'weather brightens ocean tone');

const beach = day;
const ridge = wwAudioMix({
  muted: 0, shore: 0.05, near: 0.1, wood: 0.6, under: 0, uw: 0,
  rain: 0, sea: REF, gust: 5, alt: 40, land: 10, dark: 0, dawn: 0, cover: 0.2
});
assert.ok(ridge.swell < beach.swell * 0.45, 'location softens inland ocean');

console.log('ambient-soundscape.test passed');
