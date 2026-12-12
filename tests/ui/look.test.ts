// The table look setting (Settings → Visual, docs/DESIGN_ETHOS.md): a saved
// look is kept only if it is one of the shipped looks, and the standing table
// ("parlor") is stored as no look at all.

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';

describe('settings.look', () => {
  it('keeps a shipped look', () => {
    for (const look of ['ledger', 'compass', 'theatre', 'shanghai', 'tokyo'] as const) {
      expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look }).look).toBe(look);
    }
  });
  it('drops the default and anything unknown', () => {
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look: 'parlor' }).look).toBeUndefined();
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look: 'rococo' } as never).look).toBeUndefined();
    expect(sanitizeSettings(DEFAULT_SETTINGS).look).toBeUndefined();
  });
});
