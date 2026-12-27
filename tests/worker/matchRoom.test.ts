// MatchRoom persistence, driven with a fake Durable Object runtime.
//
// The Workers runtime isn't available under vitest, but MatchRoom touches
// only a small surface of it: `state.storage` (get/put/delete/setAlarm), the
// `WebSocketPair` + `Response(101)` upgrade idiom, and `crypto`. Faking those
// lets the real DO class run end-to-end here: a browser "joins", bots fill
// and play, the record lands in storage; a second MatchRoom instance on the
// SAME storage (a restart) restores the identical hand and the player's
// rejoin resumes it; the idle sweep releases the live room but keeps the
// record, and the purge deletes it.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AWAY_GRACE_MS,
  IDLE_TIMEOUT_MS,
  ISSUED_STORAGE_KEY,
  MAX_PLAYER_SOCKETS,
  MAX_SPECTATOR_SOCKETS,
  MESSAGE_BURST,
  MatchRoom,
  POST_MATCH_RELEASE_MS,
  ROOM_STORAGE_KEY,
  PURGE_AFTER_MS,
  type PersistedRoom,
} from '../../worker/src/MatchRoom.js';
import { decodeServer, encodeClient, KEEPALIVE_REQUEST, KEEPALIVE_RESPONSE, MAX_WIRE_BYTES } from '../../src/wire/serialize.js';
import { WIRE_VERSION } from '../../src/wire/types.js';
import type { ClientMessage, ServerMessage } from '../../src/wire/types.js';

// ─── Fakes ──────────────────────────────────────────────────────────────────

class FakeStorage {
  readonly map = new Map<string, unknown>();
  alarmAt: number | null = null;
  async get<T>(key: string): Promise<T | undefined> {
    const v = this.map.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async put(key: string, value: unknown): Promise<void> {
    this.map.set(key, structuredClone(value));
  }
  async delete(key: string | string[]): Promise<boolean | number> {
    if (Array.isArray(key)) return key.filter((k) => this.map.delete(k)).length;
    return this.map.delete(key);
  }
  async setAlarm(at: number): Promise<void> {
    this.alarmAt = at;
  }
  async deleteAlarm(): Promise<void> {
    this.alarmAt = null;
  }
}

/**
 * The Hibernation API side of the runtime: accepted sockets, their
 * attachments' home, the keepalive auto-response. A second MatchRoom built on
 * the SAME FakeState is the object woken after hibernation (sockets still
 * open); one built on a new FakeState over the same storage is a restart.
 */
class FakeState {
  room: MatchRoom | null = null;
  readonly sockets: FakeSocket[] = [];
  autoResponse: { request: string; response: string } | null = null;
  blocked = 0;
  constructor(readonly storage: FakeStorage) {}
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> {
    this.blocked++;
    return fn();
  }
  acceptWebSocket(ws: FakeSocket): void {
    ws.state = this;
    this.sockets.push(ws);
  }
  getWebSockets(): FakeSocket[] {
    return this.sockets.filter((s) => s.closed === null);
  }
  setWebSocketAutoResponse(pair: { request: string; response: string }): void {
    this.autoResponse = pair;
  }
  getWebSocketAutoResponseTimestamp(ws: FakeSocket): Date | null {
    return ws.autoResponseAt === null ? null : new Date(ws.autoResponseAt);
  }
}

class FakeRequestResponsePair {
  constructor(
    readonly request: string,
    readonly response: string,
  ) {}
}

class FakeSocket {
  readonly sent: string[] = [];
  closed: { code: number; reason: string } | null = null;
  state: FakeState | null = null;
  autoResponseAt: number | null = null;
  private attachment: unknown = null;
  send(data: string): void {
    if (this.closed !== null) throw new Error('socket closed');
    this.sent.push(data);
  }
  /** A close from either end; the runtime reports it to the room. */
  close(code: number, reason: string): void {
    if (this.closed !== null) return;
    this.closed = { code, reason };
    void this.state?.room?.webSocketClose(this as unknown as WebSocket, code, reason);
  }
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
  /** Deliver a raw frame as the runtime would. */
  deliverRaw(data: string): Promise<void> {
    return this.state!.room!.webSocketMessage(this as unknown as WebSocket, data);
  }
  /** Deliver a client message as the browser would. */
  deliver(msg: ClientMessage): void {
    void this.deliverRaw(encodeClient(msg));
  }
  /** The browser's keepalive: answered by the runtime, the room never sees it. */
  keepalive(): void {
    const pair = this.state!.autoResponse!;
    this.autoResponseAt = Date.now();
    this.sent.push(pair.response);
  }
  /** Decode everything the server pushed to this socket (keepalive replies aside). */
  received(): ServerMessage[] {
    return this.sent
      .filter((raw) => raw !== KEEPALIVE_RESPONSE)
      .map((raw) => {
        const d = decodeServer(raw);
        if (!d.ok) throw new Error(`bad server frame: ${d.code}`);
        return d.value;
      });
  }
}

let lastPair: { client: FakeSocket; server: FakeSocket } | null = null;
class FakeWebSocketPair {
  0: FakeSocket;
  1: FakeSocket;
  constructor() {
    this[0] = new FakeSocket();
    this[1] = new FakeSocket();
    lastPair = { client: this[0], server: this[1] };
  }
}
class FakeResponse {
  readonly status: number;
  readonly webSocket: unknown;
  private readonly body: string;
  constructor(body: string | null, init?: { status?: number; webSocket?: unknown }) {
    this.body = body ?? '';
    this.status = init?.status ?? 200;
    this.webSocket = init?.webSocket;
  }
  async text(): Promise<string> {
    return this.body;
  }
}

function upgradeRequest(query: Record<string, string>): Request {
  const url = `https://room.test/ws?${new URLSearchParams(query).toString()}`;
  return { url, headers: new Headers({ Upgrade: 'websocket' }) } as unknown as Request;
}

const g = globalThis as unknown as Record<string, unknown>;
let savedPair: unknown;
let savedResponse: unknown;
let savedRrp: unknown;

beforeEach(() => {
  savedPair = g['WebSocketPair'];
  savedResponse = g['Response'];
  savedRrp = g['WebSocketRequestResponsePair'];
  g['WebSocketPair'] = FakeWebSocketPair;
  g['Response'] = FakeResponse;
  g['WebSocketRequestResponsePair'] = FakeRequestResponsePair;
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-25T12:00:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks(); // console spies must not outlive a failing assertion
  vi.useRealTimers();
  g['WebSocketPair'] = savedPair;
  g['Response'] = savedResponse;
  g['WebSocketRequestResponsePair'] = savedRrp;
  lastPair = null;
});

/** Let fire-and-forget storage writes settle. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

const storageOf = new WeakMap<MatchRoom, FakeStorage>();

const stateOf = new WeakMap<MatchRoom, FakeState>();

/**
 * A MatchRoom on `storage`. Pass an existing room's `state` to build the
 * instance the runtime wakes after hibernation (same open sockets).
 */
function newRoom(storage: FakeStorage, env: { DEV_MODE?: string } = {}, state = new FakeState(storage)): MatchRoom {
  const room = new MatchRoom(state as unknown as DurableObjectState, env);
  state.room = room;
  storageOf.set(room, storage);
  stateOf.set(room, state);
  return room;
}

/** create-match's `POST /issue` for ROOM with `bots` — what every real room gets first (D3). */
async function issue(room: MatchRoom, bots = '3', match: { readonly gameId: string; readonly matchId: string } = ROOM): Promise<void> {
  const req = {
    url: `https://do/issue?gameId=${match.gameId}&matchId=${match.matchId}&bots=${bots}`,
    method: 'POST',
    headers: new Headers(),
  } as unknown as Request;
  const res = (await room.fetch(req)) as unknown as FakeResponse;
  expect(res.status).toBe(204);
}

const ROOM = { gameId: 'whist', matchId: 'm1' } as const;

/** Connect `playerId` and send its join; returns the server-side socket. */
async function connectAndJoin(room: MatchRoom, playerId: string, bots = '3'): Promise<FakeSocket> {
  // The first connection to a room this test never issued issues it, with
  // the bot count the test asked for.
  if (!storageOf.get(room)!.map.has(ISSUED_STORAGE_KEY)) await issue(room, bots);
  const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId, bots }))) as unknown as FakeResponse;
  expect(res.status).toBe(101);
  const sock = lastPair!.server;
  sock.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
  await flush();
  return sock;
}

const lastView = (sock: FakeSocket) => {
  const msgs = sock.received();
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!;
    if (m.kind === 'state' || m.kind === 'welcome') return { view: m.view, stateVersion: m.stateVersion };
  }
  throw new Error('no state seen');
};

describe('MatchRoom: persistence across a restart', () => {
  it('writes the room record on every commit and a new instance restores the same hand', async () => {
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock1 = await connectAndJoin(room1, 'human');

    // Bots filled and the table dealt; the record is in storage with the bot ids.
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.version).toBe(1);
    expect(rec.gameId).toBe('whist');
    expect(rec.botIds).toHaveLength(3);
    expect(rec.snapshot.seatBindings).toHaveLength(4);
    expect(rec.snapshot.hand).not.toBeNull();
    expect(rec.snapshot.rng).not.toBeNull();

    // Let the paced bots play up to the human's turn.
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const before = lastView(sock1);
    const recAfterBots = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(recAfterBots.snapshot.stateVersion).toBe(before.stateVersion);

    // Restart: a fresh instance over the same storage. The browser reloads
    // and sends `join` with its remembered playerId → routed to rejoin.
    const room2 = newRoom(storage);
    const sock2 = await connectAndJoin(room2, 'human');
    const welcome = sock2.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind).toBe('welcome');
    if (welcome?.kind === 'welcome') {
      expect(welcome.resumed).toBe(true);
      expect(welcome.seat).toBe(0);
      expect(welcome.stateVersion).toBe(before.stateVersion);
      expect(welcome.view).toEqual(before.view);
    }

    // The restored room is live: the human plays, the bots (resumed under
    // their original ids) answer when it is their turn, and the record tracks
    // every committed state. (Whether the bots move in the window depends on
    // who won the trick — the room seed is random — so the assertion is that
    // the record matches the latest state the human was pushed, not a count.)
    const view = welcome?.kind === 'welcome' ? welcome.view : null;
    if (view === null || view.kind !== 'seated' || view.phase.kind !== 'playing') {
      throw new Error('expected the human on turn in a playing phase');
    }
    const lead = view.phase.trick.leadSuit;
    const card =
      view.hand.find((c) => lead === null || c.suit === lead) ??
      view.hand[0]!;
    sock2.deliver({
      kind: 'move',
      playerId: 'human',
      seq: 0,
      basedOnStateVersion: welcome!.stateVersion,
      move: { kind: 'play', seat: 0, card },
    });
    await flush();
    const afterMove = lastView(sock2);
    expect(afterMove.stateVersion).toBe(before.stateVersion + 1);
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const later = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    const latest = lastView(sock2);
    expect(latest.stateVersion).toBeGreaterThanOrEqual(before.stateVersion + 1);
    expect(later.snapshot.stateVersion).toBe(latest.stateVersion);
    expect(later.snapshot.hand?.completedTricks).toEqual(latest.view?.completedTricks);
    expect(later.botIds).toEqual(rec.botIds);
  });

  it('the record keeps its bot ids when a spectator is the first to reconnect', async () => {
    // Regression: the bots' rejoins committed (and persisted) before the room
    // knew their ids, so a spectator-first restore wrote botIds: [] — and the
    // NEXT restore then seated no bots against four still-bound seats.
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    await connectAndJoin(room1, 'human');
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.botIds).toHaveLength(3);

    const room2 = newRoom(storage);
    const res = (await room2.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    lastPair!.server.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    const afterSpectate = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(afterSpectate.botIds).toEqual(rec.botIds);

    // And a third restart still seats them.
    const room3 = newRoom(storage);
    const sock = await connectAndJoin(room3, 'human');
    const welcome = sock.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const later = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(later.botIds).toEqual(rec.botIds);
  });

  it('a concluded match is not restored: the room URL hosts a fresh match', async () => {
    const storage = new FakeStorage();
    await connectAndJoin(newRoom(storage), 'human');
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    await storage.put(ROOM_STORAGE_KEY, {
      ...rec,
      snapshot: { ...rec.snapshot, match: { ...rec.snapshot.match, winners: [0, 2] } },
    });
    // The fresh boot reads the room config from the issued marker, never the
    // URL (D3): reissue with two bot seats, so a seat stays open for the friend.
    const room = newRoom(storage);
    await issue(room, '2');
    const sock = await connectAndJoin(room, 'human', '3');
    const welcome = sock.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(false);
    // A friend with a new id can take a seat (the old bindings are gone).
    const friend = await connectAndJoin(room, 'friend', '3');
    const w2 = friend.received().find((m) => m.kind === 'welcome');
    expect(w2?.kind).toBe('welcome');
    const fresh = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(fresh.snapshot.match.winners).toBeNull();
  });

  it('a record it cannot restore is discarded and the room boots fresh', async () => {
    const storage = new FakeStorage();
    const good = newRoom(storage);
    await connectAndJoin(good, 'human');
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    // Corrupt it: a snapshot for another game.
    await storage.put(ROOM_STORAGE_KEY, {
      ...rec,
      snapshot: { ...rec.snapshot, match: { ...rec.snapshot.match, defId: 'hearts' } },
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    errors.mockRestore();
    const welcome = sock.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(false);
    const fresh = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(fresh.snapshot.match.defId).toBe('whist');
  });
});

describe('MatchRoom: idle sweep keeps the record, purge deletes it', () => {
  it('releases the live room after IDLE_TIMEOUT_MS, forgets it after PURGE_AFTER_MS', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect(sock.closed).toBeNull();

    // A spectator attaches and stays connected (but silent) throughout.
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });

    // The player closes the tab an hour later: the record's activity clock
    // moves to that moment (pings never persist; the socket close does).
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    const closedAt = Date.now();
    sock.close(1001, 'tab closed');
    await flush();
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.lastActivity).toBe(closedAt);

    // Ten minutes of silence: live room released (the watcher's socket is
    // closed by the sweep — which must NOT count as activity), record kept,
    // purge alarm armed relative to the real last activity.
    vi.setSystemTime(closedAt + 10 * 60 * 1000 + 1);
    await room.alarm();
    await flush();
    expect(watcher.closed?.code).toBe(1001);
    const kept = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(kept.lastActivity).toBe(closedAt);
    expect(storage.alarmAt).toBe(closedAt + PURGE_AFTER_MS);

    // A returning player before the purge restores the table.
    const back = await connectAndJoin(room, 'human');
    const welcome = back.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);

    // A day of silence: the record is purged (on a fresh instance, as after
    // an eviction — the in-memory clock is empty and the record's is used).
    vi.setSystemTime(Date.now() + PURGE_AFTER_MS + 1);
    const evicted = newRoom(storage);
    await evicted.alarm();
    expect(await storage.get(ROOM_STORAGE_KEY)).toBeUndefined();
  });
});

describe('MatchRoom: an away seat gets a stand-in, and the player takes it back', () => {
  const presenceOf = (sock: FakeSocket) => {
    const msgs = sock.received();
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if ((m.kind === 'state' || m.kind === 'welcome') && m.presence) return m.presence;
    }
    throw new Error('no presence seen');
  };
  const stateVersionOf = (rec: PersistedRoom) => rec.snapshot.stateVersion;

  it('after AWAY_GRACE_MS a stand-in plays the closed tab\'s seat; a reconnect stands it down', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    // Bots play up to the human's turn; a spectator watches the presence.
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
    const v0 = stateVersionOf((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!);

    // The tab closes: the seat is away, the table waits.
    sock.close(1001, 'tab closed');
    await flush();
    expect(presenceOf(watcher)).toEqual(['away', 'bot', 'bot', 'bot']);
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS - 1);
    await flush();
    expect(stateVersionOf((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!)).toBe(v0);

    // Grace over: a stand-in takes the seat and the match moves on; every
    // move it makes is committed like any other.
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(presenceOf(watcher)).toEqual(['bot', 'bot', 'bot', 'bot']);
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect(stateVersionOf((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!)).toBeGreaterThan(v0);

    // The player reopens the tab: the stand-in stands down before the human's
    // rejoin lands, and the seat is theirs again.
    const back = await connectAndJoin(room, 'human');
    logs.mockRestore();
    const welcome = back.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome?.kind === 'welcome' && welcome.seat).toBe(0);
    expect(welcome?.kind === 'welcome' && welcome.presence).toEqual(['connected', 'bot', 'bot', 'bot']);
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
  });

  it('a restart re-arms the grace for the absent human; their reconnect cancels it', async () => {
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();

    // A fresh instance restores the room for a spectator; the human is
    // bound and absent, so the grace runs from here.
    const room2 = newRoom(storage);
    const res = (await room2.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    expect(presenceOf(watcher)).toEqual(['away', 'bot', 'bot', 'bot']);

    // The human is back before the grace ends: connected, no stand-in.
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS / 2);
    const back = await connectAndJoin(room2, 'human');
    const welcome = back.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS);
    await flush();
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
  });
});

describe('MatchRoom: leave, abandon and sink parity (wire v3, B3/B9)', () => {
  const presenceOf = (sock: FakeSocket) => {
    const msgs = sock.received();
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if ((m.kind === 'state' || m.kind === 'welcome') && m.presence) return m.presence;
    }
    throw new Error('no presence seen');
  };
  const welcomesOf = (sock: FakeSocket) => sock.received().filter((m) => m.kind === 'welcome');

  it('leave then join on one socket gets the second welcome (K8)', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    // No bots: nothing is dealt, so this leave frees the seat.
    const sock = await connectAndJoin(room, 'solo', '0');
    expect(welcomesOf(sock)).toHaveLength(1);
    sock.deliver({ kind: 'leave', playerId: 'solo' });
    sock.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'solo' });
    await flush();
    const welcomes = welcomesOf(sock);
    expect(welcomes).toHaveLength(2);
    expect(welcomes[1]!.kind === 'welcome' && welcomes[1]!.seat).toBe(0);
  });

  it('a mid-match leave hands the seat to a stand-in at once; the socket closing later leaves it be', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();

    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    sock.deliver({ kind: 'leave', playerId: 'human' });
    await flush();
    // No grace: the stand-in is there on the next tick.
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(presenceOf(watcher)).toEqual(['bot', 'bot', 'bot', 'bot']);
    const v0 = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion;
    // The leaving tab's socket closes: it no longer owns the id, so the
    // stand-in keeps its sink and keeps playing.
    sock.close(1000, 'left');
    await vi.advanceTimersByTimeAsync(5000);
    await flush();
    expect(presenceOf(watcher)).toEqual(['bot', 'bot', 'bot', 'bot']);
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion).toBeGreaterThan(v0);
    // The same id coming back takes the seat back.
    const back = await connectAndJoin(room, 'human');
    logs.mockRestore();
    const welcome = welcomesOf(back)[0];
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome?.kind === 'welcome' && welcome.seat).toBe(0);
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
  });

  it('abandon ends the match for everyone and deletes the record', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(true);
    sock.deliver({ kind: 'abandon', playerId: 'human' });
    await flush();
    const over = sock.received().find((m) => m.kind === 'matchOver');
    expect(over).toEqual({
      kind: 'matchOver',
      winners: [],
      finalScores: expect.any(Array),
      reason: 'abandoned',
      abandonedBy: 0,
    });
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(false);

    // D8: a minute later the live room is released — the socket closes with
    // "match over" and the same URL boots a fresh match.
    await vi.advanceTimersByTimeAsync(POST_MATCH_RELEASE_MS - 1);
    expect(sock.closed).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(sock.closed).toEqual({ code: 1000, reason: 'match over' });
    const next = await connectAndJoin(room, 'human');
    const welcome = next.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(false);
    expect(next.received().some((m) => m.kind === 'matchOver')).toBe(false);
  });

  it('a handshake at another wire version is told so before the 1003 close', async () => {
    // An old tab after a deploy that bumped WIRE_VERSION (or a new tab after a
    // rollback across one): the browser maps the error frame to "reload" and
    // stops reconnecting; a bare close would have it retry forever.
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await issue(room, '3');
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'old', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const sock = lastPair!.server;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    sock.deliver({ kind: 'join', wireVersion: 2 as unknown as typeof WIRE_VERSION, playerId: 'old' });
    await flush();
    errors.mockRestore();
    expect(sock.received()).toEqual([
      { kind: 'error', code: 'wire-version-mismatch', message: expect.stringContaining('wireVersion') },
    ]);
    expect(sock.closed).toEqual({ code: 1003, reason: 'decode failed: wire-version-mismatch' });
  });

  it('a match played to the end is released after the same grace', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human', '3');
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    // Hand the seat to a stand-in and let four bots play the match out.
    sock.deliver({ kind: 'leave', playerId: 'human' });
    const overSeen = () => watcher.received().some((m) => m.kind === 'matchOver');
    for (let i = 0; i < 2000 && !overSeen(); i++) await vi.advanceTimersByTimeAsync(5_000);
    // One `match-over` line per finished match: what the weekly tally counts.
    const overLines = logs.mock.calls.filter(([line]) => String(line).includes('"evt":"match-over"'));
    logs.mockRestore();
    expect(overLines).toHaveLength(1);
    expect(JSON.parse(String(overLines[0]![0]))).toMatchObject({ evt: 'match-over', room: 'whist:m1' });
    expect(watcher.received().find((m) => m.kind === 'matchOver')).toMatchObject({ reason: 'complete' });
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(false);
    expect(watcher.closed).toBeNull();
    await vi.advanceTimersByTimeAsync(POST_MATCH_RELEASE_MS);
    expect(watcher.closed).toEqual({ code: 1000, reason: 'match over' });
  }, 60_000);
});

describe('MatchRoom: choosing chairs before the deal (wire v14)', () => {
  const lastOf = (sock: FakeSocket) => {
    const msgs = sock.received();
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if (m.kind === 'state' || m.kind === 'welcome') return m;
    }
    throw new Error('no state seen');
  };
  const seatOf = (sock: FakeSocket) => {
    const w = sock.received().filter((m) => m.kind === 'welcome').at(-1);
    return w?.kind === 'welcome' ? w.seat : undefined;
  };

  it('a table two people share waits for one of them to deal, and a restart keeps the chairs chosen', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const ann = await connectAndJoin(room, 'ann', '2');
    const ben = await connectAndJoin(room, 'ben', '2');
    expect(lastOf(ben).view).toBeNull();
    expect(lastOf(ben).seating).toEqual({ full: true, fill: true });
    expect(seatOf(ben)).toBe(3);
    // Ben takes the chair opposite Ann: her partner.
    ben.deliver({ kind: 'sit', playerId: 'ben', seat: 2 });
    await flush();
    expect(seatOf(ben)).toBe(2);
    expect(lastOf(ann).presence).toEqual(['connected', 'bot', 'connected', 'bot']);

    // The record carries the chairs: a new instance restores them, still waiting.
    const again = newRoom(storage);
    const ben2 = await connectAndJoin(again, 'ben', '2');
    expect(seatOf(ben2)).toBe(2);
    expect(lastOf(ben2).view).toBeNull();
    expect(lastOf(ben2).seating?.full).toBe(true);
    ben2.deliver({ kind: 'start', playerId: 'ben' });
    await flush();
    expect(lastOf(ben2).view).not.toBeNull();
    expect(lastOf(ben2).seating).toBeUndefined();
  });

  it('"deal now" seats a bot in each open chair, and the record keeps the new bots', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const ann = await connectAndJoin(room, 'ann', '0');
    const ben = await connectAndJoin(room, 'ben', '0');
    expect(lastOf(ann).seating).toEqual({ full: false, fill: true });
    ann.deliver({ kind: 'start', playerId: 'ann' });
    await flush();
    expect(lastOf(ann).view).not.toBeNull();
    expect(lastOf(ben).presence).toEqual(['connected', 'connected', 'bot', 'bot']);
    const record = storage.map.get(ROOM_STORAGE_KEY) as { botIds: string[]; botCount: number };
    expect(record.botIds).toHaveLength(2);
    expect(record.botCount).toBe(2);
  });

  it('one person with bots is dealt at once, as before', async () => {
    const room = newRoom(new FakeStorage());
    const solo = await connectAndJoin(room, 'solo', '3');
    expect(lastOf(solo).view).not.toBeNull();
    expect(lastOf(solo).seating).toBeUndefined();
  });
});

describe('MatchRoom: issued rooms only (D3)', () => {
  it('an upgrade to a room create-match never issued gets 404 and leaves storage empty', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'p', bots: '3' }))) as unknown as FakeResponse;
    logs.mockRestore();
    expect(res.status).toBe(404);
    expect(storage.map.size).toBe(0);
    expect(storage.alarmAt).toBeNull();
  });

  it('DEV_MODE boots an ad-hoc room from the URL (wrangler dev)', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage, { DEV_MODE: '1' });
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'p', bots: '1' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const sock = lastPair!.server;
    sock.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p' });
    await flush();
    // One bot from the URL, so two seats bound and nothing dealt yet.
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.seatBindings).toHaveLength(2);
  });

  it('a spectator-only room writes no record', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await issue(room);
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'w', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'w' });
    watcher.close(1000, 'bye');
    await flush();
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(false);
    expect(storage.map.has(ISSUED_STORAGE_KEY)).toBe(true);
  });

  it('an issued room nobody joins is purged, marker and all, after PURGE_AFTER_MS', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await issue(room);
    expect(storage.alarmAt).toBe(Date.now() + PURGE_AFTER_MS);
    vi.setSystemTime(Date.now() + PURGE_AFTER_MS);
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    await room.alarm();
    logs.mockRestore();
    expect(storage.map.size).toBe(0);
    // The URL is dead now.
    const again = (await newRoom(storage).fetch(
      upgradeRequest({ ...ROOM, playerId: 'p', bots: '3' }),
    )) as unknown as FakeResponse;
    expect(again.status).toBe(404);
  });

  it('POST /purge closes the sockets and forgets the room', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(true);
    const res = (await room.fetch({
      url: 'https://do/purge',
      method: 'POST',
      headers: new Headers(),
    } as unknown as Request)) as unknown as FakeResponse;
    expect(res.status).toBe(204);
    expect(sock.closed).toEqual({ code: 1000, reason: 'room purged' });
    expect(storage.map.size).toBe(0);
    expect(storage.alarmAt).toBeNull();
  });
});

describe('MatchRoom: per-socket limits and hygiene (D4 / D5 / D7)', () => {
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  };

  it('a socket that floods past its message budget is closed 1008; a steady client is not', async () => {
    quiet();
    const room = newRoom(new FakeStorage());
    const steady = await connectAndJoin(room, 'steady');
    for (let i = 0; i < 100; i++) {
      steady.deliver({ kind: 'ping', playerId: 'steady', timestamp: i });
      await vi.advanceTimersByTimeAsync(100); // 10 msg/s, under the 20/s refill
    }
    expect(steady.closed).toBeNull();
    const flood = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'flood', bots: '3' }))) as unknown as FakeResponse;
    expect(flood.status).toBe(101);
    const sock = lastPair!.server;
    for (let i = 0; i <= MESSAGE_BURST; i++) sock.deliver({ kind: 'ping', playerId: 'flood', timestamp: i });
    expect(sock.closed).toEqual({ code: 1008, reason: 'too many messages' });
  });

  it('spectators fill their own allowance, never the players\'; a spectator socket cannot take a seat', async () => {
    quiet();
    const room = newRoom(new FakeStorage());
    await issue(room, '0');
    for (let i = 0; i < MAX_SPECTATOR_SOCKETS; i++) {
      const r = (await room.fetch(upgradeRequest({ ...ROOM, playerId: `w${i}`, role: 'spectator' }))) as unknown as FakeResponse;
      expect(r.status).toBe(101);
    }
    const over = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'w-extra', role: 'spectator' }))) as unknown as FakeResponse;
    expect(over.status).toBe(503);
    expect(await over.text()).toBe('too many spectators');
    // A friend arriving to play still gets in.
    const friend = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'friend' }))) as unknown as FakeResponse;
    expect(friend.status).toBe(101);
    // And a watcher's socket cannot be used to sit down.
    const w = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'w0', role: 'spectator' }))) as unknown as FakeResponse;
    expect(w.status).toBe(101); // a reconnect for an id already present is exempt
    const ws = lastPair!.server;
    ws.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'w0' });
    expect(ws.closed).toEqual({ code: 1008, reason: 'spectator socket cannot take a seat' });
    expect(MAX_PLAYER_SOCKETS).toBeGreaterThanOrEqual(4);
  });

  it('a failed record write drops the live room (1011) so the next connection restores the last good record', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const good = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    storage.put = async () => Promise.reject(new Error('storage offline'));
    // A reconnect commits (the seq cursor reset) and the write fails.
    const again = await connectAndJoin(room, 'human');
    await flush();
    expect(again.closed).toEqual({ code: 1011, reason: 'storage unavailable' });
    expect(sock.closed).not.toBeNull();
    // The storage recovers; the next connection restores the last good record.
    delete (storage as { put?: unknown }).put;
    const back = await connectAndJoin(room, 'human');
    const welcome = back.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome?.kind === 'welcome' && welcome.stateVersion).toBe(good.snapshot.stateVersion);
  });

  it('the lazy boot runs under blockConcurrencyWhile', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await connectAndJoin(room, 'human');
    expect(stateOf.get(room)!.blocked).toBe(1);
    await connectAndJoin(room, 'friend');
    expect(stateOf.get(room)!.blocked).toBe(1); // already booted
  });

});

describe('MatchRoom: hibernation (D9)', () => {
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  };
  /**
   * The runtime evicts the object while its sockets stay open: the in-memory
   * room and its timers are gone, and the next event lands on a fresh
   * instance over the same state.
   */
  function hibernate(room: MatchRoom): MatchRoom {
    vi.clearAllTimers();
    return newRoom(storageOf.get(room)!, {}, stateOf.get(room)!);
  }
  const playFor = (sock: FakeSocket, seq: number) => {
    const { view, stateVersion } = lastView(sock);
    if (view === null || view.kind !== 'seated' || view.phase.kind !== 'playing') {
      throw new Error('expected the human on turn in a playing phase');
    }
    const lead = view.phase.trick.leadSuit;
    const card = view.hand.find((c) => lead === null || c.suit === lead) ?? view.hand[0]!;
    sock.deliver({ kind: 'move', playerId: 'human', seq, basedOnStateVersion: stateVersion, move: { kind: 'play', seat: 0, card } });
  };

  it('registers the keepalive auto-response and accepts sockets through the Hibernation API', async () => {
    const room = newRoom(new FakeStorage());
    const sock = await connectAndJoin(room, 'human');
    const state = stateOf.get(room)!;
    expect(state.autoResponse).toEqual({ request: KEEPALIVE_REQUEST, response: KEEPALIVE_RESPONSE });
    expect(state.getWebSockets()).toEqual([sock]);
  });

  it('a hibernated room wakes on the next message, with no handshake, and play continues', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000); // the bots play up to the human
    await flush();
    const before = lastView(sock);
    const framesBefore = sock.sent.length;

    hibernate(room1);
    playFor(sock, 0);
    await flush();

    // Nothing re-handshook: the first frame after the wake is the move's state.
    const after = sock.received().slice(framesBefore);
    expect(after.some((m) => m.kind === 'welcome')).toBe(false);
    expect(after[0]?.kind).toBe('state');
    expect(lastView(sock).stateVersion).toBe(before.stateVersion + 1);
    // The resumed bots answer, and every commit still lands in the record.
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.snapshot.stateVersion).toBe(lastView(sock).stateVersion);
    expect(rec.snapshot.stateVersion).toBeGreaterThan(before.stateVersion);
  });

  it('a watcher stays subscribed across a wake', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room1.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    const seen = watcher.sent.length;

    hibernate(room1);
    playFor(sock, 0);
    await flush();
    const pushed = watcher.received().slice(seen);
    expect(pushed.some((m) => m.kind === 'state')).toBe(true);
    expect(pushed.some((m) => m.kind === 'welcome')).toBe(false);
  });

  it('a close on a hibernated room wakes it: the seat goes away, its grace runs, and with nobody there the table waits', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const v0 = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion;

    const room2 = hibernate(room1);
    sock.close(1001, 'tab closed');
    await flush();
    // The grace runs out with nobody else at the table (R4, "pause"): no
    // stand-in, the bots wait for the seat, and the record says the seat is
    // due a stand-in as soon as someone is there.
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS + 3000);
    await flush();
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.snapshot.stateVersion).toBe(v0);
    expect(rec.standIns).toEqual(['human']);

    // A friend opens the watch link: the stand-in takes the seat and the
    // match moves on.
    const res = (await room2.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion).toBeGreaterThan(v0);
    const last = watcher.received().filter((m) => m.kind === 'state').at(-1);
    expect(last?.kind === 'state' && last.presence).toEqual(['bot', 'bot', 'bot', 'bot']);
  });

  it('a stand-in survives a wake: the woken room seats it again at once, not after a new grace (R3)', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room1.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    // The human's tab dies; the grace runs out with the watcher there.
    sock.close(1001, 'tab closed');
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS + 1);
    await flush();
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.standIns).toEqual(['human']);
    const presenceBefore = watcher.received().filter((m) => m.kind === 'state').at(-1);
    expect(presenceBefore?.kind === 'state' && presenceBefore.presence).toEqual(['bot', 'bot', 'bot', 'bot']);

    // Evicted between two bot moves; the watcher's next keepalive-less
    // message wakes a fresh instance.
    hibernate(room1);
    const v0 = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion;
    watcher.deliver({ kind: 'ping', playerId: 'watcher', timestamp: 1 });
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    // No 90 s wait: the seat is a stand-in's again on the first tick, and
    // play goes on well inside the grace.
    const woken = watcher.received().filter((m) => m.kind === 'state').at(-1);
    expect(woken?.kind === 'state' && woken.presence).toEqual(['bot', 'bot', 'bot', 'bot']);
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion).toBeGreaterThan(v0);
    // The player's return still takes it back.
    const back = await connectAndJoin(stateOf.get(room1)!.room!, 'human');
    const welcome = back.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome?.kind === 'welcome' && welcome.presence).toEqual(['connected', 'bot', 'bot', 'bot']);
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.standIns).toEqual([]);
  });

  it('a socket whose player left gets no sink on a wake; its next join re-attaches it (R10)', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room1.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    // Leave mid-match, but the socket stays open (a lost close frame).
    sock.deliver({ kind: 'leave', playerId: 'human' });
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(sock.closed).toBeNull();
    let last = watcher.received().filter((m) => m.kind === 'state').at(-1);
    expect(last?.kind === 'state' && last.presence).toEqual(['bot', 'bot', 'bot', 'bot']);

    // A wake re-attaches the watcher, not the socket that left: the stand-in
    // keeps the seat instead of being stood down for nobody.
    hibernate(room1);
    watcher.deliver({ kind: 'ping', playerId: 'watcher', timestamp: 1 });
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    last = watcher.received().filter((m) => m.kind === 'state').at(-1);
    expect(last?.kind === 'state' && last.presence).toEqual(['bot', 'bot', 'bot', 'bot']);
    const v0 = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion;
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.snapshot.stateVersion).toBeGreaterThan(v0);

    // The same socket identifying itself again (K8) gets the seat back.
    const framesBefore = sock.sent.length;
    sock.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'human' });
    await flush();
    const welcome = sock.received().slice(framesBefore).find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    expect(welcome?.kind === 'welcome' && welcome.presence).toEqual(['connected', 'bot', 'bot', 'bot']);
  });

  it('keepalives hold a quiet socket open; a socket silent for IDLE_TIMEOUT_MS is closed, then the room released', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await vi.advanceTimersByTimeAsync(3000);
    await flush();

    // Twelve quiet minutes: the player's tab keeps sending keepalives (answered
    // by the runtime — the room never sees them), the watcher's died silently.
    for (let t = 0; t < 12 * 60; t += 45) {
      vi.setSystemTime(Date.now() + 45_000);
      sock.keepalive();
    }
    await room.alarm();
    await flush();
    expect(sock.closed).toBeNull();
    expect(watcher.closed).toEqual({ code: 1001, reason: 'idle timeout' });
    expect(storage.alarmAt).not.toBeNull();

    // The player's tab dies too; ten more minutes and the room is released,
    // record kept.
    vi.setSystemTime(Date.now() + IDLE_TIMEOUT_MS + 1);
    await room.alarm();
    await flush();
    expect(sock.closed).toEqual({ code: 1001, reason: 'idle timeout' });
    await room.alarm();
    expect(storage.map.has(ROOM_STORAGE_KEY)).toBe(true);
    expect(storage.alarmAt).toBeGreaterThan(Date.now());
  });

  it('the fallback keepalive answer, for a runtime without auto-response, costs no message budget', async () => {
    const room = newRoom(new FakeStorage());
    const sock = await connectAndJoin(room, 'human');
    for (let i = 0; i <= MESSAGE_BURST * 2; i++) await sock.deliverRaw(KEEPALIVE_REQUEST);
    expect(sock.closed).toBeNull();
    expect(sock.sent.filter((f) => f === KEEPALIVE_RESPONSE)).toHaveLength(MESSAGE_BURST * 2 + 1);
  });

  it('a socket of a finished match is closed on a wake, as the post-match release would have', async () => {
    quiet();
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    const sock = await connectAndJoin(room1, 'human');
    const other = await connectAndJoin(room1, 'friend', '3');
    sock.deliver({ kind: 'abandon', playerId: 'human' });
    await flush();
    expect(sock.received().some((m) => m.kind === 'matchOver')).toBe(true);

    hibernate(room1);
    other.deliver({ kind: 'ping', playerId: 'friend', timestamp: 1 });
    await flush();
    expect(sock.closed).toEqual({ code: 1000, reason: 'match over' });
    expect(other.closed).toEqual({ code: 1000, reason: 'match over' });
  });

  it('the close that answers a release does not wake the room again', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human');
    await room.fetch({ url: 'https://do/purge', method: 'POST', headers: new Headers() } as unknown as Request);
    expect(sock.closed?.reason).toBe('room purged');
    await room.webSocketClose(sock as unknown as WebSocket, 1000, 'room purged');
    expect(storage.map.size).toBe(0);
  });
});

describe('MatchRoom: socket hygiene (F2)', () => {
  const quiet = () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  };
  const presenceOf = (sock: FakeSocket) => {
    const msgs = sock.received();
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i]!;
      if ((m.kind === 'state' || m.kind === 'welcome') && m.presence) return m.presence;
    }
    throw new Error('no presence seen');
  };

  it('a socket that speaks for another playerId is closed 1008 and the forged message is not applied', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    // No bots: two humans seated, nothing dealt — so a leave would free a seat.
    const human = await connectAndJoin(room, 'human', '0');
    const friend = await connectAndJoin(room, 'friend', '0');
    human.deliver({ kind: 'leave', playerId: 'friend' });
    await flush();
    expect(human.closed).toEqual({ code: 1008, reason: 'playerId mismatch' });
    // The friend kept its seat (the record, written at the human's close, says so).
    expect(friend.closed).toBeNull();
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.snapshot.seatBindings.map(([, pid]) => pid)).toContain('friend');
    // And the friend can still act as itself.
    friend.deliver({ kind: 'ping', playerId: 'friend', timestamp: 1 });
    await flush();
    expect(friend.closed).toBeNull();
    expect(friend.received().some((m) => m.kind === 'pong')).toBe(true);
  });

  it('a frame over MAX_WIRE_BYTES is closed 1009 — measured in UTF-8 bytes, not string length', async () => {
    quiet();
    const room = newRoom(new FakeStorage());
    const ascii = await connectAndJoin(room, 'a', '0');
    await ascii.deliverRaw('x'.repeat(MAX_WIRE_BYTES + 1));
    expect(ascii.closed).toEqual({ code: 1009, reason: 'message too big' });

    // Two bytes per character: under the cap by .length, over it in bytes.
    const wide = await connectAndJoin(room, 'b', '0');
    const frame = 'é'.repeat(MAX_WIRE_BYTES / 2 + 1);
    expect(frame.length).toBeLessThan(MAX_WIRE_BYTES);
    await wide.deliverRaw(frame);
    expect(wide.closed).toEqual({ code: 1009, reason: 'message too big' });

    // A frame at the cap is not "too big" (it fails decoding instead).
    const edge = await connectAndJoin(room, 'c', '0');
    await edge.deliverRaw('x'.repeat(MAX_WIRE_BYTES));
    expect(edge.closed?.code).toBe(1003);
  });

  it('a frame that does not decode is closed 1003 with the decode failure as the reason', async () => {
    quiet();
    const room = newRoom(new FakeStorage());
    const garbage = await connectAndJoin(room, 'a', '0');
    await garbage.deliverRaw('{not json');
    expect(garbage.closed?.code).toBe(1003);
    expect(garbage.closed?.reason).toMatch(/^decode failed/);
    expect(garbage.closed?.reason).toBe('decode failed: parse');

    // Well-formed JSON that is not a client message fails the same way.
    const shapeless = await connectAndJoin(room, 'b', '0');
    await shapeless.deliverRaw(JSON.stringify({ kind: 'teleport', playerId: 'b' }));
    expect(shapeless.closed?.code).toBe(1003);
    expect(shapeless.closed?.reason).toMatch(/^decode failed/);
  });

  it('a second upgrade for the same playerId supersedes the first (4000); the old socket\'s late close leaves the new one be', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const first = await connectAndJoin(room, 'human');
    await vi.advanceTimersByTimeAsync(3000);
    await flush();
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'watcher', role: 'spectator' }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const watcher = lastPair!.server;
    watcher.deliver({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    await flush();
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);

    // The same tab reconnects (a network blip) before the old socket died.
    const second = await connectAndJoin(room, 'human');
    expect(first.closed).toEqual({ code: 4000, reason: 'superseded by reconnect' });
    expect(second.closed).toBeNull();
    // Released: a wake will never re-attach it, nor be woken by its close.
    expect((first.deserializeAttachment() as { released: boolean }).released).toBe(true);
    const welcome = second.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);

    // The runtime delivers the old socket's close later: it no longer owns
    // the id, so the seat stays connected and no away grace starts.
    const pushedBefore = second.sent.length;
    await room.webSocketClose(first as unknown as WebSocket, 4000, 'superseded by reconnect');
    await flush();
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
    await vi.advanceTimersByTimeAsync(AWAY_GRACE_MS + 1000);
    await flush();
    expect(presenceOf(watcher)).toEqual(['connected', 'bot', 'bot', 'bot']);
    expect(presenceOf(second)).toEqual(['connected', 'bot', 'bot', 'bot']);

    // And the new socket is still the sink: the human's move is answered on it.
    const { view, stateVersion } = lastView(second);
    if (view === null || view.kind !== 'seated' || view.phase.kind !== 'playing') {
      throw new Error('expected the human on turn in a playing phase');
    }
    const lead = view.phase.trick.leadSuit;
    const card = view.hand.find((c) => lead === null || c.suit === lead) ?? view.hand[0]!;
    second.deliver({ kind: 'move', playerId: 'human', seq: 0, basedOnStateVersion: stateVersion, move: { kind: 'play', seat: 0, card } });
    await flush();
    expect(second.sent.length).toBeGreaterThan(pushedBefore);
    expect(lastView(second).stateVersion).toBe(stateVersion + 1);
    expect(second.closed).toBeNull();
  });

  it('a fill bot\'s id on the upgrade is refused with 403 (R9)', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await connectAndJoin(room, 'human');
    const botId = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.botIds[0]!;
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: botId, bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(403);
    // And the bot is still the bot: presence unchanged, nothing attached.
    const human = await connectAndJoin(room, 'human');
    const welcome = human.received().find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.presence).toEqual(['connected', 'bot', 'bot', 'bot']);
  });

  it('sockets whose player left still count toward the player cap, and the sweep closes them once silent (R10)', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await connectAndJoin(room, 'human');
    // Everyone else holding the link joins, bounces off the full table, and
    // leaves — but keeps the socket open.
    const left: FakeSocket[] = [];
    for (let i = 1; i < MAX_PLAYER_SOCKETS; i++) {
      const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: `p${i}`, bots: '3' }))) as unknown as FakeResponse;
      expect(res.status).toBe(101);
      const s = lastPair!.server;
      s.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId: `p${i}` });
      s.deliver({ kind: 'leave', playerId: `p${i}` });
      left.push(s);
    }
    await flush();
    const res = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'late', bots: '3' }))) as unknown as FakeResponse;
    expect(res.status).toBe(503);
    // Silent for the idle window: swept like any other socket.
    await vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS + 1);
    await room.alarm();
    await flush();
    expect(left.every((s) => s.closed?.code === 1001)).toBe(true);
    const again = (await room.fetch(upgradeRequest({ ...ROOM, playerId: 'late', bots: '3' }))) as unknown as FakeResponse;
    expect(again.status).toBe(101);
  });

  it('the alarm re-arms from a recently active socket\'s lastSeen instead of releasing the room', async () => {
    quiet();
    const storage = new FakeStorage();
    const room = newRoom(storage);
    const sock = await connectAndJoin(room, 'human', '0');
    // Four minutes later the socket speaks; seven minutes after that the alarm fires.
    vi.setSystemTime(Date.now() + 4 * 60 * 1000);
    const spokeAt = Date.now();
    sock.deliver({ kind: 'ping', playerId: 'human', timestamp: 1 });
    await flush();
    vi.setSystemTime(spokeAt + 7 * 60 * 1000);
    await room.alarm();
    await flush();
    expect(sock.closed).toBeNull();
    expect(storage.alarmAt).toBe(spokeAt + IDLE_TIMEOUT_MS);
    // The room is still live: the socket is still answered.
    sock.deliver({ kind: 'ping', playerId: 'human', timestamp: 2 });
    await flush();
    expect(sock.received().filter((m) => m.kind === 'pong')).toHaveLength(2);
    expect(sock.closed).toBeNull();
  });
});

describe('MatchRoom: a room plays the house rules it was issued with', () => {
  const ROSE = { gameId: 'underTheRose', matchId: 'r1' } as const;
  const issueWith = async (room: MatchRoom, rules: string): Promise<void> => {
    const req = { url: `https://do/issue?gameId=${ROSE.gameId}&matchId=${ROSE.matchId}&bots=3&rules=${encodeURIComponent(rules)}`, method: 'POST', headers: new Headers() } as unknown as Request;
    expect(((await room.fetch(req)) as unknown as FakeResponse).status).toBe(204);
  };
  const join = async (room: MatchRoom, playerId: string, extra: Record<string, string> = {}): Promise<FakeSocket> => {
    const res = (await room.fetch(upgradeRequest({ ...ROSE, playerId, bots: '3', ...extra }))) as unknown as FakeResponse;
    expect(res.status).toBe(101);
    const sock = lastPair!.server;
    sock.deliver({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    await flush();
    return sock;
  };
  const rulesSeen = (sock: FakeSocket) => {
    const msgs = sock.received().filter((m) => m.kind === 'state' || m.kind === 'welcome');
    return msgs[msgs.length - 1]!.match.houseRules;
  };

  it('every seat is told the rules, a rule the game does not have is dropped, and a restart keeps them', async () => {
    const storage = new FakeStorage();
    const room1 = newRoom(storage);
    await issueWith(room1, 'madeBidFive,freeAces');
    expect((await storage.get<{ rules?: string }>(ISSUED_STORAGE_KEY))!.rules).toBe('madeBidFive');
    const sock1 = await join(room1, 'human');
    expect(rulesSeen(sock1)).toEqual({ madeBidFive: true, rightCallDouble: false });
    const rec = (await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!;
    expect(rec.rules).toBe('madeBidFive');
    expect(rec.snapshot.match.houseRules).toEqual({ madeBidFive: true, rightCallDouble: false });

    const room2 = newRoom(storage);
    const sock2 = await join(room2, 'human');
    expect(rulesSeen(sock2)).toEqual({ madeBidFive: true, rightCallDouble: false });
  });

  it('the address of an issued room cannot change its rules', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await issueWith(room, 'madeBidFive');
    const sock = await join(room, 'human', { rules: 'rightCallDouble' });
    expect(rulesSeen(sock)).toEqual({ madeBidFive: true, rightCallDouble: false });
  });

  it('a room issued with no rules plays the game as shipped', async () => {
    const storage = new FakeStorage();
    const room = newRoom(storage);
    await issue(room, '3', ROSE);
    const sock = await join(room, 'human');
    expect(rulesSeen(sock)).toEqual({ madeBidFive: false, rightCallDouble: false });
    expect((await storage.get<PersistedRoom>(ROOM_STORAGE_KEY))!.rules).toBeUndefined();
  });
});
