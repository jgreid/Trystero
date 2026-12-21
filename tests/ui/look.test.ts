// The table look setting (Settings → Visual, docs/DESIGN_ETHOS.md): a saved
// look is kept only if it is one of the shipped looks, and the standing table
// ("parlor") is stored as no look at all.

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';

describe('settings.look', () => {
  it('keeps a shipped look', () => {
    for (const look of ['ledger', 'theatre'] as const) {
      expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look }).look).toBe(look);
    }
  });
  it('drops the default and anything unknown', () => {
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look: 'parlor' }).look).toBeUndefined();
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, look: 'rococo' } as never).look).toBeUndefined();
    expect(sanitizeSettings(DEFAULT_SETTINGS).look).toBeUndefined();
  });
  it('opens a retired look as the standing table: Shanghai as it was, Berlin and Tokyo (paper looks) by day', () => {
    const shanghai = sanitizeSettings({ ...DEFAULT_SETTINGS, look: 'shanghai' } as never);
    expect(shanghai.look).toBeUndefined();
    expect(shanghai.theme).toBe(DEFAULT_SETTINGS.theme);
    for (const look of ['compass', 'tokyo']) {
      const s = sanitizeSettings({ ...DEFAULT_SETTINGS, theme: 'night', look } as never);
      expect(s.look).toBeUndefined();
      expect(s.theme).toBe('light');
    }
    // A look that stays leaves the saved theme alone.
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, theme: 'night', look: 'ledger' }).theme).toBe('night');
  });
});
