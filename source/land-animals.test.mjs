#!/usr/bin/env node
// Tropical land-animal contracts. Source locks + CPU habitat / gait wiring.
// Not a picture and not a real-GPU accept. SwiftShader ≠ look sign-off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const land = read('source/land-animals.js');
const birds = read('source/birds.js');
const insects = read('source/insects.js');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const build = read('source/build.mjs');
const ocean = read('source/ocean.js');
const shore = ['shore-wgsl.js','shore.js'].map((file) => read('source/' + file)).join('\n');
const fish = ['fish-mesh.js','fish.js','fish-wgsl.js'].map((file) => read('source/' + file)).join('\n');
const uw = ['underwater-wgsl.js','underwater.js'].map((file) => read('source/' + file)).join('\n');

test('six tropical land species with meshes, LOD, gait, and skin', () => {
  assert.match(land, /id: 'iguana'/);
  assert.match(land, /id: 'anole'/);
  assert.match(land, /id: 'gecko'/);
  assert.match(land, /id: 'agouti'/);
  assert.match(land, /id: 'mongoose'/);
  assert.match(land, /id: 'goat'/);
  assert.match(land, /function makeLandAnimal/);
  assert.match(land, /function landMeshes/);
  assert.match(land, /function LandLife/);
  assert.match(land, /fn landPlace/);
  assert.match(land, /fn landSkin/);
  assert.match(land, /@vertex fn vsLand/);
  assert.match(land, /@fragment fn fsLand/);
  assert.match(land, /LAND_LIMB/);
  assert.match(land, /coat: LAND_SCALE/);
  assert.match(land, /coat: LAND_FUR/);
  assert.match(land, /coat: LAND_HIDE/);
});

test('land animals pack after birds and draw in the scene pass', () => {
  assert.match(build, /land-animals\.js/);
  assert.match(shaders, /LAND_WGSL/);
  assert.match(app, /new LandLife\(world, q\)/);
  assert.match(app, /landLife\.update\(dt, time, camX, camY, camZ\)/);
  assert.match(app, /lazyPipe\('land', geoPL, 'vsLand', 'fsLand'/);
  assert.match(app, /needPipe\('land'\)/);
  assert.match(app, /landLife\.collect/);
});

test('birds.js and insects.js stay the existing flyers', () => {
  assert.match(birds, /function BirdLife/);
  assert.match(birds, /id: 'frigate'/);
  assert.match(insects, /function BugLife/);
  assert.equal(birds.includes('LandLife'), false);
  assert.equal(insects.includes('LandLife'), false);
  assert.equal(birds.includes('iguana'), false);
  assert.equal(insects.includes('iguana'), false);
});

test('ocean floor life, one ocean mesh, sharpness, and shoreline FLIP stay intact', () => {
  assert.match(uw, /Full heightfield floor cover/);
  assert.match(uw, /seeded\(7721\)/);
  assert.match(fish, /Open-ocean floor and water column beyond the east coral garden/);
  assert.match(fish, /seeded\(3381\)/);
  assert.equal(ocean.includes('second water'), false);
  assert.match(shore, /particles: 262144/);
  assert.match(shore, /skipPolishBlur = true/);
  assert.match(shore, /blurRad: 1/);
  assert.match(app, /High boots at full preset pixels/);
  assert.match(app, /dpr: 2, maxPx: 8294400/);
  assert.match(shaders, /const edgeGain = 0\.0;/);
  assert.match(shaders, /Spatial bloom is on by default as a tight 4-tap glow/);
});

test('habitat weights keep land animals off wet sand and prefer forest vigor', () => {
  const ctx = {
    Math, Number, Float32Array, Int32Array, console,
    mulberry32: (a) => () => 0.5,
    wwRegisterSpecies: (c, e) => e.length,
    wwWrapAngle: (a) => a,
    wwWeatherDrop: () => 0,
    wwInFrustum: () => true,
    wwBuildDraws: () => [],
    envSimHooks: () => ({ sunY: 0.6, hour: 14, rain: 0, speed: 4 }),
    envSimWindAt: () => 4,
    envFieldAt: () => ({ vigor: 0.7 }),
    fieldSample: () => 3,
    fieldSlope: () => 0.12,
    smooth01: (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(land, ctx);
  assert.equal(ctx.landHabitatScore(0.2, 0.1, 0.6, 'forest'), 0, 'wet sand is not land-animal ground');
  assert.ok(ctx.landHabitatScore(4.2, 0.12, 0.8, 'forest') > 0.4, 'humid forest holds agouti');
  assert.ok(ctx.landHabitatScore(4.2, 0.12, 0.15, 'forest') < ctx.landHabitatScore(4.2, 0.12, 0.8, 'forest'));
  assert.ok(ctx.landHabitatScore(5.0, 0.1, 0.2, 'open') > 0.3, 'open hillside holds goats');
  assert.equal(ctx.landHabitatScore(5.0, 0.9, 0.5, 'open'), 0, 'cliff slope is rejected');
  const life = new ctx.LandLife({ org: -560, span: 560, res: 2, data: new Float32Array(16) }, { birds: 8 });
  assert.ok(life.n >= 6, 'at least one animal per species');
  life.update(0.016, 8, 0, 6, 0);
  assert.ok(life.agents.some((a) => a.on), 'daylight places land animals');
});
