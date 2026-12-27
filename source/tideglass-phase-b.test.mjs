#!/usr/bin/env node
// TideGlass Phase B — coastal life density (gull loops, bait-ball, murmuration).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const birds = readFileSync(join(root, 'source/birds.js'), 'utf8');
const fish = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('Phase A gull rows remain; Phase B adds shoreLoop walk/fly', () => {
  assert.match(birds, /id: 'gull', role: 1/);
  assert.match(birds, /id: 'gull-walk', role: 2/);
  assert.match(birds, /shoreLoop: 1/);
  assert.match(birds, /maybeShoreLand/);
  assert.match(birds, /shoreVisit/);
  assert.match(birds, /a\.st === 9/);
});

test('swallow murmuration denser with sharper flock folds', () => {
  assert.match(birds, /id: 'swallow', role: 6, n: 42/);
  assert.match(birds, /sep: 1\.1, coh: 1\.35, ali: 1\.25/);
  assert.match(birds, /B\.role === 6/);
  assert.match(birds, /f\.face \+= Math\.sin\(this\.time \* 0\.55/);
});

test('fusilier bait-ball: cohesion + tangential spin under alarm', () => {
  assert.match(fish, /baitBall: 1/);
  assert.match(fish, /coh: 1\.45, ali: 1\.35/);
  assert.match(fish, /turn: 4\.2, sep: 0\.12/);
  assert.match(fish, /sp\.baitBall/);
  assert.match(fish, /spin = a0 \* 2\.8/);
});

test('chromis school cohesion raised for dense reef sheet', () => {
  assert.match(fish, /coh: 1\.45, ali: 0\.85, wag: 1, scull: 1, prey: 1/);
});

test('health-gate runs Phase B contract', () => {
  assert.match(health, /tideglass-phase-b\.test/);
});
