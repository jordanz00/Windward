#!/usr/bin/env node
/**
 * Windward Stage 2 single-command repo health & integrity gate.
 *
 * Lightweight, deterministic, zero-browser check suite (~1-2s):
 *   1. JS syntax verification across all source/*.js and source/*.mjs files
 *   2. Build manifest & deferred chunk ID integrity (build.mjs <-> app.js)
 *   3. Standalone index.html integrity + zero external runtime URL audit
 *   4. Deterministic build reproducibility (2x in-memory SHA-256 + disk match)
 *   5. Size-budget gate (warning / target / hard ceiling)
 *   6. WGSL static scan (reserved identifiers & ?: operator across all modules)
 *   7. Fast Node unit checks (… audio-graph-check, ambient-soundscape.test, low-power-pass.test, world-gen-check, scale-check, …)
 *
 * Usage: node source/health-gate.mjs [--skip-repro] [--with-wgsl] [--json]
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { spawnSync } from 'child_process';
import { Script } from 'vm';
import { CRITICAL_MODULES, DEFERRED_MODULES, ALL_JS_FILES, buildPage } from './build.mjs';
import { measureHtml } from './budget-gate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = new Set(process.argv.slice(2));
const skipRepro = argv.has('--skip-repro');
const withWgsl = argv.has('--with-wgsl');
const wantJson = argv.has('--json');

const results = [];
let failed = 0;

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  if (!wantJson) {
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function runNode(scriptRel, extraArgs = []) {
  const full = join(root, scriptRel);
  // node:test files need `--test` so failed assertions set a non-zero exit code.
  const useTestRunner = scriptRel.endsWith('.test.mjs')
    && existsSync(full)
    && readFileSync(full, 'utf8').includes("node:test");
  const argv = useTestRunner ? ['--test', full, ...extraArgs] : [full, ...extraArgs];
  const r = spawnSync(process.execPath, argv, {
    cwd: root,
    encoding: 'utf8',
    timeout: 180000,
  });
  return {
    ok: r.status === 0,
    status: r.status,
    out: (r.stdout || '').trim(),
    err: (r.stderr || '').trim(),
  };
}

// 1. JS & MJS syntax verification
{
  const srcDir = join(root, 'source');
  const entries = readdirSync(srcDir).filter((f) => f.endsWith('.js') || f.endsWith('.mjs')).sort();
  const bad = [];
  for (const f of entries) {
    const full = join(srcDir, f);
    if (f.endsWith('.mjs')) {
      const r = spawnSync(process.execPath, ['--check', full], { encoding: 'utf8' });
      if (r.status !== 0) bad.push(`${f}: ${(r.stderr || '').split('\n')[0]}`);
    } else {
      try {
        new Script(readFileSync(full, 'utf8'), { filename: f });
      } catch (e) {
        bad.push(`${f}: ${e.message}`);
      }
    }
  }
  record('js-syntax', bad.length === 0, bad.length ? bad.join('; ') : `${entries.length} source files parsed cleanly`);
}

// 2. Module & deferred chunk manifest integrity
{
  const issues = [];
  const seen = new Set();
  for (const f of ALL_JS_FILES) {
    if (seen.has(f)) issues.push(`duplicate manifest entry: ${f}`);
    seen.add(f);
    const p = join(root, 'source', f);
    if (!existsSync(p)) issues.push(`missing module: source/${f}`);
  }
  if (!existsSync(join(root, 'source', 'ui.css'))) issues.push('missing source/ui.css');

  const manifestIds = new Set(DEFERRED_MODULES.map((d) => d.id));
  const referencedIds = new Set();
  for (const f of ALL_JS_FILES) {
    const text = readFileSync(join(root, 'source', f), 'utf8');
    for (const m of text.matchAll(/ww-deferred-[a-z0-9-]+/g)) referencedIds.add(m[0]);
  }
  for (const id of referencedIds) {
    if (!manifestIds.has(id)) issues.push(`source references unknown deferred chunk: ${id}`);
  }
  for (const id of manifestIds) {
    if (!referencedIds.has(id)) issues.push(`manifest deferred chunk unused in source: ${id}`);
  }
  record(
    'manifest-integrity',
    issues.length === 0,
    issues.length
      ? issues.join('; ')
      : `${CRITICAL_MODULES.length} critical + ${DEFERRED_MODULES.length} deferred chunks verified`,
  );
}

// 3. Standalone index.html integrity + zero external runtime URLs
{
  const idxPath = join(root, 'index.html');
  const issues = [];
  if (!existsSync(idxPath)) {
    issues.push('index.html missing');
  } else {
    const html = readFileSync(idxPath, 'utf8');
    if (!html.startsWith('<!DOCTYPE html>')) issues.push('missing <!DOCTYPE html>');
    if (!/<style>[\s\S]+<\/style>/.test(html)) issues.push('missing inline <style>');
    if (!/<script>[\s\S]+<\/script>/.test(html)) issues.push('missing inline critical <script>');
    for (const d of DEFERRED_MODULES) {
      if (!html.includes(`id="${d.id}"`)) issues.push(`missing deferred block ${d.id} in index.html`);
    }
    // Check for external runtime loads (<script src=...>, <link rel=stylesheet href=http...>, fetch('http...'))
    // Note: <meta property="og:image" content="https://..."> is static social metadata, not a runtime fetch.
    const extScript = html.match(/<script\b[^>]*\bsrc\s*=/gi) || [];
    const extLink = html.match(/<link\b[^>]*\bhref\s*=\s*["']https?:/gi) || [];
    const extFetch = html.match(/\bfetch\s*\(\s*["'`]https?:/gi) || [];
    if (extScript.length) issues.push(`external <script src> found (${extScript.length})`);
    if (extLink.length) issues.push(`external <link href> found (${extLink.length})`);
    if (extFetch.length) issues.push(`external runtime fetch() found (${extFetch.length})`);

    // Validate critical <script> parses cleanly as JS after packing
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    const crit = scripts.filter(([, attrs]) => !/ww-deferred-|text\/plain/i.test(attrs));
    if (crit.length !== 1) {
      issues.push(`expected 1 critical <script>, found ${crit.length}`);
    } else {
      try {
        new Script(crit[0][2], { filename: 'index.html#critical' });
      } catch (e) {
        issues.push(`packed critical JS syntax error: ${e.message}`);
      }
    }
  }
  record(
    'html-integrity',
    issues.length === 0,
    issues.length ? issues.join('; ') : 'single-HTML valid, packed JS parses, 0 external runtime refs',
  );
}

// 4. Deterministic build reproducibility
if (!skipRepro) {
  try {
    const a = buildPage({ dev: false, skipCompression: true });
    const b = buildPage({ dev: false, skipCompression: true });
    const diskBuf = existsSync(join(root, 'index.html')) ? readFileSync(join(root, 'index.html')) : null;
    const sameMem = a.report.buildId === b.report.buildId && a.htmlBuf.equals(b.htmlBuf);
    const sameDisk = diskBuf ? diskBuf.equals(a.htmlBuf) : false;
    const ok = sameMem && sameDisk;
    const detail = ok
      ? `byte-identical id:${a.report.buildId}`
      : !sameMem
        ? 'non-deterministic in-memory build'
        : 'index.html on disk differs from fresh build (run node source/build.mjs)';
    record('deterministic-build', ok, detail);
  } catch (e) {
    record('deterministic-build', false, e.message);
  }
}

// 5. Size-budget gate
{
  const r = runNode('source/budget-gate.mjs', ['--skip-build', '--json']);
  let detail = '';
  if (r.out) {
    try {
      const m = JSON.parse(r.out);
      const kb = (n) => (n / 1024).toFixed(1) + ' KiB';
      detail = `status=${m.status} criticalGzip=${kb(m.criticalGzip)}/${kb(m.targets.criticalGzip)} pageGzip=${kb(m.pageGzip)} pageBrotli=${kb(m.pageBrotli)}`;
    } catch {
      detail = r.out.split('\n')[0];
    }
  } else {
    detail = r.err || 'budget-gate failed';
  }
  record('budget-gate', r.ok, detail);
}

// 5b. Security gate (dev-only shipped-page + crypto + supply-chain inventory)
if (existsSync(join(root, 'source', 'security-gate.mjs'))) {
  const r = runNode('source/security-gate.mjs');
  const lines = (r.out || r.err || '').trim().split('\n').filter(Boolean);
  record('security-gate', r.ok, lines[0] || (r.ok ? 'security-gate passed' : 'security-gate failed'));
}

// 6. WGSL static scan
{
  const r = runNode('source/wgsl-gate.mjs', ['--static-only']);
  record('wgsl-static', r.ok, r.ok ? 'no reserved WGSL ids or ?: operators' : (r.err || r.out));
}

// 7. Fast Node unit checks
for (const checkFile of ['source/wildlife-check.mjs', 'source/astro-check.mjs', 'source/stream-check.mjs', 'source/ocean-check.mjs', 'source/ocean-optics-check.mjs', 'source/sky-check.mjs', 'source/light-check.mjs', 'source/material-check.mjs', 'source/terrain-zone-check.mjs', 'source/underwater-check.mjs', 'source/seafloor-coverage-check.mjs', 'source/audio-mix-check.mjs', 'source/audio-graph-check.mjs', 'source/ambient-soundscape.test.mjs', 'source/low-power-pass.test.mjs', 'source/webgpu-boot.test.mjs', 'source/pages-black-boot.test.mjs', 'source/device-loss-enter.test.mjs', 'source/shore-crash-sim.test.mjs', 'source/rit-photoreal-look.test.mjs', 'source/tideglass-phase-a.test.mjs', 'source/tideglass-phase-b.test.mjs', 'source/tideglass-phase-cd.test.mjs', 'source/tideglass-phase-e.test.mjs', 'source/cine-photo-grade.test.mjs', 'source/sea-cave.test.mjs', 'source/rit-photoreal-push.test.mjs', 'source/rit-organic-foliage.test.mjs', 'source/world-gen-check.mjs', 'source/lod-coverage-check.mjs', 'source/scale-check.mjs', 'source/explore-check.mjs', 'source/perf-drain-check.mjs', 'source/wind-check.mjs', 'source/env-sim-check.mjs', 'source/field-climate.test.mjs', 'source/ocean-floor-life.test.mjs', 'source/land-animals.test.mjs', 'source/webgpu-render-upgrade.test.mjs', 'source/deferred-aa-suite.test.mjs', 'source/aerial-depth-check.mjs', 'source/look-shader-gaps.test.mjs', 'source/eon-check.mjs', 'source/erosion-check.mjs']) {
  const name = checkFile.replace(/^source\/|\.mjs$/g, '');
  if (!existsSync(join(root, checkFile))) {
    record(name, false, `missing ${checkFile}`);
    continue;
  }
  const r = runNode(checkFile);
  const lines = r.out.split('\n').filter(Boolean);
  record(name, r.ok, r.ok ? lines[lines.length - 1] || 'passed' : (r.err || lines.slice(-3).join('; ')));
}

// Optional full WebGPU WGSL + load + device-loss gate
if (withWgsl) {
  const r = runNode('source/wgsl-gate.mjs');
  const lines = r.out.split('\n').filter(Boolean);
  record('wgsl-gate-full', r.ok, r.ok ? lines[lines.length - 1] || 'passed' : (r.err || lines.slice(-3).join('; ')));
}

if (wantJson) {
  console.log(JSON.stringify({ passed: failed === 0, failed, results }, null, 2));
} else {
  console.log(failed === 0 ? `health-gate passed (${results.length}/${results.length})` : `health-gate FAIL (${failed} failed)`);
}
process.exit(failed === 0 ? 0 : 1);
