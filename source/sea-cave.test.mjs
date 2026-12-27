#!/usr/bin/env node
// TideGlass enterable sea cave — mesh, camera volume, oculus light, mouth splash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cave = readFileSync(join(root, 'source/sea-cave.js'), 'utf8');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const build = readFileSync(join(root, 'source/build.mjs'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('deferred sea-cave module is packed', () => {
  assert.match(build, /ww-deferred-sea-cave/);
  assert.match(build, /sea-cave\.js/);
  assert.match(app, /ww-deferred-sea-cave/);
  assert.match(app, /__wwSeaCave/);
});

test('cave chamber has oculus openings and seaward mouth', () => {
  assert.match(cave, /oculi/);
  assert.match(cave, /TAG_CEIL = 42/);
  assert.match(cave, /Thick entrance throat/);
  assert.match(cave, /MOUTH_X/);
  assert.match(cave, /__seaCave/);
});

test('camera uses cave floor/ceiling volume', () => {
  assert.match(app, /cave\.floorAt\(camX, camZ\)/);
  assert.match(app, /caveCeil/);
  assert.match(app, /caveFly\.ceilAt/);
});

test('mouth wash splash + interior oculus splash + ?cave snap', () => {
  assert.match(app, /sc\.splash/);
  assert.match(app, /interiorSplash/);
  assert.match(app, /fishLife\.splashAt/);
  assert.match(app, /emitBreachSplash/);
  assert.match(app, /qstr\.has\('cave'\)/);
  assert.match(cave, /interiorSplash/);
  assert.match(cave, /THROAT/);
  assert.match(cave, /light tubes/);
});

test('Places key 9 snaps to sea-cave beauty framing', () => {
  assert.match(app, /function goSeaCave/);
  assert.match(app, /applySpace\(8,/);
  assert.match(app, /Digit9/);
  assert.match(cave, /beauty:/);
  assert.match(cave, /r: 2\.45/);
  const places = readFileSync(join(root, 'source/places-data.js'), 'utf8');
  assert.match(places, /title: 'Sea Cave'/);
  assert.match(places, /cave: 1/);
  assert.match(places, /goSeaCave/);
});

test('shader oculus shafts on cave tags 40–43', () => {
  assert.match(shaders, /tag >= 40 && tag <= 43/);
  assert.match(shaders, /Oculus shafts/);
  assert.match(shaders, /caveOrigin = vec2<f32>\(202\.0, 55\.0\)/);
  assert.match(shaders, /dzS = p\.z - caveOrigin\.y/);
  assert.equal(shaders.includes('caveOrigin.z'), false);
  assert.match(shaders, /array<vec4<f32>, 3>/);
  assert.match(shaders, /2\.45/);
  assert.match(shaders, /insideCave \* 1\.05/);
});

test('health-gate runs sea-cave contract', () => {
  assert.match(health, /sea-cave\.test/);
});
