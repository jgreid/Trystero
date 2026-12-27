// Lobby client: address normalization + the create-match request/response
// contract against a stubbed fetch.

import { describe, expect, it } from 'vitest';
import {
  botCountFromRoomUrl,
  lobbyBaseForRoom,
  createMatchUrl,
  createRemoteMatch,
  normalizeLobbyBase,
  rulesFromRoomUrl,
} from '../../src/ui/data/lobby.js';

describe('normalizeLobbyBase', () => {
  it('keeps http(s) origins and strips trailing slashes', () => {
    expect(normalizeLobbyBase('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(normalizeLobbyBase('http://127.0.0.1:8787/')).toBe('http://127.0.0.1:8787');
    expect(normalizeLobbyBase('https://trystero.example///')).toBe('https://trystero.example');
  });

  it('keeps a path prefix (Worker mounted under a route)', () => {
    expect(normalizeLobbyBase('https://api.example/trystero/')).toBe(
      'https://api.example/trystero',
    );
  });

  it('converts ws(s) schemes to http(s)', () => {
    expect(normalizeLobbyBase('ws://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(normalizeLobbyBase('wss://trystero.example')).toBe('https://trystero.example');
  });

  it('defaults bare hosts to https, and bare local hosts to http', () => {
    expect(normalizeLobbyBase('trystero.example')).toBe('https://trystero.example');
    expect(normalizeLobbyBase('127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(normalizeLobbyBase('localhost:8787')).toBe('http://localhost:8787');
  });

  it('rejects the unusable', () => {
    expect(normalizeLobbyBase('')).toBeNull();
    expect(normalizeLobbyBase('   ')).toBeNull();
    expect(normalizeLobbyBase('ftp://files.example')).toBeNull();
    expect(normalizeLobbyBase('http://')).toBeNull();
  });
});

describe('createMatchUrl', () => {
  it('builds the endpoint with encoded game and bot count', () => {
    expect(createMatchUrl('http://127.0.0.1:8787', 'ohHell', 3)).toBe(
      'http://127.0.0.1:8787/api/lobby/create-match?game=ohHell&bots=3',
    );
  });

  it('adds the table size and the house rules when the table has them', () => {
    expect(createMatchUrl('http://h', 'underTheRose', 2, 5, 'rightCallDouble,madeBidFive')).toBe(
      'http://h/api/lobby/create-match?game=underTheRose&bots=2&seats=5&rules=rightCallDouble%2CmadeBidFive',
    );
    expect(createMatchUrl('http://h', 'underTheRose', 2, undefined, '')).toBe('http://h/api/lobby/create-match?game=underTheRose&bots=2');
  });

  it('reads the rules back from the room URL, for "Play again" and the waiting table', () => {
    expect(rulesFromRoomUrl('wss://w.example/match/underTheRose/abc/ws?bots=2&rules=rightCallDouble%2CmadeBidFive')).toBe('rightCallDouble,madeBidFive');
    expect(rulesFromRoomUrl('wss://w.example/match/underTheRose/abc/ws?bots=2')).toBeUndefined();
    expect(rulesFromRoomUrl('not a url')).toBeUndefined();
  });
});

describe('createRemoteMatch', () => {
  const stub = (status: number, body: string): typeof fetch =>
    (async () =>
      new Response(body, {
        status,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;

  it('returns matchId + wsUrl on success', async () => {
    const fetchImpl = stub(200, JSON.stringify({ matchId: 'm1', url: 'ws://x/match/whist/m1/ws?bots=3' }));
    const created = await createRemoteMatch('http://127.0.0.1:8787', 'whist', 3, fetchImpl);
    expect(created).toEqual({ matchId: 'm1', wsUrl: 'ws://x/match/whist/m1/ws?bots=3' });
  });

  it('throws on an invalid lobby address without fetching', async () => {
    const fetchImpl = (async () => {
      throw new Error('must not be called');
    }) as unknown as typeof fetch;
    await expect(createRemoteMatch('ftp://nope', 'whist', 3, fetchImpl)).rejects.toThrow(
      /invalid lobby server address/,
    );
  });

  it('throws with the HTTP status and body on a non-OK response', async () => {
    await expect(
      createRemoteMatch('http://x', 'whist', 3, stub(429, 'rate limited')),
    ).rejects.toThrow(/create-match failed \(429\): rate limited/);
  });

  it('throws on a malformed response body', async () => {
    await expect(
      createRemoteMatch('http://x', 'whist', 3, stub(200, JSON.stringify({ nope: 1 }))),
    ).rejects.toThrow(/malformed response/);
  });
});

describe('room URL helpers (Play again)', () => {
  it('lobbyBaseForRoom: the Worker origin with ws → http', () => {
    expect(lobbyBaseForRoom('wss://w.example.dev/match/whist/abc/ws?bots=3')).toBe('https://w.example.dev');
    expect(lobbyBaseForRoom('ws://127.0.0.1:8787/match/whist/abc/ws')).toBe('http://127.0.0.1:8787');
    expect(lobbyBaseForRoom('nonsense')).toBeNull();
    expect(lobbyBaseForRoom('ftp://x/y')).toBeNull();
  });

  it('botCountFromRoomUrl: the echoed bots param, clamped', () => {
    expect(botCountFromRoomUrl('wss://w/match/whist/abc/ws?bots=3')).toBe(3);
    expect(botCountFromRoomUrl('wss://w/match/whist/abc/ws?bots=9')).toBe(5); // a table of six has five other chairs
    expect(botCountFromRoomUrl('wss://w/match/whist/abc/ws')).toBe(0);
    expect(botCountFromRoomUrl('wss://w/match/whist/abc/ws?bots=x')).toBe(0);
    expect(botCountFromRoomUrl('garbage')).toBe(0);
  });
});
