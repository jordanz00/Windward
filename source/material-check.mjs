#!/usr/bin/env node
/**
 * Photorealism Phase 1 material contract.
 * Not a picture. SwiftShader is not involved. Look remains UNVERIFIED.
 *
 * Locks: Material struct, evalBRDF, preset library, dielectric F0/rough ranges,
 * look-space authorship, Frame.mat = water-only, no texture-pack invent.
 *
 * Usage: node source/material-check.mjs
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaderSrc = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const uwSrc = ['underwater-wgsl.js','underwater.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const libDoc = readFileSync(join(root, 'docs/photorealism-material-library.md'), 'utf8');

let failed = 0;
function fail(msg) {
  failed++;
  console.error('FAIL', msg);
}
function ok(msg) {
  console.log('OK  ', msg);
}
function assert(cond, msg) {
  if (cond) ok(msg);
  else fail(msg);
}

assert(shaderSrc.includes('Photorealism Phase 1'), 'Phase 1 banner is present');
assert(shaderSrc.includes('NOT calibrated baseColor'), 'look-space albedo authorship stays stated');
assert(shaderSrc.includes('struct Material'), 'Material struct exists');
assert(shaderSrc.includes('fn materialLook('), 'materialLook constructor exists');
assert(shaderSrc.includes('fn materialRough(m: Material)'), 'materialRough wraps dielectricRough');
assert(shaderSrc.includes('fn materialF0(m: Material)'), 'materialF0 wraps dielectricF0');
assert(shaderSrc.includes('fn materialAlbedo(m: Material)'), 'materialAlbedo wraps lookAlbedo');
assert(shaderSrc.includes('fn evalBRDF('), 'evalBRDF exists');
assert(shaderSrc.includes('fn shadeMaterial('), 'shadeMaterial entry exists');
assert(shaderSrc.includes('var col = evalBRDF(n, V, Lw, m, light, sunR, sh, skyVis, nl, slab);'), 'shade() routes through evalBRDF');
assert(shaderSrc.includes('Kulla–Conty-style GGX leftover energy'), 'evalBRDF applies GGX energy compensation');
assert(shaderSrc.includes('fn eonDiffuseCos('), 'solids use EON rough diffuse');
assert(shaderSrc.includes('roughness-aware env (split-sum without a probe)'), 'evalBRDF uses roughness-aware environment specular');
assert(shaderSrc.includes('GTAO compositing rule'), 'contact AO attenuates indirect more than sun');
assert(shaderSrc.includes('OpenPBR Charlie sheen'), 'wet solids get Charlie sheen, not a coat lobe');

const presets = [
  'matPresetSand',
  'matPresetWetSand',
  'matPresetRock',
  'matPresetWetRock',
  'matPresetCliff',
  'matPresetLeaf',
  'matPresetBark',
  'matPresetGrass',
  'matPresetCoral',
  'matPresetSeabed',
];
for (const name of presets) {
  assert(shaderSrc.includes(`fn ${name}(`), `${name} preset exists`);
}

assert(shaderSrc.includes('mat.xyzw         WATER optics only'), 'Frame.mat documented as water-only');
assert(shaderSrc.includes('shadeMaterial(in.world, n, terrainMat)'), 'fsTerrain uses shadeMaterial');
assert(shaderSrc.includes('return shadeWet(world, nrm, m.albedo, m.leaf, m.gloss, m.wet);'),
  'shadeMaterial keeps preset wet instead of folding it into gloss');
assert(shaderSrc.includes('let glossWet = sat(gloss) * (1.0 - underK()) * 0.85 * select(1.0, 0.0, wetIn > 0.04);'),
  'gloss-derived wet only fills in when the preset did not set a film');
assert(shaderSrc.includes('mix(skyDim(Renv), skyReflect(Renv), sat(m.wet) * (1.0 - leafK))'),
  'wet solids use skyReflect as the sharp env, dry stays skyDim');
assert(shaderSrc.includes('matPresetWetSand(alb)'), 'live wash routes sandy beach through matPresetWetSand');
assert(shaderSrc.includes('materialLook(alb, 0.0, 0.55, 0.88)'), 'wet-sand preset keeps OpenPBR-inspired film energy');
assert(shaderSrc.includes('materialLook(alb, 0.0, 0.38, 0.78)'), 'wet-rock preset stays rougher than packed wet sand');
assert(shaderSrc.includes('matPresetWetRock(alb)'), 'live wash and shore rocks route through matPresetWetRock');
assert(shaderSrc.includes('} else if (kind == 4) {'), 'mesh kind 4 still has a rock family');
assert(shaderSrc.includes('matPresetGrass(col, leafAmt)'), 'fsGrass uses matPresetGrass');
assert(shaderSrc.includes('matPresetSeabed(alb, seabedRough)'), 'seabed rough feeds matPresetSeabed');
assert(uwSrc.includes('matPresetSeabed → shared dielectric Material'), 'underwater.js documents seabed→Material wiring');

assert(shaderSrc.includes('No metallic channel'), 'Phase 1 explicitly rejects metallic workflow');
assert(!shaderSrc.includes('createImageBitmap'), 'no image-bitmap texture pack path in shaders.js');
assert(!/\.png['"`]/.test(shaderSrc), 'no .png texture string references in shaders.js');

assert(libDoc.includes('NOT** calibrated') || libDoc.includes('NOT calibrated'), 'material library doc states look-space authorship');
assert(libDoc.includes('UNVERIFIED'), 'material library doc labels visual UNVERIFIED');
assert(libDoc.includes('matPresetSeabed'), 'material library lists seabed preset');
assert(libDoc.includes('matPresetWetRock'), 'material library lists wet-rock preset');

// Dielectric F0 / rough energy ranges (mirror WGSL dielectric* helpers).
function clamp(x, a, b) {
  return Math.min(b, Math.max(a, x));
}
function sat(x) {
  return clamp(x, 0, 1);
}
function dielectricRough(leaf, gloss, wet) {
  const leafK = sat(leaf);
  let rough = clamp(
    (0.82 + (0.38 - 0.82) * sat(gloss)) * (1 + (1.68 - 1) * leafK) * (1 + ((0.52 + (0.96 - 0.52) * leafK) - 1) * wet),
    0.12,
    0.98
  );
  if (leaf < 0.05) {
    rough = clamp((0.9 + (0.34 - 0.9) * sat(gloss)) * (1 + (0.7 - 1) * wet), 0.22, 0.98);
  }
  return rough;
}
function dielectricF0(leaf, gloss, wet) {
  const leafK = sat(leaf);
  let F0 = 0.04 + (0.085 - 0.04) * sat(gloss);
  F0 = F0 + (0.007 - F0) * leafK;
  if (leaf < 0.05) {
    F0 = 0.035 + (0.02 - 0.035) * sat(Math.max(gloss, wet));
  }
  return F0;
}

{
  const leafF0 = dielectricF0(1, 0, 0);
  assert(Math.abs(leafF0 - 0.007) < 1e-9, `leaf F0 stays 0.007 (${leafF0})`);
  const drySolid = dielectricF0(0, 0, 0);
  assert(Math.abs(drySolid - 0.035) < 1e-9, `dry solid F0 stays 0.035 (${drySolid})`);
  const wetSolid = dielectricF0(0, 0, 1);
  assert(Math.abs(wetSolid - 0.02) < 1e-9, `wet solid F0 stays 0.02 (${wetSolid})`);
  const wetSandR = dielectricRough(0, 0.62, 0.92);
  const wetRockR = dielectricRough(0, 0.38, 0.78);
  assert(wetRockR > wetSandR, `wet rock stays rougher than wet sand (${wetRockR.toFixed(3)} > ${wetSandR.toFixed(3)})`);
  assert(wetRockR < dielectricRough(0, 0, 0), 'wet rock is still glossier than dry rock');
  const dryRough = dielectricRough(0, 0, 0);
  assert(Math.abs(dryRough - 0.9) < 1e-9, `dry solid rough stays 0.90 (${dryRough})`);
  const leafRough = dielectricRough(1, 0, 0);
  assert(leafRough > 0.8 && leafRough < 0.99, `leaf rough stays matte (${leafRough.toFixed(3)})`);
  assert(dryRough <= 0.98 && leafRough <= 0.98, 'rough stays within dielectric energy clamp');
  assert(leafF0 < drySolid && wetSolid <= drySolid, 'F0 energy order: leaf < wet ≤ dry solid');
  console.log(
    'OK   F0/rough ranges: leaf F0',
    leafF0,
    'dry',
    drySolid,
    'wet',
    wetSolid,
    'dryRough',
    dryRough.toFixed(2),
    'leafRough',
    leafRough.toFixed(2)
  );
}

{
  // WPR-05 thin-leaf: chlorophyll extinction + backlight amount. Solids skip.
  const sigmaT = [0.88, 0.22, 0.52];
  const tr = (path) => sigmaT.map((s) => Math.exp(-s * path));
  const tamt = (leafK, backLit, viewThru) => leafK * backLit * (0.28 + 0.72 * viewThru);
  const t0 = tr(1);
  assert(t0[1] > t0[0] && t0[1] > t0[2], `green transmits more than red/blue (${t0.map((v) => v.toFixed(3)).join(', ')})`);
  assert(tamt(0, 1, 1) === 0, 'solids skip thin-leaf transmission');
  assert(tamt(1, 1, 1) > tamt(1, 0, 1), 'backlight raises transmitted energy');
  assert(tamt(1, 1, 1) > tamt(1, 1, 0), 'view-aligned sun raises the transmission lobe');
  assert(shaderSrc.includes('WPR-05 / OpenPBR thin-walled leaf'), 'evalBRDF documents WPR-05 thin-leaf');
  assert(shaderSrc.includes('vec3<f32>(0.88, 0.22, 0.52)'), 'chlorophyll extinction stays in evalBRDF');
  assert(shaderSrc.includes('roof * leafK * 0.12'), 'canopy multi-scatter bounce stays under the roof');
  assert(!shaderSrc.includes('vec3<f32>(0.45, 1.55, 0.32)'), 'unbounded Crytek RGB boost is gone');
  assert(!shaderSrc.includes('vec3<f32>(0.42, 1.12, 0.36)'), 'crown mesh does not add a second RGB SSS lobe');
  ok('WPR-05 thin-leaf energy order');
}

if (failed) {
  console.error(`${failed} material-check assertion(s) failed`);
  process.exit(1);
}
console.log('material-check passed — Phase 1 Material / evalBRDF / presets');
