#!/usr/bin/env node
// Proves the page packer keeps runnable JavaScript and WGSL text.
// Does not rebuild index.html. A mismatch means the shipped page was packed
// by different code than source/pack.mjs.
import { readFileSync } from 'fs';
import { gzipSync } from 'zlib';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { packCode, packCss } from './pack.mjs';
import { ACTIVE } from './budget-caps.mjs';
import { CRITICAL_FILES, DEFERRED_FILES } from './page-parts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(root, 'source', name), 'utf8');
let failed = 0;
const ok = (name, cond, detail) => {
  if (cond) console.log('OK  ' + name);
  else {
    failed++;
    console.error('FAIL ' + name + (detail ? ' — ' + detail : ''));
  }
};
const run = (src) => new Function(packCode(src) + '\nreturn typeof out === "undefined" ? result : out;');

ok('dev mode leaves source whole', packCode('const a = 1; // stay', true).includes('// stay'));

{
  const packed = packCode('const a = 1; // gone\nconst b = a + 1;');
  ok('line comment stripped', !packed.includes('gone') && packed.includes('const b'));
}
{
  const packed = packCode('const a = 1; /* gone */ const b = 2;');
  ok('block comment stripped', !packed.includes('gone') && packed.includes('const b'));
}
{
  const src = 'const s = "keep // this"; const result = s;';
  ok('comment inside a string stays', run(src)() === 'keep // this');
}
{
  const src = 'function f(s){ return /a+/.test(s); } const result = f("aaa");';
  ok('regex still matches', run(src)() === true);
}
{
  const src = 'function f(){ return /re/.test("re"); } const result = f();';
  ok('return and regex stay apart', run(src)() === true);
}
{
  const src = 'const result = `n=${1 + 2}`;';
  ok('template expression runs', run(src)() === 'n=3');
}
{
  const src = 'const result = `x=${({ a: 1 }).a}`;';
  ok('nested braces in a template stay', run(src)() === 'x=1');
}
{
  const src = 'const result = `fn main() {\n  // gone\n  return 1;\n}`;';
  const packed = packCode(src);
  ok('WGSL line comment inside a template is stripped', !packed.includes('gone') && packed.includes('return 1'));
}
{
  const packed = packCss('a { color: red; } /* gone */ b{color:blue;}');
  ok('css comment stripped', !packed.includes('gone') && packed.includes('color:red') && packed.includes('color:blue'));
}

const parts = CRITICAL_FILES;
const deferred = DEFERRED_FILES.map((d) => [d.id, d.files]);
const html = readFileSync(join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
let critical = '';
const foundDeferred = new Set();
for (const [, attrs, body] of scripts) {
  const id = (attrs.match(/\bid=["']([^"']+)["']/) || [])[1];
  if (id && id.startsWith('ww-deferred-')) foundDeferred.add(id);
  else if (!/text\/plain/i.test(attrs)) critical += body;
}
for (const [id, files] of deferred) {
  ok('shipped page has ' + id, foundDeferred.has(id));
  const expect = packCode(files.map(read).join('\n'));
  const block = scripts.find(([, attrs]) => attrs.includes(id));
  ok(id + ' matches the packer', !!block && block[2] === expect);
}
const expectJs = packCode(parts.map(read).join('\n'));
ok('critical script matches the packer', critical === expectJs, 'index.html is stale or the packer drifted');
for (const name of ['seaAt', 'fsWater', 'BirdLife', 'envLight']) {
  ok('name kept: ' + name, expectJs.includes(name));
}
const css = (html.match(/<style[^>]*>([\s\S]*?)<\/style>/i) || [])[1] || '';
const n = gzipSync(Buffer.from(css + '\n' + critical), { level: 9 }).length;
ok('critical gzip ' + n + ' ≤ ' + ACTIVE.criticalGzip, n <= ACTIVE.criticalGzip);

if (failed) {
  console.error('pack-gate FAIL (' + failed + ')');
  process.exit(1);
}
console.log('pack-gate passed');
