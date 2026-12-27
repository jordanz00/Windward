// Abyssal Garden–style development benchmark (inspired by Noniv/abyssal-garden, MIT).
// After Enter: B runs the timed path, G flies it without logging. ?bench=1 auto-starts B.
// ?thermal=N repeats that same path N times (default 3) and reports early vs late frame time.
// Holds the chosen quality preset fixed (no silent resolution cuts) during the run.
// var, not const: this file is indirect-eval'd from a deferred script, and const
// stays inside that eval. The page looks up WW_BENCH on the global object.
var WW_BENCH = (() => {
  const LOGN = 1 << 14;
  const logFrame = new Float32Array(LOGN);
  const logGpu = new Float32Array(LOGN);
  const logCpu = new Float32Array(LOGN);
  const logCull = new Float32Array(LOGN);
  let flying = false, bench = false, nFrame = 0, nGpu = 0, nCpu = 0, lastT = 0;
  let thermal = false, thermalLoops = 1, thermalPass = 0;
  let path = null, pathLut = null, pathLen = 0, flyT = 0, flyDur = 55;
  const pathScratch = [0, 0, 0, 0, 0];
  let api = null;
  let lastDraws = 0, lastInst = 0, lastPasses = 0;

  const stop = () => {
    flying = false;
    if (bench && nFrame > 8 && api && api.report) api.report(summarize());
    bench = false;
    flyT = 0;
  };

  const st = (a, n) => {
    const s = Array.from(a.subarray(0, n)).sort((x, y) => x - y);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += s[i];
    return {
      n,
      avg: sum / n,
      p99: s[Math.min(n - 1, Math.floor(n * 0.99))],
      p01: s[Math.min(n - 1, Math.floor(n * 0.01))],
      max: s[n - 1],
      min: s[0]
    };
  };

  const summarize = () => {
    const f = st(logFrame, nFrame);
    const g = nGpu ? st(logGpu, nGpu) : null;
    const c = nCpu ? st(logCpu, nCpu) : null;
    const cull = nCpu ? st(logCull, nCpu) : null;
    const fpsAvg = 1000 / f.avg;
    const fps1 = 1000 / f.p99;
    let bottleneck = 'unknown';
    if (g && c) {
      if (g.avg > 14 && g.avg > c.avg * 1.25) bottleneck = 'GPU';
      else if (c.avg > 10 && c.avg > g.avg * 1.25) bottleneck = cull && cull.avg > 3 ? 'CPU-cull' : 'CPU';
      else bottleneck = 'balanced';
    } else if (c && c.avg > 12) bottleneck = cull && cull.avg > 3 ? 'CPU-cull' : 'CPU';
    const report = {
      frames: f.n,
      fpsAvg,
      fps1pct: fps1,
      frameMs: f,
      gpuMs: g,
      cpuMs: c,
      cullMs: cull,
      bottleneck,
      res: api && api.resolution ? api.resolution() : null,
      draws: lastDraws,
      instances: lastInst,
      passes: lastPasses,
      gpuQuery: !!g
    };
    if (thermal) report.thermal = thermalFromLog();
    return report;
  };

  // First fifth of the samples against the last fifth. Rise above 1 means the run slowed.
  const sampleThermal = (samples) => {
    const n = samples ? samples.length : 0;
    if (n < 2) return { n: n, cut: 0, earlyMs: 0, lateMs: 0, rise: 1 };
    const cut = Math.max(1, Math.floor(n * 0.2));
    let early = 0, late = 0;
    for (let i = 0; i < cut; i++) early += samples[i];
    for (let i = n - cut; i < n; i++) late += samples[i];
    const earlyMs = early / cut, lateMs = late / cut;
    return { n: n, cut: cut, earlyMs: earlyMs, lateMs: lateMs, rise: earlyMs > 0 ? lateMs / earlyMs : 1 };
  };

  const thermalFromLog = () => {
    const samples = [];
    for (let i = 0; i < nFrame; i++) samples.push(logFrame[i]);
    const s = sampleThermal(samples);
    s.loops = thermalLoops;
    s.pass = thermalPass;
    s.active = !!(flying && thermal);
    return s;
  };

  const fmt = (o) => `avg ${o.avg.toFixed(2)}  p99 ${o.p99.toFixed(2)}  max ${o.max.toFixed(2)} ms`;

  const print = (r) => {
    const lines = [
      `Windward bench ${r.res ? r.res.w + '×' + r.res.h + ' · ' + (r.res.name || '') : '?'}  ${r.frames} frames`,
      `FPS     avg ${r.fpsAvg.toFixed(1)}  1% low ${r.fps1pct.toFixed(1)}`,
      `frame   ${fmt(r.frameMs)}`,
      `CPU     ${r.cpuMs ? fmt(r.cpuMs) : 'n/a'}`,
      `cull    ${r.cullMs ? fmt(r.cullMs) : 'n/a'}`,
      `GPU     ${r.gpuMs ? fmt(r.gpuMs) : 'timestamp-query unavailable'}`,
      `bound   ${r.bottleneck}`,
      `draws   ${r.draws}  inst ${r.instances}  passes ${r.passes}`,
      r.thermal ? `thermal ${r.thermal.loops} passes  early ${r.thermal.earlyMs.toFixed(2)}  late ${r.thermal.lateMs.toFixed(2)}  rise ${r.thermal.rise.toFixed(2)}` : '',
      `note    quality locked — no resolution/density cuts; compare GPU ms not FPS alone`
    ];
    let text = '';
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      text += (text ? '\n' : '') + lines[i];
    }
    console.log('BENCH ' + JSON.stringify(r));
    if (api && api.show) api.show(text);
    return text;
  };

  // Catmull-Rom over [x,y,z,yaw,pitch] keys with arc-length table (AG flyLUT idea).
  const buildPath = (keys, seconds) => {
    flyDur = seconds || 55;
    const n = keys.length;
    const M = 2048;
    const len = new Float32Array(M + 1);
    let px = keys[0][0], py = keys[0][1], pz = keys[0][2];
    const sample = (s) => {
      let i = Math.floor(s) | 0;
      if (i > n - 2) i = n - 2;
      const u = s - i;
      const i0 = Math.max(0, i - 1), i1 = i, i2 = i + 1, i3 = Math.min(n - 1, i + 2);
      const out = pathScratch;
      for (let o = 0; o < 5; o++) {
        const a = keys[i0][o], b = keys[i1][o], c = keys[i2][o], d = keys[i3][o];
        out[o] = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
      }
      return out;
    };
    for (let k = 0; k <= M; k++) {
      const p = sample(k / M * (n - 1));
      if (k) len[k] = len[k - 1] + Math.hypot(p[0] - px, p[1] - py, p[2] - pz);
      px = p[0]; py = p[1]; pz = p[2];
    }
    const lut = new Float32Array(M + 1);
    for (let k = 0, j = 0; k <= M; k++) {
      const d = k / M * len[M];
      while (j < M - 1 && len[j + 1] < d) j++;
      lut[k] = (j + (d - len[j]) / Math.max(len[j + 1] - len[j], 1e-6)) / M * (n - 1);
    }
    path = { sample, n };
    pathLut = lut;
    pathLen = M;
  };

  const poseAt = (t) => {
    let s = t / flyDur;
    s = s < 0 ? 0 : s > 1 ? 1 : s;
    s = s * s * (3 - 2 * s) * 0.25 + s * 0.75;
    s *= pathLen;
    let k = Math.floor(s) | 0;
    if (k > pathLen - 1) k = pathLen - 1;
    const spl = pathLut[k] + (pathLut[k + 1] - pathLut[k]) * (s - k);
    return path.sample(spl);
  };

  return {
    enabled: false,
    install(hooks) {
      api = hooks;
      this.enabled = true;
      if (hooks.keys) {
        hooks.keys((code) => {
          // B = timed bench, G = scenic glide (F stays Windward fly-mode).
          if (code === 'KeyB' || code === 'KeyG') {
            if (flying) { stop(); return true; }
            if (!path) return false;
            flying = true;
            bench = code === 'KeyB';
            thermal = false; thermalLoops = 1; thermalPass = 0;
            flyT = 0; lastT = 0; nFrame = nGpu = nCpu = 0;
            if (bench && api.lockQuality) api.lockQuality(true);
            if (api.show) api.show(bench ? 'Benchmark running…' : 'Fly-through…');
            return true;
          }
          if (/Digit[1-8]/.test(code) && flying) { stop(); return false; }
          return false;
        });
      }
    },
    setPath(keys, seconds) { buildPath(keys, seconds); },
    active() { return flying; },
    isBench() { return bench; },
    tick(now) {
      if (!flying || !path) return null;
      if (!lastT) lastT = now;
      const dtr = Math.min(100, now - lastT);
      lastT = now;
      flyT += dtr / 1000;
      if (bench && nFrame < LOGN) logFrame[nFrame++] = dtr;
      if (flyT >= flyDur) {
        // A thermal run repeats the same path so early frames can be compared with late ones.
        if (thermal && thermalPass + 1 < thermalLoops) {
          thermalPass++;
          flyT = 0;
          lastT = 0;
          return poseAt(0);
        }
        const r = bench ? summarize() : null;
        if (bench && api && api.lockQuality) api.lockQuality(false);
        stop();
        if (r) print(r);
        return null;
      }
      return poseAt(flyT);
    },
    recordGpu(ms) {
      if (bench && ms > 0 && ms < 1e3 && nGpu < LOGN) logGpu[nGpu++] = ms;
    },
    recordCpu(frameMs, cullMs) {
      if (bench && nCpu < LOGN) {
        logCpu[nCpu] = frameMs;
        logCull[nCpu] = cullMs || 0;
        nCpu++;
      }
    },
    recordPass(passes, draws, inst) {
      lastPasses = passes | 0;
      lastDraws = draws | 0;
      lastInst = inst | 0;
    },
    summarize,
    print,
    sampleThermal,
    thermalStart(loops) {
      if (!path) return false;
      thermal = true;
      thermalLoops = Math.max(1, Math.min(8, (loops | 0) || 3));
      thermalPass = 0;
      flying = true;
      bench = true;
      flyT = 0; lastT = 0; nFrame = nGpu = nCpu = 0;
      if (api && api.lockQuality) api.lockQuality(true);
      if (api && api.show) api.show('Thermal bench… ' + thermalLoops + ' passes');
      return true;
    },
    thermalReport() { return thermalFromLog(); }
  };
})();
// ?thermal=N starts after Enter. Kept off the critical pack.
(() => {
  const q = new URLSearchParams(location.search);
  if (!q.has('thermal')) return;
  const go = document.getElementById('go');
  if (!go) return;
  go.addEventListener('click', () => {
    setTimeout(() => WW_BENCH.thermalStart(parseInt(q.get('thermal'), 10) || 3), 500);
  }, { once: true });
})();
