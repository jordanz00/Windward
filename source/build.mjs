import { readFileSync, writeFileSync } from 'fs';
import { gzipSync, brotliCompressSync, constants as zc } from 'zlib';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import { packCode, packCss } from './pack.mjs';
import { CRITICAL_FILES, DEFERRED_FILES } from './page-parts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(root, 'source', name), 'utf8');
const css = read('ui.css');
// Critical files run before the first frame. Deferred files stay in this same
// HTML file and start later. See source/page-parts.mjs.
const parts = CRITICAL_FILES;
const deferred = DEFERRED_FILES;
// Source stays readable. The shipped page is compacted: comments and spare whitespace
// are removed, but names and template-literal structure stay intact so errors still
// map to written code. --dev keeps the source whole.
const dev = process.argv.includes('--dev');
const noGate = process.argv.includes('--no-gate');

const pack = (text) => packCode(text, dev);

const jsFull = parts.map(read).join('\n');
const js = pack(jsFull);
const cssOut = packCss(css, dev);
const deferredBlocks = deferred.map((d) => {
  const body = pack(d.files.map(read).join('\n'));
  return { id: d.id, body, raw: d.files.map(read).join('\n') };
});
const deferredHtml = deferredBlocks
  .map((d) => `<script type="text/plain" id="${d.id}">${d.body}</script>`)
  .join('\n');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Windward</title>
<meta name="description" content="A tropical island you can walk, swim and fly in the browser. One HTML file drawn with WebGPU: no images, no 3D models, no audio files, no libraries.">
<meta property="og:title" content="Windward">
<meta property="og:description" content="A tropical island you can walk, swim and fly in the browser. One HTML file drawn with WebGPU: no images, no 3D models, no audio files, no libraries.">
<meta property="og:type" content="website">
<meta property="og:image" content="https://jordanz00.github.io/Windward/media/lagoon.jpg">
<meta name="twitter:card" content="summary_large_image">
<style>${cssOut}</style>
</head>
<body>
<canvas id="c"></canvas>
<div id="scrim"></div>
<div id="panel">
<p class="kicker">A leeward coast</p>
<h1>Windward</h1>
<p class="lead">A coast drawn when the page opens. Clear water in the lagoon, swell offshore, a day that passes and weather that comes and goes. Nothing to tune. Click the water and watch it answer.</p>
<button id="go" hidden>Enter</button>
<div id="load"><div id="track"><div id="bar"></div></div><p id="status">Reading the chart</p></div>
<p id="fail" hidden></p>
<div class="q" role="group" aria-label="Detail">
<button type="button" data-q="low">Low</button>
<button type="button" data-q="med">Medium</button>
<button type="button" data-q="high">High</button>
</div>
<div class="keys">
<b>Look</b><span>Move the mouse. If it is not looking, click the view. Esc releases.</span>
<b>Walk</b><span>WASD or arrow keys. Shift runs. Space jumps. In water, Q dives and Space rises.</span>
<b>Fly</b><span>F or Fly. W flies where you look. Space up, Q down, Shift faster.</span>
<b>Places</b><span>One control. Places or keys 1–7 snap the camera to that look instantly; weather, clouds, and hour stay put. 7 is the forest. Shift+1–6 still jumps to the six geographic spots.</span>
<b>Watch</b><span>Hide the interface. C does the same.</span>
<b>Day</b><span>T next hour, R weather. N music. X sound effects.</span>
<b>Shift 1 – 6</b><span>Palm beach, cliff overlook, from above, lagoon shallows, offshore, coral garden</span>
<b>B / G</b><span>Timed bench path / scenic fly of the same route. Quality preset stays fixed</span>
<b>Esc</b><span>Release look, then open this card</span>
</div>
<p class="fine">Best in Chrome. On a phone, drag to look while walking; tap the water. One HTML file, MIT licensed.</p>
</div>
<nav id="places" aria-label="Places"></nav>
<div id="chrome">
<nav id="hourmenu" aria-label="Time of day"></nav>
<nav id="weathermenu" aria-label="Weather"></nav>
<div id="chromebar">
<button id="placebtn" type="button">Places</button>
<button id="walkbtn" type="button" aria-pressed="true">Walk</button>
<button id="flybtn" type="button" aria-pressed="false">Fly</button>
<button id="watchbtn" type="button">Watch</button>
<button id="hourbtn" type="button">Hour</button>
<button id="skybtn" type="button">Weather</button>
<button id="musicbtn" type="button" aria-pressed="true">Music</button>
<button id="sfxbtn" type="button" aria-pressed="true">SFX On</button>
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

const outPath = join(root, 'index.html');
writeFileSync(outPath, html);
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
const wgsl = (text) => (text.match(/`[^`]*`/g) || []).filter((t) => /(?:\bfn\b|@vertex|@fragment|@compute|struct\s+\w+)/.test(t)).reduce((n, t) => n + Buffer.byteLength(t), 0);
const htmlBuf = Buffer.from(html);
const gz = gzipSync(htmlBuf, { level: 9 });
const br = brotliCompressSync(htmlBuf, { params: { [zc.BROTLI_PARAM_QUALITY]: 11 } });
const criticalBuf = Buffer.from(cssOut + '\n' + js);
const critGz = gzipSync(criticalBuf, { level: 9 });
const defRaw = deferredBlocks.reduce((n, d) => n + Buffer.byteLength(d.body), 0);
console.log('source     ' + kb(Buffer.byteLength(jsFull) + Buffer.byteLength(css)) + ', of which script ' + kb(Buffer.byteLength(jsFull)) + ' and in it shaders ' + kb(wgsl(jsFull)));
console.log('index.html ' + kb(htmlBuf.length) + (dev ? ' (dev build)' : '') + ', gzip ' + kb(gz.length) + ', brotli ' + kb(br.length) + ', of which script ' + kb(Buffer.byteLength(js)) + ' and in it shaders ' + kb(wgsl(js)));
console.log('critical   gzip ' + kb(critGz.length) + ' (css+js); deferred raw ' + kb(defRaw) + ' (' + deferredBlocks.length + ' chunk' + (deferredBlocks.length === 1 ? '' : 's') + ')');

if (!noGate && !dev && process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = spawnSync(process.execPath, [join(root, 'source', 'budget-gate.mjs'), '--skip-build'], {
    cwd: root,
    stdio: 'inherit',
  });
  if (r.status !== 0) process.exit(r.status || 1);
}

// Names the health gate imports. The pack lists stay in page-parts.mjs.
export const CRITICAL_MODULES = CRITICAL_FILES;
export const DEFERRED_MODULES = DEFERRED_FILES;
export const ALL_JS_FILES = [
  ...CRITICAL_FILES,
  ...DEFERRED_FILES.flatMap((d) => d.files),
];

export function buildPage() {
  const htmlBuf = Buffer.from(html);
  return { htmlBuf, report: { buildId: String(htmlBuf.length) } };
}
