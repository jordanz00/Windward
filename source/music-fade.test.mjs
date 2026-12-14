// Opening music: gradual, subtle fade-up when the experience starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const score = readFileSync(join(root, 'source/score.js'), 'utf8');
const audio = readFileSync(join(root, 'source/audio.js'), 'utf8');

test('score setAudible supports a long intro fade', () => {
  assert.match(score, /opts\.intro/);
  assert.match(score, /linearRampToValueAtTime\(next \* 0\.12, now \+ 4\.5\)/);
  assert.match(score, /linearRampToValueAtTime\(next, now \+ 14\)/);
});

test('startIslandScore fades music in on open by default', () => {
  assert.match(audio, /function startIslandScore\(ac, dest, opts\)/);
  assert.match(audio, /intro: true/);
});
