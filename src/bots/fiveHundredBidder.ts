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
import { misereDanger } from './misereDefence.js';
import type { BotContext } from './types.js';

// The kit also carries the worked-out play at a misère, both sides of it (misereDefence.ts).
export { misereDanger, misereDeclarerCard, misereDefenceCard } from './misereDefence.js';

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

/** Cards that could be forced to win a trick. */
export const misereDangerCount = (hand: readonly Card[]): number =>
  [...misereDanger(hand).values()].filter((d) => d > 0).length;

/**
 * The chance a misère comes home, by the hand's dangerous cards before the
 * kitty (three discards, but three unknown cards to fit in), with a declarer
 * and defenders who both work their cards out (misereDefence.ts). Measured
 * with the Tactician at every seat, `npx tsx bench/five-hundred-misere.ts`:
 * 0 to 3 dangerous cards on 20,000 deals `--max-danger=3` (0: 81% ± 11% of
 * 53, 1: 73% ± 5% of 273, 2: 64% ± 3% of 796, 3: 54% ± 2% of 1,803), the
 * rest on 400 (4: 44% ± 13%, then as before the declarer worked its cards
 * out, where it made no difference). With the rule-of-thumb declarer before
 * 2026-12-12 the first four were 76%, 63%, 54%, 46%.
 */
export const MISERE_MAKE: readonly number[] = [0.81, 0.72, 0.64, 0.54, 0.44, 0.3, 0.17];
/**
 * The same for an open misère: face up after the first trick, the defenders
 * see where to attack (`--open`; 0: 72% ± 11% of 65 and 1: 58% ± 5% of 358
 * on 26,500 deals `--max-danger=1`; 2: 48% ± 10% and 3: 35% ± 6% on 2,500;
 * the rest as they were).
 */
export const OPEN_MISERE_MAKE: readonly number[] = [0.72, 0.58, 0.48, 0.35, 0.22, 0.15, 0.08];
/**
 * A misère is bid only on a hand at least this likely to make it. The bar is
 * set for the table as much as for the bidder: a misère sits the partner out,
 * so it should stay an event. At 0.68 a table of four bids it on 2.9% of
 * hands (58 of 2,000, 64% made; before the declarer worked its cards out,
 * 2.8% and 55%: `bench/five-hundred-misere.ts 2000 --table`).
 */
export const MISERE_MIN_MAKE = 0.68;
/**
 * What a seat's nerve (−1 to +1, `BotContext.temperament`) moves that bar by.
 * The bold bid misère down to two dangerous cards (6.8% of hands at a table
 * of them, 135 of 2,000, 64% made), the cautious only on a hand with none
 * (0.3%, 6 of 2,000). Every bar in the band is well over an even chance, and
 * a made misère scores what a failed one costs: nerve chooses how often,
 * never whether to lose.
 */
export const MISERE_NERVE = 0.1;

/** Expected score difference of playing a misère worth `value` with this hand; −∞ for a hand too unsafe to try. */
export function misereWorth(hand: readonly Card[], value: number, open: boolean, nerve = 0, side: SideStanding | null = null): number {
  const table = open ? OPEN_MISERE_MAKE : MISERE_MAKE;
  const p = table[Math.min(misereDangerCount(hand), table.length - 1)]!;
  if (p < MISERE_MIN_MAKE - MISERE_NERVE * Math.max(-1, Math.min(1, nerve))) return -Infinity;
  return p * value - (1 - p) * value + matchSwing(p, value, side);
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

/**
 * What winning or losing the match on this hand is worth beside the hand's
 * own points. A side goes out only by making a bid that takes it to the
 * target, and is out at minus the target, so near either end a bid is worth
 * more or less than its points: a side 60 short bids the seven it would
 * otherwise leave, and will not let the other side play the bid that takes
 * it out without a fight. Measured in whole matches against the same bot not
 * shown the scores (`bench/match-ab.ts fiveHundred --candidate=tactician
 * --blind`): at 150 it won 53.5% ± 1.3 of 6,000, at 250 52.9% ± 1.1 of
 * 8,000, and at 500 it overbid and lost (48.1% ± 1.3 of 6,000).
 */
export const MATCH_WORTH = 150;

/** A side's score and the match's target, when the hand carries the match scores. */
export interface SideStanding {
  readonly score: number;
  readonly target: number;
}

/** What a contract worth `value`, made with chance `p`, does to its side's match beyond the points. */
export function matchSwing(p: number, value: number, side: SideStanding | null): number {
  if (!side) return 0;
  return (side.score + value >= side.target ? p * MATCH_WORTH : 0) - (side.score - value <= -side.target ? (1 - p) * MATCH_WORTH : 0);
}

/** Expected score difference for the side that plays `level` in `strain`, expecting `mean` tricks with spread `sd`. */
export function bidWorth(level: number, strain: Strain, mean: number, sd: number, side: SideStanding | null = null): number {
  const value = bidValue(level, strain);
  const p = phi((mean - level + 0.5) / sd);
  return p * value - (1 - p) * value - DEFENDER_TRICK_POINTS * (10 - mean) + matchSwing(p, value, side);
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
function partnerContractWorth(hand: readonly Card[], standing: BidCall, raisedMe: boolean, params: BidderParams, side: SideStanding | null): number {
  const m = modelFor(standing.strain);
  if (raisedMe) return bidWorth(standing.level, standing.strain, standing.level + params.partnerBidMargin, m.sd, side);
  const mineAsPartner = dot(m.partner, handFeatures(hand, standing.strain)) - dot(m.partner, m.meanFeatures);
  return bidWorth(standing.level, standing.strain, standing.level + params.partnerBidMargin + mineAsPartner, m.sd, side);
}

/**
 * What letting the opponents play their standing bid costs us: their likely
 * edge on it. Their tricks are the mean of two guesses: what their bid says
 * (a little over its level), and what my hand leaves them (ten less what we
 * would take in their strain, less the kitty and the lead they have).
 */
function opponentsWorth(hand: readonly Card[], standing: BidCall, params: BidderParams, side: SideStanding | null): number {
  const ours = sideTricks(hand, standing.strain, null, false, false, params).mean - params.declarerEdge;
  const theirs = (standing.level + params.opponentBidMargin + (10 - ours)) / 2;
  return bidWorth(standing.level, standing.strain, theirs, params.opponentBidSd, side);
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
  // The match, when the hand carries its scores: what going out or going
  // under is worth to each side beyond the points (`matchSwing`).
  const at = (s: SeatIndex): SideStanding | null => (state.standing ? { score: state.standing.scores[s], target: state.standing.target } : null);
  const ours = at(seat);
  const theirs = at(((seat + 1) % 4) as SeatIndex);
  let passWorth = 0;
  if (sb?.misere) {
    // A misère is its bidder's alone: partner's stands (they know their hand),
    // an opponent's is taken at face value as a coin toss.
    passWorth = sb.by === partner ? callValue(sb) + matchSwing(1, callValue(sb), ours) : -matchSwing(0.5, callValue(sb), theirs);
  } else if (sb) {
    const standing: BidCall = { kind: 'bid', level: sb.level, strain: sb.strain };
    passWorth = sb.by === partner ? partnerContractWorth(hand, standing, raisedMe, params, ours) : -opponentsWorth(hand, standing, params, theirs);
  }
  let best: Call = pass;
  let bestWorth = passWorth + params.hurdle;
  const estimates = new Map<Strain, { mean: number; sd: number }>();
  for (const c of legal) {
    if (c.kind !== 'bid') continue;
    if (c.misere) {
      const worth = misereWorth(hand, callValue(c), c.misere === 'open', ctx.temperament?.nerve, ours);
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
    const worth = bidWorth(c.level, c.strain, est.mean, est.sd, ours);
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
