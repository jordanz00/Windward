#!/usr/bin/env node
// TideGlass Phase C megafauna + Phase D cave-pocket begin contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fish = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const island = readFileSync(join(root, 'source/island.js'), 'utf8');
const uw = ['underwater-wgsl.js','underwater.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');
const brief = readFileSync(join(root, 'docs/agent-system/briefs/2026-12-16-tideglass-phase-d-cave.md'), 'utf8');

test('Phase C: reef manta + humpback pass register at catalog tail', () => {
  assert.match(fish, /name: 'reef manta'/);
  assert.match(fish, /skinId: 96/);
  assert.match(fish, /name: 'humpback pass'/);
  assert.match(fish, /skinId: 97/);
  assert.match(fish, /registerTideglassMega/);
  assert.match(fish, /this\.mantaSp/);
  assert.match(fish, /this\.whaleSp/);
});

test('Phase C: turtle Ostional crawl on wet sand', () => {
  assert.match(fish, /shoreCrawl: 1/);
  assert.match(fish, /S\[S\.length - 1\]\.crawl = true/);
  assert.match(fish, /sp\.shoreCrawl/);
});

test('Phase C skins + cetacean flipper exclusion for whale', () => {
  assert.match(fish, /sp == 96/);
  assert.match(fish, /sp == 97/);
  assert.match(fish, /sp != 95 && sp != 97/);
});

test('Phase D: heightfield pocket + UW god-rays; enterable cave is deferred mesh', () => {
  assert.match(island, /TideGlass Phase D/);
  assert.match(island, /const oculus/);
  assert.match(island, /CX=202/);
  assert.match(uw, /sea-cave silhouette pocket/);
  assert.match(uw, /dt \* 0\.048 \* \(1\.0 \+ 0\.58 \* caveK\)/);
  assert.match(uw, /p\.x - 204\.0/);
  assert.match(brief, /enterable cave/i);
  assert.match(brief, /sea-cave\.js/);
  assert.match(brief, /UNVERIFIED/);
});

test('health-gate runs Phase C/D contract', () => {
  assert.match(health, /tideglass-phase-cd\.test/);
});
