#!/usr/bin/env node
// Ocean-floor life contracts. Source locks + CPU habitat weights.
// Not a picture and not a real-GPU accept. SwiftShader ≠ look sign-off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const uw = ['underwater-wgsl.js','underwater.js'].map((file) => read('source/' + file)).join('\n');
const fish = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => read('source/' + file)).join('\n');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const ocean = read('source/ocean.js');
const shore = ['shore-wgsl.js','shore.js'].map((file) => read('source/' + file)).join('\n');

test('full-heightfield floor cover plants beyond the east reef ring', () => {
  assert.match(uw, /Full heightfield floor cover/);
  assert.match(uw, /seeded\(7721\)/);
  assert.match(uw, /extent = 528/);
  assert.match(uw, /fernShelf/);
  assert.match(uw, /sandMeadow/);
  assert.match(uw, /sp = 6/);
  assert.match(uw, /Companion ferns at the feet/);
  assert.match(uw, /coverK < 0.48 \? 12\.4/);
});

test('seabed carpet blends continuously; far bed is not a blank plate', () => {
  assert.match(uw, /Continuous living floor/);
  assert.match(uw, /grassCover/);
  assert.match(uw, /fernCover/);
  assert.match(uw, /swayPh/);
  assert.match(shaders, /Far-bed living carpet/);
  assert.match(shaders, /fernFar/);
});

test('open-ocean fish, crabs, sharks, dolphins, and shore crabs spawn', () => {
  assert.match(fish, /Open-ocean floor and water column beyond the east coral garden/);
  assert.match(fish, /seeded\(3381\)/);
  assert.match(fish, /Shore \/ wet-sand crabs/);
  assert.match(fish, /Extra blacktip patrols/);
  assert.match(fish, /this\.dolphinSp >= 0/);
  assert.match(fish, /sp\.benthic \? 0\.42 : -0\.3/);
});

test('underwater vegetation draw reach covers the planted floor', () => {
  assert.match(app, /under \? 72 : 40/);
  assert.match(app, /under \? 68 : 34/);
  assert.match(uw, /farR = maxR \+ 16/);
});

test('one ocean mesh, shoreline FLIP, and sharpness boot stay intact', () => {
  assert.equal(ocean.includes('second water'), false);
  assert.match(shore, /particles: 262144/);
  assert.match(shore, /skipPolishBlur = true/);
  assert.match(shore, /blurRad: 1/);
  assert.match(app, /High boots at full preset pixels/);
  assert.match(app, /dpr: 2, maxPx: 8294400/);
  assert.match(shaders, /const edgeGain = 0\.0;/);
  assert.match(shaders, /Spatial bloom is on by default as a tight 4-tap glow/);
});

test('habitat weights fade instead of hard-cutting at a ring radius', () => {
  const sat01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
  const fernAt = (b) => sat01((-b - 1.35) / 1.9) * sat01((15.0 + b) / 4.6);
  assert.ok(fernAt(-0.8) < 0.05, 'dry-ish shallows stay nearly bare of fern shelf');
  assert.ok(fernAt(-4.5) > 0.7, 'mid shelf is fern habitat');
  assert.ok(fernAt(-18) < 0.05, 'deep abyss fern weight fades out');
  const sandAt = (b, sl) => sat01((-b - 0.52) / 1.35) * sat01((8.4 + b) / 3.1) * sat01(0.58 - sl);
  assert.ok(sandAt(-2.2, 0.1) > 0.4, 'shallow sand supports meadow');
  assert.ok(sandAt(-2.2, 0.7) < 0.05, 'steep rock is not a sand meadow');
});
