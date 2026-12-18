// Under the Rose, the paper test's reader: what an onlooker believes each seat
// bid, from the open cards and the cards played, and a driver that plays one
// hand with the search player in every chair while the reader watches.
//
// The belief is public: it uses nothing a spectator could not see. It starts
// from the make rates anyone can work out from the open hands (`rosePrior`),
// and after each card asks, of every bid the seat might have sealed, how good
// that card was for a player wanting that number (`cardValues`), then shifts
// weight toward the numbers the card suits (`observe`). It is the search
// player turned around, so it reads that player about as well as it can be
// read; a person may be easier or harder.
//
// Calls are scored here as if made, and change nothing: no seal is broken and
// no weight is struck. That keeps the reader's accuracy by trick a clean
// number, at the price of ignoring what a broken seal does to the play.
//
// Not a bot at the table: see modules/underTheRose.ts.

import type { PRNG } from '../core/types.js';
import { roseScore, roseStake } from '../modules/underTheRose.js';
import { cardValues, cloneRose, roseLegal, rosePlayCard, type RoseBelief, type RoseBids, type RosePos } from './rosePlay.js';

export interface RoseOptions {
  /** Play-outs a candidate card when a seat chooses. */
  readonly playSamples: number;
  /** Play-outs a candidate card when the reader weighs a bid. */
  readonly readSamples: number;
  /** How sharply the reader expects a seat to prefer the better card. */
  readonly beta: number;
  /** The share of random cards in every play-out. */
  readonly eps: number;
  /** The first trick a call may be made at the lead to. */
  readonly firstCall: number;
  /** The weight a seat's top guess must pass before it calls. */
  readonly callAt: number;
  /**
   * Disguise: among cards worth within this much of its best (in chance of
   * making its bid), a seat plays the one that leaves the reader's weight on
   * its true bid lowest. 0: it plays its best card and hides nothing.
   */
  readonly disguise: number;
}

export const ROSE_DEFAULTS: RoseOptions = { playSamples: 16, readSamples: 8, beta: 8, eps: 0.1, firstCall: 2, callAt: 0.6, disguise: 0 };

/**
 * The bid a seat seals when it does not seal its natural bid: the odd bid
 * (the better neighbour) two times in three, the other neighbour otherwise.
 * `x` is a number in [0, 1).
 */
export function strayBid(bids: RoseBids, seat: number, x: number): number {
  const n = bids.natural[seat]!;
  const odd = bids.odd[seat]!;
  const other = 2 * n - odd;
  return x < 2 / 3 || other < 0 || other >= bids.rates[seat]!.length ? odd : other;
}

/**
 * The belief before a card is played, for a table where a seat strays from
 * its natural bid `stray` of the time (as `strayBid` does): the reader is
 * told the table's habit, which is the most a reader can know before play.
 * Every other number keeps a small floor.
 */
export function rosePrior(bids: RoseBids, stray: number, floor = 0.01): RoseBelief {
  return bids.rates.map((rates, s) => {
    const w = rates.map(() => floor);
    w[bids.natural[s]!]! += 1 - stray;
    w[strayBid(bids, s, 0)]! += (stray * 2) / 3;
    w[strayBid(bids, s, 0.9)]! += stray / 3;
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x / sum);
  });
}

/** The bid a belief thinks likeliest for a seat, and its weight. */
export function topGuess(weights: readonly number[]): { readonly bid: number; readonly weight: number } {
  let bid = 0;
  weights.forEach((w, b) => {
    if (w > weights[bid]!) bid = b;
  });
  return { bid, weight: weights[bid]! };
}

/**
 * The belief after the seat on turn in `p` plays `card`. A card the seat had
 * no choice about says nothing. Bids already under half a percent are left
 * where they are.
 */
export function observe(belief: RoseBelief, p: RosePos, card: number, opts: RoseOptions, rng: PRNG): RoseBelief {
  const legal = roseLegal(p, p.turn);
  if (legal.length < 2) return belief;
  const at = legal.indexOf(card);
  if (at < 0) throw new Error('observe: the card played was not legal');
  const flat = 1 / legal.length;
  const next = belief[p.turn]!.map((w, bid) => {
    if (w < 0.005) return w * flat;
    const values = cardValues(p, bid, belief, opts.readSamples, rng, opts.eps, legal);
    const peak = Math.max(...values);
    const e = values.map((v) => Math.exp(opts.beta * (v - peak)));
    const sum = e.reduce((a, b) => a + b, 0);
    // A tenth of the time a seat is taken to play anything: no single card proves a bid impossible.
    return w * (0.9 * (e[at]! / sum) + 0.1 * flat);
  });
  const total = next.reduce((a, b) => a + b, 0);
  return belief.map((w, s) => (s === p.turn ? next.map((x) => x / total) : w));
}

/** The reader's view of one seat at the lead to one trick. */
export interface RoseRead {
  readonly trick: number;
  readonly seat: number;
  /** Was the likeliest bid the true one? */
  readonly right: boolean;
  /** The weight on the likeliest bid, and on the true one. */
  readonly top: number;
  readonly truth: number;
}

/** The best call open to the leader at the lead to one trick. */
export interface RoseLead {
  readonly trick: number;
  readonly leader: number;
  readonly target: number;
  readonly right: boolean;
  readonly weight: number;
}

export interface RoseHand {
  readonly won: readonly number[];
  /** Each seat's score for its bid, calls apart. */
  readonly scores: readonly number[];
  /** Each seat's points from its one call, had it called the first time its top guess passed `callAt` (0: never called). */
  readonly callPoints: readonly number[];
  readonly reads: readonly RoseRead[];
  readonly leads: readonly RoseLead[];
  /** Cards chosen from two or more. */
  readonly decisions: number;
  /** The cards as played, seat by seat, for a test to replay. */
  readonly plays: readonly { readonly seat: number; readonly card: number }[];
}

/**
 * Play one hand from `start`: every seat is the search player, holding its own
 * bid from `bids` and the public belief about the rest. `playRng` feeds the
 * seats' own searches and `readRng` the reader's, so that what the reader does
 * never changes what a seat plays.
 */
export function playRoseHand(
  start: RosePos,
  bids: readonly number[],
  prior: RoseBelief,
  opts: RoseOptions,
  playRng: PRNG,
  readRng: PRNG,
): RoseHand {
  const p = cloneRose(start);
  const cards = p.left;
  let belief = prior;
  const reads: RoseRead[] = [];
  const leads: RoseLead[] = [];
  const plays: { seat: number; card: number }[] = [];
  const callPoints = new Array<number>(p.seats).fill(0);
  const called = new Array<boolean>(p.seats).fill(false);
  let decisions = 0;
  while (p.left > 0) {
    const seat = p.turn;
    if (p.trick.length === 0) {
      const trick = cards - p.left + 1;
      let best: RoseLead | null = null;
      for (let s = 0; s < p.seats; s++) {
        const guess = topGuess(belief[s]!);
        const right = guess.bid === bids[s];
        reads.push({ trick, seat: s, right, top: guess.weight, truth: belief[s]![bids[s]!]! });
        if (s !== seat && (best === null || guess.weight > best.weight)) best = { trick, leader: seat, target: s, right, weight: guess.weight };
      }
      if (best !== null) {
        leads.push(best);
        const stake = roseStake(trick, cards, opts.firstCall);
        if (stake > 0 && !called[seat] && best.weight > opts.callAt) {
          called[seat] = true;
          callPoints[seat] = best.right ? stake : -stake;
        }
      }
    }
    const legal = roseLegal(p, seat);
    let card = legal[0]!;
    if (legal.length > 1) {
      decisions++;
      const values = cardValues(p, bids[seat]!, belief, opts.playSamples, playRng, opts.eps, legal);
      let at = 0;
      values.forEach((v, i) => {
        if (v > values[at]!) at = i;
      });
      card = legal[at]!;
      if (opts.disguise > 0) {
        // The seat runs the public reader on itself: it knows what an onlooker would make of each card.
        let shown = Infinity;
        values.forEach((v, i) => {
          if (v < values[at]! - opts.disguise) return;
          const after = observe(belief, p, legal[i]!, opts, playRng)[seat]![bids[seat]!]!;
          if (after < shown) {
            shown = after;
            card = legal[i]!;
          }
        });
      }
      belief = observe(belief, p, card, opts, readRng);
    }
    plays.push({ seat, card });
    rosePlayCard(p, card);
  }
  return { won: p.won, scores: p.won.map((w, s) => roseScore(bids[s]!, w)), callPoints, reads, leads, decisions, plays };
}
