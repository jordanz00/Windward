#!/usr/bin/env node
// Spinner pod: a school is spawned, the leap stays ballistic, contact follows a surface,
// and key 9 is a one-frame snap. No GPU.
import { readFileSync } from 'fs';
import vm from 'vm';

const fish = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => readFileSync(new URL('./' + file, import.meta.url), 'utf8')).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(new URL('./' + file, import.meta.url), 'utf8')).join('\n');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8')).join('\n');
let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

check('shift+digit 9 calls the dolphin snap', app.includes("e.code === 'Digit9'") && app.includes('goDolphins()') && app.includes('e.shiftKey) goDolphins()'));
check('digit 9 alone goes to the sea cave', app.includes('goSeaCave') && app.includes('applySpace(8,'));
const fn = app.slice(app.indexOf('function goDolphins'), app.indexOf('function goSpot'));
check('snap is one frame', fn.includes('trip = null') && fn.includes('snapCamFeel()') && !fn.includes('goPlace') && !fn.includes('animate'));
check('scenic fly only with spacecam', fn.includes("setFlyMode(qstr.has('spacecam'))"));
check('snap recenters the ripple domain', fn.includes('simOx = x - half') && fn.includes('ripClear = 1'));
check('pod is schooled', fish.includes('school(dsp,') || fish.includes('school(dolphinSp,'));
check('leap stays on wwBreachBallistic', fish.includes('wwBreachBallistic(st, dt, 9.8)'));
check('contact is offset by the surface', fish.includes('y: y - surf') && fish.includes('y = st.y + surf'));
check('species spin uses the fin channel', fish.includes('turns * 6.2832 / airT'));
check('shader rolls skin 95', fish.includes('spId == 95') && fish.includes('sin(in.i2.w)'));
check('cetacean pectorals are not clear film', fish.includes('sp.flukeH ? 0.35 : 1') && fish.includes('sp != 95 && sp != 97'));
check('the folded particle sheet is gone', app.includes('drawFluid') === false && shaders.includes('foldShore') === false);
check('SSFR encode is restored', app.includes('encodeSSFR') === true);
check('fine spray draws; droplet spheres stay off', app.includes('shoreSim.drawSpray') === true && app.includes('shoreSim.drawDroplets') === false);
check('exit and reentry emit multi-phase splash', fish.includes("emitBreachSplash(x, z, 'exit'") && fish.includes("emitBreachSplash(x, z, 'enter'"));
check('launch peels with exitPeel', fish.includes("emitBreachSplash(x, z, 'exitPeel'"));
check('splash slots feed the drops pass', shaders.includes('DROP_BREACH') && shaders.includes('F.splash[slot]') && app.includes('pass.draw(6, 384, 0, 90000)'));
check('ripple domain follows a splash', app.includes('simOx = sx - half') && app.includes('takeSplash'));
check('shore sphere instance band stays off', !app.includes('pass.draw(6, 2304, 0, 60000)'));
check('cruise is slower than the first pod', /cruise:\s*1\.4[0-9]/.test(fish));
check('first breach waits longer', fish.includes('18 + rnd() * 28'));
check('reentry cooldown is long', fish.includes('26 + 34 *'));
check('stroke coast swim is present', fish.includes('0.62 + 0.5 * stroke'));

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

// Multi-phase splash queue: reentry schedules delayed rings; sign encodes exit vs enter.
{
  const start = fish.indexOf('FishLife.prototype.emitBreachSplash = function');
  const end = fish.indexOf('FishLife.prototype.takeSplash = function');
  const body = fish.slice(start, end);
  const life = { splashes: [], _splashT: 10, splashEv: null, splashEvI: 0 };
  // eslint-disable-next-line no-new-func
  const ctor = new Function(`
    const FishLife = function () {};
    ${body}
    FishLife.prototype.splashAt = function (x, z, force, radius, delay) {
      this.splashes.push({ x: x, z: z, s: force, r: radius, ready: (this._splashT || 0) + (delay || 0) });
    };
    return FishLife;
  `);
  const FishLife = ctor();
  Object.setPrototypeOf(life, FishLife.prototype);
  life.emitBreachSplash(12, -4, 'enter', 1.8, 2.5, 0.4);
  const enterN = life.splashes.length;
  const enterF = Math.max(...life.splashes.map((s) => s.s));
  check('reentry queues a few ripple impulses', enterN >= 2 && enterN <= 4, 'n=' + enterN);
  check('reentry keeps a delayed ring', life.splashes.some((s) => s.ready > 10.05));
  check('reentry writes a positive splash slot', life.splashEv && life.splashEv[3] > 0, 'w=' + (life.splashEv && life.splashEv[3]));
  life.splashes.length = 0;
  life.emitBreachSplash(12, -4, 'exit', 1.8, 2.5, 0.4);
  const exitF = Math.max(...life.splashes.map((s) => s.s));
  const o = ((life.splashEvI - 1) % 8) * 4;
  check('exit writes a negative splash slot', life.splashEv[o + 3] < 0);
  check('reentry is softer than exit', enterF < exitF, 'enter=' + enterF.toFixed(2) + ' exit=' + exitF.toFixed(2));
}

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('dolphin snap ok');
