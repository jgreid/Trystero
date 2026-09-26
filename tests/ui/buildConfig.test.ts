// The deploy-time lobby (VITE_LOBBY_URL, V3_HARDENING_PLAN D1): a player's own
// Settings value wins; an empty one falls back to the build's lobby.

import { describe, expect, it } from 'vitest';
import { BUILT_IN_LOBBY_URL, effectiveLobbyUrl } from '../../src/ui/data/buildConfig.js';

describe('effectiveLobbyUrl', () => {
  it('prefers the typed setting, else the built-in lobby', () => {
    expect(effectiveLobbyUrl('http://127.0.0.1:8787', 'https://w.example')).toBe('http://127.0.0.1:8787');
    expect(effectiveLobbyUrl('   ', 'https://w.example')).toBe('https://w.example');
    expect(effectiveLobbyUrl('', '')).toBe('');
  });

  it('a test build has no built-in lobby', () => {
    expect(BUILT_IN_LOBBY_URL).toBe('');
  });
});
