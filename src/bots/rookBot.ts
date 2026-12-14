// Rook: the bid, the nest, the trump colour named and the card play shared by
// every bot but the Novice (the Forecaster and Strategist search over the
// card play). Loaded as a bot kit (botKits.ts).
//
// The bid: what the side should take in counters if this hand wins the bid
// and names its best colour, a linear model of the nine cards dealt (trump
// length and top trumps, the bird, side fourteens, short colours) fitted to
// play by bench/rook-calibrate.ts. A seat bids one step at a time up to that
// expectation less a margin for the spread, and reads the match scores: it
// reaches for a bid that would take its side out, and against one that would
// take the other side out.
//
// The nest: the bidder keeps its trumps and its side fourteens, throws short
// colours whole so as to trump them, and lays loose tens and fives away: the
// bidder usually wins the last trick, and the nest with it.
//
// The play is about the counters (fives, tens, fourteens and the bird) and
// the last trick: cash a fourteen before it is trumped, draw trumps as the
// bidder, give counters to a trick partner is winning and nothing to one the
// other side wins, and keep a trump for the end.

import type { Call, Card, CardRanking, Play, SeatIndex, StandardSuit, Suit, TrumpCall } from '../core/types.js';
import { STANDARD_SUITS, isStandardSuit, partnerOf, rankingOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { buildDeck } from '../modules/deck.js';
import { computeTableMemory } from '../modules/memory.js';
import { ROOK_LOW, ROOK_RANKING, counterValue, isRook } from '../modules/rook.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import type { BotContext } from './types.js';

// ─── The hand's worth ───────────────────────────────────────────────────────

export const ROOK_FEATURES = [
  'trumps', 'the Rook', '14 of trumps', '13 of trumps', '12 of trumps',
  'side 14s', 'side 13s under their 14', 'voids', 'singletons',
] as const;

/** What the model reads from the nine cards dealt, with `trump` as trumps. The bird counts as a trump. */
export function handFeatures(hand: readonly Card[], trump: StandardSuit): number[] {
  const bird = hand.some(isRook) ? 1 : 0;
  const has = (suit: Suit, rank: number): boolean => hand.some((c) => c.suit === suit && c.rank === rank);
  let side14 = 0, side13 = 0, voids = 0, singletons = 0;
  for (const s of STANDARD_SUITS) {
    if (s === trump) continue;
    const n = hand.filter((c) => c.suit === s).length;
    if (has(s, 14)) side14++;
    if (has(s, 14) && has(s, 13)) side13++;
    if (n === 0) voids++;
    if (n === 1) singletons++;
  }
  return [
    hand.filter((c) => c.suit === trump).length + bird,
    bird,
    has(trump, 14) ? 1 : 0,
    has(trump, 13) ? 1 : 0,
    has(trump, 12) ? 1 : 0,
    side14,
    side13,
    voids,
    singletons,
  ];
}

export interface RookModel {
  /** The bidding side's counters ≈ intercept + weights · features. */
  readonly intercept: number;
  readonly weights: readonly number[];
  /** The spread of the result about that. */
  readonly sd: number;
}

/** Fitted by bench/rook-calibrate.ts (see lab/bot-experiments.md). */
export const ROOK_MODEL: RookModel = {
  intercept: 70.1,
  weights: [1.6, 17.8, 4.3, 0.7, 0.5, 4.4, 1.9, 3.5, 1.4],
  sd: 21.6,
};

const dot = (w: readonly number[], x: readonly number[]): number => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);

/** What the side expects to take if this hand wins the bid and names `trump`. */
export function expectedAsBidder(hand: readonly Card[], trump: StandardSuit, model: RookModel = ROOK_MODEL): number {
  return model.intercept + dot(model.weights, handFeatures(hand, trump));
}

/** The colour this hand would name, and what it expects from it. */
export function bestTrump(hand: readonly Card[], model: RookModel = ROOK_MODEL): { readonly suit: StandardSuit; readonly expected: number } {
  let best: { suit: StandardSuit; expected: number } = { suit: 'spades', expected: -Infinity };
  for (const suit of STANDARD_SUITS) {
    const expected = expectedAsBidder(hand, suit, model);
    if (expected > best.expected) best = { suit, expected };
  }
  return best;
}

// ─── The bid ────────────────────────────────────────────────────────────────

export interface RookBidParams {
  /** How many spreads below its expectation a hand stops bidding. */
  readonly caution: number;
  /** Extra expectation, in points, needed to bid over partner. */
  readonly overPartner: number;
  /**
   * The match in the bid, in spreads a hand bids further when the hand
   * carries the match scores (`HandState.standing`): `goOut` when making
   * this bid would take the side to the target, `block` when the other side
   * holds, or could take at the least bid, a contract that would take it
   * there (the bid is theirs to make unless it is taken from them).
   */
  readonly goOut: number;
  readonly block: number;
}
export const DEFAULT_ROOK_BID: RookBidParams = { caution: -0.45, overPartner: 30, goOut: 0.3, block: 0.5 };

export function makeRookBidder(params: RookBidParams = DEFAULT_ROOK_BID, model: RookModel = ROOK_MODEL): (ctx: BotContext) => Call {
  return ({ state, def, seat }) => {
    const pass: Call = { kind: 'pass' };
    if (state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return pass;
    const side = def.partnerships[0].includes(seat) ? 0 : 1;
    const legal = protocolLegalCalls(def.auction, state.phase, side, def.partnerships, state.houseRules);
    const lowest = legal.find((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    if (!lowest) return pass;
    // The stuck dealer: 70, the only call there is.
    if (!legal.some((c) => c.kind === 'pass')) return lowest;
    const { expected } = bestTrump(state.hands[seat] ?? [], model);
    const sb = state.phase.standingBid;
    const partnerHolds = sb?.by === partnerOf(seat);
    let reach = 0;
    const standing = state.standing;
    if (standing) {
      const ours = standing.scores[seat];
      const theirs = standing.scores[(seat + 1) % 4] ?? 0;
      if (ours + lowest.level >= standing.target) reach += params.goOut;
      const theirBid = sb && !partnerHolds ? sb.level : sb ? null : lowest.level;
      if (theirBid !== null && theirs + theirBid >= standing.target) reach += params.block;
    }
    const limit = expected - (params.caution - reach) * model.sd - (partnerHolds ? params.overPartner : 0);
    return lowest.level <= limit ? lowest : pass;
  };
}

export const rookCall: (ctx: BotContext) => Call = makeRookBidder();

// ─── The nest and the trump named ───────────────────────────────────────────

/** How good a colour is to name from the cards in hand: its length first, then its top cards. */
function nameStrength(hand: readonly Card[], suit: StandardSuit): number {
  return hand.filter((c) => c.suit === suit).reduce((a, c) => a + 20 + c.rank, 0);
}

/** The colour to name from the cards held (fourteen with the nest, nine after it). */
export function colourToName(hand: readonly Card[]): StandardSuit {
  return [...STANDARD_SUITS].sort((a, b) => nameStrength(hand, b) - nameStrength(hand, a))[0]!;
}

/** What to keep when laying five away: higher keeps. */
function keepValue(hand: readonly Card[], card: Card, trump: StandardSuit, low: boolean): number {
  // The bird is a trump; under "Rook low" it is twenty points that cannot win a trick, safest in the nest.
  if (isRook(card)) return low ? -50 : 1000;
  if (card.suit === trump) return 500 + card.rank;
  const same = hand.filter((c) => c.suit === card.suit);
  const top = same.some((c) => c.rank === 14);
  if (card.rank === 14) return 300;
  if (card.rank === 13 && top) return 200;
  // A loose ten or five is a gift to the other side's fourteen: into the nest first.
  if (counterValue(card) > 0) return -counterValue(card);
  // Short colours go whole, the low cards of a long one after them.
  return same.length * 10 + card.rank;
}

/** The bidder's turn after the auction: five discards, then the trump colour. */
export function rookTrumpCall({ state, seat }: BotContext): TrumpCall {
  const legal = legalTrumpCalls(state, seat);
  const first = legal[0];
  if (!first) throw new Error('rookTrumpCall: not this seat\'s call');
  if (state.phase.kind !== 'trumpSelection') return first;
  const hand = state.hands[seat] ?? [];
  const suit = colourToName(hand);
  if (state.phase.awaitingDiscard) {
    const low = state.houseRules?.[ROOK_LOW] === true;
    const card = [...hand].sort((a, b) => keepValue(hand, a, suit, low) - keepValue(hand, b, suit, low))[0]!;
    return { kind: 'discard', card };
  }
  return legal.find((c) => c.kind === 'name' && c.suit === suit) ?? first;
}

// ─── The play ───────────────────────────────────────────────────────────────

const sameSide = (a: SeatIndex, b: SeatIndex) => a === b || partnerOf(a) === b;

export function rookCard(ctx: BotContext, legal: readonly Card[]): Card {
  const { state, def, seat } = ctx;
  const first = legal[0]!;
  if (state.phase.kind !== 'playing') return first;
  const hand = state.hands[seat] ?? [];
  const trump = state.trump.suit;
  const ranking: CardRanking = def.rankingFor ? rankingOf(def, state) : ROOK_RANKING;
  const suitOf = (c: Card): Suit => ranking.effectiveSuit(c, trump);
  const value = (c: Card): number => ranking.rankValue(c, trump);
  const points = counterValue;
  const plays = state.phase.trick.plays;
  const lead = state.phase.trick.leadSuit;

  // What is still out: the pack less what has been played and what I hold.
  // (The five in the nest are among them, unseen by all but the bidder.)
  const seen = new Set<string>();
  for (const t of state.completedTricks) for (const p of t.plays) seen.add(p.card.id);
  for (const p of plays) seen.add(p.card.id);
  for (const c of hand) seen.add(c.id);
  if (state.contract?.declarer === seat) for (const c of state.kitty ?? []) seen.add(c.id);
  const out = buildDeck(def.deck).filter((c) => !seen.has(c.id));
  const outIn = (suit: Suit): Card[] => out.filter((c) => suitOf(c) === suit);
  const outAbove = (card: Card): number => outIn(suitOf(card)).filter((c) => value(c) > value(card)).length;
  const trumpsOut = trump === null ? 0 : outIn(trump).length;

  const voids = computeTableMemory(state, ranking).voids;
  const isVoid = (s: SeatIndex, suit: Suit): boolean => isStandardSuit(suit) && voids[s]?.[suit] === true;
  const foes = ([1, 3] as const).map((k) => ((seat + k) % 4) as SeatIndex);
  const mayBeTrumped = (suit: Suit): boolean =>
    trump !== null && suit !== trump && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump) && (isVoid(f, suit) || outIn(suit).length < 2));

  /** What playing a card gives up beyond its points: its power to win later. */
  const power = (c: Card): number => (suitOf(c) === trump ? 30 + value(c) : value(c));
  const cheapest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(a) * 3 + power(a) - (points(b) * 3 + power(b)))[0] ?? first;
  /** The counter to give a trick the side is winning: a ten or five before a fourteen, a side card before a trump. */
  const richest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(b) * 3 - power(b) - (points(a) * 3 - power(a)))[0] ?? first;
  const lowest = (cards: readonly Card[]): Card => [...cards].sort((a, b) => power(a) - power(b))[0] ?? first;

  // ── Leading ──
  if (plays.length === 0) {
    const bidders = state.contract != null && sameSide(state.contract.declarer, seat);
    const myTrumps = legal.filter((c) => suitOf(c) === trump);
    const side = legal.filter((c) => suitOf(c) !== trump);
    // A side-colour boss that cannot be trumped yet: cash it, the colour with most cards still out first.
    const bosses = side.filter((c) => outAbove(c) === 0 && !mayBeTrumped(c.suit));
    const cash = [...bosses].sort((a, b) => outIn(b.suit).length - outIn(a.suit).length || value(b) - value(a))[0];
    const topTrump = [...myTrumps].sort((a, b) => value(b) - value(a))[0];
    const bossTrump = topTrump && outAbove(topTrump) === 0 ? topTrump : undefined;
    const foesHoldTrumps = trump !== null && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump));
    // The bidders draw trumps with a boss trump while the others hold any, keeping one for the last trick.
    if (bidders && bossTrump && foesHoldTrumps && myTrumps.length >= 3) return bossTrump;
    if (cash) return cash;
    // Trumps the other side cannot beat are winners too, and partner can put counters on them.
    if (bossTrump && (!foesHoldTrumps || side.length === 0)) return foesHoldTrumps ? bossTrump : lowest(myTrumps);
    // Nothing to cash: lead a card that costs nothing, from the longest side colour.
    const quiet = side.filter((c) => points(c) === 0);
    if (quiet.length > 0) {
      const len = (s: Suit) => side.filter((c) => c.suit === s).length;
      return [...quiet].sort((a, b) => len(b.suit) - len(a.suit) || value(a) - value(b))[0]!;
    }
    return cheapest(side.length > 0 ? side : legal);
  }

  // ── Following ──
  const beats = (card: Card, best: Card): boolean => {
    const cs = suitOf(card);
    const bs = suitOf(best);
    if (cs === bs) return value(card) > value(best);
    if (cs === trump) return true;
    if (bs === trump) return false;
    return cs === lead && bs !== lead;
  };
  let winning: Play = plays[0]!;
  for (const p of plays) if (beats(p.card, winning.card)) winning = p;
  const ours = sameSide(winning.seat, seat);
  const last = plays.length === 3;
  const onTable = plays.reduce((a, p) => a + points(p.card), 0);
  const winners = legal.filter((c) => beats(c, winning.card));
  const yetToPlay = foes.filter((f) => !plays.some((p) => p.seat === f));
  /** Will `card`, winning now, still be winning when the trick ends? */
  const holds = (card: Card): boolean => {
    if (last || yetToPlay.length === 0) return true;
    const cs = suitOf(card);
    if (cs === trump) return outAbove(card) === 0 || yetToPlay.every((f) => isVoid(f, trump!));
    if (outAbove(card) > 0 && yetToPlay.some((f) => !isVoid(f, cs))) return false;
    return !(trump !== null && trumpsOut > 0 && yetToPlay.some((f) => isVoid(f, cs) && !isVoid(f, trump)));
  };
  const tricksLeft = hand.length;
  /** A high trump is not spent on a trick with nothing in it, except at the end, when the last trick takes the nest. */
  const worthIt = (card: Card): boolean =>
    suitOf(card) !== trump || lead === trump || onTable + points(card) > 0 || value(card) < 12 || tricksLeft <= 2;

  if (ours && holds(winning.card)) return richest(legal);
  const worth = winners.filter(worthIt);
  if (worth.length > 0) {
    // Last to play banks what it can: a ten that wins before a fourteen, a low trump before a high one.
    if (last) return worth.some((c) => suitOf(c) !== trump) ? richest(worth.filter((c) => suitOf(c) !== trump)) : lowest(worth);
    const standing = worth.filter(holds);
    if (standing.length > 0) return lowest(standing);
    // Nothing is sure. With counters on the table, risk the cheapest winner; otherwise let it go.
    if (onTable >= 10 || plays.length === 2) return cheapest(worth);
  }
  return cheapest(legal);
}
