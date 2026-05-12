// Public wire-format API.
//
// Stage 3 (multiplayer) consumes this layer. The transport (WebSocket, RTC,
// IPC, whatever) is separate — this module specifies SHAPE only.

export * from './types.js';
export { projectHandFor, projectMatch } from './view.js';
export { validateMove } from './validate.js';
export type { ValidateResult } from './validate.js';
export { encodeClient, encodeServer, decodeClient, decodeServer } from './serialize.js';
export type { DecodeError, DecodeResult } from './serialize.js';
