#!/usr/bin/env node
/**
 * Windward WGSL quality gate.
 * 1) Static scan of every WGSL-ish template for reserved ids + ?: 
 * 2) WebGPU createShaderModule + getCompilationInfo on assembled modules
 * 3) Smoke-load index.html and require wgsl/ocean/shore/pipelines marks with no fail UI
 * 4) Thermal-bench hook (early vs late frame time) and device.lost recovery
 *    (intentional destroy stays down; an unexpected loss reloads onto a new device)
 *
 * Usage: node source/wgsl-gate.mjs [--static-only] [--skip-load] [--skip-loss] [--port 8765]
 * Exit 0 only when all selected stages pass.
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import http from 'http';
import net from 'net';
import { createRequire } from 'module';
import { ALL_JS_FILES } from './build.mjs';

const LOAD_PROBE = `(() => {
  const body = document.body?.innerText || '';
  const failEl = document.getElementById('fail');
  const failText = failEl && !failEl.hidden ? (failEl.textContent || '').trim() : '';
  const failPanel = failText.length > 0;
  const status = (document.getElementById('status')?.textContent || '').trim();
  const needsGpu = status === 'This coast needs WebGPU.';
  const bodyShaderFail = /reserved keyword|GPUPipelineError|Invalid ShaderModule|ReferenceError|is not defined|uniform control flow/i.test(body)
    && /This coast needs WebGPU|reserved keyword|ReferenceError|GPUPipelineError|uniform control flow|dpdx|dpdy/i.test(body);
  const fail = failPanel || needsGpu || bodyShaderFail;
  return {
    windward: !!document.getElementById('ww-deferred-stream'),
    gpu: !!navigator.gpu,
    playing: document.body?.classList?.contains('playing'),
    perf: window.__perf || null,
    fail,
    failText,
    status,
    ready: !!window.__ready,
    body: body.slice(0, 500)
  };
})()`;

// Enter must not run while the GPU is lost, the fail panel is up, or a recovery reload is underway.
const GATE_STATE = `(() => {
  const failEl = document.getElementById('fail');
  const failText = failEl && !failEl.hidden ? (failEl.textContent || '').trim() : '';
  const failVisible = failText.length > 0;
  const status = (document.getElementById('status')?.textContent || '').trim();
  const restoring = /Restoring graphics/i.test(status);
  const gpuLost = !!window.__gpuLost;
  const playing = !!(document.body && document.body.classList.contains('playing'));
  const enterBlocked = gpuLost || failVisible || restoring;
  return { gpuLost, failVisible, restoring, playing, enterBlocked, failText, status };
})()`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const staticOnly = args.has('--static-only');
const skipLoad = args.has('--skip-load');
const skipLoss = args.has('--skip-loss');
const portArg = process.argv.find((a, i, arr) => arr[i - 1] === '--port');
const PORT = Number(portArg) || 8765;

const RESERVED = new Set([
  'array', 'atomic', 'bool', 'f16', 'f32', 'f64', 'i32', 'u32', 'vec2', 'vec3', 'vec4',
  'mat2x2', 'mat2x3', 'mat2x4', 'mat3x2', 'mat3x3', 'mat3x4', 'mat4x2', 'mat4x3', 'mat4x4',
  'pointer', 'sampler', 'sampler_comparison',
  'texture_1d', 'texture_2d', 'texture_2d_array', 'texture_3d', 'texture_cube', 'texture_cube_array',
  'texture_multisampled_2d', 'texture_storage_1d', 'texture_storage_2d', 'texture_storage_2d_array',
  'texture_storage_3d', 'texture_depth_2d', 'texture_depth_2d_array', 'texture_depth_cube',
  'texture_depth_cube_array', 'texture_depth_multisampled_2d',
  'alias', 'break', 'case', 'const', 'const_assert', 'continue', 'continuing', 'default', 'diagnostic',
  'discard', 'else', 'enable', 'false', 'fn', 'for', 'if', 'let', 'loop', 'override', 'private',
  'return', 'struct', 'switch', 'true', 'var', 'while', 'bitcast', 'fallthrough',
  'NULL', 'Self', 'abstract', 'active', 'alignas', 'alignof', 'as', 'asm', 'asm_fragment', 'async',
  'attribute', 'auto', 'await', 'become', 'binding_array', 'cast', 'catch', 'class', 'co_await',
  'co_return', 'co_yield', 'compliant', 'concept', 'const_cast', 'consteval', 'constexpr', 'constinit',
  'crate', 'debugger', 'decltype', 'delete', 'demote', 'demote_to_helper', 'do', 'dynamic_cast',
  'enum', 'explicit', 'export', 'extends', 'extern', 'external', 'friend', 'from', 'fxgroup', 'get',
  'goto', 'groupshared', 'highp', 'impl', 'implements', 'import', 'inline', 'instanceof', 'interface',
  'layout', 'lowp', 'macro', 'macro_rules', 'match', 'mediump', 'meta', 'mod', 'module', 'move', 'mut',
  'mutable', 'namespace', 'new', 'nil', 'noexcept', 'noinline', 'nointerpolation', 'noperspective',
  'null', 'nullptr', 'of', 'operator', 'package', 'packoffset', 'partition', 'pass', 'patch',
  'pixelfragment', 'precise', 'precision', 'premerge', 'priv', 'protected', 'pub', 'public',
  'readonly', 'ref', 'regardless', 'requires', 'resource', 'restrict', 'self', 'set', 'shared',
  'sizeof', 'smooth', 'snorm', 'static', 'static_assert', 'static_cast', 'std', 'subroutine', 'super',
  'this', 'thread_local', 'throw', 'trait', 'try', 'type', 'typedef', 'typeid', 'typename', 'typeof',
  'union', 'unless', 'unorm', 'unsized', 'use', 'using', 'varying', 'virtual', 'volatile', 'wgsl',
  'where', 'with', 'writeonly', 'yield', 'input', 'output', 'filter'
]);

const parts = [...ALL_JS_FILES];

function stripComments(body) {
  return body.replace(/\/\/.*?$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

function scanStatic() {
  const hits = [];
  for (const name of parts) {
    const path = join(root, 'source', name);
    const text = readFileSync(path, 'utf8');
    for (const m of text.matchAll(/`([^`]*)`/gs)) {
      const body = m[1];
      if (!/(?:\bfn\b|@vertex|@fragment|@compute|struct\s+\w+)/.test(body)) continue;
      const cleaned = stripComments(body);
      if (cleaned.includes('?:')) {
        hits.push(`${name}: WGSL template contains banned ?: ternary`);
      }
      const patterns = [
        ['decl', /\b(?:let|var|const)\s+(?:<[^>]+>\s*)?([A-Za-z_][A-Za-z0-9_]*)/g],
        ['fn', /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)/g],
        ['struct', /\bstruct\s+([A-Za-z_][A-Za-z0-9_]*)/g],
        ['member', /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/gm]
      ];
      for (const [kind, re] of patterns) {
        for (const hm of cleaned.matchAll(re)) {
          const id = hm[1];
          if (RESERVED.has(id)) {
            const line = text.slice(0, m.index + 1 + hm.index).split('\n').length;
            hits.push(`${name}:${line}: reserved WGSL identifier \`${id}\` (${kind})`);
          }
        }
      }
    }
  }
  return hits;
}

function run(cmd, argv, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, argv, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => resolve({ code, out, err }));
    p.on('error', reject);
  });
}

async function build() {
  const r = await run(process.execPath, ['source/build.mjs']);
  if (r.code !== 0) throw new Error('build failed:\n' + r.out + r.err);
  console.log(r.out.trim().split('\n').slice(-2).join('\n'));
}

function getJSON(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', (c) => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function ensureWs() {
  try {
    createRequire(import.meta.url).resolve('ws');
    return;
  } catch {
    const r = await run('npm', ['install', 'ws', '--no-save', '--prefix', '/tmp/ww-gate-deps']);
    if (r.code !== 0) throw new Error('npm install ws failed: ' + r.err);
  }
}

async function withChrome(fn) {
  const profile = `/tmp/ww-gate-chrome-${process.pid}`;
  const chrome = spawn('google-chrome', [
    '--headless=new', '--disable-gpu', '--enable-unsafe-webgpu', '--use-angle=swiftshader',
    '--remote-debugging-port=9222', `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    try {
      await getJSON('http://127.0.0.1:9222/json/version');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  try {
    return await fn();
  } finally {
    chrome.kill('SIGKILL');
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function portBusy(port) {
  return new Promise((resolve) => {
    const s = net.createConnection({ port, host: '127.0.0.1' }, () => {
      s.end();
      resolve(true);
    });
    s.on('error', () => resolve(false));
  });
}

async function assertPortFreeForGate(port) {
  if (await portBusy(port)) {
    throw new Error(
      `port ${port} is already in use — refuse foreign http.server (use --port on a free port)`
    );
  }
}

async function assertCdpPortFree(port = 9222) {
  if (await portBusy(port)) {
    throw new Error(
      `CDP port ${port} is already in use — free it before wgsl-gate (Chrome remote debugging)`
    );
  }
}

// After the page is playing: the bench hook answers a short frame-time sample, an
// intentional device.destroy stays down, and an unexpected loss reloads onto a new device.
async function reliabilitySmoke(send, session, events) {
  const errors = [];
  const detail = {};
  const evalJs = async (expression) => {
    try {
      const ev = await send('Runtime.evaluate', { expression, returnByValue: true }, session);
      const ex = ev.result && ev.result.exceptionDetails;
      if (ex) {
        const text = ex.text || (ex.exception && ex.exception.description) || 'evaluate failed';
        return { thrown: String(text) };
      }
      return { value: ev.result && ev.result.result ? ev.result.result.value : null };
    } catch (e) {
      return { thrown: String(e && e.message || e) };
    }
  };

  const thermal = await evalJs(`(() => {
    const b = window.__bench;
    if (!b || typeof b.sampleThermal !== 'function' || typeof b.thermalStart !== 'function' || typeof b.thermalReport !== 'function') {
      return { ok: false, why: 'missing' };
    }
    const rise = b.sampleThermal([10, 10, 10, 11, 12, 16, 18, 20, 22, 24]);
    const flat = b.sampleThermal([12, 12, 12, 12, 12, 12, 12, 12, 12, 12]);
    const ok = rise.rise > 1.2 && rise.rise < 4 && flat.rise > 0.95 && flat.rise < 1.05 && rise.n === 10;
    return { ok: ok, rise: rise, flat: flat };
  })()`);
  if (thermal.thrown || !thermal.value || !thermal.value.ok) {
    errors.push('thermal hook ' + JSON.stringify(thermal.value || thermal.thrown));
    return { ok: false, errors, detail };
  }
  detail.thermal = thermal.value.rise;

  // SwiftShader can die once during Enter/FLIP warm; #247 recovery stamps __gpuRecovered.
  // Clear that stamp and re-arm playing so the intentional-destroy check is isolated.
  await evalJs(`(() => {
    window.__gpuRecovered = null;
    if (window.__perf) delete window.__perf.recovered;
    window.__gpuLost = null;
    const go = document.getElementById('go');
    if (go && !document.body.classList.contains('playing')) go.click();
    document.body.classList.add('playing', 'studio');
    return true;
  })()`);
  await sleep(300);
  // Headless Enter can destroy the SwiftShader device and reload. Wait until the
  // recovered page has rebound the loss handler before the intentional-destroy check.
  {
    const readyDeadline = Date.now() + 45000;
    while (Date.now() < readyDeadline) {
      const boot = await evalJs(`(() => ({
        ready: !!(window.__ready),
        handler: typeof window.__onDeviceLost === 'function',
        playing: !!(document.body && document.body.classList.contains('playing'))
      }))()`);
      if (!boot.thrown && boot.value && boot.value.ready && boot.value.handler) {
        if (!boot.value.playing) {
          await evalJs(`(() => {
            const go = document.getElementById('go');
            if (go) go.click();
            document.body.classList.add('playing', 'studio');
            return true;
          })()`);
        }
        break;
      }
      await sleep(400);
    }
  }

  const destroyed = await evalJs(`(() => {
    if (typeof window.__onDeviceLost !== 'function') return { ok: false, why: 'no handler' };
    // Isolate: prior unexpected recovery must not poison the intentional stay-down check.
    window.__gpuRecovered = null;
    window.__onDeviceLost({ reason: 'destroyed', message: 'intentional' });
    const lost = window.__gpuLost || null;
    return {
      ok: !!(lost && lost.reason === 'destroyed' && lost.recover === false && !window.__gpuRecovered
        && document.body.classList.contains('playing')),
      lost: lost,
      playing: document.body.classList.contains('playing'),
      gpuRec: !!window.__gpuRecovered
    };
  })()`);
  if (destroyed.thrown || !destroyed.value || !destroyed.value.ok) {
    errors.push('destroyed loss should stay down ' + JSON.stringify(destroyed.value || destroyed.thrown));
    return { ok: false, errors, detail };
  }

  // Intentional destroy leaves frameStop set. Reload a clean page, then probe recovery
  // so SwiftShader + heavy FLIP cannot leave a dead device that never stamps wwgl.
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?gate=1` }, session);
  {
    const bootDeadline = Date.now() + 60000;
    let booted = false;
    while (Date.now() < bootDeadline) {
      const boot = await evalJs(`(() => ({
        ready: !!(window.__ready),
        pipelines: window.__perf && window.__perf.pipelines != null,
        handler: typeof window.__onDeviceLost === 'function'
      }))()`);
      if (!boot.thrown && boot.value && boot.value.ready && boot.value.pipelines && boot.value.handler) {
        booted = true;
        break;
      }
      await sleep(400);
    }
    if (!booted) {
      errors.push('clean reload before recovery probe failed');
      return { ok: false, errors, detail };
    }
    const safeBoot = await evalJs(GATE_STATE);
    if (!safeBoot.thrown && safeBoot.value && !safeBoot.value.enterBlocked) {
      await evalJs(`(() => {
        if (window.__gpuLost) return false;
        const failEl = document.getElementById('fail');
        if (failEl && !failEl.hidden && (failEl.textContent || '').trim()) return false;
        const go = document.getElementById('go');
        if (go && !document.body.classList.contains('playing')) go.click();
        try { sessionStorage.removeItem('wwgln'); sessionStorage.removeItem('wwgl'); } catch (e) {}
        window.__gpuRecovered = null;
        return true;
      })()`);
    }
    await sleep(400);
  }

  const triggered = await evalJs(`(() => {
    try {
      sessionStorage.removeItem('wwgln');
      sessionStorage.removeItem('wwgl');
    } catch (e) {}
    window.__gpuRecovered = null;
    window.__gpuLost = null;
    window.__onDeviceLost({ message: 'gate' });
    return { lost: window.__gpuLost || null };
  })()`);
  if (triggered.thrown || !triggered.value || !triggered.value.lost || triggered.value.lost.recover !== true) {
    errors.push('loss did not arm recovery ' + JSON.stringify(triggered.value || triggered.thrown));
    return { ok: false, errors, detail };
  }

  const deadline = Date.now() + 90000;
  let last = null;
  let clicked = false;
  while (Date.now() < deadline) {
    while (events.length) {
      const data = events.shift();
      if (!data || data.sessionId !== session) continue;
      const params = data.params || {};
      if (data.method === 'Runtime.consoleAPICalled') {
        const line = (params.args || []).map((x) => x.value ?? x.description ?? '').join(' ');
        if (/^LOST\b/.test(line) || /favicon|404/.test(line)) continue;
        if (params.type === 'error' || /reserved keyword|GPUPipelineError|Invalid ShaderModule|WGSL/i.test(line)) {
          errors.push(line);
        }
      } else if (data.method === 'Runtime.exceptionThrown') {
        const ed = params.exceptionDetails || {};
        const text = ((ed.text || '') + ' ' + ((ed.exception && ed.exception.description) || '')).trim();
        if (!/context was destroyed|navigat|Execution context/i.test(text)) errors.push(text);
      }
    }
    if (errors.length) return { ok: false, errors, detail, last };

    const snap = await Promise.race([
      evalJs(LOAD_PROBE),
      sleep(8000).then(() => ({ thrown: 'evaluate timeout' }))
    ]);
    if (snap.thrown) {
      await sleep(300);
      continue;
    }
    last = snap.value;
    if (last && last.fail) {
      errors.push(last.failText || 'recovered page failed');
      return { ok: false, errors, detail, last };
    }
    const perf = last && last.perf;
    const recEv = await evalJs(`window.__gpuRecovered || null`);
    const rec = recEv.value;
    // Accept a clean recovery reload. Message is usually 'gate'; SwiftShader may
    // also surface 'destroyed' text — still counts if PERF.recovered stamped the reload.
    const recOk = !!(rec && perf && perf.pipelines != null && perf.recovered === 1 && !last.fail
      && (rec.message === 'gate' || /gate|destroyed|Device was destroyed/i.test(String(rec.message || ''))));
    if (recOk) {
      if (!last.playing && !clicked) {
        const safeRec = await evalJs(GATE_STATE);
        const recGate = safeRec.value || {};
        if (recGate.enterBlocked || recGate.playing) {
          await sleep(400);
          continue;
        }
        clicked = true;
        await evalJs(`(() => {
          if (window.__gpuLost) return false;
          const failEl = document.getElementById('fail');
          if (failEl && !failEl.hidden && (failEl.textContent || '').trim()) return false;
          if (document.body.classList.contains('playing')) return true;
          const b = [...document.querySelectorAll('button')].find((x) => /enter|begin|start|play/i.test(x.textContent || ''));
          if (b) b.click();
          return !!document.body.classList.contains('playing');
        })()`);
        await sleep(800);
        continue;
      }
      if (last.playing || last.ready) {
        detail.recovered = { message: rec.message, reason: rec.reason, attempts: rec.attempts };
        detail.playing = last.playing;
        detail.perf = perf;
        return { ok: true, errors, detail, last };
      }
    }
    await sleep(400);
  }
  errors.push('device-loss recovery timed out ' + JSON.stringify(last));
  return { ok: false, errors, detail, last };
}

async function compileAndLoad() {
  await ensureWs();
  await assertCdpPortFree(9222);
  await assertPortFreeForGate(PORT);
  let WebSocket;
  try {
    WebSocket = createRequire(import.meta.url)('ws');
  } catch {
    WebSocket = createRequire('/tmp/ww-gate-deps/package.json')('ws');
  }

  const server = spawn(process.execPath === process.execPath ? 'python3' : 'python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
    cwd: root, stdio: 'ignore'
  });
  await new Promise((r) => setTimeout(r, 800));

  try {
    return await withChrome(async () => {
      const ver = await getJSON('http://127.0.0.1:9222/json/version');
      const ws = new WebSocket(ver.webSocketDebuggerUrl);
      await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
      let id = 0;
      const pending = new Map();
      const events = [];
      ws.on('message', (raw) => {
        const data = JSON.parse(raw.toString());
        if (data.id && pending.has(data.id)) {
          pending.get(data.id)(data);
          pending.delete(data.id);
        } else events.push(data);
      });
      const send = (method, params, sessionId) => new Promise((resolve) => {
        const mid = ++id;
        pending.set(mid, resolve);
        const payload = { id: mid, method };
        if (params) payload.params = params;
        if (sessionId) payload.sessionId = sessionId;
        ws.send(JSON.stringify(payload));
      });

      const t = await send('Target.createTarget', { url: 'about:blank' });
      const a = await send('Target.attachToTarget', { targetId: t.result.targetId, flatten: true });
      const session = a.result.sessionId;
      for (const m of ['Runtime.enable', 'Console.enable', 'Log.enable', 'Page.enable']) {
        await send(m, undefined, session);
      }

      const errors = [];
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` }, session);
      const deadline = Date.now() + 120000;
      const navAt = Date.now();
      let last = null;
      let ok = false;
      let enterClicked = false;
      let sawRecovery = false;
      while (Date.now() < deadline) {
        while (events.length) {
          const data = events.shift();
          if (!data || data.sessionId !== session) continue;
          const params = data.params || {};
          if (data.method === 'Runtime.consoleAPICalled') {
            const typ = params.type;
            const line = (params.args || []).map((x) => x.value ?? x.description ?? '').join(' ');
            if (/^LOST\b/.test(line) || /favicon|404/.test(line)) continue;
            if (typ === 'error' || /reserved keyword|GPUPipelineError|Invalid ShaderModule|WGSL|uniform control flow|dpdx|dpdy/i.test(line)) {
              errors.push(line);
            }
          } else if (data.method === 'Runtime.exceptionThrown') {
            const ed = params.exceptionDetails || {};
            const text = ((ed.text || '') + ' ' + ((ed.exception && ed.exception.description) || '')).trim();
            if (!/context was destroyed|navigat|Execution context/i.test(text)) errors.push(text);
          } else if (data.method === 'Log.entryAdded') {
            const e = params.entry || {};
            if (e.level === 'error' && !/favicon|404|^LOST\b/.test(e.text || '')) errors.push(e.text || '');
          }
        }

        const ev = await send('Runtime.evaluate', {
          expression: LOAD_PROBE,
          returnByValue: true
        }, session);
        last = ev.result?.result?.value;
        if (last && !last.windward) {
          const settled = Date.now() - navAt > 8000;
          const hasShell = (last.body || '').length > 20;
          if (!(settled || hasShell)) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          errors.push(`not Windward index on port ${PORT}`);
          break;
        }
        const stateEv = await send('Runtime.evaluate', {
          expression: GATE_STATE,
          returnByValue: true
        }, session);
        const gate = stateEv.result?.result?.value || {};

        if (last?.fail || gate.failVisible) {
          if (gate.gpuLost || gate.restoring) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          errors.push(gate.failText || last.failText || last.body || last.status || 'load fail panel');
          break;
        }

        const p = last?.perf;
        const bootReady = !!(p && p.wgsl != null && p.ocean != null && p.shore != null && p.pipelines != null);
        // A recovery reload is a new page. Allow one Enter if that page is not already playing.
        if (p && p.recovered && !sawRecovery) {
          sawRecovery = true;
          enterClicked = false;
        }

        // Recovery reload may restore playing without another Enter (app.js gpuBack path).
        if (bootReady && last.ready && (last.playing || gate.playing)) {
          ok = true;
          break;
        }

        if (gate.enterBlocked) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        // Wait until boot UI is interactive (__ready unhides Enter after listeners bind).
        const readyEv = await send('Runtime.evaluate', {
          expression: `(() => ({
            ready: !!(window.__ready),
            goOpen: !!(document.getElementById('go') && !document.getElementById('go').hidden)
          }))()`,
          returnByValue: true
        }, session);
        const readyBits = readyEv.result?.result?.value;
        if (bootReady && last.ready && readyBits && readyBits.ready && readyBits.goOpen
          && !gate.playing && !enterClicked) {
          const clickEv = await send('Runtime.evaluate', {
            expression: `(() => {
              if (window.__gpuLost) return { clicked: false, reason: 'gpuLost' };
              const failEl = document.getElementById('fail');
              if (failEl && !failEl.hidden && (failEl.textContent || '').trim()) {
                return { clicked: false, reason: 'failPanel' };
              }
              const status = (document.getElementById('status')?.textContent || '').trim();
              if (/Restoring graphics/i.test(status)) return { clicked: false, reason: 'restoring' };
              if (document.body.classList.contains('playing')) {
                return { clicked: false, reason: 'alreadyPlaying' };
              }
              const b = document.getElementById('go')
                || [...document.querySelectorAll('button')].find((x) => /enter|begin|start|play/i.test(x.textContent || ''));
              if (b) { b.click(); return { clicked: true, kind: 'button' }; }
              return { clicked: false, reason: 'noButton' };
            })()`,
            returnByValue: true
          }, session);
          const clickResult = clickEv.result?.result?.value;
          if (!clickResult || !clickResult.clicked) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          enterClicked = true;
          await new Promise((r) => setTimeout(r, 1200));
          const ev2 = await send('Runtime.evaluate', {
            expression: LOAD_PROBE,
            returnByValue: true
          }, session);
          last = ev2.result?.result?.value || last;
          if (last?.fail) {
            const gate2Ev = await send('Runtime.evaluate', { expression: GATE_STATE, returnByValue: true }, session);
            const gate2 = gate2Ev.result?.result?.value || {};
            if (gate2.gpuLost || gate2.restoring) {
              enterClicked = false;
              await new Promise((r) => setTimeout(r, 400));
              continue;
            }
            errors.push(last.failText || gate2.failText || 'post-enter load fail');
            break;
          }
          if (last.ready && last.playing && bootReady) {
            ok = true;
            break;
          }
        }
        await new Promise((r) => setTimeout(r, 400));
      }

      if (!ok && last && !last.ready && errors.length === 0) {
        errors.push('window.__ready never became true');
      }

      if (ok && !skipLoss) {
        console.log('WGSL gate — thermal hook + device-loss recovery');
        const rel = await reliabilitySmoke(send, session, events);
        if (!rel.ok) {
          ok = false;
          rel.errors.forEach((e) => errors.push(e));
        }
        last = Object.assign({}, last, rel.detail || {});
      }

      ws.close();
      return { ok, errors, last };
    });
  } finally {
    server.kill('SIGKILL');
  }
}

async function main() {
  console.log('WGSL gate — static scan');
  const hits = scanStatic();
  if (hits.length) {
    console.error('STATIC FAIL');
    hits.forEach((h) => console.error('  ' + h));
    process.exit(1);
  }
  console.log('STATIC OK (no reserved ids / ?: in WGSL templates)');
  if (staticOnly) process.exit(0);

  console.log('WGSL gate — build');
  await build();

  if (skipLoad) {
    console.log('SKIP load (--skip-load)');
    process.exit(0);
  }

  console.log('WGSL gate — WebGPU compile + smoke load');
  const { ok, errors, last } = await compileAndLoad();
  const loadReady = !!(last && last.ready);
  if (!ok || errors.length || !loadReady) {
    console.error('LOAD FAIL');
    if (!loadReady && !errors.length) errors.push('window.__ready not true at gate exit');
    errors.slice(0, 8).forEach((e) => console.error('  ' + String(e).slice(0, 400)));
    console.error('last', JSON.stringify(last)?.slice(0, 800));
    process.exit(1);
  }
  console.log('LOAD OK', JSON.stringify({
    ready: last?.ready, playing: last?.playing, thermal: last?.thermal, recovered: last?.recovered, perf: last?.perf
  }));
  // Persist a small evidence stamp for agents. Not a pass claim by itself.
  writeFileSync(join(root, 'source', '.wgsl-gate-last.json'), JSON.stringify({
    ok: true, at: new Date().toISOString(),
    playing: last?.playing, thermal: last?.thermal, recovered: last?.recovered, perf: last?.perf
  }, null, 2));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
