// Spectator subscription tests.
//
// Contract:
//   - `spectate` admits a non-seated subscriber. It does NOT consume a seat
//     (a match with 4 seated players + N spectators is still "ready").
//   - The spectator receives `welcome` and every subsequent `state` push.
//     The view kind is 'spectator'; there is no hand and passing selections
//     are masked.
//   - Spectator playerIds must not collide with seated playerIds.
//   - Spectators cannot submit moves.

import { describe, expect, it } from 'vitest';
import { InProcessServer, LocalClient } from '../../src/server/index.js';
import { hearts, whist } from '../../src/games/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import type { ServerMessage } from '../../src/wire/types.js';

const playerIds = ['p0', 'p1', 'p2', 'p3'] as const;

describe('spectator: subscribe and observe', () => {
  it('spectate before any seated player → spectator gets welcome (no view yet)', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1) });
    const inbox: ServerMessage[] = [];
    server.connect('watcher', (msg) => inbox.push(msg));
    server.handle({
      kind: 'spectate',
      wireVersion: WIRE_VERSION,
      playerId: 'watcher',
    });
    expect(server.spectatorCount()).toBe(1);
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.seat).toBeNull();
    if (welcome?.kind === 'welcome') {
      // No hand has been dealt yet.
      expect(welcome.view).toBeNull();
      expect(welcome.resumed).toBe(false);
    }
  });

  it('spectator receives state pushes once seats fill', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(2), targetScore: 5 });
    const inbox: ServerMessage[] = [];
    server.connect('watcher', (msg) => inbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    for (const playerId of playerIds) {
      server.connect(playerId, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    // The seats filling push presence-only states (no view) first; the deal
    // is the first push with a view, and it is spectator-projected.
    const stateMsg = inbox.find((m) => m.kind === 'state' && m.view !== null);
    expect(stateMsg?.kind === 'state' && stateMsg.view?.kind).toBe('spectator');
  });

  it('spectator never sees opponent hand contents (no card IDs from any seat)', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(3), targetScore: 5 });
    server.connect('watcher', () => undefined);
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    let latestSpectatorView: unknown = null;
    server.connect('watcher', (msg) => {
      if (msg.kind === 'state' || msg.kind === 'welcome') latestSpectatorView = msg.view;
    });
    for (const playerId of playerIds) {
      server.connect(playerId, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    // After seating, a state push goes out. The spectator view must have no
    // `hand` field — it's a SpectatorView, not a PlayerView.
    expect(latestSpectatorView).not.toBeNull();
    expect((latestSpectatorView as { kind: string }).kind).toBe('spectator');
    expect('hand' in (latestSpectatorView as object)).toBe(false);
  });

  it('spectator sees masked passing selections (never visible)', () => {
    const server = new InProcessServer({ def: hearts, rng: mulberry32(4), targetScore: 50 });
    const seatedInboxes = new Map<string, ServerMessage[]>();
    for (const playerId of playerIds) {
      const inbox: ServerMessage[] = [];
      seatedInboxes.set(playerId, inbox);
      server.connect(playerId, (msg) => inbox.push(msg));
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    const watcherInbox: ServerMessage[] = [];
    server.connect('watcher', (msg) => watcherInbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });

    // Get p1's first DEALT state push (its welcome arrives pre-deal when only
    // 3 seats have joined; later joins push presence-only states with no
    // view; the initial broadcastState fires with the view after seat 4).
    const initialState = seatedInboxes.get('p1')!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .find((m) => m.view !== null);
    if (!initialState || !initialState.view || initialState.view.kind !== 'seated') {
      throw new Error('expected seated initial state');
    }
    const cards = initialState.view.hand.slice(0, 3);
    server.handle({
      kind: 'move',
      playerId: 'p1',
      seq: 0,
      basedOnStateVersion: initialState.stateVersion,
      move: { kind: 'passSelect', seat: 1, cards },
    });
    // The state push the spectator just received should NOT carry the card
    // contents of seat 1's selection.
    const lastSpectatorState = watcherInbox
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .at(-1);
    expect(lastSpectatorState).toBeDefined();
    if (!lastSpectatorState || !lastSpectatorState.view || lastSpectatorState.view.kind !== 'spectator') {
      throw new Error('expected spectator state');
    }
    if (lastSpectatorState.view.phase.kind !== 'passing') {
      throw new Error('expected passing phase');
    }
    expect(lastSpectatorState.view.phase.selections[1].state).toBe('committed');
    const serialized = JSON.stringify(lastSpectatorState.view.phase.selections[1]);
    for (const card of cards) {
      expect(serialized.includes(card.id)).toBe(false);
    }
  });

  it('spectator playerId colliding with a seated player → spectate-failed', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(5), targetScore: 5 });
    for (const playerId of playerIds) {
      server.connect(playerId, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'p1' });
    const err = inbox.find((m) => m.kind === 'error');
    expect(err?.kind === 'error' && err.code).toBe('spectate-failed');
  });

  it('join after spectate for the same playerId is rejected (symmetric to the above)', () => {
    // Reverse direction of the previous test: spectate first, then attempt
    // to join with the same playerId. handleJoin must refuse — a single
    // playerId can be seated OR a spectator, never both. Earlier wire v2
    // releases had handleSpectate's collision guard but not handleJoin's,
    // so this path would silently register the playerId as both.
    const server = new InProcessServer({ def: whist, rng: mulberry32(15), targetScore: 5 });
    const inbox: ServerMessage[] = [];
    server.connect('eve', (msg) => inbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'eve' });
    // Spectator subscribed successfully.
    expect(server.spectatorCount()).toBe(1);

    // Same playerId now sends `join`. Server must refuse.
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'eve' });

    // No seat assigned, spectator subscription unchanged.
    const seatErrors = inbox.filter((m) => m.kind === 'error');
    expect(seatErrors.length).toBeGreaterThanOrEqual(1);
    expect(server.spectatorCount()).toBe(1);
    // Whatever error code we returned, it should NOT silently succeed
    // (no second welcome with a seat).
    const welcomes = inbox.filter((m): m is Extract<ServerMessage, { kind: 'welcome' }> => m.kind === 'welcome');
    expect(welcomes).toHaveLength(1);
    expect(welcomes[0]!.seat).toBeNull(); // the spectator welcome
  });

  it('spectator submitting a move → not-your-turn', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(6), targetScore: 5 });
    for (const playerId of playerIds) {
      server.connect(playerId, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    const inbox: ServerMessage[] = [];
    server.connect('watcher', (msg) => inbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'watcher' });
    server.handle({
      kind: 'move',
      playerId: 'watcher',
      seq: 0,
      basedOnStateVersion: 1,
      move: { kind: 'play', seat: 0, card: { suit: 'clubs', rank: 2, id: 'clubs-2' } },
    });
    const err = inbox.find((m) => m.kind === 'error');
    expect(err?.kind === 'error' && err.code).toBe('not-your-turn');
  });

  it('a dropped spectator is reclaimed on disconnect (no subscription leak)', () => {
    // A transport drop calls `disconnect`, not a clean `leave`. A spectator
    // has no resumable seat, so its subscription must be freed there — else
    // `spectators` grows unbounded across spectator churn and every broadcast
    // wastes work on dead ids.
    const server = new InProcessServer({ def: whist, rng: mulberry32(21) });
    server.connect('w1', () => undefined);
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'w1' });
    expect(server.spectatorCount()).toBe(1);
    server.disconnect('w1');
    expect(server.spectatorCount()).toBe(0);

    // Churn many distinct spectators through connect → spectate → disconnect.
    for (let i = 0; i < 100; i++) {
      const id = `churn-${i}`;
      server.connect(id, () => undefined);
      server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: id });
      server.disconnect(id);
    }
    expect(server.spectatorCount()).toBe(0);
  });

  it('disconnecting a SEATED player keeps the seat bound (rejoin still resumes)', () => {
    // Guards the asymmetry introduced alongside spectator reclaim: only
    // non-seated ids are dropped on disconnect; seated players keep their
    // binding (and seq cursor) so an in-session rejoin works.
    const server = new InProcessServer({ def: whist, rng: mulberry32(22), targetScore: 5 });
    for (const playerId of playerIds) {
      server.connect(playerId, () => undefined);
      server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
    }
    server.disconnect('p1');
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'p1', lastStateVersion: 0 });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.seat).toBe(1);
  });

  it('spectator joining a concluded match also receives matchOver', () => {
    const def = whist;
    const server = new InProcessServer({ def, rng: mulberry32(13), targetScore: 5 });
    const clients = playerIds.map((playerId, i) =>
      new LocalClient({
        playerId,
        bot: tacticianBot,
        send: (msg) => server.handle(msg),
        rng: mulberry32(13 + i * 17),
        def,
      }),
    );
    playerIds.forEach((playerId, i) => {
      server.connect(playerId, (msg) => clients[i]!.receive(msg));
    });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);

    const inbox: ServerMessage[] = [];
    server.connect('latecomer', (msg) => inbox.push(msg));
    server.handle({ kind: 'spectate', wireVersion: WIRE_VERSION, playerId: 'latecomer' });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    const over = inbox.find((m) => m.kind === 'matchOver');
    expect(welcome).toBeDefined();
    expect(over).toBeDefined();
  });
});

describe('fresh join into a concluded match', () => {
  // Regression: rejoin and spectate both replayed matchOver for a concluded
  // match, but a fresh `join` (possible whenever a `leave` freed a seat after
  // the match ended) got only a welcome and then silence — no move is ever
  // accepted (`match-over`) and done-detection that keys off the matchOver
  // message (WsClient.done$, LocalClient.isDone) hung forever.
  it('replays matchOver to a fresh join into a freed seat', () => {
    const def = whist;
    const server = new InProcessServer({ def, rng: mulberry32(13), targetScore: 5 });
    const clients = playerIds.map((playerId, i) =>
      new LocalClient({
        playerId,
        bot: tacticianBot,
        send: (msg) => server.handle(msg),
        rng: mulberry32(13 + i * 17),
        def,
      }),
    );
    playerIds.forEach((playerId, i) => {
      server.connect(playerId, (msg) => clients[i]!.receive(msg));
    });
    for (const c of clients) c.join();
    expect(server.isOver()).toBe(true);

    // A player leaves post-conclusion, freeing their seat.
    server.handle({ kind: 'leave', playerId: 'p1' });

    const inbox: ServerMessage[] = [];
    server.connect('newcomer', (msg) => inbox.push(msg));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'newcomer' });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    const over = inbox.find((m) => m.kind === 'matchOver');
    expect(welcome?.kind === 'welcome' && welcome.seat).toBe(1);
    expect(over).toBeDefined();
  });
});
