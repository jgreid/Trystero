// The engine: full hand completion per game, scoring invariants, illegal-move
// rejection.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import {
  bridgeImps,
  hearts,
  ohHell,
  sloppySeconds,
  spades,
  cutthroatWhist,
  wizard,
} from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState, SeatIndex, SeatTuple } from '../src/core/types.js';
import { playHand } from './fixtures.js';

const SEATS = [0, 1, 2, 3] as const;

describe('engine: hand completion', () => {
  for (const def of [sloppySeconds, cutthroatWhist, ohHell, hearts, wizard]) {
    it(`${def.id}: completes with random bot, all cards consumed`, () => {
      const state = playHand(def, randomBot, 42);
      expect(state.phase.kind).toBe('scoring');
      for (const seat of SEATS) {
        expect(state.hands[seat]).toHaveLength(0);
      }
      const totalWonCards = state.wonCards.reduce((s, h) => s + h.length, 0);
      expect(totalWonCards).toBe(def.handSize(1) * 4);
    });

    it(`${def.id}: completes with tactician bot`, () => {
      const state = playHand(def, tacticianBot, 7);
      expect(state.phase.kind).toBe('scoring');
    });
  }
});

describe('engine: firstLeader is honored when a hand deals straight into play', () => {
  it('Hearts hold hand (no-pass) opens with the 2♣ holder, not seat 0', () => {
    // handNumber 4 → passing direction 'none' (the every-4th "hold" hand), so
    // the hand deals directly into the playing phase. The opening leader must
    // still be resolved via firstLeader (holder of 2♣), not a literal seat 0.
    const match = { ...makeMatch(hearts), handNumber: 3, dealer: 2 as SeatIndex };
    const hand = dealHand(hearts, match, mulberry32(1));
    expect(hand.phase.kind).toBe('playing');
    if (hand.phase.kind !== 'playing') return;
    const holder = SEATS.find((s) =>
      hand.hands[s].some((c) => c.suit === 'clubs' && c.rank === 2));
    expect(holder).toBeDefined();
    expect(hand.phase.currentPlayer).toBe(holder);
  });

  it('Whist deals into play with left-of-dealer leading', () => {
    const hand = dealHand(cutthroatWhist, makeMatch(cutthroatWhist), mulberry32(5));
    expect(hand.phase.kind).toBe('playing');
    if (hand.phase.kind !== 'playing') return;
    // First hand deals with seat 0 as dealer, so left-of-dealer (seat 1) leads.
    expect(hand.phase.currentPlayer).toBe(1);
  });
});

describe('engine: scoring invariants', () => {
  it('Whist hand scores sum to handSize', () => {
    const state = playHand(cutthroatWhist, randomBot, 1);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total).toBe(cutthroatWhist.handSize(1));
  });

  it('Hearts hand scores sum to 26 (or 78 on a moon)', () => {
    const state = playHand(hearts, randomBot, 9);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total === 26 || total === 78).toBe(true);
  });

  it('Oh Hell scores a point a trick, plus 10 for an exact bid', () => {
    const state = playHand(ohHell, randomBot, 5);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    state.phase.result.handScores.forEach((s, seat) => {
      const tricks = state.wonCards[seat]!.length / 4;
      expect(s).toBe(tricks + (state.bids[seat] === tricks ? 10 : 0));
    });
  });
});

describe('engine: match accumulation', () => {
  it('finalizeHand rolls hand scores into cumulative scores', () => {
    const state = playHand(cutthroatWhist, randomBot, 123);
    const match = finalizeHand(cutthroatWhist, state, makeMatch(cutthroatWhist));
    expect(match.cumulativeScores.reduce((a, b) => a + b, 0)).toBe(cutthroatWhist.handSize(1));
  });

  // Regression: the IMP-scored Bridge variant contributes one-decimal board
  // values (impScale), whose float sums can land a hair below an integer target
  // — e.g. 6.6 + 11.2 + 12.2 = 29.999999999999996 — which made matchWinners'
  // exact `score >= target` check miss a target the UI already rounds to and
  // displays as reached, so the match silently dealt on past its win condition.
  it('Bridge (IMPs): reaches the win target despite one-decimal float drift', () => {
    // Document the IEEE-754 drift the fix guards against.
    expect(6.6 + 11.2 + 12.2).toBeLessThan(30);

    // A scoring-phase HandState carrying pre-set IMP hand scores (dual-written
    // to a partnership, seats 0 & 2), the shape bridgeImpScoring produces.
    const impState = (handNumber: number, teamImps: number): HandState =>
      ({
        handNumber,
        dealer: 0,
        hands: [[], [], [], []],
        wonCards: [[], [], [], []],
        trump: { suit: null, ineligible: null },
        breakStatus: {},
        completedTricks: [],
        bids: [null, null, null, null],
        phase: {
          kind: 'scoring',
          result: {
            handScores: [teamImps, 0, teamImps, 0],
            raw: [teamImps, 0, teamImps, 0],
            floored: [false, false, false, false],
            breakdown: [{}, {}, {}, {}],
          },
        },
      }) as HandState;

    // Duplicate Bridge (IMPs) now counts boards (matchLength 'hands'); the float-drift
    // guard is in matchWinners, so drive it through the same def as a
    // race-to-a-score match.
    const { matchLength: _boards, ...raceDef } = bridgeImps;
    const def: typeof bridgeImps = raceDef;
    let match = makeMatch(def, { targetScore: 30 }); // target 30 IMPs
    match = finalizeHand(def, impState(1, 6.6), match);
    expect(match.winners).toBeNull();
    match = finalizeHand(def, impState(2, 11.2), match);
    expect(match.winners).toBeNull();
    match = finalizeHand(def, impState(3, 12.2), match);
    // Team 0 (seats 0 & 2) has reached exactly 30 — the match must be won.
    expect(match.cumulativeScores[0]).toBeCloseTo(30, 6);
    expect(match.winners).not.toBeNull();
    expect(match.winners).toEqual([0, 2]);
  });
});

describe('engine: matchWinners all-four-tie branch (C8)', () => {
  // A scoring-phase HandState carrying preset hand scores — the shape any
  // scoring pipeline produces — so finalizeHand's winner check can be driven
  // to exact cumulative totals.
  const scoredState = (handNumber: number, handScores: SeatTuple<number>): HandState =>
    ({
      handNumber,
      dealer: 0,
      hands: [[], [], [], []],
      wonCards: [[], [], [], []],
      trump: { suit: null, ineligible: null },
      breakStatus: {},
      completedTricks: [],
      bids: [null, null, null, null],
      phase: {
        kind: 'scoring',
        result: {
          handScores,
          raw: handScores,
          floored: [false, false, false, false],
          breakdown: [{}, {}, {}, {}],
        },
      },
    }) as HandState;

  it('all four seats tied exactly at the target co-win (high score wins)', () => {
    const match = finalizeHand(cutthroatWhist, scoredState(1, [10, 10, 10, 10]), makeMatch(cutthroatWhist, { targetScore: 10 }));
    expect(match.cumulativeScores).toEqual([10, 10, 10, 10]);
    expect(match.winners).toEqual([0, 1, 2, 3]);
  });

  it('all four seats tied over the target co-win (high score wins)', () => {
    let match = makeMatch(cutthroatWhist, { targetScore: 10 });
    match = finalizeHand(cutthroatWhist, scoredState(1, [6, 6, 6, 6]), match);
    expect(match.winners).toBeNull();
    match = finalizeHand(cutthroatWhist, scoredState(2, [7, 7, 7, 7]), match);
    expect(match.cumulativeScores).toEqual([13, 13, 13, 13]);
    expect(match.winners).toEqual([0, 1, 2, 3]);
  });

  it('all four tied over the target co-win when low score wins (Hearts)', () => {
    const match = finalizeHand(hearts, scoredState(1, [100, 100, 100, 100]), makeMatch(hearts, { targetScore: 100 }));
    expect(hearts.lowScoreWins).toBe(true);
    expect(match.winners).toEqual([0, 1, 2, 3]);
  });

  it('both partnerships crossing the target with equal scores → all four co-win (Spades)', () => {
    // Partners share a dual-written score, so equal team totals make all four
    // seats tie at the top. Scores are chosen with no bags so the Spades
    // sandbag hook leaves them unchanged.
    const match = finalizeHand(spades, scoredState(1, [520, 520, 520, 520]), makeMatch(spades, { targetScore: 500 }));
    expect(match.cumulativeScores).toEqual([520, 520, 520, 520]);
    expect(match.winners).toEqual([0, 1, 2, 3]);
  });

  it('a four-way tie below the target is not a win; one seat ahead breaks the tie', () => {
    let match = finalizeHand(cutthroatWhist, scoredState(1, [9, 9, 9, 9]), makeMatch(cutthroatWhist, { targetScore: 10 }));
    expect(match.winners).toBeNull();
    match = finalizeHand(cutthroatWhist, scoredState(2, [2, 1, 1, 1]), match);
    expect(match.winners).toEqual([0]);
  });
});

describe('engine: rejects illegal moves', () => {
  it('rejects out-of-turn play', () => {
    const rng = mulberry32(1);
    const state = dealHand(cutthroatWhist, makeMatch(cutthroatWhist), rng);
    expect(state.phase.kind).toBe('playing');
    if (state.phase.kind !== 'playing') return;
    const wrongSeat = ((state.phase.currentPlayer + 1) % 4) as SeatIndex;
    const card = state.hands[wrongSeat][0]!;
    expect(() =>
      applyMove(cutthroatWhist, state, { kind: 'play', seat: wrongSeat, card }),
    ).toThrow(/out of turn/);
  });

  it('rejects bidding when not in bidding phase', () => {
    const rng = mulberry32(1);
    const state = dealHand(cutthroatWhist, makeMatch(cutthroatWhist), rng);
    expect(() =>
      applyMove(cutthroatWhist, state, { kind: 'bid', seat: 0 as SeatIndex, bid: 3 }),
    ).toThrow(/not bidding/);
  });
});

