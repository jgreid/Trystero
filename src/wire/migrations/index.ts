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
// is exactly one supported wire version (v2). v1 was never released
// publicly, so we don't carry a v1→v2 shim. When v3 lands, add a
// `v2-to-v3.ts` module that exports `migrateClientV2ToV3` /
// `migrateServerV2ToV3`, then wire those into the switch below.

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
 * Migrate a client-bound message from `fromVersion` to the current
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
 * Migrate a server-bound message from `fromVersion` to the current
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
