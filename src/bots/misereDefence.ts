// Defending a misère (Five Hundred). A defender deals out the cards it cannot
// see a number of times, solves each deal with every card face up
// (misereSolver.ts), and plays the card that forces a trick on the declarer
// in the most of them. Against an open misère the declarer's hand is on the
// table after the first trick, so only the other defender's cards are dealt.
//
// A misère bidder holds low cards and has just thrown its three worst, so a
// sampled declarer hand counts for less the more dangerous it looks
// (`misereDanger`): the defence expects a hand someone would have bid on.
//
// When no card does better than another in any deal (the hand cannot be
// beaten, or anything beats it) the caller's own heuristic card stands.

import type { Card, GameDef, HandState, PRNG, SeatIndex, Suit } from '../core/types.js';
import { determinize } from '../modules/determinize.js';
import { STANDARD_SUITS } from '../core/types.js';
import { fiveHundredNamedLead, isJoker } from '../modules/fiveHundred.js';
import { misereBeatable, misereBeatableAfter, type MisereGame, type MiserePlay, type MiserePlayer, type MiserePosition } from './misereSolver.js';

const suitIndex = (s: Suit | null): number => (s === null ? -1 : STANDARD_SUITS.indexOf(s as (typeof STANDARD_SUITS)[number]));

/**
 * How unsafe each card is in a hand trying to take no tricks: the i-th lowest
 * card of a suit is safe when someone else will still hold a lower one on
 * that suit's i-th round, which a rank of about 6 + 2i allows (5 or 6 lowest,
 * then 7 or 8, …). The excess over that is the danger; the joker, which wins
 * whatever it is played to, is the worst card of all.
 */
export function misereDanger(hand: readonly Card[]): ReadonlyMap<string, number> {
  const danger = new Map<string, number>();
  for (const c of hand) if (isJoker(c)) danger.set(c.id, 20);
  for (const s of STANDARD_SUITS) {
    const cards = hand.filter((c) => c.suit === s).sort((a, b) => a.rank - b.rank);
    cards.forEach((c, i) => danger.set(c.id, Math.max(0, c.rank - (6 + 2 * i))));
  }
  return danger;
}

/** The seats of a misère in the order they play, the declarer first; null when `state` is not a misère in play. */
export function misereSeats(state: HandState): readonly [SeatIndex, SeatIndex, SeatIndex] | null {
  const c = state.contract;
  if (!c?.misere) return null;
  const n = state.hands.length;
  const order: SeatIndex[] = [];
  for (let i = 0; i < n; i++) {
    const s = ((c.declarer + i) % n) as SeatIndex;
    if (state.seatsInPlay?.[s] !== false) order.push(s);
  }
  return order.length === 3 ? (order as unknown as [SeatIndex, SeatIndex, SeatIndex]) : null;
}

/** The declarer of a misère that is still alive (no trick taken yet), else null. */
export function liveMisereDeclarer(state: HandState): SeatIndex | null {
  const c = state.contract;
  if (!c?.misere || state.phase.kind !== 'playing') return null;
  return state.completedTricks.some((t) => t.winner === c.declarer) ? null : c.declarer;
}

const toPlay = (card: Card, named: Suit | null): MiserePlay =>
  isJoker(card) ? { suit: -1, rank: 0, ...(named !== null ? { named: suitIndex(named) } : {}) } : { suit: suitIndex(card.suit), rank: card.rank };

/** `state` (every hand as it stands there) as a solver position; null when it is not a misère being played. */
export function miserePosition(state: HandState): MiserePosition | null {
  const seats = misereSeats(state);
  if (!seats || state.phase.kind !== 'playing') return null;
  const hands = seats.map((s) => {
    const masks = [0, 0, 0, 0];
    for (const c of state.hands[s]) if (!isJoker(c)) masks[suitIndex(c.suit)]! |= 1 << c.rank;
    return masks;
  });
  const joker = seats.findIndex((s) => state.hands[s].some(isJoker));
  let ledSuits = 0;
  for (const t of state.completedTricks) if (t.leadSuit !== null && suitIndex(t.leadSuit) >= 0) ledSuits |= 1 << suitIndex(t.leadSuit);
  const trick = state.phase.trick;
  const first = trick.plays[0]?.seat ?? state.phase.currentPlayer;
  if (trick.plays.length > 0 && trick.leadSuit !== null && suitIndex(trick.leadSuit) >= 0) ledSuits |= 1 << suitIndex(trick.leadSuit);
  return {
    hands,
    joker,
    ledSuits,
    leader: seats.indexOf(first) as MiserePlayer,
    trick: trick.plays.map((p, i) => toPlay(p.card, i === 0 ? trick.leadSuit : null)),
  };
}

export interface MisereDefenceOptions {
  /** Deals solved while the declarer's hand is hidden. */
  readonly closedWorlds: number;
  /** Deals solved once it is face up (only the other defender's cards vary). */
  readonly openWorlds: number;
  /** While the declarer's hand is hidden, deals drawn for each one solved: the likeliest are kept. */
  readonly oversample: number;
  /** Positions the solver may look at in one decision. */
  readonly budget: number;
}

export const MISERE_DEFENCE: MisereDefenceOptions = { closedWorlds: 32, openWorlds: 24, oversample: 8, budget: 400_000 };

/** How much less likely a declarer's hand is per point of danger in it. */
const DANGER_DISCOUNT = 0.5;

/**
 * The defender's card against a live misère: the legal card that beats the
 * declarer in the most sampled deals, `fallback` when it is among the best.
 * Null when this is not a defender's turn against a live misère, or when the
 * samples cannot tell the cards apart.
 */
export function misereDefenceCard(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  fallback: Card | null,
  opts: MisereDefenceOptions = MISERE_DEFENCE,
): Card | null {
  const declarer = liveMisereDeclarer(state);
  if (declarer === null || declarer === seat || state.phase.kind !== 'playing') return null;
  const legal = def.legalMoves(state, seat);
  if (legal.length <= 1) return legal[0] ?? null;
  const open = state.exposedSeat === declarer;

  // What the declarer has shown so far: it and a sampled rest make the hand it bid on.
  const shown: Card[] = [];
  for (const t of state.completedTricks) for (const p of t.plays) if (p.seat === declarer) shown.push(p.card);
  for (const p of state.phase.trick.plays) if (p.seat === declarer) shown.push(p.card);

  // Deal the unseen cards. With the declarer's hand hidden, draw many deals
  // and keep the ones a misère bidder is likeliest to hold: each is kept with
  // a chance in proportion to how safe the declarer's ten cards look.
  const want = open ? opts.openWorlds : opts.closedWorlds;
  const drawn: { readonly world: HandState; readonly order: number }[] = [];
  for (let i = 0; i < want * (open ? 1 : opts.oversample); i++) {
    let world: HandState;
    try {
      world = determinize(def, state, seat, rng);
    } catch {
      continue;
    }
    let order = i;
    if (!open) {
      let sum = 0;
      for (const d of misereDanger([...world.hands[declarer], ...shown]).values()) sum += Math.min(d, 6);
      // Weighted sampling without replacement: the smallest of −ln(u) / weight are kept.
      order = -Math.log(1 - rng.next()) / DANGER_DISCOUNT ** sum;
    }
    drawn.push({ world, order });
  }
  drawn.sort((a, b) => a.order - b.order);

  const score = beatenCounts(state, seat, legal, drawn.slice(0, want).map((d) => d.world), opts.budget);
  if (!score) return null;
  const best = Math.max(...score);
  if (best === Math.min(...score)) return null;
  const top = legal.filter((_, j) => score[j] === best);
  if (fallback && top.some((c) => c.id === fallback.id)) return fallback;
  // Among equals keep low cards for later: play the highest (never the joker by choice).
  return [...top].sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)) || b.rank - a.rank)[0]!;
}

/**
 * For each of `legal`, the number of `worlds` in which the declarer can be
 * forced to take a trick once `seat` has played it. Null when no world could
 * be solved within `budget` positions.
 */
function beatenCounts(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  worlds: readonly HandState[],
  budget: number,
): number[] | null {
  const leading = state.phase.kind === 'playing' && state.phase.trick.plays.length === 0;
  const moves = legal.map((card) => toPlay(card, leading ? (fiveHundredNamedLead(state, seat, card)?.[0] ?? null) : null));
  const score = legal.map(() => 0);
  let solved = 0;
  const counter = { nodes: 0 };
  for (const world of worlds) {
    const pos = miserePosition(world);
    if (!pos) return null;
    const memo: MisereGame = new Map();
    const results = moves.map((m) => misereBeatableAfter(pos, m, budget, memo, counter));
    if (results.some((r) => r === null)) break;
    solved++;
    results.forEach((r, j) => {
      if (r) score[j]!++;
    });
  }
  return solved === 0 ? null : score;
}

/**
 * The declarer's card in its own misère, while it has taken no trick: the
 * legal card after which the fewest sampled deals of the defenders' hands
 * can still force a trick on it, `fallback` when that is among the safest.
 * Null when it is not the declarer's turn in a live misère, or when the
 * samples cannot tell the cards apart.
 */
export function misereDeclarerCard(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  fallback: Card | null,
  opts: MisereDefenceOptions = MISERE_DEFENCE,
): Card | null {
  if (liveMisereDeclarer(state) !== seat || state.phase.kind !== 'playing') return null;
  const legal = def.legalMoves(state, seat);
  if (legal.length <= 1) return legal[0] ?? null;
  const worlds: HandState[] = [];
  for (let i = 0; i < opts.closedWorlds; i++) {
    try {
      worlds.push(determinize(def, state, seat, rng));
    } catch {
      continue;
    }
  }
  const score = beatenCounts(state, seat, legal, worlds, opts.budget);
  if (!score) return null;
  const best = Math.min(...score);
  if (best === Math.max(...score)) return null;
  const top = legal.filter((_, j) => score[j] === best);
  if (fallback && top.some((c) => c.id === fallback.id)) return fallback;
  // Among equals shed the card most likely to be stuck with a trick later.
  const danger = misereDanger(state.hands[seat]);
  return [...top].sort((a, b) => (danger.get(b.id) ?? 0) - (danger.get(a.id) ?? 0) || b.rank - a.rank)[0]!;
}

/** Every card seen: can this misère be beaten from `state`? Null when the search ran out of budget. */
export function misereBeatableFrom(state: HandState, budget = 2_000_000): boolean | null {
  const pos = miserePosition(state);
  return pos ? misereBeatable(pos, budget) : null;
}
