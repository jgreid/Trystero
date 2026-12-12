// The moon, for the heuristic bots of a point-avoidance game where taking
// every penalty card pays (`botHints.takeAllPays`: Hearts always, Black Maria
// with its house rule on).
//
// Two things the plain avoidance play gets wrong, both measured by
// `bench/hearts-moon.ts`:
//
//   - Defence. While one other seat holds every point taken so far, and
//     enough of them to mean it, feeding that seat is how a moon is made. The
//     defender keeps its points off the tricks that seat is winning, puts
//     them on anybody else's, holds its high cards back as stoppers, and
//     takes a cheap trick with a point in it when it can: one point in a
//     second pile ends the attempt.
//   - Attack. A seat that itself holds every point so far, most of the hand's
//     total, has little left to lose: it cashes its boss cards and keeps
//     winning until somebody else takes a point.
//
// Both return `null` when they have nothing to say, and the ordinary play
// stands. Everything is read from what the seat can see: its own hand, the
// cards played, the piles of tricks won.

import type { Card, HandState, SeatIndex } from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';
import { determineWinner, wouldWin } from '../modules/trickWinner.js';

type Penalty = (card: Card) => number;

/** Another seat alone on at least this many points is treated as shooting. */
export const MOON_DEFEND_AT = 5;
/** Alone on at least this share of the hand's points, a seat goes for the rest. */
export const MOON_ATTACK_SHARE = 0.5;

const sum = (cards: readonly Card[], penalty: Penalty): number => cards.reduce((n, c) => n + penalty(c), 0);
const byRankAsc = (a: Card, b: Card): number => a.rank - b.rank;
const byRankDesc = (a: Card, b: Card): number => b.rank - a.rank;

/** The one seat holding every point taken so far, with its count; null when nobody or several do. */
export function soleHolder(state: HandState, penalty: Penalty): { readonly seat: SeatIndex; readonly taken: number } | null {
  let holder: { seat: SeatIndex; taken: number } | null = null;
  for (let s = 0; s < state.wonCards.length; s++) {
    const taken = sum(state.wonCards[s as SeatIndex] ?? [], penalty);
    if (taken <= 0) continue;
    if (holder) return null;
    holder = { seat: s as SeatIndex, taken };
  }
  return holder;
}

/**
 * Every point in the pack this hand. Summed over a full pack rather than over
 * the hands, which a seat cannot see; the cards a three-, five- or six-seat
 * table leaves out are low clubs and diamonds, which cost nothing.
 */
function handTotal(penalty: Penalty): number {
  let total = 0;
  for (const suit of STANDARD_SUITS) for (let rank = 2; rank <= 14; rank++) total += penalty({ suit, rank, id: `${suit}-${rank}` });
  return total;
}

/** Is `card` the highest of its suit not yet played, counting the seat's own hand as known? */
function bossTest(state: HandState, seat: SeatIndex): (card: Card) => boolean {
  const seen = new Set<string>(state.hands[seat].map((c) => c.id));
  for (const t of state.completedTricks) for (const p of t.plays) seen.add(p.card.id);
  if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) seen.add(p.card.id);
  return (card) => {
    for (let r = card.rank + 1; r <= 14; r++) if (!seen.has(`${card.suit}-${r}`)) return false;
    return true;
  };
}

/**
 * The card for `seat`, or null to play as usual. Call it with the seat on
 * move in the play of a hand of a game whose moon pays.
 */
export function moonCard(state: HandState, seat: SeatIndex, legal: readonly Card[], penalty: Penalty): Card | null {
  if (state.phase.kind !== 'playing' || legal.length < 2) return null;
  const holder = soleHolder(state, penalty);
  if (holder?.seat === seat) {
    return holder.taken >= MOON_ATTACK_SHARE * handTotal(penalty) ? attack(state, seat, legal, penalty) : null;
  }
  return moonDefenceCard(state, seat, legal, penalty);
}

/** The defender's half of `moonCard` alone: the card that stops the seat shooting, or null. */
export function moonDefenceCard(state: HandState, seat: SeatIndex, legal: readonly Card[], penalty: Penalty): Card | null {
  if (state.phase.kind !== 'playing' || legal.length < 2) return null;
  const holder = soleHolder(state, penalty);
  if (!holder || holder.seat === seat || holder.taken < MOON_DEFEND_AT) return null;
  return defend(state, seat, legal, penalty, holder.seat);
}

/**
 * The discard that gives up least against `shooter`: a seat that runs out of
 * winners has to lead something small at the end, and whoever kept a card of
 * that suit takes the trick and the points thrown on it. So a card of a suit
 * the shooter has shown out of goes first (it can never take a trick from
 * them), then the lowest card of the seat's longest suit, and a suit is not
 * emptied while another has a card to spare.
 */
function spareCard(state: HandState, seat: SeatIndex, free: readonly Card[], shooter: SeatIndex): Card {
  const shownOut = new Set<string>();
  const tricks = state.phase.kind === 'playing' ? [...state.completedTricks, state.phase.trick] : state.completedTricks;
  for (const t of tricks) {
    const played = t.plays.find((p) => p.seat === shooter);
    if (played && t.leadSuit !== null && played.card.suit !== t.leadSuit) shownOut.add(t.leadSuit);
  }
  const dead = free.filter((c) => shownOut.has(c.suit));
  if (dead.length > 0) return [...dead].sort(byRankDesc)[0]!;
  const held = (c: Card): number => state.hands[seat].filter((h) => h.suit === c.suit).length;
  return [...free].sort((a, b) => held(b) - held(a) || a.rank - b.rank)[0]!;
}

function attack(state: HandState, seat: SeatIndex, legal: readonly Card[], penalty: Penalty): Card | null {
  if (state.phase.kind !== 'playing') return null;
  const trick = state.phase.trick;
  const boss = bossTest(state, seat);
  if (trick.plays.length === 0) {
    // Cash the sure tricks, the side suits before the point cards: every
    // round of a side suit is a chance for the others to throw their points in.
    const bosses = legal.filter(boss);
    const side = bosses.filter((c) => penalty(c) === 0);
    if (side.length > 0) return [...side].sort(byRankDesc)[0]!;
    if (bosses.length > 0) return [...bosses].sort(byRankDesc)[0]!;
    return null;
  }
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  if (winners.length === 0) return null;
  const last = trick.plays.length === state.hands.filter((h, s) => s === seat || h.length > 0).length - 1;
  return [...winners].sort(last ? byRankAsc : byRankDesc)[0]!;
}

function defend(state: HandState, seat: SeatIndex, legal: readonly Card[], penalty: Penalty, shooter: SeatIndex): Card | null {
  if (state.phase.kind !== 'playing') return null;
  const trick = state.phase.trick;
  const plays = trick.plays;
  if (plays.length === 0) {
    // A boss point card of the small kind (a top heart): it takes its own trick, and a point with it.
    const boss = bossTest(state, seat);
    const stoppers = legal.filter((c) => penalty(c) === 1 && boss(c));
    return stoppers.length > 0 ? [...stoppers].sort(byRankAsc)[0]! : null;
  }
  const shooterPlayed = plays.some((p) => p.seat === shooter);
  const shooterWinning = determineWinner(plays, trick.leadSuit, null) === shooter;
  const onTable = sum(plays.map((p) => p.card), penalty);
  const following = legal.some((c) => c.suit === trick.leadSuit);

  if (!following) {
    // The shooter cannot take this trick: the dearest card goes on it, and the moon is over.
    if (shooterPlayed && !shooterWinning) {
      const points = legal.filter((c) => penalty(c) > 0);
      return points.length > 0 ? [...points].sort((a, b) => penalty(b) - penalty(a) || b.rank - a.rank)[0]! : null;
    }
    // The shooter holds it or may yet: no points, a harmless card that stops nothing instead.
    const free = legal.filter((c) => penalty(c) === 0);
    if (free.length > 0) return spareCard(state, seat, free, shooter);
    return [...legal].sort((a, b) => penalty(a) - penalty(b) || a.rank - b.rank)[0]!;
  }

  const winners = legal.filter((c) => wouldWin(c, trick, null));
  const losers = legal.filter((c) => !wouldWin(c, trick, null));
  // Taking a trick with a point in it ends the attempt. Worth a few points always, and the
  // big cards too against a shooter who already holds half the hand.
  const cost = (c: Card): number => onTable + penalty(c);
  const affordable = winners.filter((c) => cost(c) > 0 && (cost(c) < 5 || 2 * sum(state.wonCards[shooter], penalty) >= handTotal(penalty)));
  if (affordable.length > 0) {
    // After the shooter has played, the cheapest card that wins; before, the highest, to hold up.
    return [...affordable].sort((a, b) => penalty(a) - penalty(b) || (shooterPlayed ? a.rank - b.rank : b.rank - a.rank))[0]!;
  }
  if (shooterPlayed && !shooterWinning) return null; // somebody else is taking it: play as usual
  // Under the shooter's card: the lowest harmless card, keeping the high ones to stop a later trick.
  if (losers.length > 0) return [...losers].sort((a, b) => penalty(a) - penalty(b) || a.rank - b.rank)[0]!;
  return null;
}

// ─── The moon, planned ──────────────────────────────────────────────────────
//
// `moonCard` above is the standard bot's moon: it goes on once half the
// points are already its own. The expert plans one from the deal: the search
// bots play the hand out with this seat shooting (`shooterCard` as its
// policy, the other seats defending as above) and with it playing as usual,
// on the same sampled deals, and shoot when that is worth more
// (forecaster.ts). How much more is the seat's nerve (`moonThreshold`).

/** No other seat holds a point yet: this seat could still take them all. */
export function moonOpenFor(state: HandState, seat: SeatIndex, penalty: Penalty): boolean {
  for (let s = 0; s < state.wonCards.length; s++) {
    if (s !== seat && sum(state.wonCards[s as SeatIndex] ?? [], penalty) > 0) return false;
  }
  return true;
}

/**
 * The card of a seat that is going for every point, or null when the attempt
 * is over (another seat holds a point, or is about to take one this seat
 * cannot stop) and the ordinary play should stand.
 *
 * Leading: the sure tricks, side suits before hearts, so the points fall on
 * tricks that are already won; with none, the top of the longest suit.
 * Following: a card that wins, the highest unless it plays last; with none
 * and no point on the table, the lowest harmless card.
 */
export function shooterCard(state: HandState, seat: SeatIndex, legal: readonly Card[], penalty: Penalty): Card | null {
  if (state.phase.kind !== 'playing' || legal.length === 0) return null;
  if (!moonOpenFor(state, seat, penalty)) return null;
  const trick = state.phase.trick;
  const hand = state.hands[seat];
  if (trick.plays.length === 0) {
    const boss = bossTest(state, seat);
    const bosses = legal.filter(boss);
    const side = bosses.filter((c) => penalty(c) === 0);
    // The longest side suit first: its small cards become winners once the others run out.
    const len = (c: Card): number => hand.filter((h) => h.suit === c.suit).length;
    if (side.length > 0) return [...side].sort((a, b) => len(b) - len(a) || b.rank - a.rank)[0]!;
    if (bosses.length > 0) return [...bosses].sort(byRankDesc)[0]!;
    const free = legal.filter((c) => penalty(c) <= 1);
    return [...(free.length > 0 ? free : legal)].sort((a, b) => len(b) - len(a) || b.rank - a.rank)[0]!;
  }
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  if (winners.length > 0) {
    const last = trick.plays.length === state.hands.filter((h, s) => s === seat || h.length > 0).length - 1;
    return [...winners].sort(last ? byRankAsc : byRankDesc)[0]!;
  }
  // This trick is somebody else's. A point on it, or only points to throw, ends the attempt.
  if (sum(trick.plays.map((p) => p.card), penalty) > 0) return null;
  const free = legal.filter((c) => penalty(c) === 0);
  return free.length > 0 ? [...free].sort(byRankAsc)[0]! : null;
}

/** The pass of a seat that means to shoot: its lowest cards, low hearts first; the high ones stay. */
export function shooterPass(hand: readonly Card[], size: number, penalty: Penalty): readonly Card[] {
  return [...hand]
    .filter((c) => penalty(c) <= 1)
    .sort((a, b) => a.rank - b.rank || penalty(b) - penalty(a))
    .slice(0, size);
}

/** Standard errors of paired gain a planned moon needs over the ordinary play, at neutral nerve. */
export const MOON_PLAN_Z = 1.5;
/** How far one full step of nerve moves that bar. */
export const MOON_PLAN_NERVE = 1;

/**
 * The bar a planned moon has to clear, in standard errors of its mean gain
 * over the ordinary play on the same deals. A bold seat (nerve +1) shoots on
 * a thinner showing, a cautious one (−1) wants it plain. A nerve of −Infinity
 * never plans one: the control `bench/moon-plan.ts` measures against.
 */
export const moonThreshold = (nerve = 0): number =>
  nerve === -Infinity ? Infinity : MOON_PLAN_Z - MOON_PLAN_NERVE * Math.max(-1, Math.min(1, nerve));
