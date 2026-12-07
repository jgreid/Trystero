// Five Hundred bidding and the kitty discard, shared by every bot but Random
// and Saboteur (as the Bridge bidder is shared): the card play is where the
// bots differ.
//
// The trick model (bots/fiveHundredModel.ts) is fitted from play: the side's
// tricks as a linear function of the declarer's and the partner's hand
// features, with the residual spread. A bid's worth is its expected score
// difference: made, the side scores the bid; failed, it loses it; either way
// the defenders score 10 a trick. Partner's hand is the average one, or what
// partner's bid in that strain says (at least what they needed to bid it), a
// little less after a pass. A seat makes the call worth the most, where
// passing is worth what the standing bid will bring us: partner's contract
// (with what my hand adds), or the opponents' likely edge against us.
// The constants are measured in lab/bot-experiments.md.

import type { Call, Card, HandState, SeatIndex, StandardSuit, Strain, TrumpCall } from '../core/types.js';
import { STANDARD_SUITS, partnerOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { LEFT_BOWER_VALUE, RIGHT_BOWER_VALUE } from '../modules/bowers.js';
import { DEFENDER_TRICK_POINTS, FIVE_HUNDRED_RANKING, JOKER_VALUE, bidValue, callValue, isJoker } from '../modules/fiveHundred.js';
import { dot, modelFor } from './fiveHundredModel.js';
import type { BotContext } from './types.js';

type BidCall = Extract<Call, { kind: 'bid' }>;

export interface BidderParams {
  /** Partner's bid shows this many tricks more than its level (they bid with room to spare). */
  readonly partnerBidMargin: number;
  /** A partner who passed without bidding holds this many tricks less than average. */
  readonly partnerPassedTricks: number;
  /** The opponents' standing bid: the tricks they are expected to take over its level, and the spread. */
  readonly opponentBidMargin: number;
  readonly opponentBidSd: number;
  /** Tricks the kitty and the opening lead are worth to the declaring side. */
  readonly declarerEdge: number;
  /** A bid must beat passing by this much expected score difference. */
  readonly hurdle: number;
}

export const DEFAULT_BIDDER: BidderParams = {
  partnerBidMargin: 0.5,
  partnerPassedTricks: 0.4,
  opponentBidMargin: 0.4,
  opponentBidSd: 1.3,
  declarerEdge: 0.5,
  hurdle: 0,
};

const rv = (c: Card, trump: StandardSuit | null) => FIVE_HUNDRED_RANKING.rankValue(c, trump);
const suitOf = (c: Card, trump: StandardSuit | null) => FIVE_HUNDRED_RANKING.effectiveSuit(c, trump);

/**
 * The features the trick model reads, for one hand in one strain. Suits: trump
 * length, each of the top six trumps, side aces and kings, voids and
 * singletons. No-trumps: the joker, aces, kings, queens, cards past the fourth
 * in a suit, voids, and suits with no stopper.
 */
export function handFeatures(hand: readonly Card[], strain: Strain): readonly number[] {
  if (strain === 'notrump') {
    let aces = 0, kings = 0, queens = 0, long = 0, voids = 0, unstopped = 0;
    for (const s of STANDARD_SUITS) {
      const cards = hand.filter((c) => c.suit === s);
      const ranks = new Set(cards.map((c) => c.rank));
      aces += ranks.has(14) ? 1 : 0;
      kings += ranks.has(13) ? 1 : 0;
      queens += ranks.has(12) ? 1 : 0;
      long += Math.max(0, cards.length - 4);
      voids += cards.length === 0 ? 1 : 0;
      const stopped = ranks.has(14) || (ranks.has(13) && cards.length >= 2) || (ranks.has(12) && cards.length >= 3);
      unstopped += stopped ? 0 : 1;
    }
    return [hand.some(isJoker) ? 1 : 0, aces, kings, queens, long, voids, unstopped];
  }
  const trumps = hand.filter((c) => suitOf(c, strain) === strain);
  const has = (v: number) => (trumps.some((c) => rv(c, strain) === v) ? 1 : 0);
  let sideAces = 0, sideKings = 0, voids = 0, singletons = 0;
  for (const s of STANDARD_SUITS) {
    if (s === strain) continue;
    const cards = hand.filter((c) => !isJoker(c) && suitOf(c, strain) === s);
    sideAces += cards.some((c) => c.rank === 14) ? 1 : 0;
    sideKings += cards.some((c) => c.rank === 13) ? 1 : 0;
    voids += cards.length === 0 ? 1 : 0;
    singletons += cards.length === 1 ? 1 : 0;
  }
  return [
    trumps.length,
    has(JOKER_VALUE),
    has(RIGHT_BOWER_VALUE),
    has(LEFT_BOWER_VALUE),
    has(14),
    has(13),
    has(12),
    sideAces,
    sideKings,
    voids,
    singletons,
  ];
}

// ─── Misère ─────────────────────────────────────────────────────────────────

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

/** Cards that could be forced to win a trick. */
export const misereDangerCount = (hand: readonly Card[]): number =>
  [...misereDanger(hand).values()].filter((d) => d > 0).length;

/**
 * The chance a misère comes home, by the hand's dangerous cards before the
 * kitty (three discards, but three unknown cards to fit in). Measured:
 * `npx tsx bench/five-hundred-misere.ts 3000`, Tactician at every seat
 * (0: 13 of 13, 1: 78% ± 13%, 2: 73% ± 8%, 3: 53% ± 6%, 4: 48% ± 5%,
 * 5: 39% ± 4%, 6 or more: 21% ± 2%; the Forecaster's 500 deals agree).
 */
export const MISERE_MAKE: readonly number[] = [0.9, 0.78, 0.73, 0.53, 0.48, 0.39, 0.21];
/** A misère is bid only on a hand at least this likely to make it: a coin toss for 250 is not a bid. */
export const MISERE_MIN_MAKE = 0.6;
/**
 * Face up after the first trick, the defenders see where to attack: an open
 * misère wants a hand with nothing to attack. (With a lower bar the bots
 * opened it on a fifth of all hands, since it needs no bid of seven first.)
 */
export const OPEN_MISERE_MIN_MAKE = 0.85;
export const OPEN_MISERE_DISCOUNT = 0.8;

/** Expected score difference of playing a misère worth `value` with this hand; −∞ for a hand too unsafe to try. */
export function misereWorth(hand: readonly Card[], value: number, open: boolean): number {
  const base = MISERE_MAKE[Math.min(misereDangerCount(hand), MISERE_MAKE.length - 1)]!;
  if (base < (open ? OPEN_MISERE_MIN_MAKE : MISERE_MIN_MAKE)) return -Infinity;
  const p = base * (open ? OPEN_MISERE_DISCOUNT : 1);
  return p * value - (1 - p) * value;
}

/** The last bid partner made, if any. */
function partnerBid(state: HandState, seat: SeatIndex): BidCall | null {
  if (state.phase.kind !== 'auction') return null;
  const p = partnerOf(seat);
  for (let i = state.phase.calls.length - 1; i >= 0; i--) {
    const c = state.phase.calls[i]!;
    if (c.seat === p && c.call.kind === 'bid') return c.call;
  }
  return null;
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
function phi(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Expected score difference for the side that plays `level` in `strain`, expecting `mean` tricks with spread `sd`. */
export function bidWorth(level: number, strain: Strain, mean: number, sd: number): number {
  const value = bidValue(level, strain);
  const p = phi((mean - level + 0.5) / sd);
  return p * value - (1 - p) * value - DEFENDER_TRICK_POINTS * (10 - mean);
}

/** What I expect our side to take in `strain` with me declaring, and its spread. */
export function sideTricks(
  hand: readonly Card[],
  strain: Strain,
  pBid: BidCall | null,
  partnerPassed: boolean,
  raisedMe = false,
  params: BidderParams = DEFAULT_BIDDER,
): { mean: number; sd: number } {
  const m = modelFor(strain);
  const mine = dot(m.declarer, handFeatures(hand, strain));
  const average = dot(m.partner, m.meanFeatures);
  let partner = average;
  let sd = m.partnerSd;
  if (pBid && pBid.strain === strain && raisedMe) {
    // Partner raised my strain: their bid already counts my hand, so it is
    // the side's estimate as it stands.
    return { mean: pBid.level + params.partnerBidMargin, sd: m.sd };
  }
  if (pBid && pBid.strain === strain) {
    // Partner bid this strain counting on an average partner (me): their own
    // part is at least what made that bid worth it, and it is what they bring
    // when I declare instead.
    partner = Math.max(average, pBid.level + params.partnerBidMargin - m.intercept - average);
    sd = (m.sd + m.partnerSd) / 2;
  } else if (partnerPassed) partner -= params.partnerPassedTricks;
  return { mean: m.intercept + mine + partner, sd };
}

/** What partner's standing contract is worth to us, from what my hand adds to it. */
function partnerContractWorth(hand: readonly Card[], standing: BidCall, raisedMe: boolean, params: BidderParams): number {
  const m = modelFor(standing.strain);
  if (raisedMe) return bidWorth(standing.level, standing.strain, standing.level + params.partnerBidMargin, m.sd);
  const mineAsPartner = dot(m.partner, handFeatures(hand, standing.strain)) - dot(m.partner, m.meanFeatures);
  return bidWorth(standing.level, standing.strain, standing.level + params.partnerBidMargin + mineAsPartner, m.sd);
}

/**
 * What letting the opponents play their standing bid costs us: their likely
 * edge on it. Their tricks are the mean of two guesses: what their bid says
 * (a little over its level), and what my hand leaves them (ten less what we
 * would take in their strain, less the kitty and the lead they have).
 */
function opponentsWorth(hand: readonly Card[], standing: BidCall, params: BidderParams): number {
  const ours = sideTricks(hand, standing.strain, null, false, false, params).mean - params.declarerEdge;
  const theirs = (standing.level + params.opponentBidMargin + (10 - ours)) / 2;
  return bidWorth(standing.level, standing.strain, theirs, params.opponentBidSd);
}

/** A Five Hundred bidder with `params` (the bench A/Bs the constants). */
export const makeFiveHundredCall =
  (params: BidderParams = DEFAULT_BIDDER) =>
  (ctx: BotContext): Call =>
    fiveHundredCallWith(ctx, params);

export const fiveHundredCall = makeFiveHundredCall();

function fiveHundredCallWith(ctx: BotContext, params: BidderParams): Call {
  const { state, def, seat } = ctx;
  const pass: Call = { kind: 'pass' };
  if (state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return pass;
  const side = def.partnerships[0].includes(seat) ? 0 : 1;
  const legal = protocolLegalCalls(def.auction, state.phase, side, def.partnerships);
  const hand = state.hands[seat];
  const partner = partnerOf(seat);
  // A partner's misère says nothing about tricks: read it as no bid.
  const pBidRaw = partnerBid(state, seat);
  const pBid = pBidRaw?.misere ? null : pBidRaw;
  const calls = state.phase.calls;
  const partnerPassed = !pBid && calls.some((c) => c.seat === partner && c.call.kind === 'pass');
  // Did partner's last bid raise a strain I had already bid?
  let pIdx = -1;
  calls.forEach((c, i) => {
    if (c.seat === partner && c.call.kind === 'bid') pIdx = i;
  });
  const raisedMe =
    pBid !== null &&
    calls.slice(0, Math.max(0, pIdx)).some((c) => c.seat === seat && c.call.kind === 'bid' && c.call.strain === pBid.strain);
  const sb = state.phase.standingBid;
  // Passing leaves the standing bid to be played: partner's (worth what my
  // hand adds to it), the opponents' (their edge, against us), or nobody's.
  let passWorth = 0;
  if (sb?.misere) {
    // A misère is its bidder's alone: partner's stands (they know their hand),
    // an opponent's is taken at face value as a coin toss.
    passWorth = sb.by === partner ? callValue(sb) : 0;
  } else if (sb) {
    const standing: BidCall = { kind: 'bid', level: sb.level, strain: sb.strain };
    passWorth = sb.by === partner ? partnerContractWorth(hand, standing, raisedMe, params) : -opponentsWorth(hand, standing, params);
  }
  let best: Call = pass;
  let bestWorth = passWorth + params.hurdle;
  const estimates = new Map<Strain, { mean: number; sd: number }>();
  for (const c of legal) {
    if (c.kind !== 'bid') continue;
    if (c.misere) {
      const worth = misereWorth(hand, callValue(c), c.misere === 'open');
      if (worth > bestWorth) {
        best = c;
        bestWorth = worth;
      }
      continue;
    }
    let est = estimates.get(c.strain);
    if (!est) {
      est = sideTricks(hand, c.strain, pBid, partnerPassed, raisedMe, params);
      estimates.set(c.strain, est);
    }
    const worth = bidWorth(c.level, c.strain, est.mean, est.sd);
    if (worth > bestWorth) {
      best = c;
      bestWorth = worth;
    }
  }
  return best;
}

/**
 * The declarer's discard, one card per call: keep trumps (and the joker), side
 * aces and guarded kings; shed the cheapest card, preferring to empty a short
 * suit so the hand can ruff (in no-trumps, to keep long suits whole).
 */
export function fiveHundredDiscard(state: HandState, seat: SeatIndex): TrumpCall {
  const hand = state.hands[seat];
  // A misère sheds its most dangerous card (the joker first).
  if (state.contract?.misere) {
    const danger = misereDanger(hand);
    const worst = [...hand].sort((a, b) => (danger.get(b.id) ?? 0) - (danger.get(a.id) ?? 0) || b.rank - a.rank)[0]!;
    return { kind: 'discard', card: worst };
  }
  const trump = state.trump.suit === null ? null : (state.trump.suit as StandardSuit);
  const keepValue = (c: Card): number => {
    if (isJoker(c)) return 1000;
    const s = suitOf(c, trump);
    if (trump !== null && s === trump) return 500 + rv(c, trump);
    const same = hand.filter((o) => !isJoker(o) && suitOf(o, trump) === s);
    const ranks = new Set(same.map((o) => o.rank));
    let v = c.rank;
    if (c.rank === 14) v += 40;
    else if (c.rank === 13) v += ranks.has(14) ? 30 : same.length >= 2 ? 15 : 0;
    else if (c.rank === 12 && ranks.has(13) && ranks.has(14)) v += 20;
    // Short suits go first (a void ruffs); in no-trumps a long suit is kept.
    if (trump !== null) v += same.length * 2;
    else v += same.length >= 5 ? 10 : same.length * 2;
    return v;
  };
  const card = [...hand].sort((a, b) => keepValue(a) - keepValue(b))[0]!;
  return { kind: 'discard', card };
}
