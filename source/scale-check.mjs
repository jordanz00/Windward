#!/usr/bin/env node
/**
 * Frame-rate scaler. Not part of the page, and not a GPU timing.
 *
 * Holds a hard ≥30 fps floor: pace first, then pixels; shorter sample
 * windows under the floor; unlock a failed fill-bound lock if still slow.
 * These are heuristics, not a claim that 30 fps was measured on a discrete GPU.
 *
 * Usage: node source/scale-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'source/scale.js'), 'utf8');
const ctx = { Math };
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'scale.js' });
const { wwScaleCreate, wwScaleStep, wwScaleSampleMs, WW_FPS_TARGET } = ctx;

let failed = 0;
function fail(msg) { failed++; console.error('FAIL', msg); }
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }
function near(a, b) { return Math.abs(a - b) < 1e-9; }

assert(WW_FPS_TARGET === 30, 'target is 30 fps');
assert(wwScaleSampleMs(22) === 300, 'under-floor window is 300 ms');
assert(wwScaleSampleMs(32) === 600, 'near-floor window is 600 ms');
assert(wwScaleSampleMs(45) === 1000, 'healthy window is 1 s');

const fresh = wwScaleCreate();
assert(fresh.scale === 1 && fresh.pace === 0 && fresh.lock === 0 && fresh.ceil === 1, 'starts at full picture');

{
  const s = wwScaleCreate();
  for (let i = 0; i < 8; i++) wwScaleStep(s, 60, i * 1000);
  assert(s.scale === 1 && s.pace === 0 && s.resize === 0 && s.lock === 0, '60 fps keeps every pass and every pixel');
}

{
  const s = wwScaleCreate();
  wwScaleStep(s, 29, 1000);
  assert(s.reason === 'pace-down' && s.pace === 1 && s.resize === 0 && s.scale === 1, 'first under-30 second sheds a pass, not pixels');
  wwScaleStep(s, 29, 2000);
  wwScaleStep(s, 29, 3000);
  assert(s.pace === 3 && s.scale === 1, 'pace stops at 3 before pixels move');
  wwScaleStep(s, 29, 4000);
  assert(s.reason === 'scale-down' && s.resize === 1 && near(s.scale, 0.74) && s.pace === 3, 'pixels drop only once pace is full');
}

{
  const s = wwScaleCreate();
  wwScaleStep(s, 16, 1000);
  assert(s.pace === 1 && s.resize === 1 && near(s.scale, 0.50) && s.reason === 'scale-down', 'a deep stall sheds a pass and cuts pixels together');
}

{
  const s = wwScaleCreate();
  s.pace = 3;
  wwScaleStep(s, 25, 1000);
  const cut = s.scale;
  assert(near(cut, 0.74) && s.prev === 25, '25 fps cuts by 0.74 and remembers the rate');
  wwScaleStep(s, 31, 2000);
  assert(s.reason === 'scale-down' && s.prev === 31, '31 fps is not a failed cut, so it may cut again');
  const mid = s.scale;
  wwScaleStep(s, 32, 3000);
  assert(s.reason === 'scale-undo' && s.lock === 1 && near(s.scale, cut) && s.resize === 1, 'a cut that stays under +4% at >=30 is undone and locked');
  assert(near(mid, cut * 0.84), 'the undone cut was the 0.84 step');
  wwScaleStep(s, 20, 4000);
  assert(s.lock === 0 && (s.reason === 'scale-unlock' || s.reason === 'scale-down'), 'a lock yields when still under 28');
}

{
  const s = wwScaleCreate();
  s.scale = 0.75;
  let rose = 0;
  for (let i = 1; i <= 5; i++) {
    wwScaleStep(s, 50, i * 1000);
    if (s.reason === 'scale-up') rose = i;
  }
  const climbed = Math.min(1, 0.75 / 0.86);
  assert(rose === 5 && s.resize === 1 && near(s.scale, climbed) && s.upAt === 5000, 'five fast seconds climb one pixel step');
  wwScaleStep(s, 30, 6000);
  assert(s.reason === 'scale-down' && near(s.ceil, s.scale), 'a cut within 6 s of a rise becomes the ceiling');
  const capped = s.ceil;
  s.pace = 0;
  s.good = 0;
  for (let i = 0; i < 5; i++) wwScaleStep(s, 50, 20000 + i * 1000);
  assert(s.scale <= capped + 1e-9 && s.reason !== 'scale-up', 'a later climb does not pass the ceiling');
}

{
  const s = wwScaleCreate();
  s.pace = 2;
  wwScaleStep(s, 55, 1000);
  wwScaleStep(s, 55, 2000);
  assert(s.pace === 2 && s.reason === 'pace-hold', 'two fast seconds hold the shed pass');
  wwScaleStep(s, 55, 3000);
  assert(s.reason === 'pace-up' && s.pace === 1 && s.undoPace === 2 && s.resize === 0, 'a third fast second gives one pass back as a trial');
  wwScaleStep(s, 30, 4000);
  assert(s.reason === 'pace-restore' && s.pace === 2 && s.floor === 2, 'a trial that falls under 34 is put back and floored');
  wwScaleStep(s, 50, 5000);
  wwScaleStep(s, 50, 6000);
  wwScaleStep(s, 50, 7000);
  assert(s.pace === 2 && s.floor === 2, 'the floor holds the pass while the rate is only 50');
  wwScaleStep(s, 60, 8000);
  wwScaleStep(s, 60, 9000);
  assert(s.floor === 0 && s.pace === 2 && s.reason === 'pace-hold', '60 fps clears the floor and still waits');
  wwScaleStep(s, 60, 10000);
  assert(s.reason === 'pace-up' && s.pace === 1, 'a third 60 fps window gives the pass back');
}

{
  const s = wwScaleCreate();
  for (let i = 0; i < 8; i++) wwScaleStep(s, 16, 1000 + i * 1000);
  assert(s.scale >= 0.40 - 1e-9, 'pixels do not go under 0.40');
  assert(s.pace === 3, 'pace does not go past 3');
}

{
  const s = wwScaleCreate();
  wwScaleStep(s, NaN, 0);
  wwScaleStep(s, 0, 0);
  assert(s.scale === 1 && s.pace === 0 && s.reason === 'skip', 'a bad window does not move the picture');
}

assert(failed === 0, failed ? failed + ' failed' : 'scale-check passed');
process.exit(failed ? 1 : 0);
