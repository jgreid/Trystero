// The other table's worker (Duplicate Bridge (IMPs)): plays a whole second table per
// request, off the main thread and off the table bots' worker. Loaded by
// ui/data/referenceRunner.ts; the protocol is ./referenceProtocol.ts.

import { handleReferenceRequest, type ReferenceRequest } from './referenceProtocol.js';

const scope = globalThis as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<ReferenceRequest>) => void): void;
  postMessage(message: unknown): void;
};

scope.addEventListener('message', (event) => {
  void handleReferenceRequest(event.data).then((reply) => scope.postMessage(reply));
});
