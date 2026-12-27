#!/usr/bin/env node
/**
 * ?perf drain and per-pass timestamp reads. Not a GPU time.
 *
 * A fulfilled queue wait under the cap is recorded.
 * A miss stores timeout and waitMs 0, so the cap cannot be quoted as GPU ms.
 * A 0 ns timestamp is unresolved, not a free frame.
 *
 * Usage: node source/perf-drain-check.mjs
 */
import { readFileSync } from 'fs';
import { createContext, runInContext } from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const drain = read('source/perf-drain.js');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');

let failed = 0;
function fail(msg) { failed++; console.error('FAIL', msg); }
function ok(msg) { console.log('OK  ', msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

const ctx = { console, Math, Number, BigInt };
ctx.globalThis = ctx;
createContext(ctx);
runInContext(drain, ctx, { filename: 'perf-drain.js' });
const grab = (expr) => runInContext(expr, ctx);

assert(grab('WW_PERF_DRAIN_CAP_MS') === 750, 'drain cap is 750 ms');

{
  const rec = grab('wwPerfWait(true, 12.5, WW_PERF_DRAIN_CAP_MS)');
  assert(rec.state === 'resolved' && rec.waitMs === 12.5, 'a 12.5 ms fulfillment is a resolved drain');
}
{
  const rec = grab('wwPerfWait(true, 0, 750)');
  assert(rec.state === 'resolved' && rec.waitMs === 0, 'a same-tick fulfillment is resolved, not missing');
}
{
  const rec = grab('wwPerfWait(true, 750, 750)');
  assert(rec.state === 'timeout' && rec.waitMs === 0, 'the cap itself is a timeout and stores 0, not 750');
}
{
  const rec = grab('wwPerfWait(false, 750, 750)');
  assert(rec.state === 'timeout' && rec.waitMs === 0, 'an unfulfilled wait stores 0, not the wall time');
}
{
  const rec = grab('wwPerfWait(true, 4000, 750)');
  assert(rec.state === 'timeout' && rec.waitMs === 0, 'a late fulfillment is not recorded as 4000 ms of GPU work');
}

assert(grab('wwPassMs(0n)') === null, '0 ns is unresolved');
assert(grab('wwPassMs(5000000n)') === 5, '5e6 ns is 5 ms');
assert(grab('wwPassMs(-1n)') === null, 'a negative delta is unresolved');
assert(grab('wwPassMs(20000000000n)') === null, 'a 20 s delta is unresolved');
assert(grab('wwPassMs(NaN)') === null, 'NaN is unresolved');

{
  const rec = grab('wwPassReads(["ocean","cloud","air"], [0n, 0n, 0n])');
  assert(rec.state === 'unresolved', 'all-zero pass queries are unresolved');
  assert(rec.passes.ocean === null && rec.passes.cloud === null && rec.passes.air === null, 'unresolved passes are null, not 0');
}
{
  const rec = grab('wwPassReads(["ocean","scene"], [8000000n, 0n])');
  assert(rec.state === 'partial' && rec.passes.ocean === 8 && rec.passes.scene === null, 'a mixed pair stays partial');
}
{
  const rec = grab('wwPassReads(["shadow","swap"], [1500000n, 2200000n])');
  assert(rec.state === 'resolved' && rec.passes.shadow === 1.5 && rec.passes.swap === 2.2, 'two finite passes resolve');
}
assert(grab('wwPassReads([], [])').state === 'idle', 'no stamps is idle, not a zero-cost frame');

assert(app.includes('wwPerfWait(resolved, performance.now() - tGpu0, WW_PERF_DRAIN_CAP_MS)'), 'app.js paces ?perf through wwPerfWait');
assert(app.includes("takePass('ocean')"), 'ocean stamps go through the existing encode argument');
assert(app.includes("armPass(shadowPass, 'shadow')"), 'shadow pass is stamped in app.js');
assert(app.includes("armPass(cloudPass, 'cloud')"), 'cloud pass is stamped in app.js');
assert(app.includes("armPass(airPass, 'air')"), 'air pass is stamped in app.js');
assert(app.includes('wwPassReads(names, deltas)'), 'pass reads go through wwPassReads');
assert(app.includes("window.__passGpuState === 'pending'") && app.includes("window.__passGpuState = 'unresolved'"), 'a drain timeout does not leave pass queries pending');
assert(!/onSubmittedWorkDone\(\)\.then\(\(\) => \{\s*window\.__gpuWaitMs = performance\.now\(\)/.test(app), 'the unbounded drain assignment is gone');

if (failed) {
  console.error(`${failed} perf-drain assertion(s) failed`);
  process.exit(1);
}
console.log('perf-drain-check passed — timeout is not a GPU time');
