// The Strategist (IS-MCTS): completes every game, reasoning peek, cache
// invalidation, reward inversion, timeBudgetMs early exit, Whist strength.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { makeStrategistBot, tacticianBot, randomBot } from '../src/bots/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  cutthroatWhist,
  wizard,
} from '../src/games/index.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { budget, nextMove, playHand, playMatch } from './fixtures.js';

describe('Strategist: tiny iteration budget completes hands cleanly', () => {
  // 16 iterations isn't enough to play *well*, but it should never crash.
  // Validates the IS-MCTS loop, tree reuse, and reward normalization across
  // all five game shapes.
  const tiny = makeStrategistBot({ iterations: 16 });

  for (const def of [sloppySeconds, cutthroatWhist, ohHell, hearts, wizard]) {
    it(`${def.id}: 4×Strategist completes a hand`, () => {
      const state = playHand(def, [tiny, tiny, tiny, tiny], 41);
      expect(state.phase.kind).toBe('scoring');
      const totalCards = state.wonCards.reduce((s, h) => s + h.length, 0);
      expect(totalCards).toBe(def.handSize(1) * 4);
    }, budget(60_000));
  }
});

describe('Strategist: timeBudgetMs early-exits long iteration runs', () => {
  // The intent of timeBudgetMs is for tight-CPU environments (e.g. CF
  // Workers ~10ms / WS event). These tests assert WORK DONE, not wall-clock:
  // the Strategist's only clock is `Date.now()`, so it is replaced by a fake
  // that advances exactly 1 ms per read. The loop samples the clock once at
  // the start and once per iteration (budgets ≤ 50 ms check every iteration),
  // so a 50 ms budget must stop the search after exactly 50 completed
  // iterations — independent of how fast the machine is. Completed iterations
  // are observable as the root children's visit total in `lastReasoning`.
  //
  // The position is a Whist follower's turn with 2..5 legal cards, so every
  // root child fits in the reasoning's top-5 candidates and their visit sum
  // IS the iteration count. It is found deterministically from fixed seeds.
  function followerPosition(): { hand: HandState; seat: SeatIndex; legal: number } {
    const def = cutthroatWhist;
    let hand = dealHand(def, makeMatch(def), mulberry32(7));
    for (let safety = 0; safety < 52; safety++) {
      if (hand.phase.kind !== 'playing') break;
      const seat = hand.phase.currentPlayer;
      const legal = def.legalMoves(hand, seat).length;
      if (hand.phase.trick.plays.length > 0 && legal >= 2 && legal <= 5) return { hand, seat, legal };
      hand = applyMove(def, hand, nextMove(def, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], hand, 7));
    }
    throw new Error('no 2..5-legal follower position on this seed');
  }

  function visitTotal(bot: ReturnType<typeof makeStrategistBot>, seat: SeatIndex, legal: number): number {
    const r = bot.lastReasoning.get(seat)!;
    expect(r).toBeDefined();
    // Every legal card was expanded, so the top-5 list holds all root children.
    expect(r.candidates).toHaveLength(legal);
    return r.candidates.reduce((sum, c) => sum + c.visits, 0);
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('respects timeBudgetMs even when iterations is unbounded-large', () => {
    const def = cutthroatWhist;
    const { hand, seat, legal } = followerPosition();

    let fakeNow = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow++);

    const bot = makeStrategistBot({ iterations: 100_000, timeBudgetMs: 50 });
    const card = bot.chooseCard({ state: hand, def, seat, rng: mulberry32(11) });

    // Card must be one of the legal moves for that seat.
    const legalIds = new Set(def.legalMoves(hand, seat).map((c) => c.id));
    expect(legalIds.has(card.id)).toBe(true);

    // The budget, not the 100k iteration cap, ended the search: exactly one
    // iteration per elapsed fake millisecond.
    expect(visitTotal(bot, seat, legal)).toBe(50);
  });

  it('still completes when timeBudgetMs is generous and iterations is small', () => {
    // Sanity: a generous time budget with a small iteration count
    // should hit the iteration cap, not the time cap.
    const def = cutthroatWhist;
    const { hand, seat, legal } = followerPosition();
    let fakeNow = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => fakeNow++);
    const bot = makeStrategistBot({ iterations: 8, timeBudgetMs: 60_000 });
    const card = bot.chooseCard({ state: hand, def, seat, rng: mulberry32(3) });
    expect(new Set(def.legalMoves(hand, seat).map((c) => c.id)).has(card.id)).toBe(true);
    expect(visitTotal(bot, seat, legal)).toBe(8);
  });
});

describe('Strategist: tree reuse correctness', () => {
  it('populates reasoning with visits on a multi-legal turn', () => {
    const bot = makeStrategistBot({ iterations: 32 });
    const def = cutthroatWhist;
    const rng = mulberry32(101);
    const state = dealHand(def, makeMatch(def), rng);
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    bot.chooseCard({ state, def, seat, rng: mulberry32(7) });
    const r = bot.lastReasoning.get(seat)!;
    expect(r).toBeDefined();
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(r.candidates.every((c) => c.visits > 0)).toBe(true);
    const totalVisits = r.candidates.reduce((s, c) => s + c.visits, 0);
    expect(totalVisits).toBeLessThanOrEqual(32);
  }, budget(15_000));

  it('cache survives a follow-on play in the same hand', () => {
    const bot = makeStrategistBot({ iterations: 24 });
    const def = cutthroatWhist;
    const rng = mulberry32(202);
    let state = dealHand(def, makeMatch(def), rng);
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat0 = 0 as SeatIndex;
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
  }, budget(30_000));

  it('cache is invalidated when handNumber changes', () => {
    const bot = makeStrategistBot({ iterations: 16 });
    const def = cutthroatWhist;

    const state1 = dealHand(def, makeMatch(def), mulberry32(7));
    if (state1.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state1.phase.currentPlayer;
    bot.chooseCard({ state: state1, def, seat, rng: mulberry32(1) });
    expect(bot.lastReasoning.get(seat)!.handNumber).toBe(1);

    const match2 = { ...makeMatch(def), handNumber: 1 };
    const state2 = dealHand(def, match2, mulberry32(11));
    if (state2.phase.kind !== 'playing') throw new Error('expected playing');
    bot.chooseCard({ state: state2, def, seat: state2.phase.currentPlayer, rng: mulberry32(2) });
    expect(bot.lastReasoning.get(state2.phase.currentPlayer)!.handNumber).toBe(2);
  }, budget(30_000));
});

describe('Strategist: reward inversion is correct', () => {
  // Hearts (lowScoreWins). The inversion bug would show up as Strategist
  // taking lots of points and losing every match.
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
    expect(share).toBeGreaterThan(0.4);
  }, budget(60_000));
});

describe('Strategist (default budget): beats Tactician in Whist', () => {
  it('Whist: Strategist > Tactician (above the 0.25 four-bot baseline)', () => {
    const bot = makeStrategistBot({ iterations: 80 });
    // 30 matches (was 8). Since matches are real (2026-12-04, src/sim/runner.ts:
    // the dealer rotates) the Strategist takes 0.40-0.53 over bases 331 / 337 /
    // 347 / 353 / 359; 8 matches spread 0.25-0.50, too few to tell "beats"
    // from "ties". The old "~100%" came from every hand being hand 1, seat 0
    // always beside the same dealer.
    const matches = 30;
    let credit = 0;
    for (let i = 0; i < matches; i++) {
      const winners = playMatch(
        cutthroatWhist,
        [bot, tacticianBot, tacticianBot, tacticianBot],
        331 + i * 1009,
      );
      if (winners.includes(0 as SeatIndex)) credit += 1 / winners.length;
    }
    const share = credit / matches;
    console.log(`  Whist: Strategist (80 iter) win share vs Tactician = ${(share * 100).toFixed(1)}%`);
    // Threshold sits above the 0.25 fair-share baseline and under every
    // observed value, so the assertion distinguishes "beats" from "ties".
    expect(share).toBeGreaterThan(0.35);
  }, budget(120_000));
});
