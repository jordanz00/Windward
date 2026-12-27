#!/usr/bin/env node
// Pages black-screen boot cover — opaque swapchain must not flash black mid-load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const build = readFileSync(join(root, 'source/build.mjs'), 'utf8');
const css = readFileSync(join(root, 'source/ui.css'), 'utf8');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('bootcover exists in shell and CSS; lifts on first present', () => {
  assert.match(build, /id="bootcover"/);
  assert.match(css, /#bootcover/);
  assert.match(css, /#bootcover\.gone/);
  assert.match(app, /function dismissBootCover/);
  assert.match(app, /if \(frames === 1\)[\s\S]*?dismissBootCover\(\)/);
  assert.match(app, /shore-warm/);
  assert.match(health, /pages-black-boot\.test/);
  // Must not leave the sky-blue cover up until Enter — that reads as a solid dead screen.
  const frame1 = app.slice(app.indexOf('if (frames === 1)'), app.indexOf('if (!ready && frames > 1)'));
  assert.match(frame1, /dismissBootCover\(\)/);
});

test('device-loss path is wired next to boot cover (Enter-black)', () => {
  assert.match(app, /intentional/);
  assert.match(health, /device-loss-enter\.test/);
});

test('dyn pace does not destroy SSFR mid-stream; pixel resize is deferred', () => {
  assert.match(app, /function refreshWaterBinds/);
  assert.match(app, /function applyShoreEfficiency/);
  assert.match(app, /queueDynResize/);
  assert.match(app, /keep-resolution/);
  assert.match(app, /keep-fidelity/);
  assert.match(app, /Resolution stays at the preset/);
  assert.match(shore, /Do NOT reallocate SSFR here/);
  // setEfficiency must keep polish off and must not reallocate SSFR.
  const eff = shore.slice(shore.indexOf('function setEfficiency'), shore.indexOf('function syncCamera'));
  assert.match(eff, /skipPolishBlur = true/);
  assert.doesNotMatch(eff, /allocateSSFR/);
});
