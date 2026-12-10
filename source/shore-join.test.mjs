// The shoreline crash is the one water mesh. The solver moves those vertices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shader = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const app = readFileSync(join(root, 'source/app.js'), 'utf8');

test('the drawn water folds the shore wave and the solver surface', () => {
  assert.match(shader, /fn foldShore\(w: vec3<f32>, xz: vec2<f32>\)/);
  assert.match(shader, /w = foldShore\(w, p\)/);
  assert.match(shader, /islandShoreWave\(xz, coast\)/);
  assert.match(shader, /o\.y = mix\(o\.y, sh\.eta, meet\)/);
  assert.match(shader, /sh\.vel \* meet \* 0\.08/);
});

test('the second sheet stays unshaded and the shore pipelines stay uncompiled', () => {
  assert.match(shader, /@fragment fn fsFluidShade/);
  assert.equal(/pipe\('fluidShade'/.test(app), false);
  assert.equal(app.includes('encodeSSFR'), false);
  assert.equal(/pipe\('shore'/.test(app), false);
  assert.equal(/pipe\('breaker'/.test(app), false);
  assert.match(app, /shoreSim\.drawFluid\(pass, geoNow\)/);
});

test('solver foam is drawn on the same water', () => {
  assert.match(shader, /foam = max\(foam, sh\.foam \* holeGate/);
});
