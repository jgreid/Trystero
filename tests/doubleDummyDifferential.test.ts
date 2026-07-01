// Differential test for the double-dummy optimization work (DD_SOLVER_PLAN.md).
//
// The brute-force minimax in doubleDummy.test.ts is the ground truth, but it is
// exponential and caps out at ~4 cards/hand. This test instead pits the working
// solver (`doubleDummy.ts`, being optimized) against a FROZEN verbatim snapshot
// of the pre-optimization solver (`doubleDummyRef.ts`) on positions of 5–8
// cards/hand — where TT collisions, Zobrist bugs, and pruning errors actually
// bite but brute force can't reach. Any optimization that changes a trick count
// fails here. Also checks two solver-independent invariants (both sides' tricks
// sum to the remaining total; the reported best moves achieve the value).

import { describe, expect, it } from 'vitest';
import {
  DDBudgetError,
  ddBestMoves,
  ddMoveValues,
  ddPositionFromCards,
  ddSolve,
  type DDPosition,
} from '../src/modules/doubleDummy.js';
import { ddBestMoves as ddBestMovesRef, ddSolve as ddSolveRef } from '../src/modules/doubleDummyRef.js';
import { mulberry32 } from '../src/modules/prng.js';
import { STANDARD_SUITS, type Card, type SeatIndex, type StandardSuit } from '../src/core/types.js';

const card = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });
const suitOf = (c: Card): number => STANDARD_SUITS.indexOf(c.suit as StandardSuit);

/** Deal `cardsPerHand` cards to each of the four seats from a shuffled deck. */
function randomDeal(seed: number, cardsPerHand: number): Card[][] {
  const rng = mulberry32(seed);
  const deck: Card[] = [];
  for (const s of STANDARD_SUITS) for (let r = 2; r <= 14; r++) deck.push(card(s, r));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const hands: Card[][] = [[], [], [], []];
  let di = 0;
  for (let s = 0; s < 4; s++) for (let k = 0; k < cardsPerHand; k++) hands[s]!.push(deck[di++]!);
  return hands;
}

/** Play `k` forced (lowest, follow-suit) cards from `leader` to make a partial trick. */
function playForced(hands: Card[][], k: number, leader: SeatIndex): { hands: Card[][]; trick: { seat: SeatIndex; card: Card }[]; toMove: SeatIndex } {
  const h = hands.map((x) => x.slice());
  const trick: { seat: SeatIndex; card: Card }[] = [];
  let seat = leader;
  let leadSuit = -1;
  for (let i = 0; i < k; i++) {
    const hand = h[seat]!;
    if (hand.length === 0) break;
    const followers = leadSuit >= 0 ? hand.filter((c) => suitOf(c) === leadSuit) : hand;
    const pool = followers.length > 0 ? followers : hand;
    const c = pool.reduce((lo, x) => (x.rank < lo.rank ? x : lo), pool[0]!);
    h[seat] = hand.filter((x) => x.id !== c.id);
    if (i === 0) leadSuit = suitOf(c);
    trick.push({ seat, card: c });
    seat = ((seat + 1) % 4) as SeatIndex;
  }
  return { hands: h, trick, toMove: seat };
}

const CAP = 8_000_000;
// Deep mode (DD_DIFF_DEEP=1) pushes to 7–8 cards/hand and many more positions —
// where TT collisions and pruning bugs are likeliest — for local validation of a
// solver change. CI runs the light default (5–6 cards) so the suite stays fast.
const DEEP = !!process.env.DD_DIFF_DEEP;
const remainingTricks = (pos: DDPosition): number =>
  Math.ceil((pos.hands.reduce((n, h) => n + h.length, 0) + pos.trick.length) / 4);

/** Solve with both engines; returns null when either blows the node budget (skip). */
function bothValues(pos: DDPosition): { a: number; b: number } | null {
  try {
    return { a: ddBestMoves(pos, CAP).value, b: ddBestMovesRef(pos, CAP).value };
  } catch (e) {
    if (e instanceof DDBudgetError) return null;
    throw e;
  }
}

describe('doubleDummy differential: optimized solver matches the frozen reference', () => {
  it('agrees on trick-boundary positions (trump and no-trump)', () => {
    const seeds = DEEP ? 400 : 220;
    let compared = 0;
    for (let seed = 0; seed < seeds; seed++) {
      const cardsPerHand = DEEP ? 6 + (seed % 3) : 5 + (seed % 2); // deep 6..8 / light 5..6
      const hands = randomDeal(seed * 2711 + 13, cardsPerHand);
      const trumpI = seed % 5 === 0 ? -1 : seed % 4; // ~20% no-trump
      const toMove = (seed % 4) as SeatIndex;
      const pos = ddPositionFromCards(hands, trumpI < 0 ? null : STANDARD_SUITS[trumpI]!, [], toMove);
      const v = bothValues(pos);
      if (!v) continue;
      expect(v.a, `seed ${seed}: optimized ${v.a} vs reference ${v.b}`).toBe(v.b);
      compared++;
    }
    expect(compared).toBeGreaterThan(DEEP ? 250 : 180);
  });

  it('agrees on mid-trick positions (1–3 cards already played)', () => {
    let compared = 0;
    for (let seed = 0; seed < (DEEP ? 220 : 130); seed++) {
      const cardsPerHand = DEEP ? 6 + (seed % 2) : 5 + (seed % 2); // deep 6..7 / light 5..6
      const hands = randomDeal(seed * 3319 + 5, cardsPerHand);
      const trumpI = seed % 4 === 0 ? -1 : (seed + 1) % 4;
      const leader = (seed % 4) as SeatIndex;
      const k = 1 + (seed % 3); // 1..3 cards on the trick
      const { hands: h2, trick, toMove } = playForced(hands, k, leader);
      const pos = ddPositionFromCards(h2, trumpI < 0 ? null : STANDARD_SUITS[trumpI]!, trick, toMove);
      const v = bothValues(pos);
      if (!v) continue;
      expect(v.a, `seed ${seed}: optimized ${v.a} vs reference ${v.b}`).toBe(v.b);
      compared++;
    }
    expect(compared).toBeGreaterThan(80);
  });
});

describe('doubleDummy invariants (solver-independent)', () => {
  it('the two sides\' optimal tricks sum to the remaining total', () => {
    for (let seed = 0; seed < 120; seed++) {
      const cardsPerHand = 4 + (seed % 4); // 4..7
      const hands = randomDeal(seed * 4111 + 9, cardsPerHand);
      const trumpI = seed % 5 === 0 ? -1 : seed % 4;
      const toMove = (seed % 4) as SeatIndex;
      const pos = ddPositionFromCards(hands, trumpI < 0 ? null : STANDARD_SUITS[trumpI]!, [], toMove);
      let ns: number;
      let ew: number;
      try {
        ns = ddSolve(pos, 0 as SeatIndex);
        ew = ddSolve(pos, 1 as SeatIndex);
      } catch (e) {
        if (e instanceof DDBudgetError) continue;
        throw e;
      }
      expect(ns + ew, `seed ${seed}`).toBe(remainingTricks(pos));
    }
  });

  it('every reported best move achieves the position value', () => {
    for (let seed = 0; seed < 80; seed++) {
      const hands = randomDeal(seed * 5171 + 1, 5 + (seed % 3));
      const toMove = (seed % 4) as SeatIndex;
      const pos = ddPositionFromCards(hands, STANDARD_SUITS[seed % 4]!, [], toMove);
      const { value, best } = ddBestMoves(pos);
      const mv = ddMoveValues(pos);
      expect(Math.max(...mv.map((m) => m.tricks))).toBe(value);
      for (const enc of best) expect(mv.find((x) => x.card === enc)!.tricks).toBe(value);
      // Cross-check the reference agrees on the value too.
      expect(ddSolveRef(pos, toMove)).toBe(value);
    }
  });
});
