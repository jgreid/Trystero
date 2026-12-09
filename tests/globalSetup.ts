// Runs once before any test file is loaded: writes the Worker's DDS binary
// (worker/src/dds.wasm, gitignored), as wrangler's build step does before a
// deploy. tests/worker/ddsWasm.test.ts imports the Worker's loader, and the
// test runner reads that file's `.wasm` import when it loads the module, mock
// or no mock: on a clean checkout the file was not there yet unless
// tests/ddsWasmExtract.test.ts happened to run first (it did on a pull
// request's run and did not under coverage on main, 2026-12-09).

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export default function setup(): void {
  execFileSync(process.execPath, [resolve(import.meta.dirname, '../bin/extract-dds-wasm.mjs')], { stdio: 'pipe' });
}
