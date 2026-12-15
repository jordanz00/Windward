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
const app = readFileSync(join(root, 'source/app.js'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('bootcover exists in shell and CSS until Enter / auto-play', () => {
  assert.match(build, /id="bootcover"/);
  assert.match(css, /#bootcover/);
  assert.match(app, /function dismissBootCover/);
  assert.match(app, /dismissBootCover\(\)/);
  assert.match(app, /shore-warm/);
  assert.match(health, /pages-black-boot\.test/);
});

test('device-loss path is wired next to boot cover (Enter-black)', () => {
  assert.match(app, /intentional/);
  assert.match(health, /device-loss-enter\.test/);
});

test('dyn pace SSFR realloc refreshes water bind groups', () => {
  assert.match(app, /function refreshWaterBinds/);
  assert.match(app, /function applyShoreEfficiency/);
  assert.match(app, /changed === 2/);
  assert.match(readFileSync(join(root, 'source/shore.js'), 'utf8'), /return resized \? 2 : 1/);
});
