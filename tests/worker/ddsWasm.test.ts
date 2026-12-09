// The Worker's DDS loader (worker/src/ddsWasm.ts) run in Node. Under workerd
// the solver's binary is an imported module (dds.wasm, compiled by wrangler);
// here the import is mocked with the same file compiled from its bytes
// (bin/extract-dds-wasm.mjs writes it, as wrangler's build step does), and the
// loader hands the package's own glue an instance of it. workerd's two
// globals that the glue's environment probe reads (`WorkerGlobalScope`,
// `self`) are stubbed, since Node has neither. Covers: the solver
// it returns solves a board (the same answer as the published package), and
// the two globals it dresses for the glue's environment probe (`process.type`,
// `location`) are put back, also when the load fails.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const wasm = vi.hoisted(() => ({ fail: false }));

vi.mock('../../worker/src/dds.wasm', async () => {
  // Node's own modules by a computed name: this file typechecks under the
  // Worker's tsconfig (workers-types, no Node types), as every test here does.
  const node = (name: string): string => `node:${name}`;
  const { execFileSync } = (await import(/* @vite-ignore */ node('child_process'))) as {
    execFileSync(file: string, args: readonly string[], options: { stdio: 'pipe' }): unknown;
  };
  const { readFileSync } = (await import(/* @vite-ignore */ node('fs'))) as { readFileSync(path: string): Uint8Array<ArrayBuffer> };
  const at = (path: string): string => decodeURIComponent(new URL(path, (import.meta as unknown as { url: string }).url).pathname);
  execFileSync((globalThis as unknown as { process: { execPath: string } }).process.execPath, [at('../../bin/extract-dds-wasm.mjs')], { stdio: 'pipe' });
  // workers-types declares Module without a constructor: a Worker may not compile bytes. Node may.
  const Compile = WebAssembly.Module as unknown as new (bytes: Uint8Array) => WebAssembly.Module;
  return { default: new Compile(readFileSync(at('../../worker/src/dds.wasm'))) };
});

vi.mock('bridge-dds/dist/lib/dds', async (original) => {
  const real = (await original()) as { default: (opts: unknown) => Promise<unknown> };
  return {
    default: (opts: unknown) => (wasm.fail ? Promise.reject(new Error('no solver')) : real.default(opts)),
  };
});

import { loadWorkerDds } from '../../worker/src/ddsWasm.js';

const probed = globalThis as unknown as { process: { type?: string }; location?: unknown };

beforeEach(() => {
  // What the glue sees under workerd: a worker scope, and `self`.
  vi.stubGlobal('WorkerGlobalScope', class {});
  vi.stubGlobal('self', globalThis);
});

afterEach(() => {
  wasm.fail = false;
  vi.unstubAllGlobals();
});

describe('loadWorkerDds', () => {
  it('builds the solver from the imported module, and it solves a board', async () => {
    const dds = await loadWorkerDds();
    // North leads at no-trumps holding every ace and king and nothing else: eight tricks, by any card.
    const solved = dds.SolveBoardPBN(
      { trump: 4, first: 0, currentTrickSuit: [], currentTrickRank: [], remainCards: 'N:AK.AK.AK.AK 32.32.32.32 54.54.54.54 76.76.76.76' },
      -1,
      1,
      1,
    );
    expect(solved.cards).toBeGreaterThan(0);
    expect(Math.max(...solved.score.slice(0, solved.cards))).toBe(8);
  });

  it('puts back the globals it dressed for the glue: no process.type, no location', async () => {
    expect(Object.prototype.hasOwnProperty.call(probed.process, 'type')).toBe(false);
    expect(probed.location).toBeUndefined();
    await loadWorkerDds();
    expect(Object.prototype.hasOwnProperty.call(probed.process, 'type')).toBe(false);
    expect(probed.location).toBeUndefined();
  });

  it('keeps a process.type that was already set, and restores both when the load fails', async () => {
    probed.process.type = 'browser';
    try {
      wasm.fail = true;
      await expect(loadWorkerDds()).rejects.toThrow('no solver');
      expect(probed.process.type).toBe('browser');
      expect(probed.location).toBeUndefined();
    } finally {
      delete probed.process.type;
    }
  });
});
