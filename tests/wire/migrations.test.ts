// Wire migrations: the typed slot for a migration shim (none needed so far).
import { describe, expect, it } from 'vitest';

import {
  isMigratable,
  SUPPORTED_SOURCE_VERSIONS,
  tryMigrateClient,
  tryMigrateServer,
  WIRE_VERSION,
} from '../../src/wire/index.js';

// The migrations module is intentionally a stub: there is no production
// v1, so no v1→v2 shim ships. These tests pin the API surface so that
// when v3 lands the contract changes are obvious in review.

describe('wire/migrations', () => {
  describe('SUPPORTED_SOURCE_VERSIONS', () => {
    it('contains the current WIRE_VERSION as a no-op identity migration', () => {
      expect(SUPPORTED_SOURCE_VERSIONS).toContain(WIRE_VERSION);
    });

    it('is non-empty', () => {
      expect(SUPPORTED_SOURCE_VERSIONS.length).toBeGreaterThan(0);
    });
  });

  describe('isMigratable', () => {
    it('returns true for the current WIRE_VERSION', () => {
      expect(isMigratable(WIRE_VERSION)).toBe(true);
    });

    it('returns false for unknown future versions', () => {
      expect(isMigratable(WIRE_VERSION + 1)).toBe(false);
    });

    it('returns false for unknown past versions (no v1 shim ships today)', () => {
      // If a v1→v2 shim is added, flip this expectation and remove the comment.
      expect(isMigratable(1)).toBe(false);
    });
  });

  describe('tryMigrateClient', () => {
    it('passes the current version through unchanged (identity)', () => {
      const msg = { kind: 'join', wireVersion: WIRE_VERSION, foo: 1 };
      const r = tryMigrateClient(msg, WIRE_VERSION);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.value).toBe(msg);
        expect(r.fromVersion).toBe(WIRE_VERSION);
        expect(r.toVersion).toBe(WIRE_VERSION);
      }
    });

    it('rejects unknown source versions with a typed reason', () => {
      const r = tryMigrateClient({}, 1);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('no-migration-path');
    });

    it('rejects malformed source version markers', () => {
      const r = tryMigrateClient({}, 0);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('unknown-source-version');
      const r2 = tryMigrateClient({}, 1.5);
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.reason).toBe('unknown-source-version');
    });
  });

  describe('tryMigrateServer', () => {
    it('passes the current version through unchanged (identity)', () => {
      const msg = { kind: 'welcome', wireVersion: WIRE_VERSION, seat: 0 };
      const r = tryMigrateServer(msg, WIRE_VERSION);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe(msg);
    });

    it('rejects unknown source versions', () => {
      const r = tryMigrateServer({}, 99);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('no-migration-path');
    });
  });
});
