#!/usr/bin/env node
// Place × weather levels for the procedural beds.
// The retired ocean gains ignore env.sea. The retired rain gains ignore the canopy.
// This check locks the clear-trade identity and prints the new levels.
// Not a picture, not a GPU timing, not a listen test.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const mixSrc = read('source/audio-mix.js');
const envSrc = read('source/env.js');
const appSrc = read('source/app.js');
const audioSrc = read('source/audio.js');

const ctx = { Math, Number, Infinity };
vm.createContext(ctx);
vm.runInContext(mixSrc, ctx);
const { wwAudioMix, wwTradeSea, wwSeaRef } = ctx;
const WW_SEA_REF = wwSeaRef();

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('OK   ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}
function near(a, b, eps) {
  return Math.abs(a - b) <= (eps == null ? 1e-12 : eps);
}

function legacyOcean(shore, n, uw) {
  const wet = 1 - 0.78 * uw;
  const oceanBed = 0.42 + 0.58 * shore;
  return {
    swell: 0.2 * oceanBed * (0.55 + 0.7 * n) * wet,
    surf: 0.17 * oceanBed * (0.65 + 0.7 * n) * wet,
    body: 0.11 * oceanBed * (0.4 + 0.9 * n) * (1 - 0.88 * uw),
    hiss: 0.028 * n * (0.7 + 0.5 * shore) * (1 - 0.92 * uw)
  };
}
function legacyRain(rain, under) {
  return {
    rainOpen: 0.085 * rain * (under ? 0.15 : 1),
    patter: 0.075 * rain * rain * (under ? 0.3 : 1)
  };
}
function legacyWind(alt, uw, land, gust) {
  return 0.028 * (0.3 + Math.min(alt, 80) / 80) * (1 - 0.95 * uw) * (land > 8 ? 1.2 : 0.85) * (0.3 + 0.7 * gust * gust / 22);
}
function legacyInsect(land, uw, dark, rain, gust) {
  return 0.012 * Math.max(0, Math.min(1, (land - 0.8) / 5)) * (1 - uw) * (1 - 0.7 * dark) * (1 - Math.min(1, rain * 2)) * (1 - 0.35 * Math.min(1, gust / 10));
}

check('env sea formula still the live one', envSrc.includes('env.sea = (0.72 + 0.28 * (env.speed / 4.5)) * (1 + 0.75 * stormSea)'));
check('env wind boost still feeds that sea', envSrc.includes('const wxBoost = 0.55 + 0.45 * Math.min(seaAmp, 1.5) + 0.15 * v[1] + 0.1 * v[5]'));
check('opening water amp is 1.05', /const WATER = \{ amp: 1\.05,/.test(appSrc));
check('frame asks wwAudioMix', appSrc.includes('const mix = wwAudioMix({'));
check('swell gain is the mix', appSrc.includes('audio.swell.gain.setTargetAtTime(mix.swell'));
check('retired swell expression is gone', !appSrc.includes('audio.swell.gain.value = sea * 0.2'));
check('rain bed is the mix', audioSrc.includes('ease(rain.gain.gain, s.mix.rainOpen)'));
check('patter bed is the mix', audioSrc.includes('ease(patter.gain.gain, s.mix.patter)'));

const rows = {};
for (const m of envSrc.matchAll(/^\s{2}([a-z]+): \['[^']*', ([0-9.]+), ([0-9.]+), [0-9.]+, [0-9.]+, ([0-9.]+), ([0-9.]+)/gm)) {
  rows[m[1]] = { cover: +m[2], rain: +m[3], wind: +m[4], gust: +m[5] };
}
check('nine weather rows', Object.keys(rows).length === 9, Object.keys(rows).join(','));
const clear = rows.clear;
check('clear row is the reference trade', clear && clear.cover === 0.08 && clear.rain === 0 && clear.wind === 4.5 && clear.gust === 0.35);
const ref = wwTradeSea(clear.cover, clear.rain, clear.wind, clear.gust);
check('WW_SEA_REF matches the clear row', near(WW_SEA_REF, ref) && near(ref, wwTradeSea(0.08, 0, 4.5, 0.35)), 'ref ' + ref + ' locked ' + WW_SEA_REF);

const beach = { muted: 0, shore: 0.9, near: 1, wood: 0, under: 0, uw: 0, alt: 2, land: 0.4, dark: 0 };
function at(over) {
  return wwAudioMix(Object.assign({}, beach, over));
}

const ident = at({ rain: 0, sea: WW_SEA_REF, gust: 4.5 });
const old = legacyOcean(0.9, 1, 0);
check('clear swell identity', near(ident.swell, old.swell), ident.swell + ' vs ' + old.swell);
check('clear surf identity', near(ident.surf, old.surf));
check('clear body identity', near(ident.body, old.body));
check('clear hiss identity', near(ident.hiss, old.hiss));
check('clear hear is 1', near(ident.seaHear, 1));
check('clear rain silent', ident.rainOpen === 0 && ident.patter === 0);

let identN = 0;
for (const shore of [0, 0.4, 1]) {
  for (const n of [0, 0.35, 1]) {
    for (const uw of [0, 0.4, 1]) {
      const mix = wwAudioMix({ muted: 0, shore: shore, near: n, wood: 0.3, under: 0, uw: uw, rain: 0, sea: WW_SEA_REF, gust: 6, alt: 4, land: 2, dark: 0.2 });
      const leg = legacyOcean(shore, n, uw);
      if (!near(mix.swell, leg.swell) || !near(mix.surf, leg.surf) || !near(mix.body, leg.body) || !near(mix.hiss, leg.hiss)) identN++;
      const w = legacyWind(4, uw, 2, 6);
      const ins = legacyInsect(2, uw, 0.2, 0, 6);
      if (!near(mix.wind, w) || !near(mix.insect, ins)) identN++;
    }
  }
}
check('clear-sea grid matches retired ocean, wind, insects', identN === 0, identN + ' mismatches');

const legacySame = legacyOcean(0.9, 1, 0);
check('retired swell ignores a storm sea', near(legacySame.swell, legacyOcean(0.9, 1, 0).swell));

const stormRow = rows.storm;
const stormSea = wwTradeSea(stormRow.cover, stormRow.rain, stormRow.wind, stormRow.gust);
const storm = at({ rain: 1, sea: stormSea, gust: stormRow.wind });
const ratio = storm.swell / ident.swell;
check('storm swell is louder than clear', ratio > 1.4 && ratio < 1.6, 'ratio ' + ratio.toFixed(4) + ' sea ' + stormSea.toFixed(4) + ' hear ' + storm.seaHear.toFixed(4));
check('storm hiss carries rain on the water', storm.hiss > ident.hiss * 2, storm.hiss.toFixed(5) + ' vs ' + ident.hiss.toFixed(5));
check('storm beach rain matches the retired open bed', near(storm.rainOpen, legacyRain(1, 0).rainOpen));
check('storm beach patter is the leaf fraction', storm.patter < legacyRain(1, 0).patter * 0.35);

const canopy = wwAudioMix({
  muted: 0, shore: 0.15, near: 0.35, wood: 1, under: 0, uw: 0,
  rain: 1, sea: stormSea, gust: 8, alt: 3, land: 4, dark: 0.1
});
check('canopy rain is sheltered', canopy.rainOpen < storm.rainOpen * 0.35, canopy.rainOpen.toFixed(5) + ' vs ' + storm.rainOpen.toFixed(5));
check('canopy patter exceeds the beach', canopy.patter > storm.patter * 3);
check('canopy patter keeps the retired full bed', near(canopy.patter, legacyRain(1, 0).patter));
check('canopy swell is the same sea, farther from the break', canopy.swell < storm.swell && canopy.seaHear === storm.seaHear);

const under = at({ rain: 1, sea: stormSea, gust: 12, under: 1, uw: 1, near: 0.2, shore: 0.1 });
check('underwater rain is the retired muffler', near(under.rainOpen, legacyRain(1, 1).rainOpen));
check('underwater swell is below the surface storm', under.swell < storm.swell * 0.3);
check('underwater hiss is nearly gone', under.hiss < ident.hiss * 0.05);

const gusts = rows.gusts;
const gustSea = wwTradeSea(gusts.cover, gusts.rain, gusts.wind, gusts.gust);
const gustMix = at({ rain: 0, sea: gustSea, gust: gusts.wind });
check('gusts raise the swell without rain', gustMix.swell > ident.swell * 1.15 && gustMix.rainOpen === 0 && near(gustMix.hiss, ident.hiss));

const after = rows.after;
const afterSea = wwTradeSea(after.cover, after.rain, after.wind, after.gust);
const afterMix = at({ rain: 0, sea: afterSea, gust: after.wind });
check('after rain the swell eases under the clear trade', afterMix.swell < ident.swell && afterMix.rainOpen === 0);

check('mute zeroes the beds', at({ muted: 1, rain: 1, sea: stormSea }).swell === 0 && at({ muted: 1, rain: 1, sea: stormSea }).rainOpen === 0);

let hot = 0;
let neg = 0;
for (const sea of [0.5, WW_SEA_REF, stormSea, 8]) {
  for (const rain of [0, 0.3, 1]) {
    for (const wood of [0, 1]) {
      const mix = wwAudioMix({ muted: 0, shore: 1, near: 1, wood: wood, under: 0, uw: 0, rain: rain, sea: sea, gust: 16, alt: 40, land: 6, dark: 0 });
      const sum = mix.swell + mix.surf + mix.body + mix.hiss + mix.rainOpen + mix.patter;
      if (sum >= 0.95) hot++;
      for (const k of ['swell', 'surf', 'body', 'hiss', 'rainOpen', 'patter', 'wind', 'insect']) {
        if (!(mix[k] >= 0) || !Number.isFinite(mix[k])) neg++;
      }
    }
  }
}
check('ocean plus rain stays under 0.95 at the loud corner', hot === 0, hot + ' hot');
check('beds stay finite and non-negative', neg === 0, neg + ' bad');

const bad = wwAudioMix({ sea: NaN, rain: NaN, gust: NaN, shore: NaN });
check('non-finite input falls back to the clear trade', near(bad.seaHear, 1) && bad.swell >= 0 && Number.isFinite(bad.wind));
const overWood = wwAudioMix({ muted: 0, shore: 0.9, near: 1, wood: 2, under: 0, uw: 0, rain: 1, sea: WW_SEA_REF, gust: 4, alt: 2, land: 1, dark: 0 });
check('wood above 1 stays on the canopy, not a negative gain', near(overWood.rainOpen, canopy.rainOpen) && overWood.patter >= 0);

function line(name, sea, mix) {
  console.log(
    'LEVEL ' + name +
    ' sea ' + sea.toFixed(3) +
    ' hear ' + mix.seaHear.toFixed(3) +
    ' swell ' + mix.swell.toFixed(4) +
    ' surf ' + mix.surf.toFixed(4) +
    ' hiss ' + mix.hiss.toFixed(4) +
    ' rain ' + mix.rainOpen.toFixed(4) +
    ' patter ' + mix.patter.toFixed(4)
  );
}
line('clear-beach', WW_SEA_REF, ident);
line('storm-beach', stormSea, storm);
line('storm-canopy', stormSea, canopy);
line('gusts-beach', gustSea, gustMix);
line('after-beach', afterSea, afterMix);
console.log('LEVEL storm/clear swell ' + ratio.toFixed(4) + '  canopy/beach rain ' + (canopy.rainOpen / storm.rainOpen).toFixed(4) + '  canopy/beach patter ' + (canopy.patter / storm.patter).toFixed(4));

if (failed) {
  console.error('audio-mix-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('audio-mix-check passed');
