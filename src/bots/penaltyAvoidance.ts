// Point avoidance by a game's own penalty table (`botHints.cardPenalty`):
// the Tactician's card play and pass for Black Maria, where three spades
// carry most of the hand's points and the table may seat three.
//
// Hearts keeps its own, older heuristic in tactician.ts (its fixed-seed
// trajectories are pinned); this one reads the penalties from the def, counts
// the seats still to play from the hand rather than assuming four, and knows
// two things the Hearts code does not: a spade lower than every penalty spade
// still out is a safe lead that smokes them out, and a penalty spade is best
// thrown under a higher one.

import type { Card, HandState, SeatIndex, Suit } from '../core/types.js';
import { wouldWin } from '../modules/trickWinner.js';
import type { BotContext } from './types.js';

type Penalty = (card: Card) => number;

const byRankAsc = (a: Card, b: Card): number => a.rank - b.rank;
const byRankDesc = (a: Card, b: Card): number => b.rank - a.rank;
const lowest = (cards: readonly Card[]): Card => [...cards].sort(byRankAsc)[0]!;
const highest = (cards: readonly Card[]): Card => [...cards].sort(byRankDesc)[0]!;

/** Cards nobody has played yet and `seat` does not hold. */
function unseenPlayed(state: HandState): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const t of state.completedTricks) for (const p of t.plays) ids.add(p.card.id);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) ids.add(p.card.id);
  return ids;
}

/** Seats still to play to the current trick after `seat`. */
function seatsAfter(state: HandState, seat: SeatIndex): number {
  if (state.phase.kind !== 'playing') return 0;
  const played = new Set(state.phase.trick.plays.map((p) => p.seat));
  return state.hands.filter((h, s) => s !== seat && h.length > 0 && !played.has(s as SeatIndex)).length;
}

/** The big penalty cards (worth more than a single point): the scoring spades. */
const isBig = (c: Card, penalty: Penalty): boolean => penalty(c) > 1;

export function penaltyAvoidanceCard(ctx: BotContext, legal: readonly Card[]): Card {
  const { state, def, seat } = ctx;
  const hint = def.botHints.cardPenalty;
  const penalty: Penalty = (c) => hint?.(c, state) ?? 0;
  if (legal.length === 1 || state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const hand = state.hands[seat];

  if (trick.plays.length === 0) return chooseLead(state, hand, legal, penalty);

  const lead = trick.leadSuit;
  const following = legal.some((c) => c.suit === lead);
  if (!following) {
    // Void: unload the worst card held. The biggest penalty first, then the
    // highest heart, then the highest card of the longest dangerous holding.
    const big = legal.filter((c) => isBig(c, penalty)).sort((a, b) => penalty(b) - penalty(a));
    if (big.length > 0) return big[0]!;
    const points = legal.filter((c) => penalty(c) > 0);
    if (points.length > 0) return highest(points);
    return highest(legal);
  }

  const winners = legal.filter((c) => wouldWin(c, trick, null));
  const losers = legal.filter((c) => !wouldWin(c, trick, null));
  const onTable = trick.plays.reduce((n, p) => n + penalty(p.card), 0);
  const after = seatsAfter(state, seat);

  // A penalty card that goes under a higher card is somebody else's problem.
  const bigLosers = losers.filter((c) => isBig(c, penalty)).sort((a, b) => penalty(b) - penalty(a));
  if (bigLosers.length > 0) return bigLosers[0]!;

  if (losers.length > 0) {
    // Duck with the highest card that still loses, keeping the low ones.
    // With nothing at stake and nobody left to poison the trick, a safe
    // winner is better still: it sheds a high card for free.
    const safeWinners = winners.filter((c) => penalty(c) === 0);
    if (onTable === 0 && after === 0 && safeWinners.length > 0) return highest(safeWinners);
    const cheap = losers.filter((c) => penalty(c) === 0);
    return highest(cheap.length > 0 ? cheap : losers);
  }

  // Forced to win (so far). Last to play: shed the highest harmless card.
  // Otherwise the lowest, hoping someone behind goes over it.
  const harmless = winners.filter((c) => penalty(c) === 0);
  const pool = harmless.length > 0 ? harmless : [...winners].sort((a, b) => penalty(a) - penalty(b)).slice(0, 1);
  return after === 0 ? highest(pool) : lowest(pool);
}

function chooseLead(state: HandState, hand: readonly Card[], legal: readonly Card[], penalty: Penalty): Card {
  const seen = unseenPlayed(state);
  const mine = new Set(hand.map((c) => c.id));
  // Penalty spades still in someone else's hand: the lowest of them bounds a safe spade lead.
  const myBig = hand.filter((c) => isBig(c, penalty));
  const bigSuits = new Set<Suit>(myBig.map((c) => c.suit));
  const outBigRanks: number[] = [];
  for (const rank of [12, 13, 14]) {
    const c: Card = { suit: 'spades', rank, id: `spades-${rank}` };
    if (penalty(c) > 1 && !seen.has(c.id) && !mine.has(c.id)) outBigRanks.push(rank);
  }
  if (outBigRanks.length > 0 && !bigSuits.has('spades')) {
    const floor = Math.min(...outBigRanks);
    const smoke = legal.filter((c) => c.suit === 'spades' && c.rank < floor);
    // Keep at least one low spade back unless the suit is long.
    if (smoke.length >= 2) return lowest(smoke);
  }
  // Otherwise the lowest harmless card, away from a suit where we hold a big penalty card.
  const harmless = legal.filter((c) => penalty(c) === 0 && !bigSuits.has(c.suit));
  if (harmless.length > 0) return lowest(harmless);
  const small = legal.filter((c) => !isBig(c, penalty));
  return lowest(small.length > 0 ? small : legal);
}

/**
 * The pass: penalty spades that are not guarded by enough low spades, then
 * high hearts short of cover, then the top of the shortest side suit (a void
 * is where the queen goes).
 */
export function penaltyAvoidancePass(ctx: BotContext): readonly Card[] {
  const { state, def, seat } = ctx;
  const hint = def.botHints.cardPenalty;
  const penalty: Penalty = (c) => hint?.(c, state) ?? 0;
  const size = def.passing?.passSize ?? 3;
  const hand = [...state.hands[seat]];
  const picks: Card[] = [];
  const take = (card: Card): void => {
    if (picks.length >= size) return;
    picks.push(card);
    hand.splice(hand.findIndex((c) => c.id === card.id), 1);
  };

  const big = hand.filter((c) => isBig(c, penalty)).sort((a, b) => penalty(b) - penalty(a));
  for (const suit of new Set(big.map((c) => c.suit))) {
    const inSuit = big.filter((c) => c.suit === suit);
    const floor = Math.min(...inSuit.map((c) => c.rank));
    const guards = hand.filter((c) => c.suit === suit && c.rank < floor && penalty(c) <= 1).length;
    // Each big card wants about two small ones under it, the first one three.
    if (guards < 2 + 2 * inSuit.length - 1) for (const c of inSuit) take(c);
  }

  const hearts = hand.filter((c) => c.suit === 'hearts').sort(byRankDesc);
  const lowHearts = hearts.filter((c) => c.rank <= 7).length;
  for (const c of hearts) if (c.rank >= 12 && lowHearts < 3) take(c);

  while (picks.length < size && hand.length > 0) {
    const bySuit = new Map<Suit, Card[]>();
    for (const c of hand) {
      if (isBig(c, penalty)) continue; // a guarded honour stays
      bySuit.set(c.suit, [...(bySuit.get(c.suit) ?? []), c]);
    }
    // Shortest side suit first; the guarded spade suit last, since its small cards are the guard.
    const suits = [...bySuit.entries()].sort(
      (a, b) => Number(a[0] === 'spades') - Number(b[0] === 'spades') || a[1].length - b[1].length,
    );
    const target = suits[0]?.[1];
    if (!target) {
      take(highest(hand));
      continue;
    }
    take(highest(target));
  }
  return picks;
}
