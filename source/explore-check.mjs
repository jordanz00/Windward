#!/usr/bin/env node
// Control response for walk / swim / fly, and the phone look/move split.
// No GPU. `--viewport` also measures the shipped stylesheet in headless Chrome.
// Usage: node source/explore-check.mjs [--viewport]
import { readFileSync, rmSync } from 'fs';
import { createServer } from 'http';
import { spawn } from 'child_process';
import vm from 'vm';

const ctx = { Math, Number, console };
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('./explore.js', import.meta.url), 'utf8'), ctx);

const {
  wwTouchZone, wwStick, wwLookDelta, wwTouchSample, wwWish, wwApproach, wwApproachAng,
  wwLookRate, wwApproachToward, wwDive, wwLane,
} = ctx;
const exploreSrc = readFileSync(new URL('./explore.js', import.meta.url), 'utf8');
function constNum(name) {
  const m = exploreSrc.match(new RegExp('const\\s+' + name + '\\s*=\\s*([0-9.]+)'));
  return m ? Number(m[1]) : NaN;
}
const WW_LOOK_SMOOTH = constNum('WW_LOOK_SMOOTH');
const WW_MOVE_SMOOTH = constNum('WW_MOVE_SMOOTH');
const WW_WALK_ACCEL = constNum('WW_WALK_ACCEL');
const WW_WALK_DECEL = constNum('WW_WALK_DECEL');
const WW_FLY_ACCEL = constNum('WW_FLY_ACCEL');
const WW_FLY_DECEL = constNum('WW_FLY_DECEL');

let failed = 0;
function check(name, cond, detail) {
  if (cond) console.log('ok  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
}

const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(new URL('./' + file, import.meta.url), 'utf8')).join('\n');
const css = readFileSync(new URL('./ui.css', import.meta.url), 'utf8');
const build = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');

check('app uses the shared wish', app.includes('wwWish(') && app.includes('wwTouchSample(') && app.includes('wwDive(') && app.includes('wwApproach('));
check('app eases look and view eye', app.includes('wwApproachAng(') && app.includes('WW_LOOK_SMOOTH') && app.includes('WW_MOVE_SMOOTH') && app.includes('snapCamFeel('));
check('app uses adaptive look + dual vel', app.includes('wwLookRate(') && app.includes('wwApproachToward(') && app.includes('WW_WALK_ACCEL') && app.includes('WW_FLY_DECEL'));
check('a touch no longer walks by itself', !app.includes('touchN >= 1') && !app.includes('touchN >= 2'));
check('phone look is not the old 1.4 pixel scale', !app.includes('touchLY) * 1.4'));
check('stylesheet has a 44px target', css.includes('min-height: 44px') && css.includes('touch-action: manipulation'));
check('reduced motion drops the fades', css.includes('prefers-reduced-motion: reduce') && css.includes('transition: none'));
check('depth buttons are in the page shell', build.includes('id="sinkbtn"') && build.includes('id="risebtn"') && build.includes("file: 'explore.js'"));

// Zones. The boundary belongs to look, so a finger on the split does not walk.
check('left of the split moves', wwTouchZone(0.38 * 390 - 0.01, 390) === 'move');
check('split and the right side look', wwTouchZone(0.38 * 390, 390) === 'look' && wwTouchZone(300, 390) === 'look');
check('a bad width looks and does not walk', wwTouchZone(10, 0) === 'look' && wwTouchZone(NaN, 390) === 'look');

// Stick. First sample is the wish: no extra filter.
const dead = wwStick(0, -10);
check('10px is inside the dead zone', dead.x === 0 && dead.z === 0 && dead.sprint === 0);
const nudge = wwStick(0, -20);
check('20px forward is a walk, not a run', nudge.z > 0.05 && nudge.z < 0.4 && nudge.sprint === 0 && nudge.x === 0);
const full = wwStick(0, -72);
check('72px forward is full and sprints', Math.abs(full.z - 1) < 1e-9 && full.sprint === 1);
const sprintOn = wwStick(0, -56);
const sprintOff = wwStick(0, -40);
check('sprint starts between 40px and 56px', sprintOff.sprint === 0 && sprintOn.sprint === 1 && sprintOn.z > sprintOff.z);
const over = wwStick(0, -200);
check('a long drag stays at length 1', Math.abs(over.z - 1) < 1e-9 && over.sprint === 1);
check('a bad sample is zero', wwStick(NaN, 4).mag === 0 && wwStick(1, Infinity).z === 0);

// Look and move do not share a sample.
const looked = wwTouchSample('look', 160, 40);
check('160px look turns 90 degrees and does not move', Math.abs(looked.yaw - Math.PI / 2) < 1e-12 && looked.x === 0 && looked.z === 0 && looked.sprint === 0);
const moved = wwTouchSample('move', 0, -72);
check('a full stick does not turn', moved.yaw === 0 && moved.pitch === 0 && Math.abs(moved.z - 1) < 1e-9);
const mouse = wwLookDelta(100, 50, true);
check('mouse gain is still 0.00215 rad/px', Math.abs(mouse.yaw - 0.215) < 1e-12 && Math.abs(mouse.pitch - -0.1075) < 1e-12);
const oldTouchDeg = (160 * 1.4 * 0.00215) * 180 / Math.PI;
const newTouchDeg = looked.yaw * 180 / Math.PI;
check('a phone swipe turns further than the old pixel scale', newTouchDeg > oldTouchDeg * 2);

// Keyboard wish matches the previous always-unit walk and the fly add.
function oldWalk(yaw, forward, back, left, right) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw);
  let x = fx * (forward - back) + rx * (right - left);
  let z = fz * (forward - back) + rz * (right - left);
  const h = Math.hypot(x, z);
  if (h > 1e-6) { x /= h; z /= h; }
  return { x, z };
}
function oldFly(yaw, pitch, forward, back, left, right, rise, sink) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw);
  const along = forward - back, side = right - left, cp = Math.cos(pitch);
  let x = fx * cp * along + rx * side;
  let y = Math.sin(pitch) * along;
  let z = fz * cp * along + rz * side;
  const L = Math.hypot(x, y, z);
  if (L > 1) { x /= L; y /= L; z /= L; }
  if (rise) y += 1;
  if (sink) y -= 1;
  return { x, y, z };
}
let walkDiff = 0, flyDiff = 0, nKeys = 0;
const keys = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1], [1, 0, 1, 0], [1, 1, 0, 0]];
for (let deg = 0; deg < 360; deg += 15) {
  const yaw = deg * Math.PI / 180;
  for (const k of keys) {
    const a = oldWalk(yaw, k[0], k[1], k[2], k[3]);
    const b = wwWish(yaw, 0, k[0], k[1], k[2], k[3], 0, 0, false, false, false);
    walkDiff = Math.max(walkDiff, Math.abs(a.x - b.x), Math.abs(a.z - b.z));
    for (const pitch of [-0.6, 0, 0.4, 1.1]) {
      for (const extra of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const c = oldFly(yaw, pitch, k[0], k[1], k[2], k[3], extra[0], extra[1]);
        const d = wwWish(yaw, pitch, k[0], k[1], k[2], k[3], 0, 0, true, extra[0], extra[1]);
        flyDiff = Math.max(flyDiff, Math.abs(c.x - d.x), Math.abs(c.y - d.y), Math.abs(c.z - d.z));
        nKeys++;
      }
    }
  }
}
check('key walk matches the old unit wish', walkDiff < 1e-9, 'max ' + walkDiff);
check('key fly matches the old Space/Q add', flyDiff < 1e-9, 'max ' + flyDiff + ' n ' + nKeys);
const half = wwWish(0, 0, 0, 0, 0, 0, 0, 0.5, false, false, false);
check('a half stick stays half', Math.abs(half.x) < 1e-12 && Math.abs(half.z + 0.5) < 1e-12);
const both = wwWish(0, 0, 1, 0, 0, 0, 0, 1, false, false, false);
check('key plus stick does not exceed length 1', Math.abs(Math.hypot(both.x, both.z) - 1) < 1e-9);

// Approach time. 63.2% of a step is 1/rate seconds. The frame clock is 1/60.
function framesTo(rate) {
  const frac = 1 - Math.exp(-1);
  let v = 0, n = 0;
  while (v < frac - 1e-12 && n < 10000) {
    v = wwApproach(v, 1, rate, 1 / 60);
    n++;
  }
  return { n, ms: n * 1000 / 60, closed: 1000 / rate, v };
}
const land = framesTo(WW_WALK_ACCEL), swim = framesTo(5), fly = framesTo(WW_FLY_ACCEL);
check('land reaches 63% on the closed-form frame', Math.abs(land.ms - land.closed) <= 1000 / 60 + 1e-6, JSON.stringify(land));
check('swim reaches 63% on the closed-form frame', Math.abs(swim.ms - swim.closed) <= 1000 / 60 + 1e-6, JSON.stringify(swim));
check('fly reaches 63% on the closed-form frame', Math.abs(fly.ms - fly.closed) <= 1000 / 60 + 1e-6, JSON.stringify(fly));
check('the stick itself adds no lag', wwStick(0, -72).z === 1 && wwApproach(0, 1, WW_WALK_ACCEL, 0) === 0);
check('a bad approach does not invent speed', wwApproach(NaN, 1, WW_WALK_ACCEL, 0.016) === 0 && wwApproach(0.2, 1, 0, 0.016) === 0.2);
check('look and move smooth rates are set', /WW_LOOK_SMOOTH\s*=\s*24/.test(exploreSrc) && /WW_MOVE_SMOOTH\s*=\s*16/.test(exploreSrc));
check('yaw approach helper is exported', typeof wwApproachAng === 'function');
const turn = wwApproachAng(0, Math.PI * 0.5, WW_LOOK_SMOOTH, 1 / WW_LOOK_SMOOTH);
check('yaw approach reaches ~63% in 1/rate s', Math.abs(turn - Math.PI * 0.5 * (1 - Math.exp(-1))) < 1e-12);
// From +3 toward -3 the short arc is +0.28 rad, not −6.
const wrap = wwApproachAng(3, -3, WW_LOOK_SMOOTH, 1 / 60);
check('yaw approach takes the short turn', wrap > 3 && wrap < 3.3);
check('look rate helpers export', typeof wwLookRate === 'function' && typeof wwApproachToward === 'function');
const softLook = wwLookRate(0, 0.05, WW_LOOK_SMOOTH);
const hardLook = wwLookRate(0, 0.55, WW_LOOK_SMOOTH);
check('micro-aim look stays near base', softLook >= WW_LOOK_SMOOTH && softLook < WW_LOOK_SMOOTH * 1.05);
check('hard flick look boosts catch-up', hardLook > softLook * 1.4 && hardLook <= WW_LOOK_SMOOTH * (1 + 0.85) + 1e-9);
const coast = wwApproachToward(4, 0, WW_WALK_ACCEL, WW_WALK_DECEL, 1 / 60);
const push = wwApproachToward(0, 4, WW_WALK_ACCEL, WW_WALK_DECEL, 1 / 60);
const coastFast = wwApproach(4, 0, WW_WALK_ACCEL, 1 / 60);
check('coast uses softer decel than accel', Math.abs(4 - coast) < Math.abs(4 - coastFast) - 1e-9);
check('push uses accel toward wish', Math.abs(push - wwApproach(0, 4, WW_WALK_ACCEL, 1 / 60)) < 1e-12);
check('smooth constants stay positive', WW_LOOK_SMOOTH > 0 && WW_MOVE_SMOOTH > 0 && WW_WALK_DECEL < WW_WALK_ACCEL && WW_FLY_DECEL < WW_FLY_ACCEL);

// Dive rates, including the cap and the shallow relax.
check('dive down 0.5s from rest', Math.abs(wwDive(0, 0.5, true, false) - 0.8) < 1e-12);
check('dive caps at 6m', wwDive(5.5, 1, true, false) === 6);
check('rise from 1m in 0.5s reaches the surface', wwDive(1, 0.5, false, true) === 0);
check('a shallow dive eases off', Math.abs(wwDive(0.5, 1, false, false) - 0.15) < 1e-12);
check('a deep dive holds until a button', wwDive(0.9, 1, false, false) === 0.9);
check('down wins when both are held', Math.abs(wwDive(0, 0.25, true, true) - 0.4) < 1e-12);

// Lanes a thumb can actually use. 240px is under the 96px move lane.
const phones = [[390, 844, 44], [844, 390, 44], [320, 568, 88]];
for (const [w, h, bar] of phones) {
  const lane = wwLane(w, h, bar);
  check(w + 'x' + h + ' lane', lane.ok, JSON.stringify(lane));
}
const narrow = wwLane(240, 400, 44);
check('240px is under the move lane', !narrow.ok && narrow.moveW < 96);

const summary = 'land ' + land.closed.toFixed(1) + 'ms (frame ' + land.n + '), swim ' + swim.closed.toFixed(1)
  + 'ms (frame ' + swim.n + '), fly ' + fly.closed.toFixed(1) + 'ms (frame ' + fly.n
  + ') at 60Hz; stick 0ms; look 160px ' + oldTouchDeg.toFixed(1) + 'deg -> ' + newTouchDeg.toFixed(1) + 'deg';

async function viewport() {
  const cssText = readFileSync(new URL('./ui.css', import.meta.url), 'utf8');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${cssText}</style></head><body class="studio playing">
<div id="chrome"><div id="chromebar"><div class="grp">
<button id="placebtn" type="button">Places</button>
<button id="walkbtn" type="button" aria-pressed="true">Walk</button>
<button id="flybtn" type="button">Fly</button>
<button id="sinkbtn" type="button">Down</button>
<button id="risebtn" type="button">Up</button>
<button id="watchbtn" type="button">Watch</button>
</div></div></div>
<div id="hint" class="show">Drag the left side to move.</div>
</body></html>`;
  const server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  const debugPort = 9400 + (process.pid % 200);
  const profile = `/tmp/ww-explore-chrome-${process.pid}`;
  const chrome = spawn('google-chrome', [
    '--headless=new',
    '--disable-gpu',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: 'ignore' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ver = null;
  for (let i = 0; i < 40; i++) {
    try {
      ver = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
      break;
    } catch {
      await sleep(150);
    }
  }
  if (!ver) {
    chrome.kill('SIGKILL');
    server.close();
    throw new Error('headless Chrome did not open a DevTools port');
  }
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const data = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
  });
  const send = (method, params, sessionId) => new Promise((res) => {
    const id = ++seq;
    pending.set(id, res);
    const payload = { id, method };
    if (params) payload.params = params;
    if (sessionId) payload.sessionId = sessionId;
    ws.send(JSON.stringify(payload));
  });
  try {
    const measure = `(() => {
      const b = document.getElementById('walkbtn').getBoundingClientRect();
      const bar = document.getElementById('chrome').getBoundingClientRect();
      const hint = getComputedStyle(document.getElementById('hint'));
      return {
        h: b.height, w: b.width, barH: bar.height,
        lane: innerWidth * 0.38, free: innerHeight - bar.height,
        coarse: matchMedia('(pointer: coarse)').matches,
        reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
        hintProp: hint.transitionProperty,
      };
    })()`;
    const shoot = async (width, height, coarse, reduce) => {
      const target = await send('Target.createTarget', { url: 'about:blank' });
      const attached = await send('Target.attachToTarget', { targetId: target.result.targetId, flatten: true });
      const session = attached.result.sessionId;
      await send('Page.enable', undefined, session);
      await send('Runtime.enable', undefined, session);
      await send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: coarse,
      }, session);
      await send('Emulation.setTouchEmulationEnabled', { enabled: coarse, maxTouchPoints: coarse ? 5 : 0 }, session);
      const features = [
        { name: 'pointer', value: coarse ? 'coarse' : 'fine' },
        { name: 'any-pointer', value: coarse ? 'coarse' : 'fine' },
        { name: 'hover', value: coarse ? 'none' : 'hover' },
        { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' },
      ];
      await send('Emulation.setEmulatedMedia', { media: 'screen', features }, session);
      await send('Page.navigate', { url: `http://127.0.0.1:${port}/` }, session);
      let box = null;
      for (let i = 0; i < 30; i++) {
        await sleep(50);
        const ev = await send('Runtime.evaluate', { expression: measure, returnByValue: true }, session);
        box = ev.result && ev.result.result ? ev.result.result.value : null;
        if (box && box.h > 0) break;
      }
      await send('Target.closeTarget', { targetId: target.result.targetId });
      return box;
    };
    const phone = await shoot(390, 844, true, false);
    const land = await shoot(844, 390, true, false);
    const desk = await shoot(1280, 800, false, false);
    const still = await shoot(390, 844, true, true);
    console.log('viewport ' + JSON.stringify({ phone, land, desk, still }));
    check('390x844 button is at least 44px', phone && phone.h >= 44, JSON.stringify(phone));
    check('390x844 leaves a move lane and a 160px swipe', phone && phone.lane >= 96 && phone.free >= 160, JSON.stringify(phone));
    check('844x390 landscape button is at least 44px', land && land.h >= 44 && land.free >= 160, JSON.stringify(land));
    check('1280 desktop button stays under 44px', desk && desk.h > 0 && desk.h < 44 && desk.coarse === false, JSON.stringify(desk));
    check('reduced motion removes the hint fade', still && still.reduce === true && still.hintProp === 'none', JSON.stringify(still));
  } finally {
    ws.close();
    chrome.kill('SIGKILL');
    server.close();
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

if (process.argv.includes('--viewport')) {
  try {
    await viewport();
  } catch (e) {
    failed++;
    console.error('FAIL viewport — ' + (e && e.message ? e.message : e));
  }
}

if (failed) {
  console.error('explore-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log(summary);
