// withPlayerId — the browser transport's URL builder. The reference Worker
// requires ?playerId= at the WebSocket upgrade and enforces that it matches
// the wire-body playerId, so this is the half of the handshake the client
// owns.

import { describe, expect, it } from 'vitest';
import { withPlayerId } from '../../src/ui/data/remoteTransport.js';

describe('withPlayerId', () => {
  it('appends playerId to a bare room URL', () => {
    expect(withPlayerId('ws://127.0.0.1:8787/match/whist/abc/ws', 'p-1')).toBe(
      'ws://127.0.0.1:8787/match/whist/abc/ws?playerId=p-1',
    );
  });

  it('preserves an existing query string (bot-fill config rides there)', () => {
    expect(withPlayerId('wss://x.example/match/hearts/m/ws?bots=3', 'p-2')).toBe(
      'wss://x.example/match/hearts/m/ws?bots=3&playerId=p-2',
    );
  });

  it('replaces an existing playerId instead of duplicating it', () => {
    const out = withPlayerId('ws://x/match/whist/m/ws?playerId=old', 'new');
    expect(out).toContain('playerId=new');
    expect(out).not.toContain('old');
  });

  it('URL-encodes the playerId', () => {
    expect(withPlayerId('ws://x/ws', 'a b&c')).toBe('ws://x/ws?playerId=a+b%26c');
  });

  it('leaves empty or unparseable URLs unchanged', () => {
    expect(withPlayerId('', 'p-1')).toBe('');
    expect(withPlayerId('not a url', 'p-1')).toBe('not a url');
  });

  it('is a no-op for an empty playerId', () => {
    expect(withPlayerId('ws://x/ws', '')).toBe('ws://x/ws');
  });

  it('adds role=spectator for a watcher, and drops a stale role otherwise (D5)', () => {
    expect(withPlayerId('ws://x/match/whist/m/ws', 'w', 'spectator')).toBe('ws://x/match/whist/m/ws?playerId=w&role=spectator');
    expect(withPlayerId('ws://x/match/whist/m/ws?role=spectator', 'p', 'seated')).toBe('ws://x/match/whist/m/ws?playerId=p');
  });
});
