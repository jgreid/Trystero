// Write the DDS WebAssembly binary out of the `bridge-dds` package, for the
// Cloudflare Worker.
//
// `bridge-dds` ships its WebAssembly as a base64 string inside its JavaScript
// and compiles it from bytes at run time. A browser and Node allow that; a
// Worker does not ("Wasm code generation disallowed by embedder"): there a
// module must be imported, so wrangler can compile it at deploy time. This
// decodes the same bytes to worker/src/dds.wasm, which worker/src/ddsWasm.ts
// imports. wrangler runs it before every `dev` and `deploy` (wrangler.toml
// `[build]`); the file is build output and is not committed.
//
//   node bin/extract-dds-wasm.mjs

/* global console */
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glue = readFileSync(resolve(root, 'node_modules/bridge-dds/dist/lib/dds.js'), 'utf8');
const match = /base64Decode\("([A-Za-z0-9+/=]+)"\)/.exec(glue);
if (!match) {
  console.error('extract-dds-wasm: no embedded WebAssembly found in bridge-dds (did the package change its build?)');
  process.exit(1);
}
const bytes = Buffer.from(match[1], 'base64');
// "\0asm": anything else is not a WebAssembly module.
if (bytes.readUInt32LE(0) !== 0x6d736100) {
  console.error('extract-dds-wasm: the embedded bytes are not a WebAssembly module');
  process.exit(1);
}
const out = resolve(root, 'worker/src/dds.wasm');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, bytes);
console.log(`extract-dds-wasm: wrote ${out} (${(bytes.length / 1024).toFixed(0)} KB)`);
