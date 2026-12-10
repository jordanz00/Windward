#!/usr/bin/env node
/**
 * Dev-only security gate. Node built-ins only. Not packed into index.html.
 *
 * Checks the shipped page and its inputs for unexpected network references,
 * cryptographic APIs, secret-shaped strings, and undeclared npm dependencies.
 * Writes dist/windward-release-manifest.json and dist/windward-sbom.json.
 * Those files are SHA-256 inventories. They are not signatures.
 *
 * Usage: node source/security-gate.mjs
 *        node source/budget-gate.mjs   (runs this after the size checks)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const findings = [];

function fail(msg) {
  findings.push(msg);
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function read(rel) {
  return readFileSync(join(root, rel));
}

function readText(rel) {
  return read(rel).toString('utf8');
}

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (ent.isSymbolicLink()) continue;
    if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === 'dist') continue;
    const abs = join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function extractUrls(text) {
  const re = /\b(?:https?|wss?):\/\/[^\s"'`<>\\)\]]+/g;
  const out = [];
  let m;
  while ((m = re.exec(text))) {
    let url = m[0].replace(/[.,;:]+$/, '');
    if (url.length > 'https://'.length) out.push(url);
  }
  return out;
}

function isLocalUrl(url) {
  return /^(?:https?|wss?):\/\/(?:127\.0\.0\.1|localhost)(?::|\/|$)/.test(url);
}

function bracketBlock(src, decl) {
  const marker = `const ${decl} = [`;
  const start = src.indexOf(marker);
  if (start < 0) return null;
  const open = src.indexOf('[', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '[') depth++;
    else if (src[i] === ']') {
      depth--;
      if (depth === 0) return src.slice(open + 1, i);
    }
  }
  return null;
}

function jsNames(block) {
  return [...block.matchAll(/['"]([A-Za-z0-9_.-]+\.js)['"]/g)].map((m) => m[1]);
}

const CRYPTO_RES = [
  ['crypto.subtle', /crypto\.subtle/],
  ['SubtleCrypto', /\bSubtleCrypto\b/],
  ['getRandomValues', /\.getRandomValues\s*\(/],
  ['node:crypto', /node:crypto|from\s+['"]crypto['"]/],
  ['createHash', /\bcreateHash\s*\(/],
  ['createHmac', /\bcreateHmac\s*\(/],
  ['createCipher', /\bcreateCipher/],
  ['createSign', /\bcreateSign\s*\(/],
  ['createVerify', /\bcreateVerify\s*\(/],
  ['generateKeyPair', /\bgenerateKeyPair/],
  ['webcrypto', /\bwebcrypto\b/],
];

const NET_RES = [
  ['fetch()', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['sendBeacon', /\bsendBeacon\s*\(/],
  ['EventSource', /\bEventSource\b/],
  ['importScripts', /\bimportScripts\s*\(/],
  ['serviceWorker', /\bserviceWorker\b/],
  ['new Worker', /\bnew\s+Worker\s*\(/],
  ['dynamic import', /\bimport\s*\(/],
  ['new Function', /\bnew\s+Function\b/],
];

const SECRET_RES = [
  ['aws-access-key-id', /AKIA[0-9A-Z]{16}/],
  ['private-key-block', /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['github-token', /gh[pousr]_[A-Za-z0-9]{36}/],
  ['github-fine-grained-token', /github_pat_[A-Za-z0-9_]{22,}/],
  ['slack-token', /xox[baprs]-[0-9A-Za-z-]{10,}/],
  ['anthropic-key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['google-api-key', /AIza[0-9A-Za-z\-_]{35}/],
  ['npm-token', /npm_[A-Za-z0-9]{36}/],
];

const SKIP_SECRET_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp3', '.wav', '.ogg', '.ico',
  '.woff', '.woff2', '.sqlite', '.zip', '.pdf', '.bin',
]);

function scanRegex(rel, text, rules) {
  for (const [name, re] of rules) {
    const m = re.exec(text);
    if (m) fail(`${rel}:${lineOf(text, m.index)} ${name}`);
    re.lastIndex = 0;
  }
}

function evalFindings(rel, text) {
  const re = /(?:\(\s*0\s*,\s*eval\s*\)|\beval\s*)\(/g;
  let m;
  while ((m = re.exec(text))) {
    const from = m.index;
    const window = text.slice(from, from + 180);
    const lookback = text.slice(Math.max(0, from - 1200), from);
    const inline = /eval\(\s*document\.getElementById\(\s*['"]ww-deferred-[a-z0-9-]+['"]\s*\)\.textContent\s*\)/.test(window);
    const indirect = /(?:\(\s*0\s*,\s*eval\s*\)|\beval)\(\s*[A-Za-z_$][\w$]*\.textContent\s*\)/.test(window)
      && /getElementById\(\s*['"]ww-deferred-/.test(lookback + window);
    if (!inline && !indirect) {
      fail(`${rel}:${lineOf(text, from)} eval is not a same-file ww-deferred script`);
    }
  }
}

function selfCheck() {
  const sample = 'see https://example.invalid/a and const fetch = 1;';
  const urls = extractUrls(sample);
  if (urls.length !== 1 || urls[0] !== 'https://example.invalid/a') {
    console.error('security-gate self-check FAIL: url extractor');
    process.exit(2);
  }
  if (extractUrls('const fetch = 95000; fetch * g').length !== 0) {
    console.error('security-gate self-check FAIL: fetch variable misread as a URL');
    process.exit(2);
  }
  const akia = 'AKIA' + 'IOSFODNN7EXAMPLE';
  if (!SECRET_RES[0][1].test(akia)) {
    console.error('security-gate self-check FAIL: secret pattern');
    process.exit(2);
  }
  SECRET_RES[0][1].lastIndex = 0;
  const good = "eval(document.getElementById('ww-deferred-places').textContent);";
  const before = findings.length;
  evalFindings('self-check', good);
  evalFindings('self-check', "const s = 'remote'; eval(s);");
  if (findings.length !== before + 1) {
    console.error('security-gate self-check FAIL: eval policy');
    process.exit(2);
  }
  findings.length = before;
}

function loadAllowlist() {
  const rel = 'source/security-allowlist.json';
  let data;
  try {
    data = JSON.parse(readText(rel));
  } catch (err) {
    fail(`${rel} is not JSON (${err.message})`);
    return { htmlExternalUrls: [], npmDependencies: [] };
  }
  if (data.schemaVersion !== 1) fail(`${rel} schemaVersion must be 1`);
  if (!Array.isArray(data.htmlExternalUrls) || !Array.isArray(data.npmDependencies)) {
    fail(`${rel} needs htmlExternalUrls and npmDependencies arrays`);
    return { htmlExternalUrls: [], npmDependencies: [] };
  }
  return data;
}

function packedSet(buildSrc) {
  // This branch names the lists in source/page-parts.mjs. Main inlines them.
  let parts = bracketBlock(buildSrc, 'parts');
  let deferred = bracketBlock(buildSrc, 'deferred');
  if (parts == null || deferred == null) {
    const pageParts = readText('source/page-parts.mjs');
    parts = bracketBlock(pageParts, 'CRITICAL_FILES');
    deferred = bracketBlock(pageParts, 'DEFERRED_FILES');
  }
  if (parts == null || deferred == null) {
    fail('could not parse parts/deferred in source/build.mjs');
    return new Set();
  }
  const names = [...jsNames(parts), ...jsNames(deferred), 'ui.css'];
  if (!names.includes('app.js')) fail('packed set is missing app.js');
  return new Set(names.map((n) => `source/${n}`));
}

function depNames(pkg) {
  const keys = [
    'dependencies', 'devDependencies', 'optionalDependencies',
    'peerDependencies', 'bundleDependencies', 'bundledDependencies',
  ];
  const names = [];
  for (const key of keys) {
    const block = pkg[key];
    if (block == null) continue;
    if (Array.isArray(block)) names.push(...block.map(String));
    else if (typeof block === 'object') names.push(...Object.keys(block));
    else fail(`unexpected ${key} shape`);
  }
  return names;
}

function workflowUses(text) {
  return [...text.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1]);
}

function main() {
  selfCheck();
  const allow = loadAllowlist();
  const allowUrls = new Set(allow.htmlExternalUrls);
  const allowPkgs = new Set(allow.npmDependencies);

  if (!existsSync(join(root, 'index.html'))) {
    fail('index.html missing — run node source/build.mjs first');
  }
  const buildSrc = readText('source/build.mjs');
  const packed = packedSet(buildSrc);
  if (packed.has('source/security-gate.mjs') || packed.has('source/security-allowlist.json')) {
    fail('security tooling must not be packed into index.html');
  }

  const urlFiles = [];
  function addTree(relDir) {
    const abs = join(root, relDir);
    if (!existsSync(abs)) return;
    const acc = [];
    walk(abs, acc);
    for (const absPath of acc) urlFiles.push(relative(root, absPath));
  }
  addTree('source');
  addTree('tools');
  addTree('.github/workflows');
  if (existsSync(join(root, 'index.html'))) urlFiles.push('index.html');

  for (const rel of urlFiles) {
    if (rel === 'source/security-gate.mjs') continue;
    if (!/\.(js|mjs|cjs|css|ts|yml|yaml|html)$/.test(rel)) continue;
    const text = readText(rel);
    let policy = 'none';
    if (rel === 'index.html' || rel === 'source/build.mjs') policy = 'allowlist';
    else if (rel.startsWith('source/') && rel.endsWith('.mjs')) policy = 'localhost';
    const urls = extractUrls(text);
    for (const url of urls) {
      if (policy === 'allowlist') {
        if (!allowUrls.has(url)) fail(`${rel} unexpected external URL ${url}`);
      } else if (policy === 'localhost') {
        if (!isLocalUrl(url)) fail(`${rel} dev tool URL is not loopback: ${url}`);
      } else if (policy === 'none') {
        fail(`${rel} unexpected external URL ${url}`);
      }
    }
    if (rel === 'index.html' || packed.has(rel)) {
      scanRegex(rel, text, CRYPTO_RES);
      scanRegex(rel, text, NET_RES);
      evalFindings(rel, text);
    } else if (rel.startsWith('source/') && rel !== 'source/security-gate.mjs') {
      scanRegex(rel, text, CRYPTO_RES);
    }
  }

  if (existsSync(join(root, 'index.html'))) {
    const html = readText('index.html');
    const scriptRe = /<script\b([^>]*)>/gi;
    let sm;
    while ((sm = scriptRe.exec(html))) {
      const attrs = sm[1];
      if (/\bsrc\s*=/i.test(attrs)) fail(`index.html:${lineOf(html, sm.index)} script src`);
      if (/\btype\s*=\s*['"]module['"]/i.test(attrs)) fail('index.html script type=module');
      if (/\btype\s*=\s*['"]text\/plain['"]/i.test(attrs) && !/\bid\s*=\s*['"]ww-deferred-[a-z0-9-]+['"]/i.test(attrs)) {
        fail('index.html deferred script is missing a ww-deferred id');
      }
    }
    if (/<iframe\b/i.test(html)) fail('index.html contains an iframe');
    if (/<link\b[^>]*\bhref\s*=\s*['"]https?:/i.test(html)) fail('index.html loads an external stylesheet');
  }

  const hashRel = 'tools/aei/src/registry/hash.ts';
  if (!existsSync(join(root, hashRel))) fail(`${hashRel} missing`);
  else {
    const hashText = readText(hashRel);
    const algs = [...hashText.matchAll(/createHash\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
    if (algs.length === 0 || algs.some((a) => a !== 'sha256')) {
      fail(`${hashRel} must call createHash only with sha256 (found ${algs.join(', ') || 'none'})`);
    }
  }

  const toolFiles = [];
  walk(join(root, 'tools'), toolFiles);
  for (const abs of toolFiles) {
    const rel = relative(root, abs);
    if (!/\.(js|mjs|ts)$/.test(rel)) continue;
    if (rel === hashRel) continue;
    scanRegex(rel, readText(rel), CRYPTO_RES);
  }

  const pkgFiles = [];
  const all = [];
  walk(root, all);
  const lockNames = new Set([
    'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb', 'npm-shrinkwrap.json',
  ]);
  const locks = [];
  for (const abs of all) {
    const rel = relative(root, abs);
    const base = rel.split('/').pop();
    if (base === 'package.json') pkgFiles.push(rel);
    if (lockNames.has(base)) locks.push(rel);
  }
  const declared = [];
  for (const rel of pkgFiles.sort()) {
    let pkg;
    try { pkg = JSON.parse(readText(rel)); } catch (err) {
      fail(`${rel} is not JSON (${err.message})`);
      continue;
    }
    for (const name of depNames(pkg)) {
      declared.push(`${rel}: ${name}`);
      if (!allowPkgs.has(name)) fail(`${rel} dependency ${name} is not in source/security-allowlist.json`);
    }
  }
  if (declared.length && locks.length === 0) {
    fail('npm dependencies are declared but no lockfile is committed');
  }
  if (locks.length && allowPkgs.size === 0) {
    fail(`lockfile present while no third-party package is allowlisted: ${locks.join(', ')}`);
  }

  const skipSecret = new Set(['source/security-gate.mjs']);
  for (const abs of all) {
    const rel = relative(root, abs);
    if (skipSecret.has(rel)) continue;
    const ext = rel.includes('.') ? rel.slice(rel.lastIndexOf('.')) : '';
    if (SKIP_SECRET_EXT.has(ext.toLowerCase())) continue;
    let st;
    try { st = statSync(abs); } catch { continue; }
    if (!st.isFile() || st.size > 2_000_000) continue;
    const buf = readFileSync(abs);
    if (buf.subarray(0, 8000).includes(0)) continue;
    const text = buf.toString('utf8');
    scanRegex(rel, text, SECRET_RES);
  }

  if (findings.length) {
    console.error('security-gate FAIL');
    for (const item of findings.slice(0, 50)) console.error('  ' + item);
    if (findings.length > 50) console.error(`  … ${findings.length - 50} more`);
    process.exit(1);
  }

  const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
  const gitRev = git.status === 0 ? git.stdout.trim() : null;
  const generatedAt = new Date().toISOString();

  const manifestPaths = new Set(['index.html', ...packed, 'source/build.mjs', 'source/budget-gate.mjs', 'source/budget-caps.mjs', 'source/security-gate.mjs', 'source/security-allowlist.json', ...pkgFiles]);
  const wfDir = join(root, '.github/workflows');
  if (existsSync(wfDir)) {
    for (const name of readdirSync(wfDir)) {
      if (name.endsWith('.yml') || name.endsWith('.yaml')) manifestPaths.add(`.github/workflows/${name}`);
    }
  }
  const artifacts = [...manifestPaths].filter((rel) => existsSync(join(root, rel))).sort().map((rel) => {
    const buf = read(rel);
    let role = 'build-input';
    if (rel === 'index.html') role = 'release';
    else if (packed.has(rel)) role = 'packed-source';
    else if (rel.startsWith('source/') && (rel.endsWith('gate.mjs') || rel.endsWith('allowlist.json'))) role = 'dev-gate';
    return { path: rel, role, bytes: buf.length, sha256: sha256(buf) };
  });
  const indexArtifact = artifacts.find((a) => a.path === 'index.html');

  const uses = [];
  for (const rel of [...manifestPaths].filter((p) => p.startsWith('.github/workflows/'))) {
    for (const spec of workflowUses(readText(rel))) {
      uses.push({ workflow: rel, uses: spec, pinned: /^[0-9a-f]{40}$/.test(spec.split('@')[1] || '') });
    }
  }

  const manifest = {
    schemaVersion: 1,
    kind: 'windward-release-manifest',
    algorithm: 'SHA-256',
    signature: null,
    note: 'Integrity hashes only. This file does not authenticate the publisher and is not a signature.',
    gitRev,
    generatedAt,
    generator: 'source/security-gate.mjs',
    indexHtml: indexArtifact ? { sha256: indexArtifact.sha256, bytes: indexArtifact.bytes } : null,
    artifacts,
  };

  const actionComponents = uses.map((u) => ({
    type: 'application',
    name: u.uses.split('@')[0],
    version: (u.uses.split('@')[1] || 'unspecified'),
    scope: 'excluded',
    description: `${u.workflow} uses ${u.uses}. ${u.pinned ? 'Pinned to a commit SHA.' : 'Floating ref, not pinned to a commit SHA.'}`,
  }));

  const sbom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      timestamp: generatedAt,
      tools: [{ vendor: 'Windward', name: 'security-gate', version: '1' }],
      component: {
        type: 'application',
        name: 'windward',
        version: gitRev || 'unversioned',
        description: 'Single-file WebGPU page. No third-party runtime npm dependencies. SHA-256 in this SBOM is an integrity hash, not a signature. Generated by source/security-gate.mjs without the CycloneDX CLI.',
        hashes: indexArtifact ? [{ alg: 'SHA-256', content: indexArtifact.sha256 }] : [],
      },
    },
    components: [
      {
        type: 'platform',
        name: 'nodejs',
        version: '>=22',
        scope: 'excluded',
        description: 'package.json engines. Dev and CI only. Not shipped in index.html.',
      },
      {
        type: 'library',
        name: 'node:crypto',
        version: 'sha256',
        scope: 'excluded',
        description: 'Node built-in used only by tools/aei/src/registry/hash.ts for AEI evidence hashes. Not shipped in index.html.',
      },
      ...actionComponents,
    ],
    services: [
      {
        name: 'github-pages',
        endpoints: ['https://jordanz00.github.io/Windward/'],
        description: 'Public mirror of the single HTML file. TLS and certificates are operated by the host, not by Windward.',
      },
    ],
  };

  const dist = join(root, 'dist');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'windward-release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(dist, 'windward-sbom.json'), JSON.stringify(sbom, null, 2) + '\n');

  const externalCount = existsSync(join(root, 'index.html'))
    ? extractUrls(readText('index.html')).length
    : 0;
  console.log('security-gate — dev checks (no product crypto, no new runtime deps)');
  console.log(`  npm dependencies: ${declared.length === 0 ? 'none' : declared.length} (${pkgFiles.length} package.json)`);
  console.log(`  lockfiles: ${locks.length === 0 ? 'none' : locks.join(', ')}`);
  console.log(`  index.html external URLs: ${externalCount} allowlisted`);
  console.log('  product crypto APIs: none');
  console.log('  AEI hash: SHA-256 (tools/aei/src/registry/hash.ts)');
  console.log('  secrets: none matched');
  console.log(`  index.html sha256: ${indexArtifact ? indexArtifact.sha256 : 'missing'}`);
  console.log('  manifest: dist/windward-release-manifest.json');
  console.log('  sbom: dist/windward-sbom.json (CycloneDX 1.5-shaped, not CLI-validated)');
  console.log('security-gate passed');
}

main();
