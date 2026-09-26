// Reconnect / rejoin tests.
//
// Surface area:
//   - `disconnect(playerId)` removes the sink but keeps the seat binding.
//   - A `rejoin` against a still-bound seat returns a fresh `welcome` with
//     `resumed: true` and the current projected state.
//   - A `rejoin` for an unknown / never-joined playerId returns
//     `rejoin-failed`.
//   - A `rejoin` with mismatched wireVersion returns `wire-version-mismatch`.
//   - Rejoin works mid-playing, during passing (Hearts), and after the match
//     has concluded (replays `matchOver`).

import { describe, expect, it } from 'vitest';
import { InProcessServer } from '../../src/server/InProcessServer.js';
import { hearts, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import type { ServerMessage } from '../../src/wire/types.js';

const playerIds = ['p0', 'p1', 'p2', 'p3'] as const;

function setup(def = whist, seed = 1) {
  const server = new InProcessServer({ def, rng: mulberry32(seed), targetScore: 10 });
  const received = new Map<string, ServerMessage[]>();
  for (const playerId of playerIds) {
    received.set(playerId, []);
    server.connect(playerId, (msg) => received.get(playerId)!.push(msg));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId });
  }
  return { server, received };
}

describe('rejoin: seat survives disconnect', () => {
  it('disconnect(playerId) does not free the seat', () => {
    const { server } = setup();
    expect(server.isReady()).toBe(true);
    server.disconnect('p1');
    // Seat 1 is still bound to p1 — a new player joining can't take it.
    // We assert this via rejoin succeeding rather than a fresh join.
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p1',
      lastStateVersion: 0,
    });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome).toBeDefined();
    if (welcome?.kind === 'welcome') {
      expect(welcome.seat).toBe(1);
      expect(welcome.resumed).toBe(true);
    }
  });

  it('rejoin delivers the current state, not a stale snapshot', () => {
    const { server, received } = setup();
    // Drive the match forward by replaying p0's deliveries: each state push
    // gives the active seat enough info to act. We don't have a bot here;
    // we just inspect that the server's stateVersion advanced past 1 and
    // that rejoin reports that newer version.
    server.disconnect('p2');
    // The seat on lead in Whist is left-of-dealer (seat 1), not seat 0. Read the
    // actual current player off a state push and play that seat's card.
    const p0View = received.get('p0')!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .at(-1);
    if (!p0View) throw new Error('no state push for p0');
    if (p0View.view?.kind !== 'seated') throw new Error('expected seated');
    if (p0View.view.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = p0View.view.phase.currentPlayer;
    const leaderId = `p${leader}`;
    const leaderView = received.get(leaderId)!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .at(-1);
    if (leaderView?.view?.kind !== 'seated') throw new Error('expected leader seated view');
    const card = leaderView.view.hand[0]!;
    server.handle({
      kind: 'move',
      playerId: leaderId,
      seq: 0,
      basedOnStateVersion: leaderView.stateVersion,
      move: { kind: 'play', seat: leader, card },
    });
    const inbox: ServerMessage[] = [];
    server.connect('p2', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p2',
      lastStateVersion: 0,
    });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.resumed).toBe(true);
    if (welcome?.kind === 'welcome') {
      expect(welcome.stateVersion).toBeGreaterThan(1);
      expect(welcome.view?.kind).toBe('seated');
    }
  });

  it('rejoin during passing phase reveals own selection in the welcome', () => {
    const { server, received } = setup(hearts);
    // First DEALT `state` push for p1: its welcome arrives before the deal
    // (only 3 seats taken), the later seats' joins push presence-only states
    // with no view, and broadcastState fires with the view after the 4th join.
    const initialState = received.get('p1')!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .find((m) => m.view !== null);
    if (!initialState || !initialState.view || initialState.view.kind !== 'seated') {
      throw new Error('expected seated initial state');
    }
    if (initialState.view.phase.kind !== 'passing') throw new Error('expected passing');
    const cards = initialState.view.hand.slice(0, 3);
    server.handle({
      kind: 'move',
      playerId: 'p1',
      seq: 0,
      basedOnStateVersion: initialState.stateVersion,
      move: { kind: 'passSelect', seat: 1, cards },
    });

    server.disconnect('p1');
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p1',
      lastStateVersion: 0,
    });
    const reW = inbox.find((m) => m.kind === 'welcome');
    if (reW?.kind !== 'welcome' || !reW.view || reW.view.kind !== 'seated') throw new Error('expected seated re-welcome');
    if (reW.view.phase.kind !== 'passing') throw new Error('expected passing on rejoin');
    expect(reW.view.phase.selections[1].state).toBe('visible');
    if (reW.view.phase.selections[1].state === 'visible') {
      expect(reW.view.phase.selections[1].cards).toEqual(cards);
    }
  });

  it('rejoin without prior join returns rejoin-failed', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(2) });
    const inbox: ServerMessage[] = [];
    server.connect('ghost', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'ghost',
      lastStateVersion: 0,
    });
    const err = inbox.find((m) => m.kind === 'error');
    expect(err?.kind === 'error' && err.code).toBe('rejoin-failed');
  });

  it('rejoin with mismatched wireVersion returns wire-version-mismatch', () => {
    const { server } = setup();
    server.disconnect('p1');
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: 999 as unknown as typeof WIRE_VERSION,
      playerId: 'p1',
      lastStateVersion: 0,
    });
    const err = inbox.find((m) => m.kind === 'error');
    expect(err?.kind === 'error' && err.code).toBe('wire-version-mismatch');
  });

  it('a fresh `join` for an already-seated playerId routes to rejoin', () => {
    const { server } = setup();
    server.disconnect('p1');
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    // Same playerId. Server should NOT try to free a 5th seat — it should
    // resume the existing one.
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p1' });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    expect(welcome?.kind === 'welcome' && welcome.seat).toBe(1);
    if (welcome?.kind === 'welcome') {
      expect(welcome.resumed).toBe(true);
    }
  });

  it('a pre-deal leave releases the seat (followed by rejoin → rejoin-failed)', () => {
    const server = new InProcessServer({ def: whist, rng: mulberry32(1), targetScore: 10 });
    server.connect('p1', () => {});
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p1' });
    server.handle({ kind: 'leave', playerId: 'p1' });
    expect(server.seatOf('p1')).toBeUndefined();
    const inbox: ServerMessage[] = [];
    server.connect('p1', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p1',
      lastStateVersion: 0,
    });
    const err = inbox.find((m) => m.kind === 'error');
    expect(err?.kind === 'error' && err.code).toBe('rejoin-failed');
  });

  it('leave clears the per-player seq cursor (a re-join with reset seq is not seq-rejected)', () => {
    const { server, received } = setup();
    // Advance p0's seq cursor. The seq is recorded before turn validation, so
    // this pins the cursor to 9 whether or not seat 0 is actually on lead.
    const p0State = received.get('p0')!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .at(-1);
    if (!p0State || p0State.view?.kind !== 'seated' || p0State.view.phase.kind !== 'playing') {
      throw new Error('expected p0 seated + playing');
    }
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 9,
      basedOnStateVersion: p0State.stateVersion,
      move: { kind: 'play', seat: 0, card: p0State.view.hand[0]! },
    });

    // p0 leaves (frees the seat), then a *fresh* client re-joins — its seq
    // resets to 0. The stale cursor (9) must not survive the leave, else the
    // seq check (which precedes the seat check) would reject this move.
    server.handle({ kind: 'leave', playerId: 'p0' });
    const inbox: ServerMessage[] = [];
    server.connect('p0', (msg) => inbox.push(msg));
    server.handle({ kind: 'join', wireVersion: WIRE_VERSION, playerId: 'p0' });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    if (welcome?.kind !== 'welcome' || welcome.view?.kind !== 'seated') {
      throw new Error('expected seated welcome on re-join');
    }

    inbox.length = 0;
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 0,
      basedOnStateVersion: welcome.stateVersion,
      move: { kind: 'play', seat: welcome.seat!, card: welcome.view.hand[0]! },
    });
    const err = inbox.find(
      (m): m is Extract<ServerMessage, { kind: 'error' }> => m.kind === 'error',
    );
    expect(err?.code).not.toBe('out-of-order-seq');
  });

  it('rejoin (after a transport drop) resets the seq cursor so a fresh client is not soft-locked', () => {
    // Regression: a browser page RELOAD keeps the same sessionStorage playerId
    // (so it rejoins the SAME seat) but its client restarts its seq counter at 0.
    // The seq cursor is preserved across `disconnect` (unlike `leave`), so before
    // the fix the reloaded client's seq-0 moves were rejected as out-of-order-seq
    // and the board looked frozen. `rejoin` must clear the cursor.
    const { server, received } = setup();
    const p0State = received.get('p0')!
      .filter((m): m is Extract<ServerMessage, { kind: 'state' }> => m.kind === 'state')
      .at(-1);
    if (!p0State || p0State.view?.kind !== 'seated' || p0State.view.phase.kind !== 'playing') {
      throw new Error('expected p0 seated + playing');
    }
    // Pin p0's cursor to 9 (recorded before turn validation, so it sticks even if
    // seat 0 is not on lead).
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 9,
      basedOnStateVersion: p0State.stateVersion,
      move: { kind: 'play', seat: 0, card: p0State.view.hand[0]! },
    });

    // Transport drop (NOT leave): the seat binding survives for rejoin.
    server.disconnect('p0');
    const inbox: ServerMessage[] = [];
    server.connect('p0', (msg) => inbox.push(msg));
    server.handle({
      kind: 'rejoin',
      wireVersion: WIRE_VERSION,
      playerId: 'p0',
      lastStateVersion: 0,
    });
    const welcome = inbox.find((m) => m.kind === 'welcome');
    if (welcome?.kind !== 'welcome' || welcome.view?.kind !== 'seated') {
      throw new Error('expected resumed seated welcome on rejoin');
    }
    expect(welcome.resumed).toBe(true);

    // A fresh-client move with seq 0 must NOT be seq-rejected (the cursor was
    // cleared by rejoin); it may still be rejected as not-your-turn.
    inbox.length = 0;
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 0,
      basedOnStateVersion: welcome.stateVersion,
      move: { kind: 'play', seat: welcome.seat!, card: welcome.view.hand[0]! },
    });
    const err = inbox.find(
      (m): m is Extract<ServerMessage, { kind: 'error' }> => m.kind === 'error',
    );
    expect(err?.code).not.toBe('out-of-order-seq');
  });
});
