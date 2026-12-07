// Hand-summary pause: with `handSummaryMs > 0` a hand-ending move broadcasts the
// `scoring` state and holds it before the next deal is dealt and pushed.
//
// Contract:
//   - The scoring push carries the PRE-hand match (the engine's local shape),
//     bumps stateVersion by one, and leaves the server "holding".
//   - Nothing is dealt until the timer fires; then one more push (+1) carries
//     the finalized match and the fresh hand. Total bump across the transition
//     is +2, exactly as the synchronous path.
//   - Moves during the pause are rejected (wrong phase), rejoin sees the
//     scoring view, a concluded match never pauses, dispose() cancels the
//     pending deal, and the default (no option) stays synchronous.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../../src/server/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { cutthroatWhist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { WIRE_VERSION } from '../../src/wire/index.js';
import type { ClientMessage, PlayerId, ServerMessage } from '../../src/wire/types.js';

const playerIds: readonly PlayerId[] = ['p0', 'p1', 'p2', 'p3'];

type StateMsg = Extract<ServerMessage, { kind: 'state' }>;

/**
 * Four synchronous Tactician clients on one server. Every server push to p0 is
 * recorded. With a pause configured, joining plays exactly one hand: the bots
 * never act on a `scoring` view, so the table sits until the timer deals on.
 */
function table(opts: { handSummaryMs?: number; targetScore?: number; seed?: number } = {}) {
  const seed = opts.seed ?? 5;
  const server = new InProcessServer({
    def: cutthroatWhist,
    rng: mulberry32(seed),
    targetScore: opts.targetScore ?? 30,
    ...(opts.handSummaryMs !== undefined ? { handSummaryMs: opts.handSummaryMs } : {}),
  });
  const inbox: ServerMessage[] = [];
  const clients = playerIds.map((playerId, i) =>
    new LocalClient({
      playerId,
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(seed + i * 17),
      def: cutthroatWhist,
    }),
  );
  playerIds.forEach((playerId, i) => {
    server.connect(playerId, (msg: ServerMessage) => {
      if (i === 0) inbox.push(msg);
      clients[i]!.receive(msg);
    });
  });
  for (const c of clients) c.join();
  const states = (): StateMsg[] => inbox.filter((m): m is StateMsg => m.kind === 'state');
  const last = (): StateMsg => states().at(-1)!;
  return { server, inbox, states, last };
}

describe('InProcessServer: hand-summary pause', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('broadcasts the scoring state and holds; the deal follows one push later', () => {
    const { server, states, last } = table({ handSummaryMs: 4000 });

    // The bots played the whole first hand synchronously and then stopped.
    expect(server.isHoldingHandSummary()).toBe(true);
    const scoring = last();
    expect(scoring.view?.phase.kind).toBe('scoring');
    // Pre-hand match rides alongside the scored hand — the engine's local shape.
    expect(scoring.match.handNumber).toBe(0);
    expect(scoring.match.cumulativeScores).toEqual([0, 0, 0, 0]);
    expect(server.getMatch().handNumber).toBe(0);
    // Exactly one version step from the last playing push to the scoring push.
    const before = states().at(-2)!;
    expect(scoring.stateVersion).toBe(before.stateVersion + 1);
    const pushesAtHold = states().length;

    // Nothing happens until the timer fires.
    vi.advanceTimersByTime(3999);
    expect(states().length).toBe(pushesAtHold);
    expect(server.isHoldingHandSummary()).toBe(true);

    vi.advanceTimersByTime(1);
    // The deal push: finalized match, hand 2, no tricks yet.
    const dealt = states()[pushesAtHold]!;
    expect(dealt.stateVersion).toBe(scoring.stateVersion + 1);
    expect(dealt.view?.handNumber).toBe(2);
    expect(dealt.view?.completedTricks).toHaveLength(0);
    expect(dealt.match.handNumber).toBe(1);
    // Whist scores a point a trick, so the totals sum to the tricks just played.
    const tricksPlayed = scoring.view?.completedTricks.length ?? 0;
    expect(tricksPlayed).toBeGreaterThan(0);
    expect(dealt.match.cumulativeScores.reduce((a, b) => a + b, 0)).toBe(tricksPlayed);
    // The bots then played hand 2 synchronously, straight into the next hold.
    expect(server.isHoldingHandSummary()).toBe(true);
    expect(last().view?.phase.kind).toBe('scoring');
    expect(last().match.handNumber).toBe(1);
  });

  it('rejects a move sent during the pause as the wrong phase', () => {
    const { server, inbox, last } = table({ handSummaryMs: 4000 });
    const scoring = last();
    const errorsBefore = inbox.filter((m) => m.kind === 'error').length;
    server.handle({
      kind: 'move',
      playerId: 'p0',
      seq: 999,
      basedOnStateVersion: scoring.stateVersion,
      move: { kind: 'play', seat: 0, card: { id: 'spades-14', suit: 'spades', rank: 14 } },
    });
    const errors = inbox.filter((m): m is Extract<ServerMessage, { kind: 'error' }> => m.kind === 'error');
    expect(errors).toHaveLength(errorsBefore + 1);
    expect(errors.at(-1)!.code).toBe('not-your-turn');
    // The pause is unaffected: still holding, still the same version.
    expect(server.isHoldingHandSummary()).toBe(true);
    expect(last().stateVersion).toBe(scoring.stateVersion);
  });

  it('a rejoin during the pause receives the scoring view and the pre-hand match', () => {
    const { server, inbox, last } = table({ handSummaryMs: 4000 });
    const scoring = last();
    server.disconnect('p0');
    const resumed: ServerMessage[] = [];
    server.connect('p0', (m) => resumed.push(m));
    server.handle({ kind: 'rejoin', wireVersion: WIRE_VERSION, playerId: 'p0', lastStateVersion: 0 });
    const welcome = resumed.find((m) => m.kind === 'welcome');
    expect(welcome?.kind).toBe('welcome');
    if (welcome?.kind === 'welcome') {
      expect(welcome.resumed).toBe(true);
      expect(welcome.stateVersion).toBe(scoring.stateVersion);
      expect(welcome.view?.phase.kind).toBe('scoring');
      expect(welcome.match.handNumber).toBe(0);
    }
    expect(inbox.length).toBeGreaterThan(0);
  });

  it('a concluded match never pauses: final state + matchOver, no deal', () => {
    // 1 point per trick, target 1: the first hand decides the match.
    const { server, inbox, last } = table({ handSummaryMs: 4000, targetScore: 1 });
    expect(server.isOver()).toBe(true);
    expect(server.isHoldingHandSummary()).toBe(false);
    expect(inbox.some((m) => m.kind === 'matchOver')).toBe(true);
    // The terminal push carries the FINALIZED match (winners set).
    expect(last().view?.phase.kind).toBe('scoring');
    expect(last().match.winners).not.toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(server.getMatch().winners).not.toBeNull();
  });

  it('dispose() cancels the timer but keeps the deferred deal for snapshot()', () => {
    const { server, states } = table({ handSummaryMs: 4000 });
    expect(server.isHoldingHandSummary()).toBe(true);
    const pushes = states().length;
    server.dispose();
    // Still "holding": the deal is deferred, not dropped (snapshot.test.ts
    // covers restoring it). Only the timer is gone, so nothing fires.
    expect(server.isHoldingHandSummary()).toBe(true);
    expect(server.snapshot().pendingAdvance).not.toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(states().length).toBe(pushes);
    expect(server.getMatch().handNumber).toBe(0);
  });

  it('without the option the transition stays synchronous (+2, no scoring push mid-match)', () => {
    // Target 10 with 7 tricks a hand guarantees at least one mid-match boundary.
    const { server, states } = table({ targetScore: 10 });
    expect(server.isOver()).toBe(true);
    expect(server.isHoldingHandSummary()).toBe(false);
    // Every scoring view seen by p0 is the terminal one — mid-match hands
    // collapse scoring → deal into one push.
    const scoringPushes = states().filter((s) => s.view?.phase.kind === 'scoring');
    expect(scoringPushes).toHaveLength(1);
    expect(scoringPushes[0]!.match.winners).not.toBeNull();
    // Across a hand boundary the version jumps by 2 in one push.
    const versions = states().map((s) => s.stateVersion);
    const jumps = versions.filter((v, i) => i > 0 && v - versions[i - 1]! === 2);
    expect(jumps.length).toBeGreaterThan(0);
  });
});

describe('InProcessServer: hand-summary pause with server-side bot fill', () => {
  it('a lone human + 3 bots plays to completion through the pauses (real timers)', async () => {
    const server = new InProcessServer({
      def: cutthroatWhist,
      rng: mulberry32(11),
      targetScore: 3,
      handSummaryMs: 5,
    });
    const human = new LocalClient({
      playerId: 'human-1',
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(5),
      def: cutthroatWhist,
    });
    server.connect('human-1', (msg: ServerMessage) => human.receive(msg));
    human.join();
    const fill = fillSeatsWithBots(server, { def: cutthroatWhist, count: 3, seed: 42 });
    const deadline = Date.now() + 20_000;
    while (!server.isOver() && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(server.isOver()).toBe(true);
    expect(human.isDone()).toBe(true);
    expect(server.isHoldingHandSummary()).toBe(false);
    fill.stop();
    server.dispose();
  });
});
