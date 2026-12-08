// In-process reference implementation of the wire protocol (STAGE3_PROTOCOL.md).
//
// Holds a server-authoritative match + supports four wire-format clients.
// Useful as: (a) end-to-end validation that wire/* composes correctly,
// (b) the basis for a real transport (Workers, WebSocket, RTC) — swap the
// I/O, keep the reducer.

export { InProcessServer } from './InProcessServer.js';
export type { ServerOptions, ServerSink, ServerSnapshot, TraceEvent } from './InProcessServer.js';
export { LocalClient } from './LocalClient.js';
export type { LocalClientOptions } from './LocalClient.js';
export { fillSeatsWithBots, mintBotIds, pacedBotClient } from './botFill.js';
export type { BotFillHandle, BotFillOptions, PacedBotClient, PacedBotClientOptions } from './botFill.js';
export { attachSeatSteward } from './seatSteward.js';
export type { SeatStewardHandle, SeatStewardOptions } from './seatSteward.js';

// WebSocket transport. Node-only — depends on `ws`. The browser-side client
// uses the global `WebSocket` and the same wire layer; no Node code path.
export { WsServer } from './transport/WsServer.js';
export type { WsServerOptions, WsTraceEvent } from './transport/WsServer.js';
export { WsClient } from './transport/WsClient.js';
export type { WsClientOptions } from './transport/WsClient.js';
