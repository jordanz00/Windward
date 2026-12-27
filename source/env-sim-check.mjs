#!/usr/bin/env node
// Living-world env-sim read hooks. Locks the named surface over env.js so audio,
// wildlife, and future ecology share one weather/wind/TOD/humidity — not a second climate.
// Not a picture and not a discrete-GPU sign-off.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const ctx = { Math, Number, console };
vm.createContext(ctx);
vm.runInContext(read('source/env.js') + '\nglobalThis.env = env; globalThis.envWindAt = envWindAt;\n', ctx);
vm.runInContext(read('source/env-sim.js') + '\nglobalThis.envSim = envSim; globalThis.envSimHooks = envSimHooks; globalThis.envSimWindAt = envSimWindAt; globalThis.envSimCapture = envSimCapture; globalThis.envSimTempC = envSimTempC;\n', ctx);

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

const env = ctx.env;
const sim = ctx.envSimHooks();

check('schemaVersion is 2', sim.schemaVersion === 2);
check('hooks return the shared object', ctx.envSimHooks() === ctx.envSim);

env.hour = 15.8;
env.wx = 'clear';
env.cover = 0.08;
env.v[1] = 0.42;
env.mist = 0.1;
env.humid = 0.55;
env.wet = 0.2;
env.dew = 0.05;
env.haze = 0.3;
env.wx0 = 0.6;
env.wz0 = -0.8;
env.speed = 7.5;
env.gust = 0.7;
env.sea = 1.15;
env.night = 0.1;
env.expo = 0.9;
env.gnd = 0.85;
env.sun = [0.2, 0.55, 0.1];

check('rain mirrors env.v[1]', sim.rain === 0.42);
check('humid mirrors env.humid', sim.humid === 0.55);
check('hour mirrors env.hour', sim.hour === 15.8);
check('windX/Z mirror trades', sim.windX === 0.6 && sim.windZ === -0.8);
check('sea mirrors env.sea', sim.sea === 1.15);
check('cover mirrors env.cover', sim.cover === 0.08);
check('wx mirrors env.wx', sim.wx === 'clear');
check('sunY mirrors env.sun[1]', sim.sunY === 0.55);

const t = ctx.envSimTempC();
check('tempC is finite tropical', Number.isFinite(t) && t > 15 && t < 40, 't=' + t);

env.v[1] = 1;
env.night = 1;
env.sun = [0, -0.2, 0];
const cold = ctx.envSimTempC();
check('storm night is cooler than clear afternoon', cold < t, cold + ' vs ' + t);

env.wx0 = 1; env.wz0 = 0; env.speed = 6; env.gust = 0.5;
env.gustOff[0] = 0; env.gustOff[1] = 0;
const a = ctx.envSimWindAt(12.5, -4);
const b = ctx.envWindAt(12.5, -4);
check('envSimWindAt matches envWindAt', Math.abs(a - b) < 1e-12, a + ' vs ' + b);

const snap = ctx.envSimCapture();
const CAP_KEYS = [
  'schemaVersion', 'hour', 'wx', 'cover', 'rain', 'mist', 'humid', 'wet', 'dew', 'haze',
  'windX', 'windZ', 'speed', 'gust', 'sea', 'night', 'expo', 'gnd', 'sunY', 'tempC'
];
let captureOk = true;
for (const k of CAP_KEYS) {
  const live = sim[k];
  const got = snap[k];
  if (typeof live === 'number' ? Math.abs(got - live) >= 1e-12 : got !== live) {
    captureOk = false;
    console.error('FAIL capture≡live field ' + k + ' — ' + got + ' vs ' + live);
    failed++;
  }
}
check('capture ≡ live for all named fields', captureOk);
check('capture includes sunY', Object.prototype.hasOwnProperty.call(snap, 'sunY') && snap.sunY === sim.sunY);
const reused = ctx.envSimCapture(snap);
check('capture reuses out object', reused === snap);

// Mutate writer state; capture must track (no stale second clock).
env.hour = 6.25;
env.v[1] = 0.11;
env.cover = 0.91;
env.speed = 11.2;
env.sea = 1.4;
env.sun = [0.1, 0.33, -0.2];
const snap2 = ctx.envSimCapture();
check('post-mutate capture hour tracks', snap2.hour === 6.25 && snap2.hour === sim.hour);
check('post-mutate capture rain tracks', snap2.rain === 0.11 && snap2.rain === sim.rain);
check('post-mutate capture cover/speed/sea track',
  snap2.cover === sim.cover && snap2.speed === sim.speed && snap2.sea === sim.sea);
check('post-mutate capture sunY tracks', snap2.sunY === 0.33 && snap2.sunY === sim.sunY);
check('post-mutate tempC matches live', Math.abs(snap2.tempC - sim.tempC) < 1e-12);

const appSrc = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const birdsSrc = read('source/birds.js');
const insectsSrc = read('source/insects.js');
const fishSrc = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => read('source/' + file)).join('\n');
const buildSrc = read('source/build.mjs');
const envSimSrc = read('source/env-sim.js');

check('build manifests env-sim.js', buildSrc.includes("'env-sim.js'"));
check('app captures envSim once per frame', appSrc.includes('envSimCapture(envFrameSnap)'));
check('app audio reads frame snap / hooks', appSrc.includes('envFrameSnap || envSimHooks()'));
check('app wind uses envSimWindAt', appSrc.includes('envSimWindAt(camX, camZ)'));
check('birds flocks read envSimHooks', birdsSrc.includes('envSimHooks()'));
check('birds wind uses envSimWindAt', birdsSrc.includes('envSimWindAt(f.cx, f.cz)'));
check('birds have no bare envWindAt', !/\benvWindAt\s*\(/.test(birdsSrc));
check('insects levels read envSimHooks', insectsSrc.includes('envSimHooks()'));
check('insects levels read envFieldAt vigor', insectsSrc.includes('envFieldAt(') && insectsSrc.includes('field.vigor'));
check('insects wind uses envSimWindAt', insectsSrc.includes('envSimWindAt('));
check('insects have no bare envWindAt', !/\benvWindAt\s*\(/.test(insectsSrc));
check('insects rain not via opaque env.v[1]', !/wwWeatherDrop\(\s*env\.v\[1\]/.test(insectsSrc));
check('birds forest forage reads envFieldAt vigor', birdsSrc.includes('envFieldAt(') && birdsSrc.includes('field.vigor'));
const landSrc = read('source/land-animals.js');
check('land animals read envSimHooks', landSrc.includes('envSimHooks()'));
check('land animals wind uses envSimWindAt', landSrc.includes('envSimWindAt('));
check('land animals have no bare envWindAt', !/\benvWindAt\s*\(/.test(landSrc));
check('land animals forage reads envFieldAt vigor', landSrc.includes('envFieldAt(') && landSrc.includes('field.vigor'));
check('fish schools use envSimWindAt', fishSrc.includes('envSimWindAt(s.cx, s.cz)'));
check('fish speed via envSimHooks', fishSrc.includes('envSimHooks().speed'));
check('envFieldAt exposes vigor', envSimSrc.includes('vigor:') || envSimSrc.includes('vigor ='));
check('no parallel WEATHER table in env-sim', !envSimSrc.includes('const WEATHER'));
check('env-sim never writes env.v', !/env\.v\[\d+\]\s*=/.test(envSimSrc));

if (failed) {
  console.error('env-sim-check FAIL ' + failed);
  process.exit(1);
}
console.log('env-sim-check passed');
