// Wire-format migrations.
//
// STAGE3_PROTOCOL.md §"Versioning" promises that migration shims, when
// they are needed, live here. This module exists so that a future v3
// rollout has a structural slot to land in without touching the
// transport layer or the schema validator.
//
// Contract:
//
//   tryMigrateClient(raw, fromVersion) → MigrationResult
//   tryMigrateServer(raw, fromVersion) → MigrationResult
//
// On success, the returned `value` is a JSON value that, when fed to the
// current-version decoder, parses cleanly. On failure, the session
// should abort with `wire-version-mismatch` (the same behavior as today).
//
// The current state is intentional: no migrations exist because there
// is exactly one supported wire version (v4). v1 was never released
// publicly. v2 → v3 has no shim: a v2 browser could not read a v3
// server's replies (its decoder rejects the v3 welcome), so accepting its
// requests would only strand it — the handshake's `wire-version-mismatch`
// ("reload" in the UI) is the right answer. v3 → v4 (Euchre's
// `trumpSelection` phase and `trumpCall` move) has none for the same
// reason: a v3 client has no rendering for the new phase. A future bump
// that CAN be bridged adds a `vN-to-vM.ts` module and wires it into the
// switch below.

import { WIRE_VERSION } from '../types.js';

export type MigrationFailure =
  | { readonly ok: false; readonly reason: 'unknown-source-version'; readonly fromVersion: number }
  | { readonly ok: false; readonly reason: 'no-migration-path'; readonly fromVersion: number; readonly toVersion: number }
  | { readonly ok: false; readonly reason: 'malformed-input'; readonly detail: string };

export type MigrationSuccess = {
  readonly ok: true;
  readonly value: unknown;
  readonly fromVersion: number;
  readonly toVersion: number;
};

export type MigrationResult = MigrationSuccess | MigrationFailure;

/** All wire versions for which a migration to the current version exists. */
export const SUPPORTED_SOURCE_VERSIONS: readonly number[] = [WIRE_VERSION];

/** True iff `fromVersion` can be migrated to the current `WIRE_VERSION`. */
export function isMigratable(fromVersion: number): boolean {
  return SUPPORTED_SOURCE_VERSIONS.includes(fromVersion);
}

/**
 * Migrate a message the client sent (server-bound) from `fromVersion` to the current
 * `WIRE_VERSION`. When the source version equals the current version,
 * the input is returned unchanged (identity migration).
 */
export function tryMigrateClient(raw: unknown, fromVersion: number): MigrationResult {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    return { ok: false, reason: 'unknown-source-version', fromVersion };
  }
  if (fromVersion === WIRE_VERSION) {
    return { ok: true, value: raw, fromVersion, toVersion: WIRE_VERSION };
  }
  // No migrations registered yet — see file header.
  return {
    ok: false,
    reason: 'no-migration-path',
    fromVersion,
    toVersion: WIRE_VERSION,
  };
}

/**
 * Migrate a message the server sent (client-bound) from `fromVersion` to the current
 * `WIRE_VERSION`. Same semantics as `tryMigrateClient`.
 */
export function tryMigrateServer(raw: unknown, fromVersion: number): MigrationResult {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    return { ok: false, reason: 'unknown-source-version', fromVersion };
  }
  if (fromVersion === WIRE_VERSION) {
    return { ok: true, value: raw, fromVersion, toVersion: WIRE_VERSION };
  }
  return {
    ok: false,
    reason: 'no-migration-path',
    fromVersion,
    toVersion: WIRE_VERSION,
  };
}
