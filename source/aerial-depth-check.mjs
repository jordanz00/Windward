#!/usr/bin/env node
/**
 * Aerial / fly island visibility check. Not a picture, and not Look evidence.
 *
 * Deferred lighting used to treat scene depth >= 0.9995 as sky and return the
 * sky copy. With near 0.08 and far 36000 that cut is about 159 m. The aerial
 * place sits near 420 m (depth ~0.99981), so the island was replaced by sky.
 * This check rebuilds that projection and asserts the shader sky cut stays
 * above the aerial and fly-ceiling depths, and below the cleared sky depth.
 *
 * SwiftShader is not involved.
 *
 * Usage: node source/aerial-depth-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => read('source/' + name)).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => read('source/' + file)).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => read('source/' + file)).join('\n');

const nearFar = app.match(/const near = ([0-9.]+), far = ([0-9.]+);/);
if (!nearFar) {
  console.error('FAIL aerial-depth-check — near/far projection not found in app.js');
  process.exit(1);
}
const near = Number(nearFar[1]);
const far = Number(nearFar[2]);

const skyMatch = shaders.match(/const SKY_DEPTH: f32 = ([0-9.]+);/);
if (!skyMatch) {
  console.error('FAIL aerial-depth-check — SKY_DEPTH constant missing from shaders.js');
  process.exit(1);
}
const skyDepth = Number(skyMatch[1]);

if (/[<>]=? ?0\.9995/.test(shaders)) {
  console.error('FAIL aerial-depth-check — shaders.js still classifies geometry with the 0.9995 sky cut');
  process.exit(1);
}
if (/dep < 0\.99999/.test(shaders) || /rd < 0\.99999/.test(shaders)) {
  console.error('FAIL aerial-depth-check — shaders.js still drops land past the 0.99999 cut');
  process.exit(1);
}
if (!/fn fsDeferredLit[\s\S]*dep >= SKY_DEPTH/.test(shaders)) {
  console.error('FAIL aerial-depth-check — fsDeferredLit does not use SKY_DEPTH');
  process.exit(1);
}
if (!/swapFormat: sceneFmt/.test(app)) {
  console.error('FAIL aerial-depth-check — spray must target the linear scene format');
  process.exit(1);
}
if (!/const swapFmt = \(opts && opts\.swapFormat\) \|\| 'rgba16float'/.test(shore)) {
  console.error('FAIL aerial-depth-check — spray pipeline default is not the linear scene format');
  process.exit(1);
}
if (/swapFormat: format/.test(app)) {
  console.error('FAIL aerial-depth-check — spray still targets the swapchain format');
  process.exit(1);
}

// WebGPU perspective, view z = -distance. Same near/far as the live camera.
function depthAt(distance) {
  const zv = -distance;
  const ri = 1 / (near - far);
  const cz = (far * ri) * zv + near * far * ri;
  const cw = -zv;
  return cz / cw;
}

const beach = depthAt(40);
const aerial = depthAt(420);
const distant = depthAt(12000);
const fly = depthAt(16500);
const oldCut = 0.9995;
const oldFarCut = 0.99999;

const fails = [];
if (!(beach < oldCut)) fails.push(`beach 40 m depth ${beach} should sit inside the old 0.9995 cut`);
if (!(aerial > oldCut)) fails.push(`aerial 420 m depth ${aerial} should sit past the old 0.9995 cut (the vanish)`);
if (!(aerial < skyDepth)) fails.push(`aerial 420 m depth ${aerial} must stay below SKY_DEPTH ${skyDepth}`);
if (!(distant > oldFarCut)) fails.push(`distant 12000 m depth ${distant} should sit past the old 0.99999 cut`);
if (!(distant < skyDepth)) fails.push(`distant 12000 m depth ${distant} must stay below SKY_DEPTH ${skyDepth}`);
if (!(fly < skyDepth)) fails.push(`fly-ceiling 16500 m depth ${fly} must stay below SKY_DEPTH ${skyDepth}`);
if (!(skyDepth < 1)) fails.push(`SKY_DEPTH ${skyDepth} must stay below cleared sky depth 1`);
if (!(near === 0.08 && far === 36000)) fails.push(`projection changed to near ${near} far ${far}; remeasure the sky cut`);

if (fails.length) {
  console.error('FAIL aerial-depth-check');
  for (const f of fails) console.error('  ' + f);
  process.exit(1);
}

console.log(
  `aerial-depth-check ok — aerial ${aerial.toFixed(6)} and fly ${fly.toFixed(6)} stay below SKY_DEPTH ${skyDepth}; old 0.9995 cut depth ${oldCut} is ${depthAt(159.3).toFixed(6)} at 159.3 m`
);
