// FROZEN REFERENCE ORACLE — a verbatim snapshot of the double-dummy solver as of
// the start of the solver-optimization work (DD_SOLVER_PLAN.md). It is NOT used
// by the game or the bots; it exists only so the differential test
// (tests/doubleDummyDifferential.test.ts) can assert that the optimized
// `doubleDummy.ts` returns byte-identical trick counts on positions too large for
// the brute-force reference. Do NOT optimize this file — that would defeat its
// purpose. Keep it in tree as the frozen differential oracle for as long as
// `doubleDummy.ts` is trusted to be correct by comparison against it. It lives
// under tests/oracles/ (imported by that test and bench/dd-bench.ts), outside
// the product tree, so no import graph can pull it into the bundle.
//
// ─────────────────────────────────────────────────────────────────────────────
//
// Double-dummy solver — exact trick-count analysis of a fully-known 4-hand
// layout. The engine of strong Bridge play: given everyone's cards face-up,
// it computes, with optimal play by all four hands, exactly how many tricks
// each side takes. Defenders cooperate optimally; declarer plays optimally;
// nobody overruffs their own partner, wastes a trump, or misses a finesse —
// because the search sees the whole layout.
//
// This is the same primitive GIB-class engines use. Real play is imperfect-
// information, so the bots call this over many *sampled* layouts (Perfect-
// Information Monte Carlo — see bots/bridgePlay.ts); each individual solve is
// perfect-information.
//
// Representation: each hand is four 16-bit rank masks (one per suit), so a
// card play is two bit flips (O(1) make/undo) and move generation is a bit
// walk. Performance levers, all exactness-preserving:
//   - alpha-beta with zero-width-window probing (binary search on the trick
//     total) — prunes far harder than a wide window,
//   - a transposition table with EXACT/LOWER/UPPER flags (so alpha-beta bounds
//     are never mistaken for exact values), keyed by the trick-boundary layout,
//   - equivalence collapsing: touching cards (no live card between them) are
//     interchangeable, so only one representative per run is searched,
//   - move ordering: try the moves most likely to be best first.
//
// Suits are encoded 0..3 to match STANDARD_SUITS (clubs, diamonds, hearts,
// spades); a card is `suit*16 + rank` (rank 2..14).

import type { Card, SeatIndex, StandardSuit } from '../../src/core/types.js';
import { STANDARD_SUITS } from '../../src/core/types.js';

// ─── Encoding ────────────────────────────────────────────────────────────────

const suitIndex = (s: StandardSuit): number => STANDARD_SUITS.indexOf(s);
const encode = (suit: number, rank: number): number => suit * 16 + rank;
const cardSuit = (c: number): number => c >> 4;
const cardRank = (c: number): number => c & 15;

/** Encode a real Card to the solver's compact integer. */
export const encodeCard = (c: Card): number => encode(suitIndex(c.suit as StandardSuit), c.rank);

/** Decode a solver card back to (suit, rank). */
export function decodeCard(card: number): { suit: StandardSuit; rank: number } {
  return { suit: STANDARD_SUITS[cardSuit(card)]!, rank: cardRank(card) };
}

/** Pair (partnership) of a seat under the cross-table pairing 0&2 vs 1&3. */
const pairOf = (seat: number): number => seat & 1;

const NO_TRUMP = -1;

/** Index of the highest set bit (assumes x !== 0). */
const highBit = (x: number): number => 31 - Math.clz32(x);
/** Index of the lowest set bit (assumes x !== 0). */
const lowBit = (x: number): number => 31 - Math.clz32(x & -x);

// ─── Position ────────────────────────────────────────────────────────────────

/** A fully-known position to solve. `hands[seat]` are that seat's remaining cards. */
export interface DDPosition {
  /** Per-seat remaining cards (encoded). */
  readonly hands: readonly (readonly number[])[];
  /** Trump suit index 0..3, or NO_TRUMP for no-trump. */
  readonly trump: number;
  /** Cards already played to the current (in-progress) trick, in play order. */
  readonly trick: readonly { readonly seat: number; readonly card: number }[];
  /** Seat to play next. */
  readonly toMove: number;
}

/** Build a solver position from real Cards. */
export function ddPositionFromCards(
  hands: readonly (readonly Card[])[],
  trumpSuit: StandardSuit | null,
  trickPlays: readonly { readonly seat: SeatIndex; readonly card: Card }[],
  toMove: SeatIndex,
): DDPosition {
  return {
    hands: hands.map((h) => h.map(encodeCard)),
    trump: trumpSuit ? suitIndex(trumpSuit) : NO_TRUMP,
    trick: trickPlays.map((p) => ({ seat: p.seat, card: encodeCard(p.card) })),
    toMove,
  };
}

// ─── Trick logic ─────────────────────────────────────────────────────────────

/** Does card `a` beat the current best `b`, given lead suit and trump? */
function beats(a: number, b: number, leadSuit: number, trump: number): boolean {
  const as = cardSuit(a);
  const bs = cardSuit(b);
  if (trump >= 0) {
    const at = as === trump;
    const bt = bs === trump;
    if (at && !bt) return true;
    if (!at && bt) return false;
    if (at && bt) return cardRank(a) > cardRank(b);
  }
  if (as === leadSuit && bs !== leadSuit) return true;
  if (as !== leadSuit && bs === leadSuit) return false;
  if (as === leadSuit && bs === leadSuit) return cardRank(a) > cardRank(b);
  return false;
}

function winnerOf(plays: { seat: number; card: number }[], leadSuit: number, trump: number): number {
  let best = plays[0]!;
  for (let i = 1; i < plays.length; i++) {
    const p = plays[i]!;
    if (beats(p.card, best.card, leadSuit, trump)) best = p;
  }
  return best.seat;
}

// ─── Transposition table flags ───────────────────────────────────────────────

const EXACT = 0;
const LOWER = 1; // value is a lower bound (a beta cutoff happened)
const UPPER = 2; // value is an upper bound (no move beat alpha)

// ─── Solver ──────────────────────────────────────────────────────────────────

/** Thrown when a solve exceeds its node budget; callers fall back to heuristics. */
export class DDBudgetError extends Error {
  constructor() {
    super('doubleDummy: node budget exceeded');
    this.name = 'DDBudgetError';
  }
}

type Trick = { seat: number; card: number }[];

class Solver {
  /** hands[seat][suit] = 16-bit rank mask of cards that seat still holds. */
  private readonly hands: number[][];
  /** present[suit] = ranks still held by some hand (OR across seats). */
  private readonly present: number[];
  private readonly trump: number;
  private readonly maxPair: number;
  private cardsLeft = 0;
  nodes = 0;
  nodeCap = Number.MAX_SAFE_INTEGER;
  private readonly initToMove: number;
  private readonly initTrick: Trick;
  private readonly initLeadSuit: number;
  private readonly tt = new Map<string, number>(); // packed: (value << 2) | flag

  constructor(pos: DDPosition, maxPair: number) {
    const hands: number[][] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    const present = [0, 0, 0, 0];
    for (let seat = 0; seat < 4; seat++) {
      for (const c of pos.hands[seat] ?? []) {
        const s = cardSuit(c);
        const bit = 1 << cardRank(c);
        hands[seat]![s]! |= bit;
        present[s]! |= bit;
        this.cardsLeft++;
      }
    }
    this.hands = hands;
    this.present = present;
    this.trump = pos.trump;
    this.maxPair = maxPair;
    this.initToMove = pos.toMove;
    this.initTrick = pos.trick.map((p) => ({ seat: p.seat, card: p.card }));
    this.initLeadSuit = this.initTrick.length > 0 ? cardSuit(this.initTrick[0]!.card) : -1;
  }

  isEmpty(): boolean {
    return this.cardsLeft === 0;
  }

  /** Remaining tricks to be played from the initial position. */
  private remainingTricks(): number {
    return Math.ceil((this.cardsLeft + this.initTrick.length) / 4);
  }

  // ── Drivers ──

  /** Does the max pair take ≥ `target` of the remaining tricks? Zero-window. */
  private canGet(target: number): boolean {
    if (target <= 0) return true;
    if (target > this.remainingTricks()) return false;
    const v = this.search(this.initTrick.slice(), this.initToMove, this.initLeadSuit, target - 1, target);
    return v >= target;
  }

  /** Exact max-pair tricks from the initial position (binary search on ZW probes). */
  value(): number {
    let lo = 0;
    let hi = this.remainingTricks();
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.canGet(mid)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /**
   * The optimal max-pair value V and the equivalence-collapsed root moves that
   * still achieve V (the double-dummy "best moves"). For PIMC voting.
   */
  bestMoves(): { value: number; best: number[] } {
    const V = this.value();
    const roots = this.moves(this.initToMove, this.initLeadSuit, this.initTrick);
    const best: number[] = [];
    for (const card of roots) {
      if (this.rootAchieves(card, V)) best.push(card);
    }
    return { value: V, best };
  }

  /** Exact achievable max-pair tricks for each root move (slower; tests/peek). */
  rootValues(): { card: number; tricks: number }[] {
    const roots = this.moves(this.initToMove, this.initLeadSuit, this.initTrick);
    return roots.map((card) => ({ card, tricks: this.rootValue(card) }));
  }

  private rootAchieves(card: number, target: number): boolean {
    return this.afterRoot(card, (toMove, trick, lead, won) => {
      if (target - won <= 0) return true;
      const v = this.search(trick, toMove, lead, target - won - 1, target - won);
      return v + won >= target;
    });
  }

  private rootValue(card: number): number {
    return this.afterRoot(card, (toMove, trick, lead, won) => {
      let lo = 0;
      let hi = this.remainingTricks();
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        const need = mid - won;
        const ok = need <= 0 ? true : this.search(trick, toMove, lead, need - 1, need) >= need;
        if (ok) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    });
  }

  /**
   * Apply a root move, invoke `fn` with the resulting (toMove, trick, leadSuit,
   * tricks-won-by-this-card-for-maxPair), then undo. Centralizes root make/undo.
   */
  private afterRoot<T>(
    card: number,
    fn: (toMove: number, trick: Trick, lead: number, won: number) => T,
  ): T {
    const seat = this.initToMove;
    this.play(seat, card);
    const newLead = this.initTrick.length === 0 ? cardSuit(card) : this.initLeadSuit;
    const t2: Trick = [...this.initTrick, { seat, card }];
    let result: T;
    if (t2.length === 4) {
      const winner = winnerOf(t2, newLead, this.trump);
      const won = pairOf(winner) === this.maxPair ? 1 : 0;
      result = fn(winner, [], -1, won);
    } else {
      result = fn((seat + 1) % 4, t2, newLead, 0);
    }
    this.unplay(seat, card);
    return result;
  }

  // ── Make / undo ──

  private play(seat: number, card: number): void {
    const s = cardSuit(card);
    const bit = 1 << cardRank(card);
    this.hands[seat]![s]! &= ~bit;
    this.present[s]! &= ~bit; // the rank had a unique holder, so this clears it globally
    this.cardsLeft--;
  }

  private unplay(seat: number, card: number): void {
    const s = cardSuit(card);
    const bit = 1 << cardRank(card);
    this.hands[seat]![s]! |= bit;
    this.present[s]! |= bit;
    this.cardsLeft++;
  }

  // ── Move generation ──

  /**
   * Legal, equivalence-collapsed moves for `seat`. A run of touching cards
   * (only dead ranks between them) collapses to its lowest member.
   *
   * "Live between" counts cards on the current trick, not just cards in hands:
   * an opponent's ♠K already on the trick sits rank-wise between my ♠A and ♠Q,
   * so A and Q are NOT interchangeable this trick even though neither is in any
   * hand's mask.
   */
  moves(seat: number, leadSuit: number, trick: Trick): number[] {
    const hand = this.hands[seat]!;
    const tmask = [0, 0, 0, 0];
    for (const p of trick) tmask[cardSuit(p.card)]! |= 1 << cardRank(p.card);

    let suits: number[];
    if (leadSuit >= 0 && hand[leadSuit]! !== 0) suits = [leadSuit];
    else suits = [0, 1, 2, 3].filter((s) => hand[s]! !== 0);

    const out: number[] = [];
    for (const s of suits) {
      const cand = hand[s]!;
      const live = this.present[s]! | tmask[s]!;
      let m = cand;
      while (m !== 0) {
        const r = lowBit(m);
        m &= m - 1;
        const below = live & ((1 << r) - 1);
        let redundant = false;
        if (below !== 0) {
          const nb = highBit(below); // first live rank below r
          redundant = (cand & (1 << nb)) !== 0; // it's mine ⇒ interchangeable run
        }
        if (!redundant) out.push(encode(s, r));
      }
    }
    return out;
  }

  // ── Transposition key ──

  /** Called only at trick boundaries: full layout (all four hands) + who's on lead. */
  private key(toMove: number): string {
    const h = this.hands;
    return (
      h[0]![0]! + ',' + h[0]![1]! + ',' + h[0]![2]! + ',' + h[0]![3]! + '|' +
      h[1]![0]! + ',' + h[1]![1]! + ',' + h[1]![2]! + ',' + h[1]![3]! + '|' +
      h[2]![0]! + ',' + h[2]![1]! + ',' + h[2]![2]! + ',' + h[2]![3]! + '|' +
      h[3]![0]! + ',' + h[3]![1]! + ',' + h[3]![2]! + ',' + h[3]![3]! + '#' + toMove
    );
  }

  // ── Core alpha-beta ──

  search(trick: Trick, toMove: number, leadSuit: number, alpha: number, beta: number): number {
    this.nodes++;
    if (this.nodes > this.nodeCap) throw new DDBudgetError();
    if (this.cardsLeft === 0) return 0;

    const atBoundary = trick.length === 0;
    const alpha0 = alpha;
    const beta0 = beta;
    let k = '';
    if (atBoundary) {
      k = this.key(toMove);
      const packed = this.tt.get(k);
      if (packed !== undefined) {
        const flag = packed & 3;
        const val = packed >> 2;
        if (flag === EXACT) return val;
        if (flag === LOWER) { if (val >= beta) return val; if (val > alpha) alpha = val; }
        else if (flag === UPPER) { if (val <= alpha) return val; if (val < beta) beta = val; }
        if (alpha >= beta) return val;
      }
    }

    const isMax = pairOf(toMove) === this.maxPair;
    const candidate = this.moves(toMove, leadSuit, trick);
    orderMoves(candidate, leadSuit, this.trump, trick, isMax);

    let value = isMax ? -1 : Number.MAX_SAFE_INTEGER;

    for (const card of candidate) {
      this.play(toMove, card);
      const newLead = trick.length === 0 ? cardSuit(card) : leadSuit;
      trick.push({ seat: toMove, card });

      let sub: number;
      if (trick.length === 4) {
        const winner = winnerOf(trick, newLead, this.trump);
        const won = pairOf(winner) === this.maxPair ? 1 : 0;
        sub = won + this.search([], winner, -1, alpha - won, beta - won);
      } else {
        sub = this.search(trick, (toMove + 1) % 4, newLead, alpha, beta);
      }

      trick.pop();
      this.unplay(toMove, card);

      if (isMax) {
        if (sub > value) value = sub;
        if (value > alpha) alpha = value;
      } else {
        if (sub < value) value = sub;
        if (value < beta) beta = value;
      }
      if (alpha >= beta) break;
    }

    if (atBoundary) {
      const flag = value <= alpha0 ? UPPER : value >= beta0 ? LOWER : EXACT;
      this.tt.set(k, (value << 2) | flag);
    }
    return value;
  }
}

/** Order candidate moves to improve alpha-beta pruning (value-preserving). */
function orderMoves(cards: number[], leadSuit: number, trump: number, trick: Trick, isMax: boolean): void {
  if (cards.length < 2) return;
  const curWinner = trick.length > 0
    ? trick.reduce((best, p) => (beats(p.card, best.card, leadSuit, trump) ? p : best))
    : null;
  const score = (c: number): number => {
    const winsTrick = curWinner ? beats(c, curWinner.card, leadSuit, trump) : false;
    const trumpBonus = cardSuit(c) === trump ? 100 : 0;
    return (winsTrick ? 1000 : 0) + trumpBonus + cardRank(c);
  };
  cards.sort((a, b) => (isMax ? score(b) - score(a) : score(a) - score(b)));
}

// ─── Public entry points ─────────────────────────────────────────────────────

/** Tricks the side of `perspective` takes from `pos` with double-dummy play. */
export function ddSolve(pos: DDPosition, perspective: SeatIndex): number {
  const solver = new Solver(pos, pairOf(perspective));
  return solver.isEmpty() ? 0 : solver.value();
}

/**
 * The double-dummy value of `pos` for `pos.toMove`'s side, plus the
 * equivalence-collapsed root moves that achieve it ("best moves"). Uses
 * zero-window probing, so it prunes far harder than computing every move's
 * exact value. `nodeCap` (optional) bounds the work; on overflow a
 * DDBudgetError is thrown for the caller to handle.
 */
export function ddBestMoves(pos: DDPosition, nodeCap?: number): { value: number; best: number[] } {
  const solver = new Solver(pos, pairOf(pos.toMove));
  if (nodeCap !== undefined) solver.nodeCap = nodeCap;
  return solver.bestMoves();
}

/**
 * For each equivalence-collapsed legal move of `pos.toMove`, the exact tricks
 * that seat's side takes after playing it (optimal thereafter). Slower than
 * {@link ddBestMoves} (it binary-searches every move); used by tests and the
 * reasoning peek, not the PIMC hot path.
 */
export function ddMoveValues(pos: DDPosition): { card: number; tricks: number }[] {
  return new Solver(pos, pairOf(pos.toMove)).rootValues();
}
