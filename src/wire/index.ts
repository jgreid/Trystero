// Public wire-format API.
//
// Stage 3 (multiplayer) consumes this layer. The transport (WebSocket, RTC,
// IPC, whatever) is separate — this module specifies SHAPE only.

export * from './types.js';
export { projectHandFor, projectForSpectator, projectMatch } from './view.js';
export { validateMove } from './validate.js';
export type { ValidateResult } from './validate.js';
export {
  MAX_WIRE_BYTES,
  encodeClient,
  encodeServer,
  decodeClient,
  decodeServer,
} from './serialize.js';
export type { DecodeError, DecodeResult } from './serialize.js';
export {
  isSeatedView,
  isSpectatorView,
  seatedOrNull,
  reconstructStateFromPlayerView,
  reconstructStateFromSpectatorView,
} from './reconstruct.js';
export {
  tryMigrateClient,
  tryMigrateServer,
  isMigratable,
  SUPPORTED_SOURCE_VERSIONS,
} from './migrations/index.js';
export type {
  MigrationResult,
  MigrationSuccess,
  MigrationFailure,
} from './migrations/index.js';
export { sanitizeDisplayName } from './displayName.js';
