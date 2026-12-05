// Invite links: build/parse round-trip + hostile-input rejection. The hash
// is attacker-suppliable (anyone can craft a link), so parseInviteHash must
// only ever hand back ws:/wss: URLs and catalog-shaped game ids, and the
// host's name (`from`, for the friend's join card) is sanitized.

import { describe, expect, it } from 'vitest';
import { buildInviteLink, parseInviteHash } from '../../src/ui/data/inviteLink.js';
import { GAMES } from '../../src/games/index.js';

const WS = 'ws://127.0.0.1:8787/match/hearts/abc123/ws?bots=3';

describe('buildInviteLink', () => {
  it('appends a #join fragment to the app href', () => {
    const link = buildInviteLink('https://app.example/play', { wsUrl: WS, gameId: 'hearts' });
    expect(link.startsWith('https://app.example/play#join?')).toBe(true);
  });

  it('replaces an existing fragment instead of stacking', () => {
    const link = buildInviteLink('https://app.example/#old', { wsUrl: WS, gameId: 'whist' });
    expect(link).not.toContain('#old');
    expect(link.split('#')).toHaveLength(2);
  });

  it('round-trips through parseInviteHash, query params and all', () => {
    for (const gameId of Object.keys(GAMES)) {
      const link = buildInviteLink('http://localhost:5173/', { wsUrl: WS, gameId });
      const hash = `#${link.split('#')[1]!}`;
      expect(parseInviteHash(hash)).toEqual({ wsUrl: WS, gameId });
    }
  });
});

describe('parseInviteHash', () => {
  it('rejects non-invite hashes', () => {
    expect(parseInviteHash('')).toBeNull();
    expect(parseInviteHash('#')).toBeNull();
    expect(parseInviteHash('#settings')).toBeNull();
    expect(parseInviteHash('#join')).toBeNull(); // no query part
  });

  it('rejects missing or malformed fields', () => {
    expect(parseInviteHash('#join?game=hearts')).toBeNull(); // no ws
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(WS)}`)).toBeNull(); // no game
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=../etc`)).toBeNull();
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=he arts`)).toBeNull();
  });

  it('rejects any non-WebSocket scheme', () => {
    for (const bad of [
      'http://evil.example/x',
      'https://evil.example/x',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'not a url',
      '',
    ]) {
      expect(
        parseInviteHash(`#join?ws=${encodeURIComponent(bad)}&game=hearts`),
      ).toBeNull();
    }
  });

  it('accepts wss:', () => {
    const wss = 'wss://trystero.example/match/bridge/xyz/ws';
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(wss)}&game=bridge`)).toEqual({
      wsUrl: wss,
      gameId: 'bridge',
    });
  });
});

describe('spectator links', () => {
  it('round-trips the spectator role', () => {
    const link = buildInviteLink('https://app.example/', { wsUrl: WS, gameId: 'hearts', role: 'spectator' });
    expect(link).toContain('role=spectator');
    const hash = `#${link.split('#')[1]!}`;
    expect(parseInviteHash(hash)).toEqual({ wsUrl: WS, gameId: 'hearts', role: 'spectator' });
  });

  it('a seated link carries no role param and parses without one', () => {
    const link = buildInviteLink('https://app.example/', { wsUrl: WS, gameId: 'hearts' });
    expect(link).not.toContain('role=');
    const parsed = parseInviteHash(`#${link.split('#')[1]!}`);
    expect(parsed).toEqual({ wsUrl: WS, gameId: 'hearts' });
    expect(parsed && 'role' in parsed).toBe(false);
  });

  it('accepts an explicit seated role as the default', () => {
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=hearts&role=seated`)).toEqual({
      wsUrl: WS,
      gameId: 'hearts',
    });
  });

  it('rejects any role other than seated or spectator', () => {
    for (const bad of ['admin', 'Spectator', '', 'dealer']) {
      expect(
        parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=hearts&role=${bad}`),
      ).toBeNull();
    }
  });
});

describe('the host name on an invite (`from`)', () => {
  it('round-trips, and is left off when empty', () => {
    const link = buildInviteLink('https://app.example/', { wsUrl: WS, gameId: 'hearts', from: 'Jeff' });
    expect(parseInviteHash(`#${link.split('#')[1]!}`)).toEqual({ wsUrl: WS, gameId: 'hearts', from: 'Jeff' });
    expect(buildInviteLink('https://app.example/', { wsUrl: WS, gameId: 'hearts', from: '' })).not.toContain('from=');
  });

  it('is sanitized like a seat name, and a blank one is dropped rather than failing the link', () => {
    const long = 'x'.repeat(200);
    const parsed = parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=hearts&from=${encodeURIComponent(`  ${long}\u0000 `)}`);
    expect(parsed).not.toBeNull();
    expect((parsed!.from ?? '').length).toBeLessThanOrEqual(64);
    expect(parsed!.from ?? '').not.toContain('\u0000');
    expect(parseInviteHash(`#join?ws=${encodeURIComponent(WS)}&game=hearts&from=%20%20`)).toEqual({ wsUrl: WS, gameId: 'hearts' });
  });
});
