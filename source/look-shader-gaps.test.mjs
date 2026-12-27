// Five look-shader gaps. Locks the source contracts. Not a Look Gate pass.
// SwiftShader is not a real GPU. Look UNVERIFIED. No photoreal claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shaders = ['shader-lib.js','shader-geo.js','shader-air.js','shader-water.js','shaders.js'].map((name) => readFileSync(join(root, 'source', name), 'utf8')).join('\n');
const app = ['terrain-mesh.js','wave.js','ui.js','walk.js','input.js','places.js','app.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');
const shore = ['shore-wgsl.js','shore.js'].map((file) => readFileSync(join(root, 'source', file), 'utf8')).join('\n');

test('planar mirror samples a roughness mip chain', () => {
  assert.match(shaders, /textureSampleLevel\(reflTex, reflSamp, ruv, lod\)/);
  assert.match(shaders, /textureNumLevels\(reflTex\)/);
  assert.equal(shaders.includes('textureLoad(reflTex, rp, 0)'), false);
  assert.match(app, /mipLevelCount: reflMips/);
  assert.match(app, /mipmapFilter: 'linear'/);
  assert.match(app, /fsReflDown/);
  assert.match(app, /reflMipSamp/);
});

test('land roughness widens from screen-space normal change', () => {
  assert.match(shaders, /fn landSpecRoughAA\(/);
  assert.match(shaders, /let nDx = dpdx\(n\)/);
  assert.match(shaders, /let nDy = dpdy\(n\)/);
  assert.match(shaders, /specRoughAdd = min\(0\.5 \* \(dot\(nDx, nDx\) \+ dot\(nDy, nDy\)\), 0\.18\)/);
  assert.match(shaders, /let rough = min\(sqrt\(rough0 \* rough0 \+ specRoughAdd\), 1\.0\)/);
  const shade = shaders.indexOf('fn shadeWet(');
  const shadeBody = shaders.indexOf('let toCam = F.camPos', shade);
  assert.equal(shaders.indexOf('dpdx', shade), -1, 'shadeWet must not call dpdx');
  assert.ok(shadeBody > shade, 'shadeWet still shades after specRoughAdd is set');
});

test('derivatives are not on a post-discard shade path', () => {
  assert.match(shaders, /fn fsDeferredLit/);
  const def = shaders.indexOf('fn fsDeferredLit');
  const defDeriv = shaders.indexOf('landSpecRoughAA(nLit)', def);
  const defSky = shaders.indexOf('if (dep >= SKY_DEPTH)', def);
  assert.ok(defDeriv > def && defDeriv < defSky, 'deferred lit takes derivatives before sky return');

  const grass = shaders.indexOf('fn fsGrass(');
  const grassDeriv = shaders.indexOf('landSpecRoughAA(in.nrm)', grass);
  const grassDiscard = shaders.indexOf('if (in.uv.y < 0.0) { discard; }', grass);
  const grassLeafDiscard = shaders.indexOf('if (leafAlpha < 0.55) { discard; }', grass);
  assert.ok(grassDeriv > grass && grassDeriv < grassDiscard, 'grass takes derivatives before discard');
  assert.ok(grassDeriv < grassLeafDiscard, 'grass derivatives precede leaf discard');
  assert.equal(shaders.indexOf('gbufLit(shadeMaterial', grass), -1, 'deferred grass does not shade in fsGrass');

  const mesh = shaders.indexOf('fn fsMesh(in: MeshV)');
  const meshDeriv = shaders.indexOf('landSpecRoughAA(n);\n  if (F.clipBelow > 0.5 && in.world.y < -0.2)', mesh);
  const meshDiscard = shaders.indexOf('if (F.clipBelow > 0.5 && in.world.y < -0.2) { discard; }', mesh);
  assert.ok(meshDeriv > mesh && meshDeriv < meshDiscard + 3, 'mesh takes derivatives before clip discard');

  const terr = shaders.indexOf('fn fsTerrain(in: GeoV)');
  const terrDeriv = shaders.lastIndexOf('landSpecRoughAA(n)', shaders.indexOf('fn fsMesh', terr));
  const terrUwDbg = shaders.indexOf('if (uwSeabedDbgOn > 0.5)', terr);
  const terrDiscard = shaders.indexOf('if (F.clipBelow > 0.5 && in.world.y < -0.25) { discard; }', terr);
  const terrGbuf = shaders.indexOf('return gbufOf(terrainMat.albedo', terr);
  assert.ok(terrDeriv > terr && terrDeriv < terrUwDbg, 'terrain takes derivatives before uwDebug return');
  assert.ok(terrUwDbg < terrDiscard, 'terrain uwDebug return precedes clip discard');
  assert.ok(terrDiscard < terrGbuf, 'deferred terrain clip discard runs before G-buffer write');
});

test('blocker search uses eight rotated taps and the same penumbra formula', () => {
  assert.match(shaders, /for \(var i = 0; i < 8; i\+\+\) \{\n    let off = disc8\(i, rot\) \* 4\.0;/);
  assert.match(shaders, /return max\(dz, 0\.0\) \* depthSpan \* 0\.045 \/ mapMeters \* 2048\.0;/);
});

test('leaf transmission scales with near-shadow thickness and keeps the crown cap', () => {
  assert.match(shaders, /fn leafSlabK\(/);
  assert.match(shaders, /textureLoad\(shadowNear, coord, 0\)/);
  assert.match(shaders, /let Tamt = leafK \* backLit \* \(0\.18 \+ 0\.42 \* viewThru\) \* leafSlab;/);
  assert.match(shaders, /crownLeaf = mix\(0\.18, 0\.55, thinEdge\)/);
});

test('ACES Hill compiles behind ?aces=1 and AgX stays the default', () => {
  assert.match(app, /const ACES_ON = qstr\.get\('aces'\) === '1'/);
  assert.match(app, /aces: ACES_ON/);
  assert.match(shaders, /const ACES_ON: bool = \$\{aces \? 'true' : 'false'\}/);
  assert.match(shaders, /var soft = agxTonemap\(x\)/);
  assert.match(shaders, /if \(ACES_ON\) \{ soft = acesHill\(x\); \}/);
  assert.match(shaders, /fn acesHill\(/);
  assert.match(shore, /const ACES_ON: bool = \$\{aces \? 'true' : 'false'\}/);
  assert.match(shore, /Linear HDR\. The frame is graded once after spray is in the composite/);
  assert.match(shore, /return vec4<f32>\(hdr, clamp\(core \* in\.alpha, 0\.0, 0\.88\)\)/);
  assert.equal(shore.includes('let mappedAgx = agxTonemap(hdr)'), false);
  assert.match(shore, /fn acesHill\(/);
  assert.match(shore, /get\('aces'\) === '1'/);
});