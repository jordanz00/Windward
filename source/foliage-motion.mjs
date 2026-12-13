#!/usr/bin/env node
// Dev-only TASK-003 replay. Drives the existing bench camera and readback
// hooks in both builds without injecting a second simulation into the product.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const paths = {
  forest: [-126, -8, 95, -12, 1.7, 9],
  floor: [-50, -60, 40, -28, 1.55, 9],
  boundary: [-285, 6, 90, -8, 22, 160],
  coast: [-200, 30, 95, -8, 4.5, 65],
  reef: [228, 12, 25, -18, -2.6, 4],
};
const { values: opt } = parseArgs({ options: {
  html: { type: 'string', default: 'index.html' },
  out: { type: 'string' },
  cdp: { type: 'string', default: '9222' },
  scene: { type: 'string', default: 'forest' },
  mode: { type: 'string', default: 'capture' },
  q: { type: 'string', default: 'high' },
  weather: { type: 'string', default: 'clear' },
  variant: { type: 'string', default: 'full' },
  frames: { type: 'string', default: '480' },
  warm: { type: 'string', default: '64' },
  stride: { type: 'string', default: '1' },
  width: { type: 'string', default: '1280' },
  height: { type: 'string', default: '720' },
  timeout: { type: 'string', default: '600' },
  software: { type: 'boolean' },
} });
const nums = ['cdp', 'frames', 'warm', 'stride', 'width', 'height', 'timeout'];
for (const k of nums) {
  opt[k] = Number(opt[k]);
  if (!Number.isSafeInteger(opt[k]) || opt[k] <= 0) throw new Error(`Invalid --${k}`);
}
const path = Object.hasOwn(paths, opt.scene) && paths[opt.scene];
if (!path || !opt.out || !['capture', 'perf', 'probe'].includes(opt.mode) || !['low', 'med', 'high'].includes(opt.q)
  || !['clear', 'storm'].includes(opt.weather) || !['full', 'no-near', 'no-mirror', 'reduced'].includes(opt.variant)
  || (opt.variant === 'reduced' && !opt.software) || (opt.mode === 'probe' && opt.variant !== 'full')
  || opt.frames < 2 || opt.stride >= opt.frames) {
  throw new Error('See docs/foliage-motion-qa.md for arguments and Chrome setup');
}
const WARM = opt.warm;
const capture = opt.mode === 'capture';
const probe = opt.mode === 'probe';
const count = Math.floor((opt.frames - 1) / opt.stride) + 1;
const query = new URLSearchParams({
  shot: '1', q: opt.q, at: path.slice(0, 5).join(','), dyn: '0',
  wx: opt.weather, utc: '2026-12-13', tod: '15.8', t: '2.5', calm: '',
});
if (capture) for (const [k, v] of Object.entries({ read: '', rf: WARM + 1, seq: count, stride: opt.stride })) query.set(k, v);
else if (probe) for (const [k, v] of Object.entries({ read: '', rf: WARM + opt.frames + 1000 })) query.set(k, v);
else query.set('perf', '');
if (opt.variant === 'no-mirror' || opt.variant === 'reduced') query.set('norefl', '1');
if (opt.variant === 'reduced') query.set('noshadow', '1');
if (opt.variant === 'no-near') query.set('no', 'near');
if (opt.variant === 'reduced') query.set('no', 'ocean,shoresim,drops,air,cloud,skybake,bolt,near,grass');
if (probe) {
  // Keep the reflection collector enabled, but do not raster its submissions.
  query.set('no', 'refl,ocean,shoresim,drops,air,cloud,skybake,bolt,near,grass');
  query.set('noshadow', '1');
}

// File fingerprints only, with the same dev-tool policy as visual-qa-capture.
function sha256(bytes) {
  for (const [command, ...args] of [['sha256sum'], ['shasum', '-a', '256']]) {
    const r = spawnSync(command, args, { input: bytes, encoding: 'utf8' });
    const digest = r.stdout?.match(/^[0-9a-f]{64}(?=\s)/)?.[0];
    if (r.status === 0 && digest) return digest;
  }
  throw new Error('sha256sum or shasum is required for evidence hashes');
}

function install({ path, warm, frames, probe }) {
  const m = window.__motion = { frame: 0, shots: [], cpu: [], gpu: [], draws: [], waits: [], mirror: [], errors: [] };
  addEventListener('error', (e) => m.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => m.errors.push(String(e.reason)));
  if (typeof GPUAdapter !== 'undefined') {
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = function (...args) {
      const { vendor, architecture, description, device, isFallbackAdapter } = this.info || {};
      m.adapter = { vendor, architecture, description, device,
        fallback: isFallbackAdapter ?? this.isFallbackAdapter ?? null,
        timestampQuery: args[0]?.requiredFeatures?.includes('timestamp-query') ?? false };
      return request.apply(this, args);
    };
  }
  function intercept(key, wrap) {
    let value;
    Object.defineProperty(window, key, {
      configurable: true, get: () => value, set: (v) => { value = v; wrap(v); },
    });
  }
  intercept('__bench', (b) => {
    const inRun = () => m.frame > warm && m.frame <= warm + frames;
    if (probe) {
      const sc = window.__scene.scatter;
      const collect = sc.collect;
      sc.collect = function (...args) {
        const draws = collect.apply(this, args);
        if (inRun() && args[2] && args[7] === 1) {
          let triangles = 0, instances = 0;
          for (let i = 0; i < draws.length; i += 5) {
            triangles += draws[i + 1] / 3 * draws[i + 4];
            instances += draws[i + 4];
          }
          m.mirror.push([m.frame, draws.length / 5, instances, triangles]);
        }
        return draws;
      };
    }
    b.active = b.isBench = () => true;
    b.tick = () => {
      if (m.frame > warm && m.frame <= warm + frames && window.__gpuWaitState) {
        m.waits.push([m.frame, window.__gpuWaitState, window.__gpuWaitMs]);
      }
      const [x0, z0, yaw0, pitch, h, travel] = path;
      const t = Math.max(0, Math.min(1, (++m.frame - warm - 1) / (frames - 1)));
      // Stationary wind sample, two passes out and back, then a final hold.
      const cycle = Math.max(0, Math.min(2, (t - 0.125) / 0.4));
      const p = 1 - Math.abs(1 - (cycle % 1) * 2);
      const yaw = (yaw0 + (cycle >= 1 && cycle < 2 ? 18 * Math.sin(cycle * Math.PI * 2) : 0)) * Math.PI / 180;
      const a = yaw0 * Math.PI / 180;
      const x = x0 + Math.sin(a) * p * travel, z = z0 - Math.cos(a) * p * travel;
      const bed = window.__scene.field(x, z);
      const y = h < 0 ? Math.max(h, bed + 0.8) : Math.max(0, bed) + h;
      // The normal look smoother runs after bench.tick. Give it the same aim.
      camFeel.aimYaw = yaw;
      camFeel.aimPitch = pitch * Math.PI / 180;
      return [x, y, z, yaw, camFeel.aimPitch];
    };
    b.recordCpu = (ms, cull) => { if (inRun()) m.cpu.push([m.frame, ms, cull]); };
    // Asynchronous completion window: may include warm-up work and omit tail
    // work. These are exploratory timings, not frame-matched GPU samples.
    b.recordGpu = (ms) => { if (inRun()) m.gpu.push(ms); };
    b.recordPass = (passes, draws, inst) => { if (inRun()) m.draws.push([m.frame, passes, draws, inst]); };
  });
  intercept('__pngs', (a) => {
    a.push = (png) => {
      m.shots.push({ frame: m.frame, pose: [camX, camY, camZ, yaw, pitch] });
      return Array.prototype.push.call(a, png);
    };
  });
}

const html = await readFile(opt.html);
const digest = sha256(html);
const chrome = await fetch(`http://127.0.0.1:${opt.cdp}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json());
// Refuse to overwrite a run, even if a previous attempt only has partial data.
await mkdir(opt.out);
const ws = new WebSocket(chrome.webSocketDebuggerUrl);
const deadline = AbortSignal.timeout(opt.timeout * 1000);
const pending = new Map(), browserErrors = [];
let id = 0, session, target, info, last, passed = false, written = 0, metrics, navigations = 0, failure;
const saved = [];
ws.addEventListener('message', ({ data }) => {
  const e = JSON.parse(data);
  if (e.id) pending.get(e.id)?.(e);
  else if (e.sessionId !== session) return;
  else if (e.method === 'Runtime.exceptionThrown') {
    browserErrors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
  } else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') {
    browserErrors.push(e.params.args.map((a) => a.description ?? a.value ?? a.type).join(' '));
  } else if (e.method === 'Page.frameNavigated' && !e.params.frame.parentId && e.params.frame.url !== 'about:blank') {
    navigations++;
  }
});
await new Promise((ok, fail) => {
  ws.addEventListener('open', ok, { once: true });
  ws.addEventListener('error', fail, { once: true });
  deadline.addEventListener('abort', fail, { once: true });
});
async function send(method, params, sessionId, timeout = 10000) {
  const callId = ++id;
  try {
    return await new Promise((ok, fail) => {
      const timer = AbortSignal.timeout(timeout);
      timer.addEventListener('abort', () => fail(new Error(`${method} timed out`)), { once: true });
      pending.set(callId, (e) => e.error ? fail(new Error(`${method}: ${e.error.message}`)) : ok(e.result));
      ws.send(JSON.stringify({ id: callId, method, params, sessionId }));
    });
  } finally { pending.delete(callId); }
}
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true }, session);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const server = createServer((req, res) => {
  if (req.url.startsWith('/index.html?')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  } else res.writeHead(404).end();
});
try {
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  const { gpu } = await send('SystemInfo.getInfo');
  info = gpu.devices;
  ({ targetId: target } = await send('Target.createTarget', { url: 'about:blank' }));
  ({ sessionId: session } = await send('Target.attachToTarget', { targetId: target, flatten: true }));
  await send('Page.enable', {}, session);
  await send('Runtime.enable', {}, session);
  await send('Emulation.setDeviceMetricsOverride', {
    width: opt.width, height: opt.height, deviceScaleFactor: 1, mobile: false,
  }, session);
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${install})(${JSON.stringify({ path, warm: WARM, frames: opt.frames, probe })})`,
  }, session);
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/index.html?${query}` }, session);
  while (!deadline.aborted) {
    last = await evaluate(`(() => {
      const m = window.__motion;
      if (!m) return window.__ready ? { missingHook: true } : null;
      return { frame: m.frame, shots: m.shots.length, adapter: m.adapter,
        errors: m.errors, gpuError: window.__gpuerr, stage: window.__stage,
        view: window.__view, perf: window.__perf,
        jsHeapBytes: performance.memory?.usedJSHeapSize };
    })()`);
    if (last?.missingHook) throw new Error('Replay hook was not installed before startup');
    if (navigations > 1 || last?.perf?.recovered) throw new Error('Replay lost its original WebGPU page');
    if (browserErrors.length || last?.errors?.length || last?.gpuError) throw new Error('Browser or WebGPU error');
    if (last?.frame > 0) {
      const a = last.adapter || {};
      const adapterText = [a.vendor, a.architecture, a.description, a.device].filter(Boolean).join(' ');
      if (!opt.software && (!adapterText || a.fallback || /swiftshader|llvmpipe|lavapipe|software|basic render/i.test(adapterText))) {
        throw new Error('No identifiable hardware WebGPU adapter; no hardware evidence was collected');
      }
    }
    if (capture && written < (last?.shots ?? 0)) {
      const b = await evaluate(`(() => ({
        data: window.__pngs.splice(${written}, 1, null)[0],
        meta: window.__motion.shots[${written}]
      }))()`);
      const expected = WARM + 1 + written * opt.stride;
      if (b.meta.frame !== expected) throw new Error(`Unmatched readback frame ${b.meta.frame}; expected ${expected}`);
      const match = /^data:image\/png;base64,(.+)$/.exec(b.data);
      if (!match) throw new Error('Missing frame PNG');
      const png = Buffer.from(match[1], 'base64');
      const file = `frame-${String(written).padStart(4, '0')}.png`;
      await writeFile(join(opt.out, file), png, { flag: 'wx' });
      saved.push({ ...b.meta, file, sha256: sha256(png) });
      written++;
      if (written === count) break;
      continue;
    }
    if (!capture && last?.frame > WARM + opt.frames) break;
    await delay(100);
  }
  if (deadline.aborted) throw new Error('Replay timed out before completing the requested frame range');
  const finalState = await evaluate(`({ errors: window.__motion.errors, gpuError: window.__gpuerr })`);
  if (navigations !== 1 || browserErrors.length || finalState.errors.length || finalState.gpuError) {
    throw new Error('Replay ended with a navigation, browser, or WebGPU error');
  }
  if (!capture) {
    metrics = await evaluate(`(() => {
      const { cpu, gpu, draws, waits, mirror } = window.__motion;
      return { cpu, gpu, draws, waits, mirror };
    })()`);
    const complete = (rows) => rows.length === opt.frames && rows.every(([f], i) => f === WARM + 1 + i);
    if (!complete(metrics.cpu) || !complete(metrics.draws) || (!probe && !complete(metrics.waits))) {
      throw new Error('Incomplete performance samples');
    }
    if (!probe && metrics.waits.some(([, state]) => state !== 'resolved')) throw new Error('GPU queue drain failed during measurement');
  }
  passed = true;
} catch (err) {
  failure = err.message;
  throw err;
} finally {
  try {
    await writeFile(join(opt.out, 'run.json'), JSON.stringify({
      schemaVersion: 'windward.foliage-motion/1', result: passed ? 'complete' : 'incomplete', failure,
      visualAcceptance: 'UNVERIFIED', renderer: opt.software ? 'software-or-unverified' : 'hardware-required',
      htmlSha256: digest, chrome: chrome.Browser, gpuDevices: info, query: query.toString(),
      options: opt, path, warmFrames: WARM, frameStride: opt.stride, captureFps: 30 / opt.stride,
      last, navigations, browserErrors, frames: saved, metrics,
    }, null, 2) + '\n', { flag: 'wx' });
  } finally {
    try { if (target) await send('Target.closeTarget', { targetId: target }); }
    finally {
      ws.close();
      server.close();
      server.closeAllConnections();
    }
  }
}
console.log(`Saved ${capture ? `${written} matched frames` : `${opt.frames} ${opt.mode} frames`} to ${opt.out}`);
