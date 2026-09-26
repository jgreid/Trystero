// Per-room identity (V3_HARDENING_PLAN B7): the same room reads the same id
// from any tab; another room mints its own; the pre-3.0 session id is adopted;
// broken storage degrades to an in-memory id.

import { describe, expect, it } from 'vitest';
import {
  IDENTITY_KEY_PREFIX,
  LEGACY_SESSION_KEY,
  mintPlayerId,
  playerIdForRoom,
  roomIdentityKey,
} from '../../src/ui/data/identity.js';
import { MAX_IDENTITY_LENGTH } from '../../src/wire/types.js';

class MemStorage {
  readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
}

let n = 0;
const counter = () => `p-test-${++n}`;

describe('identity: per-room player ids', () => {
  it('keys a room by origin + path, ignoring query and fragment', () => {
    expect(roomIdentityKey('wss://w.example/match/whist/abc/ws?bots=3')).toBe(
      `${IDENTITY_KEY_PREFIX}wss://w.example/match/whist/abc/ws`,
    );
    expect(roomIdentityKey('wss://w.example/match/whist/abc/ws#x')).toBe(
      roomIdentityKey('wss://w.example/match/whist/abc/ws'),
    );
    expect(roomIdentityKey('not a url')).toBe(`${IDENTITY_KEY_PREFIX}not a url`);
  });

  it('a second tab on the same room gets the same id (a reopened invite reclaims the seat)', () => {
    const local = new MemStorage();
    const room = 'wss://w.example/match/hearts/r1/ws?bots=2';
    const first = playerIdForRoom(room, { local, session: new MemStorage(), mint: counter });
    // A new tab: fresh sessionStorage, shared localStorage.
    const second = playerIdForRoom('wss://w.example/match/hearts/r1/ws', {
      local,
      session: new MemStorage(),
      mint: counter,
    });
    expect(second).toBe(first);
  });

  it('a different room is a different player', () => {
    const local = new MemStorage();
    const a = playerIdForRoom('wss://w.example/match/hearts/r1/ws', { local, mint: counter });
    const b = playerIdForRoom('wss://w.example/match/hearts/r2/ws', { local, mint: counter });
    expect(a).not.toBe(b);
  });

  it('adopts a pre-3.0 session id for the room, so a reload across the upgrade keeps the seat', () => {
    const local = new MemStorage();
    const session = new MemStorage();
    session.setItem(LEGACY_SESSION_KEY, 'p-legacy12');
    const room = 'wss://w.example/match/whist/r9/ws';
    expect(playerIdForRoom(room, { local, session, mint: counter })).toBe('p-legacy12');
    expect(local.getItem(roomIdentityKey(room))).toBe('p-legacy12');
  });

  it('storage that throws still yields a stable id for this page', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('blocked');
      },
      setItem(): void {
        throw new Error('blocked');
      },
    };
    const room = 'wss://w.example/match/whist/broken/ws';
    const a = playerIdForRoom(room, { local: broken, session: broken, mint: counter });
    const b = playerIdForRoom(room, { local: broken, session: broken, mint: counter });
    expect(a).toBe(b);
  });

  it('minted ids are UUID-based and fit the wire cap', () => {
    const id = mintPlayerId();
    expect(id).toMatch(/^p-[0-9a-f-]{36}$/);
    expect(id.length).toBeLessThanOrEqual(MAX_IDENTITY_LENGTH);
    expect(mintPlayerId()).not.toBe(id);
  });
});
