// The Worker's DDS binary (bin/extract-dds-wasm.mjs): the script decodes the
// WebAssembly that `bridge-dds` carries as base64 into worker/src/dds.wasm,
// which a Worker must import as a module because it may not compile bytes at
// run time. Checks the file is a WebAssembly module naming the solver's entry
// point, so a `bridge-dds` release that changes its build fails here and not
// on a deploy. (tests/worker/ddsWasm.test.ts runs the loader on this file.)

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('extract-dds-wasm', () => {
  it('writes a WebAssembly module that exports the solver', () => {
    const root = resolve(import.meta.dirname, '..');
    execFileSync(process.execPath, [resolve(root, 'bin/extract-dds-wasm.mjs')], { stdio: 'pipe' });
    const bytes = readFileSync(resolve(root, 'worker/src/dds.wasm'));
    expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x61, 0x73, 0x6d]));
    // Export names are plain text in the binary.
    expect(bytes.includes(Buffer.from('SolveBoardPBN'))).toBe(true);
    expect(bytes.length).toBeGreaterThan(200_000);
  });
});
