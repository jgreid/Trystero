// A prize card in a point-avoidance game (`botHints.cardBonus`: Hearts' jack
// of diamonds under its house rule, worth 10 off the taker's score).
//
// The plain avoidance play treats the card as any other: it throws it on the
// first trick it cannot win and never reaches for it. A seat that knows the
// rule does four things, and otherwise plays as before:
//
//   - takes a trick the prize is on, when what comes with it costs less;
//   - plays the prize itself only where it wins: last to a harmless trick, or
//     once it is the best of its suit, when it is also led;
//   - keeps the prize, and the higher cards of its suit that can catch it,
//     out of its discards and off the tricks it is losing;
//   - keeps the same cards in the pass.
//
// Everything is read from the seat's own hand and the cards played.

import type { Card, HandState, SeatIndex } from '../core/types.js';
import { wouldWin } from '../modules/trickWinner.js';

type Value = (card: Card) => number;

const byRankAsc = (a: Card, b: Card): number => a.rank - b.rank;
const byRankDesc = (a: Card, b: Card): number => b.rank - a.rank;

function playedIds(state: HandState): Set<string> {
  const ids = new Set<string>();
  for (const t of state.completedTricks) for (const p of t.plays) ids.add(p.card.id);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) ids.add(p.card.id);
  return ids;
}

/** The prize cards not yet played, by a scan of the pack's suits and ranks. */
function prizesOut(state: HandState, bonus: Value): Card[] {
  const played = playedIds(state);
  const out: Card[] = [];
  for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
    for (let rank = 2; rank <= 14; rank++) {
      const card: Card = { suit, rank, id: `${suit}-${rank}` };
      if (bonus(card) > 0 && !played.has(card.id)) out.push(card);
    }
  }
  return out;
}

/** Cards `seat` should hold on to while a prize is out: the prize if it holds it, else the cards that beat it. */
export function prizeKeepers(state: HandState, hand: readonly Card[], bonus: Value): Card[] {
  const out = prizesOut(state, bonus);
  return hand.filter((c) => out.some((p) => p.id === c.id || (p.suit === c.suit && c.rank > p.rank && !hand.some((h) => h.id === p.id))));
}

/**
 * The card a prize asks for, or null to play as usual from `allowed` (the
 * legal cards with the keepers taken out, when anything else is left).
 */
export function prizePlay(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  bonus: Value,
  penalty: Value,
): { readonly card: Card | null; readonly allowed: readonly Card[] } {
  const usual = { card: null, allowed: legal };
  if (state.phase.kind !== 'playing' || legal.length < 2) return usual;
  const trick = state.phase.trick;
  const hand = state.hands[seat];
  const played = playedIds(state);
  const seenWith = new Set<string>([...played, ...hand.map((c) => c.id)]);
  const boss = (c: Card): boolean => {
    for (let r = c.rank + 1; r <= 14; r++) if (!seenWith.has(`${c.suit}-${r}`)) return false;
    return true;
  };
  const mine = legal.filter((c) => bonus(c) > 0);
  const seatsLeft = state.hands.filter((h, s) => s !== seat && h.length > 0 && !trick.plays.some((p) => p.seat === s)).length;

  if (trick.plays.length === 0) {
    // A prize that is the best of its suit is cashed.
    const sure = mine.filter(boss);
    if (sure.length > 0) return { card: sure[0]!, allowed: legal };
  } else {
    const onTable = trick.plays.map((p) => p.card);
    const net = (c: Card): number =>
      [...onTable, c].reduce((n, x) => n + penalty(x) - bonus(x), 0);
    const winners = legal.filter((c) => wouldWin(c, trick, null));
    // The prize is on the table, or ours to add: take the trick when it pays.
    const paying = winners.filter((c) => net(c) < 0 && (bonus(c) === 0 || seatsLeft === 0 || boss(c)));
    if (paying.length > 0) {
      // Last to play: the cheapest winner. With seats to come: the highest, to hold the trick.
      const plain = paying.filter((c) => bonus(c) === 0);
      const pool = seatsLeft === 0 ? paying : plain.length > 0 ? plain : paying;
      const best = [...pool].sort((a, b) => net(a) - net(b) || (seatsLeft === 0 ? a.rank - b.rank : b.rank - a.rank))[0]!;
      return { card: best, allowed: legal };
    }
  }
  // Otherwise the keepers stay in hand while there is anything else to play.
  const keep = new Set(prizeKeepers(state, hand, bonus).map((c) => c.id));
  // A catcher following its own suit is no discard: only the prize itself is held back there.
  const following = trick.plays.length > 0 && legal.some((c) => c.suit === trick.leadSuit);
  const allowed = legal.filter((c) => (following ? bonus(c) === 0 : !keep.has(c.id)));
  return { card: null, allowed: allowed.length > 0 ? allowed : legal };
}

/** The pass with the keepers left out of it, filled from `rest` (the hand's other cards, best to pass first). */
export function prizePass(picks: readonly Card[], hand: readonly Card[], keepers: readonly Card[]): readonly Card[] {
  const keep = new Set(keepers.map((c) => c.id));
  const kept = picks.filter((c) => !keep.has(c.id));
  if (kept.length === picks.length) return picks;
  const chosen = new Set(kept.map((c) => c.id));
  // Refill from the shortest suits' highest cards, the keepers and the penalty-free low cards last.
  const count = (c: Card): number => hand.filter((h) => h.suit === c.suit).length;
  const rest = hand
    .filter((c) => !chosen.has(c.id) && !keep.has(c.id))
    .sort((a, b) => count(a) - count(b) || byRankDesc(a, b));
  const out = [...kept];
  for (const c of rest) {
    if (out.length >= picks.length) break;
    out.push(c);
  }
  // A hand of nothing but keepers and picks: give the lowest keepers back.
  for (const c of [...picks].filter((p) => keep.has(p.id)).sort(byRankAsc)) {
    if (out.length >= picks.length) break;
    out.push(c);
  }
  return out;
}
