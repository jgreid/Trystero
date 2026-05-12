// In-process reference implementation of the Stage 3 protocol.
//
// Holds a server-authoritative match + supports four wire-format clients.
// Useful as: (a) end-to-end validation that wire/* composes correctly,
// (b) the basis for a real transport (Workers, WebSocket, RTC) — swap the
// I/O, keep the reducer.

export { InProcessServer } from './InProcessServer.js';
export type { ServerOptions, ServerSink, TraceEvent } from './InProcessServer.js';
export { LocalClient } from './LocalClient.js';
export type { LocalClientOptions } from './LocalClient.js';
