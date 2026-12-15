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

test('bootcover exists in shell and CSS until first frame', () => {
  assert.match(build, /id="bootcover"/);
  assert.match(css, /#bootcover/);
  assert.match(app, /bootCover\.classList\.add\('gone'\)/);
  assert.match(app, /shore-warm/);
  assert.match(health, /pages-black-boot\.test/);
});

test('device-loss path is wired next to boot cover (Enter-black)', () => {
  assert.match(app, /intentional/);
  assert.match(health, /device-loss-enter\.test/);
});
