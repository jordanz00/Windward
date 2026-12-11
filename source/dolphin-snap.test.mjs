#!/usr/bin/env node
// Spinner pod: a school is spawned, the leap stays ballistic, contact follows a surface,
// and key 9 is a one-frame snap. No GPU.
import { readFileSync } from 'fs';
import vm from 'vm';

const fish = readFileSync(new URL('./fish.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const shaders = readFileSync(new URL('./shaders.js', import.meta.url), 'utf8');
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

check('digit 9 calls the snap', app.includes("e.code === 'Digit9'") && app.includes('goDolphins()'));
const fn = app.slice(app.indexOf('function goDolphins'), app.indexOf('function goSpot'));
check('snap is one frame', fn.includes('trip = null') && fn.includes('snapCamFeel()') && !fn.includes('goPlace') && !fn.includes('animate'));
check('scenic fly only with spacecam', fn.includes("setFlyMode(qstr.has('spacecam'))"));
check('pod is schooled', fish.includes('school(dsp,') || fish.includes('school(dolphinSp,'));
check('leap stays on wwBreachBallistic', fish.includes('wwBreachBallistic(st, dt, 9.8)'));
check('contact is offset by the surface', fish.includes('y: y - surf') && fish.includes('y = st.y + surf'));
check('species spin uses the fin channel', fish.includes('turns * 6.2832 / airT'));
check('shader rolls skin 95', fish.includes('spId == 95') && fish.includes('sin(in.i2.w)'));
check('cetacean pectorals are not clear film', fish.includes('sp.flukeH ? 0.35 : 1') && fish.includes('in.uv.x > 1.5 && sp != 95'));
check('the folded particle sheet is gone', app.includes('drawFluid') === false && shaders.includes('foldShore') === false);
check('no second water sheet', app.includes('encodeSSFR') === false);
check('shore splash spheres are not drawn', app.includes('shoreSim.drawSpray') === false && app.includes('shoreSim.drawDroplets') === false);

const ctx = { Math, Number, console };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./wildlife-core.js', import.meta.url), 'utf8'), ctx);
const wwBreachBallistic = ctx.wwBreachBallistic;
const surf = 0.34;
let y = surf - 0.4;
let vy = 4.2;
let crossed = false;
let at = 0;
for (let n = 0; n < 90; n++) {
  const st = { x: 10, y: y - surf, z: -4, vx: 2.2, vy: vy, vz: 0.4 };
  const hit = wwBreachBallistic(st, 1 / 60, 9.8);
  y = st.y + surf;
  vy = st.vy;
  if (hit.crossedUp) {
    crossed = true;
    at = y;
    break;
  }
}
check('splash meets the swell, not y = 0', crossed && Math.abs(at - surf) < 0.12, 'y=' + at.toFixed(3) + ' surf=' + surf);

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('dolphin snap ok');
