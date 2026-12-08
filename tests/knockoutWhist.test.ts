// Knockout Whist and the engine seam it needs (unequal deals): seats dealt
// nothing sit tricks out, the dealer passes them by, the shrinking 7→1 hands,
// the turned first trump, the namer, the dog's life, elimination and the
// single winner every match ends with.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import type { CompletedTrick, GameDef, HandState, MatchState, SeatIndex, SeatTuple } from '../src/core/types.js';
import { knockoutWhist, whist } from '../src/games/index.js';
import { DOG_FOR_EVERYONE, knockoutAux, type KnockoutAux } from '../src/games/knockoutWhist.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { mulberry32 } from '../src/modules/prng.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { playMatch, playOut, standardRngPool } from '../src/sim/runner.js';

const T = tacticianBot;
const withAux = (k: Partial<KnockoutAux>, handNumber = 1, dealer: SeatIndex = 0): MatchState => ({
  ...makeMatch(knockoutWhist),
  handNumber,
  dealer,
  aux: { knockout: { ...knockoutAux(undefined), ...k } },
});

describe('engine: unequal deals', () => {
  // Whist with seat 1 dealt nothing: the seam on its own, away from Knockout's rules.
  const threeHanded: GameDef = { ...whist, dealSizes: (_m, n) => [n, 0, n, n] };

  it('deals only the seats in play and marks who is in', () => {
    const s = dealHand(threeHanded, makeMatch(threeHanded), mulberry32(4));
    expect(s.hands.map((h) => h.length)).toEqual([13, 0, 13, 13]);
    expect(s.seatsInPlay).toEqual([true, false, true, true]);
  });

  it('passes a seat with no cards in turn order and completes tricks without it', () => {
    let s = dealHand(threeHanded, makeMatch(threeHanded), mulberry32(4));
    const rng = standardRngPool(4);
    s = playOut(threeHanded, [T, T, T, T], s, rng);
    expect(s.phase.kind).toBe('scoring');
    expect(s.completedTricks).toHaveLength(13);
    for (const t of s.completedTricks) {
      expect(t.plays).toHaveLength(3);
      expect(t.plays.some((p) => p.seat === 1)).toBe(false);
    }
  });

  it('rotates the deal past a seat that is out', () => {
    const m = { ...makeMatch(threeHanded), handNumber: 1, dealer: 0 as SeatIndex };
    expect(dealHand(threeHanded, m, mulberry32(1)).dealer).toBe(2);
  });

  it('leaves an equal-deal game without the field', () => {
    expect(dealHand(whist, makeMatch(whist), mulberry32(4)).seatsInPlay).toBeUndefined();
  });
});

describe('Knockout Whist: the deal', () => {
  it('deals 7 cards down to 1 and turns the first trump from the stock', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((h) => knockoutWhist.handSize(h))).toEqual([7, 6, 5, 4, 3, 2, 1]);
    const s = dealHand(knockoutWhist, makeMatch(knockoutWhist), mulberry32(9));
    expect(s.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    const turned = s.trump.flippedCard!;
    expect(s.trump.suit).toBe(turned.suit);
    expect(s.hands.flat().some((c) => c.id === turned.id)).toBe(false);
    expect(s.phase.kind).toBe('playing');
    if (s.phase.kind === 'playing') expect(s.phase.currentPlayer).toBe(1);
  });

  it('lets last hand’s top seat name any suit, without a pass, and lead', () => {
    let s = dealHand(knockoutWhist, withAux({ namer: 2 }), mulberry32(3));
    expect(s.phase).toMatchObject({ kind: 'trumpSelection', toAct: 2, namer: 2 });
    expect(legalTrumpCalls(s, 2).map((c) => c.kind)).toEqual(['name', 'name', 'name', 'name']);
    expect(legalTrumpCalls(s, 1)).toEqual([]);
    s = applyMove(knockoutWhist, s, { kind: 'trumpCall', seat: 2, call: { kind: 'name', suit: 'hearts' } });
    expect(s.trump.suit).toBe('hearts');
    expect(s.phase).toMatchObject({ kind: 'playing', currentPlayer: 2 });
  });

  it('turns trump after a tie and lets the tied seat that won a trick last lead', () => {
    const m = withAux({ namer: null, tieLeader: 2, out: [false, true, false, true] }, 6, 0);
    const s = dealHand(knockoutWhist, m, mulberry32(8));
    expect(s.handNumber).toBe(7);
    expect(s.hands.map((h) => h.length)).toEqual([1, 0, 1, 0]);
    const turned = s.trump.flippedCard!;
    expect(s.trump.suit).toBe(turned.suit);
    expect(s.hands.flat().some((c) => c.id === turned.id)).toBe(false);
    expect(s.phase).toMatchObject({ kind: 'playing', currentPlayer: 2 });
  });

  it('deals a dog one card and an out seat none', () => {
    const s = dealHand(knockoutWhist, withAux({ namer: 0, dog: [false, true, false, false], out: [false, false, false, true] }), mulberry32(5));
    expect(s.hands.map((h) => h.length)).toEqual([6, 1, 6, 0]);
    expect(s.seatsInPlay).toEqual([true, true, true, false]);
  });
});

/** A scored Knockout hand whose tricks went to `winners` (in order). */
function scoredHand(winners: readonly SeatIndex[], opts: { handNumber?: number; inPlay?: SeatTuple<boolean>; dealer?: SeatIndex } = {}): HandState {
  const base = dealHand(knockoutWhist, makeMatch(knockoutWhist), mulberry32(1));
  const tricks: CompletedTrick[] = winners.map((w) => ({ plays: [], leadSuit: null, trumpSuit: null, winner: w }));
  const s: HandState = {
    ...base,
    handNumber: opts.handNumber ?? 1,
    dealer: opts.dealer ?? 0,
    completedTricks: tricks,
    hands: [[], [], [], []],
    ...(opts.inPlay ? { seatsInPlay: opts.inPlay } : {}),
  };
  return { ...s, phase: { kind: 'scoring', result: knockoutWhist.scoring(s) } };
}

describe('Knockout Whist: who stays in', () => {
  const fin = (hand: HandState, k: Partial<KnockoutAux> = {}) => finalizeHand(knockoutWhist, hand, withAux(k, hand.handNumber - 1));

  it('gives a first blank a dog’s life, and the most tricks names trump', () => {
    const m = fin(scoredHand([1, 1, 2, 1, 0, 1, 2]));
    const k = knockoutAux(m.aux);
    expect(k.dog).toEqual([false, false, false, true]);
    expect(k.dogUsed).toEqual([false, false, false, true]);
    expect(k.out).toEqual([false, false, false, false]);
    expect(k.namer).toBe(1);
    expect(m.winners).toBeNull();
  });

  it('puts a dog back in when it takes a trick, and knocks out a second blank', () => {
    const k = knockoutAux(
      fin(scoredHand([0, 2, 3, 0, 2], { handNumber: 3 }), { dog: [false, false, false, true], dogUsed: [false, true, false, true] }).aux,
    );
    expect(k.dog[3]).toBe(false); // took a trick on its dog's card
    expect(k.out[1]).toBe(true); // a blank after its dog's life was spent
    expect(k.dog[1]).toBe(false);
  });

  it('hands out one dog’s life a match: a later first blank is out (the standard rule)', () => {
    const first = fin(scoredHand([1, 1, 2, 1, 0, 1, 2]));
    expect(knockoutAux(first.aux).dogGiven).toBe(true);
    // Hand 2: seat 3 wins a trick on its dog's card; seat 0 blanks for the first time.
    const k = knockoutAux(fin(scoredHand([3, 1, 2, 1, 2, 1], { handNumber: 2 }), knockoutAux(first.aux)).aux);
    expect(k.dog).toEqual([false, false, false, false]);
    expect(k.out).toEqual([true, false, false, false]);
  });

  it('gives every seat that blanks on that first hand a dog’s life', () => {
    const k = knockoutAux(fin(scoredHand([1, 1, 2, 1, 2, 1, 2])).aux);
    expect(k.dog).toEqual([true, false, false, true]);
    expect(k.out).toEqual([false, false, false, false]);
  });

  it('house rule: a dog’s life for everyone gives a later first blank one too', () => {
    const rules = { [DOG_FOR_EVERYONE]: true };
    const first = fin({ ...scoredHand([1, 1, 2, 1, 0, 1, 2]), houseRules: rules });
    const k = knockoutAux(
      fin({ ...scoredHand([3, 1, 2, 1, 2, 1], { handNumber: 2 }), houseRules: rules }, knockoutAux(first.aux)).aux,
    );
    expect(k.dog).toEqual([true, false, false, false]);
    expect(k.out).toEqual([false, false, false, false]);
  });

  it('ends the match when one seat takes every trick', () => {
    expect(fin(scoredHand([2, 2, 2, 2, 2, 2, 2])).winners).toEqual([2]);
  });

  it('ends the match when the others are knocked out (one seat took every trick)', () => {
    // Seat 3 is on its dog's life and blanks again; seat 2 blanks with its dog's life spent.
    const m = fin(scoredHand([0, 0, 0], { handNumber: 5, inPlay: [true, false, true, true] }), {
      out: [false, true, false, false],
      dog: [false, false, false, true],
      dogUsed: [false, true, true, true],
    });
    expect(knockoutAux(m.aux).out).toEqual([false, true, true, true]);
    expect(m.winners).toEqual([0]);
  });

  it('gives the match to the one-card hand’s trick winner', () => {
    const m = fin(scoredHand([3], { handNumber: 7 }));
    expect(m.winners).toEqual([3]);
  });

  it('names nobody on a tie for most tricks: the next trump is turned and the tied seat that won a trick last leads', () => {
    // Seats 3 and 0 tie on two tricks; seat 0 took the later one (the fifth trick).
    const k = knockoutAux(fin(scoredHand([3, 0, 3, 0, 1, 2], { handNumber: 2, dealer: 2 })).aux);
    expect(k.namer).toBeNull();
    expect(k.tieLeader).toBe(0);
    const s = dealHand(knockoutWhist, withAux(k, 2, 2), mulberry32(4));
    expect(s.dealer).toBe(3);
    expect(s.trump.flippedCard).toBeDefined();
    expect(s.phase).toMatchObject({ kind: 'playing', currentPlayer: 0 });
  });

  it('reaches the one-card hand only after a split two-card hand, so its trump is always turned', () => {
    // A 1–1 split of hand 6: seat 1 took the second trick, so it leads hand 7.
    const k = knockoutAux(fin(scoredHand([3, 1], { handNumber: 6, dealer: 0, inPlay: [false, true, false, true] }), { namer: 1, out: [true, false, true, false] }).aux);
    expect(k).toMatchObject({ namer: null, tieLeader: 1 });
    expect(dealHand(knockoutWhist, withAux(k, 6, 0), mulberry32(2)).phase).toMatchObject({ kind: 'playing', currentPlayer: 1 });
  });
});

describe('Knockout Whist: whole matches', () => {
  it.each([
    ['four Tacticians', [T, T, T, T]],
    ['Random and Tacticians', [randomBot, T, randomBot, T]],
  ] as const)('always ends with one winner by the seventh hand (%s)', (_name, bots) => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = playMatch(knockoutWhist, bots, seed, { handCap: 20 });
      expect(r.decided).toBe(true);
      expect(r.winners).toHaveLength(1);
      expect(r.hands).toBeLessThanOrEqual(7);
    }
  });
});
