import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { makeStrategistBot, tacticianBot, randomBot } from '../src/bots/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import type { BotStrategy } from '../src/bots/index.js';
import type {
  GameDef,
  HandState,
  Move,
  SeatIndex,
} from '../src/core/types.js';

function nextMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  seed: number,
): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + seat) };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : 0 };
    }
    case 'passing': {
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      const seat = next as SeatIndex;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + 100 + seat) };
      const cards = bot.choosePass
        ? bot.choosePass(ctx)
        : (state.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + 1000 + seat) };
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      throw new Error('cannot move in scoring');
  }
}

function playHand(def: GameDef, bots: readonly BotStrategy[], seed: number): HandState {
  const rng = mulberry32(seed);
  let state = dealHand(def, makeMatch(def), rng);
  let safety = 1500;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, bots, state, seed));
  }
  if (safety <= 0) throw new Error(`playHand: ${def.id} did not terminate`);
  return state;
}

function playMatch(def: GameDef, bots: readonly BotStrategy[], seed: number): SeatIndex[] {
  let match = makeMatch(def);
  let handCount = 0;
  while (match.winners === null && handCount < 200) {
    const state = playHand(def, bots, seed + handCount * 7);
    match = finalizeHand(def, state, match);
    handCount++;
  }
  return match.winners ? [...match.winners] : [];
}

describe('Strategist: tiny iteration budget completes hands cleanly', () => {
  // 16 iterations isn't enough to play *well*, but it should never crash.
  // Validates the IS-MCTS loop, tree reuse, and reward normalization across
  // all five game shapes.
  const tiny = makeStrategistBot({ iterations: 16 });

  for (const def of [sloppySeconds, whist, ohHell, hearts, wizard]) {
    it(`${def.id}: 4×Strategist completes a hand`, () => {
      const state = playHand(def, [tiny, tiny, tiny, tiny], 41);
      expect(state.phase.kind).toBe('scoring');
      const totalCards = state.wonCards.reduce((s, h) => s + h.length, 0);
      expect(totalCards).toBe(def.handSize * 4);
    }, 60_000);
  }
});

describe('Strategist: tree reuse correctness', () => {
  it('populates reasoning with visits on a multi-legal turn', () => {
    const bot = makeStrategistBot({ iterations: 32 });
    const def = whist;
    const rng = mulberry32(101);
    const state = dealHand(def, makeMatch(def), rng);
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    // Whist hand 1: 13 cards in hand. Player must have multiple legal leads.
    bot.chooseCard({ state, def, seat, rng: mulberry32(7) });
    const r = bot.lastReasoning.get(seat)!;
    expect(r).toBeDefined();
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(r.candidates.every((c) => c.visits > 0)).toBe(true);
    // Visits across the top candidates should sum to ≤ iterations (each
    // iteration visits exactly one root child).
    const totalVisits = r.candidates.reduce((s, c) => s + c.visits, 0);
    expect(totalVisits).toBeLessThanOrEqual(32);
  }, 15_000);

  it('cache survives a follow-on play in the same hand', () => {
    // After two seat-0 plays in the same hand, the tree from the second
    // call should have inherited visits from the first call's deliberation
    // (downstream into the relevant subtree). We can't observe inheritance
    // directly without exposing internals; instead we verify the second
    // call's reasoning still references the same hand and produces results.
    const bot = makeStrategistBot({ iterations: 24 });
    const def = whist;
    const rng = mulberry32(202);
    let state = dealHand(def, makeMatch(def), rng);
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat0 = 0 as SeatIndex;
    // Drive turns until seat 0 is up, twice, then check.
    let firstSeat0Plays = 0;
    let safety = 100;
    while (firstSeat0Plays < 2 && state.phase.kind !== 'scoring' && safety-- > 0) {
      const m =
        state.phase.kind === 'playing' && state.phase.currentPlayer === seat0
          ? {
              kind: 'play' as const,
              seat: seat0,
              card: bot.chooseCard({ state, def, seat: seat0, rng: mulberry32(firstSeat0Plays + 1) }),
            }
          : nextMove(def, [bot, tacticianBot, tacticianBot, tacticianBot], state, 202);
      if (m.kind === 'play' && m.seat === seat0) firstSeat0Plays++;
      state = applyMove(def, state, m);
    }
    expect(firstSeat0Plays).toBe(2);
    const r = bot.lastReasoning.get(seat0)!;
    expect(r.handNumber).toBe(1);
  }, 30_000);

  it('cache is invalidated when handNumber changes', () => {
    const bot = makeStrategistBot({ iterations: 16 });
    const def = whist;

    // Hand 1: play one card via bot.
    const rng1 = mulberry32(7);
    const state1 = dealHand(def, makeMatch(def), rng1);
    if (state1.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state1.phase.currentPlayer;
    bot.chooseCard({ state: state1, def, seat, rng: mulberry32(1) });
    const r1 = bot.lastReasoning.get(seat)!;
    expect(r1.handNumber).toBe(1);

    // Hand 2: dealHand uses the next handNumber. Play one card.
    const match2 = { ...makeMatch(def), handNumber: 1 };
    const rng2 = mulberry32(11);
    const state2 = dealHand(def, match2, rng2);
    if (state2.phase.kind !== 'playing') throw new Error('expected playing');
    bot.chooseCard({ state: state2, def, seat: state2.phase.currentPlayer, rng: mulberry32(2) });
    const r2 = bot.lastReasoning.get(state2.phase.currentPlayer)!;
    expect(r2.handNumber).toBe(2);
    // Different handNumber → fresh reasoning (not stale from hand 1).
  }, 30_000);
});

describe('Strategist: reward inversion is correct', () => {
  // Hearts (lowScoreWins) — Strategist should at least not lose to Random
  // *catastrophically*. With small iterations (32) we can't expect strong
  // play, but the inversion bug would show up as Strategist taking lots
  // of points and losing every match.
  it('Hearts: small-budget Strategist beats Random head-to-head', () => {
    const bot = makeStrategistBot({ iterations: 32 });
    const matches = 5;
    let credit = 0;
    for (let i = 0; i < matches; i++) {
      const winners = playMatch(
        hearts,
        [bot, randomBot, randomBot, randomBot],
        211 + i * 1009,
      );
      if (winners.includes(0 as SeatIndex)) credit += 1 / winners.length;
    }
    const share = credit / matches;
    console.log(`  Hearts: small-budget Strategist win share vs Random = ${(share * 100).toFixed(1)}%`);
    // Random takes hearts indiscriminately; Strategist should at minimum
    // approximate Tactician-strength avoidance, well above 25% baseline.
    expect(share).toBeGreaterThan(0.4);
  }, 60_000);
});

describe('Strategist (default budget): beats Tactician in Whist', () => {
  // Whist is fastest. 3 matches with default-budget Strategist; threshold
  // generous because N is small.
  it('Whist: Strategist > Tactician (small N, generous threshold)', () => {
    const bot = makeStrategistBot({ iterations: 80 });
    const matches = 3;
    let credit = 0;
    for (let i = 0; i < matches; i++) {
      const winners = playMatch(
        whist,
        [bot, tacticianBot, tacticianBot, tacticianBot],
        331 + i * 1009,
      );
      if (winners.includes(0 as SeatIndex)) credit += 1 / winners.length;
    }
    const share = credit / matches;
    console.log(`  Whist: Strategist (80 iter) win share vs Tactician = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(0.2);
  }, 120_000);
});

