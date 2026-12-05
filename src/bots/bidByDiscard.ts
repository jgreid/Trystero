// Bid-by-discard (Ninety-Nine): choosing the three bid-cards, the premium, and
// playing to take an exact number of tricks.
//
// The discard IS the bid, so the choice is a search over the C(12,3) = 220
// ways to lay three cards aside: each leaves a nine-card hand with some
// trick-taking power and encodes some bid, and the best discards are the ones
// whose bid the remaining hand is most likely to take exactly.
//
//   - `estimateTricks` scores a hand card by card: the chance each card takes
//     a trick, from how many higher cards of its suit are still out, its
//     suit's length, and trump (ruffing power for short side suits). It
//     returns the mean and a Bernoulli variance, so "4.0 ± 0.4" and
//     "4.0 ± 1.3" are different hands.
//   - `heuristicDiscard` (the Tactician) takes the discard whose bid sits
//     closest to the kept hand's estimate, preferring low variance, and
//     declares or reveals only when the hand is near certain.
//   - `searchDiscard` (Forecaster, Strategist) re-ranks the heuristic's best
//     candidates by playing each out against sampled opponent hands (who
//     discard by the heuristic) with Tactician play, and premiums on the
//     measured chance of making the bid.
//   - `exactBidChoose` is the Tactician's card play: win while the bid still
//     needs tricks and the hand cannot be relied on to take them later, duck
//     once the hand holds more than it needs, and never take one past the bid.

import type { ActiveTrick, Card, GameDef, HandState, Premium, PRNG, SeatIndex, Suit } from '../core/types.js';
import { STANDARD_RANKING, isStandardSuit, playingSeats } from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { buildDeck } from '../modules/deck.js';
import { shuffle } from '../modules/prng.js';
import { simulateToScoring } from '../modules/simulator.js';
import { wouldWin } from '../modules/trickWinner.js';
import type { BotContext } from './types.js';

export interface DiscardChoice {
  readonly cards: readonly Card[];
  readonly premium: Premium | null;
}

// ─── Trick estimate ─────────────────────────────────────────────────────────

export interface TrickEstimate {
  /** Expected tricks. */
  readonly mean: number;
  /** Sum of per-card p(1−p): how uncertain that expectation is. */
  readonly variance: number;
}

// Chance that one card takes a trick, measured on Ninety-Nine deals played by
// Tacticians (3,000 deals, ~80,000 kept cards; see `tests/ninetyNine.test.ts`
// for the check that the sum stays calibrated). Indexed by `net` — the unseen
// higher cards of the suit minus the higher cards I hold above it (each of
// mine soaks one up): ≤0 is a winner on top, 1 has one card to get past — and
// by the suit's length in my hand (a long side suit gets ruffed; a short
// trump still ruffs).
const P_TRUMP = [0.95, 0.73, 0.6, 0.5, 0.39];
const P_SIDE = [
  [0.95, 0.8, 0.64, 0.36, 0.19, 0.15],
  [0.46, 0.41, 0.27, 0.14, 0.07, 0.05],
  [0.32, 0.29, 0.15, 0.07, 0.03, 0.03],
  [0.15, 0.17, 0.07, 0.03, 0.01, 0.01],
  [0.035, 0.035, 0.02, 0.01, 0.01, 0.01],
];
const P_NOTRUMP = [
  [0.9, 0.78, 0.7, 0.58, 0.45, 0.37],
  [0.52, 0.44, 0.375, 0.29, 0.23, 0.11],
  [0.38, 0.37, 0.25, 0.15, 0.17, 0.05],
  [0.25, 0.23, 0.135, 0.08, 0.06, 0.03],
  [0.08, 0.077, 0.053, 0.033, 0.02, 0.01],
];

/** The chance that `card` takes a trick (see the tables above). */
function cardTrickChance(net: number, len: number, kind: 'trump' | 'side' | 'notrump'): number {
  const n = Math.max(0, Math.min(4, net));
  const l = Math.max(1, Math.min(6, len)) - 1;
  if (kind === 'trump') return P_TRUMP[n]!;
  return (kind === 'side' ? P_SIDE : P_NOTRUMP)[n]![l]!;
}

/**
 * Expected tricks for `hand` with `trump`, against `unseen` (the cards that
 * may be in the other hands; a discard or a played card is not unseen).
 */
export function estimateTricks(hand: readonly Card[], trump: Suit | null, unseen: readonly Card[], tricksLeft = hand.length): TrickEstimate {
  let mean = 0;
  let variance = 0;
  for (const p of cardChances(hand, trump, unseen).values()) {
    mean += p;
    variance += p * (1 - p);
  }
  return { mean: Math.min(mean, tricksLeft), variance };
}

/** Each card's chance of taking a trick, by card id. */
export function cardChances(hand: readonly Card[], trump: Suit | null, unseen: readonly Card[]): Map<string, number> {
  const bySuit = new Map<Suit, Card[]>();
  for (const c of hand) {
    const list = bySuit.get(c.suit);
    if (list) list.push(c);
    else bySuit.set(c.suit, [c]);
  }
  const out = new Map<string, number>();
  for (const [suit, cards] of bySuit) {
    const sorted = [...cards].sort((a, b) => b.rank - a.rank);
    const kind = trump === null ? 'notrump' : suit === trump ? 'trump' : 'side';
    sorted.forEach((c, i) => {
      const higher = unseen.filter((u) => u.suit === suit && u.rank > c.rank).length;
      out.set(c.id, cardTrickChance(higher - i, sorted.length, kind));
    });
  }
  return out;
}

// ─── Discard heuristic ──────────────────────────────────────────────────────

/** Every way to choose 3 of `hand`. */
export function triples<T>(hand: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let a = 0; a < hand.length; a++)
    for (let b = a + 1; b < hand.length; b++)
      for (let c = b + 1; c < hand.length; c++) out.push([hand[a]!, hand[b]!, hand[c]!]);
  return out;
}

export interface RankedDiscard {
  readonly cards: readonly Card[];
  readonly bid: number;
  readonly estimate: TrickEstimate;
  /** Lower is better: how far the kept hand's estimate sits from the bid, with uncertainty. */
  readonly miss: number;
}

/** The unseen pool from `seat`'s chair at the discard: everything but its own twelve. */
function unseenAtDiscard(def: GameDef, hand: readonly Card[]): Card[] {
  const mine = new Set(hand.map((c) => c.id));
  return buildDeck(def.deck).filter((c) => !mine.has(c.id));
}

/** Every discard of `hand`, best first by the heuristic. */
export function rankDiscards(def: GameDef, hand: readonly Card[], trump: Suit | null): RankedDiscard[] {
  const bidOf = def.passing?.bidOf;
  if (!bidOf) throw new Error(`rankDiscards: ${def.id} has no bid-by-discard`);
  const unseen = unseenAtDiscard(def, hand);
  const ranked: RankedDiscard[] = [];
  for (const cards of triples(hand)) {
    const ids = new Set(cards.map((c) => c.id));
    const kept = hand.filter((c) => !ids.has(c.id));
    const estimate = estimateTricks(kept, trump, unseen);
    const bid = bidOf(cards);
    const off = estimate.mean - bid;
    ranked.push({ cards, bid, estimate, miss: off * off + 0.5 * estimate.variance });
  }
  // Stable: ties keep enumeration order, so a seeded game replays exactly.
  return ranked.sort((x, y) => x.miss - y.miss);
}

// Premiums for the heuristic: only on a hand whose estimate is both on the
// bid and certain (low variance). Measured over 9,000 Tactician hands: a
// kept hand with variance under 0.5 made its bid 60% of the time against
// 44% overall, so a declaration there is worth about +6 a try; a reveal
// (±60, and the hand is shown) needs a hand surer than the heuristic can see.
const DECLARE_MAX_OFF = 0.35;
const DECLARE_MAX_VARIANCE = 0.5;
const REVEAL_MAX_OFF = 0.15;
const REVEAL_MAX_VARIANCE = 0.2;

/** The Tactician's discard: closest bid to the kept hand's estimate; a premium only on a near-certain hand. */
export function heuristicDiscard(ctx: BotContext): DiscardChoice {
  const { state, def, seat } = ctx;
  const hand = state.hands[seat] ?? [];
  const best = rankDiscards(def, hand, state.trump.suit)[0];
  if (!best) return { cards: hand.slice(0, def.passing?.passSize ?? 3), premium: null };
  const off = Math.abs(best.estimate.mean - best.bid);
  const v = best.estimate.variance;
  const premium = !def.passing?.premiums
    ? null
    : off <= REVEAL_MAX_OFF && v <= REVEAL_MAX_VARIANCE
      ? 'reveal'
      : off <= DECLARE_MAX_OFF && v <= DECLARE_MAX_VARIANCE
        ? 'declare'
        : null;
  return { cards: best.cards, premium };
}

// ─── Discard search ─────────────────────────────────────────────────────────

export interface SearchBudget {
  /** Heuristic candidates re-ranked by play-outs. */
  readonly candidates: number;
  /** Sampled deals per candidate. */
  readonly samples: number;
}

/** A complete world for a play-out from `seat`'s discard: the others' twelve drawn from the unseen pool. */
function sampleWorld(def: GameDef, state: HandState, seat: SeatIndex, rng: PRNG): HandState {
  const pool = shuffle(unseenAtDiscard(def, state.hands[seat] ?? []), rng);
  const hands = state.hands.map((h, s) => (s === seat ? h : pool.splice(0, h.length))) as unknown as HandState['hands'];
  return { ...state, hands };
}

/**
 * Re-rank the heuristic's best discards by play-outs and premium on the
 * measured chance of making the bid. `play` is the card policy used for every
 * seat in the play-outs (the Tactician's), and opponents discard by the
 * heuristic, premiums included.
 */
export function searchDiscard(
  ctx: BotContext,
  budget: SearchBudget,
  play: (state: HandState, seat: SeatIndex) => Card,
): DiscardChoice {
  const { state, def, seat, rng } = ctx;
  if (state.phase.kind !== 'passing') return heuristicDiscard(ctx);
  const hand = state.hands[seat] ?? [];
  const ranked = rankDiscards(def, hand, state.trump.suit).slice(0, budget.candidates);
  if (ranked.length === 0) return heuristicDiscard(ctx);
  const reward = def.botHints.seatReward;
  // Common random numbers: every candidate is tried on the same sampled deals.
  const worlds: HandState[] = [];
  for (let i = 0; i < budget.samples; i++) worlds.push(sampleWorld(def, state, seat, rng));
  let best: { cand: RankedDiscard; mean: number; hit: number } | null = null;
  for (const cand of ranked) {
    let total = 0;
    let hits = 0;
    let n = 0;
    for (const world of worlds) {
      try {
        let s = world;
        for (const other of playingSeats(def)) {
          if (other === seat || s.phase.kind !== 'passing' || s.phase.pass.selections[other] !== null) continue;
          const theirs = heuristicDiscard({ state: s, def, seat: other, rng });
          s = applyMove(def, s, { kind: 'passSelect', seat: other, cards: theirs.cards, ...(theirs.premium ? { premium: theirs.premium } : {}) });
        }
        if (s.phase.kind === 'passing' && s.phase.pass.selections[seat] === null) {
          s = applyMove(def, s, { kind: 'passSelect', seat, cards: cand.cards });
        }
        const end = simulateToScoring(def, s, { play });
        if (end.phase.kind !== 'scoring') continue;
        const won = end.completedTricks.filter((t) => t.winner === seat).length;
        if (won === cand.bid) hits++;
        total += reward ? reward(end, seat) : end.phase.result.handScores[seat];
        n++;
      } catch {
        /* an impossible sample: skip it */
      }
    }
    if (n === 0) continue;
    const mean = total / n;
    if (best === null || mean > best.mean) best = { cand, mean, hit: hits / n };
  }
  if (best === null) return heuristicDiscard(ctx);
  const premium = !def.passing?.premiums ? null : best.hit >= REVEAL_MIN_HIT ? 'reveal' : best.hit >= DECLARE_MIN_HIT ? 'declare' : null;
  return { cards: best.cand.cards, premium };
}

const DECLARE_MIN_HIT = 0.8;
const REVEAL_MIN_HIT = 0.95;

// ─── Card play: take exactly the bid ────────────────────────────────────────

const lowest = (cards: readonly Card[]): Card => [...cards].sort((a, b) => a.rank - b.rank)[0]!;
const highest = (cards: readonly Card[]): Card => [...cards].sort((a, b) => b.rank - a.rank)[0]!;

/** The cards `seat` cannot see: not in its hand, its discards, a public discard, an exposed hand, or played. */
export function unseenFrom(def: GameDef, state: HandState, seat: SeatIndex): Card[] {
  const known = new Set<string>();
  for (const c of state.hands[seat] ?? []) known.add(c.id);
  for (const t of state.completedTricks) for (const p of t.plays) known.add(p.card.id);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) known.add(p.card.id);
  state.discards?.forEach((d, s) => {
    if (d && (s === seat || !state.hiddenBids?.[s])) for (const c of d) known.add(c.id);
  });
  if (state.exposedSeat != null) for (const c of state.hands[state.exposedSeat]) known.add(c.id);
  return buildDeck(def.deck).filter((c) => !known.has(c.id));
}

/**
 * Win while the bid still needs tricks the rest of the hand is unlikely to
 * supply; duck once the hand holds more than it needs; never take a trick
 * past the bid. Leading low in a suit the hand is long in keeps control.
 */
export function exactBidChoose(def: GameDef, state: HandState, seat: SeatIndex, legal: readonly Card[]): Card {
  if (legal.length === 1) return legal[0]!;
  const trump = state.trump.suit;
  const bid = state.bids[seat];
  const won = state.completedTricks.filter((t) => t.winner === seat).length;
  const need = bid === null ? Infinity : bid - won;
  const hand = state.hands[seat] ?? [];
  const trick = state.phase.kind === 'playing' ? state.phase.trick : null;
  const isTrump = (c: Card) => trump !== null && c.suit === trump;

  if (need <= 0) return duck(legal, trick, trump);

  // How many tricks will the hand take from here, card by card?
  const unseen = unseenFrom(def, state, seat);
  const surplus = estimateTricks(hand, trump, unseen).mean - need;

  if (trick === null || trick.plays.length === 0) {
    if (surplus > OVER) {
      // Too strong: lead a loser, the lowest side-suit card.
      const side = legal.filter((c) => !isTrump(c));
      return lowest(side.length > 0 ? side : legal);
    }
    // Short: cash a side-suit winner on top if there is one, else lead from length.
    const top = legal.filter((c) => !isTrump(c) && unseen.every((u) => u.suit !== c.suit || u.rank < c.rank));
    if (top.length > 0) return highest(top);
    const side = legal.filter((c) => !isTrump(c));
    const pool = side.length > 0 ? side : legal;
    const suitLen = (c: Card) => hand.filter((h) => h.suit === c.suit).length;
    return [...pool].sort((a, b) => suitLen(b) - suitLen(a) || a.rank - b.rank)[0]!;
  }

  const winners = legal.filter((c) => wouldWin(c, trick, trump, STANDARD_RANKING));
  if (surplus > OVER || winners.length === 0) return duck(legal, trick, trump);
  // Short: win now, as cheaply as is safe — the cheapest winner when last to
  // play, otherwise a high one so a later hand cannot overtake (a high side
  // card before a trump).
  const last = trick.plays.length === playingSeats(def).length - 1;
  if (last) return lowest(winners);
  const side = winners.filter((c) => !isTrump(c));
  return side.length > 0 ? highest(side) : lowest(winners);
}

// Strength in hand beyond what the bid still needs, past which the hand ducks
// rather than wins (swept 0.3–1.3 over 300 matches each: 0.75–1.05 is a
// plateau at a 44% hit rate; 0.3 drops to 37%).
const OVER = 0.9;

/** Lose the trick if possible, shedding the highest card that still loses; else the cheapest card. */
function duck(legal: readonly Card[], trick: ActiveTrick | null, trump: Suit | null): Card {
  if (trick === null || trick.plays.length === 0) {
    // Leading while avoiding: the lowest card.
    return lowest(legal);
  }
  const losers = legal.filter((c) => !wouldWin(c, trick, trump, STANDARD_RANKING));
  if (losers.length > 0) {
    // Throw away danger first: an off-suit high card (a likely future winner) before a low one.
    const off = losers.filter((c) => isStandardSuit(c.suit) && c.suit !== trick.leadSuit);
    return highest(off.length > 0 ? off : losers);
  }
  return lowest(legal);
}

