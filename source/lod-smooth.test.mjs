// Smooth LOD handoffs: trees dissolve, near-shadow stays cliff-free, water packs continuously.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const wg = ['plant-mesh.js','world-gen.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

test('tree and palm cuts leave room for a long LOD handoff band', () => {
  assert.match(app, /makeTree\(sd, 0\), makeTree\(sd, 1\), makeTree\(sd, 2\), makeTreeCard\(sd, 8\.2, 5\.4/);
  assert.match(app, /makePalm\(sd, 0\), makePalm\(sd, 1\), makePalm\(sd, 2\), makeTreeCard\(sd, 9\.4, 6\.4/);
  assert.match(app, /\[220, 460, 820\]/);
  assert.match(app, /\[280, 560, 920\]/);
});

test('near-shadow no longer hard-switches small casters at 20 m', () => {
  assert.equal(wg.includes('dist < 20.0 ? 0 : coarser'), false);
  assert.match(wg, /Near-shadow collectors stay on the coarser caster list/);
  assert.match(wg, /let lod = coarser \+ \(cellBias > 0 \? cellBias : 0\)/);
});

test('plant dissolve uses a quintic band and cull rebuilds track the eye', () => {
  assert.match(wg, /u \* u \* u \* \(u \* \(u \* 6 - 15\) \+ 10\)/);
  assert.match(app, /eyeMove > 0\.16/);
  assert.match(app, /angMove > 0\.005/);
});

test('water mesh edge length eases continuously; FLIP remap hysteresis is wide', () => {
  assert.match(app, /edge = 0\.12 \+ 0\.18 \* u \* u \* \(3 - 2 \* u\)/);
  assert.match(shore, /dist > 55\.0 \|\| cosA < 0\.32/);
  assert.match(shore, /farFade = smoothstep\(360\.0, 140\.0, dist\)/);
});
