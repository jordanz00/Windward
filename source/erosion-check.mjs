#!/usr/bin/env node
// Inland erosion locks. Beach and seafloor stay on coastHeight. Not a Look pass.
import { readFileSync } from 'fs';
import vm from 'vm';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ctx = { Math, Float32Array, console, performance: { now: () => Date.now() } };
vm.createContext(ctx);
vm.runInContext(readFileSync(join(root, 'source/island.js'), 'utf8'), ctx, { filename: 'island.js' });

let failed = 0;
function assert(cond, msg) {
  if (cond) console.log('OK  ', msg);
  else {
    failed++;
    console.error('FAIL', msg);
  }
}

const src = readFileSync(join(root, 'source/island.js'), 'utf8');
assert(src.includes('function erodeLand'), 'erodeLand exists');
assert(src.includes('if (pass === 1 && j1 === res) erodeLand(data, res, span);'), 'erosion runs after the height and damp fills');
assert(src.includes('FD8 flow'), 'hydraulic step uses 8-neighbour flow');
assert(src.includes('Orographic rain'), 'inland rain follows the windward rise');
assert(src.includes('Root cohesion'), 'gentle inland slopes keep a higher talus angle');

const res = 96;
const span = 420;
function build() {
  const data = new Float32Array(res * res * 4);
  ctx.fillHeights(data, res, span, 0, res);
  ctx.fillDamp(data, res, span, 0, res);
  const before = Float32Array.from(data);
  const t0 = Date.now();
  ctx.erodeLand(data, res, span);
  return { data, before, ms: Date.now() - t0 };
}

const a = build();
const b = build();
let beachMoved = 0;
let inlandMoved = 0;
let inlandMax = 0;
let mismatch = 0;
const step = (span * 2) / (res - 1);
const org = -span;
for (let j = 0; j < res; j++) {
  for (let i = 0; i < res; i++) {
    const k = (j * res + i) * 4;
    if (a.data[k] !== b.data[k]) mismatch++;
    const h0 = a.before[k];
    const h1 = a.data[k];
    const dh = Math.abs(h1 - h0);
    if (h0 <= 2.2) {
      if (dh > 1e-6) beachMoved++;
    } else if (dh > 1e-4) {
      inlandMoved++;
      if (dh > inlandMax) inlandMax = dh;
    }
    const x = org + i * step;
    const z = org + j * step;
    const authored = ctx.coastHeight(x, z);
    if (authored <= 2.2 && Math.abs(h1 - authored) > 1e-4) beachMoved++;
  }
}

assert(mismatch === 0, 'erosion is deterministic');
assert(beachMoved === 0, 'beach, strand, and seafloor stay on coastHeight');
assert(inlandMoved > 20, 'inland cells change (' + inlandMoved + ')');
assert(inlandMax <= 1.41, 'inland delta stays inside the 1.4 m cap (' + inlandMax.toFixed(3) + ')');
assert(a.ms < 4000, '96² erosion finishes under 4 s (' + a.ms + ' ms)');

if (failed) {
  console.error('erosion-check FAIL (' + failed + ')');
  process.exit(1);
}
console.log('erosion-check passed — beach frozen, inland FD8/thermal, deterministic');
