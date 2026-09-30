// InProcessServer snapshot / restore — the seam Worker state persistence
// stands on.
//
// Contract:
//   - `snapshot()` is plain JSON-safe data covering match identity: match,
//     hand, stateVersion, seat bindings, seq cursors, the PRNG state word,
//     and a hand-summary hold in progress. Sinks/spectators are excluded.
//   - `restore()` rebuilds a server that projects the same views, accepts
//     the same next move, and — because the PRNG continues — deals the same
//     next hand the original would have. Bound players `rejoin` (resumed).
//   - A hold in progress is re-armed; a snapshot with no PRNG state falls
//     back to the PRNG `restore` is given.
//   - `onCommit` fires on every committed change and never on pings.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InProcessServer, LocalClient, fillSeatsWithBots, mintBotIds } from '../../src/server/index.js';
import type { ServerSnapshot } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { hearts, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import type { GameDef, PRNG } from '../../src/core/types.js';
import type { ClientMessage, PlayerId, ServerMessage } from '../../src/wire/types.js';

const playerIds: readonly PlayerId[] = ['p0', 'p1', 'p2', 'p3'];
type StateMsg = Extract<ServerMessage, { kind: 'state' }>;
type WelcomeMsg = Extract<ServerMessage, { kind: 'welcome' }>;

const roundTrip = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * Four seats; p0 is a passive recorder (never moves), p1–p3 are Tacticians.
 * Play therefore stalls the first time it is p0's turn, mid-hand: a natural
 * "mid-match" point to snapshot at.
 */
function stalledTable(
  def: GameDef,
  seed: number,
  opts: { handSummaryMs?: number; onCommit?: () => void; targetScore?: number } = {},
) {
  const server = new InProcessServer({
    def,
    rng: mulberry32(seed),
    targetScore: opts.targetScore ?? 200,
    ...(opts.handSummaryMs !== undefined ? { handSummaryMs: opts.handSummaryMs } : {}),
    ...(opts.onCommit !== undefined ? { onCommit: opts.onCommit } : {}),
  });
  const inbox: ServerMessage[] = [];
  server.connect('p0', (m) => inbox.push(m));
  server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' });
  for (let i = 1; i < 4; i++) {
    const playerId = playerIds[i]!;
    const client = new LocalClient({
      playerId,
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(seed + i * 17),
      def,
    });
    server.connect(playerId, (m) => client.receive(m));
    client.join();
  }
  const last = (): StateMsg => inbox.filter((m): m is StateMsg => m.kind === 'state').at(-1)!;
  return { server, inbox, last };
}

/** Welcome each seat receives on `rejoin` — the projection a client would render. */
function rejoinViews(server: InProcessServer): WelcomeMsg[] {
  const out: WelcomeMsg[] = [];
  for (const playerId of playerIds) {
    server.connect(playerId, (m) => {
      if (m.kind === 'welcome') out.push(m);
    });
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId, lastStateVersion: 0 });
  }
  return out;
}

/** The first legal move for the seat on turn, from p0's own view. */
function p0Move(server: InProcessServer): ClientMessage {
  const [welcome] = rejoinViews(server).filter((w) => w.playerId === 'p0');
  const view = welcome!.view;
  if (view === null || view.kind !== 'seated' || view.phase.kind !== 'playing') {
    throw new Error('expected p0 on turn in a playing phase');
  }
  const card = view.hand.find((c) => {
    // Follow suit when possible; otherwise anything.
    const lead = view.phase.kind === 'playing' ? view.phase.trick.leadSuit : null;
    return lead === null || c.suit === lead || !view.hand.some((h) => h.suit === lead);
  })!;
  return {
    kind: 'move',
    playerId: 'p0',
    seq: 100,
    basedOnStateVersion: welcome!.stateVersion,
    move: { kind: 'play', seat: 0, card },
  };
}

describe('InProcessServer: snapshot / restore', () => {
  it("snapshot is plain data and restore reproduces every seat's view", () => {
    const { server } = stalledTable(whist, 31);
    const snap = server.snapshot();
    expect(roundTrip(snap)).toEqual(snap);
    expect(snap.version).toBe(1);
    expect(snap.hand?.phase.kind).toBe('playing');
    expect(snap.seatBindings).toHaveLength(4);
    expect(snap.rng).not.toBeNull();

    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(0) }, roundTrip(snap));
    expect(restored.getMatch()).toEqual(server.getMatch());
    expect(restored.seatedCount()).toBe(4);
    const before = rejoinViews(server);
    const after = rejoinViews(restored);
    expect(after).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      expect(after[i]!.resumed).toBe(true);
      expect(after[i]!.seat).toBe(before[i]!.seat);
      expect(after[i]!.stateVersion).toBe(before[i]!.stateVersion);
      expect(after[i]!.view).toEqual(before[i]!.view);
    }
  });

  it('the same next move produces the same next state on both servers', () => {
    // Whist: no passing phase, so the stall is on p0's turn in play.
    const { server } = stalledTable(whist, 41);
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(0) }, roundTrip(server.snapshot()));
    const move = p0Move(server);
    const a: ServerMessage[] = [];
    const b: ServerMessage[] = [];
    server.connect('p0', (m) => a.push(m));
    restored.connect('p0', (m) => b.push(m));
    server.handle(move);
    restored.handle(move);
    const sa = a.find((m): m is StateMsg => m.kind === 'state');
    const sb = b.find((m): m is StateMsg => m.kind === 'state');
    expect(sa).toBeDefined();
    expect(sb?.view).toEqual(sa?.view);
    expect(sb?.stateVersion).toBe(sa?.stateVersion);
    expect(sb?.match).toEqual(sa?.match);
  });

  it('the PRNG continues: the restored room deals the same NEXT hand', () => {
    // Snapshot with the whole first hand still to play, then let both servers
    // play it out with identical bots and compare the second deal. The bots
    // here send synchronously, so the whole match is one recursion, one level
    // per move: a 200-point Whist match is ~800 levels deep, within reach of
    // a worker thread's stack. A short match (a few hands) proves the same
    // thing — every deal after the restore comes from the continued stream.
    const seed = 53;
    const targetScore = 30;
    const play = (server: InProcessServer, bots: LocalClient[]) => {
      // p0 becomes a bot too so the hand completes.
      const p0 = new LocalClient({
        playerId: 'p0',
        bot: tacticianBot,
        send: (msg) => server.handle(msg),
        rng: mulberry32(seed),
        def: whist,
      });
      server.connect('p0', (m) => p0.receive(m));
      p0.rejoin();
      void bots;
    };
    const original = stalledTable(whist, seed, { targetScore });
    const snap = roundTrip(original.server.snapshot());
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(999), targetScore }, snap);
    // Re-seat the three bots on the restored server via rejoin.
    const restoredBots = [1, 2, 3].map((i) => {
      const playerId = playerIds[i]!;
      const client = new LocalClient({
        playerId,
        bot: tacticianBot,
        send: (msg) => restored.handle(msg),
        rng: mulberry32(seed + i * 17),
        def: whist,
      });
      restored.connect(playerId, (m) => client.receive(m));
      client.rejoin();
      return client;
    });
    play(original.server, []);
    play(restored, restoredBots);
    // Both are now into hand 2 (or further), dealt from the continued stream.
    const a = original.server.getMatch();
    const b = restored.getMatch();
    expect(a.handNumber).toBeGreaterThanOrEqual(2); // at least one deal after the restore
    expect(a.winners).not.toBeNull(); // played to the end: every deal compared
    expect(b).toEqual(a);
    expect(rejoinViews(restored).map((w) => w.view)).toEqual(rejoinViews(original.server).map((w) => w.view));
  });

  it('a hold in progress is captured and re-armed; the deal after it is the one already dealt', () => {
    vi.useFakeTimers();
    try {
      const original = stalledTable(whist, 61, { handSummaryMs: 4000 });
      // Let p0 play too, so the hand ends and the hold begins.
      const p0 = new LocalClient({
        playerId: 'p0',
        bot: tacticianBot,
        send: (msg) => original.server.handle(msg),
        rng: mulberry32(61),
        def: whist,
      });
      original.server.connect('p0', (m) => p0.receive(m));
      p0.rejoin();
      expect(original.server.isHoldingHandSummary()).toBe(true);
      const snap = roundTrip(original.server.snapshot());
      expect(snap.pendingAdvance).not.toBeNull();
      expect(snap.hand?.phase.kind).toBe('scoring');

      const restored = InProcessServer.restore({ def: whist, rng: mulberry32(0), handSummaryMs: 4000 }, snap);
      expect(restored.isHoldingHandSummary()).toBe(true);
      const pushes: StateMsg[] = [];
      restored.connect('p0', (m) => {
        if (m.kind === 'state') pushes.push(m);
      });
      // Record the original's p0 too (replacing its bot sink, so p0 stalls
      // there after the deal and the two rooms stay comparable). Both timers
      // are due at the same fake instant.
      const origPushes: StateMsg[] = [];
      original.server.connect('p0', (m) => {
        if (m.kind === 'state') origPushes.push(m);
      });
      vi.advanceTimersByTime(4000);
      expect(restored.isHoldingHandSummary()).toBe(false);
      expect(pushes).toHaveLength(1);
      expect(pushes[0]!.view?.handNumber).toBe(2);
      expect(pushes[0]!.stateVersion).toBe(snap.stateVersion + 1);
      // The first push after the original's timer is ITS deal — the same hand.
      expect(origPushes[0]?.view).toEqual(pushes[0]!.view);
      expect(origPushes[0]?.match).toEqual(pushes[0]!.match);
      restored.dispose();
      original.server.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('dispose() keeps the deferred deal, so a snapshot taken afterwards still restores it', () => {
    vi.useFakeTimers();
    try {
      const original = stalledTable(whist, 63, { handSummaryMs: 4000 });
      const p0 = new LocalClient({
        playerId: 'p0',
        bot: tacticianBot,
        send: (msg) => original.server.handle(msg),
        rng: mulberry32(63),
        def: whist,
      });
      original.server.connect('p0', (m) => p0.receive(m));
      p0.rejoin();
      expect(original.server.isHoldingHandSummary()).toBe(true);
      // Host teardown order: dispose, then persist.
      original.server.dispose();
      const snap = roundTrip(original.server.snapshot());
      expect(snap.pendingAdvance).not.toBeNull();
      const restored = InProcessServer.restore({ def: whist, rng: mulberry32(0), handSummaryMs: 4000 }, snap);
      const pushes: StateMsg[] = [];
      restored.connect('p0', (m) => {
        if (m.kind === 'state') pushes.push(m);
      });
      vi.advanceTimersByTime(4000);
      expect(pushes[0]?.view?.handNumber).toBe(2);
      restored.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a snapshot whose mid-match scoring hand has no deferred deal (a room that could never advance)', () => {
    const { server } = stalledTable(whist, 65, { handSummaryMs: 4000 });
    const p0 = new LocalClient({
      playerId: 'p0',
      bot: tacticianBot,
      send: (msg) => server.handle(msg),
      rng: mulberry32(65),
      def: whist,
    });
    server.connect('p0', (m) => p0.receive(m));
    p0.rejoin();
    const snap = server.snapshot();
    expect(snap.hand?.phase.kind).toBe('scoring');
    const wedged: ServerSnapshot = { ...snap, pendingAdvance: null };
    expect(() => InProcessServer.restore({ def: whist, rng: mulberry32(0) }, wedged)).toThrow(/pending deal/);
    server.dispose();
  });

  it('falls back to the given PRNG when the snapshot has no state word', () => {
    // A PRNG that can't be captured (no `state()`): `rng` is null in the snapshot.
    const opaque: PRNG = { next: () => 0.5, nextInt: (n) => Math.floor(0.5 * n) };
    const server = new InProcessServer({ def: whist, rng: opaque });
    expect(server.snapshot().rng).toBeNull();
    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(7) }, server.snapshot());
    expect(restored.getMatch()).toEqual(server.getMatch());
  });

  it('rejects a snapshot for a different game or version', () => {
    const { server } = stalledTable(whist, 71);
    const snap = server.snapshot();
    expect(() => InProcessServer.restore({ def: hearts, rng: mulberry32(0) }, snap)).toThrow(/whist/);
    const bad = { ...snap, version: 2 } as unknown as ServerSnapshot;
    expect(() => InProcessServer.restore({ def: whist, rng: mulberry32(0) }, bad)).toThrow(/version/);
  });
});

describe('InProcessServer: onCommit', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires on join, move, leave and the deferred deal — never on ping', () => {
    let commits = 0;
    const { server } = stalledTable(whist, 81, { handSummaryMs: 1000, onCommit: () => commits++ });
    const afterJoins = commits;
    // 4 joins + every bot move so far.
    expect(afterJoins).toBeGreaterThanOrEqual(4);
    server.handle({ kind: 'ping', playerId: 'p0', timestamp: 1 });
    expect(commits).toBe(afterJoins);
    server.handle(p0Move(server));
    expect(commits).toBeGreaterThan(afterJoins);
    const afterMove = commits;
    server.handle({ kind: 'leave', playerId: 'p0' });
    expect(commits).toBe(afterMove + 1);
    server.dispose();
  });

  it('the deferred deal commits once when its timer fires', () => {
    let commits = 0;
    const server = new InProcessServer({
      def: whist,
      rng: mulberry32(91),
      targetScore: 200,
      handSummaryMs: 1000,
      onCommit: () => commits++,
    });
    const clients = playerIds.map((playerId, i) =>
      new LocalClient({
        playerId,
        bot: tacticianBot,
        send: (msg) => server.handle(msg),
        rng: mulberry32(91 + i),
        def: whist,
      }),
    );
    playerIds.forEach((playerId, i) => server.connect(playerId, (m) => clients[i]!.receive(m)));
    for (const c of clients) c.join();
    expect(server.isHoldingHandSummary()).toBe(true);
    const atHold = commits;
    vi.advanceTimersByTime(999);
    expect(commits).toBe(atHold);
    vi.advanceTimersByTime(1);
    // The deal commit, then the bots' hand-2 moves.
    expect(commits).toBeGreaterThan(atHold);
    server.dispose();
  });
});

describe('fillSeatsWithBots: ids', () => {
  it('seats the ids the host minted, so a record written on the bots\' own joins carries them', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(103) });
    const ids = mintBotIds(3, 9);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^bot-\d-[0-9a-z]{6}$/);
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 9, ids });
    expect(fill.botIds).toEqual(ids);
    expect(server.snapshot().seatBindings.map(([, pid]) => pid)).toEqual(ids);
    fill.stop();
  });
});

describe('fillSeatsWithBots: resume', () => {
  it('re-seats the persisted bot ids via rejoin and the match plays on', async () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(101), targetScore: 3 });
    // A human takes seat 0 and three bots fill the rest; snapshot right away.
    const inbox: ServerMessage[] = [];
    server.connect('human', (m) => inbox.push(m));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'human' });
    const fill = fillSeatsWithBots(server, { def: whist, count: 3, seed: 5 });
    const snap = roundTrip(server.snapshot());
    fill.stop();
    server.dispose();

    const restored = InProcessServer.restore({ def: whist, rng: mulberry32(0), targetScore: 3 }, snap);
    const welcomes: WelcomeMsg[] = [];
    const resumed = fillSeatsWithBots(restored, {
      def: whist,
      count: 0,
      seed: 6,
      resume: fill.botIds,
    });
    expect(resumed.botIds).toEqual(fill.botIds);
    expect(restored.seatedCount()).toBe(4);
    // The human comes back too (as a bot here, so the match can finish).
    const human = new LocalClient({
      playerId: 'human',
      bot: tacticianBot,
      send: (msg) => restored.handle(msg),
      rng: mulberry32(1),
      def: whist,
    });
    restored.connect('human', (m) => {
      if (m.kind === 'welcome') welcomes.push(m);
      human.receive(m);
    });
    human.rejoin();
    expect(welcomes[0]?.resumed).toBe(true);
    const deadline = Date.now() + 20_000;
    while (!restored.isOver() && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(restored.isOver()).toBe(true);
    resumed.stop();
    restored.dispose();
  });
});
