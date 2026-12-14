// Pinochle: the bid, the trump named, the exchange and the card play shared
// by every bot but Random (the Forecaster and Strategist search over the card
// play). Loaded as a bot kit (botKits.ts).
//
// The bid: for each suit the hand could name, what the side expects to score
// as bidders: the hand's own meld plus a fitted estimate of the rest
// (partner's meld, what the exchange adds, the points in the tricks), from
// bench/pinochle-calibrate.ts. A seat bids up to that expectation less a
// margin for the spread, one step at a time.
//
// The exchange: partner sends the bidder trumps, aces and the cards a run
// lacks; the bidder keeps the twelve of its sixteen that meld and play best.
//
// The play is about the counters (aces, tens, kings) and the last trick:
// cash aces before they are trumped, draw trumps as the bidder, give counters
// to a trick partner is winning and nothing to one the other side wins.

import type { Call, Card, Play, SeatIndex, StandardSuit, Suit, TrumpCall } from '../core/types.js';
import { STANDARD_SUITS, partnerOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { NO_PASSING, PINOCHLE_PASS_SIZE, counterValue, meldOf, pinochleRankValue } from '../modules/pinochle.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import type { BotContext } from './types.js';

// ─── The hand's worth ───────────────────────────────────────────────────────

const RUN = [14, 10, 13, 12, 11] as const;

/**
 * What the model reads from a hand with `trump` as trumps: trumps held, trump
 * aces, trump tens, side aces, side tens, short side suits (a void counts
 * two, a singleton one), the run cards held when exactly one is missing, and
 * the hand's own meld in tens.
 */
export function handFeatures(hand: readonly Card[], trump: StandardSuit): number[] {
  const trumps = hand.filter((c) => c.suit === trump);
  const side = hand.filter((c) => c.suit !== trump);
  const count = (cards: readonly Card[], rank: number) => cards.filter((c) => c.rank === rank).length;
  let short = 0;
  for (const s of STANDARD_SUITS) {
    if (s === trump) continue;
    const n = hand.filter((c) => c.suit === s).length;
    short += n === 0 ? 2 : n === 1 ? 1 : 0;
  }
  const runCards = RUN.filter((r) => trumps.some((c) => c.rank === r)).length;
  return [
    trumps.length,
    count(trumps, 14),
    count(trumps, 10),
    count(side, 14),
    count(side, 10),
    short,
    runCards === 4 ? 1 : 0,
    meldOf(hand, trump).points / 10,
  ];
}

export interface PinochleModel {
  /** The side's score as bidders, at the median ≈ intercept + weights · features. */
  readonly intercept: number;
  readonly weights: readonly number[];
  /** The spread below that: from the median down to the 16th percentile. */
  readonly sd: number;
}

/**
 * Fitted by bench/pinochle-calibrate.ts (see lab/bot-experiments.md): the
 * bidding side's meld plus trick points, with the exchange, against the
 * bidder's features before it.
 */
export const PINOCHLE_MODEL: PinochleModel = {
  intercept: 134.2,
  weights: [23, 18.6, 2.6, 25.6, -1.4, -1.2, 37.7, 7.9],
  sd: 90.1,
};
/** The same without the exchange (the "no passing" house rule). */
export const PINOCHLE_MODEL_NO_PASS: PinochleModel = {
  intercept: 100.6,
  weights: [7.7, 7.5, 11.5, 12.6, 2.9, 5, 3.1, 9.9],
  sd: 41.2,
};

const dot = (w: readonly number[], x: readonly number[]): number => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);

/** What the side expects to score if this hand wins the bid and names `trump`. */
export function expectedAsBidder(hand: readonly Card[], trump: StandardSuit, model: PinochleModel = PINOCHLE_MODEL): number {
  return model.intercept + dot(model.weights, handFeatures(hand, trump));
}

/** The suit this hand would name, and what it expects from it. */
export function bestTrump(hand: readonly Card[], model: PinochleModel = PINOCHLE_MODEL): { readonly suit: StandardSuit; readonly expected: number } {
  let best: { suit: StandardSuit; expected: number } = { suit: 'spades', expected: -Infinity };
  for (const suit of STANDARD_SUITS) {
    const expected = expectedAsBidder(hand, suit, model);
    if (expected > best.expected) best = { suit, expected };
  }
  return best;
}

// ─── The bid ────────────────────────────────────────────────────────────────

export interface PinochleBidParams {
  /** How many spreads below its expectation a hand stops bidding. */
  readonly caution: number;
  /** Extra expectation, in points, needed to bid over partner. */
  readonly overPartner: number;
  /**
   * The match in the bid, in spreads a hand bids further when the hand
   * carries the match scores (`HandState.standing`). The bidding side goes
   * out first, so the bid itself is worth having at the end: `goOut` when
   * making this bid would take the side to the target, `block` when the other
   * side holds, or could take at the least bid, a contract that would take it
   * there.
   */
  readonly goOut: number;
  readonly block: number;
}
export const DEFAULT_PINOCHLE_BID: PinochleBidParams = { caution: 0.35, overPartner: 40, goOut: 0.35, block: 0.35 };

const modelOf = (ctx: BotContext): PinochleModel =>
  ctx.state.houseRules?.[NO_PASSING] === true ? PINOCHLE_MODEL_NO_PASS : PINOCHLE_MODEL;

export function makePinochleBidder(params: PinochleBidParams = DEFAULT_PINOCHLE_BID): (ctx: BotContext) => Call {
  return (ctx) => {
    const { state, def, seat } = ctx;
    const pass: Call = { kind: 'pass' };
    if (state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return pass;
    const side = def.partnerships[0].includes(seat) ? 0 : 1;
    const legal = protocolLegalCalls(def.auction, state.phase, side, def.partnerships, state.houseRules);
    const lowest = legal.find((c): c is Extract<Call, { kind: 'bid' }> => c.kind === 'bid');
    if (!lowest) return pass;
    // The stuck dealer: 250, the only call there is.
    if (!legal.some((c) => c.kind === 'pass')) return lowest;
    const model = modelOf(ctx);
    const { expected } = bestTrump(state.hands[seat] ?? [], model);
    const partnerHolds = state.phase.standingBid?.by === partnerOf(seat);
    let reach = 0;
    const standing = state.standing;
    if (standing) {
      const sb = state.phase.standingBid;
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

export const pinochleCall: (ctx: BotContext) => Call = makePinochleBidder();

/** The bidder names the suit its hand expects most from. */
export function pinochleTrumpCall(ctx: BotContext): TrumpCall {
  const legal = legalTrumpCalls(ctx.state, ctx.seat);
  const first = legal[0];
  if (!first) throw new Error('pinochleTrumpCall: not this seat\'s call');
  const { suit } = bestTrump(ctx.state.hands[ctx.seat] ?? [], modelOf(ctx));
  return legal.find((c) => c.kind === 'name' && c.suit === suit) ?? first;
}

// ─── The exchange ───────────────────────────────────────────────────────────

/** Every way to choose `k` of `cards`. */
function subsets<T>(cards: readonly T[], k: number): T[][] {
  const out: T[][] = [];
  const pick: T[] = [];
  const walk = (from: number) => {
    if (pick.length === k) {
      out.push([...pick]);
      return;
    }
    for (let i = from; i <= cards.length - (k - pick.length); i++) {
      pick.push(cards[i]!);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return out;
}

/** What a card is worth in the hand that plays it, in trick points and control. */
function playWorth(card: Card, trump: StandardSuit): number {
  const isTrump = card.suit === trump;
  switch (card.rank) {
    case 14:
      return isTrump ? 22 : 16;
    case 10:
      return isTrump ? 13 : 5;
    case 13:
      return isTrump ? 10 : 2;
    default:
      return isTrump ? 8 : 0;
  }
}

/** What a card sent to the bidder is worth there: trumps and aces, and above all a run card. */
function sendWorth(card: Card, trump: StandardSuit): number {
  if (card.suit === trump) return card.rank === 9 ? 9 : card.rank === 14 ? 30 : 22;
  if (card.rank === 14) return 14;
  // Half a pinochle may find the other half.
  if ((card.suit === 'spades' && card.rank === 12) || (card.suit === 'diamonds' && card.rank === 11)) return 4;
  return 0;
}

/**
 * Partner to the bidder: the four cards that are worth most across the table,
 * less the meld this hand gives up by parting with them. Trump meld travels
 * with its cards (a marriage sent whole still scores), so only what is broken
 * for good counts against a card.
 */
export function pinochleSend(hand: readonly Card[], trump: StandardSuit): readonly Card[] {
  const before = meldOf(hand, trump).points;
  let best: Card[] = hand.slice(0, PINOCHLE_PASS_SIZE);
  let bestValue = -Infinity;
  for (const sent of subsets(hand, PINOCHLE_PASS_SIZE)) {
    const ids = new Set(sent.map((c) => c.id));
    const kept = hand.filter((c) => !ids.has(c.id));
    const lost = before - meldOf(kept, trump).points - meldOf(sent, trump).points;
    const value = sent.reduce((a, c) => a + sendWorth(c, trump), 0) - Math.max(0, lost);
    if (value > bestValue) {
      bestValue = value;
      best = sent;
    }
  }
  return best;
}

/**
 * The bidder back to partner: keep the twelve of sixteen that meld and play
 * best. An ace sent back still wins its trick for the side, so it costs
 * little; a trump sent back is a trump lost.
 */
export function pinochleReturn(hand: readonly Card[], trump: StandardSuit): readonly Card[] {
  let best: Card[] = hand.slice(0, PINOCHLE_PASS_SIZE);
  let bestValue = -Infinity;
  for (const back of subsets(hand, PINOCHLE_PASS_SIZE)) {
    const ids = new Set(back.map((c) => c.id));
    const kept = hand.filter((c) => !ids.has(c.id));
    let value = meldOf(kept, trump).points;
    for (const c of kept) value += playWorth(c, trump);
    for (const c of back) value += c.suit !== trump && c.rank === 14 ? 12 : 0;
    // A short side suit is a place to trump in.
    for (const s of STANDARD_SUITS) {
      if (s === trump) continue;
      const n = kept.filter((c) => c.suit === s).length;
      value += n === 0 ? 8 : n === 1 ? 3 : 0;
    }
    if (value > bestValue) {
      bestValue = value;
      best = back;
    }
  }
  return best;
}

/** The pass for whichever leg of the exchange `seat` is on. */
export function pinochlePass({ state, seat }: BotContext): readonly Card[] {
  const hand = state.hands[seat] ?? [];
  const trump = state.trump.suit;
  if (trump === null || !(STANDARD_SUITS as readonly Suit[]).includes(trump)) return hand.slice(0, PINOCHLE_PASS_SIZE);
  const t = trump as StandardSuit;
  return state.contract?.declarer === seat ? pinochleReturn(hand, t) : pinochleSend(hand, t);
}

// ─── The play ───────────────────────────────────────────────────────────────

const value = (c: Card): number => pinochleRankValue(c.rank);
const sameSide = (a: SeatIndex, b: SeatIndex) => a === b || partnerOf(a) === b;

/** Does `card` beat `best`, played earlier to a trick led in `lead`? An equal card does not. */
function beats(card: Card, best: Card, lead: Suit | null, trump: Suit | null): boolean {
  if (card.suit === best.suit) return value(card) > value(best);
  if (card.suit === trump) return true;
  if (best.suit === trump) return false;
  return card.suit === lead && best.suit !== lead;
}

function currentWinner(plays: readonly Play[], lead: Suit | null, trump: Suit | null): Play | null {
  let best: Play | null = null;
  for (const p of plays) if (best === null || beats(p.card, best.card, lead, trump)) best = p;
  return best;
}

export function pinochleCard(ctx: BotContext, legal: readonly Card[]): Card {
  const { state, seat } = ctx;
  const first = legal[0]!;
  if (state.phase.kind !== 'playing') return first;
  const hand = state.hands[seat] ?? [];
  const trump = state.trump.suit;
  const plays = state.phase.trick.plays;
  const rules = state.houseRules;
  const points = (c: Card) => counterValue(c, rules);

  // What is still out: two of everything, less what has been played and what I hold.
  const gone = new Map<string, number>();
  const key = (suit: Suit, rank: number) => `${suit}-${rank}`;
  const see = (c: Card) => gone.set(key(c.suit, c.rank), (gone.get(key(c.suit, c.rank)) ?? 0) + 1);
  for (const t of state.completedTricks) for (const p of t.plays) see(p.card);
  for (const p of plays) see(p.card);
  for (const c of hand) see(c);
  const out = (suit: Suit, rank: number): number => 2 - (gone.get(key(suit, rank)) ?? 0);
  /** Cards of `suit` that would beat `card`, in hands other than mine. */
  const outAbove = (card: Card): number => {
    let n = 0;
    for (const r of [14, 10, 13, 12, 11, 9]) if (pinochleRankValue(r) > value(card)) n += out(card.suit, r);
    return n;
  };
  const outIn = (suit: Suit): number => [14, 10, 13, 12, 11, 9].reduce((a, r) => a + out(suit, r), 0);
  const trumpsOut = trump === null ? 0 : outIn(trump);

  // Who has shown out of what (a card off the suit led; a non-trump when void).
  const voidIn = new Map<string, boolean>();
  const mark = (s: SeatIndex, suit: Suit) => voidIn.set(`${s}-${suit}`, true);
  const note = (trickPlays: readonly Play[], lead: Suit | null) => {
    if (lead === null) return;
    for (const p of trickPlays) {
      if (p.card.suit === lead) continue;
      mark(p.seat, lead);
      if (trump !== null && p.card.suit !== trump) mark(p.seat, trump);
    }
  };
  for (const t of state.completedTricks) note(t.plays, t.leadSuit);
  note(plays, state.phase.trick.leadSuit);
  const isVoid = (s: SeatIndex, suit: Suit) => voidIn.get(`${s}-${suit}`) === true;
  const foes = ([1, 3] as const).map((k) => ((seat + k) % 4) as SeatIndex);
  /** Could an opponent trump a lead of `suit`? */
  const mayBeTrumped = (suit: Suit): boolean =>
    trump !== null && suit !== trump && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump) && (isVoid(f, suit) || outIn(suit) < 2));

  /** What playing a card gives up beyond its points: its power to win later. */
  const power = (c: Card): number => value(c) * (c.suit === trump ? 3 : 1);
  const cheapest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(a) * 2 + power(a) - (points(b) * 2 + power(b)))[0] ?? first;
  /** The counter to give a trick the side is winning: a king or ten before an ace, a side card before a trump. */
  const richest = (cards: readonly Card[]): Card =>
    [...cards].sort((a, b) => points(b) * 2 - power(b) - (points(a) * 2 - power(a)))[0] ?? first;
  const lowest = (cards: readonly Card[]): Card => [...cards].sort((a, b) => value(a) - value(b))[0] ?? first;

  // ── Leading ──
  if (plays.length === 0) {
    const bidders = state.contract != null && sameSide(state.contract.declarer, seat);
    const myTrumps = legal.filter((c) => c.suit === trump);
    const side = legal.filter((c) => c.suit !== trump);
    // A side-suit boss that cannot be trumped yet: cash it, the suit with most cards still out first.
    const bosses = side.filter((c) => outAbove(c) === 0 && !mayBeTrumped(c.suit));
    const cash = [...bosses].sort((a, b) => outIn(b.suit) - outIn(a.suit) || value(b) - value(a))[0];
    const topTrump = [...myTrumps].sort((a, b) => value(b) - value(a))[0];
    const bossTrump = topTrump && outAbove(topTrump) === 0 ? topTrump : undefined;
    const foesHoldTrumps = trump !== null && trumpsOut > 0 && foes.some((f) => !isVoid(f, trump));
    // The bidders draw trumps with a boss trump while the others hold any.
    if (bidders && bossTrump && foesHoldTrumps && myTrumps.length >= 3) return bossTrump;
    if (cash) return cash;
    // Trumps the other side cannot beat are winners too, and partner can put counters on them.
    if (bossTrump && (!foesHoldTrumps || bidders || side.length === 0)) return foesHoldTrumps ? bossTrump : lowest(myTrumps);
    // Nothing to cash: lead a card that costs nothing, from the longest side suit.
    const quiet = side.filter((c) => points(c) === 0);
    if (quiet.length > 0) {
      const len = (s: Suit) => side.filter((c) => c.suit === s).length;
      return [...quiet].sort((a, b) => len(b.suit) - len(a.suit) || value(a) - value(b))[0]!;
    }
    return cheapest(side.length > 0 ? side : legal);
  }

  // ── Following ──
  const lead = state.phase.trick.leadSuit;
  const winning = currentWinner(plays, lead, trump)!;
  const ours = winning.seat !== seat && sameSide(winning.seat, seat);
  const last = plays.length === 3;
  const winners = legal.filter((c) => beats(c, winning.card, lead, trump));
  const yetToPlay = foes.filter((f) => !plays.some((p) => p.seat === f));
  /** Will `card`, winning now, still be winning when the trick ends? */
  const holds = (card: Card): boolean => {
    if (last || yetToPlay.length === 0) return true;
    if (card.suit === trump) return outAbove(card) === 0 || yetToPlay.every((f) => isVoid(f, trump));
    if (outAbove(card) > 0 && yetToPlay.some((f) => !isVoid(f, card.suit))) return false;
    return !(trump !== null && trumpsOut > 0 && yetToPlay.some((f) => isVoid(f, card.suit) && !isVoid(f, trump)));
  };

  if (winners.length > 0) {
    // Taking the trick (often forced: the rules make you head it). Last to
    // play wins as cheaply as it can; earlier, with a card that will stand.
    if (last) return lowest(winners);
    const standing = winners.filter(holds);
    if (standing.length > 0) return lowest(standing);
    // Nothing is sure: risk the card that loses least if it is beaten.
    return cheapest(winners);
  }
  // Not winning it. Partner's trick that will stand gets a counter; anything else gets nothing.
  if (ours && holds(winning.card)) return richest(legal);
  return cheapest(legal);
}
