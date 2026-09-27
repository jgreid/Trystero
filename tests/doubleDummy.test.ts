// Double-dummy solver correctness. The gold standard is an independent
// brute-force minimax (no pruning, no transposition table, no equivalence
// collapsing) — if the optimized solver ever disagrees with it, the solver is
// wrong. We also pin the two bugs found during development (mid-trick
// equivalence; the transposition key) and a hand-checked finesse.

import { describe, expect, it } from 'vitest';
import {
  DDBudgetError,
  ddBestMoves,
  ddMoveValues,
  ddPositionFromCards,
  ddSolve,
  decodeCard,
  encodeCard,
} from '../src/modules/doubleDummy.js';
import { mulberry32 } from '../src/modules/prng.js';
import { STANDARD_SUITS, type Card, type SeatIndex, type StandardSuit } from '../src/core/types.js';

const card = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });
const suitOf = (c: Card): number => STANDARD_SUITS.indexOf(c.suit as StandardSuit);

// ─── Independent brute-force reference ───────────────────────────────────────

function beatsRef(a: Card, b: Card, lead: number, trump: number): boolean {
  const as = suitOf(a);
  const bs = suitOf(b);
  if (trump >= 0) {
    if (as === trump && bs !== trump) return true;
    if (as !== trump && bs === trump) return false;
    if (as === trump && bs === trump) return a.rank > b.rank;
  }
  if (as === lead && bs !== lead) return true;
  if (as !== lead && bs === lead) return false;
  if (as === lead && bs === lead) return a.rank > b.rank;
  return false;
}

/** Tricks the `maxPair` (seat & 1) takes under optimal play. No optimizations. */
function brute(hands: Card[][], trump: number, trick: { seat: number; card: Card }[], toMove: number, maxPair: number): number {
  if (hands.every((h) => h.length === 0)) return 0;
  const lead = trick.length ? suitOf(trick[0]!.card) : -1;
  const hand = hands[toMove]!;
  const pool = lead >= 0 && hand.some((c) => suitOf(c) === lead) ? hand.filter((c) => suitOf(c) === lead) : hand;
  const isMax = (toMove & 1) === maxPair;
  let best = isMax ? -1 : Infinity;
  for (const c of pool) {
    const nh = hands.map((h) => h.slice());
    nh[toMove] = nh[toMove]!.filter((x) => x.id !== c.id);
    const nt = [...trick, { seat: toMove, card: c }];
    let v: number;
    if (nt.length === 4) {
      const nlead = suitOf(nt[0]!.card);
      let w = nt[0]!;
      for (const p of nt.slice(1)) if (beatsRef(p.card, w.card, nlead, trump)) w = p;
      v = ((w.seat & 1) === maxPair ? 1 : 0) + brute(nh, trump, [], w.seat, maxPair);
    } else {
      v = brute(nh, trump, nt, (toMove + 1) % 4, maxPair);
    }
    best = isMax ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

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

describe('doubleDummy: matches a brute-force minimax reference', () => {
  it('agrees on random endgames (both perspectives, trump and no-trump)', () => {
    let checks = 0;
    for (let seed = 0; seed < 200; seed++) {
      const cardsPerHand = 2 + (seed % 3); // 2..4
      const hands = randomDeal(seed * 131 + 7, cardsPerHand);
      const trump = seed % 5 === 0 ? -1 : seed % 4; // sometimes NT
      const toMove = (seed % 4) as SeatIndex;
      for (const persp of [0, 1] as SeatIndex[]) {
        const ref = brute(hands.map((h) => h.slice()), trump, [], toMove, persp & 1);
        const pos = ddPositionFromCards(hands, trump < 0 ? null : STANDARD_SUITS[trump]!, [], toMove);
        expect(ddSolve(pos, persp)).toBe(ref);
        checks++;
      }
    }
    expect(checks).toBe(400);
  });
});

describe('doubleDummy: equivalence collapsing respects the current trick', () => {
  it('does not collapse ♠A and ♠Q when an opponent has played ♠K to the trick', () => {
    // Trump: clubs. East (seat 1) leads ♠K. North (seat 2) holds ♠A, ♠Q and a
    // spare; South/West follow. The point: A must win, Q must lose — A and Q
    // are NOT interchangeable while the K is live on the trick.
    const hands: Card[][] = [
      [card('spades', 2), card('clubs', 2)], // seat 0 (already not relevant; just filler order)
      [card('spades', 13), card('clubs', 3)], // seat 1 East: ♠K leads
      [card('spades', 14), card('spades', 12)], // seat 2 North: ♠A ♠Q
      [card('spades', 5), card('clubs', 4)], // seat 3
    ];
    // Seat 1 has already led ♠K; build the in-progress trick and remove ♠K from seat 1.
    const trick = [{ seat: 1 as SeatIndex, card: card('spades', 13) }];
    const handsAfterLead = hands.map((h) => h.slice());
    handsAfterLead[1] = handsAfterLead[1]!.filter((c) => !(c.suit === 'spades' && c.rank === 13));
    const pos = ddPositionFromCards(handsAfterLead, 'clubs', trick, 2);
    const ref = brute(handsAfterLead.map((h) => h.slice()), suitOf(card('clubs', 2)), trick.map((p) => ({ seat: p.seat, card: p.card })), 2, 0);
    expect(ddSolve(pos, 2)).toBe(ref);
  });
});

describe('doubleDummy: finds finesses', () => {
  it('takes 2 tricks when leading toward AQ with the K finessable (2nd hand)', () => {
    // No trump. South (2) leads toward North (0) AQ; West (3, 2nd hand) holds K.
    const hands: Card[][] = [
      [card('spades', 14), card('spades', 12)], // N: AQ
      [card('spades', 5), card('spades', 6)], // E
      [card('spades', 3), card('spades', 4)], // S leads
      [card('spades', 13), card('spades', 7)], // W: K (in front of AQ)
    ];
    const pos = ddPositionFromCards(hands, null, [], 2);
    expect(ddSolve(pos, 0)).toBe(2);
  });

  it('takes only 1 trick when the K sits behind the AQ (finesse fails)', () => {
    const hands: Card[][] = [
      [card('spades', 14), card('spades', 12)], // N: AQ
      [card('spades', 13), card('spades', 5)], // E: K (behind AQ)
      [card('spades', 3), card('spades', 4)], // S
      [card('spades', 6), card('spades', 7)], // W
    ];
    const pos = ddPositionFromCards(hands, null, [], 0); // N on lead, cannot finesse own K
    expect(ddSolve(pos, 0)).toBe(1);
  });
});

describe('doubleDummy: ddBestMoves and ddMoveValues', () => {
  it('the best move achieves the position value', () => {
    for (let seed = 0; seed < 60; seed++) {
      const hands = randomDeal(seed * 977 + 3, 2 + (seed % 3));
      const toMove = (seed % 4) as SeatIndex;
      const pos = ddPositionFromCards(hands, STANDARD_SUITS[seed % 4]!, [], toMove);
      const { value, best } = ddBestMoves(pos);
      expect(best.length).toBeGreaterThan(0);
      const full = ddSolve(pos, toMove);
      expect(value).toBe(full);
      // Every move's exact value ≤ the optimum, and the best moves hit it.
      const mv = ddMoveValues(pos);
      expect(Math.max(...mv.map((m) => m.tricks))).toBe(full);
      for (const enc of best) {
        const m = mv.find((x) => x.card === enc)!;
        expect(m.tricks).toBe(full);
      }
    }
  });

  it('honours a tiny node budget by throwing DDBudgetError', () => {
    const hands = randomDeal(42, 6);
    const pos = ddPositionFromCards(hands, 'spades', [], 0);
    expect(() => ddBestMoves(pos, 50)).toThrow(DDBudgetError);
  });
});

describe('doubleDummy: card encoding round-trips', () => {
  it('encode→decode preserves suit and rank', () => {
    for (const s of STANDARD_SUITS) {
      for (let r = 2; r <= 14; r++) {
        const d = decodeCard(encodeCard(card(s, r)));
        expect(d.suit).toBe(s);
        expect(d.rank).toBe(r);
      }
    }
  });
});

describe('doubleDummy: encodeCard rejects special cards (C7, K15)', () => {
  it('throws a descriptive error on a wizard or jester instead of encoding garbage', () => {
    const wizardCard: Card = { suit: 'wizard', rank: 15, id: 'wizard-1' };
    const jesterCard: Card = { suit: 'jester', rank: 0, id: 'jester-1' };
    expect(() => encodeCard(wizardCard)).toThrow(/special suit 'wizard'.*standard suits/);
    expect(() => encodeCard(jesterCard)).toThrow(/special suit 'jester'.*standard suits/);
  });

  it('a special card anywhere in a position is rejected when the position is built', () => {
    const hands = randomDeal(7, 2);
    const wizardCard: Card = { suit: 'wizard', rank: 15, id: 'wizard-2' };
    const withWizard = hands.map((h, i) => (i === 1 ? [...h.slice(1), wizardCard] : h));
    expect(() => ddPositionFromCards(withWizard, 'spades', [], 0)).toThrow(/special suit 'wizard'/);
  });
});
