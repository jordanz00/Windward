#!/usr/bin/env node
// Chill ambient mix: place × weather × time-of-day.
// Locks softer beds, night hush, weather-driven sea, location falloff.
// Not a picture, not a GPU timing, not a listen test.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const mixSrc = read('source/audio-mix.js');
const envSrc = read('source/env.js');
const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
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
  return Math.abs(a - b) <= (eps == null ? 1e-9 : eps);
}

check('env sea formula still the live one', envSrc.includes('env.sea = (0.72 + 0.28 * (env.speed / 4.5)) * (1 + 0.75 * stormSea)'));
check('frame asks wwAudioMix with dawn/cover/hour', appSrc.includes('audioMixIn.dawn = dawnAmt') && appSrc.includes('audioMixIn.cover = sim.cover') && appSrc.includes('audioMixIn.hour = sim.hour') && appSrc.includes('wwAudioMix(audioMixIn)'));
check('frame drives setOceanMood', appSrc.includes('audio.setOceanMood(mix.oceanBright, mix.seaHear, dark)'));
check('night music hush', appSrc.includes('musicVol * (1 - 0.42 * darkN)'));
check('audio exposes setOceanMood', audioSrc.includes('api.setOceanMood = (bright, seaHear, dark)'));
check('chill master LPF', audioSrc.includes('chillLp.type = \'lowpass\'') && audioSrc.includes('7800'));
check('frog night life', audioSrc.includes('frogLoop') && audioSrc.includes('nightLife'));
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

const beach = { muted: 0, shore: 0.9, near: 1, wood: 0, under: 0, uw: 0, alt: 2, land: 0.4, dark: 0, dawn: 0, cover: 0.08 };
function at(over) {
  return wwAudioMix(Object.assign({}, beach, over));
}

const ident = at({ rain: 0, sea: WW_SEA_REF, gust: 4.5 });
check('clear hear is 1', near(ident.seaHear, 1));
check('clear rain silent', ident.rainOpen === 0 && ident.patter === 0);
check('clear nightLife silent', ident.nightLife === 0);
check('clear swell is chill-soft', ident.swell > 0.1 && ident.swell < 0.16, String(ident.swell));
check('clear nightHush is 1', near(ident.nightHush, 1));
check('clear oceanTod is 1', near(ident.oceanTod, 1));
check('chill beds softer than legacy 0.2 ocean', ident.swell < 0.2 && ident.surf < 0.18);

const night = at({ rain: 0, sea: WW_SEA_REF, gust: 4.5, dark: 1 });
check('night hushes ocean', night.swell < ident.swell * 0.9 && night.swell > ident.swell * 0.75, (night.swell / ident.swell).toFixed(4));
check('night raises nightLife', night.nightLife > 0.002);
check('night lifeTod drops', night.lifeTod < ident.lifeTod * 0.35);

const stormRow = rows.storm;
const stormSea = wwTradeSea(stormRow.cover, stormRow.rain, stormRow.wind, stormRow.gust);
const storm = at({ rain: 1, sea: stormSea, gust: stormRow.wind, cover: stormRow.cover });
const ratio = storm.swell / ident.swell;
check('storm swell is louder than clear', ratio > 1.8 && ratio < 3.2, 'ratio ' + ratio.toFixed(4));
check('storm hiss carries rain on the water', storm.hiss > ident.hiss * 1.8, storm.hiss.toFixed(5) + ' vs ' + ident.hiss.toFixed(5));
check('storm oceanBright rises', storm.oceanBright >= ident.oceanBright);

const canopy = wwAudioMix({
  muted: 0, shore: 0.15, near: 0.35, wood: 1, under: 0, uw: 0,
  rain: 1, sea: stormSea, gust: 8, alt: 3, land: 4, dark: 0.1, dawn: 0, cover: 0.9
});
check('canopy rain is sheltered', canopy.rainOpen < storm.rainOpen * 0.35, canopy.rainOpen.toFixed(5) + ' vs ' + storm.rainOpen.toFixed(5));
check('canopy patter exceeds the beach', canopy.patter > storm.patter * 2.5);
check('canopy swell is the same sea, farther from the break', canopy.swell < storm.swell && near(canopy.seaHear, storm.seaHear));

const inland = wwAudioMix({
  muted: 0, shore: 0.1, near: 0.15, wood: 0.85, under: 0, uw: 0,
  rain: 0, sea: WW_SEA_REF, gust: 4.5, alt: 25, land: 9, dark: 0, dawn: 0, cover: 0.2
});
check('inland ocean is quieter than beach', inland.swell < ident.swell * 0.4, (inland.swell / ident.swell).toFixed(4));

const under = at({ rain: 1, sea: stormSea, gust: 12, under: 1, uw: 1, near: 0.2, shore: 0.1 });
check('underwater swell is below the surface storm', under.swell < storm.swell * 0.3);
check('underwater hiss is nearly gone', under.hiss < ident.hiss * 0.05);

const gusts = rows.gusts;
const gustSea = wwTradeSea(gusts.cover, gusts.rain, gusts.wind, gusts.gust);
const gustMix = at({ rain: 0, sea: gustSea, gust: gusts.wind });
check('gusts raise the swell without rain', gustMix.swell > ident.swell * 1.05 && gustMix.rainOpen === 0);

const after = rows.after;
const afterSea = wwTradeSea(after.cover, after.rain, after.wind, after.gust);
const afterMix = at({ rain: 0, sea: afterSea, gust: after.wind });
check('after rain the swell eases under the clear trade', afterMix.swell < ident.swell && afterMix.rainOpen === 0);

check('mute zeroes the beds', at({ muted: 1, rain: 1, sea: stormSea }).swell === 0 && at({ muted: 1, rain: 1, sea: stormSea }).rainOpen === 0);

const dawnForest = wwAudioMix({
  muted: 0, shore: 0.2, near: 0.3, wood: 1, under: 0, uw: 0,
  rain: 0, sea: WW_SEA_REF, gust: 3, alt: 5, land: 4, dark: 0.15, dawn: 1, cover: 0.1
});
const noonForest = wwAudioMix({
  muted: 0, shore: 0.2, near: 0.3, wood: 1, under: 0, uw: 0,
  rain: 0, sea: WW_SEA_REF, gust: 3, alt: 5, land: 4, dark: 0, dawn: 0, cover: 0.1
});
check('dawn lifts forest life', dawnForest.insect > noonForest.insect * 1.05);

let hot = 0;
let neg = 0;
for (const sea of [0.5, WW_SEA_REF, stormSea, 8]) {
  for (const rain of [0, 0.3, 1]) {
    for (const wood of [0, 1]) {
      for (const dark of [0, 1]) {
        const mix = wwAudioMix({
          muted: 0, shore: 1, near: 1, wood: wood, under: 0, uw: 0,
          rain: rain, sea: sea, gust: 16, alt: 40, land: 6, dark: dark, dawn: 0, cover: 0.5
        });
        const sum = mix.swell + mix.surf + mix.body + mix.hiss + mix.rainOpen + mix.patter;
        if (sum >= 0.95) hot++;
        for (const k of ['swell', 'surf', 'body', 'hiss', 'rainOpen', 'patter', 'wind', 'insect', 'nightLife']) {
          if (!(mix[k] >= 0) || !Number.isFinite(mix[k])) neg++;
        }
      }
    }
  }
}
check('ocean plus rain stays under 0.95 at the loud corner', hot === 0, hot + ' hot');
check('beds stay finite and non-negative', neg === 0, neg + ' bad');

const bad = wwAudioMix({ sea: NaN, rain: NaN, gust: NaN, shore: NaN });
check('non-finite input falls back to the clear trade', near(bad.seaHear, 1) && bad.swell >= 0 && Number.isFinite(bad.wind));

function line(name, sea, mix) {
  console.log(
    'LEVEL ' + name +
    ' sea ' + sea.toFixed(3) +
    ' hear ' + mix.seaHear.toFixed(3) +
    ' swell ' + mix.swell.toFixed(4) +
    ' surf ' + mix.surf.toFixed(4) +
    ' hiss ' + mix.hiss.toFixed(4) +
    ' night ' + (mix.nightHush != null ? mix.nightHush.toFixed(3) : '-') +
    ' life ' + (mix.nightLife != null ? mix.nightLife.toFixed(4) : '-')
  );
}
line('clear-beach', WW_SEA_REF, ident);
line('night-beach', WW_SEA_REF, night);
line('storm-beach', stormSea, storm);
line('storm-canopy', stormSea, canopy);
line('inland', WW_SEA_REF, inland);
console.log('LEVEL storm/clear swell ' + ratio.toFixed(4) + '  night/day swell ' + (night.swell / ident.swell).toFixed(4));

if (failed) {
  console.error('audio-mix-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('audio-mix-check passed');
