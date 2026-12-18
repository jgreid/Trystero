// Under the Rose, the paper test's player: open cards on bit masks, a rule
// player that plays toward an exact bid, and a play-out search over it.
//
// Every hand is face up, so a position is complete: four suit masks a seat,
// the trump, the trick so far, the tricks taken. What a seat does not know is
// what the others bid. The rule player (`ruleCard`) decides one thing, whether
// it wants the trick, and then picks the card the open hands say is best for
// that. The search (`cardValues`) tries each legal card and plays the hand out
// many times with the rule player in every chair, the other seats' bids drawn
// from a belief; a card's value is how often the seat then makes its own bid.
//
// A seat is handed its own bid and a belief about the others, never their
// bids: that is the whole game, and tests/underTheRose.test.ts holds the hand
// driver to it. The trick rules here are a second copy of the engine's
// (follow suit, highest trump or highest of the suit led); the same test
// checks them against modules/trickWinner.ts.
//
// The bot at the table (bots/roseBot.ts) is built on this.

import type { Card, PRNG } from '../core/types.js';

export const ROSE_SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;

/** A card as a number: suit × 13 + (rank − 2). */
export const roseCard = (c: Card): number => {
  const s = ROSE_SUITS.indexOf(c.suit as (typeof ROSE_SUITS)[number]);
  if (s < 0 || typeof c.rank !== 'number') throw new Error(`roseCard: ${c.id} is not a plain card`);
  return s * 13 + (c.rank - 2);
};
const suitOf = (c: number): number => (c / 13) | 0;
const rankOf = (c: number): number => c % 13;
const top = (mask: number): number => 31 - Math.clz32(mask);

/** An open position. Indexing is by construction in range: `hands` holds seats × 4 masks, `won` a count a seat. */
export interface RosePos {
  readonly seats: number;
  readonly trump: number;
  /** Suit masks, seat × 4 + suit; bit r is the card of rank r + 2. */
  hands: number[];
  won: number[];
  leader: number;
  turn: number;
  /** The cards on the table, the leader's first. */
  trick: number[];
  /** Tricks not yet finished, the one in progress included. */
  left: number;
}

export function rosePos(hands: readonly (readonly Card[])[], trumpSuit: Card['suit'], leader: number): RosePos {
  const seats = hands.length;
  const masks = new Array<number>(seats * 4).fill(0);
  hands.forEach((hand, s) => {
    for (const c of hand) {
      const n = roseCard(c);
      masks[s * 4 + suitOf(n)]! |= 1 << rankOf(n);
    }
  });
  const trump = ROSE_SUITS.indexOf(trumpSuit as (typeof ROSE_SUITS)[number]);
  if (trump < 0) throw new Error('rosePos: no trump suit');
  return { seats, trump, hands: masks, won: new Array<number>(seats).fill(0), leader, turn: leader, trick: [], left: hands[0]!.length };
}

export const cloneRose = (p: RosePos): RosePos => ({ ...p, hands: p.hands.slice(), won: p.won.slice(), trick: p.trick.slice() });

const mask = (p: RosePos, seat: number, suit: number): number => p.hands[seat * 4 + suit]!;

/** The cards `seat` may play now: the suit led if it holds one, else anything. */
export function roseLegal(p: RosePos, seat: number): number[] {
  const out: number[] = [];
  const led = p.trick.length > 0 ? suitOf(p.trick[0]!) : -1;
  const follow = led >= 0 && mask(p, seat, led) !== 0;
  for (let s = 0; s < 4; s++) {
    if (follow && s !== led) continue;
    let m = mask(p, seat, s);
    while (m !== 0) {
      const r = top(m);
      out.push(s * 13 + r);
      m &= ~(1 << r);
    }
  }
  return out;
}

/** Does `c` beat `best`, the card winning the trick so far? (`best` is of the suit led, or a trump.) */
const beats = (c: number, best: number, trump: number): boolean =>
  suitOf(c) === suitOf(best) ? rankOf(c) > rankOf(best) : suitOf(c) === trump;

/** The card winning the trick so far. */
function winning(p: RosePos): number {
  let best = p.trick[0]!;
  for (let i = 1; i < p.trick.length; i++) if (beats(p.trick[i]!, best, p.trump)) best = p.trick[i]!;
  return best;
}

/** Could `seat`, playing after it, beat `best` in a trick led in `led`? It must follow suit if it can. */
function canBeat(p: RosePos, seat: number, best: number, led: number): boolean {
  const inLed = mask(p, seat, led);
  if (inLed !== 0) return suitOf(best) === led && top(inLed) > rankOf(best);
  const trumps = mask(p, seat, p.trump);
  if (trumps === 0) return false;
  return suitOf(best) === p.trump ? top(trumps) > rankOf(best) : true;
}

/** Play `c` for the seat on turn, and gather the trick when it is the last card of it. */
export function rosePlayCard(p: RosePos, c: number): void {
  p.hands[p.turn * 4 + suitOf(c)]! &= ~(1 << rankOf(c));
  p.trick.push(c);
  if (p.trick.length < p.seats) {
    p.turn = (p.turn + 1) % p.seats;
    return;
  }
  let at = 0;
  for (let i = 1; i < p.seats; i++) if (beats(p.trick[i]!, p.trick[at]!, p.trump)) at = i;
  const winner = (p.leader + at) % p.seats;
  p.won[winner]!++;
  p.leader = winner;
  p.turn = winner;
  p.trick = [];
  p.left--;
}

/**
 * The rule player's card for the seat on turn, which bid `bid`.
 *
 * It wants the trick when it still needs every trick left, when it needs some
 * and holds a card nobody can beat, or when it needs at least half of what is
 * left; it wants to lose it when it has its bid (or is already over). Wanting
 * it, it plays the cheapest card the fewest later seats can beat; not wanting
 * it, the most dangerous card that loses, or failing that the card likeliest
 * to be overtaken.
 */
export function ruleCard(p: RosePos, bid: number, legal: readonly number[] = roseLegal(p, p.turn)): number {
  if (legal.length === 1) return legal[0]!;
  const seat = p.turn;
  const leading = p.trick.length === 0;
  const best = leading ? -1 : winning(p);
  const led = leading ? -1 : suitOf(p.trick[0]!);
  // For each card: does it win as things stand, and how many seats still to play could beat it.
  const wins: boolean[] = [];
  const threats: number[] = [];
  let sure = false;
  for (const c of legal) {
    const w = leading || beats(c, best, p.trump);
    let n = 0;
    if (w) {
      const suit = leading ? suitOf(c) : led;
      for (let i = p.trick.length + 1; i < p.seats; i++) if (canBeat(p, (p.leader + i) % p.seats, c, suit)) n++;
    }
    wins.push(w);
    threats.push(n);
    if (w && n === 0) sure = true;
  }
  const need = bid - p.won[seat]!;
  const want = need > 0 && (need >= p.left || sure || need * 2 >= p.left);
  // A card's danger: how likely it is to take a trick later. Trumps above plain cards.
  const danger = (c: number): number => rankOf(c) + (suitOf(c) === p.trump ? 13 : 0);
  let pick = legal[0]!;
  let key = -Infinity;
  legal.forEach((c, i) => {
    let k: number;
    if (want) {
      // Winning cards first, the safest of them, then the cheapest; with none, throw the least useful card.
      k = wins[i] ? 1000 - threats[i]! * 100 - danger(c) : -danger(c);
    } else if (!wins[i]) {
      // A loser: shed the most dangerous.
      k = 1000 + danger(c);
    } else {
      // Forced to head the trick: the card most seats can overtake; if none can, shed the biggest.
      k = threats[i]! * 100 + (threats[i] === 0 ? danger(c) : -danger(c));
    }
    if (k > key) {
      key = k;
      pick = c;
    }
  });
  return pick;
}

/** Play the hand out from `p` (changed in place) with the rule player in every chair; `eps` of the cards are random. */
export function rosePlayout(p: RosePos, bids: readonly number[], rng: PRNG, eps: number): void {
  while (p.left > 0) {
    const legal = roseLegal(p, p.turn);
    const c = legal.length > 1 && eps > 0 && rng.next() < eps ? legal[rng.nextInt(legal.length)]! : ruleCard(p, bids[p.turn]!, legal);
    rosePlayCard(p, c);
  }
}

/** A belief: for each seat, a weight on each bid from 0 to the hand size, summing to 1. */
export type RoseBelief = readonly (readonly number[])[];

/** Draw one bid from a seat's weights. */
export function drawBid(weights: readonly number[], rng: PRNG): number {
  let x = rng.next();
  for (let b = 0; b < weights.length; b++) {
    x -= weights[b]!;
    if (x < 0) return b;
  }
  return weights.length - 1;
}

/** What a finished play-out is worth to a seat that bid `bid`: 1 for making it, less a little for each trick off. */
const worth = (won: number, bid: number): number => (won === bid ? 1 : -0.02 * Math.abs(won - bid));

/**
 * The value of each legal card to the seat on turn, which bid `bid`: over
 * `samples` play-outs, with the other seats' bids drawn from `belief`, how
 * often the seat makes its bid. Returned in the order of `legal`.
 */
export function cardValues(
  p: RosePos,
  bid: number,
  belief: RoseBelief,
  samples: number,
  rng: PRNG,
  eps: number,
  legal: readonly number[] = roseLegal(p, p.turn),
): number[] {
  const seat = p.turn;
  const values = new Array<number>(legal.length).fill(0);
  const bids = new Array<number>(p.seats).fill(0);
  for (let k = 0; k < samples; k++) {
    // One draw of the other seats' bids serves every candidate card.
    for (let s = 0; s < p.seats; s++) bids[s] = s === seat ? bid : drawBid(belief[s]!, rng);
    for (let i = 0; i < legal.length; i++) {
      const q = cloneRose(p);
      rosePlayCard(q, legal[i]!);
      rosePlayout(q, bids, rng, eps);
      values[i]! += worth(q.won[seat]!, bid);
    }
  }
  return values.map((v) => v / samples);
}

/** How often `seat` makes each bid from 0 up, with the rule player in every chair and the others bidding `others`. */
export function bidRates(p: RosePos, seat: number, others: readonly number[], samples: number, rng: PRNG, eps: number): number[] {
  const bids = others.slice();
  const rates: number[] = [];
  for (let b = 0; b <= p.left; b++) {
    bids[seat] = b;
    let made = 0;
    for (let k = 0; k < samples; k++) {
      const q = cloneRose(p);
      rosePlayout(q, bids, rng, eps);
      if (q.won[seat] === b) made++;
    }
    rates.push(made / samples);
  }
  return rates;
}

/** The bid that scores most on average at these rates (10 and a point a trick for making it). */
export function bestBid(rates: readonly number[]): number {
  let best = 0;
  rates.forEach((r, b) => {
    if (r * (10 + b) > rates[best]! * (10 + best)) best = b;
  });
  return best;
}

export interface RoseBids {
  /** Each seat's make rate at every bid, as anyone can work out from the open cards. */
  readonly rates: readonly (readonly number[])[];
  /** The natural bid: the one that scores most on those rates. */
  readonly natural: readonly number[];
  /** The odd bid: the better of one more and one fewer. */
  readonly odd: readonly number[];
}

/**
 * Every seat's natural bid, from the open cards alone. A first guess at each
 * (the cards nobody could beat if led now), then two rounds in which each seat
 * is rated against the others' bids from the round before.
 */
export function roseBids(p: RosePos, samples: number, rng: PRNG, eps: number): RoseBids {
  let guess: number[] = [];
  for (let s = 0; s < p.seats; s++) {
    let boss = 0;
    for (let suit = 0; suit < 4; suit++) {
      let m = mask(p, s, suit);
      while (m !== 0) {
        const r = top(m);
        m &= ~(1 << r);
        let beaten = false;
        for (let t = 0; t < p.seats && !beaten; t++) if (t !== s && canBeat(p, t, suit * 13 + r, suit)) beaten = true;
        if (!beaten) boss++;
      }
    }
    guess.push(boss);
  }
  let rates: number[][] = [];
  for (let round = 0; round < 2; round++) {
    rates = guess.map((_, s) => bidRates(p, s, guess, samples, rng, eps));
    guess = rates.map((r) => bestBid(r));
  }
  const odd = rates.map((r, s) => {
    const n = guess[s]!;
    const up = n + 1 < r.length ? r[n + 1]! * (11 + n) : -1;
    const down = n > 0 ? r[n - 1]! * (9 + n) : -1;
    return up >= down ? n + 1 : n - 1;
  });
  return { rates, natural: guess, odd };
}
