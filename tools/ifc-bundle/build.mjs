// Copies the script of web-ifc 0.0.81 into plugin/hermes_artifacts/types/vendor/, byte for byte, with its licence. Its
// WebAssembly is not shipped: the user's own machine downloads it (plugin/hermes_artifacts/ifc_reader.py).
// Run: node build.mjs <the unpacked npm package's folder>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageFolder = resolve(process.argv[2]);
const vendor = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin', 'hermes_artifacts', 'types', 'vendor');

const SCRIPT = 'web-ifc-api-iife.js';
const SCRIPT_SHA256 = '01d02b57c72c4c6559cfdf95f61b6e8d0a54b42fb8efae8e11b89b4f9c3ad3e4'; // as published to npm

const script = readFileSync(join(packageFolder, SCRIPT));
const found = createHash('sha256').update(script).digest('hex');
if (found !== SCRIPT_SHA256) throw new Error(`${SCRIPT} is not the one of web-ifc 0.0.81: sha256 ${found}`);
writeFileSync(join(vendor, SCRIPT), script);
const notice = 'web-ifc 0.0.81, Copyright its authors (That Open Company and contributors), is used here unmodified under the Mozilla\n'
  + 'Public License 2.0 below: web-ifc-api-iife.js is the file of the npm package web-ifc@0.0.81. The package\'s web-ifc.wasm is\n'
  + 'not shipped here; it is downloaded from npm when the user agrees. Its source code: https://github.com/ThatOpen/engine_web-ifc.\n\n---\n\n';
writeFileSync(join(vendor, 'web-ifc.LICENSE.md'), notice + readFileSync(join(packageFolder, 'LICENSE.md'), 'utf8'));
console.log(`copied to ${vendor}`);
