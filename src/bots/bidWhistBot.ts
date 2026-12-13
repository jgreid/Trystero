// Bid Whist's bidder, the naming of trumps (or the direction) and the kitty
// discard, shared by every bot but Random and Saboteur: the card play is the
// shared trick-maximizer, read through the hand's ranking.
//
// A hand is valued once for each thing a bid can turn into: a trump suit
// played uptown or downtown (eight options) and no trump either way (two).
// The value is the books the side should take, kitty and partner's average
// hand included: a linear model of the hand's features (trump length and top
// trumps, side-suit winners by the direction's ranking, short suits; at no
// trump the stoppers and long suits), fitted to play by
// bench/bid-whist-calibrate.ts.
//
// The bid: one call each, and a made bid scores its books whatever the
// number, so a bid is only as high as it must be to win the auction. The
// dealer, who speaks last, bids the least that takes it. The seats before
// bid up to what the hand should make, to shut the others out. The constants
// are measured in lab/bot-experiments.md.

import type { BidDirection, Call, Card, HandState, HouseRules, SeatIndex, StandardSuit, TrumpCall } from '../core/types.js';
import { STANDARD_SUITS, partnerOf, teamOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { BIG_JOKER_RANK, LITTLE_JOKER_RANK, booksNeeded, isJoker, isNoTrumpBid, rankingForDirection } from '../modules/bidWhist.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import type { BotContext } from './types.js';

type BidCall = Extract<Call, { kind: 'bid' }>;

/** What a bid turns into once it is won: a direction and a trump suit, or no trump (`suit: null`). */
export interface Option {
  readonly direction: BidDirection;
  readonly suit: StandardSuit | null;
}

export interface BidWhistParams {
  /** The fitted books model: one weight per feature (TRUMP_FEATURES, NO_TRUMP_FEATURES). */
  readonly trump: readonly number[];
  readonly noTrump: readonly number[];
  /** Books to spare over the bid before a seat will make it. */
  readonly margin: number;
  /** More to spare before bidding no trump (the loss is doubled too). */
  readonly noTrumpMargin: number;
  /** Books to spare before a seat bids higher than it must, to shut out the seats still to speak. */
  readonly shutOut: number;
  /** Books to spare before taking the bid from partner. */
  readonly overPartner: number;
  /**
   * The match in the bid, in books of spare a bid is forgiven or charged when
   * the hand carries the match scores (`HandState.standing`). Only the side
   * that plays the bid scores, so a side goes out by making a bid and in no
   * other way: `goOut` is forgiven a bid that would take its side out, `block`
   * a bid made while the other side stands where any bid would take it out,
   * and `ruin` is charged to a bid whose failure puts its side out at minus
   * the target.
   */
  readonly goOut: number;
  readonly block: number;
  readonly ruin: number;
}

export const DEFAULT_BID_WHIST: BidWhistParams = {
  trump: [5.96, 0.4, 0.45, 0.35, 0.32, 0.2, 0.14, 0.29, 0.12, 0.24, 0, 0],
  noTrump: [6.98, 0.47, 0.47, 0.35, 0.4, 0, -0.08],
  margin: -0.5,
  noTrumpMargin: -0.75,
  shutOut: 0.8,
  overPartner: 1.5,
  goOut: 0.5,
  block: 1,
  ruin: 1,
};

/** What the books model reads for a hand played with a trump suit. */
export const TRUMP_FEATURES = [
  'constant', 'trumps', 'big joker', 'little joker', 'ace of trumps', 'second trump', 'third trump',
  'side aces', 'side seconds, guarded', 'side thirds under both', 'voids', 'singletons',
] as const;
/** … and at no trump. */
export const NO_TRUMP_FEATURES = [
  'constant', 'aces', 'seconds beside the ace', 'seconds, guarded', 'thirds under both', 'long cards', 'jokers',
] as const;

/**
 * The hand as the model sees it, if it is played as `option`. Cards are read
 * through the direction's ranking, so downtown a two is what a king is
 * uptown: "second" is the card next below the ace either way.
 */
export function handFeatures(hand: readonly Card[], option: Option): readonly number[] {
  const ranking = rankingForDirection(option.direction);
  const rv = (c: Card): number => ranking.rankValue(c, option.suit);
  const suits = STANDARD_SUITS.map((suit) => {
    const cards = hand.filter((c) => c.suit === suit);
    const values = new Set(cards.map(rv));
    return { suit, length: cards.length, top: values.has(14), second: values.has(13), third: values.has(12) };
  });
  const jokers = hand.filter(isJoker);
  if (option.suit === null) {
    let aces = 0, secondsWithAce = 0, secondsGuarded = 0, thirds = 0, long = 0;
    for (const s of suits) {
      if (s.top) aces++;
      if (s.second && s.top) secondsWithAce++;
      else if (s.second && s.length >= 2) secondsGuarded++;
      if (s.third && s.top && s.second) thirds++;
      if (s.top && s.second) long += Math.max(0, s.length - 4);
    }
    return [1, aces, secondsWithAce, secondsGuarded, thirds, long, jokers.length];
  }
  let sideAces = 0, sideSeconds = 0, sideThirds = 0, voids = 0, singletons = 0;
  let trumps = jokers.length, ace = 0, second = 0, third = 0;
  for (const s of suits) {
    if (s.suit === option.suit) {
      trumps += s.length;
      ace = s.top ? 1 : 0;
      second = s.second ? 1 : 0;
      third = s.third ? 1 : 0;
      continue;
    }
    if (s.top) sideAces++;
    if (s.second && (s.top || s.length >= 2)) sideSeconds++;
    if (s.third && s.top && s.second) sideThirds++;
    if (s.length === 0) voids++;
    if (s.length === 1) singletons++;
  }
  const big = jokers.some((c) => c.rank === BIG_JOKER_RANK) ? 1 : 0;
  const little = jokers.some((c) => c.rank === LITTLE_JOKER_RANK) ? 1 : 0;
  return [1, trumps, big, little, ace, second, third, sideAces, sideSeconds, sideThirds, voids, singletons];
}

const dot = (w: readonly number[], x: readonly number[]): number => x.reduce((sum, v, i) => sum + v * (w[i] ?? 0), 0);

/** Books the side should take if this hand wins the bid and plays `option`. */
export function expectedBooks(hand: readonly Card[], option: Option, params: BidWhistParams = DEFAULT_BID_WHIST): number {
  return dot(option.suit === null ? params.noTrump : params.trump, handFeatures(hand, option));
}

/** The best trump suit for a direction, and the books it should bring. */
export function bestSuit(hand: readonly Card[], direction: BidDirection, params: BidWhistParams = DEFAULT_BID_WHIST): { suit: StandardSuit; books: number } {
  let best: { suit: StandardSuit; books: number } = { suit: 'spades', books: -Infinity };
  for (const suit of STANDARD_SUITS) {
    const books = expectedBooks(hand, { direction, suit }, params);
    if (books > best.books) best = { suit, books };
  }
  return best;
}

/** The better direction at no trump, and the books it should bring. */
export function bestNoTrump(hand: readonly Card[], params: BidWhistParams = DEFAULT_BID_WHIST): { direction: BidDirection; books: number } {
  const up = expectedBooks(hand, { direction: 'up', suit: null }, params);
  const down = expectedBooks(hand, { direction: 'down', suit: null }, params);
  return down > up ? { direction: 'down', books: down } : { direction: 'up', books: up };
}

/** Books the hand should make on `bid`, less the books the bid needs. */
function spare(hand: readonly Card[], bid: BidCall, params: BidWhistParams): number {
  const books = isNoTrumpBid(bid) ? bestNoTrump(hand, params).books : bestSuit(hand, bid.direction!, params).books;
  return books - booksNeeded(bid.level) - (isNoTrumpBid(bid) ? params.noTrumpMargin : params.margin);
}

export function makeBidWhistBidder(params: BidWhistParams = DEFAULT_BID_WHIST): (ctx: BotContext) => Call {
  return ({ state, def, seat }) => {
    const pass: Call = { kind: 'pass' };
    if (state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return pass;
    const phase = state.phase;
    const houseRules: HouseRules | undefined = state.houseRules;
    const legal = protocolLegalCalls(def.auction, phase, teamOf(def.partnerships, seat), def.partnerships, houseRules);
    const bids = legal.filter((c): c is BidCall => c.kind === 'bid');
    const mayPass = legal.some((c) => c.kind === 'pass');
    if (bids.length === 0) return pass;
    const hand = state.hands[seat] ?? [];
    const lowest = Math.min(...bids.map((b) => b.level));
    // The match (see `BidWhistParams.goOut`): what each side stands at, and
    // what a bid's making or failing would do.
    const standing = state.standing;
    const ours = standing?.scores[seat] ?? 0;
    const theirs = standing?.scores[(seat + 1) % 4] ?? 0;
    const matchSpare = (bid: BidCall): number => {
      if (!standing) return 0;
      const stake = bid.level * (isNoTrumpBid(bid) ? 2 : 1);
      return (
        (ours + stake >= standing.target ? params.goOut : 0) +
        (theirs + lowest >= standing.target ? params.block : 0) -
        (ours - stake <= -standing.target ? params.ruin : 0)
      );
    };
    const scored = bids.map((bid) => ({ bid, spare: spare(hand, bid, params) + matchSpare(bid) }));
    // Among bids of one number: the one with most to spare (no trump has
    // already paid its larger margin, and scores double).
    const bestAt = (level: number) =>
      scored.filter((s) => s.bid.level === level).sort((a, b) => b.spare - a.spare)[0];

    if (!mayPass) {
      // The stuck dealer: the least bid, whichever way suits the hand best.
      return bestAt(lowest)!.bid;
    }
    const last = [...phase.calls].reverse().find((c) => c.call.kind === 'bid');
    const partnerHolds = last !== undefined && last.seat === partnerOf(seat);
    const need = partnerHolds ? params.overPartner : 0;
    const makeable = scored.filter((s) => s.spare >= need);
    if (makeable.length === 0) return pass;
    const least = Math.min(...makeable.map((s) => s.bid.level));
    const dealerSpeaks = phase.calls.length === 3;
    if (dealerSpeaks) return bestAt(least)!.spare >= need ? bestAt(least)!.bid : makeable.find((s) => s.bid.level === least)!.bid;
    // Seats still to speak can overcall by one: bid as high as the hand
    // carries with room to spare.
    const shut = makeable.filter((s) => s.spare >= need + params.shutOut);
    const level = shut.length > 0 ? Math.max(...shut.map((s) => s.bid.level)) : least;
    const pick = scored.filter((s) => s.bid.level === level && s.spare >= need).sort((a, b) => b.spare - a.spare)[0];
    return pick ? pick.bid : pass;
  };
}

export const bidWhistCall = makeBidWhistBidder();

// ─── After the auction ──────────────────────────────────────────────────────

/** What to keep when discarding six: higher keeps. */
function keepValue(hand: readonly Card[], card: Card, option: Option): number {
  const ranking = rankingForDirection(option.direction);
  const rv = (c: Card): number => ranking.rankValue(c, option.suit);
  if (option.suit === null) {
    // The jokers are dead at no trump: they go first.
    if (isJoker(card)) return -1000;
  } else if (ranking.effectiveSuit(card, option.suit) === option.suit) {
    return 500 + rv(card);
  }
  const same = hand.filter((o) => !isJoker(o) && o.suit === card.suit);
  const values = new Set(same.map(rv));
  let v = rv(card);
  if (v === 14) v += 40;
  else if (v === 13) v += values.has(14) ? 30 : same.length >= 2 ? 12 : 0;
  else if (v === 12 && values.has(13) && values.has(14)) v += 20;
  if (option.suit !== null) {
    // With trumps a short suit is thrown whole, to ruff it.
    v += same.length * 2;
  } else {
    // At no trump a long suit headed by top cards is kept to run.
    v += values.has(14) && same.length >= 4 ? 12 : same.length;
  }
  return v;
}

/** The option a won contract is being played as (the suit or direction still to name counts as not chosen). */
function optionOf(state: HandState, seat: SeatIndex): Option {
  const hand = state.hands[seat] ?? [];
  const direction = state.contract?.direction;
  const suit = state.trump.suit;
  if (direction !== undefined) return { direction, suit: suit === null || suit === 'joker' || suit === 'wizard' || suit === 'jester' ? null : suit };
  return { direction: bestNoTrump(hand).direction, suit: null };
}

export function bidWhistTrumpCall({ state, seat }: BotContext): TrumpCall {
  const legal = legalTrumpCalls(state, seat);
  const first = legal[0];
  if (!first) throw new Error('bidWhistTrumpCall: not this seat\'s call');
  if (state.phase.kind !== 'trumpSelection') return first;
  const hand = state.hands[seat] ?? [];
  if (state.phase.awaitingDiscard) {
    const option = optionOf(state, seat);
    const card = [...hand].sort((a, b) => keepValue(hand, a, option) - keepValue(hand, b, option))[0]!;
    return { kind: 'discard', card };
  }
  if (state.phase.names === 'direction') return { kind: 'direction', direction: bestNoTrump(hand).direction };
  return { kind: 'name', suit: bestSuit(hand, state.contract?.direction ?? 'up').suit };
}
