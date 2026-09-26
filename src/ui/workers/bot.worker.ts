// Bot compute off the main thread (V3_HARDENING_PLAN E9). The Strategist's
// search (IS-MCTS, or Bridge's double-dummy PIMC) takes hundreds of
// milliseconds a move; run here, it no longer freezes taps and animations.
// Loaded by ui/data/botRunner.ts; the protocol is ./botProtocol.ts.

import { handleBotRequest, type BotRequest } from './botProtocol.js';

// DOM lib typings describe a window; a dedicated worker's scope only needs these.
const scope = globalThis as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<BotRequest>) => void): void;
  postMessage(message: unknown): void;
};

scope.addEventListener('message', (event) => {
  void handleBotRequest(event.data).then((reply) => scope.postMessage(reply));
});
