#!/usr/bin/env node
// Photoreal canopy + bark foot + forest-floor contact. Not a Look Gate pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = readFileSync(join(root, 'source/shaders.js'), 'utf8');
const health = readFileSync(join(root, 'source/health-gate.mjs'), 'utf8');

test('canopy shade is olive, not a uniform neon green boost', () => {
  assert.match(shaders, /Photographic canopy/);
  assert.doesNotMatch(shaders, /0\.82, 1\.24, 0\.7/);
  assert.match(shaders, /sunFace \* sunFace \* 0\.38/);
});

test('crown shells transmit more and canopy bounce stays bounded', () => {
  assert.match(shaders, /crownLeaf = mix\(0\.48, 1\.62, thinEdge\)/);
  assert.match(shaders, /roof \* leafK \* 0\.28/);
});

test('bark foot is damp and forest floor contact is stronger', () => {
  assert.match(shaders, /footDamp = smoothstep\(1\.8, 0\.08, in\.uv\.y\)/);
  assert.match(shaders, /plantAO \* \(0\.62 \*/);
  assert.match(health, /rit-photoreal-push\.test/);
});
