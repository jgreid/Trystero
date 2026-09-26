// data/wireErrors.ts (E4): every wire error code has copy or is deliberately
// silent; the silent ones are exactly those the client answers by itself.

import { describe, expect, it } from 'vitest';
import { describeWireError } from '../../src/ui/data/wireErrors.js';
import type { WireErrorCode } from '../../src/wire/types.js';

// Kept in step with WireErrorCode by the `satisfies` below.
const CODES = [
  'wire-version-mismatch',
  'not-your-turn',
  'illegal-move',
  'stale-state',
  'out-of-order-seq',
  'unknown-player',
  'match-not-started',
  'match-over',
  'rejoin-failed',
  'spectate-failed',
  'table-full',
  'role-conflict',
] as const satisfies readonly WireErrorCode[];

describe('describeWireError', () => {
  it('never shows the codes the client handles itself', () => {
    for (const code of ['stale-state', 'rejoin-failed', 'unknown-player', 'out-of-order-seq'] as const) {
      expect(describeWireError(code)).toBeNull();
    }
  });

  it('every other code reads as words, never as the raw code', () => {
    for (const code of CODES) {
      const copy = describeWireError(code);
      if (copy === null) continue;
      expect(copy.text.length).toBeGreaterThan(5);
      expect(copy.text).not.toContain(code);
    }
  });

  it('a version mismatch offers a reload; a full table offers to watch', () => {
    expect(describeWireError('wire-version-mismatch')).toMatchObject({ action: 'reload', actionLabel: 'reload' });
    expect(describeWireError('table-full')).toMatchObject({ action: 'spectate', actionLabel: 'watch instead' });
  });

  it('an unknown code from a newer server reads generically', () => {
    expect(describeWireError('some-future-code')).toEqual({ text: 'The server refused that.' });
  });
});
