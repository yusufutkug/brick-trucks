// Packs the game into one self-contained HTML file that runs by double-click,
// with no server: browsers refuse to load separate module files from file://,
// so the CSS and all modules are inlined.
//   node tools/build.mjs  ->  dist/brick-trucks.html

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(root, 'dist', 'brick-trucks.html');
const STYLE_TAG = '<link rel="stylesheet" href="style.css" />';
const SCRIPT_TAG = '<script type="module" src="src/main.js"></script>';
const IMPORT = /^import\s[^;]*?from\s+'(\.[^']+)';\n/gm;

// Modules share one scope once inlined, so each is emitted after the modules
// it imports and its import/export keywords are dropped.
const sources = [];
const visited = new Set();
function addModule(file) {
  if (visited.has(file)) return;
  visited.add(file);
  const source = readFileSync(file, 'utf8');
  for (const [, specifier] of source.matchAll(IMPORT)) addModule(resolve(dirname(file), specifier));
  const body = source.replace(IMPORT, '').replace(/^export (?=const |let |function |class )/gm, '');
  const leftover = body.match(/^(import|export)\b.*/m);
  if (leftover) {
    throw new Error(`${relative(root, file)}: cannot inline "${leftover[0]}"`);
  }
  sources.push(`// ---- ${relative(root, file)} ----\n${body.trim()}\n`);
}
addModule(join(root, 'src', 'main.js'));

const script = sources.join('\n');
if (script.includes('</script')) throw new Error('Source contains "</script", which would end the inline script early');

function inline(html, tag, replacement) {
  if (!html.includes(tag)) throw new Error(`index.html no longer contains ${tag}`);
  return html.replace(tag, () => replacement);
}

let html = readFileSync(join(root, 'index.html'), 'utf8');
html = inline(html, STYLE_TAG, `<style>\n${readFileSync(join(root, 'style.css'), 'utf8')}</style>`);
html = inline(html, SCRIPT_TAG, `<script type="module">\n${script}</script>`);

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, html);
console.log(`${relative(root, OUTPUT)}  ${(html.length / 1024).toFixed(0)} KB, ${sources.length} modules inlined`);
