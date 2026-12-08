// DDS (the Bridge double-dummy solver) inside the Worker.
//
// The browser and Node load `bridge-dds` as published: it compiles its
// WebAssembly from bytes it carries as base64. A Worker may only run a module
// that was imported, so here the binary is a file wrangler compiles at deploy
// (dds.wasm, written by bin/extract-dds-wasm.mjs) and the package's own
// Emscripten glue is handed the finished instance (`instantiateWasm`).
//
// The glue also looks at where it is running. workerd looks like Node to it
// (`process.versions.node` exists), and the Node branch reaches for
// `createRequire(import.meta.url)`, which is undefined in a bundled Worker;
// its Web Worker branch reads `self.location.href`, which a Worker lacks. Both
// are probed once, while the factory runs, so the two globals are dressed for
// that call and put back after it.
//
// index.ts installs this as the solver's factory (modules/ddsSolver.ts
// `setDdsFactory`); the tests drive MatchRoom in Node, where the published
// package loads as it is.

import DdsLoader from 'bridge-dds/dist/lib/dds';
import { Dds } from 'bridge-dds';
import ddsWasm from './dds.wasm';

interface Probed {
  process?: { type?: string };
  location?: { href: string };
}

export async function loadWorkerDds(): Promise<Dds> {
  const g = globalThis as unknown as Probed;
  const proc = g.process;
  const hadType = proc !== undefined && Object.prototype.hasOwnProperty.call(proc, 'type');
  const oldType = proc?.type;
  const hadLocation = g.location != null;
  if (proc) proc.type = 'renderer'; // "not Node" to the glue
  if (!hadLocation) g.location = { href: 'https://worker.invalid/' };
  try {
    const module = await DdsLoader({
      instantiateWasm(
        imports: WebAssembly.Imports,
        done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
      ): WebAssembly.Exports {
        const instance = new WebAssembly.Instance(ddsWasm, imports);
        done(instance, ddsWasm);
        return instance.exports;
      },
    } as Parameters<typeof DdsLoader>[0]);
    return new Dds(module);
  } finally {
    if (!hadLocation) delete g.location;
    if (proc) {
      if (hadType && oldType !== undefined) proc.type = oldType;
      else delete proc.type;
    }
  }
}
