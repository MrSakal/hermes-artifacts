// Builds plugin/hermes_artifacts/types/vendor/web-ifc.bundle.js (and web-ifc.LICENSE.md beside it) from the npm package
// web-ifc@0.0.81. Run: npm install && npm run build
// or, with an unpacked web-ifc package and an esbuild already at hand: node build.mjs <package folder> <esbuild folder>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packageFolder = resolve(process.argv[2] || join(here, 'node_modules', 'web-ifc'));
const esbuildFolder = resolve(process.argv[3] || join(here, 'node_modules', 'esbuild'));
const { build } = createRequire(import.meta.url)(esbuildFolder);
const vendor = join(here, '..', '..', 'plugin', 'hermes_artifacts', 'types', 'vendor');
const out = join(vendor, 'web-ifc.bundle.js');

// The upstream files this bundle is made of, as published to npm.
const UPSTREAM = {
  'web-ifc-api.js': '1de7dbdc6d21addb5ed617ecc0c932830fba8713b290505dd84c0d0836cdb494',
  'web-ifc.wasm': '401f95450d584a8ccacfa7f59572c520e92c87cac3c5842479a7af2a9ecb7569',
};
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
for (const [name, expected] of Object.entries(UPSTREAM)) {
  const found = sha256(readFileSync(join(packageFolder, name)));
  if (found !== expected) throw new Error(`${name} is not the one of web-ifc 0.0.81: sha256 ${found}`);
}

const banner = '/*! web-ifc 0.0.81 (npm web-ifc@0.0.81) | @license MPL-2.0 | see web-ifc.LICENSE.md | source: https://github.com/ThatOpen/engine_web-ifc. Unmodified, minified; its web-ifc.wasm is inside as base64. One classic script: globalThis.WebIFC = { IfcAPI, wasm }. */';

const result = await build({
  absWorkingDir: here,
  entryPoints: ['entry.js'],
  alias: { 'web-ifc-api': join(packageFolder, 'web-ifc-api.js'), 'web-ifc-wasm': join(packageFolder, 'web-ifc.wasm') },
  loader: { '.wasm': 'base64' },
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'chrome120',
  legalComments: 'inline',
  charset: 'ascii',
  banner: { js: banner },
  logOverride: { 'empty-import-meta': 'silent' }, // only its unused many-threads half asks for import.meta.url
  write: false,
  logLevel: 'warning',
});

const code = result.outputFiles[0].contents;
writeFileSync(out, code);
const notice = 'web-ifc 0.0.81, Copyright its authors (That Open Company and contributors), is used here unmodified under the Mozilla\n'
  + 'Public License 2.0 below. Its source code: https://github.com/ThatOpen/engine_web-ifc, and the npm package web-ifc@0.0.81.\n\n---\n\n';
writeFileSync(join(vendor, 'web-ifc.LICENSE.md'), notice + readFileSync(join(packageFolder, 'LICENSE.md'), 'utf8'));
console.log(`${out}\n${code.length} bytes, sha256 ${sha256(code)}`);
