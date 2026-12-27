#!/usr/bin/env node
/**
 * EON rough-diffuse + bent GTAO + adaptive Hi-Z locks.
 * Numeric twin of the WGSL approx. Not a picture. Look UNVERIFIED.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');

let failed = 0;
function assert(cond, msg) {
  if (cond) console.log('OK  ', msg);
  else {
    failed++;
    console.error('FAIL', msg);
  }
}

assert(shaders.includes('Portsmouth / Kutz / Hill 2024 EON'), 'EON banner is present');
assert(shaders.includes('fn eFonApprox(mu: f32, rough: f32)'), 'FON albedo approx exists');
assert(shaders.includes('fn eonDiffuseCos('), 'EON diffuse cosine response exists');
assert(shaders.includes('let eonDiff = eonDiffuseCos(n, V, Lw, materialRough(m)) * sat(nl);'), 'solids route sun diffuse through EON');
assert(shaders.includes('let sunDiff = select(eonDiff, wrapDiff, leaf >= 0.05);'), 'leaves keep wrap; solids take EON');
assert(shaders.includes('XeGTAO directional component'), 'GTAO accumulates a bent normal');
assert(shaders.includes('Adaptive mip: longer screen steps sample coarser Hi-Z'), 'Hi-Z SSR picks mip from screen span');
assert(shaders.includes('let lodF = clamp(log2(max(spanPx / f32(max(ssrSteps, 1)), 1.0)), 0.0, 4.0);'), 'adaptive Hi-Z lod formula is locked');

const PI = Math.PI;
function eFonApprox(mu, rough) {
  const muC = Math.min(1, Math.max(0, mu));
  const mucomp = 1 - muC;
  const goverPi = mucomp * (0.0571085289 + mucomp * (0.491881867 + mucomp * (-0.332181442 + mucomp * 0.0714429953)));
  const c1 = 0.5 - 2 / (3 * PI);
  return (1 + rough * goverPi) / (1 + c1 * rough);
}
function eonDiffuseCos(nDotL, nDotV, lDotV, rough) {
  const muI = Math.max(0, nDotL);
  const muO = Math.max(nDotV, 1e-3);
  if (muI <= 1e-4) return 0;
  const sTerm = lDotV - muI * muO;
  const sovert = sTerm > 0 ? sTerm / Math.max(muI, muO) : sTerm;
  const c1 = 0.5 - 2 / (3 * PI);
  const c2 = 2 / 3 - 28 / (15 * PI);
  const AF = 1 / (1 + c1 * rough);
  const fss = AF * (1 + rough * sovert);
  const EFo = eFonApprox(muO, rough);
  const EFi = eFonApprox(muI, rough);
  const avgEF = AF * (1 + c2 * rough);
  const fms = Math.max(1e-7, 1 - EFo) * Math.max(1e-7, 1 - EFi) / Math.max(1e-7, 1 - avgEF);
  return fss + fms;
}

const lambert = eonDiffuseCos(1, 1, 1, 0);
assert(Math.abs(lambert - 1) < 1e-5, `EON r=0 head-on recovers Lambert πf=${lambert.toFixed(6)}`);

const grazingLambert = eonDiffuseCos(0.15, 0.15, 0.955, 0);
assert(Math.abs(grazingLambert - 1) < 0.02, `EON r=0 grazing stays near Lambert (${grazingLambert.toFixed(4)})`);

const roughHead = eonDiffuseCos(1, 1, 1, 1);
assert(roughHead > 0.7 && roughHead < 1.3, `max-roughness head-on stays near Lambert after EON compensation (${roughHead.toFixed(4)})`);

const back = eonDiffuseCos(0.25, 0.25, 0.92, 1);
assert(back > lambert, `rough backscatter raises πf above Lambert (${back.toFixed(4)})`);
const backLit = back * 0.25;
assert(backLit > 0.25 && backLit < 1.2, `grazing sun response stays bounded (${backLit.toFixed(4)})`);

if (failed) {
  console.error(`eon-check FAIL (${failed})`);
  process.exit(1);
}
console.log('eon-check passed');
