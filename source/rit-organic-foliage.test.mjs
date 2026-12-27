#!/usr/bin/env node
// RIT organic foliage — denser forest, bole collision, organic trunk/crown, seed bank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const world = ['plant-mesh.js','world-gen.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('showcase forest density raised for RIT canopy mass', () => {
  assert.match(app, /forest: 3600/);
  assert.match(app, /forest: 2600/);
  assert.match(app, /palms: 300/);
  assert.match(app, /broad: 420/);
});

test('tree prototype bank is 36 seeds (6 per habit)', () => {
  const start = app.indexOf('const treeSeeds = [');
  const end = app.indexOf('];', start);
  const block = app.slice(start, end + 2).replace(/\/\/[^\n]*/g, '');
  const nums = block.match(/\b\d+\b/g) || [];
  assert.equal(nums.length, 36);
});

test('walk collision uses visual bole radius, not needle 0.03·tall', () => {
  assert.match(app, /boleK \* tall \* sy/);
  assert.doesNotMatch(app, /walkHits\.push\(x, z, 0\.03 \* tall\)/);
  assert.match(app, /Math\.max\(0\.26, 0\.32 \* psc\)/);
});

test('fly mode resolves basic trunk collision in canopy band', () => {
  assert.match(app, /camY < floor \+ 22/);
  assert.match(app, /walkFree\(camX, camZ, camY\)/);
});

test('makeTree has organic dual-kink trunk and denser sprays', () => {
  assert.match(world, /kink2 = \(0\.02 \+ rnd/);
  assert.match(world, /Compound S-curve/);
  assert.match(world, /Math\.min\(88, Math\.round\(2100/);
  assert.match(health, /rit-organic-foliage\.test/);
});
