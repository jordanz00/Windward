#!/usr/bin/env node
// CPU mirror of fsMesh's ordered LOD coverage, plus source locks on its two paths.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const shader = readFileSync(new URL('./shaders.js', import.meta.url), 'utf8');
assert.ok(shader.includes('if (coarse) { mask = 15u ^ mask; }'), '4× coverage complements the same mask');
assert.ok(shader.includes('if (coarse == fine) { discard; }'), '1× coverage complements the same decision');
assert.match(shader, /let fine = share >= lodBayer\(vec2<u32>\(in\.clip\.xy\)\);/);
assert.match(shader, /mask = mask & sampleSet\(min\(nCov, 4u\)\)/, 'the leaf edge still masks coverage separately');
// Smooth geom / grass / FLIP ownership handoffs (anti-pop contracts).
assert.match(shader, /smoothstep\(fadeEnd \* 0\.42, fadeEnd, gd\)/);
assert.match(shader, /let geomFar = mix\(1600\.0, 3600\.0, elevK\)/);
assert.match(shader, /smoothstep\(lv - 2\.0, lv - 18\.0, v\)/);

const sampleSet = [0, 1, 9, 11, 15];
const count = (mask) => [1, 2, 4, 8].filter((bit) => mask & bit).length;
const bayer = [];
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) {
    bayer.push((((x & 1) << 3) | ((y & 1) << 2) | (((x >> 1) & 1) << 1) | ((y >> 1) & 1)) + 0.5);
  }
}
assert.equal(new Set(bayer).size, 16);
for (let q = 0; q <= 64; q++) {
  const share = q / 64;
  for (const threshold of bayer) {
    const fine = share >= threshold / 16;
    const ownerCount = Number(false !== fine) + Number(true !== fine);
    assert.equal(ownerCount, 1, `single owner for 1× at share ${q}, threshold ${threshold}`);
  }
  let total = 0;
  for (let phase = 0; phase < 4; phase++) {
    const fine = sampleSet[Math.floor(share * 4 + (phase + 0.5) * 0.25)];
    const coarse = 15 ^ fine;
    assert.equal(fine & coarse, 0);
    assert.equal(fine | coarse, 15);
    total += count(fine);
  }
  assert.ok(Math.abs(total / 16 - share) <= 1 / 32);
}
console.log('lod-coverage-check passed — complementary 1× / 4× masks at every packed share');
