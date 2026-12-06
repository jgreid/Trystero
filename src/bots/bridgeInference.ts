// Bridge card play that reads the auction: what each hidden hand showed.
//
// PIMC (bridgePlay.ts) imagines the hands it cannot see and solves each layout
// double dummy. The determinizer (modules/determinize.ts, game-agnostic) only
// knows hand sizes and shown-out voids, so on its own it happily seats the
// opening 1NT's 15 HCP with the opening leader. A human never does that: the
// auction says who holds what. This module turns the auction into per-seat
// constraints (the HCP range and suit lengths each seat's calls showed, read
// from the same explanations the bidder and the players see, `shownBy` in
// bridgeExplain.ts) and scores a sampled layout against them, so PIMC can keep
// the layouts that fit the bidding and drop the ones that do not.
//
// The scores are soft: a layout's violation is how far it falls outside every
// range, summed (HCP points + cards). PIMC keeps a layout with violation 0 and
// otherwise the best of several draws, so a human's off-system bid (or a
// psych) costs the bot a little precision, never a crash or a stalled search.

import type { BiddingAgreements, Card, GameDef, HandState, Partnerships, PRNG, SeatIndex, StandardSuit } from '../core/types.js';
import { SEATS, STANDARD_RANKING } from '../core/types.js';
import { determinize } from '../modules/determinize.js';
import { computeTableMemory } from '../modules/memory.js';
import { shownBy } from './bridgeExplain.js';

const SUITS4: readonly StandardSuit[] = ['clubs', 'diamonds', 'hearts', 'spades'];

/** What one seat's calls showed: an HCP range and per-suit length bounds of its ORIGINAL 13 cards. */
export interface SeatConstraint {
  readonly seat: SeatIndex;
  readonly hcp: readonly [number, number];
  readonly minLen: Readonly<Record<StandardSuit, number>>;
  readonly maxLen: Readonly<Record<StandardSuit, number>>;
}

const cardHcp = (c: Card): number => (c.rank === 14 ? 4 : c.rank === 13 ? 3 : c.rank === 12 ? 2 : c.rank === 11 ? 1 : 0);

/**
 * Constraints for every seat in `seats` whose calls showed anything (seats that
 * showed nothing are left out, so a constraint-free auction costs nothing).
 */
export function auctionConstraints(
  state: HandState,
  seats: readonly SeatIndex[],
  agreements: BiddingAgreements | undefined,
  partnerships: Partnerships,
): SeatConstraint[] {
  const calls = state.auctionRecord ?? [];
  if (calls.length === 0) return [];
  const out: SeatConstraint[] = [];
  for (const seat of seats) {
    const s = shownBy(calls, seat, agreements, partnerships);
    const informative = s.hcp[0] > 0 || s.hcp[1] < 37 || SUITS4.some((x) => s.len[x] > 0 || s.maxLen[x] < 13);
    if (informative) out.push({ seat, hcp: s.hcp, minLen: s.len, maxLen: s.maxLen });
  }
  return out;
}

/** The cards each seat has already played this hand (completed tricks and the trick in progress). */
export function playedBySeat(state: HandState): Card[][] {
  const played: Card[][] = SEATS.map(() => []);
  for (const t of state.completedTricks) for (const p of t.plays) played[p.seat]!.push(p.card);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) played[p.seat]!.push(p.card);
  return played;
}

/**
 * How far a sampled layout falls outside the auction's constraints: for each
 * constrained seat, its original hand (cards now held in `world` plus the
 * cards it already played) is scored as HCP outside the range plus cards
 * outside each suit's length bounds. 0 = the layout fits the bidding.
 */
export function layoutViolation(world: HandState, played: readonly (readonly Card[])[], constraints: readonly SeatConstraint[]): number {
  let v = 0;
  for (const c of constraints) {
    const hand = [...world.hands[c.seat], ...(played[c.seat] ?? [])];
    let hcp = 0;
    const len: Record<StandardSuit, number> = { clubs: 0, diamonds: 0, hearts: 0, spades: 0 };
    for (const card of hand) {
      hcp += cardHcp(card);
      if (card.suit in len) len[card.suit as StandardSuit]++;
    }
    if (hcp < c.hcp[0]) v += c.hcp[0] - hcp;
    else if (hcp > c.hcp[1]) v += hcp - c.hcp[1];
    for (const s of SUITS4) {
      if (len[s] < c.minLen[s]) v += c.minLen[s] - len[s];
      else if (len[s] > c.maxLen[s]) v += len[s] - c.maxLen[s];
    }
  }
  return v;
}

/**
 * One imagined layout for PIMC. Blind determinization fits a typical auction
 * only ~5 % of the time, so this draws up to `draws` layouts and keeps the
 * closest, then repairs it: up to `repairs` random swaps of one card between
 * two hidden hands (never into a seat's known void), each kept when the layout
 * fits the bidding at least as well. Stops as soon as the layout fits. Null
 * when every draw hit infeasible void constraints.
 */
export function drawLayout(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  rng: PRNG,
  constraints: readonly SeatConstraint[],
  played: readonly (readonly Card[])[],
  draws: number,
  hidden: readonly SeatIndex[] = [],
  repairs = 0,
): HandState | null {
  let world: HandState | null = null;
  let best = Infinity;
  const n = constraints.length > 0 ? Math.max(1, draws) : 1;
  for (let d = 0; d < n && best > 0; d++) {
    let w: HandState;
    try {
      w = determinize(def, state, seat, rng);
    } catch {
      continue; // infeasible void constraints: skip this draw
    }
    const v = constraints.length > 0 ? layoutViolation(w, played, constraints) : 0;
    if (v < best) [world, best] = [w, v];
  }
  if (!world || best === 0 || repairs <= 0 || hidden.length < 2) return world;

  const voids = computeTableMemory(state, def.ranking ?? STANDARD_RANKING).voids;
  const hands = world.hands.map((h) => [...h]);
  const view = (): HandState => ({ ...world!, hands: hands as unknown as HandState['hands'] });
  const voidIn = (s: SeatIndex, c: Card): boolean => c.suit in (voids[s] ?? {}) && voids[s]![c.suit as StandardSuit];
  for (let r = 0; r < repairs && best > 0; r++) {
    const a = hidden[rng.nextInt(hidden.length)]!;
    let b = hidden[rng.nextInt(hidden.length - 1)]!;
    if (b === a) b = hidden[hidden.length - 1]!;
    const ha = hands[a]!;
    const hb = hands[b]!;
    if (ha.length === 0 || hb.length === 0) continue;
    const i = rng.nextInt(ha.length);
    const j = rng.nextInt(hb.length);
    const ca = ha[i]!;
    const cb = hb[j]!;
    if (voidIn(b, ca) || voidIn(a, cb)) continue;
    ha[i] = cb;
    hb[j] = ca;
    const v = layoutViolation(view(), played, constraints);
    if (v <= best) best = v;
    else {
      ha[i] = ca;
      hb[j] = cb;
    }
  }
  return view();
}
