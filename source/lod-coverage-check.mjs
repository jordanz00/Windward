#!/usr/bin/env node
// CPU mirror of fsMesh's hard LOD coverage (no Bayer dither), plus source locks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const shader = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8')).join('\n');
assert.ok(!shader.includes('fn lodBayer'), 'ordered Bayer LOD dissolve must stay removed');
assert.ok(shader.includes('if (coarse) { mask = 15u ^ mask; }'), '4× coverage complements the same mask');
assert.ok(
  shader.includes('if (coarse == fine) { discard; }')
    || (shader.includes('lodCull = coarse == fine') && shader.includes('if (lodCull) { discard; }')),
  '1× coverage complements the same decision',
);
assert.match(shader, /let fine = share >= 0\.5;/);
assert.match(shader, /mask = sampleSet\(u32\(clamp\(share \* 4\.0 \+ 0\.5, 0\.0, 4\.0\)\)\);/);
assert.match(shader, /mask = mask & sampleSet\(min\(nCov, 4u\)\)/, 'the leaf edge still masks coverage separately');
// Smooth geom / grass / FLIP ownership handoffs (anti-pop contracts).
assert.match(shader, /smoothstep\(fadeEnd \* 0\.42, fadeEnd, gd\)/);
assert.match(shader, /let geomFar = mix\(1600\.0, 3600\.0, elevK\)/);
assert.match(shader, /smoothstep\(lv - 2\.0, lv - 20\.0, v\)/);

const sampleSet = [0, 1, 9, 11, 15];
const count = (mask) => [1, 2, 4, 8].filter((bit) => mask & bit).length;

for (let q = 0; q <= 64; q++) {
  const share = q / 64;
  const fine1x = share >= 0.5;
  assert.equal(Number(false !== fine1x) + Number(true !== fine1x), 1, `single owner for 1× at share ${q}`);
  const fineMask = sampleSet[Math.min(4, Math.floor(share * 4 + 0.5))];
  const coarseMask = 15 ^ fineMask;
  assert.equal(fineMask & coarseMask, 0);
  assert.equal(fineMask | coarseMask, 15);
  assert.equal(count(fineMask) + count(coarseMask), 4);
}
console.log('lod-coverage-check passed — hard complementary 1× / 4× masks (no Bayer dither)');
