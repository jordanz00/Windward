#!/usr/bin/env node
// Coherent vegetation wind. CPU mirror of the gust the shader bends plants with.
// Not a picture and not a discrete-GPU sign-off.
import { readFileSync } from 'fs';
import vm from 'vm';

const ctx = { Math, Number, console };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./env.js', import.meta.url), 'utf8') + '\nglobalThis.env = env; globalThis.envWindAt = envWindAt; globalThis.envCrownShift = envCrownShift; globalThis.envGustLean = envGustLean;\n', ctx);

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

const env = ctx.env;
env.wx0 = 1;
env.wz0 = 0;
env.speed = 6;
env.gust = 0.5;
env.gustOff[0] = 0;
env.gustOff[1] = 0;

function oldWind(x, z) {
  const f = Math.fround;
  const px = f(f(x) - f(env.gustOff[0])), pz = f(f(z) - f(env.gustOff[1]));
  const n2 = (qx, qz) => {
    qx = f(qx); qz = f(qz);
    const ix = Math.floor(qx), iz = Math.floor(qz);
    const fx = f(qx - ix), fz = f(qz - iz);
    const ux = f(f(fx * fx) * f(3 - f(2 * fx))), uz = f(f(fz * fz) * f(3 - f(2 * fz)));
    const h = (hx, hz) => {
      const s = f(0.1031), c = f(33.33);
      let ax = f(f(hx) * s) % 1, ay = f(f(hz) * s) % 1;
      if (ax < 0) ax += 1;
      if (ay < 0) ay += 1;
      ax = f(ax); ay = f(ay);
      let az = ax;
      const d = f(f(f(ax * f(ay + c)) + f(ay * f(az + c))) + f(az * f(ax + c)));
      ax = f(ax + d); ay = f(ay + d); az = f(az + d);
      let r = f(f(ax + ay) * az) % 1;
      if (r < 0) r += 1;
      return f(r);
    };
    const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
    const ab = f(a + f((b - a) * ux)), cd = f(c + f((d - c) * ux));
    return f(ab + f((cd - ab) * uz));
  };
  const g = n2(f(px * f(0.018)), f(pz * f(0.018))) * 0.6 + n2(f(f(px * f(0.07)) + 7), f(f(pz * f(0.07)) + 3)) * 0.4;
  return env.speed * (1 + (g * g * 2.6 - 0.7) * env.gust);
}

for (const p of [[0, 0], [12.5, -4], [80, 30], [-40, 18]]) {
  const a = ctx.envWindAt(p[0], p[1]), b = oldWind(p[0], p[1]);
  check('wind speed unchanged at ' + p.join(','), Math.abs(a - b) < 1e-4, a + ' vs ' + b);
}

const t = 12;
const here = ctx.envCrownShift(0, 0, 8, 1, 0.8, 1, t, 0.2);
const beside = ctx.envCrownShift(0, 5, 8, 1, 0.8, 1, t, 0.2);
const dot = here[0] * beside[0] + here[2] * beside[2];
const na = Math.hypot(here[0], here[2]), nb = Math.hypot(beside[0], beside[2]);
check('crosswind neighbours lean together', na > 0.01 && nb > 0.01 && dot / (na * nb) > 0.9, 'cos ' + (dot / (na * nb)).toFixed(3));

const down = ctx.envCrownShift(90, 0, 8, 1, 0.8, 1, t, 0.2);
check('a crest downwind is not the same lean', Math.hypot(down[0] - here[0], down[2] - here[2]) > 0.015);

const full = ctx.envGustLean(10, 4, 8, 0.8, 7, 0.3, t, 1);
const far = ctx.envGustLean(10, 4, 8, 0.8, 7, 0.3, t, 0);
check('dropping the short crest changes the lean', Math.hypot(full[0] - far[0], full[1] - far[1]) > 1e-4);
check('the swell remains when the crest is dropped', Math.hypot(far[0], far[1]) > 1e-4);

const later = ctx.envCrownShift(0, 0, 8, 1, 0.8, 1, t + 4, 0.2);
check('the gust moves', Math.hypot(later[0] - here[0], later[2] - here[2]) > 0.01);

const wgsl = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8')).join('\n');
check('leaf F0 stays 0.007', wgsl.includes('vec3<f32>(0.007)'));
check('leaf spec stays 0.04', wgsl.includes('mix(2.15, 0.04, leafK)'));
check('crown gloss stays off', wgsl.includes('crownGloss = 0.0'));
check('grass and its shadow share grassGust', (wgsl.match(/grassGust\(/g) || []).length >= 3);
check('private plant clocks are gone', !wgsl.includes('id * 40.0') && !wgsl.includes('id * 50.0'));

if (failed) {
  console.error('wind-check FAIL ' + failed);
  process.exit(1);
}
console.log('wind-check passed');
