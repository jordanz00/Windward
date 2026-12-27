#!/usr/bin/env node
/**
 * Windward single-HTML build system.
 *
 * Emits a self-contained, zero-dependency, deterministic `index.html`.
 * Flags:
 *   --dev          Readable unpacked build (preserves comments and line breaks)
 *   --no-gate      Skip post-build budget-gate check
 *   --no-save      Do not update source/.build-last.json delta snapshot
 *   --json         Emit machine-readable JSON build report to stdout
 *   --quiet        Suppress human-readable report output
 *   --check-repro  Build twice in memory and assert byte-identical SHA-256 output
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'zlib';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAST_REPORT_PATH = join(root, 'source', '.build-last.json');
const KiB = 1024;

// Non-cryptographic 64-bit FNV-1a build fingerprint (for fast local change/repro display;
// authoritative cryptographic SHA-256 lives in source/security-gate.mjs).
export function contentFingerprint(buf) {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < buf.length; i++) {
    h = ((h ^ BigInt(buf[i])) * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

// Architectural module manifest (kept as `const parts` / `const deferred` for security-gate.mjs):
//   tier:     'critical' (first frame / core runtime) | 'secondary' (enriching world systems) | 'optional' (audio score / tooling / extra landmarks)
//   delivery: 'inline' (critical <script>) | 'deferred' (<script type="text/plain" id="ww-deferred-*">)
const parts = [
  { file: 'gpu.js', tier: 'critical', delivery: 'inline', role: 'WebGPU device & pipeline helpers' },
  { file: 'cam.js', tier: 'critical', delivery: 'inline', role: 'Camera matrices, bases, and look angles' },
  { file: 'island.js', tier: 'critical', delivery: 'inline', role: 'Island SDF & terrain heightfield' },
  { file: 'sky-lut.js', tier: 'critical', delivery: 'inline', role: 'Sky noise and atmosphere LUT WGSL' },
  { file: 'sky.js', tier: 'critical', delivery: 'inline', role: 'Volumetric cloud noise bake and sky panorama schedule' },
  { file: 'sky-wgsl.js', tier: 'critical', delivery: 'inline', role: 'Sky panorama, weather, and cloud WGSL' },
  { file: 'shader-lib.js', tier: 'critical', delivery: 'inline', role: 'Shared frame, field, lighting, and material WGSL' },
  { file: 'shader-geo.js', tier: 'critical', delivery: 'inline', role: 'Terrain, mesh, grass, and shadow WGSL' },
  { file: 'shader-air.js', tier: 'critical', delivery: 'inline', role: 'Sky, air, cloud, drop, and post WGSL' },
  { file: 'shader-water.js', tier: 'critical', delivery: 'inline', role: 'Water and shore-fluid WGSL' },
  { file: 'shaders.js', tier: 'critical', delivery: 'inline', role: 'Assembles the core WGSL modules' },
  { file: 'ocean.js', tier: 'critical', delivery: 'inline', role: '3-cascade FFT spectral ocean' },
  { file: 'coast-fluid.js', tier: 'critical', delivery: 'inline', role: 'World-space finite-volume surf and spray' },
  { file: 'shore-wgsl.js', tier: 'critical', delivery: 'inline', role: 'Shore FLIP, SSFR, and blur WGSL' },
  { file: 'shore.js', tier: 'critical', delivery: 'inline', role: '3D FLIP/PIC shoreline fluid + SSFR' },
  { file: 'wildlife-core.js', tier: 'secondary', delivery: 'inline', role: 'Shared wildlife steering, sim LOD, weather, cull, draw' },
  { file: 'fish-mesh.js', tier: 'secondary', delivery: 'inline', role: 'Fish, coral, and reef prototype meshes' },
  { file: 'fish.js', tier: 'secondary', delivery: 'inline', role: 'Marine reef and fish simulation' },
  { file: 'fish-wgsl.js', tier: 'secondary', delivery: 'inline', role: 'Fish shading and swimming WGSL' },
  { file: 'underwater-wgsl.js', tier: 'secondary', delivery: 'inline', role: 'Underwater caustic, seabed, and flora WGSL' },
  { file: 'underwater.js', tier: 'secondary', delivery: 'inline', role: 'Underwater reef lighting, seabed biomes & flora' },
  { file: 'astro-data.js', tier: 'secondary', delivery: 'inline', role: 'Hipparcos star catalog (base64)' },
  { file: 'astro.js', tier: 'secondary', delivery: 'inline', role: 'Astronomy ephemeris & star buffer' },
  { file: 'env.js', tier: 'critical', delivery: 'inline', role: 'Weather, wind, day/night & sun/moon' },
  { file: 'env-sim.js', tier: 'critical', delivery: 'inline', role: 'Named living-world env sim read hooks' },
  { file: 'audio-mix.js', tier: 'critical', delivery: 'inline', role: 'Place and weather levels for procedural ambience' },
  { file: 'insects.js', tier: 'secondary', delivery: 'inline', role: 'Insect & blossom procedural life' },
  { file: 'birds.js', tier: 'secondary', delivery: 'inline', role: 'Tropical bird flocks & behaviors' },
  { file: 'land-animals.js', tier: 'secondary', delivery: 'inline', role: 'Tropical land animals, gait, and skin' },
  { file: 'scale.js', tier: 'critical', delivery: 'inline', role: 'Measured resolution and pass-pace scaler' },
  { file: 'explore.js', tier: 'critical', delivery: 'inline', role: 'Walk, swim, fly, and phone touch wish' },
  { file: 'plant-mesh.js', tier: 'critical', delivery: 'inline', role: 'Plant meshes, forest mask, and mesh helpers' },
  { file: 'world-gen.js', tier: 'critical', delivery: 'inline', role: 'Plant mesh pack and instance scatter' },
  { file: 'audio.js', tier: 'critical', delivery: 'inline', role: 'Procedural surf, wind, wildlife, and weather voices' },
  { file: 'perf-drain.js', tier: 'critical', delivery: 'inline', role: '?perf queue-drain bound and timestamp reads' },
  { file: 'pbr-bake.js', tier: 'critical', delivery: 'inline', role: 'Load-time sand and rock PBR map bake' },
  { file: 'terrain-mesh.js', tier: 'critical', delivery: 'inline', role: 'Terrain, sea-disk, and far-bed meshes' },
  { file: 'wave.js', tier: 'critical', delivery: 'inline', role: 'Shore wave height and hearing scratch' },
  { file: 'ui.js', tier: 'critical', delivery: 'inline', role: 'Places, studio chrome, hour and weather menus' },
  { file: 'walk.js', tier: 'critical', delivery: 'inline', role: 'Walk collision and step' },
  { file: 'input.js', tier: 'critical', delivery: 'inline', role: 'Keyboard, pointer, and touch' },
  { file: 'places.js', tier: 'critical', delivery: 'inline', role: 'Menu, moon aim, and place snaps' },
  { file: 'app.js', tier: 'critical', delivery: 'inline', role: 'Boot, passes, and camera' },
];
export const CRITICAL_MODULES = Object.freeze(parts);

const deferred = [
  { id: 'ww-deferred-score', files: ['score.js'], tier: 'optional', delivery: 'deferred', role: 'Generative ambient music score' },
  { id: 'ww-deferred-deep-sea', files: ['deep-sea.js'], tier: 'secondary', delivery: 'deferred', role: 'Deep-sea & pelagic species pack' },
  { id: 'ww-deferred-bench', files: ['bench.js'], tier: 'optional', delivery: 'deferred', role: 'Fly-through camera & benchmark harness' },
  { id: 'ww-deferred-stream', files: ['stream.js'], tier: 'critical', delivery: 'deferred', role: 'Terrain/grass LOD streaming manager' },
  { id: 'ww-deferred-places', files: ['places-data.js'], tier: 'secondary', delivery: 'deferred', role: 'Named viewpoints & cinematic spaces' },
  { id: 'ww-deferred-ancient-wreck', files: ['ancient-wreck.js'], tier: 'optional', delivery: 'deferred', role: 'Deep-basin ancient shipwreck mesh' },
  { id: 'ww-deferred-overlook-cabin', files: ['overlook-cabin.js'], tier: 'optional', delivery: 'deferred', role: 'Northern-headland enterable overlook log cabin' },
  { id: 'ww-deferred-sea-cave', files: ['sea-cave.js'], tier: 'optional', delivery: 'deferred', role: 'East-shore enterable sea cave with oculus ceiling' },
];
export const DEFERRED_MODULES = Object.freeze(deferred);

export const ALL_JS_FILES = Object.freeze([
  ...CRITICAL_MODULES.map((m) => m.file),
  ...DEFERRED_MODULES.flatMap((d) => d.files),
]);

const LARGE_ADD_RAW_BYTES = 10 * KiB;
const LARGE_ADD_GZIP_BYTES = 3 * KiB;
const LARGE_CRIT_GZIP_DELTA = 5 * KiB;

const isIdent = (c) => !!c && /[A-Za-z0-9_$]/.test(c);

function readSource(name) {
  const p = join(root, 'source', name);
  if (!existsSync(p)) {
    throw new Error(`Missing source file: source/${name}`);
  }
  const text = readFileSync(p, 'utf8');
  if (!text.length) {
    throw new Error(`Empty source file: source/${name}`);
  }
  return text;
}

// Safe comment/whitespace compressor: strips // and /* */ outside strings, collapses whitespace,
// strips // comments inside template literals (WGSL), and preserves identifier names for debuggability.
export function packCode(text, dev = false) {
  if (dev) return text;
  const out = [];
  let last = '';
  const emit = (s) => {
    if (!s) return;
    out.push(s);
    last = s[s.length - 1];
  };
  const n = text.length;
  let i = 0;
  const stack = ['code'];
  const push = (s) => { stack.push(s); };
  const pop = () => { if (stack.length > 1) stack.pop(); };
  const top = () => stack[stack.length - 1];
  let exprDepth = 0;

  const needsSpace = (a, b) => {
    if (!a || !b) return false;
    if (isIdent(a) && isIdent(b)) return true;
    if (isIdent(a) && b === '/') return true;
    if ((a === '+' || a === '-') && (b === '+' || b === '-' || b === '=' || b === '>' || isIdent(b))) return true;
    if (a === '/' && (b === '/' || b === '*' || b === '=')) return true;
    if (a === '*' && (b === '/' || b === '=')) return true;
    if (a === '<' && (b === '<' || b === '=' || b === '!')) return true;
    if (a === '>' && (b === '>' || b === '=')) return true;
    if (a === '&' && b === '&') return true;
    if (a === '|' && b === '|') return true;
    if (a === '=' && b === '=') return true;
    if (a === '!' && b === '=') return true;
    if (a === '?' && b === '?') return true;
    return false;
  };
  const maybeSpaceBefore = (b) => {
    if (!last) return;
    if (last === ' ' || last === '\n') return;
    if (needsSpace(last, b)) emit(' ');
  };

  while (i < n) {
    const st = top();
    const c = text[i];
    const nxt = i + 1 < n ? text[i + 1] : '';

    if (st === 'code' || st === 'tplExpr') {
      if (c === "'") { emit(c); push('s'); i++; continue; }
      if (c === '"') { emit(c); push('d'); i++; continue; }
      if (c === '`') { emit(c); push('t'); i++; continue; }
      if (c === '/' && nxt === '/') {
        i += 2;
        while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
        continue;
      }
      if (c === '/' && nxt === '*') {
        i += 2;
        while (i + 1 < n && !(text[i] === '*' && text[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (st === 'tplExpr') {
        if (c === '{') { exprDepth++; emit(c); i++; continue; }
        if (c === '}') {
          if (exprDepth > 0) { exprDepth--; emit(c); i++; continue; }
          emit(c); pop(); i++; continue;
        }
      }
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        let j = i;
        while (j < n && (text[j] === ' ' || text[j] === '\t' || text[j] === '\n' || text[j] === '\r')) j++;
        if (j < n) maybeSpaceBefore(text[j]);
        i = j;
        continue;
      }
      emit(c); i++; continue;
    }

    if (st === 's') {
      emit(c);
      if (c === '\\' && i + 1 < n) { emit(text[i + 1]); i += 2; continue; }
      if (c === "'") pop();
      i++; continue;
    }
    if (st === 'd') {
      emit(c);
      if (c === '\\' && i + 1 < n) { emit(text[i + 1]); i += 2; continue; }
      if (c === '"') pop();
      i++; continue;
    }
    if (st === 't') {
      if (c === '\\' && i + 1 < n) { emit(c); emit(text[i + 1]); i += 2; continue; }
      if (c === '`') { emit(c); pop(); i++; continue; }
      if (c === '$' && nxt === '{') { emit('${'); push('tplExpr'); exprDepth = 0; i += 2; continue; }
      if (c === '/' && nxt === '/') {
        i += 2;
        while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
        continue;
      }
      if (c === ' ' || c === '\t') {
        let j = i;
        while (j < n && (text[j] === ' ' || text[j] === '\t')) j++;
        if (j < n && last && isIdent(last) && isIdent(text[j])) emit(' ');
        i = j; continue;
      }
      if (c === '\n' || c === '\r') {
        let j = i;
        while (j < n && (text[j] === ' ' || text[j] === '\t' || text[j] === '\n' || text[j] === '\r')) j++;
        if (j < n && last) maybeSpaceBefore(text[j]);
        i = j; continue;
      }
      emit(c); i++; continue;
    }
    i++;
  }
  return out.join('').trim();
}

export function packCss(text, dev = false) {
  if (dev) return text;
  let s = text.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/\s+/g, ' ');
  s = s.replace(/\s*([{}:;,>~+])\s*/g, '$1');
  s = s.replace(/;}/g, '}');
  return s.trim();
}

function wgslBytes(text) {
  return (text.match(/`[^`]*`/g) || [])
    .filter((t) => /(?:\bfn\b|@vertex|@fragment|@compute|struct\s+\w+)/.test(t))
    .reduce((n, t) => n + Buffer.byteLength(t), 0);
}

function gzipLen(bufOrStr) {
  return gzipSync(typeof bufOrStr === 'string' ? Buffer.from(bufOrStr) : bufOrStr, { level: 9 }).length;
}

function brotliLen(bufOrStr, quality = 11) {
  return brotliCompressSync(typeof bufOrStr === 'string' ? Buffer.from(bufOrStr) : bufOrStr, {
    params: { [zc.BROTLI_PARAM_QUALITY]: quality },
  }).length;
}

export function buildPage({ dev = false, skipCompression = false } = {}) {
  const cssRaw = readSource('ui.css');
  const cssOut = packCss(cssRaw, dev);

  const criticalEntries = CRITICAL_MODULES.map((m) => {
    const raw = readSource(m.file);
    const packed = packCode(raw, dev);
    return {
      file: m.file,
      tier: m.tier,
      delivery: m.delivery,
      role: m.role,
      raw,
      packed,
      rawBytes: Buffer.byteLength(raw),
      packedBytes: Buffer.byteLength(packed),
      wgslRawBytes: wgslBytes(raw),
      wgslPackedBytes: wgslBytes(packed),
      gzipBytes: skipCompression ? 0 : gzipLen(packed),
      brotliBytes: skipCompression ? 0 : brotliLen(packed, 5),
    };
  });

  const jsFull = criticalEntries.map((e) => e.raw).join('\n');
  const js = packCode(jsFull, dev);

  const deferredEntries = DEFERRED_MODULES.map((d) => {
    const raw = d.files.map(readSource).join('\n');
    const packed = packCode(raw, dev);
    return {
      id: d.id,
      file: d.files.join('+'),
      files: d.files,
      tier: d.tier,
      delivery: d.delivery,
      role: d.role,
      raw,
      packed,
      rawBytes: Buffer.byteLength(raw),
      packedBytes: Buffer.byteLength(packed),
      wgslRawBytes: wgslBytes(raw),
      wgslPackedBytes: wgslBytes(packed),
      gzipBytes: skipCompression ? 0 : gzipLen(packed),
      brotliBytes: skipCompression ? 0 : brotliLen(packed, 5),
    };
  });

  const deferredHtml = deferredEntries
    .map((d) => `<script type="text/plain" id="${d.id}">${d.packed}</script>`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Windward</title>
<meta name="description" content="A tropical island in the browser, drawn with WebGPU.">
<meta property="og:title" content="Windward">
<meta property="og:description" content="A tropical island in the browser, drawn with WebGPU.">
<meta property="og:type" content="website">
<meta property="og:image" content="https://jordanz00.github.io/Windward/media/lagoon.jpg">
<meta name="twitter:card" content="summary_large_image">
<style>${cssOut}</style>
</head>
<body>
<canvas id="c"></canvas>
<div id="bootcover" aria-hidden="true"></div>
<div id="scrim"></div>
<div id="panel">
<p class="kicker">WebGPU</p>
<h1>Windward</h1>
<p class="lead">A tropical island in the browser, drawn with WebGPU.</p>
<button id="go" hidden>Enter</button>
<div id="load"><div id="track"><div id="bar"></div></div><p id="status">Starting</p></div>
<p id="fail" hidden></p>
<div class="q" role="group" aria-label="Detail">
<button type="button" data-q="lite">Lite</button>
<button type="button" data-q="low">Low</button>
<button type="button" data-q="med">Medium</button>
<button type="button" data-q="high">High</button>
</div>
<div class="q" role="group" aria-label="Surf fluid">
<button type="button" data-fluid="off">Surf Off</button>
<button type="button" data-fluid="low">Surf Low</button>
<button type="button" data-fluid="med">Surf Med</button>
<button type="button" data-fluid="high">Surf High</button>
</div>
<details class="more">
<summary>Look extras (on by default)</summary>
<div class="q" role="group" aria-label="Look extras">
<button type="button" data-look="taa">TAA</button>
<button type="button" data-look="fxaa">FXAA</button>
<button type="button" data-look="smaa">SMAA</button>
<button type="button" data-look="bloom">Bloom</button>
<button type="button" data-look="tdenoise">Denoise</button>
<button type="button" data-look="fsr">FSR</button>
<button type="button" data-look="hiz">Hi-Z</button>
<button type="button" data-look="msaa">MSAA</button>
<button type="button" data-look="deferred">Deferred</button>
<button type="button" data-look="gcull">GPU cull</button>
</div>
<p class="fine">These extras start on. Turn one off with its button or ?taa=0, ?fxaa=0, ?smaa=0, ?bloom=0, ?tdenoise=0, ?fsr=0, ?hiz=0, ?msaa=1, ?light=forward, ?gcull=0. Mesh shaders are not in WebGPU; GPU cull is the compute alternative.</p>
</details>
<div class="keys">
<b>Look</b><span>Mouse, or drag the right side. Click the picture if the mouse is not looking.</span>
<b>Move</b><span>WASD or arrows, or drag the left side. Shift or a full push runs. Space jumps. In the water, Q dives and Space rises. A phone uses Down and Up.</span>
<b>Fly</b><span>F. W follows your look. Space up, Q down. On a phone, drag the left side.</span>
<b>Places</b><span>1–8 change the view. Weather and the hour stay. Shift+1–6 are six places.</span>
<b>Watch</b><span>C hides the controls.</span>
</div>
<details class="more">
<summary>More keys</summary>
<div class="keys">
<b>Hour</b><span>T opens the hours. Back returns to the bar. Shift+T steps the hour.</span>
<b>Weather</b><span>R opens the weather. Back returns to the bar. Shift+R steps the weather.</span>
<b>Sound</b><span>N music. X effects. M mutes.</span>
<b>Bench</b><span>B times a fly-through. G flies the same path.</span>
<b>Menu</b><span>Esc releases the mouse, then opens this card.</span>
</div>
</details>
<p class="fine">Chrome or Edge + WebGPU (Metal on Mac). RIT/friends: <code>?rit</code> · Places <b>1–8</b> · <code>?perf</code> for fps/GPU. Weak GPU: <b>Lite</b> / <code>?q=lite</code>. Not Safari. MIT.</p>
</div>
<nav id="places" aria-label="Places"></nav>
<div id="chrome">
<nav id="hourmenu" aria-label="Time of day"></nav>
<nav id="weathermenu" aria-label="Weather"></nav>
<div id="chromebar">
<div class="grp">
<button id="placebtn" type="button">Places</button>
<button id="walkbtn" type="button" aria-pressed="true">Walk</button>
<button id="flybtn" type="button" aria-pressed="false">Fly</button>
<button id="sinkbtn" type="button" hidden aria-pressed="false">Down</button>
<button id="risebtn" type="button" hidden aria-pressed="false">Up</button>
<button id="watchbtn" type="button">Watch</button>
</div>
<div class="grp">
<button id="hourbtn" type="button">Hour</button>
<button id="skybtn" type="button">Weather</button>
</div>
<div class="grp">
<button id="musicbtn" type="button" aria-pressed="true">Music</button>
<button id="sfxbtn" type="button" aria-pressed="true">Sound</button>
</div>
</div>
</div>
<div id="caption"></div>
<button id="menubtn" type="button">Menu</button>
<div id="hint">Click to look</div>
<div id="stats" hidden></div>
${deferredHtml}
<script>${js}</script>
</body>
</html>
`;

  const htmlBuf = Buffer.from(html, 'utf8');
  const buildId = contentFingerprint(htmlBuf);
  const cssRawBytes = Buffer.byteLength(cssRaw);
  const cssPackedBytes = Buffer.byteLength(cssOut);
  const jsRawBytes = Buffer.byteLength(jsFull);
  const jsPackedBytes = Buffer.byteLength(js);
  const wgslRawBytes = wgslBytes(jsFull);
  const wgslPackedBytes = wgslBytes(js);
  const deferredRawBytes = deferredEntries.reduce((n, d) => n + d.rawBytes, 0);
  const deferredPackedBytes = deferredEntries.reduce((n, d) => n + d.packedBytes, 0);
  const deferredCombined = deferredEntries.map((d) => d.packed).join('\n');
  const criticalBuf = Buffer.from(cssOut + '\n' + js, 'utf8');
  const shellOverheadBytes = htmlBuf.length - cssPackedBytes - jsPackedBytes - deferredPackedBytes;

  const modules = [
    {
      file: 'ui.css',
      tier: 'critical',
      delivery: 'inline',
      role: 'UI stylesheet',
      rawBytes: cssRawBytes,
      packedBytes: cssPackedBytes,
      wgslRawBytes: 0,
      wgslPackedBytes: 0,
      gzipBytes: skipCompression ? 0 : gzipLen(cssOut),
      brotliBytes: skipCompression ? 0 : brotliLen(cssOut, 5),
    },
    ...criticalEntries.map(({ raw, packed, ...rest }) => rest),
    ...deferredEntries.map(({ raw, packed, files, ...rest }) => rest),
  ];

  const report = {
    dev,
    buildId,
    totals: {
      htmlRaw: htmlBuf.length,
      htmlGzip: skipCompression ? 0 : gzipLen(htmlBuf),
      htmlBrotli: skipCompression ? 0 : brotliLen(htmlBuf, 11),
      criticalRaw: criticalBuf.length,
      criticalGzip: skipCompression ? 0 : gzipLen(criticalBuf),
      criticalBrotli: skipCompression ? 0 : brotliLen(criticalBuf, 6),
      criticalJsRaw: jsRawBytes,
      criticalJsPacked: jsPackedBytes,
      criticalJsGzip: skipCompression ? 0 : gzipLen(js),
      criticalJsBrotli: skipCompression ? 0 : brotliLen(js, 6),
      wgslRaw: wgslRawBytes,
      wgslPacked: wgslPackedBytes,
      cssRaw: cssRawBytes,
      cssPacked: cssPackedBytes,
      cssGzip: skipCompression ? 0 : gzipLen(cssOut),
      cssBrotli: skipCompression ? 0 : brotliLen(cssOut, 6),
      shellOverheadBytes,
      deferredChunks: deferredEntries.length,
      deferredRaw: deferredRawBytes,
      deferredPacked: deferredPackedBytes,
      deferredGzip: skipCompression ? 0 : gzipLen(deferredCombined),
      deferredBrotli: skipCompression ? 0 : brotliLen(deferredCombined, 6),
    },
    modules,
  };

  return { html, htmlBuf, report };
}

function kb(n) {
  return (n / KiB).toFixed(1) + ' KiB';
}

function fmtDelta(d) {
  if (d === 0) return '0 B';
  const sign = d > 0 ? '+' : '-';
  const abs = Math.abs(d);
  return abs >= KiB ? `${sign}${(abs / KiB).toFixed(1)} KiB` : `${sign}${abs} B`;
}

function loadPreviousReport() {
  if (!existsSync(LAST_REPORT_PATH)) return null;
  try {
    return JSON.parse(readFileSync(LAST_REPORT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function computeDeltas(report, prev) {
  if (!prev || !prev.totals || !Array.isArray(prev.modules)) return null;
  const prevMap = new Map(prev.modules.map((m) => [m.file, m]));
  const moduleDeltas = [];
  const flags = [];

  for (const m of report.modules) {
    const p = prevMap.get(m.file);
    const packedDelta = p ? m.packedBytes - p.packedBytes : m.packedBytes;
    const gzipDelta = p ? m.gzipBytes - p.gzipBytes : m.gzipBytes;
    moduleDeltas.push({ file: m.file, isNew: !p, packedDelta, gzipDelta });
    if (!p && m.packedBytes >= LARGE_ADD_RAW_BYTES) {
      flags.push(`NEW large module ${m.file}: ${kb(m.packedBytes)} packed (${kb(m.gzipBytes)} gzip)`);
    } else if (p && (packedDelta >= LARGE_ADD_RAW_BYTES || gzipDelta >= LARGE_ADD_GZIP_BYTES)) {
      flags.push(`LARGE growth in ${m.file}: ${fmtDelta(packedDelta)} packed, ${fmtDelta(gzipDelta)} gzip`);
    }
  }

  const critGzipDelta = report.totals.criticalGzip - prev.totals.criticalGzip;
  const htmlGzipDelta = report.totals.htmlGzip - prev.totals.htmlGzip;
  const htmlRawDelta = report.totals.htmlRaw - prev.totals.htmlRaw;
  if (critGzipDelta >= LARGE_CRIT_GZIP_DELTA) {
    flags.push(`LARGE criticalGzip jump: ${fmtDelta(critGzipDelta)}`);
  }

  return {
    prevBuildId: prev.buildId || prev.sha256 || null,
    htmlRawDelta,
    htmlGzipDelta,
    htmlBrotliDelta: report.totals.htmlBrotli - prev.totals.htmlBrotli,
    criticalGzipDelta: critGzipDelta,
    moduleDeltas: Object.fromEntries(moduleDeltas.map((d) => [d.file, d])),
    flags,
  };
}

function printReport(report, deltas) {
  const t = report.totals;
  const wgslPct = t.criticalJsPacked ? ((t.wgslPacked / t.criticalJsPacked) * 100).toFixed(1) : '0.0';
  console.log(`build — index.html${report.dev ? ' (dev)' : ''} [id:${report.buildId}]`);
  console.log(
    `  total HTML     ${kb(t.htmlRaw).padStart(9)} raw | ${kb(t.htmlGzip).padStart(9)} gzip | ${kb(t.htmlBrotli).padStart(9)} brotli` +
      (deltas ? `  (delta: ${fmtDelta(deltas.htmlRawDelta)} raw, ${fmtDelta(deltas.htmlGzipDelta)} gzip)` : ''),
  );
  console.log(
    `  critical pack  ${kb(t.criticalRaw).padStart(9)} raw | ${kb(t.criticalGzip).padStart(9)} gzip | ${kb(t.criticalBrotli).padStart(9)} brotli` +
      (deltas ? `  (delta: ${fmtDelta(deltas.criticalGzipDelta)} gzip)` : ''),
  );
  console.log(
    `  critical JS    ${kb(t.criticalJsPacked).padStart(9)} packed (${kb(t.criticalJsRaw)} src) | WGSL ${kb(t.wgslPacked)} (${wgslPct}% of JS)`,
  );
  console.log(
    `  CSS + shell    CSS ${kb(t.cssPacked)} packed (${kb(t.cssGzip)} gzip) | HTML shell ${kb(t.shellOverheadBytes)}`,
  );
  console.log(
    `  deferred (${t.deferredChunks})   ${kb(t.deferredPacked).padStart(9)} packed (${kb(t.deferredRaw)} src) | ${kb(t.deferredGzip)} gzip | ${kb(t.deferredBrotli)} brotli`,
  );

  const sorted = [...report.modules].sort((a, b) => b.gzipBytes - a.gzipBytes);
  console.log('  per-module breakdown (sorted by standalone gzip):');
  console.log('    module               tier       deliv    packed      wgsl      gzip    brotli   delta(gz)');
  for (const m of sorted) {
    const d = deltas && deltas.moduleDeltas[m.file];
    const dStr = d ? (d.isNew ? 'NEW' : fmtDelta(d.gzipDelta)) : '-';
    console.log(
      `    ${m.file.padEnd(20)} ${m.tier.padEnd(10)} ${m.delivery.padEnd(8)} ` +
        `${kb(m.packedBytes).padStart(9)} ${kb(m.wgslPackedBytes).padStart(9)} ` +
        `${kb(m.gzipBytes).padStart(9)} ${kb(m.brotliBytes).padStart(9)} ${dStr.padStart(11)}`,
    );
  }
  if (deltas && deltas.flags.length) {
    for (const f of deltas.flags) console.log('  ALERT: ' + f);
  }
}

function main() {
  const argv = new Set(process.argv.slice(2));
  const dev = argv.has('--dev');
  const noGate = argv.has('--no-gate');
  const noSave = argv.has('--no-save');
  const wantJson = argv.has('--json');
  const quiet = argv.has('--quiet');
  const checkRepro = argv.has('--check-repro');

  if (checkRepro) {
    const a = buildPage({ dev: false, skipCompression: true });
    const b = buildPage({ dev: false, skipCompression: true });
    if (a.report.buildId !== b.report.buildId || !a.htmlBuf.equals(b.htmlBuf)) {
      console.error('build FAIL: non-deterministic output between consecutive in-memory builds');
      process.exit(1);
    }
    const outPath = join(root, 'index.html');
    let matchesDisk = null;
    if (existsSync(outPath)) {
      const disk = readFileSync(outPath);
      matchesDisk = disk.equals(a.htmlBuf);
      if (!matchesDisk) {
        console.error('build FAIL: index.html on disk differs from deterministic fresh build — run node source/build.mjs');
        process.exit(1);
      }
    }
    if (wantJson) {
      console.log(JSON.stringify({ reproducible: true, buildId: a.report.buildId, matchesDisk }, null, 2));
    } else if (!quiet) {
      console.log(`REPRO OK id:${a.report.buildId} (2x in-memory identical${matchesDisk === true ? ', matches disk index.html' : ''})`);
    }
    return;
  }

  const prev = !dev ? loadPreviousReport() : null;
  const { html, report } = buildPage({ dev });
  const deltas = computeDeltas(report, prev);

  const outPath = join(root, 'index.html');
  writeFileSync(outPath, html, 'utf8');

  if (!dev && !noSave) {
    writeFileSync(LAST_REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }

  if (wantJson) {
    console.log(JSON.stringify({ ...report, deltas }, null, 2));
  } else if (!quiet) {
    printReport(report, deltas);
  }

  if (!noGate && !dev) {
    const args = [join(root, 'source', 'budget-gate.mjs'), '--skip-build'];
    if (wantJson) args.push('--json');
    const r = spawnSync(process.execPath, args, {
      cwd: root,
      stdio: wantJson ? ['ignore', 'ignore', 'inherit'] : 'inherit',
    });
    if (r.status !== 0) process.exit(r.status || 1);
  }
}

const isCli =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);
if (isCli) {
  try {
    main();
  } catch (err) {
    console.error('build FAIL: ' + (err && err.message ? err.message : err));
    process.exit(1);
  }
}
