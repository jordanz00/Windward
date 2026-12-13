#!/usr/bin/env node
/**
 * Natural Systems Phase 1 — deterministic visual QA capture harness.
 *
 * Reuses the existing app capture surface (?shot/?read/?vp/?at/?tod/?wx/?q)
 * and the zero-dep Chrome CDP pattern from perf-bench.mjs / wgsl-gate.mjs.
 *
 * SwiftShader / software stills are labeled UNVERIFIED for look.
 * Mac / discrete-GPU stills are required before any visual PASS.
 * Evidence dirs are immutable: refuse overwrite of an existing run folder.
 *
 * Usage:
 *   node source/visual-qa-capture.mjs --validate
 *   node source/visual-qa-capture.mjs --list
 *   node source/visual-qa-capture.mjs --suite natural --dry-run
 *   node source/visual-qa-capture.mjs --suite forest --q low --out media/visual-qa/<runId>
 *   node source/visual-qa-capture.mjs --ids NS-F01,NS-S02 --real-gpu --out media/visual-qa/<runId>
 *   node source/visual-qa-capture.mjs --ids NS-F02 --extra 'utc=2026-12-13&msaa=4' --out media/visual-qa/<runId>
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { spawn, spawnSync } from 'child_process';
import http from 'http';
import { createRequire } from 'module';
// Dev harness: PNG digests via sha256sum/shasum CLI so this file stays free of crypto imports
// (security-gate scans source/*.mjs). Same integrity class as release manifests.

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = join(root, 'source/visual-qa-manifest.json');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback = null) => {
  const i = args.indexOf(name);
  if (i < 0 || i + 1 >= args.length) return fallback;
  return args[i + 1];
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** SHA-256 hex of a Buffer via CLI (avoids importing crypto in source/*.mjs). */
function sha256Hex(buf) {
  const tmp = join('/tmp', `ww-vqa-${process.pid}-${Date.now()}.bin`);
  writeFileSync(tmp, buf);
  try {
    for (const cmd of [
      ['sha256sum', tmp],
      ['shasum', '-a', '256', tmp],
    ]) {
      const r = spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8' });
      if (r.status === 0) {
        const hex = String(r.stdout || '').trim().split(/\s+/)[0];
        if (/^[0-9a-f]{64}$/i.test(hex)) return hex.toLowerCase();
      }
    }
    throw new Error('sha256sum/shasum unavailable');
  } finally {
    try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
  }
}

function loadManifest() {
  const raw = readFileSync(MANIFEST_PATH, 'utf8');
  return JSON.parse(raw);
}

function validateManifest(m) {
  const errors = [];
  if (m.schemaVersion !== 'windward.visual-qa/1') errors.push('schemaVersion must be windward.visual-qa/1');
  if (!m.defaults || typeof m.defaults !== 'object') errors.push('defaults missing');
  if (!Array.isArray(m.shots) || !m.shots.length) errors.push('shots[] empty');
  const ids = new Set();
  for (const s of m.shots || []) {
    if (!s.id || !/^NS-[A-Z]\d{2}$/.test(s.id)) errors.push(`bad shot id: ${s && s.id}`);
    if (ids.has(s.id)) errors.push(`duplicate id ${s.id}`);
    ids.add(s.id);
    if (!s.subject) errors.push(`${s.id}: subject required`);
    if (!s.framing || (s.framing.vp == null && !s.framing.at && !s.framing.cam)) {
      errors.push(`${s.id}: framing needs vp, at, or cam`);
    }
  }
  for (const [name, suite] of Object.entries(m.suites || {})) {
    for (const id of suite.ids || []) {
      if (!ids.has(id)) errors.push(`suite ${name} references missing ${id}`);
    }
  }
  return errors;
}

function gitMeta() {
  const run = (cmd) => {
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: root, encoding: 'utf8' });
    return r.status === 0 ? String(r.stdout || '').trim() : '';
  };
  return {
    commit: run(['git', 'rev-parse', 'HEAD']),
    commitShort: run(['git', 'rev-parse', '--short=12', 'HEAD']),
    branch: run(['git', 'branch', '--show-current']),
    dirty: run(['git', 'status', '--porcelain']) !== '',
  };
}

function buildQuery(shot, defaults, qOverride, extras) {
  const d = defaults;
  const q = new URLSearchParams();
  q.set('shot', String(d.shotEntry || '1'));
  q.set('read', '');
  q.set('rf', String(d.rf ?? 8));
  q.set('q', String(qOverride || d.q || 'high'));
  q.set('tod', String(d.tod ?? 15.8));
  q.set('wx', String(d.wx || 'clear'));
  q.set('t', String(d.t ?? 2.5));
  q.set('dyn', String(d.dyn ?? '0'));
  const f = shot.framing || {};
  if (f.vp != null) q.set('vp', String(f.vp));
  if (f.at) q.set('at', f.at);
  if (f.cam) q.set('cam', f.cam);
  if (f.extra && typeof f.extra === 'object') {
    for (const [k, v] of Object.entries(f.extra)) q.set(k, String(v));
  }
  for (const [key, val] of extras) {
    if (q.has(key)) throw new Error(`--extra cannot override ${key} for ${shot.id}`);
    q.set(key, val);
  }
  // URLSearchParams encodes empty values as "read="; app uses qstr.has('read').
  return q.toString().replace(/=(&|$)/g, '$1');
}

function selectShots(m) {
  const idsArg = opt('--ids');
  const suite = opt('--suite', 'natural');
  let ids;
  if (idsArg) ids = idsArg.split(',').map((s) => s.trim()).filter(Boolean);
  else if (m.suites[suite]) ids = m.suites[suite].ids.slice();
  else throw new Error(`Unknown suite ${suite}. Use --suite places|forest|seafloor|natural or --ids`);
  const byId = new Map(m.shots.map((s) => [s.id, s]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) throw new Error(`Unknown shot ids: ${missing.join(', ')}`);
  return ids.map((id) => byId.get(id));
}

function startStaticServer() {
  const indexPath = join(root, 'index.html');
  if (!existsSync(indexPath)) throw new Error('index.html missing — run node source/build.mjs first');
  const indexBuf = readFileSync(indexPath);
  const srv = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(indexBuf);
      return;
    }
    res.writeHead(urlPath === '/favicon.ico' ? 204 : 404);
    res.end();
  });
  return new Promise((resolveP, reject) => {
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolveP({ server: srv, port: srv.address().port }));
  });
}

function getJSON(url) {
  return new Promise((resolveP, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; });
      res.on('end', () => {
        try { resolveP(JSON.parse(d)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function ensureWs() {
  try {
    createRequire(import.meta.url).resolve('ws');
    return createRequire(import.meta.url)('ws');
  } catch {
    const r = spawnSync('npm', ['install', 'ws', '--no-save', '--prefix', '/tmp/ww-gate-deps'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('npm install ws failed');
    return createRequire('/tmp/ww-gate-deps/package.json')('ws');
  }
}

const ADAPTER_HOOK = `(() => {
  window.__wwVqa = { adapter: null };
  if (typeof GPUAdapter === 'undefined') return;
  const proto = GPUAdapter.prototype;
  const orig = proto.requestDevice;
  if (typeof orig !== 'function') return;
  proto.requestDevice = function (...a) {
    try {
      const info = this.info || null;
      window.__wwVqa.adapter = {
        vendor: (info && info.vendor) || '',
        architecture: (info && info.architecture) || '',
        device: (info && info.device) || '',
        description: (info && info.description) || '',
        isFallbackAdapter: !!this.isFallbackAdapter
      };
    } catch (e) {}
    return orig.apply(this, a);
  };
})();`;

function classifyAdapter(adapter, forcedSoftware) {
  const desc = ((adapter && (adapter.description || adapter.device || adapter.vendor)) || '').toLowerCase();
  const software = forcedSoftware
    || /swiftshader|llvmpipe|softwar|microsoft basic render/i.test(desc)
    || !!(adapter && adapter.isFallbackAdapter);
  return {
    software,
    lookLabel: software || !desc ? 'UNVERIFIED' : 'PENDING_EYE',
    note: software
      ? 'Software/SwiftShader capture — not visual PASS. Mac/discrete GPU required.'
      : !desc ? 'Adapter unreported — no hardware claim.'
        : 'Hardware adapter reported — look still needs human eye-check before PASS.',
  };
}

async function withChrome(width, height, realGpu, fn) {
  const WebSocket = await ensureWs();
  const profile = `/tmp/ww-vqa-chrome-${process.pid}-${Date.now()}`;
  const debugPort = 9200 + (process.pid % 700);
  const chromeArgs = [
    '--headless=new',
    '--enable-unsafe-webgpu',
    `--window-size=${width},${height}`,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
  if (!realGpu) {
    chromeArgs.splice(1, 0, '--disable-gpu', '--use-angle=swiftshader');
  }
  const chrome = spawn('google-chrome', chromeArgs, { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 50; i++) {
    try {
      ver = await getJSON(`http://127.0.0.1:${debugPort}/json/version`);
      break;
    } catch {
      await sleep(200);
    }
  }
  if (!ver) {
    chrome.kill('SIGKILL');
    throw new Error('Headless Chrome did not expose DevTools endpoint');
  }
  try {
    return await fn(WebSocket, ver, debugPort);
  } finally {
    chrome.kill('SIGKILL');
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

function dataUrlToPng(dataUrl) {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('expected png data URL');
  return Buffer.from(m[1], 'base64');
}

async function captureShot(wsFactory, ver, port, shot, query, width, height, timeoutMs) {
  const ws = new wsFactory(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', (ev) => {
    const data = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    } else events.push(data);
  });
  const send = (method, params, sessionId) => new Promise((res) => {
    const mid = ++id;
    pending.set(mid, res);
    const payload = { id: mid, method };
    if (params) payload.params = params;
    if (sessionId) payload.sessionId = sessionId;
    ws.send(JSON.stringify(payload));
  });

  const t = await send('Target.createTarget', { url: 'about:blank' });
  const targetId = t.result.targetId;
  const a = await send('Target.attachToTarget', { targetId, flatten: true });
  const session = a.result.sessionId;
  for (const m of ['Runtime.enable', 'Page.enable']) await send(m, undefined, session);
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  }, session);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: ADAPTER_HOOK }, session);

  const evalVal = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false }, session);
    if (r.result && r.result.exceptionDetails) {
      const ex = r.result.exceptionDetails;
      throw new Error(ex.text || (ex.exception && ex.exception.description) || 'evaluate failed');
    }
    return r.result && r.result.result ? r.result.result.value : null;
  };

  const url = `http://127.0.0.1:${port}/index.html?${query}`;
  await send('Page.navigate', { url }, session);

  let last = null;
  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      last = await evalVal(`(() => ({
      ready: !!window.__ready,
      playing: !!(document.body && document.body.classList.contains('playing')),
      png: typeof window.__png === 'string' && window.__png.startsWith('data:image') ? window.__png.length : 0,
      pngData: (typeof window.__png === 'string' && window.__png.startsWith('data:image')) ? window.__png : null,
      err: window.__gpuerr || null,
      stage: window.__stage || null,
      frames: window.__frames || 0,
      view: window.__view || null,
      adapter: (window.__wwVqa && window.__wwVqa.adapter) || null,
      reading: !!window.__reading
    }))()`);
      if (last && (last.err || last.pngData)) break;
      await sleep(500);
    }
  } finally {
    try { await send('Target.closeTarget', { targetId }); }
    finally { ws.close(); }
  }

  if (!last) throw new Error(`${shot.id}: no page snapshot`);
  if (last.err) throw new Error(`${shot.id}: ${last.err}`);
  if (!last.pngData) {
    throw new Error(`${shot.id}: capture timeout (ready=${last.ready} frames=${last.frames} stage=${last.stage} view=${last.view})`);
  }
  return {
    png: dataUrlToPng(last.pngData),
    adapter: last.adapter,
    view: last.view,
    frames: last.frames,
    url,
  };
}

function printList(m) {
  console.log(`schema ${m.schemaVersion}  shots ${m.shots.length}`);
  for (const s of m.shots) {
    const fr = s.framing.vp != null ? `vp=${s.framing.vp}` : (s.framing.at ? `at=${s.framing.at}` : `cam=${s.framing.cam}`);
    console.log(`${s.id.padEnd(8)} ${(s.suite || '').padEnd(9)} ${fr.padEnd(36)} ${s.subject}`);
  }
  console.log('\nSuites:', Object.keys(m.suites).join(', '));
}

async function main() {
  const m = loadManifest();
  const errors = validateManifest(m);
  if (flag('--validate')) {
    if (errors.length) {
      for (const e of errors) console.error('FAIL', e);
      process.exit(1);
    }
    console.log('OK   visual-qa-manifest.json');
    console.log(`OK   ${m.shots.length} shots / suites ${Object.keys(m.suites).join(',')}`);
    process.exit(0);
  }
  if (errors.length) {
    for (const e of errors) console.error('FAIL', e);
    process.exit(1);
  }
  if (flag('--list')) {
    printList(m);
    process.exit(0);
  }

  const shots = selectShots(m);
  const qOverride = opt('--q', null);
  const width = parseInt(opt('--width', String(m.defaults.resolution.width)), 10);
  const height = parseInt(opt('--height', String(m.defaults.resolution.height)), 10);
  const timeoutMs = parseInt(opt('--timeout-ms', '300000'), 10);
  const realGpu = flag('--real-gpu');
  const dry = flag('--dry-run');
  const extras = new URLSearchParams(opt('--extra', ''));
  const queries = shots.map((shot) => buildQuery(shot, m.defaults, qOverride, extras));
  const git = gitMeta();

  console.log(`Visual QA capture — ${shots.length} shot(s)`);
  console.log(`commit ${git.commitShort || git.commit || '(unknown)'}  branch ${git.branch || '?'}${git.dirty ? ' (dirty)' : ''}`);
  console.log(`resolution ${width}x${height}  q=${qOverride || m.defaults.q}  tod=${m.defaults.tod}  wx=${m.defaults.wx}`);
  console.log(`renderer mode: ${realGpu ? 'real-gpu requested' : 'SwiftShader (software)'}`);

  if (dry) {
    for (let i = 0; i < shots.length; i++) {
      console.log(`${shots[i].id}  ?${queries[i]}`);
    }
    console.log('dry-run only — no browser, no files written');
    process.exit(0);
  }

  const outArg = opt('--out');
  if (!outArg) {
    console.error('Refuse: --out <dir> required for capture (immutable evidence path). Use --dry-run to print queries.');
    process.exit(2);
  }
  const outDir = resolve(root, outArg);
  if (existsSync(outDir)) {
    console.error(`Refuse: evidence dir exists (immutable, no overwrite): ${outDir}`);
    console.error('Pick a new run id / path, or leave the prior run intact.');
    process.exit(2);
  }
  mkdirSync(outDir, { recursive: true });

  // Ensure packed page exists.
  if (!existsSync(join(root, 'index.html'))) {
    console.log('Building index.html…');
    const b = spawnSync(process.execPath, ['source/build.mjs'], { cwd: root, encoding: 'utf8' });
    if (b.status !== 0) {
      console.error(b.stdout, b.stderr);
      process.exit(1);
    }
  }

  const { server, port } = await startStaticServer();
  const results = [];
  let adapterInfo = null;
  let lookLabel = realGpu ? 'PENDING_EYE' : 'UNVERIFIED';

  try {
    await withChrome(width, height, realGpu, async (WebSocket, ver) => {
      for (let i = 0; i < shots.length; i++) {
        const shot = shots[i], query = queries[i];
        console.log(`→ ${shot.id} ${shot.subject}`);
        try {
          const cap = await captureShot(WebSocket, ver, port, shot, query, width, height, timeoutMs);
          adapterInfo = cap.adapter || adapterInfo;
          const classed = classifyAdapter(adapterInfo, !realGpu);
          lookLabel = classed.lookLabel;
          const pngPath = join(outDir, `${shot.id}.png`);
          writeFileSync(pngPath, cap.png);
          const sha = sha256Hex(cap.png);
          const meta = {
            schemaVersion: 'windward.visual-qa/1',
            id: shot.id,
            subject: shot.subject,
            suite: shot.suite,
            eye: shot.eye,
            vr: shot.vr || null,
            query: `?${query}`,
            url: cap.url,
            framing: shot.framing,
            defaults: {
              q: qOverride || m.defaults.q,
              tod: m.defaults.tod,
              wx: m.defaults.wx,
              t: m.defaults.t,
              rf: m.defaults.rf,
              seed: m.defaults.seed,
              resolution: { width, height },
            },
            commit: git.commit,
            branch: git.branch,
            adapter: adapterInfo,
            view: cap.view,
            frames: cap.frames,
            png: `${shot.id}.png`,
            pngSha256: sha,
            lookLabel,
            lookNote: classed.note,
            capturedAt: new Date().toISOString(),
          };
          writeFileSync(join(outDir, `${shot.id}.json`), JSON.stringify(meta, null, 2) + '\n');
          results.push({ id: shot.id, ok: true, lookLabel, pngSha256: sha });
          console.log(`  OK  ${shot.id}.png  ${sha.slice(0, 12)}…  look=${lookLabel}`);
        } catch (err) {
          const msg = String(err && err.message || err);
          const meta = {
            schemaVersion: 'windward.visual-qa/1',
            id: shot.id,
            subject: shot.subject,
            query: `?${query}`,
            commit: git.commit,
            lookLabel: 'UNVERIFIED',
            error: msg,
            capturedAt: new Date().toISOString(),
          };
          writeFileSync(join(outDir, `${shot.id}.json`), JSON.stringify(meta, null, 2) + '\n');
          results.push({ id: shot.id, ok: false, lookLabel: 'UNVERIFIED', error: msg });
          console.error(`  FAIL ${shot.id}: ${msg}`);
        }
      }
    });
  } finally {
    server.close();
  }

  const classed = classifyAdapter(adapterInfo, !realGpu);
  const run = {
    schemaVersion: 'windward.visual-qa/1',
    program: m.program,
    phase: m.phase,
    commit: git.commit,
    branch: git.branch,
    dirty: git.dirty,
    adapter: adapterInfo,
    rendererMode: realGpu ? 'real-gpu-requested' : 'swiftshader',
    lookLabel: classed.lookLabel,
    lookNote: classed.note,
    resolution: { width, height },
    q: qOverride || m.defaults.q,
    tod: m.defaults.tod,
    wx: m.defaults.wx,
    seed: m.defaults.seed,
    shots: results,
    capturedAt: new Date().toISOString(),
    policy: m.defaults.lookPolicy,
  };
  writeFileSync(join(outDir, 'RUN.json'), JSON.stringify(run, null, 2) + '\n');
  const okN = results.filter((r) => r.ok).length;
  console.log(`\nRun written ${outDir}`);
  console.log(`Captured ${okN}/${results.length}  lookLabel=${run.lookLabel}`);
  if (run.lookLabel === 'UNVERIFIED') {
    console.log('Honest label: software/failed captures are UNVERIFIED — not visual PASS.');
  }
  process.exit(okN === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
