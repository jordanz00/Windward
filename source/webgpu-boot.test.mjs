#!/usr/bin/env node
// WebGPU boot hardening — research-backed (MDN / Chrome / WWDC25) for RIT demo path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const build = readFileSync(join(root, 'source/build.mjs'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('demo/rit mode and Safari Chrome messaging exist', () => {
  assert.match(app, /DEMO_MODE = qstr\.has\('rit'\) \|\| qstr\.has\('demo'\)/);
  assert.match(app, /function isSafariLike/);
  assert.match(app, /function browserWebGpuHint/);
  assert.match(app, /Open this in Google Chrome/);
  assert.match(build, /\?rit/);
});

test('fallback adapter is rejected on demo; device requests adapter limits', () => {
  assert.match(app, /function isFallbackAdapter/);
  assert.match(app, /adapter\.info\.isFallbackAdapter/);
  assert.match(app, /softFallback && DEMO_MODE/);
  assert.match(app, /function deviceDescriptor/);
  assert.match(app, /maxStorageBufferBindingSize/);
  assert.match(app, /maxTextureDimension2D/);
  assert.match(app, /requestDevice\(deviceDescriptor\(adapter\)\)/);
  assert.match(app, /software WebGPU fallback/);
});

test('adapter info published for perf/demo honesty', () => {
  assert.match(app, /window\.__gpu = \{/);
  assert.match(app, /architecture:/);
  assert.match(app, /colorSpace: 'srgb'/);
  assert.match(health, /webgpu-boot\.test/);
});
